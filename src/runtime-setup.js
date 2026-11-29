import { existsSync } from 'node:fs';
import { lstat, realpath, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

export const expectedSdkVersion = '0.1.5';
const packageRoot = fileURLToPath(new URL('../', import.meta.url));
const indexUrls = { default: 'https://pypi.org/simple', tsinghua: 'https://pypi.tuna.tsinghua.edu.cn/simple' };
const interpreter = `import importlib.metadata, json, sys
try:
    sdk = importlib.metadata.version("skillnet-ai")
    import skillnet_ai
except Exception:
    sdk = None
print(json.dumps({"path": sys.executable, "version": ".".join(map(str, sys.version_info[:3])), "sdk": sdk}))`;

const supported = version => {
  const [major, minor] = String(version || '').split('.').map(Number);
  return major > 3 || major === 3 && minor >= 10;
};

export function createRuntimeSetup(subprocess, config = {}, { root = packageRoot, onReady = async () => {} } = {}) {
  const venv = join(root, '.venv');
  const local = join(venv, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const override = config.python || process.env.DSH_SKILLNET_PYTHON;
  let job, checking;

  async function command(argv, signal, onProgress) {
    const executable = await subprocess.resolveExecutable(argv[0], undefined, signal);
    if (!executable) throw new Error('未找到所需程序。');
    signal.throwIfAborted();
    const handle = subprocess.spawn({ argv: [executable, ...argv.slice(1)], cwd: root, signal,
      env: { PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', PIP_DISABLE_PIP_VERSION_CHECK: '1' },
      stdio: { stdin: 'ignore', stdout: onProgress ? 'pipe' : { maxBytes: 8192 }, stderr: onProgress ? 'pipe' : 'ignore' }, graceMs: 500 });
    const readers = onProgress ? [handle.stdout, handle.stderr].filter(Boolean).map(input => {
      const reader = createInterface({ input, crlfDelay: Infinity });
      reader.on('error', () => {});
      reader.on('line', line => {
        const message = line.match(/^(Collecting|Downloading|Installing|Installed|Resolved|Prepared)\s+([A-Za-z0-9._-]{1,80})(?:\s+packages?)?\b/i);
        if (message) onProgress(`${message[1]} ${message[2]}`);
      });
      return reader;
    }) : [];
    try {
      const result = await handle.done;
      signal.throwIfAborted();
      if (result?.exitCode !== 0) throw new Error('依赖命令执行失败。');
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
  async function detect(signal) {
    const venvExists = existsSync(venv);
    const preferred = override || (existsSync(local) ? local : 'python');
    const [used, uvFound] = await Promise.all([probe([preferred], signal), uvAvailable(signal)]);
    let available = used;
    if (!supported(available?.version) && !override) {
      if (preferred !== 'python') available = await probe(['python'], signal);
      if (!supported(available?.version) && process.platform === 'win32') available = await probe(['py', '-3'], signal);
    }
    const ready = supported(used?.version) && used?.sdk === expectedSdkVersion;
    let reason;
    if (!ready) {
      if (override) reason = '指定的 Python 环境未就绪。请检查手动设置的路径和依赖。';
      else if (!supported(available?.version) && !uvFound) reason = '需要 Python 3.10 或更高版本。';
      else reason = '需要安装 SkillNet Python 依赖。';
    }
    return { ready, pythonFound: available?.path ?? null, pythonVersion: available?.version ?? null, uvFound, venvExists,
      sdkVersion: used?.sdk ?? null, expectedSdkVersion, ...(reason && { reason }), overridden: Boolean(override) };
  }
  function status(signal) {
    return detect(signal);
  }
  function view(current) {
    if (!current) return null;
    const { id, status, logs, error } = current;
    return { id, status, logs: [...logs], ...(error && { error }) };
  }
  async function start(args) {
    if (args.confirmed !== true) throw new Error('请先确认安装依赖。');
    const index = Object.hasOwn(indexUrls, args.mirror ?? 'default') ? indexUrls[args.mirror ?? 'default'] : null;
    if (!index) throw new Error('请选择可用的镜像。');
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
        let ownsVenv = false;
        try {
          if (!before.ready) {
            if (before.venvExists && !(await lstat(venv)).isDirectory()) throw new Error('.venv 路径不可用。');
            if (!existsSync(local)) {
              log('正在创建 Python 虚拟环境…');
              ownsVenv = !before.venvExists;
              if (before.uvFound) await command(['uv', 'venv', venv, '--python', supported(before.pythonVersion) ? before.pythonFound : '3.12'], signal, log);
              else await command([before.pythonFound, '-m', 'venv', venv], signal, log);
            }
            log('正在安装依赖…');
            const install = before.uvFound ? ['uv', 'pip', 'install', '--python', local] : [local, '-m', 'pip', 'install'];
            await command([...install, '--index-url', index, '-r', join(root, 'requirements.txt')], signal, log);
            log('正在核对 SkillNet SDK 版本…');
            const checked = await probe([local], signal);
            if (!supported(checked?.version) || checked?.sdk !== expectedSdkVersion) throw new Error('SkillNet SDK 版本校验未通过。');
            await onReady();
          }
          current.status = 'completed';
          log('Python 环境已就绪。');
        } catch (error) {
          if (ownsVenv) {
            const owned = await Promise.all([realpath(root), realpath(venv)]).catch(() => null);
            if (owned && relative(...owned) === '.venv') await rm(venv, { recursive: true, force: true }).catch(() => {});
          }
          current.status = current.controller.signal.aborted ? 'cancelled' : 'failed';
          current.error = timeout.aborted ? '安装超时，可重试或更换镜像。'
            : current.status === 'cancelled' ? '已取消安装。' : '安装未完成，请查看进度后重试。';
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
  return { status, start, progress, async dispose() {
    await checking?.catch(() => {});
    if (job?.status === 'running') job.controller.abort();
    await job?.done;
  } };
}
