import express, { type Express } from 'express';
import { ApiError, GoogleGenAI, Type, type GenerateContentParameters } from '@google/genai';
import { getSteamMarketPrice } from '../services/steamMarketPrices';
import { getSkinPrices } from '../services/skinPrices';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const VISION_RATE_WINDOW_MS = 10 * 60 * 1000;
const VISION_RATE_MAX = 15;

const STANDARD_WEARS = [
  'Factory New',
  'Minimal Wear',
  'Field-Tested',
  'Well-Worn',
  'Battle-Scarred',
] as const;

export interface PricedDropItem {
  displayName: string;
  marketHashName: string;
  category: 'case' | 'skin' | 'graffiti' | 'charm' | 'sticker' | 'other';
  wear: string | null;
  priceUsd: number | null;
  minPriceUsd: number | null;
  maxPriceUsd: number | null;
  isRange: boolean;
  matchedMarketName: string | null;
  priceProvider: 'skinport' | 'steam' | null;
  marketable: boolean;
  recommended: boolean;
  rank: number;
}

function normalizeMarketKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[™★]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalMarketName(name: string): string {
  switch (normalizeMarketKey(name)) {
    case 'genesis terminal':
      return 'Sealed Genesis Terminal';
    case 'sealed terminal dead hand':
    case 'terminal dead hand selado':
    case 'sealed dead hand terminal':
      return 'Sealed Dead Hand Terminal';
    default:
      return name;
  }
}

export function lookupItemMarketPrice(
  priceMap: Map<string, number>,
  marketHashName: string,
  wear?: string | null
): {
  priceUsd: number | null;
  minPriceUsd: number | null;
  maxPriceUsd: number | null;
  isRange: boolean;
  matchedMarketName: string | null;
} {
  const marketName = String(marketHashName || '').trim();
  const explicitWear = STANDARD_WEARS.find(value => value.toLowerCase() === wear?.trim().toLowerCase());
  const hasWearSuffix = STANDARD_WEARS.some(value => marketName.toLowerCase().endsWith(`(${value.toLowerCase()})`));
  const raw = marketName && explicitWear && !hasWearSuffix ? `${marketName} (${explicitWear})` : marketName;
  if (!raw || priceMap.size === 0) {
    return { priceUsd: null, minPriceUsd: null, maxPriceUsd: null, isRange: false, matchedMarketName: null };
  }

  const direct = priceMap.get(raw);
  if (typeof direct === 'number' && Number.isFinite(direct) && direct > 0) {
    return { priceUsd: direct, minPriceUsd: direct, maxPriceUsd: direct, isRange: false, matchedMarketName: raw };
  }

  const normalizedIndex = new Map<string, { key: string; price: number }>();
  for (const [k, v] of priceMap.entries()) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      normalizedIndex.set(normalizeMarketKey(k), { key: k, price: v });
    }
  }

  const normRaw = normalizeMarketKey(canonicalMarketName(raw));
  const exactNorm = normalizedIndex.get(normRaw);
  if (exactNorm) {
    return {
      priceUsd: exactNorm.price,
      minPriceUsd: exactNorm.price,
      maxPriceUsd: exactNorm.price,
      isRange: false,
      matchedMarketName: exactNorm.key,
    };
  }

  if (!normRaw.startsWith('sealed graffiti')) {
    const graffitiHit = normalizedIndex.get(`sealed graffiti | ${normRaw}`);
    if (graffitiHit) {
      return {
        priceUsd: graffitiHit.price,
        minPriceUsd: graffitiHit.price,
        maxPriceUsd: graffitiHit.price,
        isRange: false,
        matchedMarketName: graffitiHit.key,
      };
    }
  }

  if (hasWearSuffix || explicitWear) {
    return { priceUsd: null, minPriceUsd: null, maxPriceUsd: null, isRange: false, matchedMarketName: null };
  }
  const wearHits: Array<{ wear: string; key: string; price: number }> = [];
  for (const w of STANDARD_WEARS) {
    const hit = normalizedIndex.get(`${normRaw} (${w.toLowerCase()})`);
    if (hit) wearHits.push({ wear: w, key: hit.key, price: hit.price });
  }

  if (wearHits.length > 0) {
    const prices = wearHits.map((h) => h.price).sort((a, b) => a - b);
    const ftHit = wearHits.find((h) => h.wear === 'Field-Tested');
    const estimate = ftHit ? ftHit.price : prices[Math.floor(prices.length / 2)];
    return {
      priceUsd: estimate,
      minPriceUsd: prices[0],
      maxPriceUsd: prices[prices.length - 1],
      isRange: prices.length > 1 && prices[0] !== prices[prices.length - 1],
      matchedMarketName: ftHit?.key ?? wearHits[0].key,
    };
  }

  return { priceUsd: null, minPriceUsd: null, maxPriceUsd: null, isRange: false, matchedMarketName: null };
}

export function rankCarePackageItems(
  rawItems: Array<{
    displayName: string;
    marketHashName: string;
    category: 'case' | 'skin' | 'graffiti' | 'charm' | 'sticker' | 'other';
    wear?: string | null;
  }>,
  priceMap: Map<string, number>
): { items: PricedDropItem[]; top2TotalUsd: number | null } {
  const priced = rawItems.slice(0, 6).map((item) => {
    const marketHashName = canonicalMarketName(String(item.marketHashName || item.displayName || '').trim());
    const name = normalizeMarketKey(marketHashName);
    const marketable = name !== 'charm removal pack' && name !== 'charm detachment pack';
    const lookup = lookupItemMarketPrice(marketable ? priceMap : new Map(), marketHashName, item.wear);
    return {
      displayName: String(item.displayName || item.marketHashName || 'Unknown item').trim(),
      marketHashName,
      category: name === 'sealed dead hand terminal'
        ? 'other' as const
        : item.category || 'other',
      wear: item.wear ? String(item.wear).trim() : null,
      ...lookup,
      marketable,
      priceProvider: lookup.priceUsd === null ? null : 'skinport' as const,
      recommended: false,
      rank: 0,
    };
  });

  return rankPricedDrops(priced);
}

export async function addSteamFallback(items: PricedDropItem[], lookup = getSteamMarketPrice) {
  const enriched = await Promise.all(items.map(async item => {
    if (!item.marketable || item.priceUsd !== null) return item;
    const wear = STANDARD_WEARS.find(value => value.toLowerCase() === item.wear?.toLowerCase());
    const raw = canonicalMarketName(item.marketHashName);
    const name = wear && !STANDARD_WEARS.some(value => raw.toLowerCase().endsWith(`(${value.toLowerCase()})`)) ? `${raw} (${wear})` : raw;
    const price = await lookup(name);
    if (price === null) return item;
    return { ...item, priceUsd: price, minPriceUsd: price, maxPriceUsd: price, matchedMarketName: name, priceProvider: 'steam' as const };
  }));
  return rankPricedDrops(enriched);
}

function rankPricedDrops(priced: PricedDropItem[]) {
  priced.sort((a, b) => (b.priceUsd ?? -1) - (a.priceUsd ?? -1));

  let recommendedCount = 0;
  let top2Sum = 0;
  for (let i = 0; i < priced.length; i++) {
    priced[i] = { ...priced[i], rank: i + 1, recommended: false };
    if (recommendedCount < 2 && priced[i].priceUsd !== null) {
      priced[i].recommended = true;
      top2Sum += priced[i].priceUsd!;
      recommendedCount++;
    }
  }

  return {
    items: priced,
    top2TotalUsd: recommendedCount > 0 ? Math.round(top2Sum * 100) / 100 : null,
  };
}

function parseDataUrlImage(input: unknown): { mimeType: string; data: string } | null {
  if (typeof input !== 'string') return null;
  const m = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(input.trim());
  if (!m) return null;
  const mimeType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  const cleanB64 = m[2].replace(/\s+/g, '');
  const approxBytes = Math.floor((cleanB64.length * 3) / 4);
  if (approxBytes <= 0 || approxBytes > MAX_IMAGE_BYTES) return null;
  return { mimeType, data: cleanB64 };
}

export function registerVisionTools(app: Express) {
  const ipHits = new Map<string, number[]>();

  app.post(
    '/api/tools/vision-scan',
    express.json({ limit: '6mb', type: ['application/json', 'application/vnd.rated.vision+json'] }),
    async (req, res) => {
      const now = Date.now();
      const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
      const prevHits = (ipHits.get(ip) || []).filter((ts) => now - ts < VISION_RATE_WINDOW_MS);
      if (prevHits.length >= VISION_RATE_MAX) {
        return res.status(429).json({ error: 'Too many screenshot scans. Please wait a few minutes.' });
      }
      prevHits.push(now);
      ipHits.set(ip, prevHits);
      if (ipHits.size > 1000) {
        for (const [k, list] of ipHits) {
          if (list.every((ts) => now - ts >= VISION_RATE_WINDOW_MS)) ipHits.delete(k);
        }
      }

      const parsedImg = parseDataUrlImage(req.body?.imageBase64);
      if (!parsedImg) {
        return res.status(400).json({ error: 'Invalid image. Upload or paste a PNG, JPG, or WebP screenshot under 5MB.' });
      }

      const geminiKey = process.env.GEMINI_API_KEY?.trim();
      if (!geminiKey) {
        return res.status(503).json({ error: 'Vision AI is not configured on this server (missing GEMINI_API_KEY).' });
      }

      const ai = new GoogleGenAI({ apiKey: geminiKey });

      try {
        const request: GenerateContentParameters = {
          model: 'gemini-2.5-flash',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType: parsedImg.mimeType,
                    data: parsedImg.data,
                  },
                },
                {
                  text:
                    'You are inspecting a Counter-Strike 2 Weekly Care Package (Drop Semanal) screenshot showing up to 4 selectable reward items (cases, weapon skins, sealed graffitis, charms, or stickers). ' +
                    'Read every reward item shown in the image regardless of game language (Portuguese, Spanish, English, etc.). ' +
                    'For each item, return its exact canonical English Steam Community Market name (`marketHashName`, e.g. "Kilowatt Case", "Dreams & Nightmares Case", "Recoil Case", "Revolution Case", "Gallery Case", "Fever Case", "AK-47 | Slate", "M4A4 | Magnesium", "Sealed Graffiti | Recoil AK-47 (Wire Blue)"), ' +
                    'the original visible label (`displayName`), its `category` ("case" | "skin" | "graffiti" | "charm" | "sticker" | "other"), and `wear` if explicitly visible on screen (otherwise null). ' +
                    'Do not invent items that are not visible in the screenshot.',
                },
              ],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      displayName: { type: Type.STRING },
                      marketHashName: { type: Type.STRING },
                      category: { type: Type.STRING },
                      wear: { type: Type.STRING, nullable: true },
                    },
                    required: ['displayName', 'marketHashName', 'category'],
                  },
                },
              },
              required: ['items'],
            },
          },
        };
        const response = await ai.models.generateContent(request).catch((err: unknown) => {
          if (!(err instanceof ApiError) || err.status !== 503) throw err;
          console.warn('[VisionTools] Gemini Flash unavailable. Retrying with Flash-Lite.');
          return ai.models.generateContent({ ...request, model: 'gemini-2.5-flash-lite' });
        });

        const text = response.text || '{}';
        const parsed = JSON.parse(text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1'));
        const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
        if (rawItems.length === 0) {
          return res.status(422).json({
            error: 'No CS2 Weekly Care Package items were detected in this screenshot. Try a clearer crop of the 4 reward cards.',
          });
        }

        const priceMap = await getSkinPrices();
        const ranked = await addSteamFallback(rankCarePackageItems(rawItems, priceMap).items);

        return res.json({
          mode: 'care-package',
          items: ranked.items,
          top2TotalUsd: ranked.top2TotalUsd,
          priceSource: 'Skinport market data (USD)',
          pricingAvailable: priceMap.size > 0,
        });
      } catch (err: any) {
        console.error('[VisionTools] Scan failed:', err?.message || err);
        return res.status(500).json({ error: 'Unable to analyze screenshot right now. Please try again.' });
      }
    }
  );
}
