import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync, execSync } from 'node:child_process';
import manifest from '../package.json' with { type: 'json' };
import lock from '../package-lock.json' with { type: 'json' };

test('M15 keeps the release manifest, lockfile and bilingual README aligned', async () => {
  assert.equal(manifest.version, lock.version);
  assert.deepEqual(manifest.engines, lock.packages[''].engines);
  assert.equal(manifest.engines.dsh, '>=0.2.2-rc.1 <0.3.0');
  const npm = process.env.npm_execpath;
  const options = { encoding: 'utf8', windowsHide: true };
  const listing = npm ? execFileSync(process.execPath, [npm, 'pack', '--dry-run', '--json'], options)
    : execSync('npm pack --dry-run --json', options);
  const packaging = JSON.parse(listing)[0];
  const packed = new Set(packaging.files.map(file => file.path));
  for (const name of ['README.md', 'src/panel.js', 'src/runtime-setup.js', 'python/diagnostics.py', 'locale/en.json']) {
    assert.ok(packed.has(name), name);
  }
  assert.ok(![...packed].some(file => /^(\.dev|\.venv|\.local|node_modules)\//.test(file)));
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(readme, /id="english"/);
  assert.match(readme, /href="#english"/);
  assert.match(readme, /href="#top"/);
  const bundle = await readFile(new URL('../src/panel.js', import.meta.url), 'utf8');
  assert.match(bundle, /skillnetElement\("button"[^\n]*我的技能库/);
});
