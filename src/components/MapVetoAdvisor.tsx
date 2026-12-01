import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Compass,
  Map as MapIcon,
  Minus,
  ShieldAlert,
  Sparkles,
  Target,
} from 'lucide-react';
import { InfoTip } from '@astryxdesign/core/InfoTip';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { getMapThumbnail } from '../lib/mapImages';
import { mapName } from '../lib/matchHistory';
import { cn } from '../lib/utils';

export const MIN_VETO_MATCHES = 3;

export const ACTIVE_DUTY_MAPS = [
  'de_mirage',
  'de_inferno',
  'de_dust2',
  'de_nuke',
  'de_ancient',
  'de_anubis',
  'de_overpass',
  'de_train',
] as const;

const ACTIVE_DUTY_SET = new Set<string>(ACTIVE_DUTY_MAPS);

export type VetoTier = 'INSTA_PICK' | 'COMFORT' | 'CONTESTED' | 'INSTA_BAN' | 'LOW_SAMPLE';

export interface VetoMatchInput {
  source?: string;
  map?: string | null;
  result?: string | null;
  rating?: number | null;
  adr?: number | null;
  kills?: number | null;
  deaths?: number | null;
  time?: number | null;
}

export interface MapVetoStats {
  mapKey: string;
  label: string;
  isActiveDuty: boolean;
  matches: number;
  wins: number;
  losses: number;
  ties: number;
  decided: number;
  record: string;
  winrate: number | null;
  avgRating: number | null;
  ratingSamples: number;
  avgAdr: number | null;
  adrSamples: number;
  avgKd: number | null;
  kdSamples: number;
  tier: VetoTier;
  callout: string;
  thumbnail?: string;
}

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export function normalizeMapKey(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (!cleaned || cleaned === 'unknown' || cleaned.includes('parsing')) return null;
  if (cleaned === 'dust2' || cleaned === 'dustii' || cleaned === 'de_dustii') return 'de_dust2';
  if (cleaned.startsWith('de_') || cleaned.startsWith('cs_')) return cleaned;
  const withPrefix = `de_${cleaned}`;
  if (ACTIVE_DUTY_SET.has(withPrefix) || getMapThumbnail(withPrefix)) return withPrefix;
  return cleaned;
}

export function classifyVetoTier(
  decided: number,
  winrate: number | null,
  avgRating: number | null,
): { tier: VetoTier; callout: string } {
  if (decided < MIN_VETO_MATCHES || winrate === null) {
    return { tier: 'LOW_SAMPLE', callout: 'Need data' };
  }
  if ((winrate >= 60 && avgRating !== null && avgRating >= 1.05) || winrate >= 65) {
    return { tier: 'INSTA_PICK', callout: 'INSTA-PICK' };
  }
  if (winrate >= 50) {
    return { tier: 'COMFORT', callout: 'COMFORT' };
  }
  if (winrate >= 40) {
    return { tier: 'CONTESTED', callout: 'CONTESTED' };
  }
  return { tier: 'INSTA_BAN', callout: 'INSTA-BAN' };
}

export function computeMapVetoStats(matches: readonly VetoMatchInput[]): MapVetoStats[] {
  const buckets = new Map<
    string,
    {
      matches: number;
      wins: number;
      losses: number;
      ties: number;
      ratingSum: number;
      ratingCount: number;
      adrSum: number;
      adrCount: number;
      killsSum: number;
      deathsSum: number;
      kdSamples: number;
    }
  >();

  for (const mapKey of ACTIVE_DUTY_MAPS) {
    buckets.set(mapKey, {
      matches: 0,
      wins: 0,
      losses: 0,
      ties: 0,
      ratingSum: 0,
      ratingCount: 0,
      adrSum: 0,
      adrCount: 0,
      killsSum: 0,
      deathsSum: 0,
      kdSamples: 0,
    });
  }

  for (const match of matches) {
    if (!match || match.source !== 'INTERNAL') continue;
    const mapKey = normalizeMapKey(match.map);
    if (!mapKey) continue;

    let bucket = buckets.get(mapKey);
    if (!bucket) {
      bucket = {
        matches: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        ratingSum: 0,
        ratingCount: 0,
        adrSum: 0,
        adrCount: 0,
        killsSum: 0,
        deathsSum: 0,
        kdSamples: 0,
      };
      buckets.set(mapKey, bucket);
    }

    bucket.matches += 1;

    const result = String(match.result ?? '').toUpperCase();
    if (result === 'WIN' || result === 'W') bucket.wins += 1;
    else if (result === 'LOSS' || result === 'L') bucket.losses += 1;
    else if (result === 'TIE' || result === 'DRAW' || result === 'D') bucket.ties += 1;

    const rating = finiteNumber(match.rating);
    if (rating !== null && rating > 0) {
      bucket.ratingSum += rating;
      bucket.ratingCount += 1;
    }

    const adr = finiteNumber(match.adr);
    if (adr !== null && adr > 0) {
      bucket.adrSum += adr;
      bucket.adrCount += 1;
    }

    const kills = finiteNumber(match.kills);
    const deaths = finiteNumber(match.deaths);
    if (kills !== null && kills >= 0 && deaths !== null && deaths >= 0) {
      bucket.killsSum += kills;
      bucket.deathsSum += deaths;
      bucket.kdSamples += 1;
    }
  }

  const results: MapVetoStats[] = [];

  for (const [mapKey, b] of buckets.entries()) {
    const decided = b.wins + b.losses + b.ties;
    const winrate = decided > 0 ? (b.wins / decided) * 100 : null;
    const avgRating = b.ratingCount > 0 ? b.ratingSum / b.ratingCount : null;
    const avgAdr = b.adrCount > 0 ? b.adrSum / b.adrCount : null;
    const avgKd = b.kdSamples > 0 && b.deathsSum > 0 ? b.killsSum / b.deathsSum : null;
    const { tier, callout } = classifyVetoTier(decided, winrate, avgRating);
    const record = `${b.wins}-${b.losses}${b.ties > 0 ? `-${b.ties}` : ''}`;

    results.push({
      mapKey,
      label: mapName(mapKey),
      isActiveDuty: ACTIVE_DUTY_SET.has(mapKey),
      matches: b.matches,
      wins: b.wins,
      losses: b.losses,
      ties: b.ties,
      decided,
      record,
      winrate,
      avgRating,
      ratingSamples: b.ratingCount,
      avgAdr,
      adrSamples: b.adrCount,
      avgKd,
      kdSamples: b.kdSamples,
      tier,
      callout,
      thumbnail: getMapThumbnail(mapKey),
    });
  }

  return results;
}

const TIER_ORDER: Record<VetoTier, number> = {
  INSTA_PICK: 0,
  COMFORT: 1,
  CONTESTED: 2,
  INSTA_BAN: 3,
  LOW_SAMPLE: 4,
};

function getTierBadgeStyle(tier: VetoTier): {
  borderColor: string;
  backgroundColor: string;
  color: string;
  symbol: string;
} {
  switch (tier) {
    case 'INSTA_PICK':
      return {
        borderColor: 'color-mix(in srgb, var(--rg-good) 50%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--rg-good) 16%, var(--rg-n-950))',
        color: 'var(--rg-good)',
        symbol: '▲',
      };
    case 'COMFORT':
      return {
        borderColor: 'color-mix(in srgb, var(--rg-info) 45%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--rg-info) 14%, var(--rg-n-950))',
        color: 'var(--rg-info)',
        symbol: '▲',
      };
    case 'CONTESTED':
      return {
        borderColor: 'color-mix(in srgb, var(--rg-warn) 48%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--rg-warn) 14%, var(--rg-n-950))',
        color: 'var(--rg-warn)',
        symbol: '◆',
      };
    case 'INSTA_BAN':
      return {
        borderColor: 'color-mix(in srgb, var(--rg-bad) 50%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--rg-bad) 16%, var(--rg-n-950))',
        color: 'var(--rg-bad)',
        symbol: '▼',
      };
    case 'LOW_SAMPLE':
    default:
      return {
        borderColor: 'var(--rg-border-strong)',
        backgroundColor: 'color-mix(in srgb, var(--rg-surface-2) 85%, var(--rg-n-950))',
        color: 'var(--rg-text-2)',
        symbol: '·',
      };
  }
}

function getWinrateBarColor(tier: VetoTier): string {
  switch (tier) {
    case 'INSTA_PICK':
      return 'var(--rg-good)';
    case 'COMFORT':
      return 'var(--rg-info)';
    case 'CONTESTED':
      return 'var(--rg-warn)';
    case 'INSTA_BAN':
      return 'var(--rg-bad)';
    default:
      return 'var(--rg-border-strong)';
  }
}

export interface MapVetoAdvisorProps {
  matches: readonly VetoMatchInput[];
  onSelectMap?: (mapKey: string) => void;
}

export default function MapVetoAdvisor({ matches, onSelectMap }: MapVetoAdvisorProps) {
  const [poolFilter, setPoolFilter] = useState<'all' | 'played'>('all');

  const mapRows = useMemo(() => {
    const computed = computeMapVetoStats(matches);
    return computed.sort((a, b) => {
      const tierDiff = TIER_ORDER[a.tier] - TIER_ORDER[b.tier];
      if (tierDiff !== 0) return tierDiff;
      if (a.tier !== 'LOW_SAMPLE' && b.tier !== 'LOW_SAMPLE') {
        const wrDiff = (b.winrate ?? -1) - (a.winrate ?? -1);
        if (Math.abs(wrDiff) > 0.01) return wrDiff;
        const rtgDiff = (b.avgRating ?? -1) - (a.avgRating ?? -1);
        if (Math.abs(rtgDiff) > 0.001) return rtgDiff;
      }
      if (b.matches !== a.matches) return b.matches - a.matches;
      const activeIdxA = ACTIVE_DUTY_MAPS.indexOf(a.mapKey as (typeof ACTIVE_DUTY_MAPS)[number]);
      const activeIdxB = ACTIVE_DUTY_MAPS.indexOf(b.mapKey as (typeof ACTIVE_DUTY_MAPS)[number]);
      if (activeIdxA !== -1 && activeIdxB !== -1) return activeIdxA - activeIdxB;
      return a.label.localeCompare(b.label);
    });
  }, [matches]);

  const qualifiedMaps = useMemo(
    () => mapRows.filter(row => row.tier !== 'LOW_SAMPLE'),
    [mapRows],
  );

  const playedCount = useMemo(
    () => mapRows.filter(row => row.matches > 0).length,
    [mapRows],
  );

  const summary = useMemo(() => {
    const pickCandidates = qualifiedMaps
      .filter(m => m.tier === 'INSTA_PICK' || m.tier === 'COMFORT')
      .sort((a, b) => {
        if (a.tier !== b.tier) return a.tier === 'INSTA_PICK' ? -1 : 1;
        return (b.winrate ?? 0) - (a.winrate ?? 0) || b.decided - a.decided;
      });

    const banCandidates = qualifiedMaps
      .filter(m => m.tier === 'INSTA_BAN' || m.tier === 'CONTESTED')
      .sort((a, b) => {
        if (a.tier !== b.tier) return a.tier === 'INSTA_BAN' ? -1 : 1;
        return (a.winrate ?? 100) - (b.winrate ?? 100) || b.decided - a.decided;
      });

    const strongestCandidates = [...qualifiedMaps].sort((a, b) => {
      const aScore = (a.winrate ?? 0) * 0.65 + (a.avgRating ?? 1) * 35;
      const bScore = (b.winrate ?? 0) * 0.65 + (b.avgRating ?? 1) * 35;
      return bScore - aScore || b.decided - a.decided;
    });

    return {
      bestPick: pickCandidates[0] ?? null,
      priorityBan: banCandidates[0] ?? null,
      strongestMap: strongestCandidates[0] ?? null,
    };
  }, [qualifiedMaps]);

  const visibleMaps = useMemo(
    () => (poolFilter === 'played' ? mapRows.filter(row => row.matches > 0) : mapRows),
    [mapRows, poolFilter],
  );

  const totalVerifiedMatches = useMemo(
    () => mapRows.reduce((sum, row) => sum + row.matches, 0),
    [mapRows],
  );

  return (
    <section
      aria-labelledby="map-veto-advisor-heading"
      className="rated-glow-card min-w-0 rounded-xl border border-[color-mix(in_srgb,var(--rg-border)_75%,transparent)] bg-[var(--rg-surface)] p-3.5 sm:p-4"
    >
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="map-veto-advisor-heading" className="profile-data-heading uppercase tracking-wide">
              <Compass size={15} aria-hidden="true" className="text-[var(--rg-accent)]" />
              Premier Map Pool &amp; Veto Advisor
            </h2>
            <InfoTip
              label="About Premier Map Pool & Veto Advisor"
              size="sm"
              content={`Built exclusively from verified Rated demo telemetry. Maps require at least ${MIN_VETO_MATCHES} verified decided matches to unlock a pick/ban callout; smaller samples always stay neutral as Low sample.`}
            />
          </div>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
            {totalVerifiedMatches} verified {totalVerifiedMatches === 1 ? 'match' : 'matches'}
            <span className="mx-1.5 text-[var(--rg-border-strong)]">·</span>
            {qualifiedMaps.length} qualified {qualifiedMaps.length === 1 ? 'map' : 'maps'} ({MIN_VETO_MATCHES}+ games)
          </p>
        </div>

        <SegmentedControl
          label="Map pool view"
          size="sm"
          value={poolFilter}
          onChange={value => setPoolFilter(value as 'all' | 'played')}
        >
          <SegmentedControlItem value="all" label={`Active Pool (${mapRows.length})`} />
          <SegmentedControlItem value="played" label={`Played (${playedCount})`} />
        </SegmentedControl>
      </header>

      {/* Recommended Veto Summary Bar */}
      <div
        aria-label="Recommended veto summary"
        className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3"
      >
        {/* Best Pick */}
        <div className="rounded-lg border border-[color-mix(in_srgb,var(--rg-border)_75%,transparent)] bg-[color-mix(in_srgb,var(--rg-n-950)_60%,transparent)] px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
              <Target size={13} aria-hidden="true" className="text-[var(--rg-good)]" />
              Best Pick
            </span>
            {summary.bestPick ? (
              <span className="font-mono text-[11px] font-bold tabular-nums text-[var(--rg-good)]">
                ▲ {Math.round(summary.bestPick.winrate ?? 0)}% WR
              </span>
            ) : (
              <span className="font-mono text-[11px] text-[var(--rg-text-3)]">Need data</span>
            )}
          </div>
          <p className="mt-1 truncate font-display text-base font-bold text-[var(--rg-text)]">
            {summary.bestPick ? summary.bestPick.label : 'No pick unlocked'}
          </p>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
            {summary.bestPick
              ? `${summary.bestPick.record} · ${summary.bestPick.decided} verified · ${summary.bestPick.callout}`
              : `Need ${MIN_VETO_MATCHES}+ verified games at 50%+ WR`}
          </p>
        </div>

        {/* Priority Ban */}
        <div className="rounded-lg border border-[color-mix(in_srgb,var(--rg-border)_75%,transparent)] bg-[color-mix(in_srgb,var(--rg-n-950)_60%,transparent)] px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
              <Ban size={13} aria-hidden="true" className="text-[var(--rg-bad)]" />
              Priority Ban
            </span>
            {summary.priorityBan ? (
              <span
                className="font-mono text-[11px] font-bold tabular-nums"
                style={{
                  color:
                    summary.priorityBan.tier === 'INSTA_BAN' ? 'var(--rg-bad)' : 'var(--rg-warn)',
                }}
              >
                ▼ {Math.round(summary.priorityBan.winrate ?? 0)}% WR
              </span>
            ) : (
              <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                {qualifiedMaps.length > 0 ? 'Balanced' : 'Need data'}
              </span>
            )}
          </div>
          <p className="mt-1 truncate font-display text-base font-bold text-[var(--rg-text)]">
            {summary.priorityBan
              ? summary.priorityBan.label
              : qualifiedMaps.length > 0
                ? 'No weak map yet'
                : 'No ban unlocked'}
          </p>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
            {summary.priorityBan
              ? `${summary.priorityBan.record} · ${summary.priorityBan.decided} verified · ${summary.priorityBan.callout}`
              : qualifiedMaps.length > 0
                ? 'All qualified maps sit at 50%+ WR'
                : `Need ${MIN_VETO_MATCHES}+ verified games on a map`}
          </p>
        </div>

        {/* Strongest Map */}
        <div className="rounded-lg border border-[color-mix(in_srgb,var(--rg-border)_75%,transparent)] bg-[color-mix(in_srgb,var(--rg-n-950)_60%,transparent)] px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
              <Sparkles size={13} aria-hidden="true" className="text-[var(--rg-accent)]" />
              Strongest Map
            </span>
            {summary.strongestMap?.avgRating !== null && summary.strongestMap ? (
              <span className="font-mono text-[11px] font-bold tabular-nums text-[var(--rg-text)]">
                {summary.strongestMap.avgRating.toFixed(2)} RTG
              </span>
            ) : (
              <span className="font-mono text-[11px] text-[var(--rg-text-3)]">Need data</span>
            )}
          </div>
          <p className="mt-1 truncate font-display text-base font-bold text-[var(--rg-text)]">
            {summary.strongestMap ? summary.strongestMap.label : 'Awaiting sample'}
          </p>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
            {summary.strongestMap
              ? `${summary.strongestMap.record} · ${
                  summary.strongestMap.avgAdr !== null
                    ? `${summary.strongestMap.avgAdr.toFixed(1)} ADR`
                    : 'ADR —'
                }`
              : `Unlocks at ${MIN_VETO_MATCHES} verified matches`}
          </p>
        </div>
      </div>

      {/* Map Pool Grid */}
      {visibleMaps.length === 0 ? (
        <div className="mt-3.5 rounded-lg border border-dashed border-[var(--rg-border)] bg-[color-mix(in_srgb,var(--rg-n-950)_50%,transparent)] p-6 text-center">
          <p className="text-xs font-medium text-[var(--rg-text-2)]">
            No verified maps played yet. Switch to Active Pool to preview all Premier maps.
          </p>
        </div>
      ) : (
        <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {visibleMaps.map(row => {
            const badgeStyle = getTierBadgeStyle(row.tier);
            const isLowSample = row.tier === 'LOW_SAMPLE';
            const barWidth =
              !isLowSample && row.winrate !== null
                ? Math.max(4, Math.min(100, Math.round(row.winrate)))
                : 0;

            const cardInner = (
              <>
                {/* Visual Map Banner Header */}
                <div className="relative h-20 w-full overflow-hidden border-b border-[color-mix(in_srgb,var(--rg-border)_70%,transparent)] bg-[var(--rg-surface-2)]">
                  {row.thumbnail ? (
                    <img
                      src={row.thumbnail}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className={cn(
                        'h-full w-full object-cover transition-transform duration-300 ease-out',
                        onSelectMap && row.matches > 0 && 'group-hover:scale-105',
                        isLowSample && 'opacity-55',
                      )}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[var(--rg-text-3)]">
                      <MapIcon size={22} aria-hidden="true" />
                    </div>
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(180deg, color-mix(in srgb, var(--rg-n-950) 24%, transparent) 0%, color-mix(in srgb, var(--rg-n-950) 88%, transparent) 100%)',
                    }}
                  />

                  {/* Top Row: Pool Status + Veto Callout Pill */}
                  <div className="absolute inset-x-2.5 top-2 flex items-center justify-between gap-1.5">
                    {!row.isActiveDuty ? (
                      <span className="rounded border border-[var(--rg-border)] bg-[color-mix(in_srgb,var(--rg-n-950)_80%,transparent)] px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
                        Reserve
                      </span>
                    ) : (
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--rg-text-2)]">
                        {row.matches} {row.matches === 1 ? 'match' : 'matches'}
                      </span>
                    )}

                    <span
                      className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider"
                      style={{
                        borderColor: badgeStyle.borderColor,
                        backgroundColor: badgeStyle.backgroundColor,
                        color: badgeStyle.color,
                      }}
                    >
                      <span aria-hidden="true">{badgeStyle.symbol}</span>
                      {isLowSample ? 'Low sample' : row.callout}
                    </span>
                  </div>

                  {/* Bottom Row: Map Name */}
                  <div className="absolute inset-x-2.5 bottom-2 flex items-end justify-between gap-2">
                    <h3 className="truncate font-display text-base font-bold tracking-tight text-[var(--rg-text)]">
                      {row.label}
                    </h3>
                    {onSelectMap && row.matches > 0 && (
                      <ArrowUpRight
                        size={14}
                        aria-hidden="true"
                        className="shrink-0 text-[var(--rg-accent)] transition-transform duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                      />
                    )}
                  </div>
                </div>

                {/* Body: Winrate Progress + Telemetry Strip */}
                <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className="font-display text-lg font-black leading-none tabular-nums"
                        style={{
                          color: isLowSample ? 'var(--rg-text-2)' : badgeStyle.color,
                        }}
                      >
                        {isLowSample
                          ? 'Need data'
                          : `${row.winrate !== null && row.winrate >= 50 ? '▲ ' : '▼ '}${Math.round(row.winrate ?? 0)}%`}
                      </span>
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--rg-text-2)]">
                        {row.decided > 0 ? row.record : '0-0'}
                        {isLowSample && ` (${row.decided}/${MIN_VETO_MATCHES})`}
                      </span>
                    </div>

                    {/* Winrate Progress Bar */}
                    <div
                      className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--rg-surface-2)]"
                      role="progressbar"
                      aria-label={`${row.label} win rate`}
                      aria-valuenow={isLowSample ? 0 : Math.round(row.winrate ?? 0)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className="h-full rounded-full transition-[width] duration-300 ease-out"
                        style={{
                          width: `${barWidth}%`,
                          backgroundColor: getWinrateBarColor(row.tier),
                        }}
                      />
                    </div>
                  </div>

                  {/* Verified Telemetry Row: Rating (Beta-neutral), ADR, K/D */}
                  <dl className="grid grid-cols-3 gap-1.5 border-t border-[color-mix(in_srgb,var(--rg-border)_60%,transparent)] pt-2 text-center">
                    <div>
                      <dt className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">
                        RTG
                      </dt>
                      <dd className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[var(--rg-text)]">
                        {row.avgRating !== null ? row.avgRating.toFixed(2) : '—'}
                      </dd>
                    </div>
                    <div className="border-x border-[color-mix(in_srgb,var(--rg-border)_50%,transparent)]">
                      <dt className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">
                        ADR
                      </dt>
                      <dd className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[var(--rg-text)]">
                        {row.avgAdr !== null ? row.avgAdr.toFixed(1) : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">
                        K/D
                      </dt>
                      <dd className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[var(--rg-text)]">
                        {row.avgKd !== null ? row.avgKd.toFixed(2) : '—'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </>
            );

            if (onSelectMap && row.matches > 0) {
              return (
                <button
                  key={row.mapKey}
                  type="button"
                  onClick={() => onSelectMap(row.mapKey)}
                  aria-label={`View ${row.label} matches (${row.callout})`}
                  className="group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--rg-border)_80%,transparent)] bg-[color-mix(in_srgb,var(--rg-n-950)_55%,transparent)] text-left transition-[border-color,background-color] duration-150 ease-out hover:border-[var(--rg-accent)]/50 focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                >
                  {cardInner}
                </button>
              );
            }

            return (
              <article
                key={row.mapKey}
                className="flex flex-col overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--rg-border)_70%,transparent)] bg-[color-mix(in_srgb,var(--rg-n-950)_45%,transparent)]"
              >
                {cardInner}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/* Head-to-Head Map Veto Edge (for Compare.tsx)                              */
/* ────────────────────────────────────────────────────────────────────────── */

export interface HeadToHeadMapVetoProps {
  matchesA: readonly VetoMatchInput[];
  matchesB: readonly VetoMatchInput[];
  nameA: string;
  nameB: string;
}

type MapEdgeWinner = 'a' | 'b' | 'even' | 'low_sample';

interface HeadToHeadMapRow {
  mapKey: string;
  label: string;
  isActiveDuty: boolean;
  thumbnail?: string;
  a: MapVetoStats;
  b: MapVetoStats;
  edge: MapEdgeWinner;
  edgeReason: string;
}

function emptyMapStat(mapKey: string): MapVetoStats {
  return {
    mapKey,
    label: mapName(mapKey),
    isActiveDuty: ACTIVE_DUTY_SET.has(mapKey),
    matches: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    decided: 0,
    record: '0-0',
    winrate: null,
    avgRating: null,
    ratingSamples: 0,
    avgAdr: null,
    adrSamples: 0,
    avgKd: null,
    kdSamples: 0,
    tier: 'LOW_SAMPLE',
    callout: 'Need data',
    thumbnail: getMapThumbnail(mapKey),
  };
}

export function HeadToHeadMapVeto({
  matchesA,
  matchesB,
  nameA,
  nameB,
}: HeadToHeadMapVetoProps) {
  const [viewMode, setViewMode] = useState<'active' | 'shared'>('active');

  const rows = useMemo<HeadToHeadMapRow[]>(() => {
    const statsA = new Map(computeMapVetoStats(matchesA).map(s => [s.mapKey, s]));
    const statsB = new Map(computeMapVetoStats(matchesB).map(s => [s.mapKey, s]));

    const allKeys = new Set<string>([...ACTIVE_DUTY_MAPS]);
    for (const [key, stat] of statsA.entries()) {
      if (stat.matches > 0) allKeys.add(key);
    }
    for (const [key, stat] of statsB.entries()) {
      if (stat.matches > 0) allKeys.add(key);
    }

    const list: HeadToHeadMapRow[] = [];

    for (const mapKey of allKeys) {
      const a = statsA.get(mapKey) ?? emptyMapStat(mapKey);
      const b = statsB.get(mapKey) ?? emptyMapStat(mapKey);

      const bothQualified = a.tier !== 'LOW_SAMPLE' && b.tier !== 'LOW_SAMPLE';
      let edge: MapEdgeWinner = 'low_sample';
      let edgeReason = 'Need data';

      if (bothQualified && a.winrate !== null && b.winrate !== null) {
        const wrDelta = Math.round(a.winrate) - Math.round(b.winrate);
        if (Math.abs(wrDelta) >= 5) {
          edge = wrDelta > 0 ? 'a' : 'b';
          edgeReason = `+${Math.abs(wrDelta)}% WR`;
        } else if (a.avgRating !== null && b.avgRating !== null) {
          const rtgDelta = a.avgRating - b.avgRating;
          if (Math.abs(rtgDelta) >= 0.05) {
            edge = rtgDelta > 0 ? 'a' : 'b';
            edgeReason = `+${Math.abs(rtgDelta).toFixed(2)} RTG`;
          } else {
            edge = 'even';
            edgeReason = 'Even matchup';
          }
        } else {
          edge = 'even';
          edgeReason = 'Even matchup';
        }
      }

      list.push({
        mapKey,
        label: mapName(mapKey),
        isActiveDuty: ACTIVE_DUTY_SET.has(mapKey),
        thumbnail: getMapThumbnail(mapKey),
        a,
        b,
        edge,
        edgeReason,
      });
    }

    return list.sort((left, right) => {
      const leftReady = left.edge !== 'low_sample' ? 0 : 1;
      const rightReady = right.edge !== 'low_sample' ? 0 : 1;
      if (leftReady !== rightReady) return leftReady - rightReady;
      const totalRight = right.a.matches + right.b.matches;
      const totalLeft = left.a.matches + left.b.matches;
      if (totalRight !== totalLeft) return totalRight - totalLeft;
      return left.label.localeCompare(right.label);
    });
  }, [matchesA, matchesB]);

  const visibleRows = useMemo(() => {
    if (viewMode === 'shared') {
      return rows.filter(r => r.a.matches > 0 && r.b.matches > 0);
    }
    return rows.filter(r => r.isActiveDuty || (r.a.matches > 0 && r.b.matches > 0));
  }, [rows, viewMode]);

  const edgeCounts = useMemo(() => {
    let aEdges = 0;
    let bEdges = 0;
    let even = 0;
    for (const row of rows) {
      if (row.edge === 'a') aEdges++;
      else if (row.edge === 'b') bEdges++;
      else if (row.edge === 'even') even++;
    }
    return { aEdges, bEdges, even, qualified: aEdges + bEdges + even };
  }, [rows]);

  const sharedCount = useMemo(
    () => rows.filter(r => r.a.matches > 0 && r.b.matches > 0).length,
    [rows],
  );

  return (
    <section
      aria-labelledby="h2h-map-veto-heading"
      className="mt-6 rounded-2xl border border-[var(--rg-border)] bg-[var(--rg-surface)]/85 p-4 sm:p-6 backdrop-blur-md"
    >
      <header className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--rg-border)] pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="h2h-map-veto-heading"
              className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-[var(--rg-text)]"
            >
              <Compass size={17} aria-hidden="true" className="text-[var(--rg-accent)]" />
              Head-to-Head Map Edge
            </h2>
            <InfoTip
              label="About Head-to-Head Map Edge"
              size="sm"
              content={`Compares verified winrate and Rating per Active Duty map. An edge is only awarded when both players have at least ${MIN_VETO_MATCHES} verified decided matches on that map.`}
            />
          </div>
          <p className="mt-1 text-xs text-[var(--rg-text-2)]">
            See which Premier maps favor{' '}
            <span className="font-semibold text-[var(--rg-text)]">{nameA}</span> vs{' '}
            <span className="font-semibold text-[var(--rg-text)]">{nameB}</span> for squad &amp; duo vetoes.
          </p>
        </div>

        <SegmentedControl
          label="Map edge filter"
          size="sm"
          value={viewMode}
          onChange={value => setViewMode(value as 'active' | 'shared')}
        >
          <SegmentedControlItem value="active" label="Active Pool" />
          <SegmentedControlItem value="shared" label={`Shared (${sharedCount})`} />
        </SegmentedControl>
      </header>

      {/* Edge Tally Strip */}
      <div className="mb-5 grid grid-cols-3 gap-2 rounded-xl border border-[var(--rg-border)] bg-[color-mix(in_srgb,var(--rg-n-950)_60%,transparent)] p-3 text-center">
        <div>
          <span className="block truncate font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-2)]">
            {nameA} favored
          </span>
          <span className="mt-0.5 inline-flex items-center gap-1.5 font-display text-xl font-bold tabular-nums text-[var(--rg-text)]">
            <span aria-hidden="true" className="size-2 rounded-full bg-[var(--rg-series-1)]" />
            {edgeCounts.aEdges}
            <span className="font-mono text-[11px] font-normal text-[var(--rg-text-3)]">
              {edgeCounts.aEdges === 1 ? 'map' : 'maps'}
            </span>
          </span>
        </div>
        <div className="border-x border-[var(--rg-border)]">
          <span className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
            Even
          </span>
          <span className="mt-0.5 block font-display text-xl font-bold tabular-nums text-[var(--rg-text-2)]">
            {edgeCounts.even}
          </span>
        </div>
        <div>
          <span className="block truncate font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-2)]">
            {nameB} favored
          </span>
          <span className="mt-0.5 inline-flex items-center gap-1.5 font-display text-xl font-bold tabular-nums text-[var(--rg-text)]">
            <span aria-hidden="true" className="size-2 rounded-full bg-[var(--rg-series-2)]" />
            {edgeCounts.bEdges}
            <span className="font-mono text-[11px] font-normal text-[var(--rg-text-3)]">
              {edgeCounts.bEdges === 1 ? 'map' : 'maps'}
            </span>
          </span>
        </div>
      </div>

      {/* Map Edge Rows */}
      {visibleRows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--rg-border)] bg-[color-mix(in_srgb,var(--rg-n-950)_45%,transparent)] p-6 text-center">
          <p className="text-xs text-[var(--rg-text-2)]">
            No shared verified maps in the current sample window yet. Switch to Active Pool to view individual map pools.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleRows.map(row => {
            const aLow = row.a.tier === 'LOW_SAMPLE';
            const bLow = row.b.tier === 'LOW_SAMPLE';
            const pctA = !aLow && row.a.winrate !== null ? Math.max(6, Math.round(row.a.winrate)) : 0;
            const pctB = !bLow && row.b.winrate !== null ? Math.max(6, Math.round(row.b.winrate)) : 0;

            return (
              <article
                key={row.mapKey}
                className="rounded-xl border border-[var(--rg-border)] bg-[color-mix(in_srgb,var(--rg-n-950)_55%,transparent)] p-3.5 transition-colors duration-150 ease-out hover:border-[var(--rg-border-strong)]"
              >
                <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                  {/* Player A Side */}
                  <div className="flex items-center justify-between gap-3 md:justify-start">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="size-2 shrink-0 rounded-full bg-[var(--rg-series-1)]"
                        />
                        <span className="truncate font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
                          {nameA}
                        </span>
                      </div>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span
                          className={cn(
                            'font-display text-lg font-bold leading-none tabular-nums',
                            row.edge === 'a' ? 'text-[var(--rg-good)]' : 'text-[var(--rg-text)]',
                          )}
                        >
                          {aLow ? 'Low sample' : `${Math.round(row.a.winrate ?? 0)}%`}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[var(--rg-text-2)]">
                          {row.a.decided > 0 ? row.a.record : '0-0'}
                          {aLow && ` (${row.a.decided}/${MIN_VETO_MATCHES})`}
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                        RTG {row.a.avgRating !== null ? row.a.avgRating.toFixed(2) : '—'}
                        <span className="mx-1.5 text-[var(--rg-border-strong)]">·</span>
                        ADR {row.a.avgAdr !== null ? row.a.avgAdr.toFixed(1) : '—'}
                      </p>
                    </div>
                  </div>

                  {/* Center Map Identity + Edge Callout */}
                  <div className="flex flex-col items-center justify-center gap-1.5 text-center md:min-w-[200px]">
                    <div className="flex items-center gap-2">
                      {row.thumbnail ? (
                        <img
                          src={row.thumbnail}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="h-6 w-10 rounded border border-[var(--rg-border)] object-cover"
                        />
                      ) : (
                        <span className="flex h-6 w-10 items-center justify-center rounded border border-[var(--rg-border)] bg-[var(--rg-surface-2)] text-[var(--rg-text-3)]">
                          <MapIcon size={12} aria-hidden="true" />
                        </span>
                      )}
                      <span className="font-display text-sm font-bold text-[var(--rg-text)]">
                        {row.label}
                      </span>
                    </div>

                    {row.edge === 'low_sample' ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--rg-border)] bg-[var(--rg-surface-2)] px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
                        <ShieldAlert size={11} aria-hidden="true" />
                        Need data
                      </span>
                    ) : row.edge === 'even' ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--rg-border-strong)] bg-[var(--rg-surface-2)] px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
                        <Minus size={11} aria-hidden="true" />
                        Even
                      </span>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider"
                        style={{
                          borderColor:
                            row.edge === 'a'
                              ? 'color-mix(in srgb, var(--rg-series-1) 50%, transparent)'
                              : 'color-mix(in srgb, var(--rg-series-2) 50%, transparent)',
                          backgroundColor:
                            row.edge === 'a'
                              ? 'color-mix(in srgb, var(--rg-series-1) 14%, var(--rg-n-950))'
                              : 'color-mix(in srgb, var(--rg-series-2) 14%, var(--rg-n-950))',
                          color: row.edge === 'a' ? 'var(--rg-series-1)' : 'var(--rg-series-2)',
                        }}
                      >
                        <CheckCircle2 size={11} aria-hidden="true" />
                        ▲ {row.edge === 'a' ? nameA : nameB} ({row.edgeReason})
                      </span>
                    )}
                  </div>

                  {/* Player B Side */}
                  <div className="flex items-center justify-between gap-3 md:justify-end md:text-right">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 md:justify-end">
                        <span className="truncate font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
                          {nameB}
                        </span>
                        <span
                          aria-hidden="true"
                          className="size-2 shrink-0 rounded-full bg-[var(--rg-series-2)]"
                        />
                      </div>
                      <div className="mt-1 flex items-baseline gap-2 md:justify-end">
                        <span className="font-mono text-[11px] tabular-nums text-[var(--rg-text-2)]">
                          {row.b.decided > 0 ? row.b.record : '0-0'}
                          {bLow && ` (${row.b.decided}/${MIN_VETO_MATCHES})`}
                        </span>
                        <span
                          className={cn(
                            'font-display text-lg font-bold leading-none tabular-nums',
                            row.edge === 'b' ? 'text-[var(--rg-good)]' : 'text-[var(--rg-text)]',
                          )}
                        >
                          {bLow ? 'Low sample' : `${Math.round(row.b.winrate ?? 0)}%`}
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                        RTG {row.b.avgRating !== null ? row.b.avgRating.toFixed(2) : '—'}
                        <span className="mx-1.5 text-[var(--rg-border-strong)]">·</span>
                        ADR {row.b.avgAdr !== null ? row.b.avgAdr.toFixed(1) : '—'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Mirrored Winrate Comparison Bar */}
                <div className="mt-2.5 grid grid-cols-2 gap-1.5" aria-hidden="true">
                  <div className="flex h-1.5 justify-end overflow-hidden rounded-full bg-[var(--rg-surface-2)]">
                    <div
                      className="h-full rounded-full transition-[width] duration-200 ease-out"
                      style={{
                        width: `${pctA}%`,
                        backgroundColor: 'var(--rg-series-1)',
                        opacity: row.edge === 'b' ? 0.45 : 1,
                      }}
                    />
                  </div>
                  <div className="flex h-1.5 justify-start overflow-hidden rounded-full bg-[var(--rg-surface-2)]">
                    <div
                      className="h-full rounded-full transition-[width] duration-200 ease-out"
                      style={{
                        width: `${pctB}%`,
                        backgroundColor: 'var(--rg-series-2)',
                        opacity: row.edge === 'a' ? 0.45 : 1,
                      }}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
