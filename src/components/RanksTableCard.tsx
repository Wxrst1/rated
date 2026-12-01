import { useEffect, useMemo, useState } from 'react';
import { Trophy } from 'lucide-react';
import { InfoTip } from '@astryxdesign/core/InfoTip';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { mapName } from './MatchCard';
import { getCompRankIcon, getCompRankName, getFaceitIcon, getPremierBadge, getPremierColor, getWingmanRankIcon, getWingmanRankName } from '../lib/ranks';
import { fetchCachedJson } from '../lib/apiCache';
import type { InventoryItem } from './InventoryTab';
import { cn } from '../lib/utils';

const KNOWN_MAP_ICONS = new Set([
  'ancient',
  'anubis',
  'cache',
  'dust2',
  'inferno',
  'mirage',
  'nuke',
  'overpass',
  'train',
  'vertigo',
]);

function getMapIconSrc(mapKey: string): string | null {
  if (mapKey === 'cbble' || mapKey === 'cobblestone') return '/maps/icons/de_cbble.png';
  return KNOWN_MAP_ICONS.has(mapKey) ? `/maps/icons/de_${mapKey}.webp` : null;
}

function PremierPill({ rating }: { rating: number }) {
  const badge = getPremierBadge(rating);
  const color = getPremierColor(rating);
  return (
    <span className="relative inline-flex h-[22px] w-[58px] items-center justify-center">
      {badge && (
        <img
          src={badge}
          alt=""
          aria-hidden="true"
          className="h-full w-full object-contain"
        />
      )}
      <span
        className="absolute inset-0 flex items-center justify-center pl-1.5 font-mono text-[11px] font-bold italic tracking-tight tabular-nums"
        style={{ color }}
      >
        {Math.round(rating).toLocaleString()}
      </span>
    </span>
  );
}

function PremierEmptyPill() {
  return (
    <span className="inline-flex h-[22px] w-[58px] items-center justify-center rounded border border-white/15 bg-white/[0.04] font-mono text-[11px] font-bold tracking-widest text-[var(--rg-text-3)]">
      ---
    </span>
  );
}

function UnrankedPill() {
  return (
    <span className="inline-flex h-[22px] w-[58px] items-center justify-center rounded border border-white/10 bg-white/[0.04] font-mono text-[11px] font-bold text-[var(--rg-text-3)]">
      ?
    </span>
  );
}

function SeasonCrestIcon({ seasonNumber, active }: { seasonNumber: number; active?: boolean }) {
  return (
    <svg
      viewBox="0 0 28 28"
      className="size-6 shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`rg-season-metal-${seasonNumber}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={active ? '#e6f2d0' : '#d5dde6'} />
          <stop offset="48%" stopColor={active ? '#9aa8b8' : '#7b8796'} />
          <stop offset="100%" stopColor="#3c4654" />
        </linearGradient>
        <linearGradient id={`rg-season-inner-${seasonNumber}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#262e39" />
          <stop offset="100%" stopColor="#12161d" />
        </linearGradient>
      </defs>
      {/* Faceted metallic diamond crest */}
      <polygon
        points="14,1.5 25.5,10.5 21.5,25 6.5,25 2.5,10.5"
        fill={`url(#rg-season-metal-${seasonNumber})`}
        stroke={active ? 'var(--rg-accent)' : 'rgba(255,255,255,0.28)'}
        strokeWidth={active ? '1.1' : '0.8'}
      />
      <polygon
        points="14,4.2 22.8,11.2 19.6,22.6 8.4,22.6 5.2,11.2"
        fill={`url(#rg-season-inner-${seasonNumber})`}
      />
      {/* Subtle diagonal sheen */}
      <polygon
        points="14,4.2 22.8,11.2 14,13.4 5.2,11.2"
        fill="rgba(255,255,255,0.08)"
      />
      <text
        x="14"
        y="18.2"
        textAnchor="middle"
        fill={active ? '#ffffff' : '#d7e0ea'}
        fontSize="12"
        fontWeight="900"
        fontStyle="italic"
        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
      >
        {seasonNumber}
      </text>
    </svg>
  );
}

const PREMIER_SEASONS = [
  { number: 1, label: 'Season 1', startSec: Date.parse('2023-09-27T00:00:00Z') / 1000, endSec: Date.parse('2025-01-28T23:59:59Z') / 1000 },
  { number: 2, label: 'Season 2', startSec: Date.parse('2025-01-29T00:00:00Z') / 1000, endSec: Date.parse('2025-07-14T23:59:59Z') / 1000 },
  { number: 3, label: 'Season 3', startSec: Date.parse('2025-07-15T00:00:00Z') / 1000, endSec: Date.parse('2026-01-20T23:59:59Z') / 1000 },
  { number: 4, label: 'Season 4', startSec: Date.parse('2026-01-21T00:00:00Z') / 1000, endSec: Date.parse('2026-07-06T23:59:59Z') / 1000 },
  { number: 5, label: 'Season 5', startSec: Date.parse('2026-07-07T00:00:00Z') / 1000, endSec: Number.POSITIVE_INFINITY, isCurrent: true },
];

const SEASON_WORD_MAP: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5 };

function parseMedalSeason(name: string): number | null {
  const m = /premier\s+season\s+(one|two|three|four|five|\d+)/i.exec(name);
  if (!m) return null;
  return SEASON_WORD_MAP[m[1].toLowerCase()] ?? null;
}

function matchTimestampSec(m: { time?: number; played_at?: string }): number | null {
  if (typeof m.time === 'number' && Number.isFinite(m.time) && m.time > 0) {
    return m.time > 1e12 ? Math.floor(m.time / 1000) : m.time;
  }
  if (m.played_at) {
    const ms = Date.parse(m.played_at);
    if (Number.isFinite(ms)) return Math.floor(ms / 1000);
  }
  return null;
}

export interface RanksTableCardProps {
  steamId?: string;
  premierRating?: number | null;
  wingmanRank?: number | null;
  faceit?: {
    level?: number;
    elo?: number;
    matches?: number;
    winRate?: number;
    url?: string;
  } | null;
  matches: Array<{
    map?: string;
    gameMode?: string;
    game_mode?: string;
    result?: string;
    time?: number;
    played_at?: string;
    premierRating?: number | null;
  }>;
  perMapRanks?: Array<{ map: number | string; rank: number; wins?: number }>;
  mapWinLoss?: Record<string, { wins?: number; losses?: number; ties?: number; total?: number }>;
}

const CS2_MAP_ID_TO_NAME: Record<number, string> = {
  1: 'de_dust2',
  2: 'de_inferno',
  3: 'de_mirage',
  4: 'de_nuke',
  5: 'de_overpass',
  6: 'de_vertigo',
  7: 'de_ancient',
  8: 'de_anubis',
  9: 'cs_office',
  10: 'cs_italy',
  11: 'de_train',
  12: 'de_cache',
  13: 'de_cbble',
};

const CORE_COMPETITIVE_MAPS = [
  'de_mirage',
  'de_inferno',
  'de_dust2',
  'de_nuke',
  'de_ancient',
  'de_anubis',
  'de_overpass',
  'de_vertigo',
  'de_train',
  'de_cache',
  'de_cbble',
] as const;

const COMP_RANK_SHORT: Record<number, string> = {
  1: 'S I',
  2: 'S II',
  3: 'S III',
  4: 'S IV',
  5: 'SE',
  6: 'SEM',
  7: 'GN I',
  8: 'GN II',
  9: 'GN III',
  10: 'GNM',
  11: 'MG I',
  12: 'MG II',
  13: 'MGE',
  14: 'DMG',
  15: 'LE',
  16: 'LEM',
  17: 'SMFC',
  18: 'GE',
};

function finitePositive(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function normalizeMapKey(raw: number | string | undefined | null): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    const mapped = CS2_MAP_ID_TO_NAME[raw];
    return mapped ? mapped.replace(/^(de|cs)_/i, '').toLowerCase() : null;
  }
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const asNum = Number(trimmed);
  if (Number.isInteger(asNum) && CS2_MAP_ID_TO_NAME[asNum]) {
    return CS2_MAP_ID_TO_NAME[asNum].replace(/^(de|cs)_/i, '').toLowerCase();
  }
  const lower = trimmed.toLowerCase();
  if (lower === 'unknown' || lower.includes('parsing')) return null;
  const stripped = lower.replace(/^(de|cs)_/i, '');
  return stripped === 'cobblestone' ? 'cbble' : stripped;
}

function shortRankLabel(rankId: number | null): string {
  if (!rankId || rankId <= 0) return '—';
  return COMP_RANK_SHORT[rankId] ?? getCompRankName(rankId);
}

interface MapRankRow {
  key: string;
  rawMap: string;
  currentRank: number | null;
  peakRank: number | null;
  matches: number;
  wins: number;
  losses: number;
  ties: number;
  winRate: number | null;
}

export default function RanksTableCard({
  steamId,
  premierRating,
  wingmanRank,
  faceit,
  matches,
  perMapRanks,
  mapWinLoss,
}: RanksTableCardProps) {
  const [medalsBySeason, setMedalsBySeason] = useState<Map<number, InventoryItem>>(new Map());

  useEffect(() => {
    if (!steamId) return;
    let active = true;
    fetchCachedJson<{ items?: InventoryItem[] }>(`/api/player/${encodeURIComponent(steamId)}/inventory`, {
      ttlMs: 10 * 60 * 1000,
    })
      .then((res) => {
        if (!active || !res) return;
        const map = new Map<number, InventoryItem>();
        for (const item of res.items || []) {
          if (item.category !== 'medals' && !/premier\s+season/i.test(item.name || '')) continue;
          const num = parseMedalSeason(item.name || item.marketHashName || '');
          if (num != null && !map.has(num)) map.set(num, item);
        }
        setMedalsBySeason(map);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [steamId]);

  const seasonRows = useMemo(() => {
    const premierMatches = (matches || []).filter(
      (m) => String(m?.gameMode ?? m?.game_mode ?? '').toLowerCase() === 'premier'
    );
    const liveRating = finitePositive(premierRating);
    const validLive = liveRating != null && liveRating > 100 ? liveRating : null;

    return [...PREMIER_SEASONS]
      .reverse()
      .map((season) => {
        const inSeason = premierMatches
          .map((m) => ({ match: m, ts: matchTimestampSec(m) }))
          .filter((x) => x.ts != null && x.ts >= season.startSec && x.ts <= season.endSec)
          .sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));

        const ratings = inSeason
          .map((x) => finitePositive(x.match.premierRating))
          .filter((r): r is number => r !== null && r > 100);

        if (season.isCurrent && validLive !== null) {
          ratings.push(validLive);
        }

        const current = season.isCurrent
          ? validLive ?? (ratings.length > 0 ? ratings[ratings.length - 1] : null)
          : ratings.length > 0
            ? ratings[ratings.length - 1]
            : null;
        const peak = ratings.length > 0 ? Math.max(...ratings) : current;
        const wins = inSeason.filter((x) => ['WIN', 'W'].includes(String(x.match.result || '').toUpperCase())).length;
        const losses = inSeason.filter((x) => ['LOSS', 'L'].includes(String(x.match.result || '').toUpperCase())).length;
        const ties = inSeason.filter((x) => ['TIE', 'DRAW', 'D'].includes(String(x.match.result || '').toUpperCase())).length;
        const decided = wins + losses;
        const winRate = decided > 0 ? Math.round((wins / decided) * 100) : null;
        const medal = medalsBySeason.get(season.number) || null;

        return {
          ...season,
          current,
          peak,
          matches: inSeason.length,
          wins,
          losses,
          ties,
          winRate,
          medal,
        };
      })
      .filter((row) => row.isCurrent || row.number === 4 || Boolean(row.medal) || row.matches > 0);
  }, [matches, premierRating, medalsBySeason]);
  const { premier, wingman, mapRows } = useMemo(() => {
    let premierMatches = 0;
    let premierWins = 0;
    let premierLosses = 0;
    let premierTies = 0;
    let premierPeak = finitePositive(premierRating) ?? 0;
    let latestPremierFromMatch: number | null = null;
    let wingmanMatches = 0;
    let wingmanWins = 0;
    let wingmanLosses = 0;
    let wingmanPeak = finitePositive(wingmanRank) ?? 0;

    const mapAcc = new Map<
      string,
      {
        key: string;
        rawMap: string;
        currentRank: number | null;
        peakRank: number | null;
        matches: number;
        wins: number;
        losses: number;
        ties: number;
      }
    >();

    const ensureMap = (raw: number | string) => {
      const key = normalizeMapKey(raw);
      if (!key) return null;
      const existing = mapAcc.get(key);
      if (existing) return existing;
      const rawMap =
        typeof raw === 'number'
          ? CS2_MAP_ID_TO_NAME[raw] ?? String(raw)
          : String(raw).trim();
      const created = {
        key,
        rawMap,
        currentRank: null,
        peakRank: null,
        matches: 0,
        wins: 0,
        losses: 0,
        ties: 0,
      };
      mapAcc.set(key, created);
      return created;
    };

    for (const coreMap of CORE_COMPETITIVE_MAPS) {
      ensureMap(coreMap);
    }

    for (const m of matches || []) {
      if (!m || typeof m !== 'object') continue;
      const mode = String(m.gameMode ?? m.game_mode ?? '').toLowerCase();
      const res = String(m.result ?? '').toUpperCase();
      const ratingVal = finitePositive(m.premierRating);

      if (mode === 'premier') {
        premierMatches++;
        if (res === 'WIN' || res === 'W') premierWins++;
        else if (res === 'LOSS' || res === 'L') premierLosses++;
        else if (res === 'TIE' || res === 'DRAW' || res === 'D') premierTies++;

        if (ratingVal !== null && ratingVal > 100) {
          if (latestPremierFromMatch === null) latestPremierFromMatch = ratingVal;
          if (ratingVal > premierPeak) premierPeak = ratingVal;
        }
      } else if (mode === 'wingman') {
        wingmanMatches++;
        if (res === 'WIN' || res === 'W') wingmanWins++;
        else if (res === 'LOSS' || res === 'L') wingmanLosses++;
        if (ratingVal !== null && ratingVal >= 1 && ratingVal <= 18 && ratingVal > wingmanPeak) {
          wingmanPeak = Math.round(ratingVal);
        }
      }

      if (m.map && res !== 'TBD') {
        const entry = ensureMap(m.map);
        if (entry) {
          entry.matches++;
          if (res === 'WIN' || res === 'W') entry.wins++;
          else if (res === 'LOSS' || res === 'L') entry.losses++;
          else if (res === 'TIE' || res === 'DRAW' || res === 'D') entry.ties++;

          // Competitive rank IDs are 1–18
          if (mode !== 'premier' && ratingVal !== null && ratingVal >= 1 && ratingVal <= 18) {
            if (entry.currentRank === null) entry.currentRank = Math.round(ratingVal);
            if (entry.peakRank === null || ratingVal > entry.peakRank) {
              entry.peakRank = Math.round(ratingVal);
            }
          }
        }
      }
    }

    // Merge server-provided mapWinLoss totals when available and larger than local match slice
    if (mapWinLoss && typeof mapWinLoss === 'object') {
      for (const [rawMap, stats] of Object.entries(mapWinLoss)) {
        if (!stats || typeof stats !== 'object') continue;
        const entry = ensureMap(rawMap);
        if (!entry) continue;
        const w = Number(stats.wins) || 0;
        const l = Number(stats.losses) || 0;
        const t = Number(stats.ties) || 0;
        const tot = Number(stats.total) || w + l + t;
        if (tot > entry.matches) {
          entry.matches = tot;
          entry.wins = w;
          entry.losses = l;
          entry.ties = t;
        }
      }
    }

    // Merge live per-map competitive ranks
    for (const r of perMapRanks || []) {
      if (!r) continue;
      const entry = ensureMap(r.map);
      if (!entry) continue;
      const rankNum = finitePositive(r.rank);
      if (rankNum !== null && rankNum <= 18) {
        const rounded = Math.round(rankNum);
        entry.currentRank = rounded;
        if (entry.peakRank === null || rounded > entry.peakRank) {
          entry.peakRank = rounded;
        }
      }
      if (entry.matches === 0 && typeof r.wins === 'number' && r.wins > 0) {
        entry.wins = r.wins;
        entry.matches = r.wins;
      }
    }

    const resolvedPremierCurrent = finitePositive(premierRating) ?? latestPremierFromMatch;
    const resolvedPremierPeak =
      premierPeak > 0
        ? premierPeak
        : resolvedPremierCurrent !== null
          ? resolvedPremierCurrent
          : null;
    const premierDecided = premierWins + premierLosses + premierTies;
    const premierWinRate =
      premierDecided > 0 ? Math.round((premierWins / premierDecided) * 100) : null;

    const rows: MapRankRow[] = Array.from(mapAcc.values())
      .map(entry => {
        const decided = entry.wins + entry.losses + entry.ties;
        const winRate = decided > 0 ? Math.round((entry.wins / decided) * 100) : null;
        return {
          key: entry.key,
          rawMap: entry.rawMap,
          currentRank: entry.currentRank,
          peakRank: entry.peakRank,
          matches: entry.matches,
          wins: entry.wins,
          losses: entry.losses,
          ties: entry.ties,
          winRate,
        };
      })
      .sort(
        (a, b) =>
          b.matches - a.matches ||
          (b.winRate ?? -1) - (a.winRate ?? -1) ||
          mapName(a.rawMap).localeCompare(mapName(b.rawMap))
      );

    const wingmanDecided = wingmanWins + wingmanLosses;
    const wingmanCurrent = finitePositive(wingmanRank);
    return {
      premier: {
        current: resolvedPremierCurrent,
        peak: resolvedPremierPeak,
        matches: premierMatches,
        wins: premierWins,
        losses: premierLosses,
        ties: premierTies,
        winRate: premierWinRate,
      },
      wingman: {
        current: wingmanCurrent,
        peak: wingmanPeak > 0 ? wingmanPeak : wingmanCurrent,
        matches: wingmanMatches,
        wins: wingmanWins,
        losses: wingmanLosses,
        winRate: wingmanDecided > 0 ? Math.round((wingmanWins / wingmanDecided) * 100) : null,
      },
      mapRows: rows,
    };
  }, [premierRating, wingmanRank, matches, perMapRanks, mapWinLoss]);

  return (
    <section
      aria-labelledby="ranks-table-heading"
      className="rated-glow-card flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-[var(--rg-surface)]"
    >
      <header className="flex items-center justify-center gap-2 border-b border-white/10 bg-white/[0.02] px-4 py-3">
        <h2 id="ranks-table-heading" className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-[var(--rg-text-2)]">
          Ranks
        </h2>
        <InfoTip
          label="About ranks table"
          size="sm"
          content="Current and peak FACEIT, CS2 Premier Seasons, Wingman, and per-map competitive ranks, match volume, and win rates."
        />
      </header>

      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto max-h-[540px]">
        <table className="w-full table-fixed border-collapse text-left text-xs tabular-nums">
          <colgroup>
            <col className="w-[34%]" />
            <col className="w-[22%]" />
            <col className="w-[22%]" />
            <col className="w-[9%]" />
            <col className="w-[13%]" />
          </colgroup>
          <thead className="sticky top-0 z-10 border-b border-white/10 bg-[var(--rg-n-950)]/95 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)] backdrop-blur-sm">
            <tr>
              <th scope="col" className="px-2.5 py-2.5">
                Mode
              </th>
              <th scope="col" className="px-1 py-2.5 text-center">
                Current
              </th>
              <th scope="col" className="px-1 py-2.5 text-center">
                Peak
              </th>
              <th scope="col" className="px-1 py-2.5 text-right">
                M
              </th>
              <th scope="col" className="px-2.5 py-2.5 text-right">
                WR
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {/* FACEIT row (when linked) */}
            {faceit && (faceit.elo || faceit.level) && (
              <tr className="transition-colors duration-150 ease-out hover:bg-white/[0.04]">
                <th scope="row" className="px-2.5 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--rg-text)]">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    {faceit.level ? (
                      <img
                        src={getFaceitIcon(faceit.level)}
                        alt={`FACEIT Level ${faceit.level}`}
                        className="size-5 shrink-0 object-contain"
                      />
                    ) : (
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[var(--rg-warn)]" />
                    )}
                    {faceit.url ? (
                      <a
                        href={faceit.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate hover:text-[var(--rg-accent)] hover:underline"
                      >
                        FACEIT
                      </a>
                    ) : (
                      <span className="truncate">FACEIT</span>
                    )}
                  </span>
                </th>
                <td className="px-1 py-2.5 text-center font-mono text-[11px] font-bold text-white">
                  <span className="inline-flex items-center justify-center gap-1">
                    {faceit.level ? (
                      <img src={getFaceitIcon(faceit.level)} alt="" aria-hidden="true" className="size-4 shrink-0 object-contain" />
                    ) : null}
                    <span>{faceit.elo ? faceit.elo.toLocaleString() : `L${faceit.level}`}</span>
                  </span>
                </td>
                <td className="px-1 py-2.5 text-center font-mono text-[11px] font-semibold text-[var(--rg-text-2)]">
                  <span className="inline-flex items-center justify-center gap-1">
                    {faceit.level ? (
                      <img src={getFaceitIcon(faceit.level)} alt="" aria-hidden="true" className="size-4 shrink-0 object-contain opacity-85" />
                    ) : null}
                    <span>{faceit.elo ? faceit.elo.toLocaleString() : '—'}</span>
                  </span>
                </td>
                <td className="px-1 py-2.5 text-right font-mono text-xs text-[var(--rg-text-2)]">
                  {faceit.matches ?? 0}
                </td>
                <td className="px-2.5 py-2.5 text-right font-mono text-xs font-bold">
                  {faceit.matches && faceit.winRate != null ? (
                    <span className={cn('whitespace-nowrap', faceit.winRate >= 50 ? 'text-[var(--rg-good)]' : 'text-[var(--rg-bad)]')}>
                      {Math.round(faceit.winRate)}%
                    </span>
                  ) : (
                    <span className="text-[var(--rg-text-3)]">N/A</span>
                  )}
                </td>
              </tr>
            )}

            {/* Premier Seasons (Season 5 active + Season 4 + earned/played older seasons) */}
            {seasonRows.map((season) => (
              <tr
                key={season.number}
                className={cn(
                  'transition-colors duration-150 ease-out',
                  season.isCurrent
                    ? 'bg-[var(--rg-accent)]/[0.04] hover:bg-[var(--rg-accent)]/[0.08]'
                    : 'hover:bg-white/[0.04]'
                )}
              >
                <th scope="row" className="px-2.5 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--rg-text)]">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <Tooltip
                      content={season.medal?.name || `Premier ${season.label}${season.isCurrent ? ' (Active)' : ''}`}
                      delay={100}
                    >
                      <span className="inline-flex shrink-0">
                        <SeasonCrestIcon seasonNumber={season.number} active={season.isCurrent} />
                      </span>
                    </Tooltip>
                    <span className="truncate">{season.label}</span>
                  </span>
                </th>
                <td className="px-1 py-2.5 text-center">
                  {season.current !== null ? <PremierPill rating={season.current} /> : <PremierEmptyPill />}
                </td>
                <td className="px-1 py-2.5 text-center">
                  {season.peak !== null ? <PremierPill rating={season.peak} /> : <PremierEmptyPill />}
                </td>
                <td className="px-1 py-2.5 text-right font-mono text-xs text-[var(--rg-text-2)]">
                  {season.matches}
                </td>
                <td className="px-2.5 py-2.5 text-right font-mono text-xs font-bold">
                  {season.winRate !== null ? (
                    <Tooltip
                      content={`${season.wins}W · ${season.losses}L${season.ties > 0 ? ` · ${season.ties}D` : ''}`}
                      delay={100}
                    >
                      <span className={cn('whitespace-nowrap', season.winRate >= 50 ? 'text-[var(--rg-good)]' : 'text-[var(--rg-bad)]')}>
                        {season.winRate}%
                      </span>
                    </Tooltip>
                  ) : (
                    <span className="text-[var(--rg-text-3)]">N/A</span>
                  )}
                </td>
              </tr>
            ))}

            {/* Wingman row */}
            <tr className="transition-colors duration-150 ease-out hover:bg-white/[0.04]">
              <th scope="row" className="px-2.5 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--rg-text)]">
                <span className="inline-flex min-w-0 items-center gap-2">
                  <img
                    src="/ranks/wingman-mode.png"
                    alt=""
                    aria-hidden="true"
                    className="size-5 shrink-0 object-contain"
                  />
                  <span className="truncate">Wingman</span>
                </span>
              </th>
              <td className="px-1 py-2.5 text-center">
                <Tooltip content={wingman.current ? getWingmanRankName(wingman.current) : 'Unranked'} delay={100}>
                  <span className="inline-flex items-center justify-center">
                    <img
                      src={getWingmanRankIcon(wingman.current ?? 0)}
                      alt={wingman.current ? getWingmanRankName(wingman.current) : 'Unranked'}
                      className={cn('h-[22px] w-[58px] object-contain', !wingman.current && 'opacity-45')}
                    />
                  </span>
                </Tooltip>
              </td>
              <td className="px-1 py-2.5 text-center">
                <Tooltip content={wingman.peak ? `Peak: ${getWingmanRankName(wingman.peak)}` : 'Unranked'} delay={100}>
                  <span className="inline-flex items-center justify-center">
                    <img
                      src={getWingmanRankIcon(wingman.peak ?? 0)}
                      alt={wingman.peak ? `Peak ${getWingmanRankName(wingman.peak)}` : 'Unranked'}
                      className={cn('h-[22px] w-[58px] object-contain', !wingman.peak && 'opacity-45')}
                    />
                  </span>
                </Tooltip>
              </td>
              <td className="px-1 py-2.5 text-right font-mono text-xs text-[var(--rg-text-2)]">
                {wingman.matches}
              </td>
              <td className="px-2.5 py-2.5 text-right font-mono text-xs font-bold">
                {wingman.winRate !== null ? (
                  <span className={cn('whitespace-nowrap', wingman.winRate >= 50 ? 'text-[var(--rg-good)]' : 'text-[var(--rg-bad)]')}>
                    {wingman.winRate}%
                  </span>
                ) : (
                  <span className="text-[var(--rg-text-3)]">N/A</span>
                )}
              </td>
            </tr>

            {/* Per-map rows */}
            {mapRows.length > 0 ? (
              mapRows.map(row => {
                const mapIcon = getMapIconSrc(row.key);
                const curRankIcon = row.currentRank ? getCompRankIcon(row.currentRank) : null;
                const peakRankIcon = row.peakRank ? getCompRankIcon(row.peakRank) : null;
                return (
                <tr
                  key={row.key}
                  className="transition-colors duration-150 ease-out hover:bg-white/[0.04]"
                >
                  <th
                    scope="row"
                    className="px-2.5 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--rg-text)]"
                  >
                    <span className="inline-flex min-w-0 items-center gap-2">
                      {mapIcon ? (
                        <img
                          src={mapIcon}
                          alt=""
                          aria-hidden="true"
                          className="size-5 shrink-0 rounded-sm object-contain"
                        />
                      ) : (
                        <span aria-hidden="true" className="size-5 shrink-0 rounded-sm bg-white/[0.06]" />
                      )}
                      <span className="truncate">{mapName(row.rawMap)}</span>
                    </span>
                  </th>
                  <td className="px-1 py-2.5 text-center">
                    <Tooltip content={row.currentRank ? getCompRankName(row.currentRank) : 'Unranked'} delay={100}>
                      <span className="inline-flex items-center justify-center">
                        {curRankIcon ? (
                          <img
                            src={curRankIcon}
                            alt={getCompRankName(row.currentRank!)}
                            className="h-[22px] w-[58px] object-contain"
                          />
                        ) : (
                          <UnrankedPill />
                        )}
                      </span>
                    </Tooltip>
                  </td>
                  <td className="px-1 py-2.5 text-center">
                    <Tooltip content={row.peakRank ? `Peak: ${getCompRankName(row.peakRank)}` : 'Unranked'} delay={100}>
                      <span className="inline-flex items-center justify-center">
                        {peakRankIcon ? (
                          <img
                            src={peakRankIcon}
                            alt={`Peak ${getCompRankName(row.peakRank!)}`}
                            className="h-[22px] w-[58px] object-contain"
                          />
                        ) : (
                          <UnrankedPill />
                        )}
                      </span>
                    </Tooltip>
                  </td>
                  <td className="px-1 py-2.5 text-right font-mono text-xs text-[var(--rg-text-2)]">
                    {row.matches}
                  </td>
                  <td className="px-2.5 py-2.5 text-right font-mono text-xs font-bold">
                    {row.winRate !== null ? (
                      <Tooltip
                        content={`${row.wins}W · ${row.losses}L${row.ties > 0 ? ` · ${row.ties}D` : ''}`}
                        delay={100}
                      >
                        <span className={cn('whitespace-nowrap', row.winRate >= 50 ? 'text-[var(--rg-good)]' : 'text-[var(--rg-bad)]')}>
                          {row.winRate}%
                        </span>
                      </Tooltip>
                    ) : (
                      <span className="text-[var(--rg-text-3)]">N/A</span>
                    )}
                  </td>
                </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-xs text-[var(--rg-text-3)]">
                  No map records available yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
