import { setTimeout } from 'node:timers/promises';

const serialIntervalMs = 1_500;
const backoffMs = [5_000, 15_000, 30_000, 60_000];

function isRateLimit(error) {
  return [429, 503].includes(Number(error?.status ?? error?.statusCode)) ||
    /\b(?:request burst|too many requests|rate[ _-]?limit|(?:http|status(?: code)?)\s*[:=]?\s*(?:429|503)|(?:429|503)\s+(?:server error|service unavailable|too many requests))\b/i.test(error?.message || '');
}

function retryAfterMs(error) {
  const header = error.headers?.get?.('retry-after') ?? error.headers?.['retry-after'];
  if (header === undefined || header === null || header === '') return;
  const value = Number(header);
  if (Number.isFinite(value) && value >= 0) return value * 1_000;
  const until = Date.parse(header);
  if (Number.isFinite(until)) return Math.max(0, until - Date.now());
}

async function waitForSlot(active, signal) {
  if (!signal) return Promise.race(active);
  const { promise, reject } = Promise.withResolvers();
  const aborted = () => reject(signal.reason);
  signal.addEventListener('abort', aborted, { once: true });
  try { await Promise.race([...active, promise]); }
  finally { signal.removeEventListener('abort', aborted); }
}

export function createAnalysisPacer(invoke, progress = () => {}, {
  maxCapacity = 8, initialCapacity = 2, minStartIntervalMs = 200, onState,
  now = () => performance.now(), wait = (ms, signal) => setTimeout(ms, undefined, { signal }),
} = {}) {
  const active = new Set();
  let warmedUp = false, capacity = Math.min(maxCapacity, initialCapacity), softCeiling = maxCapacity;
  let lastStart = -Infinity, cooldownUntil = 0, cooldownIndex = 0;
  let successes = 0, serialFailures = 0, generation = 0, stopped;
  const concurrency = () => warmedUp ? capacity : 1;
  const publish = () => onState?.({ concurrency: concurrency(), maxConcurrency: maxCapacity, softCeiling,
    rateLimitWaitSec: Math.max(0, Math.ceil((cooldownUntil - now()) / 1_000)) });
  publish();

  async function acquire(signal) {
    for (;;) {
      signal?.throwIfAborted();
      if (stopped) throw stopped;
      const current = concurrency();
      if (active.size >= current) { await waitForSlot(active, signal); continue; }
      const remaining = Math.max(cooldownUntil, lastStart + (current === 1 ? serialIntervalMs : minStartIntervalMs)) - now();
      if (remaining > 0) { await wait(remaining, signal); continue; }
      const { promise, resolve } = Promise.withResolvers();
      active.add(promise);
      lastStart = now();
      if (cooldownUntil) { cooldownUntil = 0; publish(); }
      return { generation, capacity: current, release() { active.delete(promise); resolve(); } };
    }
  }

  return async (payload, signal) => {
    for (;;) {
      const slot = await acquire(signal);
      try {
        signal?.throwIfAborted();
        const result = await invoke(payload, signal);
        if (slot.generation !== generation) return result;
        serialFailures = cooldownIndex = 0;
        if (!warmedUp) { warmedUp = true; publish(); }
        if (++successes >= (capacity < softCeiling ? 4 : 16) && capacity < maxCapacity) {
          capacity++;
          successes = 0;
          publish();
          progress(`请求稳定，调整为 ${capacity} 并发`);
        }
        return result;
      } catch (error) {
        if (signal?.aborted || !isRateLimit(error)) throw error;
        if (stopped) throw stopped;
        if (slot.generation !== generation) {
          const delay = retryAfterMs(error);
          if (delay !== undefined && now() + delay > cooldownUntil) { cooldownUntil = now() + delay; publish(); }
          continue;
        }
        const previous = concurrency();
        warmedUp = true;
        capacity = Math.max(1, Math.floor(previous / 2));
        softCeiling = Math.min(softCeiling, Math.max(1, previous - 1));
        successes = 0;
        generation++;
        if (slot.capacity === 1 && ++serialFailures >= 4) {
          stopped = new Error(`模型持续限流，已保留完成的建图缓存。稍后可重新点击建图。\n${error.message}`, { cause: error });
          stopped.code = 'ANALYSIS_RATE_LIMIT';
          cooldownUntil = 0;
          publish();
          throw stopped;
        }
        const delay = retryAfterMs(error) ?? backoffMs[Math.min(cooldownIndex, backoffMs.length - 1)];
        cooldownIndex++;
        cooldownUntil = Math.max(cooldownUntil, now() + delay);
        publish();
        progress(`模型请求过密，等待 ${Math.ceil(delay / 1_000)} 秒后${capacity === 1 ? '单并发' : capacity + ' 并发'}重试`);
      } finally { slot.release(); }
    }
  };
}
