import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { Readable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { createRuntimeSetup } from '../src/runtime-setup.js';

async function fixture(t, { uv = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'skillnet-setup-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const interpreter = join(root, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const commands = [];
  let sdk, wait = false, restarted = 0;
  const subprocess = {
    async resolveExecutable(name) { if (name === 'uv' && !uv) throw new Error('not installed'); return name; },
    spawn(spec) {
      commands.push(spec.argv);
      const input = spec.argv;
      const done = (async () => {
        if (input.includes('venv')) {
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
  const setup = createRuntimeSetup(subprocess, {}, { root, onReady: () => { restarted++; } });
  async function eventually(id) {
    for (let i = 0; i < 100; i++) {
      const job = setup.progress({ id });
      if (!['running', 'cancelling'].includes(job?.status)) return job;
      await delay(10);
    }
    throw new Error('Fixture job did not settle');
  }
  return { root, setup, commands, eventually, restarted: () => restarted, wait: value => { wait = value; } };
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
  assert.deepEqual({ ...(await f.setup.status()), pythonFound: null }, {
    ready: true, pythonFound: null, pythonVersion: '3.12.1', uvFound: true, venvExists: true,
    sdkVersion: '0.1.5', expectedSdkVersion: '0.1.5', overridden: false,
  });
});

test('M13 cancellation stops pip, cleans a newly created environment and permits retry', async t => {
  const f = await fixture(t);
  f.wait(true);
  const job = await f.setup.start({ confirmed: true });
  while (!f.commands.some(command => command.includes('install'))) await delay(10);
  f.setup.progress({ id: job.id, cancel: true });
  assert.equal((await f.eventually(job.id)).status, 'cancelled');
  await assert.rejects(stat(join(f.root, '.venv')), { code: 'ENOENT' });
  assert.equal(f.restarted(), 0);
  f.wait(false);
  const retry = await f.setup.start({ confirmed: true });
  assert.equal((await f.eventually(retry.id)).status, 'completed');
});
