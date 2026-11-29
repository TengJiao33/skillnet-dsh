import { createReadStream } from 'node:fs';
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const events = new Set(['route_recommended', 'route_loaded', 'draft_used']);
const day = 24 * 60 * 60 * 1000;
const nonempty = value => typeof value === 'string' && value.length > 0 && value.length <= 250;
const validPick = row => nonempty(row?.libraryId) && nonempty(row?.skillId) && nonempty(row?.skillName);

export function createUsageStore(root, now = Date.now) {
  const path = join(root, 'usage.jsonl');
  let writes = Promise.resolve();
  function record(event, picks) {
    if (!events.has(event)) return Promise.resolve();
    const ts = new Date(now()).toISOString();
    const rows = picks.filter(validPick).map(({ libraryId, skillId, skillName }) => ({ ts, event, libraryId, skillId, skillName }));
    if (!rows.length) return Promise.resolve();
    writes = writes.then(async () => {
      await mkdir(root, { recursive: true });
      await appendFile(path, rows.map(row => JSON.stringify(row) + '\n').join(''), 'utf8');
    }).catch(() => {});
    return writes;
  }
  async function forLibrary(libraryId, signal) {
    const totals = new Map();
    const current = now();
    const stream = createReadStream(path, { encoding: 'utf8', signal });
    const lines = createInterface({ input: stream, crlfDelay: Infinity });
    try {
      for await (const line of lines) {
        signal?.throwIfAborted();
        let row;
        try { row = JSON.parse(line); } catch { continue; }
        if (row?.libraryId !== libraryId || !events.has(row.event) || !validPick(row)) continue;
        const ts = Date.parse(row.ts);
        if (!Number.isFinite(ts) || ts > current) continue;
        const info = totals.get(row.skillId) || { count: 0, recent: 0 };
        info.count++;
        if (current - ts <= 30 * day) info.recent++;
        totals.set(row.skillId, info);
      }
    } catch (error) {
      signal?.throwIfAborted();
      if (!['ENOENT', 'EACCES', 'EPERM', 'EISDIR'].includes(error.code)) throw error;
    } finally { lines.close(); stream.destroy(); }
    return totals;
  }
  return { record, forLibrary };
}

export function unusedSince(usage, installedAt, now = Date.now()) {
  return !usage?.count && installedAt > 0 && now - installedAt >= 14 * day;
}
