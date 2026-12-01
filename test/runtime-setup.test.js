import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { Readable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { createRuntimeSetup } from '../src/runtime-setup.js';
import { runtimePaths, venvPython } from '../src/runtime-paths.js';

async function fixture(t, { uv = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'skillnet-setup-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dshHome = join(root, 'dsh');
  const commands = [];
  let sdk, wait = false, restarted = 0;
  const subprocess = {
    async resolveExecutable(name) { if (name === 'uv' && !uv) throw new Error('not installed'); return name; },
    spawn(spec) {
      commands.push(spec.argv);
      const input = spec.argv;
      const done = (async () => {
        if (input.includes('venv')) {
          const interpreter = venvPython(input[input.indexOf('venv') + 1]);
          await mkdir(dirname(interpreter), { recursive: true });
          await writeFile(interpreter, '');
        } else if (input.includes('install')) {
          if (wait) await delay(5000, undefined, { signal: spec.signal });
          sdk = '0.1.5';
        }
        return { exitCode: 0 };
      })();
      const report = JSON.stringify({ version: '3.12.1', path: input[0] === 'python' ? 'system-python' : input[0], sdk });
      return { done, stdout: Readable.from(['Collecting skillnet-ai\n']), collected: { stdout: { readFrom: () => ({ text: report }) } } };
    },
  };
  const setup = createRuntimeSetup(subprocess, { dshHome }, { root, onReady: () => { restarted++; } });
  async function eventually(id) {
    for (let i = 0; i < 100; i++) {
      const job = setup.progress({ id });
      if (!['running', 'cancelling'].includes(job?.status)) return job;
      await delay(10);
    }
    throw new Error('Fixture job did not settle');
  }
  return { root, dshHome, subprocess, setup, commands, eventually, restarted: () => restarted, wait: value => { wait = value; } };
}

test('M13 returns useful status without the SDK and installs, verifies and reopens the local runtime', async t => {
  const f = await fixture(t, { uv: true });
  const initial = await f.setup.status();
  assert.equal(initial.ready, false);
  assert.equal(initial.venvExists, false);
  assert.equal(initial.uvFound, true);
  await assert.rejects(f.setup.start({ mirror: 'tsinghua' }), /先确认/);
  const job = await f.setup.start({ confirmed: true, mirror: 'tsinghua' });
  const finished = await f.eventually(job.id);
  assert.equal(finished.status, 'completed');
  assert.ok(f.commands.some(command => command[0] === 'uv' && command[1] === 'venv'));
  assert.ok(f.commands.some(command => command.includes('https://pypi.tuna.tsinghua.edu.cn/simple')));
  assert.equal(f.restarted(), 1);
  const persistent = await f.setup.resolvePython();
  assert.ok(persistent.startsWith(join(f.dshHome, 'skillnet', 'runtime', 'sdk-0.1.5')));
  const reopened = createRuntimeSetup(f.subprocess, { dshHome: f.dshHome }, { root: join(f.root, 'new-package') });
  assert.equal(await reopened.resolvePython(), persistent);
  assert.deepEqual({ ...(await f.setup.status()), pythonFound: null }, {
    ready: true, pythonFound: null, pythonVersion: '3.12.1', uvFound: true, venvExists: true,
    sdkVersion: '0.1.5', expectedSdkVersion: '0.1.5', overridden: false,
  });
});

test('M13 cancellation stops pip, cleans a newly created environment and permits retry', async t => {
  const f = await fixture(t);
  await mkdir(join(f.dshHome, 'skillnet'), { recursive: true });
  await writeFile(join(f.dshHome, 'skillnet', 'library-marker'), 'user data');
  f.wait(true);
  const job = await f.setup.start({ confirmed: true });
  while (!f.commands.some(command => command.includes('install'))) await delay(10);
  f.setup.progress({ id: job.id, cancel: true });
  assert.equal((await f.eventually(job.id)).status, 'cancelled');
  await assert.rejects(stat(join(f.root, '.venv')), { code: 'ENOENT' });
  assert.deepEqual(await readdir(join(f.dshHome, 'skillnet', 'runtime', 'sdk-0.1.5')), []);
  assert.equal(await readFile(join(f.dshHome, 'skillnet', 'library-marker'), 'utf8'), 'user data');
  assert.equal(f.restarted(), 0);
  f.wait(false);
  const retry = await f.setup.start({ confirmed: true });
  assert.equal((await f.eventually(retry.id)).status, 'completed');
});

test('a healthy legacy runtime stays usable, then migrates its installed libraries before update', async t => {
  const root = await mkdtemp(join(tmpdir(), 'skillnet-legacy-runtime-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const packageDir = join(root, 'package');
  const dshHome = join(root, 'home');
  const legacyVenv = join(packageDir, '.venv');
  const legacyPython = venvPython(legacyVenv);
  const site = venv => join(venv, 'site-packages');
  async function makeVenv(venv) {
    const python = venvPython(venv);
    await mkdir(dirname(python), { recursive: true });
    await mkdir(site(venv), { recursive: true });
    await writeFile(python, '');
  }
  await makeVenv(legacyVenv);
  await writeFile(join(site(legacyVenv), 'sdk'), 'installed dependency');
  const commands = [];
  const subprocess = {
    async resolveExecutable(name) { return name === 'uv' ? null : name; },
    spawn({ argv }) {
      commands.push(argv);
      const done = (async () => {
        if (argv.includes('venv')) {
          await makeVenv(argv.at(-1));
          return { exitCode: 0 };
        }
        const purelib = site(dirname(dirname(argv[0])));
        const sdk = await readFile(join(purelib, 'sdk')).then(() => '0.1.5', () => null);
        return { exitCode: 0, info: { path: argv[0], version: '3.12.4', sdk, site: purelib } };
      })();
      let result;
      return { done: done.then(value => result = value),
        collected: { stdout: { readFrom: () => ({ text: JSON.stringify(result.info) }) } } };
    },
  };
  const config = { dshHome };
  const setup = createRuntimeSetup(subprocess, config, { root: packageDir });
  assert.equal(await setup.resolvePython(), legacyPython);
  assert.equal((await setup.status()).ready, true);
  const chosen = runtimePaths({ ...config, python: 'configured-python' }, packageDir).candidates();
  assert.deepEqual(chosen, [{ source: 'override', command: ['configured-python'] }]);
  const packageOverride = createRuntimeSetup(subprocess, { ...config, python: legacyPython }, { root: packageDir });
  await assert.rejects(packageOverride.prepareForUpdate(), /位于插件目录/);
  await setup.prepareForUpdate();
  const persistent = await setup.resolvePython();
  assert.notEqual(persistent, legacyPython);
  assert.ok(persistent.startsWith(join(dshHome, 'skillnet', 'runtime', 'sdk-0.1.5')));
  assert.equal(await readFile(join(site(legacyVenv), 'sdk'), 'utf8'), 'installed dependency');
  assert.equal(await readFile(join(site(dirname(dirname(persistent))), 'sdk'), 'utf8'), 'installed dependency');
  assert.equal(commands.filter(command => command.includes('--without-pip')).length, 1);
  assert.ok(!commands.some(command => command.includes('install')));
  assert.equal(await createRuntimeSetup(subprocess, config, { root: join(root, 'new-version') }).resolvePython(), persistent);
});

test('M13 falls back across mirrors when the primary index fails and surfaces sanitized errors', async t => {
  const root = await mkdtemp(join(tmpdir(), 'skillnet-setup-fallback-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const seenUrls = [];
  let sdk, failAll = false;
  const subprocess = {
    async resolveExecutable(name) { if (name === 'uv') throw new Error('not installed'); return name; },
    spawn(spec) {
      const input = spec.argv;
      const indexPos = input.indexOf('--index-url');
      const indexUrl = indexPos >= 0 ? input[indexPos + 1] : null;
      if (indexUrl) seenUrls.push(indexUrl);
      const shouldFail = Boolean(indexUrl) && (failAll || indexUrl.includes('tsinghua'));
      const done = (async () => {
        if (input.includes('venv')) {
          const interpreter = venvPython(input[input.indexOf('venv') + 1]);
          await mkdir(dirname(interpreter), { recursive: true });
          await writeFile(interpreter, '');
        } else if (input.includes('install')) {
          if (shouldFail) return { exitCode: 1 };
          sdk = '0.1.5';
        }
        return { exitCode: 0 };
      })();
      const report = JSON.stringify({ version: '3.12.1', path: input[0] === 'python' ? 'system-python' : input[0], sdk });
      const stderr = shouldFail ? Readable.from(['ERROR: Could not find a version from https://user:secret@mirror.example/simple (403)\n']) : Readable.from([]);
      return { done, stdout: Readable.from([]), stderr, collected: { stdout: { readFrom: () => ({ text: report }) } } };
    },
  };
  const setup = createRuntimeSetup(subprocess, { dshHome: join(root, 'home') }, { root });
  async function eventually(id) {
    for (let i = 0; i < 100; i++) {
      const job = setup.progress({ id });
      if (!['running', 'cancelling'].includes(job?.status)) return job;
      await delay(10);
    }
    throw new Error('Fixture job did not settle');
  }
  const job = await setup.start({ confirmed: true, mirror: 'tsinghua' });
  const finished = await eventually(job.id);
  assert.equal(finished.status, 'completed');
  assert.deepEqual(seenUrls, ['https://pypi.tuna.tsinghua.edu.cn/simple', 'https://mirrors.aliyun.com/pypi/simple']);
  assert.ok(finished.logs.some(line => line.includes('阿里云镜像')));
  assert.ok(finished.logs.some(line => line.includes('https://***@mirror.example/simple')));
  assert.ok(!finished.logs.some(line => line.includes('user:secret')));

  // When every mirror fails, the sanitized error stays visible in logs.
  sdk = undefined;
  failAll = true;
  const failedRoot = await mkdtemp(join(tmpdir(), 'skillnet-setup-fail-'));
  t.after(() => rm(failedRoot, { recursive: true, force: true }));
  const failingSetup = createRuntimeSetup(subprocess, { dshHome: join(failedRoot, 'home') }, { root: failedRoot });
  const failedJob = await failingSetup.start({ confirmed: true, mirror: 'aliyun' });
  let settled;
  for (let i = 0; i < 100; i++) {
    settled = failingSetup.progress({ id: failedJob.id });
    if (!['running', 'cancelling'].includes(settled?.status)) break;
    await delay(10);
  }
  assert.equal(settled.status, 'failed');
  assert.ok(settled.logs.some(line => line.includes('Could not find a version')));
});
