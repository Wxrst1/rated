const cache = new Map<string, { expiresAt: number; price: Promise<number | null> }>();
const recentRequests: number[] = [];
let retryAfter = 0;

export function parseSteamUsd(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\$(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(value.trim())) return null;
  const price = Number(value.trim().slice(1).replaceAll(',', ''));
  return Number.isFinite(price) && price > 0 ? price : null;
}

export async function getSteamMarketPrice(name: string): Promise<number | null> {
  const now = Date.now();
  const cached = cache.get(name);
  if (cached && cached.expiresAt > now) return cached.price;
  while (recentRequests.length && recentRequests[0] <= now - 60_000) recentRequests.shift();
  if (!name || name.length > 200 || now < retryAfter || recentRequests.length >= 12) return null;
  recentRequests.push(now);

  const url = new URL('https://steamcommunity.com/market/priceoverview/');
  url.search = new URLSearchParams({ appid: '730', currency: '1', market_hash_name: name }).toString();
  const entry = {
    expiresAt: now + 30 * 60_000,
    price: fetch(url, { signal: AbortSignal.timeout(3500), redirect: 'error' }).then(async response => {
      if (!response.ok) {
        if (response.status === 429) retryAfter = Date.now() + 60_000;
        throw new Error('Steam catalog unavailable');
      }
      const result = await response.json();
      return result?.success === true ? parseSteamUsd(result.lowest_price) : null;
    }).catch(() => {
      entry.expiresAt = Date.now() + 60_000;
      return null;
    }),
  };
  if (cache.size >= 500) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(name, entry);
  return entry.price;
}
