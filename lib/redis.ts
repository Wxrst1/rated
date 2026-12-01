import Redis from 'ioredis';

const REDIS_URL = process.env.REDIS_URL;

let redis: Redis | null = null;
let lastErrorLogged = 0;

if (REDIS_URL) {
  try {
    redis = new Redis(REDIS_URL, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      retryStrategy(times) {
        if (times > 5) return 30_000;
        return Math.min(times * 500, 3000);
      },
    });
    redis.on('error', (err) => {
      const now = Date.now();
      if (now - lastErrorLogged > 30_000) {
        lastErrorLogged = now;
        console.warn('⚠️ Redis unavailable (using memory fallback):', err.message);
      }
    });
  } catch (e) {
    console.warn('⚠️ Redis Init Failure, falling back to memory.');
  }
}

const MEMORY_CACHE_MAX_ENTRIES = 500;
const memoryCache = new Map<string, { value: unknown; expiresAt: number }>();
const inFlight = new Map<string, Promise<unknown>>();

function setMemoryCache(key: string, value: unknown, ttlSeconds: number) {
  const now = Date.now();
  memoryCache.set(key, { value, expiresAt: now + ttlSeconds * 1000 });
  if (memoryCache.size > MEMORY_CACHE_MAX_ENTRIES) {
    for (const [k, entry] of memoryCache.entries()) {
      if (entry.expiresAt <= now) memoryCache.delete(k);
    }
    while (memoryCache.size > MEMORY_CACHE_MAX_ENTRIES) {
      const oldestKey = memoryCache.keys().next().value;
      if (!oldestKey) break;
      memoryCache.delete(oldestKey);
    }
  }
}

/**
 * Get cached data with fast in-memory fallback when Redis is not ready,
 * plus singleflight deduplication to prevent cache stampedes.
 */
export async function getCached<T>(key: string, fetcher: () => Promise<T>, ttlSeconds: number): Promise<T> {
  if (redis && redis.status === 'ready') {
    try {
      const cached = await redis.get(key);
      if (cached) return JSON.parse(cached) as T;
    } catch {}
  } else {
    const entry = memoryCache.get(key);
    if (entry && entry.expiresAt > Date.now()) {
      return entry.value as T;
    }
  }

  const pending = inFlight.get(key);
  if (pending) {
    return pending as Promise<T>;
  }

  const promise = (async () => {
    const fresh = await fetcher();
    if (fresh !== undefined && fresh !== null) {
      if (redis && redis.status === 'ready') {
        try {
          await redis.set(key, JSON.stringify(fresh), 'EX', ttlSeconds);
        } catch {}
      } else {
        setMemoryCache(key, fresh, ttlSeconds);
      }
    }
    return fresh;
  })();

  inFlight.set(key, promise);
  try {
    return await promise;
  } finally {
    inFlight.delete(key);
  }
}

export default redis;
