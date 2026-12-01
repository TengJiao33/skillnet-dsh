
import { readFile, realpath, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, join, relative } from 'node:path';
import semver from 'semver';
import manifest from '../package.json' with { type: 'json' };
import { packageRoot } from './runtime-paths.js';

const registries = ['https://registry.npmjs.org/', 'https://registry.npmmirror.com/'];
const cacheMs = 20 * 60 * 60_000;
const retryMs = 15 * 60_000;
const operationKey = Symbol.for('skillnet-dsh.plugin-update.operations');
const operations = globalThis[operationKey] ??= new Map();

const progress = {
  checking: '正在核对目标版本和宿主兼容性。',
  removing: 'DSH 正在停止并卸载旧版插件。',
  installing: 'DSH 正在安装新版插件。',
  restoring: 'DSH 正在恢复旧版插件。',
};
const hostErrors = {
  'incompatible-version': '新版本需要其他 DSH 版本。',
  'bundle-in-use': 'DSH 仍在使用插件。请结束相关任务后重试。',
  'stop-profile': '这个 DSH profile 目前无法替换正在运行的插件。',
  'invalid-spec': '插件的安装来源或版本已变化，请重新检查。',
  'unsupported-platform': '新版本不支持当前平台。',
  'unexpected-package': '安装包与目标版本不符。',
};

export function updateError(code, message) {
  return Object.assign(new Error(message), { code });
}

function metadata(version, registry, checkedAt) {
  if (!semver.valid(version) || !registries.includes(registry) || !Number.isSafeInteger(checkedAt)) return null;
  return { version, registry, checkedAt };
}

export function createPluginUpdate({
  home, host, prepare, packageName = manifest.name, version = manifest.version,
  root = packageRoot, fetchLatest = fetch, clock = Date.now,
}) {
  const cacheFile = join(home, 'skillnet', 'plugin-update', 'latest.json');
  let release, checked, retryAt = 0, checking, problem = null, hostVersion = null;
  let compatibility = { status: 'unknown', targetVersion: null, requiredDsh: null, registry: null };
  let installation = { kind: 'unknown', supported: false };

  async function inspect({ manager, profileDir } = {}) {
    if (typeof manager?.listBundles !== 'function' || !profileDir) return { kind: 'unknown', supported: false };
    const row = (await manager.listBundles()).find(({ name }) => name === packageName);
    if (!row?.installed || row.availability !== 'profile') return { kind: 'local', supported: false };
    const [installed, loaded] = await Promise.all([
      realpath(join(profileDir, 'node_modules', packageName)).catch(() => null), realpath(root).catch(() => null),
    ]);
    if (!installed || !loaded || relative(installed, loaded) !== '') return { kind: 'local', supported: false };
    const kind = row.update === 'registry' || (typeof row.source === 'string' && semver.validRange(row.source) !== null)
      ? 'npm' : /^(?:link:|file:|workspace:|[./\\]|[A-Z]:[/\\])/i.test(row.source ?? '') ? 'local' : 'other';
    return { kind, installedVersion: semver.valid(row.version), supported: kind === 'npm' && row.update === 'registry' &&
      row.enabled && !row.error && typeof manager.updateBundle === 'function' && typeof manager.listVersions === 'function' };
  }

  async function readHostVersion(installAnchor) {
    if (!installAnchor) return null;
    try {
      const manifest = JSON.parse(await readFile(installAnchor, 'utf8'));
      return semver.valid(manifest.name === '@deepseek-ai/dsh' ? manifest.version : manifest.dependencies?.['@deepseek-ai/dsh']);
    } catch { return null; }
  }

  async function checkCompatibility(manager) {
    const unknown = { status: 'unknown', targetVersion: null, requiredDsh: null, registry: null };
    if (!release || !semver.gt(release.version, version)) return { ...unknown, status: 'not_needed' };
    if (!installation.supported || !manager) return unknown;
    try {
      const list = await manager.listVersions(packageName, { registry: release.registry }, AbortSignal.timeout(15_000));
      if (list.status !== 'listed' || list.installed !== version || !registries.includes(list.registry)) return unknown;
      const latest = list.versions.find(item => item.version === release.version);
      // A mirror can answer successfully while still missing the latest tag.
      if (!latest) return unknown;
      const eligible = list.versions.filter(item => semver.valid(item.version) && semver.gt(item.version, version) &&
        semver.lte(item.version, release.version) && !semver.prerelease(item.version) &&
        item.bundle && !item.deprecated && !item.incompatible);
      const targetVersion = eligible.map(item => item.version).sort(semver.rcompare)[0] ?? null;
      const status = targetVersion === release.version ? 'compatible'
        : targetVersion ? 'compatible_alternative' : 'no_compatible_release';
      const requiredDsh = latest.incompatible?.requirements?.['engines.dsh'];
      return { status, targetVersion, registry: list.registry,
        requiredDsh: semver.validRange(requiredDsh) === null ? null : requiredDsh };
    } catch { return unknown; }
  }

  function currentJob() {
    const job = operations.get(host()?.profileDir);
    if (job?.status === 'updating') return job;
    return job?.fromVersion === version ? job : null;
  }

  async function requestRelease() {
    for (const registry of registries) {
      try {
        const response = await fetchLatest(new URL(packageName + '/latest', registry), {
          signal: AbortSignal.timeout(4500), redirect: 'error',
          headers: { accept: 'application/json' },
        });
        if (!response.ok) continue;
        const result = await response.json();
        const value = result.name === packageName && metadata(result.version, registry, clock());
        if (value) return value;
      } catch { /* Try the next registry without interrupting the host. */ }
    }
    return null;
  }

  async function saveCache(value) {
    const temp = cacheFile + '.' + randomUUID();
    try {
      await mkdir(dirname(cacheFile), { recursive: true });
      await writeFile(temp, JSON.stringify(value), { flag: 'wx' });
      await rename(temp, cacheFile);
    } catch { /* The current process can still use the registry result. */ }
    finally { await rm(temp, { force: true }).catch(() => {}); }
  }

  function check({ force = false } = {}) {
    if (currentJob()?.status === 'updating' || currentJob()?.status === 'restart_required') return Promise.resolve();
    if (checking) return checking;
    if (!force && (clock() < retryAt || release && clock() - release.checkedAt < cacheMs && !problem)) return Promise.resolve();
    checking = (async () => {
      const runtime = host();
      hostVersion = await readHostVersion(runtime?.installAnchor);
      try { installation = await inspect(runtime); }
      catch { installation = { kind: 'unknown', supported: false }; }
      if (!checked) {
        checked = true;
        try {
          const saved = JSON.parse(await readFile(cacheFile, 'utf8'));
          release = metadata(saved.version, saved.registry, saved.checkedAt);
          if (release?.checkedAt > clock()) release = null;
        } catch { /* No usable prior check. */ }
      }
      if (!force && release && clock() - release.checkedAt < cacheMs && !problem) {
        compatibility = await checkCompatibility(runtime?.manager);
        return;
      }
      const value = await requestRelease();
      if (value) {
        release = value;
        problem = null;
        retryAt = 0;
        compatibility = await checkCompatibility(runtime?.manager);
        await saveCache(value);
      } else {
        problem = 'registry_unreachable';
        retryAt = clock() + retryMs;
      }
    })().finally(() => { checking = null; });
    return checking;
  }

  function snapshot() {
    const job = currentJob();
    const latestVersion = release?.version ?? null;
    const available = Boolean(latestVersion && semver.gt(latestVersion, version));
    const requiresRestart = job?.status === 'restart_required';
    const status = job?.status ?? (checking ? 'checking' : problem && !release ? 'idle'
      : available ? 'available' : release ? 'up_to_date' : 'idle');
    const reason = problem ?? (installation.kind === 'local' ? 'local_install'
      : !installation.supported ? 'host_unsupported'
      : available && compatibility.status === 'unknown' && !checking ? 'compatibility_unconfirmed'
      : available && compatibility.status === 'no_compatible_release' ? 'no_compatible_release' : null);
    const { status: compatibilityStatus, requiredDsh, targetVersion } = compatibility;
    return {
      status, packageName, currentVersion: version, latestVersion, installKind: installation.kind,
      targetVersion, compatibility: { status: compatibilityStatus, hostVersion, requiredDsh },
      lastCheckedAt: release ? new Date(release.checkedAt).toISOString() : null,
      stale: !release || Boolean(problem) || clock() - release.checkedAt >= cacheMs,
      canApply: Boolean(targetVersion) && installation.supported && installation.installedVersion === version &&
        !checking && !problem && !requiresRestart &&
        job?.status !== 'updating' && clock() - release.checkedAt < cacheMs,
      requiresRestart, canReload: false,
      job: job ? {
        id: job.id, fromVersion: job.fromVersion, targetVersion: job.targetVersion, phase: job.phase,
        message: job.message, error: job.error ?? null, rollback: job.rollback ?? null,
      } : null,
      reason,
    };
  }

  function apply(targetVersion) {
    const current = currentJob();
    if (current?.status === 'updating') {
      if (current.targetVersion === targetVersion) return snapshot();
      throw updateError('UPDATE_BUSY', '已有插件更新正在执行。');
    }
    const view = snapshot();
    if (typeof targetVersion !== 'string' || targetVersion !== view.targetVersion) {
      throw updateError('INVALID_TARGET', '请先检查并选择当前可安装的版本。');
    }
    if (!view.canApply || !host()?.profileDir) throw updateError('UPDATE_UNAVAILABLE', '当前无法更新此插件。');
    const runtime = host();
    const registry = compatibility.registry;
    const job = {
      id: randomUUID(), fromVersion: version, targetVersion, status: 'updating',
      phase: 'preparing', message: '正在准备 Python 环境并停止后台进程。',
    };
    operations.set(runtime.profileDir, job);
    void run(job, runtime, registry);
    return snapshot();
  }

  async function run(job, runtime, registry) {
    let resume, result;
    const fail = (code, message, rollback = null) => Object.assign(job, {
      status: 'failed', phase: 'failed', message, error: { code, message }, rollback,
    });
    try {
      installation = await inspect(runtime);
      if (!installation.supported || installation.installedVersion !== version) {
        fail('INSTALL_CHANGED', '插件的安装来源或版本已变化，请重新检查。');
        return;
      }
      resume = await prepare();
      onHostProgress({ requestId: job.id, step: 'checking' });
      result = await runtime.manager.updateBundle(packageName, job.targetVersion, { registry, requestId: job.id });
      if (!result?.result?.error && ['applied', 'restart-required'].includes(result?.result?.application)) {
        // A native hot reload replaces this instance. If it reports an apply
        // but this version still serves the UI, restarting safely applies it.
        Object.assign(job, { status: 'restart_required', phase: 'installed', message: '新版已安装，请重新启动 DSH。' });
        return;
      }
      const hostCode = result?.result?.error?.code;
      const rollback = result?.restore ? ['applied', 'restart-required'].includes(result.restore.application) &&
        !result.restore.error ? 'restored' : 'failed' : result?.result?.changed === false ? 'unchanged' : 'unknown';
      fail(Object.hasOwn(hostErrors, hostCode) ? hostCode : 'HOST_UPDATE_FAILED',
        Object.hasOwn(hostErrors, hostCode) ? hostErrors[hostCode] : 'DSH 未完成插件更新。', rollback);
    } catch (error) {
      const blocked = error?.code === 'RUNTIME_BUSY';
      fail(blocked ? 'RUNTIME_BUSY' : resume ? 'HOST_UPDATE_FAILED' : 'RUNTIME_PREPARATION_FAILED',
        blocked ? 'SkillNet 有任务在运行，请等待任务结束。'
          : resume ? 'DSH 未完成插件更新。' : '无法安全准备 Python 环境，请检查运行环境后重试。',
        resume ? 'unknown' : 'unchanged');
    } finally {
      if (job.status === 'failed') await resume?.();
    }
  }

  function onHostProgress({ requestId, step } = {}) {
    const job = currentJob();
    if (job?.status === 'updating' && job.id === requestId && Object.hasOwn(progress, step)) {
      Object.assign(job, { phase: step, message: progress[step] });
    }
  }

  return { check, snapshot, apply, onHostProgress };
}
