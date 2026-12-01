import { existsSync, readFileSync } from 'node:fs';
import { lstat, mkdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const expectedSdkVersion = '0.1.5';
export const packageRoot = fileURLToPath(new URL('../', import.meta.url));
const sdkDirectory = `sdk-${expectedSdkVersion}`;
const generationId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function resolveDshHome(config = {}) {
  const home = config.dshHome || process.env.DSH_HOME?.trim() || join(homedir(), '.dsh');
  return resolve(home === '~' ? homedir() : /^~[/\\]/.test(home) ? join(homedir(), home.slice(2)) : home);
}

export const venvPython = venv => join(venv, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');

export function runtimePaths(config = {}, root = packageRoot) {
  const home = resolveDshHome(config);
  const parent = join(home, 'skillnet', 'runtime', sdkDirectory);
  const legacy = venvPython(join(root, '.venv'));
  const override = config.python || process.env.DSH_SKILLNET_PYTHON;
  function persistent() {
    try {
      const id = readFileSync(join(parent, 'active'), 'utf8').trim();
      if (generationId.test(id)) return venvPython(join(parent, id, '.venv'));
    } catch { /* The managed environment has not been created. */ }
    return null;
  }
  function candidates() {
    if (override) return [{ source: 'override', command: [override] }];
    const managed = [
      { source: 'persistent', path: persistent() },
      { source: 'legacy', path: legacy },
    ].filter(item => item.path && existsSync(item.path));
    return [...managed.map(({ source, path }) => ({ source, command: [path] })),
      { source: 'system', command: ['python'] },
      ...(process.platform === 'win32' ? [{ source: 'system', command: ['py', '-3'] }] : [])];
  }
  async function newGeneration() {
    await mkdir(home, { recursive: true });
    let current = await realpath(home);
    for (const part of ['skillnet', 'runtime', sdkDirectory]) {
      current = join(current, part);
      await mkdir(current, { recursive: true });
      if (!(await lstat(current)).isDirectory()) throw new Error('SkillNet Python 环境目录不可用。');
    }
    const id = randomUUID();
    const folder = join(current, id);
    await mkdir(folder);
    const venv = join(folder, '.venv');
    return {
      venv, python: venvPython(venv),
      async publish() {
        const temp = join(current, `${id}.active`);
        try {
          await writeFile(temp, id, { flag: 'wx' });
          await rename(temp, join(current, 'active'));
        } finally { await rm(temp, { force: true }).catch(() => {}); }
      },
      async discard() {
        const actual = await realpath(folder).catch(() => null);
        if (actual && relative(current, actual) === id) await rm(folder, { recursive: true, force: true });
      },
    };
  }
  return { candidates, newGeneration };
}
