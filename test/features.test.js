import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { resolveFeatures, readFeatures } from '../src/features.js';

test('new runtime features default on and disable independently by name or module id', () => {
  const defaults = resolveFeatures();
  assert.equal(Object.keys(defaults).length, 14);
  assert.ok(Object.values(defaults).every(Boolean));
  assert.deepEqual(resolveFeatures({ injectionDetails: false, m2: false, m8: true }, ' M8, libraryUsageSummary, unknown '), {
    ...defaults, injectionDetails: false, profileScenariosAndValidation: false, chatToolViews: false, libraryUsageSummary: false,
  });
});

test('an isolated profile publishes only boolean feature flags', async () => {
  const home = await mkdtemp(join(tmpdir(), 'skillnet-flags-'));
  try {
    assert.equal((await readFeatures(home, '')).settingsDiagnostics, true);
    await mkdir(join(home, 'skillnet'));
    await writeFile(join(home, 'skillnet', 'settings.json'), JSON.stringify({ features: { m4: false } }));
    assert.equal((await readFeatures(home, '')).settingsDiagnostics, false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
