import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createUsageStore, unusedSince } from '../src/usage-store.js';

test('M11 serializes concurrent writes and counts only valid usage metadata', async t => {
  const root = await mkdtemp(join(tmpdir(), 'skillnet-usage-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let now = Date.parse('2026-11-29T00:00:00Z');
  const store = createUsageStore(root, () => now);
  const pick = { libraryId: 'lib', skillId: 'skill', skillName: 'Skill', conversation: 'fixture private text', sessionId: 'fixture-session' };
  assert.equal((await store.forLibrary('lib')).size, 0);
  await Promise.all(['route_recommended', 'route_loaded', 'draft_used'].map(event => store.record(event, [pick])));
  await appendFile(join(root, 'usage.jsonl'), '{ damaged row }\n');
  const raw = await readFile(join(root, 'usage.jsonl'), 'utf8');
  assert.doesNotMatch(raw, /conversation|fixture private text|sessionId|fixture-session/);
  assert.deepEqual((await store.forLibrary('lib')).get('skill'), { count: 3, recent: 3 });
  assert.equal((await store.forLibrary('another')).size, 0);
  now += 31 * 24 * 60 * 60 * 1000;
  assert.deepEqual((await store.forLibrary('lib')).get('skill'), { count: 3, recent: 0 });
  assert.equal(unusedSince(null, Date.parse('2026-11-29T00:00:00Z'), now), true);
});

test('M11 quietly skips an unwritable usage file', async t => {
  const root = await mkdtemp(join(tmpdir(), 'skillnet-usage-readonly-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'usage.jsonl'));
  const store = createUsageStore(root);
  await store.record('draft_used', [{ libraryId: 'lib', skillId: 'a', skillName: 'a' }]);
  assert.equal((await store.forLibrary('lib')).size, 0);
});
