import BetaBadge from '../BetaBadge';
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, ArrowUpDown, Crown } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '../../lib/utils';
import { getPremierBadge, getPremierColor } from '../../lib/ranks';
import MatchAceBadge from '../MatchAceBadge';
import { AvatarWithBadge, CyberCorner, MemberBadge } from '../Tactical';
import { TrustScoreBadge, RatedFlagsBadge, buildPartyColorMap } from '../PlayerSignals';
import { getStatColor, sanitizePlayerName } from '../../lib/displayHelpers';
export { getStatColor, sanitizePlayerName };

export const ScoreboardTable = ({ teamName, players, isWinner, isBravo, selfSteamId, highlightSteamId, isUserTeam }: any) => {
  const [sortBy, setSortBy] = useState<'rating' | 'adr' | 'kills' | 'hsPercent' | 'kast'>('rating');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const shouldReduceMotion = useReducedMotion();

  const toggleSort = (col: typeof sortBy) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const sortedPlayers = useMemo(() => {
    return [...(players || [])].sort((a: any, b: any) => {
      const av = Number(a[sortBy] || 0);
      const bv = Number(b[sortBy] || 0);
      return sortDir === 'desc' ? bv - av : av - bv;
    });
  }, [players, sortBy, sortDir]);

  const topRatingId = useMemo(() => {
    if (!players || players.length === 0) return null;
    return [...players].sort((a: any, b: any) => Number(b.rating || 0) - Number(a.rating || 0))[0]?.steamId;
  }, [players]);

  const partyColors = useMemo(() => buildPartyColorMap(players || []), [players]);

  const avgRating =
    players.length && players.every((p: any) => p.rating != null)
      ? (players.reduce((a: number, b: any) => a + Number(b.rating), 0) / players.length).toFixed(2)
      : '—';
  const avgAdr =
    players.length && players.every((p: any) => p.adr != null)
      ? Math.round(players.reduce((a: number, b: any) => a + Number(b.adr), 0) / players.length)
      : '—';

  const seriesColor = isBravo ? 'var(--rg-series-2)' : 'var(--rg-series-1)';

  return (
    <div
      className={cn(
        'rated-glow-card flex flex-col overflow-hidden rounded-2xl border bg-surface/90 shadow-2xl backdrop-blur-md',
        isWinner ? 'border-success/35' : 'border-white/10'
      )}
    >
      <div
        className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-5 py-4 sm:px-6"
        style={{
          background: `linear-gradient(95deg, color-mix(in srgb, ${seriesColor} 14%, var(--rg-surface)) 0%, var(--rg-surface) 58%)`,
        }}
      >
        <div className="flex items-center gap-3.5">
          <span
            className="h-9 w-1.5 rounded-full"
            style={{ backgroundColor: isUserTeam ? 'var(--rg-accent)' : seriesColor }}
            aria-hidden="true"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn('font-display text-base font-bold tracking-wider uppercase', isUserTeam ? 'text-accent' : 'text-white')}>
                {teamName}
              </span>
              {isWinner ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-success/40 bg-success/15 px-2.5 py-0.5 font-mono text-[11px] font-bold tracking-wider text-success uppercase">
                  <Crown size={11} aria-hidden="true" /> WIN
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border border-white/15 bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-muted uppercase">
                  TEAM
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-3 font-mono text-[11px] text-[var(--rg-text-2)] tabular-nums">
              <span title="Team average damage dealt per round">Avg ADR: <strong className="text-white">{avgAdr}</strong></span>
              <span aria-hidden="true" className="text-white/20">·</span>
              <span>{players.length} players</span>
            </div>
          </div>
        </div>
        <div
          className="flex flex-col items-end rounded-xl border border-white/10 bg-[var(--rg-n-900)]/75 px-3.5 py-2 text-right"
          title="Average overall impact rating for this team (1.00 is baseline)"
        >
          <span className="block font-mono text-[11px] font-semibold tracking-wider text-muted uppercase">AVG RATING</span>
          <span className={cn('mt-0.5 font-display text-2xl font-bold leading-none tabular-nums', getStatColor(Number(avgRating), 'rating'))}>
            {avgRating}
          </span>
        </div>
      </div>

      <div tabIndex={0} role="region" aria-label={`Scoreboard for ${teamName}`} className="match-scoreboard-scroll max-w-full overflow-auto focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent">
        <table className="w-full min-w-max border-separate border-spacing-0 text-left font-mono text-xs">
          <thead>
            <tr className="border-b border-white/10 bg-[var(--rg-n-900)]/80 text-[11px] font-bold tracking-wider text-[var(--rg-text-2)] uppercase">
              <th scope="col" className="px-3 py-2.5 sm:px-4">Player</th>
              <th scope="col" className="px-1.5 py-2.5 text-center" title="Trust Score">TS</th>
              {[
                { key: 'rating', label: 'RTG', tip: 'Overall match impact rating (1.00 is average)' },
                { key: 'adr', label: 'ADR', tip: 'Average Damage per Round (80+ is strong)' },
                { key: 'kills', label: 'K/D/A', tip: 'Kills / Deaths / Assists and +/- K-D differential' },
                { key: 'hsPercent', label: 'HS%', tip: 'Percentage of kills scored by headshot' },
                { key: 'kast', label: 'KAST', tip: 'Rounds with a Kill, Assist, Survival, or Traded death (70%+ is strong)' },
              ].map((col) => {
                const isSorted = sortBy === col.key;
                const SortIcon = !isSorted ? ArrowUpDown : sortDir === 'desc' ? ArrowDown : ArrowUp;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={isSorted ? (sortDir === 'desc' ? 'descending' : 'ascending') : 'none'}
                    className="px-1.5 py-2.5 text-right sm:px-2"
                  >
                    <button
                      type="button"
                      title={col.tip}
                      onClick={() => toggleSort(col.key as typeof sortBy)}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1 py-0.5 transition-[color,background-color,transform] duration-150 ease-out hover:bg-white/[0.06] hover:text-white active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                        isSorted && 'bg-accent/10 text-accent'
                      )}
                    >
                      {col.label}
                      <SortIcon size={10} className={isSorted ? 'opacity-100' : 'opacity-60'} aria-hidden="true" />
                    </button>
                  </th>
                );
              })}
              <th scope="col" className="px-2 py-2.5 text-center" title="Rated integrity & ban flags">Flags</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {sortedPlayers.map((p: any, idx: number) => {
              const kdDiff = Number(p.kills || 0) - Number(p.deaths || 0);
              const isMvp = p.steamId === topRatingId && Number(p.rating || 0) > 0;
              const isSelf = Boolean(selfSteamId && p.steamId === selfSteamId);
              const isViewed = Boolean(!isSelf && highlightSteamId && p.steamId === highlightSteamId);
              const cleanName = sanitizePlayerName(
                typeof p.name === 'string'
                  ? p.name.replace(/[\u034F\u115F\u1160\u17B4\u17B5\u180E\u205F\u3000\uFE00-\uFE0F]/g, '')
                  : p.name,
                p.steamId
              );
              const adrVal = Number(p.adr || 0);
              const adrPct = Math.min(100, Math.max(0, Math.round((adrVal / 130) * 100)));
              const ratingVal = Number(p.rating || 0);
              const hasHighFlags = Array.isArray(p.flags) && p.flags.some((f: any) => f.severity === 'high');
              const partyBar = typeof p.teamGroup === 'number' ? partyColors.get(p.teamGroup) : undefined;
              return (
                <motion.tr
                  key={p.steamId}
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1], delay: shouldReduceMotion ? 0 : idx * 0.025 }}
                  style={!isSelf && !isViewed && partyBar ? { boxShadow: `inset 3px 0 0 ${partyBar}` } : undefined}
                  className={cn(
                    'group transition-colors duration-150 ease-out odd:bg-transparent even:bg-white/[0.015] hover:bg-[var(--rg-n-700)]/55',
                    hasHighFlags && !isSelf && 'bg-[var(--rg-bad)]/[0.06] hover:bg-[var(--rg-bad)]/[0.11]',
                    isSelf && 'bg-accent/[0.09] hover:bg-accent/[0.14] shadow-[inset_3px_0_0_var(--rg-accent)]',
                    isViewed && 'bg-white/[0.04] hover:bg-white/[0.07] shadow-[inset_3px_0_0_var(--rg-series-2)]'
                  )}
                >
                  <td className="px-3 py-2.5 sm:px-4">
                    <Link
                      to={`/player/${p.steamId}`}
                      className="flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                    >
                      <AvatarWithBadge src={p.avatar} name={cleanName} rating={p.rating} registered={p.registered} size={34} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              'max-w-[110px] truncate font-sans text-sm font-bold leading-tight transition-colors duration-150 ease-out group-hover:text-accent sm:max-w-[130px]',
                              isSelf ? 'text-accent' : 'text-white'
                            )}
                          >
                            {cleanName}
                          </span>
                          {p.registered && <MemberBadge compact memberSince={p.memberSince} />}
                          {isSelf && (
                            <span className="inline-flex items-center rounded border border-accent/60 bg-accent px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none text-[var(--rg-on-accent)]">
                              YOU
                            </span>
                          )}
                          {isViewed && (
                            <span className="inline-flex items-center rounded border border-[var(--rg-series-2)]/50 bg-[var(--rg-series-2)]/15 px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none text-[var(--rg-series-2)]">
                              VIEWING
                            </span>
                          )}
                          {isMvp && (
                            <span
                              className="inline-flex items-center gap-1 rounded border border-[var(--rg-tier-gold)]/45 bg-[var(--rg-tier-gold)]/12 px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none text-[var(--rg-tier-gold)]"
                              title="Team highest rated player"
                            >
                              <Crown size={10} aria-hidden="true" />
                              MVP
                            </span>
                          )}
                          <MatchAceBadge count={p.kills5} />
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          {p.premierRatingAfter > 0 ? (
                            <div className="relative inline-flex w-fit items-center">
                              <img src={getPremierBadge(p.premierRatingAfter)} alt={`Premier ${p.premierRatingAfter}`} className="h-5 w-auto" />
                              <span
                                className="absolute inset-0 flex items-center justify-center pl-2 font-display text-[11px] font-bold tabular-nums"
                                style={{ color: getPremierColor(p.premierRatingAfter) }}
                              >
                                {p.premierRatingAfter.toLocaleString()}
                              </span>
                            </div>
                          ) : (
                            <span className="inline-block rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[11px] leading-none text-muted">
                              Unrated
                            </span>
                          )}
                          {p.premierRatingBefore > 0 && p.premierRatingAfter > 0 && (
                            <span className="text-[11px] tabular-nums text-[var(--rg-text-2)]">
                              {p.premierRatingBefore.toLocaleString()} → {p.premierRatingAfter.toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>
                    </Link>
                  </td>
                  <td className="px-1.5 py-2.5 text-center">
                    <TrustScoreBadge
                      score={typeof p.tr === 'number' ? p.tr : null}
                      sampleCount={typeof p.trSample === 'number' ? p.trSample : undefined}
                    />
                  </td>
                  <td className="px-1.5 py-2.5 text-right tabular-nums sm:px-2">
                    <span
                      className={cn(
                        'inline-flex min-w-[2.9rem] items-center justify-center rounded-md border px-1.5 py-1 font-display text-sm font-bold leading-none',
                        p.rating == null
                          ? 'border-white/10 bg-white/[0.03] text-muted'
                          : ratingVal >= 1.15
                            ? 'border-success/35 bg-success/12 text-success'
                            : ratingVal < 0.85
                              ? 'border-danger/35 bg-danger/12 text-danger'
                              : 'border-white/12 bg-white/[0.04] text-white'
                      )}
                    >
                      {p.rating == null ? '—' : p.rating.toFixed(2)}
                    </span>
                  </td>
                  <td className="px-1.5 py-2.5 text-right tabular-nums sm:px-2">
                    <div className="inline-flex flex-col items-end">
                      <span className={cn('font-display text-sm font-bold leading-none', getStatColor(p.adr, 'adr'))}>
                        {p.adr == null ? '—' : Math.round(p.adr)}
                      </span>
                      <span
                        className="relative mt-1 h-1 w-10 overflow-hidden rounded-full bg-[var(--rg-n-950)] ring-1 ring-white/10"
                        aria-hidden="true"
                      >
                        <span
                          className={cn(
                            'block h-full rounded-full',
                            adrVal >= 85 ? 'bg-success' : adrVal > 0 && adrVal < 65 ? 'bg-danger' : 'bg-[var(--rg-text-3)]'
                          )}
                          style={{ width: `${adrPct}%` }}
                        />
                        <span
                          className="absolute inset-y-0 left-[61.5%] w-px bg-white/35"
                          title="80 ADR benchmark"
                        />
                      </span>
                    </div>
                  </td>
                  <td className="px-1.5 py-2.5 text-right tabular-nums sm:px-2">
                    <div className="inline-flex flex-col items-end gap-0.5">
                      <span className="text-xs font-bold leading-none text-white">
                        {p.kills}/{p.deaths}/{p.assists}
                      </span>
                      <span
                        className={cn(
                          'text-[11px] font-bold leading-none',
                          kdDiff > 0 ? 'text-success' : kdDiff < 0 ? 'text-danger' : 'text-muted'
                        )}
                      >
                        {kdDiff > 0 ? `+${kdDiff}` : kdDiff}
                      </span>
                    </div>
                  </td>
                  <td className={cn('px-1.5 py-2.5 text-right text-xs font-bold tabular-nums sm:px-2', getStatColor(p.hsPercent, 'hs'))}>
                    {Math.round(p.hsPercent || 0)}%
                  </td>
                  <td className={cn('px-1.5 py-2.5 text-right text-xs font-bold tabular-nums sm:px-2', getStatColor(p.kast, 'kast'))}>
                    {p.kast == null ? '—' : `${Math.round(p.kast)}%`}
                  </td>
                  <td className="px-2 py-2.5 text-center">
                    <RatedFlagsBadge flags={p.flags} />
                  </td>
                </motion.tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const TelemetryCard = ({ icon: Icon, label, value, sub, color }: any) => (
  <div className="rated-glow-card rounded-xl bg-surface/85 border border-white/10 p-5 sm:p-7 flex flex-col items-center justify-center relative group overflow-hidden">
    <Icon size={22} className={cn("mb-5 transition-transform duration-150 ease-out group-hover:scale-110", color === 'gold' ? 'text-accent/70' : 'text-blue-400/70')} aria-hidden="true" />
    <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono text-[var(--rg-text-2)] uppercase tracking-wide mb-2.5 font-bold">{label}{/time to damage|reaction|crosshair|preaim|aim score|utility score|position/i.test(label) && <BetaBadge />}</div>
    <div className={cn("text-4xl sm:text-5xl font-display font-black tabular-nums mb-1.5 tracking-tight", color === 'gold' ? 'text-white group-hover:text-accent transition-colors duration-150 ease-out' : 'text-white')}>
      {value}
    </div>
    <div className="text-[11px] font-mono text-muted uppercase tracking-[0.16em] font-semibold mt-3 text-center">{sub}</div>
    <CyberCorner position="bottom-left" size={8} />
  </div>
);

export const TelemetryRow = ({ label, value, rating, color = 'text-white', title }: any) => (
  <tr className="hover:bg-white/[0.03] transition-colors duration-150 ease-out group" title={title}>
    <td className="p-4 sm:p-5 text-white/70 uppercase font-bold tracking-wider text-[11px]">{label}</td>
    <td className={cn("p-4 sm:p-5 text-right font-black text-xl tabular-nums", color)}>{value}</td>
    <td className="p-4 sm:p-5">
      <div className="flex items-center gap-2.5">
        <div
          className={cn(
            "w-2 h-2 rounded-full",
            rating === 'ELITE' ? 'bg-accent' :
            rating === 'HIGH' ? 'bg-blue-400' :
            rating === 'N/A' ? 'bg-white/30' :
            rating === 'SUSPICIOUS' ? 'bg-danger' : 'bg-success'
          )}
        />
        <span
          className={cn(
            "text-[11px] font-mono font-bold uppercase tracking-widest",
            rating === 'ELITE' ? 'text-accent' :
            rating === 'HIGH' ? 'text-blue-400' :
            rating === 'N/A' ? 'text-muted' :
            rating === 'SUSPICIOUS' ? 'text-danger' : 'text-success/80'
          )}
        >
          {rating}
        </span>
      </div>
    </td>
  </tr>
);
