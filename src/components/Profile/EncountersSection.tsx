import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpDown, ArrowUpRight, Flame, ShieldAlert, Sparkles, Trophy, Users } from 'lucide-react';
import { cn } from '../../lib/utils';
import { getPremierBadge, getPremierColor } from '../../lib/ranks';
import { AvatarWithBadge, MemberBadge, TierBadge } from '../Tactical';
import { filterEncounters, sanitizePlayerName } from '../../lib/displayHelpers';
export { filterEncounters };

interface EncountersSectionProps {
  encounters: any[];
  matchingEncounters: any[];
  encounterSearch: string;
  onSearchChange: (value: string) => void;
  visibleEncounterPage: number;
  encounterPages: number;
  onPageChange: (page: number) => void;
}

type EncounterSortKey = 'matches' | 'winRateTogether' | 'winRateAgainst' | 'avgRating';

interface SynergyTag {
  label: 'Win-Rate Lifter' | 'Core Stack' | 'High Impact Duo';
  tone: 'good' | 'info' | 'accent';
}

const MIN_LIFT_GAMES = 3;
const MIN_CORE_GAMES = 2;

function getSynergyTags(enc: any, lift: number | null): SynergyTag[] {
  const tags: SynergyTag[] = [];
  const together = Number(enc?.together) || 0;
  const avgRating = Number(enc?.avgRating) || 0;
  if (lift !== null && lift >= 8) {
    tags.push({ label: 'Win-Rate Lifter', tone: 'good' });
  }
  if (together >= 5) {
    tags.push({ label: 'Core Stack', tone: 'info' });
  }
  if (avgRating >= 1.15) {
    tags.push({ label: 'High Impact Duo', tone: 'accent' });
  }
  return tags;
}

function SynergyLiftBadge({ lift, compact = false }: { lift: number; compact?: boolean }) {
  const isPositive = lift > 0;
  const isNegative = lift < 0;
  const symbol = isPositive ? '▲' : isNegative ? '▼' : '•';
  const signedValue = isPositive ? `+${lift}%` : `${lift}%`;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded border font-mono text-[11px] font-bold tabular-nums whitespace-nowrap',
        compact ? 'px-1.5 py-0.5' : 'px-2 py-0.5',
      )}
      style={
        isPositive
          ? {
              borderColor: 'color-mix(in srgb, var(--rg-good) 40%, transparent)',
              backgroundColor: 'var(--rg-good-soft)',
              color: 'var(--rg-good)',
            }
          : isNegative
            ? {
                borderColor: 'color-mix(in srgb, var(--rg-bad) 40%, transparent)',
                backgroundColor: 'var(--rg-bad-soft)',
                color: 'var(--rg-bad)',
              }
            : {
                borderColor: 'var(--rg-border)',
                backgroundColor: 'var(--rg-surface-2)',
                color: 'var(--rg-text-2)',
              }
      }
      title={
        isPositive
          ? `${signedValue} win rate above your teammate encounter baseline`
          : isNegative
            ? `${signedValue} win rate below your teammate encounter baseline`
            : 'Matches your teammate encounter baseline'
      }
    >
      <span aria-hidden="true">{symbol}</span>
      <span>{compact ? signedValue : `${signedValue} WR lift`}</span>
    </span>
  );
}

function SynergyTagPill({ tag }: { tag: SynergyTag }) {
  const style: React.CSSProperties =
    tag.tone === 'good'
      ? {
          borderColor: 'color-mix(in srgb, var(--rg-good) 38%, transparent)',
          backgroundColor: 'var(--rg-good-soft)',
          color: 'var(--rg-good)',
        }
      : tag.tone === 'info'
        ? {
            borderColor: 'color-mix(in srgb, var(--rg-info) 38%, transparent)',
            backgroundColor: 'var(--rg-info-soft)',
            color: 'var(--rg-info)',
          }
        : {
            borderColor: 'color-mix(in srgb, var(--rg-accent) 38%, transparent)',
            backgroundColor: 'var(--rg-surface-2)',
            color: 'var(--rg-accent-text, var(--rg-accent))',
          };

  return (
    <span
      className="inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold tracking-tight"
      style={style}
    >
      {tag.label}
    </span>
  );
}

function WinrateBar({ value, emptyLabel }: { value: number | null | undefined; emptyLabel: string }) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return <span className="font-mono text-[11px] text-[var(--rg-text-3)]">{emptyLabel}</span>;
  }
  const positive = value >= 50;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-[var(--rg-n-800)]">
        <div
          className="h-full rounded-full"
          style={{
            width: `${Math.max(0, Math.min(100, value))}%`,
            backgroundColor: positive ? 'var(--rg-good)' : 'var(--rg-bad)',
          }}
        />
      </div>
      <span
        className="font-mono text-xs font-semibold tabular-nums"
        style={{ color: positive ? 'var(--rg-good)' : 'var(--rg-bad)' }}
      >
        {positive ? '▲' : '▼'} {value}%
      </span>
    </div>
  );
}

export const EncountersSection: React.FC<EncountersSectionProps> = ({
  encounters,
  matchingEncounters,
  encounterSearch,
  onSearchChange,
  visibleEncounterPage,
  encounterPages,
  onPageChange,
}) => {
  const [sortBy, setSortBy] = useState<EncounterSortKey>('matches');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [bannedOnly, setBannedOnly] = useState(false);

  const bannedCount = useMemo(
    () => encounters.filter((e: any) => Boolean(e?.vacBanned || Number(e?.gameBans) > 0)).length,
    [encounters],
  );

  const bestDuo = useMemo(() => {
    const candidates = encounters.filter(
      (e: any) => Number(e?.together) >= 2 && typeof e?.winRateTogether === 'number' && Number.isFinite(e.winRateTogether),
    );
    if (candidates.length === 0) return null;
    return [...candidates].sort(
      (a: any, b: any) =>
        Number(b.winRateTogether) - Number(a.winRateTogether) || Number(b.together) - Number(a.together),
    )[0];
  }, [encounters]);

  const topRival = useMemo(() => {
    const candidates = encounters.filter((e: any) => Number(e?.against) >= 2);
    if (candidates.length === 0) return null;
    return [...candidates].sort(
      (a: any, b: any) =>
        Number(b.against) - Number(a.against) || Number(b.avgRating || 0) - Number(a.avgRating || 0),
    )[0];
  }, [encounters]);

  const baselineWR = useMemo(() => {
    let weightedWrSum = 0;
    let totalTogetherGames = 0;
    for (const enc of encounters) {
      const together = Number(enc?.together) || 0;
      const wr = enc?.winRateTogether;
      if (together > 0 && typeof wr === 'number' && Number.isFinite(wr)) {
        weightedWrSum += wr * together;
        totalTogetherGames += together;
      }
    }
    if (totalTogetherGames === 0) return null;
    return Math.round(weightedWrSum / totalTogetherGames);
  }, [encounters]);

  const recommendedCore = useMemo(() => {
    const eligible = encounters.filter((e: any) => {
      const isBanned = Boolean(e?.isBanned || e?.vacBanned || Number(e?.gameBans) > 0);
      return (
        !isBanned &&
        Number(e?.together) >= MIN_CORE_GAMES &&
        typeof e?.winRateTogether === 'number' &&
        Number.isFinite(e.winRateTogether)
      );
    });
    if (eligible.length === 0) return [];
    return [...eligible]
      .sort((a: any, b: any) => {
        const aTogether = Number(a.together);
        const bTogether = Number(b.together);
        const aConfirmed = aTogether >= MIN_LIFT_GAMES ? 1 : 0;
        const bConfirmed = bTogether >= MIN_LIFT_GAMES ? 1 : 0;
        return (
          Number(b.winRateTogether) - Number(a.winRateTogether) ||
          bConfirmed - aConfirmed ||
          bTogether - aTogether ||
          Number(b.avgRating || 0) - Number(a.avgRating || 0)
        );
      })
      .slice(0, 4)
      .map((enc: any) => {
        const together = Number(enc.together);
        const lift =
          together >= MIN_LIFT_GAMES && baselineWR !== null
            ? Math.round(Number(enc.winRateTogether) - baselineWR)
            : null;
        return {
          enc,
          lift,
          tags: getSynergyTags(enc, lift),
        };
      });
  }, [encounters, baselineWR]);

  const coreSummary = useMemo(() => {
    if (recommendedCore.length === 0) return null;
    const totalGames = recommendedCore.reduce((sum, item) => sum + Number(item.enc.together), 0);
    const combinedWr = Math.round(
      recommendedCore.reduce(
        (sum, item) => sum + Number(item.enc.winRateTogether) * Number(item.enc.together),
        0,
      ) / totalGames,
    );
    const verifiedLiftCount = recommendedCore.filter((item) => item.lift !== null).length;
    return {
      count: recommendedCore.length,
      totalGames,
      combinedWr,
      verifiedLiftCount,
    };
  }, [recommendedCore]);

  const toggleSort = (col: EncounterSortKey) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const sortedEncounters = useMemo(() => {
    const base = bannedOnly
      ? matchingEncounters.filter((e: any) => Boolean(e?.vacBanned || Number(e?.gameBans) > 0))
      : matchingEncounters;
    return [...base].sort((a: any, b: any) => {
      const av = a[sortBy] == null ? -1 : Number(a[sortBy]);
      const bv = b[sortBy] == null ? -1 : Number(b[sortBy]);
      return sortDir === 'desc' ? bv - av : av - bv;
    });
  }, [matchingEncounters, sortBy, sortDir, bannedOnly]);

  if (encounters.length === 0) return null;

  return (
    <section aria-label="Frequent encounters" className="rated-glow-card rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 className="profile-data-heading"><Users size={15} aria-hidden="true" />Encounters</h2>
          <span className="font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
            {encounters.length} players across analyzed demos
          </span>
          {bannedCount > 0 && (
            <button
              type="button"
              onClick={() => setBannedOnly((v) => !v)}
              aria-pressed={bannedOnly}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold transition-colors duration-150',
                bannedOnly
                  ? 'border-[var(--rg-bad)] bg-[var(--rg-bad)] text-white'
                  : 'border-[var(--rg-bad)]/45 bg-[var(--rg-bad-soft)] text-[var(--rg-bad)] hover:border-[var(--rg-bad)]',
              )}
            >
              <ShieldAlert size={11} aria-hidden="true" />
              <span>VAC Watch: {bannedCount} banned</span>
            </button>
          )}
        </div>
        <input
          type="search"
          aria-label="Find an encounter"
          placeholder="Find by name or Steam ID"
          value={encounterSearch}
          onChange={(event) => onSearchChange(event.target.value)}
          className="h-9 w-full max-w-xs rounded-lg border border-[var(--rg-border)] bg-[var(--rg-bg)] px-3 text-xs text-[var(--rg-text)] placeholder:text-[var(--rg-text-3)] transition-[border-color] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
        />
      </div>

      {(bestDuo || topRival) && (
        <div className="mb-3.5 grid gap-2.5 sm:grid-cols-2">
          {bestDuo && (
            <Link
              to={`/player/${bestDuo.steamId}`}
              className="group flex items-center justify-between gap-3 rounded-lg border border-[var(--rg-good)]/25 bg-[var(--rg-good-soft)]/35 px-3.5 py-2.5 transition-colors duration-150 hover:border-[var(--rg-good)]/55"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <AvatarWithBadge
                  src={bestDuo.avatar}
                  name={sanitizePlayerName(bestDuo.name, bestDuo.steamId)}
                  registered={Boolean(bestDuo.registered || bestDuo.isRegistered)}
                  size={34}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-good)]">
                    <Trophy size={11} aria-hidden="true" />
                    <span>Best Duo</span>
                  </div>
                  <p className="truncate text-sm font-bold text-white group-hover:text-[var(--rg-accent)]">
                    {sanitizePlayerName(bestDuo.name, bestDuo.steamId)}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right font-mono">
                <div className="text-sm font-bold tabular-nums text-[var(--rg-good)]">
                  ▲ {bestDuo.winRateTogether}% WR
                </div>
                <div className="text-[11px] tabular-nums text-[var(--rg-text-3)]">
                  {bestDuo.together} games together
                </div>
              </div>
            </Link>
          )}

          {topRival && (
            <Link
              to={`/player/${topRival.steamId}`}
              className="group flex items-center justify-between gap-3 rounded-lg border border-[var(--rg-warn)]/25 bg-[var(--rg-warn-soft)]/30 px-3.5 py-2.5 transition-colors duration-150 hover:border-[var(--rg-warn)]/55"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <AvatarWithBadge
                  src={topRival.avatar}
                  name={sanitizePlayerName(topRival.name, topRival.steamId)}
                  registered={Boolean(topRival.registered || topRival.isRegistered)}
                  size={34}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-warn)]">
                    <Flame size={11} aria-hidden="true" />
                    <span>Top Rival</span>
                  </div>
                  <p className="truncate text-sm font-bold text-white group-hover:text-[var(--rg-accent)]">
                    {sanitizePlayerName(topRival.name, topRival.steamId)}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right font-mono">
                <div className="text-sm font-bold tabular-nums text-[var(--rg-warn)]">
                  {topRival.against}× faced
                </div>
                <div className="text-[11px] tabular-nums text-[var(--rg-text-3)]">
                  {topRival.avgRating > 0 ? `${Number(topRival.avgRating).toFixed(2)} avg rtg` : 'Frequent opponent'}
                </div>
              </div>
            </Link>
          )}
        </div>
      )}

      {coreSummary && (
        <div
          aria-label="Squad Synergy Core"
          className="mb-3.5 rounded-lg border border-[var(--rg-border)] bg-[var(--rg-bg)]/70 p-3"
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text)]">
                <Sparkles size={12} className="text-[var(--rg-accent-text,var(--rg-accent))]" aria-hidden="true" />
                <span>Squad Synergy Core</span>
              </div>
              <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                Recommended 5-Stack Core ({coreSummary.count}/4 verified teammates)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums">
              <span
                className="font-bold"
                style={{ color: coreSummary.combinedWr >= 50 ? 'var(--rg-good)' : 'var(--rg-bad)' }}
              >
                {coreSummary.combinedWr >= 50 ? '▲' : '▼'} {coreSummary.combinedWr}% combined WR
              </span>
              <span className="text-[var(--rg-text-2)]">
                {coreSummary.totalGames} games together
              </span>
              {baselineWR !== null && (
                <span className="text-[var(--rg-text-3)]" title="Weighted win rate across all teammate encounters">
                  Baseline {baselineWR}% WR
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {recommendedCore.map(({ enc, lift, tags }) => {
              const cleanName = sanitizePlayerName(enc.name, enc.steamId);
              const isRegistered = Boolean(enc.registered || enc.isRegistered);
              const wrPositive = Number(enc.winRateTogether) >= 50;
              return (
                <Link
                  key={enc.steamId}
                  to={`/player/${enc.steamId}`}
                  className="group flex flex-col justify-between gap-2 rounded-lg border border-[var(--rg-border)] bg-[var(--rg-surface)] p-2.5 transition-colors duration-150 hover:border-[var(--rg-accent)]/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-accent)]/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <AvatarWithBadge
                        src={enc.avatar}
                        name={cleanName}
                        registered={isRegistered}
                        rating={enc.avgRating}
                        size={28}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[var(--rg-text)] transition-colors duration-150 group-hover:text-[var(--rg-accent-text,var(--rg-accent))]">
                          {cleanName}
                        </p>
                        <p className="font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                          {enc.together} games{enc.avgRating > 0 ? ` · ${Number(enc.avgRating).toFixed(2)} rtg` : ''}
                        </p>
                      </div>
                    </div>
                    <span
                      className="shrink-0 font-mono text-xs font-bold tabular-nums"
                      style={{ color: wrPositive ? 'var(--rg-good)' : 'var(--rg-bad)' }}
                    >
                      {wrPositive ? '▲' : '▼'} {enc.winRateTogether}%
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {lift !== null ? (
                      <SynergyLiftBadge lift={lift} />
                    ) : (
                      <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                        Needs {MIN_LIFT_GAMES}+ games for lift
                      </span>
                    )}
                    {tags.map((tag) => (
                      <SynergyTagPill key={tag.label} tag={tag} />
                    ))}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--rg-border)] font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">
              <th scope="col" className="py-2 pr-3">Player</th>
              <th scope="col" className="px-2.5 py-2 text-center" title="Account status and Rated membership">Flags / Status</th>
              <th scope="col" className="px-2.5 py-2 text-center" title="Latest recorded Premier rating">Rank</th>
              <th scope="col" className="px-2.5 py-2 text-center" aria-sort={sortBy === 'matches' ? (sortDir === 'desc' ? 'descending' : 'ascending') : 'none'}>
                <button
                  type="button"
                  onClick={() => toggleSort('matches')}
                  title="Total analyzed matches played with or against this player"
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 transition-colors duration-150 ease-out hover:text-[var(--rg-text)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-accent)]/60',
                    sortBy === 'matches' && 'text-[var(--rg-accent)]'
                  )}
                >
                  Matches
                  <ArrowUpDown size={11} className="opacity-70" aria-hidden="true" />
                </button>
              </th>
              <th scope="col" className="px-2.5 py-2 text-center" title="Matches played on the same team (With) vs. on the opposing team (Vs)">With / Vs</th>
              <th scope="col" className="px-2.5 py-2" aria-sort={sortBy === 'winRateTogether' ? (sortDir === 'desc' ? 'descending' : 'ascending') : 'none'}>
                <button
                  type="button"
                  onClick={() => toggleSort('winRateTogether')}
                  title="Win rate in matches where you played on the same team"
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 transition-colors duration-150 ease-out hover:text-[var(--rg-text)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-accent)]/60',
                    sortBy === 'winRateTogether' && 'text-[var(--rg-accent)]'
                  )}
                >
                  Winrate With
                  <ArrowUpDown size={11} className="opacity-70" aria-hidden="true" />
                </button>
              </th>
              <th scope="col" className="px-2.5 py-2" aria-sort={sortBy === 'winRateAgainst' ? (sortDir === 'desc' ? 'descending' : 'ascending') : 'none'}>
                <button
                  type="button"
                  onClick={() => toggleSort('winRateAgainst')}
                  title="Win rate in matches where you played on opposing teams"
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 transition-colors duration-150 ease-out hover:text-[var(--rg-text)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-accent)]/60',
                    sortBy === 'winRateAgainst' && 'text-[var(--rg-accent)]'
                  )}
                >
                  Winrate Against
                  <ArrowUpDown size={11} className="opacity-70" aria-hidden="true" />
                </button>
              </th>
              <th scope="col" className="px-2.5 py-2 text-right" aria-sort={sortBy === 'avgRating' ? (sortDir === 'desc' ? 'descending' : 'ascending') : 'none'}>
                <button
                  type="button"
                  onClick={() => toggleSort('avgRating')}
                  title="Player's average match impact rating across shared demos (1.00 is average)"
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 transition-colors duration-150 ease-out hover:text-[var(--rg-text)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-accent)]/60',
                    sortBy === 'avgRating' && 'text-[var(--rg-accent)]'
                  )}
                >
                  Avg Rating
                  <ArrowUpDown size={11} className="opacity-70" aria-hidden="true" />
                </button>
              </th>
              <th scope="col" className="py-2 pl-2.5 text-right">Profile</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--rg-border)]/60">
            {sortedEncounters.slice((visibleEncounterPage - 1) * 12, visibleEncounterPage * 12).map((enc: any) => {
              const cleanName = sanitizePlayerName(enc.name, enc.steamId);
              const isRegistered = Boolean(enc.registered || enc.isRegistered);
              const isBanned = Boolean(enc.isBanned || enc.vacBanned || (enc.gameBans ?? 0) > 0);
              const ratingColor =
                enc.avgRating >= 1.1 ? 'text-[var(--rg-good)]' :
                enc.avgRating > 0 && enc.avgRating < 0.9 ? 'text-[var(--rg-bad)]' : 'text-[var(--rg-text)]';
              return (
                <tr key={enc.steamId} className="group transition-colors duration-150 ease-out hover:bg-white/[0.03]">
                  <td className="py-2 pr-3">
                    <Link
                      to={`/player/${enc.steamId}`}
                      className="flex items-center gap-2.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-accent)]/60"
                    >
                      <AvatarWithBadge src={enc.avatar} name={cleanName} registered={isRegistered} rating={enc.avgRating} size={28} />
                      <span className="font-semibold text-[var(--rg-text)] transition-colors duration-150 ease-out group-hover:text-[var(--rg-accent)]">
                        {cleanName}
                      </span>
                      {enc.avgRating > 0 && <TierBadge rating={enc.avgRating} size={14} />}
                    </Link>
                  </td>
                  <td className="px-2.5 py-2 text-center">
                    {isBanned || isRegistered ? (
                      <div className="inline-flex items-center justify-center gap-1.5">
                        {isBanned && (
                          <span
                            className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider"
                            style={{
                              borderColor: 'color-mix(in srgb, var(--rg-bad) 45%, transparent)',
                              backgroundColor: 'color-mix(in srgb, var(--rg-bad) 14%, transparent)',
                              color: 'var(--rg-bad)',
                            }}
                            title="Steam VAC or game ban recorded"
                          >
                            <ShieldAlert size={11} aria-hidden="true" />
                            Ban
                          </span>
                        )}
                        {isRegistered && <MemberBadge compact />}
                      </div>
                    ) : (
                      <span className="font-mono text-[11px] text-[var(--rg-text-3)]">—</span>
                    )}
                  </td>
                  <td className="px-2.5 py-2 text-center">
                    {enc.premierRating > 0 ? (
                      <div className="relative inline-flex items-center justify-center">
                        <img src={getPremierBadge(enc.premierRating)} alt={`Premier ${enc.premierRating}`} className="h-5 w-auto" />
                        <span
                          className="absolute inset-0 flex items-center justify-center pl-2 font-display text-[11px] font-bold tabular-nums"
                          style={{ color: getPremierColor(enc.premierRating) }}
                        >
                          {enc.premierRating.toLocaleString()}
                        </span>
                      </div>
                    ) : (
                      <span className="font-mono text-[11px] text-[var(--rg-text-3)]">—</span>
                    )}
                  </td>
                  <td className="px-2.5 py-2 text-center font-mono font-semibold text-[var(--rg-text)] tabular-nums">
                    {enc.matches}
                  </td>
                  <td className="px-2.5 py-2 text-center font-mono text-[11px] text-[var(--rg-text-3)] tabular-nums whitespace-nowrap">
                    W <span className="font-semibold text-[var(--rg-text)]">{enc.together}</span> · Vs <span className="font-semibold text-[var(--rg-text)]">{enc.against}</span>
                  </td>
                  <td className="px-2.5 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <WinrateBar value={enc.winRateTogether} emptyLabel={enc.together ? 'N/A' : '—'} />
                      {Number(enc.together) >= MIN_LIFT_GAMES &&
                        typeof enc.winRateTogether === 'number' &&
                        Number.isFinite(enc.winRateTogether) &&
                        baselineWR !== null && (
                          <SynergyLiftBadge lift={Math.round(enc.winRateTogether - baselineWR)} compact />
                        )}
                    </div>
                  </td>
                  <td className="px-2.5 py-2">
                    <WinrateBar value={enc.winRateAgainst} emptyLabel="—" />
                  </td>
                  <td className={cn('px-2.5 py-2 text-right font-mono font-semibold tabular-nums', ratingColor)}>
                    {enc.avgRating > 0 ? enc.avgRating.toFixed(2) : '—'}
                  </td>
                  <td className="py-2 pl-2.5 text-right">
                    <Link
                      to={`/player/${enc.steamId}`}
                      aria-label={`Open ${cleanName} profile`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--rg-border)] text-[var(--rg-text-3)] transition-[border-color,color,transform] duration-150 ease-out hover:border-[var(--rg-accent)]/50 hover:text-[var(--rg-accent)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-accent)]/60"
                    >
                      <ArrowUpRight size={14} aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {matchingEncounters.length === 0 && <p className="py-3 text-xs text-[var(--rg-text-2)]">No players match this search.</p>}
      {encounterPages > 1 && (
        <nav aria-label="Encounter pages" className="mt-3 flex flex-wrap items-center justify-end gap-2.5">
          <button type="button" className="profile-action active:scale-[0.97]" disabled={visibleEncounterPage === 1} onClick={() => onPageChange(visibleEncounterPage - 1)}>Previous</button>
          <span className="font-mono text-xs text-[var(--rg-text-2)] tabular-nums">Page {visibleEncounterPage} of {encounterPages}</span>
          <button type="button" className="profile-action active:scale-[0.97]" disabled={visibleEncounterPage === encounterPages} onClick={() => onPageChange(visibleEncounterPage + 1)}>Next</button>
        </nav>
      )}
    </section>
  );
};
