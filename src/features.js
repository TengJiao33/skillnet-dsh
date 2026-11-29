import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import names from './feature-names.json' with { type: 'json' };

export function resolveFeatures(settings, disabled = '') {
  const overrides = new Set(disabled.toLowerCase().split(',').map(value => value.trim()));
  return Object.fromEntries(Object.entries(names).map(([name, id]) => [
    name,
    settings?.[name] !== false && settings?.[id] !== false && !overrides.has(id) && !overrides.has(name.toLowerCase()),
  ]));
}

export async function readFeatures(home, disabled = process.env.DSH_SKILLNET_DISABLE_FEATURES || '') {
  let settings;
  try { settings = JSON.parse(await readFile(join(home, 'skillnet', 'settings.json'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  return resolveFeatures(settings?.features, disabled);
}
