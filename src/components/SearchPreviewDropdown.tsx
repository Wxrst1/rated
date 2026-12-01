import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getFaceitIcon, getPremierBadge, getPremierColor } from '../lib/ranks';
import {
  clearRecentSearches,
  getRecentSearches,
  saveRecentSearch,
  type SearchPreviewPlayer,
} from '../lib/recentSearches';

function PlayerPreviewRow({
  player,
  onSelect,
}: {
  player: SearchPreviewPlayer;
  onSelect: (p: SearchPreviewPlayer) => void;
}) {
  const tone = player.statusTone || 'offline';
  const dotClass =
    tone === 'ingame'
      ? 'bg-[var(--rg-good)]'
      : tone === 'online'
        ? 'bg-[var(--rg-series-2)]'
        : 'bg-[var(--rg-text-3)]';
  const statusTextClass =
    tone === 'ingame'
      ? 'text-[var(--rg-good)]'
      : tone === 'online'
        ? 'text-[var(--rg-series-2)]'
        : 'text-[var(--rg-text-3)]';

  const premier = typeof player.premierRating === 'number' && player.premierRating > 100 ? player.premierRating : null;
  const faceitElo = typeof player.faceitElo === 'number' && player.faceitElo > 0 ? player.faceitElo : null;
  const faceitLvl = typeof player.faceitLevel === 'number' && player.faceitLevel > 0 ? player.faceitLevel : null;

  return (
    <button
      type="button"
      onMouseDown={(e) => {
        e.preventDefault();
        onSelect(player);
      }}
      className="flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors duration-150 hover:bg-white/[0.06] focus-visible:bg-white/[0.08] focus-visible:outline-none"
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="relative h-9 w-9 shrink-0">
          {player.avatar ? (
            <img
              src={player.avatar}
              alt=""
              className="h-9 w-9 rounded-md border border-white/15 object-cover"
              loading="lazy"
            />
          ) : (
            <span className="flex h-9 w-9 items-center justify-center rounded-md border border-white/15 bg-white/[0.05] font-mono text-xs font-bold text-[var(--rg-text-3)]">
              ?
            </span>
          )}
          <span
            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--rg-n-950)] ${dotClass}`}
            aria-hidden="true"
          />
        </div>
        <div className="min-w-0">
          <div className="truncate font-sans text-sm font-bold text-white leading-tight">{player.name}</div>
          <div className={`mt-0.5 truncate font-sans text-xs font-medium leading-tight ${statusTextClass}`}>
            {player.status || 'Offline'}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {premier && (
          <span className="relative inline-flex items-center justify-center">
            <img src={getPremierBadge(premier)} alt={`Premier ${premier}`} className="h-6 w-auto" />
            <span
              className="absolute inset-0 flex items-center justify-center pl-2.5 font-display text-xs font-bold tabular-nums leading-none"
              style={{ color: getPremierColor(premier) }}
            >
              {premier.toLocaleString('en-US')}
            </span>
          </span>
        )}
        {faceitElo && (
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-white tabular-nums">
            {faceitLvl && (
              <img
                src={getFaceitIcon(faceitLvl)}
                alt={`FACEIT Level ${faceitLvl}`}
                className="h-5 w-5 shrink-0 object-contain"
              />
            )}
            <span>{faceitElo}</span>
          </span>
        )}
      </div>
    </button>
  );
}

export default function SearchPreviewDropdown({
  query,
  open,
  onSelectPlayer,
}: {
  query: string;
  open: boolean;
  onSelectPlayer: (player: SearchPreviewPlayer) => void;
}) {
  const [recent, setRecent] = useState<SearchPreviewPlayer[]>([]);
  const [results, setResults] = useState<SearchPreviewPlayer[]>([]);
  const [searching, setSearching] = useState(false);

  const trimmed = query.trim();

  useEffect(() => {
    if (open) {
      setRecent(getRecentSearches());
    }
  }, [open]);

  useEffect(() => {
    if (!open || trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    setSearching(true);

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/search/preview?query=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Search failed');
        const json = await res.json();
        if (controller.signal.aborted) return;
        if (json && Array.isArray(json.results) && json.results.length > 0) {
          setResults(json.results);
        } else if (json && json.steamId) {
          setResults([
            {
              steamId: json.steamId,
              name: json.name,
              avatar: json.avatar || null,
              status: json.status || 'Offline',
              statusTone: 'offline',
            },
          ]);
        } else {
          setResults([]);
        }
      } catch {
        if (!controller.signal.aborted) setResults([]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed, open]);

  if (!open) return null;

  const handleSelect = (player: SearchPreviewPlayer) => {
    const updated = saveRecentSearch(player);
    setRecent(updated);
    onSelectPlayer(player);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    clearRecentSearches();
    setRecent([]);
  };

  // Mode 1: Active query -> show spinner or live preview results
  if (trimmed.length >= 2) {
    if (searching) {
      return (
        <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-white/15 bg-[var(--rg-n-950)]/98 shadow-2xl backdrop-blur-md">
          <div className="flex items-center gap-2.5 px-4 py-3 font-sans text-sm text-[var(--rg-text-2)]">
            <Loader2 size={15} className="animate-spin text-[var(--rg-accent)]" aria-hidden="true" />
            <span>Searching...</span>
          </div>
        </div>
      );
    }
    if (results.length === 0) return null;
    return (
      <div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-80 overflow-y-auto rounded-xl border border-white/15 bg-[var(--rg-n-950)]/98 divide-y divide-white/[0.06] shadow-2xl backdrop-blur-md">
        {results.map((p) => (
          <PlayerPreviewRow key={p.steamId} player={p} onSelect={handleSelect} />
        ))}
      </div>
    );
  }

  // Mode 2: Empty query -> show Recent Searches
  if (recent.length === 0) return null;

  return (
    <div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-80 overflow-y-auto rounded-xl border border-white/15 bg-[var(--rg-n-950)]/98 shadow-2xl backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2">
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--rg-text-3)]">
          Recent Searches
        </span>
        <button
          type="button"
          onMouseDown={handleClear}
          className="cursor-pointer font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-accent)] hover:underline"
        >
          Clear
        </button>
      </div>
      <div className="divide-y divide-white/[0.06]">
        {recent.map((p) => (
          <PlayerPreviewRow key={p.steamId} player={p} onSelect={handleSelect} />
        ))}
      </div>
    </div>
  );
}
