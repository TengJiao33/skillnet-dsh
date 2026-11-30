import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { apply } from '../src/index.js';

test('routing-config HTTP starts disabled, registers the group once, and disposes it as a group', async t => {
  const home = await mkdtemp(join(tmpdir(), 'skillnet-toggle-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  await mkdir(join(home, 'skillnet'));
  await writeFile(join(home, 'skillnet/settings.json'), '{"routing_enabled":false}');
  const tools = new Map(), sections = new Map(), routes = new Map(), cleanups = [];
  const register = (target, key, value) => {
    assert.ok(!target.has(key), 'duplicate registration of ' + key);
    target.set(key, value);
    return () => target.delete(key);
  };
  apply({
    effect(callback) { const cleanup = callback(); if (typeof cleanup === 'function') cleanups.push(cleanup); },
    subprocess: { async resolveExecutable() { throw new Error('no worker in registration test'); } },
    jobs: { attachController() {} },
    connection: { fetch: { register: route => register(routes, route.path, route) } },
    systemPrompt: { section: value => register(sections, value.name, value) },
    tools: { register: value => register(tools, value.name, value) },
    skills: { register() {} },
  }, { dshHome: home });
  t.after(async () => { for (const cleanup of cleanups.reverse()) await cleanup(); });
  const route = routes.get('/api/skillnet/routing-config');
  const configure = args => route.fetch(new Request('http://localhost/api/skillnet/routing-config', { method: 'POST', body: JSON.stringify(args) }));
  assert.deepEqual(route.methods, ['POST']);
  assert.deepEqual(await (await configure({})).json(), { ok: true, data: { enabled: false }, error: null });
  assert.ok(!tools.has('skillnet_route') && !tools.has('skillnet_route_continue') && !sections.has('skillnet:routing'));
  assert.equal((await configure({ enabled: 1 })).status, 400);
  assert.deepEqual((await (await configure({ enabled: true })).json()).data, { enabled: true });
  await configure({ enabled: true });
  const staleRoute = tools.get('skillnet_route');
  assert.ok(staleRoute && tools.has('skillnet_route_continue') && sections.has('skillnet:routing'));
  await configure({ enabled: false });
  assert.ok(!tools.has('skillnet_route') && !tools.has('skillnet_route_continue') && !sections.has('skillnet:routing'));
  await assert.rejects(staleRoute.execute({ query: 'cached' }, {}), /自动路由已关闭/);
  assert.ok(tools.has('skillnet_analyze') && routes.has('/api/skillnet/skill-draft'));
  await configure({ enabled: true });
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  assert.ok(!tools.has('skillnet_route') && !tools.has('skillnet_route_continue') && !sections.has('skillnet:routing'));
});
