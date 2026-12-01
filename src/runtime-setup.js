import { cp, realpath } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { expectedSdkVersion, packageRoot, runtimePaths } from './runtime-paths.js';

export { expectedSdkVersion } from './runtime-paths.js';
const indexMirrors = {
  default: [
    { name: 'PyPI 官方源', url: 'https://pypi.org/simple' },
    { name: '阿里云镜像', url: 'https://mirrors.aliyun.com/pypi/simple' },
  ],
  aliyun: [
    { name: '阿里云镜像', url: 'https://mirrors.aliyun.com/pypi/simple' },
    { name: '清华镜像', url: 'https://pypi.tuna.tsinghua.edu.cn/simple' },
    { name: 'PyPI 官方源', url: 'https://pypi.org/simple' },
  ],
  tsinghua: [
    { name: '清华镜像', url: 'https://pypi.tuna.tsinghua.edu.cn/simple' },
    { name: '阿里云镜像', url: 'https://mirrors.aliyun.com/pypi/simple' },
    { name: 'PyPI 官方源', url: 'https://pypi.org/simple' },
  ],
};
const sanitizeDiagnostic = text => String(text || '')
  .replace(/https?:\/\/[^/\s@]+@/gi, 'https://***@')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 180);
const interpreter = `import importlib.metadata, json, sys, sysconfig
try:
    sdk = importlib.metadata.version("skillnet-ai")
    import skillnet_ai
except Exception:
    sdk = None
print(json.dumps({"path": sys.executable, "version": ".".join(map(str, sys.version_info[:3])), "sdk": sdk, "site": sysconfig.get_path("purelib")}))`;

const supported = version => {
  const [major, minor] = String(version || '').split('.').map(Number);
  return major > 3 || major === 3 && minor >= 10;
};

export function createRuntimeSetup(subprocess, config = {}, { root = packageRoot, onReady = async () => {} } = {}) {
  const paths = runtimePaths(config, root);
  const observations = new Set();
  let job, checking, detected;

  async function command(argv, signal, onProgress) {
    const executable = await subprocess.resolveExecutable(argv[0], undefined, signal);
    if (!executable) throw new Error('未找到所需程序。');
    signal.throwIfAborted();
    const handle = subprocess.spawn({ argv: [executable, ...argv.slice(1)], cwd: root, signal,
      env: { PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', PIP_DISABLE_PIP_VERSION_CHECK: '1' },
      stdio: { stdin: 'ignore', stdout: onProgress ? 'pipe' : { maxBytes: 8192 }, stderr: onProgress ? 'pipe' : 'ignore' }, graceMs: 500 });
    const errors = [];
    const readers = onProgress ? [handle.stdout, handle.stderr].filter(Boolean).map(input => {
      const reader = createInterface({ input, crlfDelay: Infinity });
      reader.on('error', () => {});
      reader.on('line', line => {
        const message = line.match(/^(Collecting|Downloading|Installing|Installed|Resolved|Prepared)\s+([A-Za-z0-9._-]{1,80})(?:\s+packages?)?\b/i);
        if (message) onProgress(`${message[1]} ${message[2]}`);
        else if (/^\s*(?:ERROR:|error:|×|Caused by:|No matching distribution|Could not find a version|WARNING:.*(?:403|404|ProxyError|SSLError|timed out))/i.test(line)) {
          const clean = sanitizeDiagnostic(line);
          if (clean) {
            errors.push(clean);
            if (errors.length > 4) errors.shift();
          }
        }
      });
      return reader;
    }) : [];
    const closed = readers.map(reader => once(reader, 'close').catch(() => {}));
    try {
      const result = await handle.done;
      signal.throwIfAborted();
      if (closed.length) await Promise.race([Promise.all(closed), new Promise(resolve => setTimeout(resolve, 300))]);
      if (result?.exitCode !== 0) {
        const detail = errors.at(-1);
        const err = new Error(detail ? `依赖命令执行失败：${detail}` : '依赖命令执行失败。');
        if (detail) err.detail = detail;
        throw err;
      }
      return onProgress ? '' : handle.collected.stdout.readFrom(0).text;
    } finally { for (const reader of readers) reader.close(); }
  }
  async function probe(argv, caller) {
    const signal = AbortSignal.any([...(caller ? [caller] : []), AbortSignal.timeout(9000)]);
    try { return JSON.parse(await command([...argv, '-c', interpreter], signal)); }
    catch { caller?.throwIfAborted(); return null; }
  }
  async function uvAvailable(signal) {
    try {
      const uv = await subprocess.resolveExecutable('uv', undefined, signal);
      return Boolean(uv);
    } catch { signal?.throwIfAborted(); return false; }
  }
  const ready = info => supported(info?.version) && info?.sdk === expectedSdkVersion;
  async function select(candidates, signal) {
    let available;
    for (const candidate of candidates) {
      const info = await probe(candidate.command, signal);
      if (ready(info)) return { candidate, info, available: info };
      if (candidate.source === 'override' || candidate.source === 'system' && (!available || !supported(available.version))) {
        available = info ?? available;
      }
    }
    return { candidate: null, info: null, available };
  }
  async function resolvePython(signal) {
    const candidates = paths.candidates();
    const key = JSON.stringify(candidates);
    if (detected?.key === key) return detected.python;
    const { info, available } = await select(candidates, signal);
    const python = (info ?? available)?.path ?? candidates[0].command[0];
    if (info) detected = { key, python };
    return python;
  }
  async function detect(signal) {
    const candidates = paths.candidates();
    const override = candidates[0].source === 'override';
    const venvExists = candidates.some(({ source }) => source === 'persistent' || source === 'legacy');
    const [{ info, available }, uvFound] = await Promise.all([select(candidates, signal), uvAvailable(signal)]);
    if (info) detected = { key: JSON.stringify(candidates), python: info.path };
    let reason;
    if (!info) {
      if (override) reason = '指定的 Python 环境未就绪。请检查手动设置的路径和依赖。';
      else if (!supported(available?.version) && !uvFound) reason = '需要 Python 3.10 或更高版本。';
      else reason = '需要安装 SkillNet Python 依赖。';
    }
    return { ready: Boolean(info), pythonFound: available?.path ?? null, pythonVersion: available?.version ?? null, uvFound, venvExists,
      sdkVersion: (info ?? available)?.sdk ?? null, expectedSdkVersion, ...(reason && { reason }), overridden: override };
  }
  function status(signal) {
    const work = detect(signal);
    observations.add(work);
    void work.then(() => observations.delete(work), () => observations.delete(work));
    return work;
  }
  function view(current) {
    if (!current) return null;
    const { id, status, logs, error } = current;
    return { id, status, logs: [...logs], ...(error && { error }) };
  }
  async function start(args) {
    if (args.confirmed !== true) throw new Error('请先确认安装依赖。');
    const mirrors = Object.hasOwn(indexMirrors, args.mirror ?? 'default') ? indexMirrors[args.mirror ?? 'default'] : null;
    if (!mirrors) throw new Error('请选择可用的镜像。');
    if (job?.status === 'running' || job?.status === 'cancelling') return view(job);
    if (checking) return checking;
    checking = (async () => {
      const current = { id: randomUUID(), status: 'running', logs: [], controller: new AbortController() };
      const timeout = AbortSignal.timeout(20 * 60_000);
      const signal = AbortSignal.any([current.controller.signal, timeout]);
      const log = line => { current.logs.push(line); if (current.logs.length > 50) current.logs.shift(); };
      const before = await detect(signal);
      if (before.overridden && !before.ready) throw new Error(before.reason);
      if (!before.ready && !before.uvFound && !supported(before.pythonVersion)) throw new Error(before.reason);
      job = current;
      current.done = (async () => {
        let generation, published = false;
        try {
          if (!before.ready) {
            generation = await paths.newGeneration();
            const { venv, python: local } = generation;
            log('正在创建 Python 虚拟环境…');
            if (before.uvFound) await command(['uv', 'venv', venv, '--python', supported(before.pythonVersion) ? before.pythonFound : '3.12'], signal, log);
            else await command([before.pythonFound, '-m', 'venv', venv], signal, log);
            const install = before.uvFound ? ['uv', 'pip', 'install', '--python', local] : [local, '-m', 'pip', 'install'];
            let lastInstallError;
            for (let index = 0; index < mirrors.length; index++) {
              const source = mirrors[index];
              log(index === 0 ? `正在安装依赖（${source.name}）…` : `正在自动切换至${source.name}重试安装…`);
              try {
                await command([...install, '--index-url', source.url, '-r', join(root, 'requirements.txt')], signal, log);
                lastInstallError = null;
                break;
              } catch (error) {
                if (signal.aborted) throw error;
                lastInstallError = error;
                if (error?.detail) log(`安装失败（${source.name}）：${error.detail}`);
              }
            }
            if (lastInstallError) throw lastInstallError;
            log('正在核对 SkillNet SDK 版本…');
            const checked = await probe([local], signal);
            if (!ready(checked)) throw new Error('SkillNet SDK 版本校验未通过。');
            signal.throwIfAborted();
            await generation.publish();
            published = true;
            await onReady();
          }
          current.status = 'completed';
          log('Python 环境已就绪。');
        } catch (error) {
          if (!published) await generation?.discard().catch(() => {});
          current.status = current.controller.signal.aborted ? 'cancelled' : 'failed';
          current.error = timeout.aborted ? '安装超时，可重试或更换镜像。'
            : current.status === 'cancelled' ? '已取消安装。' : '安装未完成，请查看进度后重试。';
          if (current.status === 'failed' && error?.detail && !current.logs.some(line => line.includes(error.detail))) {
            log(`错误详情：${error.detail}`);
          }
          log(current.error);
        }
      })();
      return view(job);
    })();
    try { return await checking; } finally { checking = undefined; }
  }
  function progress(args = {}) {
    if (args.id && job?.id !== args.id) return null;
    if (args.cancel === true && args.id && job?.status === 'running') {
      job.status = 'cancelling';
      job.controller.abort();
    }
    return view(job);
  }
  function busy() {
    return Boolean(checking || ['running', 'cancelling'].includes(job?.status));
  }
  async function prepareForUpdate() {
    await Promise.allSettled(observations);
    const signal = AbortSignal.timeout(180_000);
    const candidates = paths.candidates();
    if (candidates[0].source === 'override') {
      const override = await probe(candidates[0].command, signal);
      const configured = override?.path || candidates[0].command[0];
      const path = await realpath(configured).catch(() => null);
      if ((isAbsolute(configured) && !outside(resolve(root), configured)) ||
          (path && !outside(await realpath(root), path))) throw new Error('手动配置的 Python 位于插件目录内。');
      return;
    }
    const { candidate, info } = await select(candidates, signal);
    if (candidate?.source !== 'legacy') return;
    const generation = await paths.newGeneration();
    try {
      // Build launchers at their final location. Only the installed libraries
      // are copied, since venv scripts embed the old absolute path.
      await command([info.path, '-m', 'venv', '--without-pip', generation.venv], signal);
      const target = await probe([generation.python], signal);
      const sourceSite = await realpath(info.site);
      const targetSite = await realpath(target?.site);
      if (outside(await realpath(join(root, '.venv')), sourceSite) || outside(await realpath(generation.venv), targetSite)) {
        throw new Error('Python 依赖目录超出虚拟环境。');
      }
      await cp(sourceSite, targetSite, { recursive: true, verbatimSymlinks: true });
      if (!ready(await probe([generation.python], signal))) throw new Error('迁移后的 SkillNet SDK 未通过校验。');
      signal.throwIfAborted();
      await generation.publish();
    } catch (error) {
      await generation.discard().catch(() => {});
      throw error;
    }
  }
  return { status, start, progress, resolvePython, busy, prepareForUpdate, async dispose() {
    await checking?.catch(() => {});
    if (job?.status === 'running') job.controller.abort();
    await job?.done;
  } };
}

function outside(base, path) {
  const from = relative(base, path);
  return from === '..' || from.startsWith(`..${sep}`) || isAbsolute(from);
}
