const SKINPORT_PRICES_URL = 'https://api.skinport.com/v1/items?app_id=730&currency=USD';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

let priceMap: Map<string, number> | null = null;
let expiresAt = 0;
let retryAfter = 0;
let inflight: Promise<Map<string, number>> | null = null;

export async function getSkinPrices(): Promise<Map<string, number>> {
  if (priceMap && Date.now() < expiresAt) {
    return priceMap;
  }
  if (inflight) {
    return inflight;
  }

  if (Date.now() < retryAfter) return priceMap ?? new Map<string, number>();

  inflight = (async () => {
    try {
      const controller = { signal: AbortSignal.timeout(8000) };
      const res = await fetch(SKINPORT_PRICES_URL, {
        signal: controller.signal,
        headers: {
          'Accept-Encoding': 'br',
          'User-Agent': 'Mozilla/5.0 (compatible; RatedGG/1.0)',
        },
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const items: any[] = await res.json();
      const next = new Map<string, number>();
      if (Array.isArray(items)) {
        for (const item of items) {
          const name = item?.market_hash_name;
          const minP = typeof item?.min_price === 'number' && item.min_price > 0 ? item.min_price : null;
          const sugP = typeof item?.suggested_price === 'number' && item.suggested_price > 0 ? item.suggested_price : null;
          // Use the lower of min_price and suggested_price when both exist so Skinport's ~$0.18
          // minimum listing floor never inflates 3-cent cases, stickers, or graffitis.
          const rawPrice =
            minP !== null && sugP !== null
              ? Math.min(minP, sugP)
              : minP ?? sugP;
          if (name && rawPrice !== null) {
            next.set(String(name), rawPrice);
          }
        }
      }
      if (!next.size) throw new Error('No usable catalog prices');
      priceMap = next;
      expiresAt = Date.now() + CACHE_TTL_MS;
      return next;
    } catch (error) {
      retryAfter = Date.now() + 60_000;
      console.warn('[Skinport] Price catalog refresh failed:', error instanceof Error ? error.message : 'Unknown error');
      return priceMap ?? new Map<string, number>();
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

export function formatUsd(value: number): string {
  if (value >= 100) return `$${Math.round(value).toLocaleString()}`;
  return `$${value.toFixed(2)}`;
}
