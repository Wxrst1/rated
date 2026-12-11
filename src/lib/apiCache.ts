export class ApiFetchError extends Error {
  readonly status: number;
  readonly url: string;

  constructor(url: string, status: number, message?: string) {
    super(message || `Request failed with status ${status}`);
    this.name = 'ApiFetchError';
    this.status = status;
    this.url = url;
  }
}

export interface FetchCachedJsonOptions {
  ttlMs?: number;
  force?: boolean;
  signal?: AbortSignal;
}

interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 100;
const DEFAULT_TTL_MS = 60_000;

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();

function createAbortError(signal?: AbortSignal): unknown {
  if (signal?.reason !== undefined) return signal.reason;
  if (typeof DOMException !== 'undefined') {
    return new DOMException('The operation was aborted.', 'AbortError');
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

function getValidEntry(url: string): CacheEntry | undefined {
  const entry = cache.get(url);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    cache.delete(url);
    return undefined;
  }
  // Refresh LRU recency
  cache.delete(url);
  cache.set(url, entry);
  return entry;
}

function setCacheEntry(url: string, data: unknown, ttlMs: number): void {
  if (ttlMs <= 0) return;
  const now = Date.now();
  if (cache.has(url)) {
    cache.delete(url);
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    // Evict expired entries first
    for (const [key, entry] of cache) {
      if (now >= entry.expiresAt) {
        cache.delete(key);
      }
    }
    // If still at capacity, evict the least-recently-used entry
    while (cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      cache.delete(oldestKey);
    }
  }
  cache.set(url, { data, expiresAt: now + ttlMs });
}

function raceWithSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(createAbortError(signal));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(createAbortError(signal));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

/**
 * Synchronously reads a fresh cached entry if present and not expired.
 * Allows components to render immediately on repeat or prefetched visits.
 */
export function getCachedJson<T>(url: string): T | undefined {
  const entry = getValidEntry(url);
  return entry ? (entry.data as T) : undefined;
}

/**
 * Fetches JSON with bounded in-memory TTL caching (100 entries, 60s default)
 * and singleflight in-flight deduplication.
 *
 * Caller AbortSignals abort only the caller's await without cancelling shared
 * in-flight requests for other consumers or prefetches.
 */
export function fetchCachedJson<T>(
  url: string,
  opts?: FetchCachedJsonOptions,
): Promise<T> {
  const ttlMs = opts?.ttlMs ?? DEFAULT_TTL_MS;
  const force = opts?.force ?? false;
  const signal = opts?.signal;

  if (signal?.aborted) {
    return Promise.reject(createAbortError(signal));
  }

  if (!force) {
    const hit = getValidEntry(url);
    if (hit !== undefined) {
      return Promise.resolve(hit.data as T);
    }
    const existing = inFlight.get(url);
    if (existing) {
      return raceWithSignal(existing as Promise<T>, signal);
    }
  } else {
    cache.delete(url);
  }

  const sharedPromise: Promise<T> = fetch(url, { ...(force ? { cache: 'no-store' as const } : {}), signal: AbortSignal.timeout(60_000) })
    .then(async (res) => {
      if (!res.ok) {
        throw new ApiFetchError(url, res.status);
      }
      const data = (await res.json()) as T;
      // Only populate cache if this request was not superseded or invalidated
      if (inFlight.get(url) === sharedPromise) {
        setCacheEntry(url, data, ttlMs);
      }
      return data;
    })
    .finally(() => {
      if (inFlight.get(url) === sharedPromise) {
        inFlight.delete(url);
      }
    });

  inFlight.set(url, sharedPromise);
  return raceWithSignal(sharedPromise, signal);
}

/**
 * Silent background prefetch. No-op if already cached or in-flight;
 * swallows all errors cleanly.
 */
export function prefetchJson(url: string, ttlMs = DEFAULT_TTL_MS): void {
  if (!url) return;
  if (getValidEntry(url) !== undefined || inFlight.has(url)) return;
  void fetchCachedJson(url, { ttlMs }).catch(() => {});
}

/**
 * Clears cached and in-flight entries matching urlPrefix,
 * or clears the entire cache if urlPrefix is omitted.
 */
export function invalidateApiCache(urlPrefix?: string): void {
  if (!urlPrefix) {
    cache.clear();
    inFlight.clear();
    return;
  }
  for (const key of cache.keys()) {
    if (key.startsWith(urlPrefix)) {
      cache.delete(key);
    }
  }
  for (const key of inFlight.keys()) {
    if (key.startsWith(urlPrefix)) {
      inFlight.delete(key);
    }
  }
}

/**
 * #6 Stale-While-Revalidate helper:
 * Immediately returns cached data (even if stale) while silently revalidating
 * in the background and calling `onUpdate` when fresh data arrives.
 */
export async function fetchSWR<T>(
  url: string,
  onUpdate: (fresh: T) => void,
  opts?: { ttlMs?: number; signal?: AbortSignal },
): Promise<T> {
  const existing = cache.get(url);
  if (existing) {
    const isFresh = Date.now() < existing.expiresAt;
    if (!isFresh) {
      fetchCachedJson<T>(url, { ttlMs: opts?.ttlMs, force: true, signal: opts?.signal })
        .then((fresh) => onUpdate(fresh))
        .catch(() => {});
    }
    return existing.data as T;
  }
  return fetchCachedJson<T>(url, { ttlMs: opts?.ttlMs, signal: opts?.signal });
}

/**
 * #19 Generates a unique Idempotency-Key for safe retriable POST mutations.
 */
export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const preloadedRoutes = new Set<string>();

/**
 * #7 Route chunk pre-rendering/preloading on link hover/focus.
 */
export function preloadRoute(path: string): void {
  const key = path.split('?')[0].toLowerCase();
  if (preloadedRoutes.has(key)) return;
  preloadedRoutes.add(key);
  if (key.startsWith('/leaderboard')) void import('../pages/Leaderboard');
  else if (key.startsWith('/compare')) void import('../pages/Compare');
  else if (key.startsWith('/tools')) void import('../pages/Tools');
  else if (key.startsWith('/dashboard')) void import('../pages/Dashboard');
  else if (key.startsWith('/player/')) void import('../pages/PlayerProfile');
  else if (key.startsWith('/match/')) void import('../pages/MatchDetail');
}
