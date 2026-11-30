const cacheTtlMs = 300_000;
const maxCachedPages = 60;

export function createCatalog(run, now = Date.now) {
  const cache = new Map();
  const inFlight = new Map();
  async function catalog(request, signal) {
    signal?.throwIfAborted();
    const browse = request.action === 'discover';
    const key = browse && JSON.stringify([request.skillnet_api_url ?? '', request.page ?? 1,
      request.category ?? '', request.diverseBrowse === true]);
    const cached = browse && cache.get(key);
    if (cached && request.refresh !== true && cached.expiresAt > now()) return cached.data;

    const requestId = browse && Symbol();
    if (browse) inFlight.set(key, requestId);
    try {
      const result = await run(request, signal);
      signal?.throwIfAborted();
      const { skills } = result;
      const data = { ...result, skills, filteredCount: 0,
        ...(result.mode === 'keyword' ? { hasMore: skills.length >= result.limit } : {}) };
      if (browse && inFlight.get(key) === requestId) {
        cache.delete(key);
        cache.set(key, { data, expiresAt: now() + cacheTtlMs });
        if (cache.size > maxCachedPages) cache.delete(cache.keys().next().value);
      }
      return data;
    } finally {
      if (browse && inFlight.get(key) === requestId) inFlight.delete(key);
    }
  }
  catalog.clear = () => { cache.clear(); inFlight.clear(); };
  return catalog;
}
