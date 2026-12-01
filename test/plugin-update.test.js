
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { createPluginUpdate, updateError } from '../src/plugin-update.js';

const registry = 'https://registry.npmjs.org/';
const mirror = 'https://registry.npmmirror.com/';
const packageName = 'skillnet-dsh';
const stable = (version, fields = {}) => ({ version, bundle: true, ...fields });

async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'skillnet-update-state-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const profileDir = join(home, 'profiles/desktop');
  const root = join(profileDir, 'node_modules', packageName);
  await mkdir(root, { recursive: true });
  const anchor = join(home, 'anchor.json');
  await writeFile(anchor, JSON.stringify({ dependencies: { '@deepseek-ai/dsh': '0.2.2-rc.5' } }));
  let latest = '0.7.2', listing = [stable('0.7.2'), stable('0.7.1')], now = Date.now();
  let row = { name: packageName, installed: true, availability: 'profile', enabled: true, version: '0.7.0', update: 'registry' };
  let update = async () => ({ result: { application: 'restart-required', changed: true } });
  let prepare = async () => () => {};
  const requests = [];
  let failed = new Set();
  const manager = {
    listBundles: async () => [row],
    async listVersions(_name, { registry }) { return { status: 'listed', installed: row.version, registry, versions: listing }; },
    updateBundle: (...args) => update(...args),
  };
  const host = () => ({ manager, profileDir, installAnchor: anchor });
  function create(overrides = {}) {
    return createPluginUpdate({ home, root, host, version: '0.7.0', clock: () => now, prepare: () => prepare(),
      async fetchLatest(url) {
        requests.push(url.href);
        if (failed.has(url.origin)) throw new Error('example secret error');
        return { ok: true, json: async () => ({ name: packageName, version: latest }) };
      }, ...overrides });
  }
  return { home, root, create, requests, setLatest: value => { latest = value; }, setListing: value => { listing = value; },
    setUpdate: fn => { update = fn; }, setPrepare: fn => { prepare = fn; }, setRow: value => { row = { ...row, ...value }; },
    offline: (...origins) => { failed = new Set(origins); }, advance: ms => { now += ms; } };
}

async function settled(update, state) {
  for (let i = 0; i < 100; i += 1) {
    const view = update.snapshot();
    if (view.status === state) return view;
    await delay(5);
  }
  assert.fail(JSON.stringify(update.snapshot()));
}

test('checks npm, persists the throttle, and uses the mirror only when necessary', async t => {
  const f = await fixture(t);
  const update = f.create();
  assert.equal(update.snapshot().status, 'idle');
  const inFlight = update.check();
  assert.equal(update.snapshot().status, 'checking');
  assert.equal(inFlight, update.check({ force: true }));
  await inFlight;
  assert.deepEqual(f.requests, [registry + packageName + '/latest']);
  assert.equal(update.snapshot().targetVersion, '0.7.2');
  assert.equal(update.snapshot().installKind, 'npm');
  const reopened = f.create();
  await reopened.check();
  assert.equal(f.requests.length, 1);
  assert.equal(reopened.snapshot().canApply, true);
  f.advance(21 * 60 * 60_000);
  f.offline(new URL(registry).origin);
  await reopened.check();
  assert.deepEqual(f.requests.slice(1), [registry + packageName + '/latest', mirror + packageName + '/latest']);
  f.offline(new URL(registry).origin, new URL(mirror).origin);
  await reopened.check({ force: true });
  assert.equal(reopened.snapshot().canApply, false);
  assert.equal(reopened.snapshot().reason, 'registry_unreachable');
  assert.equal(reopened.snapshot().stale, true);
  assert.equal(f.requests.length, 5);
  await reopened.check();
  assert.equal(f.requests.length, 5);
  assert.ok(!JSON.stringify(reopened.snapshot()).includes('secret'));
});

test('uses the highest eligible release under latest and reports the DSH range that blocks latest', async t => {
  const f = await fixture(t);
  f.setLatest('0.8.0');
  f.setListing([stable('0.9.0'), stable('0.8.0', { incompatible: { requirements: { 'engines.dsh': '>=0.3.0' } } }),
    stable('0.7.7-rc.2'), stable('0.7.6', { deprecated: 'retired' }), stable('0.7.5', { bundle: false }), stable('0.7.2')]);
  const updater = f.create();
  await updater.check();
  assert.deepEqual(updater.snapshot().compatibility, { status: 'compatible_alternative', hostVersion: '0.2.2-rc.5', requiredDsh: '>=0.3.0' });
  assert.equal(updater.snapshot().targetVersion, '0.7.2');
  assert.throws(() => updater.apply('0.8.0'), { code: 'INVALID_TARGET' });
  f.setListing([stable('0.8.0', { incompatible: { requirements: { 'engines.dsh': '>=0.3.0' } } })]);
  await updater.check({ force: true });
  assert.equal(updater.snapshot().canApply, false);
  assert.equal(updater.snapshot().reason, 'no_compatible_release');
});

test('refuses developer links and an old instance whose package is no longer the profile dependency', async t => {
  const f = await fixture(t);
  const update = f.create();
  f.setRow({ source: 'link:D:/src/skillnet', update: undefined });
  await update.check();
  assert.equal(update.snapshot().installKind, 'local');
  assert.equal(update.snapshot().canApply, false);
  f.setRow({ source: '^0.7.0', update: 'registry' });
  const external = join(f.home, 'different-package');
  await mkdir(external);
  const old = f.create({ root: external });
  await old.check({ force: true });
  assert.equal(old.snapshot().installKind, 'local');
  assert.throws(() => old.apply('0.7.2'), { code: 'INVALID_TARGET' });
});

test('coalesces update clicks, filters native progress and resolves after restart', async t => {
  const f = await fixture(t);
  const updater = f.create();
  await updater.check();
  const pending = Promise.withResolvers();
  let nativeArgs;
  f.setUpdate(async (...args) => { nativeArgs = args; return pending.promise; });
  const first = updater.apply('0.7.2');
  const duplicated = updater.apply('0.7.2');
  assert.equal(first.status, 'updating');
  assert.equal(duplicated.job.id, first.job.id);
  assert.throws(() => updater.apply('0.7.3'), { code: 'UPDATE_BUSY' });
  while (!nativeArgs) await delay(3);
  assert.deepEqual(nativeArgs, [packageName, '0.7.2', { registry, requestId: first.job.id }]);
  updater.onHostProgress({ requestId: 'other', step: 'restoring' });
  assert.equal(updater.snapshot().job.phase, 'checking');
  updater.onHostProgress({ requestId: first.job.id, step: 'installing' });
  assert.equal(updater.snapshot().job.phase, 'installing');
  pending.resolve({ result: { application: 'restart-required' } });
  const waiting = await settled(updater, 'restart_required');
  assert.equal(waiting.requiresRestart, true);
  assert.equal(waiting.canReload, false);
  assert.equal(waiting.canApply, false);
  f.setRow({ version: '0.7.2' });
  const newInstance = f.create({ version: '0.7.2' });
  await newInstance.check();
  assert.equal(newInstance.snapshot().status, 'up_to_date');
  assert.equal(newInstance.snapshot().requiresRestart, false);
  assert.equal(newInstance.snapshot().job, null);
});

test('refuses a busy runtime and restores request service after a sanitized native failure', async t => {
  const f = await fixture(t);
  const updater = f.create();
  await updater.check();
  let paused = false, resumes = 0;
  f.setPrepare(async () => { throw updateError('RUNTIME_BUSY', 'private text'); });
  f.setUpdate(async () => assert.fail('busy runtime reached DSH'));
  updater.apply('0.7.2');
  const busy = await settled(updater, 'failed');
  assert.equal(busy.job.error.code, 'RUNTIME_BUSY');
  assert.equal(busy.job.rollback, 'unchanged');
  f.setPrepare(async () => { paused = true; return () => { paused = false; resumes += 1; }; });
  f.setUpdate(async () => ({ result: { application: 'failed',
    error: { code: 'operation-error', diagnostic: 'https://user:password@private.example' } },
    restore: { application: 'applied' } }));
  updater.apply('0.7.2');
  const failure = await settled(updater, 'failed');
  assert.equal(failure.job.rollback, 'restored');
  assert.equal(paused, false);
  assert.equal(resumes, 1);
  assert.ok(!JSON.stringify(failure).includes('password'));
});
