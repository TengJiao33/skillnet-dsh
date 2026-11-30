import { constants } from 'node:fs';
import { open, opendir, realpath, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, sep } from 'node:path';
import { isMap, parseDocument } from 'yaml';

const maxSourceBytes = 256 * 1024;
const maxResourceEntries = 30;

export async function resolveSkillSource(libraryRoot, path) {
  const root = await realpath(libraryRoot);
  const expected = await realpath(path);
  const rel = relative(root, expected);
  if (relative(libraryRoot, root) || !rel || rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel) ||
    basename(expected) !== 'SKILL.md' || !(await stat(expected)).isFile()) {
    throw new Error('技能路径不在当前库中或不是 SKILL.md 文件。');
  }
  return expected;
}

function readInvocation(source) {
  const lines = source.split(/\r\n|\n|\r/);
  const end = lines.findIndex((line, i) => i > 0 && /^---[ \t]*$/.test(line));
  if (!/^---[ \t]*$/.test(lines[0]) || end < 0) throw new Error('Invalid skill frontmatter.');
  const doc = parseDocument(lines.slice(1, end).join('\n'), { merge: true, prettyErrors: false });
  if (doc.errors.length || doc.warnings.length || !isMap(doc.contents)) throw new Error('Invalid skill frontmatter.');
  const data = doc.toJS({ mapAsMap: true, maxAliasCount: 100 });
  if (!(data instanceof Map)) throw new Error('Invalid skill frontmatter.');
  const flag = key => {
    if (!data.has(key)) return undefined;
    const value = data.get(key);
    if (typeof value === 'boolean') return value;
    if (value === 1 || value === 0) return value === 1;
    if (typeof value === 'string') {
      const normalized = value.toLowerCase();
      if (['true', 'yes', 'on', '1'].includes(normalized)) return true;
      if (['false', 'no', 'off', '0'].includes(normalized)) return false;
    }
    throw new Error('Invalid skill invocation policy.');
  };
  const disabled = flag('disable-model-invocation');
  const enabledUser = flag('user-invocable');
  const legacyDisabled = flag('disableModelInvocation');
  const legacyModel = flag('modelInvocable');
  const legacyUser = flag('userInvocable');
  return {
    modelInvocable: disabled !== true && legacyDisabled !== true && legacyModel !== false,
    userInvocable: enabledUser !== false && legacyUser !== false,
  };
}

async function readSource(path, signal) {
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > maxSourceBytes) throw new Error('Invalid skill source.');
    const buffer = Buffer.alloc(maxSourceBytes + 1);
    let size = 0;
    while (size < buffer.length) {
      signal?.throwIfAborted();
      const { bytesRead } = await handle.read(buffer, size, buffer.length - size, size);
      if (!bytesRead) break;
      size += bytesRead;
    }
    if (size > maxSourceBytes) throw new Error('Skill source is too large.');
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size));
  } finally {
    await handle.close();
  }
}

const attribute = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;')
  .replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export async function readDirectSkillPackage({ expectedPath, libraryRoot, skillName, libraryName, invocation, signal, includeContent }) {
  try {
    signal?.throwIfAborted();
    const effectivePath = await resolveSkillSource(libraryRoot, expectedPath);
    const source = await readSource(effectivePath, signal);
    if (await resolveSkillSource(libraryRoot, expectedPath) !== effectivePath) throw new Error('Skill source moved.');
    const policy = readInvocation(source);
    if (!policy[invocation]) return { code: 'native_not_invocable' };
    const resourceDir = dirname(effectivePath);
    const loaded = { code: null, effectivePath, resourceDir, loadMode: 'direct', policy };
    if (!includeContent) return loaded;

    const entries = [];
    for await (const entry of await opendir(resourceDir)) {
      signal?.throwIfAborted();
      if (entry.name.startsWith('.') || /[\r\n]/.test(entry.name) || !(entry.isDirectory() || entry.isFile())) continue;
      entries.push(entry.name + (entry.isDirectory() ? '/' : ''));
      if (entries.length === maxResourceEntries) break;
    }
    const text = [
      `<skill_instruction name="${attribute(skillName)}" library="${attribute(libraryName)}" load_mode="direct" source="${attribute(effectivePath)}" resource_dir="${attribute(resourceDir)}">`,
      'Use the instructions below for this skill. It is already loaded. Do not call the native skill tool for it again.',
      `Base directory for relative paths, scripts and reference files: ${resourceDir}`,
      ...(entries.length ? [`Available files/directories in resource_dir: ${entries.join(', ')}`] : []),
      '',
      source,
      '</skill_instruction>',
    ].join('\n');
    signal?.throwIfAborted();
    return { ...loaded, content: [{ type: 'text', text }] };
  } catch {
    signal?.throwIfAborted();
    return { code: 'source_unreadable' };
  }
}
