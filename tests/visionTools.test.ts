import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addSteamFallback, lookupItemMarketPrice, rankCarePackageItems } from '../server/routes/visionTools';
import { parseSteamUsd } from '../server/services/steamMarketPrices';

test('Steam fallback prices only missing marketable drops and preserves each source', async () => {
  const raw = ['Kilowatt Case', 'Genesis Terminal', 'Charm Removal Pack'].map(marketHashName => ({
    marketHashName, displayName: marketHashName, category: 'other' as const,
  }));
  const requests: string[] = [];
  const initial = rankCarePackageItems(raw, new Map([['Kilowatt Case', 1]])).items;
  const { items } = await addSteamFallback(initial, async name => {
    requests.push(name);
    return 2;
  });
  assert.deepEqual(requests, ['Sealed Genesis Terminal']);
  assert.deepEqual(items.map(item => [item.priceProvider, item.marketable, item.recommended]), [
    ['steam', true, true], ['skinport', true, true], [null, false, false],
  ]);
  assert.equal(parseSteamUsd('$1,234.50'), 1234.5);
  assert.equal(parseSteamUsd('€1,23'), null);
});

test('Dead Hand terminal OCR aliases use the official name in both markets', async () => {
  const official = 'Sealed Dead Hand Terminal';
  const drop = {
    displayName: 'Terminal Dead Hand Selado',
    marketHashName: 'Sealed Terminal Dead Hand',
    category: 'charm' as const,
  };
  const fromSkinport = rankCarePackageItems([drop], new Map([[official, 0.4]])).items[0];
  assert.equal(fromSkinport.marketHashName, official);
  assert.equal(fromSkinport.category, 'other');
  assert.equal(fromSkinport.priceProvider, 'skinport');
  const missing = rankCarePackageItems([drop], new Map()).items;
  const fromSteam = await addSteamFallback(missing, async name => {
    assert.equal(name, official);
    return 0.19;
  });
  assert.equal(fromSteam.items[0].priceProvider, 'steam');
});

test('known wear uses Steam when Skinport only quotes a different wear', async () => {
  const name = 'Souvenir XM1014 | Jungle';
  const prices = new Map([[`${name} (Minimal Wear)`, 120]]);
  const { items } = rankCarePackageItems([
    { displayName: name, marketHashName: name, category: 'skin', wear: 'Field-Tested' },
  ], prices);
  assert.equal(lookupItemMarketPrice(prices, `${name} (Field-Tested)`).priceUsd, null);
  const result = await addSteamFallback(items, async queriedName => {
    assert.equal(queriedName, `${name} (Field-Tested)`);
    return 82.87;
  });
  assert.equal(result.items[0].priceProvider, 'steam');
  assert.equal(result.items[0].priceUsd, 82.87);
});

test('lookupItemMarketPrice matches exact cases, wear ranges for skins, and never fabricates missing prices', () => {
  const prices = new Map<string, number>([
    ['Kilowatt Case', 0.85],
    ['AK-47 | Slate (Factory New)', 10.5],
    ['AK-47 | Slate (Minimal Wear)', 4.2],
    ['AK-47 | Slate (Field-Tested)', 2.4],
    ['AK-47 | Slate (Battle-Scarred)', 1.8],
    ['Sealed Graffiti | Recoil AK-47 (Wire Blue)', 0.03],
  ]);

  const exactCase = lookupItemMarketPrice(prices, 'Kilowatt Case');
  assert.equal(exactCase.priceUsd, 0.85);
  assert.equal(exactCase.isRange, false);

  const skinRange = lookupItemMarketPrice(prices, 'AK-47 | Slate');
  assert.equal(skinRange.priceUsd, 2.4);
  assert.equal(skinRange.minPriceUsd, 1.8);
  assert.equal(skinRange.maxPriceUsd, 10.5);
  assert.equal(skinRange.isRange, true);

  const graffiti = lookupItemMarketPrice(prices, 'Recoil AK-47 (Wire Blue)');
  assert.equal(graffiti.priceUsd, 0.03);

  const similarItems = new Map([
    ['Sealed Genesis Terminal', 0.05],
    ['Charm Removal Pack Bundle', 3.50],
  ]);
  assert.equal(lookupItemMarketPrice(similarItems, 'Genesis Terminal').matchedMarketName, 'Sealed Genesis Terminal');
  assert.equal(lookupItemMarketPrice(similarItems, 'Charm Removal Pack').priceUsd, null);

  const missing = lookupItemMarketPrice(prices, 'Nonexistent Mythical Item 9999');
  assert.equal(missing.priceUsd, null);
});

test('rankCarePackageItems ranks all 4 weekly drops descending and marks Top 2 picks', () => {
  const prices = new Map<string, number>([
    ['Dreams & Nightmares Case', 1.45],
    ['MP9 | Featherweight (Field-Tested)', 0.14],
    ['Sealed Graffiti | GGWP (Bazooka Pink)', 0.03],
    ['Recoil Case', 0.24],
  ]);

  const result = rankCarePackageItems(
    [
      { displayName: 'Grafite GGWP', marketHashName: 'Sealed Graffiti | GGWP (Bazooka Pink)', category: 'graffiti' },
      { displayName: 'MP9 | Peso Pena', marketHashName: 'MP9 | Featherweight', category: 'skin' },
      { displayName: 'Caixa Sonhos e Pesadelos', marketHashName: 'Dreams & Nightmares Case', category: 'case' },
      { displayName: 'Caixa Recoil', marketHashName: 'Recoil Case', category: 'case' },
    ],
    prices
  );

  assert.equal(result.items[0].marketHashName, 'Dreams & Nightmares Case');
  assert.equal(result.items[0].recommended, true);
  assert.equal(result.items[0].rank, 1);

  assert.equal(result.items[1].marketHashName, 'Recoil Case');
  assert.equal(result.items[1].recommended, true);
  assert.equal(result.items[1].rank, 2);

  assert.equal(result.items[2].recommended, false);
  assert.equal(result.items[3].recommended, false);
  assert.equal(result.top2TotalUsd, 1.69);
});
