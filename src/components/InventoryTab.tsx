import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Lock, Package, RefreshCw, Search } from 'lucide-react';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { Switch } from '@astryxdesign/core/Switch';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { fetchCachedJson, invalidateApiCache } from '../lib/apiCache';

export interface InventoryItem {
  assetId: string;
  name: string;
  marketHashName: string;
  wear: string | null;
  statTrak: boolean;
  souvenir: boolean;
  rarityName: string;
  rarityColor: string;
  rarityOrder: number;
  category: 'weapons' | 'cases' | 'stickers' | 'medals' | 'other';
  tradable: boolean;
  marketable: boolean;
  priceUsd?: number | null;
  iconUrl: string;
  marketUrl: string | null;
}

interface InventoryResponse {
  steamId: string;
  visibility: 'public' | 'private';
  totalCount: number;
  totalValueUsd?: number;
  items: InventoryItem[];
}

type CategoryFilter = 'all' | 'weapons' | 'cases' | 'stickers' | 'medals';
type SortMode = 'price' | 'rarity' | 'name' | 'category';

const WEAR_SHORT: Record<string, string> = {
  'Factory New': 'FACTORY NEW',
  'Minimal Wear': 'MINIMAL WEAR',
  'Field-Tested': 'FIELD-TESTED',
  'Well-Worn': 'WELL-WORN',
  'Battle-Scarred': 'BATTLE-SCARRED',
};

export default function InventoryTab({ steamId }: { steamId: string }) {
  const [data, setData] = useState<InventoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [sortBy, setSortBy] = useState<SortMode>('price');
  const [stackDuplicates, setStackDuplicates] = useState(false);

  const loadInventory = async (force = false) => {
    const url = `/api/player/${encodeURIComponent(steamId)}/inventory${force ? '?fresh=1' : ''}`;
    if (force) {
      invalidateApiCache(`/api/player/${encodeURIComponent(steamId)}/inventory`);
    }
    setLoading(true);
    setError(null);
    try {
      const result = await fetchCachedJson<InventoryResponse>(url, {
        ttlMs: 10 * 60 * 1000,
        force,
      });
      setData(result);
    } catch (err: any) {
      setError(err?.message || 'Could not load Steam inventory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadInventory(false);
  }, [steamId]);

  const displayedItems = useMemo(() => {
    const raw = data?.items ?? [];
    const q = query.trim().toLowerCase();
    const filtered = raw.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.marketHashName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sortBy === 'price') {
        return (b.priceUsd ?? -1) - (a.priceUsd ?? -1) || b.rarityOrder - a.rarityOrder || a.name.localeCompare(b.name);
      }
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'category') {
        return a.category.localeCompare(b.category) || (b.priceUsd ?? -1) - (a.priceUsd ?? -1) || a.name.localeCompare(b.name);
      }
      return b.rarityOrder - a.rarityOrder || (b.priceUsd ?? -1) - (a.priceUsd ?? -1) || a.name.localeCompare(b.name);
    });

    if (!stackDuplicates) {
      return sorted.map((item) => ({ item, count: 1 }));
    }

    const grouped = new Map<string, { item: InventoryItem; count: number }>();
    for (const item of sorted) {
      const key = item.marketHashName || item.name;
      const existing = grouped.get(key);
      if (existing) existing.count += 1;
      else grouped.set(key, { item, count: 1 });
    }
    return Array.from(grouped.values());
  }, [data, query, category, sortBy, stackDuplicates]);

  const counts = useMemo(() => {
    const items = data?.items ?? [];
    return {
      all: items.length,
      weapons: items.filter((i) => i.category === 'weapons').length,
      cases: items.filter((i) => i.category === 'cases').length,
      stickers: items.filter((i) => i.category === 'stickers').length,
      medals: items.filter((i) => i.category === 'medals').length,
    };
  }, [data]);

  return (
    <section
      aria-label="CS2 Inventory"
      className="space-y-4 rounded-xl border border-white/10 bg-[var(--rg-surface)] p-4 sm:p-5"
    >
      {/* Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--rg-text-3)]"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search items by name..."
              aria-label="Search inventory items by name"
              className="h-9 w-full rounded-lg border border-white/10 bg-[var(--rg-n-950)]/75 pl-9 pr-3 text-xs text-white placeholder:text-[var(--rg-text-3)] focus:border-[var(--rg-accent)] focus:outline-none"
            />
          </div>

          <SegmentedControl
            label="Inventory category"
            size="sm"
            value={category}
            onChange={(val) => setCategory(val as CategoryFilter)}
          >
            <SegmentedControlItem value="all" label={`All (${counts.all})`} />
            <SegmentedControlItem value="weapons" label={`Skins (${counts.weapons})`} />
            <SegmentedControlItem value="cases" label={`Cases (${counts.cases})`} />
            <SegmentedControlItem value="stickers" label={`Stickers (${counts.stickers})`} />
            <SegmentedControlItem value="medals" label={`Medals (${counts.medals})`} />
          </SegmentedControl>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Switch
            label="Stack"
            size="sm"
            labelPosition="start"
            value={stackDuplicates}
            onChange={setStackDuplicates}
          />

          <Selector
            label="Sort inventory"
            size="sm"
            value={sortBy}
            onChange={(val) => setSortBy(val as SortMode)}
            options={[
              { value: 'price', label: 'Sort: Price' },
              { value: 'rarity', label: 'Sort: Rarity' },
              { value: 'name', label: 'Sort: Name' },
              { value: 'category', label: 'Sort: Type' },
            ]}
          />

          <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[var(--rg-n-950)]/75 px-3 py-1.5 font-mono text-xs tabular-nums">
            <span className="text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">Total</span>
            <span className="font-bold text-[var(--rg-accent)]">
              {typeof data?.totalValueUsd === 'number' && data.totalValueUsd > 0
                ? `$${data.totalValueUsd >= 100 ? Math.round(data.totalValueUsd).toLocaleString() : data.totalValueUsd.toFixed(2)}`
                : `${(data?.totalCount ?? 0).toLocaleString()} items`}
            </span>
          </div>

          <Tooltip content="Refresh Steam inventory" delay={100}>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadInventory(true)}
              aria-label="Refresh Steam inventory"
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[var(--rg-n-950)]/75 text-[var(--rg-text-2)] transition-colors duration-150 hover:border-[var(--rg-accent)]/40 hover:text-[var(--rg-accent)] disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* Body States */}
      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 12 }, (_, idx) => (
            <div
              key={idx}
              className="rated-skeleton h-52 rounded-xl border border-white/10"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-white/10 bg-[var(--rg-n-950)]/60 p-8 text-center">
          <p className="text-sm font-semibold text-white">{error}</p>
          <button
            type="button"
            onClick={() => void loadInventory(true)}
            className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--rg-accent)]/40 bg-[color-mix(in_srgb,var(--rg-accent)_10%,transparent)] px-3 py-1.5 font-mono text-xs font-bold text-[var(--rg-accent)]"
          >
            <RefreshCw size={13} aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : data?.visibility === 'private' ? (
        <div className="rounded-xl border border-white/10 bg-[var(--rg-n-950)]/60 p-10 text-center">
          <Lock size={24} aria-hidden="true" className="mx-auto text-[var(--rg-text-3)]" />
          <p className="mt-2.5 text-sm font-semibold text-white">Steam inventory is private</p>
          <p className="mt-1 text-xs text-[var(--rg-text-2)]">
            This player&apos;s CS2 inventory is set to private or friends-only on Steam.
          </p>
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[var(--rg-n-950)]/60 p-10 text-center">
          <Package size={24} aria-hidden="true" className="mx-auto text-[var(--rg-text-3)]" />
          <p className="mt-2.5 text-sm font-semibold text-white">No matching items</p>
          <p className="mt-1 text-xs text-[var(--rg-text-2)]">
            Try clearing your search or switching category filters.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {displayedItems.map(({ item, count }) => {
            const wearLabel = item.wear
              ? WEAR_SHORT[item.wear] ?? item.wear.toUpperCase()
              : item.rarityName.toUpperCase();
            return (
              <article
                key={item.assetId}
                className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-white/10 bg-[var(--rg-n-950)]/75 transition-colors duration-150 hover:border-white/25"
              >
                {/* Top badges */}
                <div className="flex items-center justify-between gap-1 px-2.5 pt-2">
                  <div className="flex items-center gap-1">
                    {item.statTrak && (
                      <span className="rounded border border-[var(--rg-warn)]/40 bg-[var(--rg-warn-soft)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--rg-warn)]">
                        ST™
                      </span>
                    )}
                    {item.souvenir && (
                      <span className="rounded border border-[var(--rg-accent)]/40 bg-[color-mix(in_srgb,var(--rg-accent)_10%,transparent)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--rg-accent)]">
                        SV
                      </span>
                    )}
                    {count > 1 && (
                      <span className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-white">
                        ×{count}
                      </span>
                    )}
                  </div>
                  {item.marketUrl && (
                    <Tooltip content="View on Steam Community Market" delay={80}>
                      <a
                        href={item.marketUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`View ${item.marketHashName} on Steam Market`}
                        className="inline-flex size-6 items-center justify-center rounded border border-white/10 bg-white/[0.04] text-[var(--rg-text-3)] transition-colors duration-150 hover:border-[var(--rg-accent)]/40 hover:text-[var(--rg-accent)]"
                      >
                        <ExternalLink size={11} aria-hidden="true" />
                      </a>
                    </Tooltip>
                  )}
                </div>

                {/* Item Artwork */}
                <div className="flex h-32 items-center justify-center px-3 py-2">
                  {item.iconUrl ? (
                    <img
                      src={item.iconUrl}
                      alt={item.marketHashName}
                      loading="lazy"
                      className="max-h-full max-w-full object-contain drop-shadow-[0_8px_16px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:scale-105"
                    />
                  ) : (
                    <Package size={28} aria-hidden="true" className="text-[var(--rg-text-3)]" />
                  )}
                </div>

                {/* Item Metadata */}
                <div className="space-y-1.5 px-2.5 pb-2.5">
                  <Tooltip content={item.marketHashName} delay={120}>
                    <h3 className="truncate text-xs font-semibold text-white">
                      {item.name}
                    </h3>
                  </Tooltip>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[11px] text-[var(--rg-text-2)]">
                      {wearLabel}
                    </span>
                    <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-[var(--rg-accent)]">
                      {typeof item.priceUsd === 'number' && item.priceUsd > 0
                        ? `$${(item.priceUsd * count).toFixed(2)}`
                        : item.tradable
                          ? '—'
                          : 'Locked'}
                    </span>
                  </div>
                </div>

                {/* CS2 Official Rarity Bottom Strip */}
                <div
                  aria-hidden="true"
                  className="h-[3px] w-full"
                  style={{ backgroundColor: item.rarityColor }}
                />
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
