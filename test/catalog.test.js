import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCatalog } from '../src/catalog.js';

const browseResult = name => ({ mode: 'keyword', limit: 1, skills: [{ skill_name: name, skill_url: 'https://github.com/owner/repo/tree/main/' + name }] });

test('discovery and search return hosted candidates without probing GitHub', async () => {
  const actions = [];
  const catalog = createCatalog(async ({ action }) => { actions.push(action); return browseResult(action); });
  assert.deepEqual(await catalog({ action: 'discover' }), { ...browseResult('discover'), filteredCount: 0, hasMore: true });
  assert.deepEqual(await catalog({ action: 'search' }), { ...browseResult('search'), filteredCount: 0, hasMore: true });
  await catalog({ action: 'search' });
  assert.deepEqual(actions, ['discover', 'search', 'search']);
});

test('discovery cache keys include URL, page, category and browse mode with five minute expiry', async () => {
  let calls = 0, now = 0;
  const catalog = createCatalog(async () => browseResult('call-' + ++calls), () => now);
  const base = { action: 'discover', skillnet_api_url: 'https://a.example', page: 1, category: 'A', diverseBrowse: true };
  const first = await catalog(base);
  assert.deepEqual(await catalog(base), first);
  for (const change of [{ skillnet_api_url: 'https://b.example' }, { page: 2 }, { category: 'B' }, { diverseBrowse: false }]) {
    assert.notDeepEqual(await catalog({ ...base, ...change }), first);
  }
  now = 299_999;
  assert.deepEqual(await catalog(base), first);
  now++;
  assert.notDeepEqual(await catalog(base), first);
  const refreshed = await catalog({ ...base, refresh: true });
  assert.deepEqual(await catalog(base), refreshed);
  assert.equal(calls, 7);
});

test('discovery caps the cache, clears it on configuration invalidation and ignores stale replies', async () => {
  let calls = 0;
  const pending = Promise.withResolvers();
  const catalog = createCatalog(async ({ page }) => page === 100 ? pending.promise : browseResult('call-' + ++calls));
  const request = page => ({ action: 'discover', page });
  for (let i = 1; i <= 61; i++) await catalog(request(i));
  await catalog(request(1));
  assert.equal(calls, 62);
  const previous = catalog(request(100));
  catalog.clear();
  pending.resolve(browseResult('stale'));
  await previous;
  await catalog(request(1));
  assert.equal(calls, 63);
});

test('cancelled discovery results are never cached', async () => {
  let calls = 0;
  const controller = new AbortController();
  const catalog = createCatalog(async () => {
    if (++calls === 1) controller.abort();
    return browseResult('call-' + calls);
  });
  const request = { action: 'discover' };
  await assert.rejects(catalog(request, controller.signal), { name: 'AbortError' });
  assert.equal((await catalog(request)).skills[0].skill_name, 'call-2');
});
