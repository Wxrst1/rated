import { Skeleton } from '../components/LoadingStates';
import { useState, useEffect } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Trophy, Globe, Activity, User, Search, ArrowUpRight, Fingerprint, Crown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '../lib/utils';
import {
  getPremierBadge,
  getPremierColor,
  getCompRankIcon,
} from '../lib/ranks';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { InfoTip } from '@astryxdesign/core/InfoTip';
import { AvatarWithBadge, MemberBadge } from '../components/Tactical';
import { Field, PageHeading } from '../components/ui';
import { fetchCachedJson, getCachedJson, prefetchJson } from '../lib/apiCache';

const PODIUM_STYLES = [
  {
    rankLabel: '1ST',
    tierVar: 'var(--rg-tier-gold)',
    orderClass: 'md:order-2 md:-translate-y-4',
    avatarSize: 112,
    paddingClass: 'p-7 md:pt-8 md:pb-7',
  },
  {
    rankLabel: '2ND',
    tierVar: 'var(--rg-tier-silver)',
    orderClass: 'md:order-1',
    avatarSize: 92,
    paddingClass: 'p-6',
  },
  {
    rankLabel: '3RD',
    tierVar: 'var(--rg-tier-bronze)',
    orderClass: 'md:order-3',
    avatarSize: 92,
    paddingClass: 'p-6',
  },
] as const;

function PremierRatingBadge({ rating, large = false }: { rating: number; large?: boolean }) {
  const label = rating > 0 ? rating.toLocaleString() : '—';
  return (
    <span className={cn("relative inline-flex shrink-0 align-middle", large ? "h-12 text-2xl" : "h-8 text-base")}>
      <img src={getPremierBadge(rating)} alt="" className="h-full w-auto object-contain" />
      <span
        className="absolute inset-y-0 left-[24%] right-[9%] flex items-center justify-center whitespace-nowrap font-display font-bold leading-none tracking-tight tabular-nums"
        style={{ color: getPremierColor(rating) }}
      >
        {label}
      </span>
    </span>
  );
}

export default function Leaderboard() {
  const [activeTab, setActiveTab] = useState<'premier' | 'competitive' | 'wingman'>('premier');
  const [players, setPlayers] = useState<any[]>(() => {
    const cached = getCachedJson<any[]>('/api/leaderboard?mode=premier');
    return Array.isArray(cached) ? cached : [];
  });
  const [loading, setLoading] = useState(() => !Array.isArray(getCachedJson('/api/leaderboard?mode=premier')));
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    const controller = new AbortController();
    const url = `/api/leaderboard?mode=${activeTab}`;
    const cached = retry === 0 ? getCachedJson<any[]>(url) : undefined;
    if (Array.isArray(cached)) {
      setPlayers(cached);
      setFailed(false);
      setLoading(false);
    } else {
      setLoading(true);
      setFailed(false);
    }
    let timer: ReturnType<typeof setTimeout>;
    async function refresh(force: boolean) {
      try {
        const data = await fetchCachedJson<any[]>(url, {
          ttlMs: 30_000,
          force,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!Array.isArray(data)) throw new Error('Invalid leaderboard');
        setPlayers(data);
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) { setPlayers([]); setFailed(true); }
      } finally {
        if (!controller.signal.aborted) { setLoading(false); timer = setTimeout(() => void refresh(true), 30000); }
      }
    }
    if (Array.isArray(cached)) {
      timer = setTimeout(() => void refresh(true), 30000);
    } else {
      void refresh(retry > 0);
    }
    return () => { controller.abort(); clearTimeout(timer); };
  }, [activeTab, retry]);

  const filteredPlayers = players.filter(p => 
    p.name?.toLowerCase().includes(searchQuery.toLowerCase()) || 
    p.steamId?.includes(searchQuery)
  );

  return (
    <div className="leaderboard-page min-h-screen overflow-x-clip bg-transparent text-text selection:bg-accent/20 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        
        <PageHeading eyebrow="The community" title="Leaderboard" icon={<Trophy/>}
          description="Latest recorded ranks from indexed matches. Refreshes every 30 seconds; this is not a live global Valve ranking."/>

        {/* Broadcast Filter Bar */}
        <div className="leaderboard-controls mb-10 rounded-2xl border border-[var(--rg-border)] bg-surface/85 p-3 sm:p-4 backdrop-blur-md">
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">
            <SegmentedControl
              label="Leaderboard mode"
              size="md"
              value={activeTab}
              onChange={value => setActiveTab(value as typeof activeTab)}
            >
              <SegmentedControlItem value="premier" label="Premier" icon={<Activity size={14} aria-hidden="true" />} />
              <SegmentedControlItem value="competitive" label="Competitive" icon={<Globe size={14} aria-hidden="true" />} />
              <SegmentedControlItem value="wingman" label="Wingman" icon={<User size={14} aria-hidden="true" />} />
            </SegmentedControl>
            <span className="hidden items-center gap-2 rounded-lg border border-[var(--rg-border)] bg-[var(--rg-n-900)]/75 px-3 py-2 font-mono text-[11px] text-[var(--rg-text-2)] tabular-nums sm:inline-flex">
              <span className="rated-live-dot text-success" aria-hidden="true" />
              {loading ? 'Syncing…' : `${filteredPlayers.length} ranked`}
            </span>
          </div>
          <Field label="Search leaderboard by player name or Steam ID" isLabelHidden placeholder="Find a player in the rankings" value={searchQuery} onChange={setSearchQuery} startIcon={<Search size={16}/>}/>
        </div>

        {/* TOP 3 PODIUM — #1 centered & elevated on desktop */}
        {!loading && filteredPlayers.length >= 3 && activeTab === 'premier' && !searchQuery.trim() && (
          <section aria-label="Top 3 Premier players" className="mb-12 pt-2 md:pt-5">
            <div className="grid grid-cols-1 items-end gap-5 md:grid-cols-3 lg:gap-6">
              {filteredPlayers.slice(0, 3).map((p, i) => {
                const style = PODIUM_STYLES[i] || PODIUM_STYLES[2];
                const globalRank = players.indexOf(p) + 1;
                const isFirst = i === 0;
                return (
                  <div
                    key={p.steamId}
                    className={cn(
                      'rated-glow-card group relative flex min-w-0 flex-col items-center rounded-2xl border text-center backdrop-blur-md',
                      style.orderClass,
                      style.paddingClass
                    )}
                    style={{
                      borderColor: `color-mix(in srgb, ${style.tierVar} ${isFirst ? '55%' : '35%'}, transparent)`,
                      background: `radial-gradient(ellipse 85% 55% at 50% 0%, color-mix(in srgb, ${style.tierVar} ${isFirst ? '18%' : '10%'}, transparent), transparent 72%), linear-gradient(180deg, color-mix(in srgb, var(--rg-surface-2) 92%, transparent), color-mix(in srgb, var(--rg-surface) 96%, transparent))`,
                      boxShadow: isFirst
                        ? `0 20px 50px color-mix(in srgb, var(--rg-n-950) 55%, transparent), 0 0 42px color-mix(in srgb, ${style.tierVar} 16%, transparent)`
                        : '0 14px 36px color-mix(in srgb, var(--rg-n-950) 40%, transparent)',
                    }}
                  >
                    {/* Top tier accent hairline */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-6 top-0 h-[2px] rounded-full"
                      style={{ backgroundColor: style.tierVar }}
                    />

                    {/* Tier rank pill */}
                    <div
                      className="mb-5 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-bold tracking-[0.16em] uppercase tabular-nums"
                      style={{
                        borderColor: `color-mix(in srgb, ${style.tierVar} 50%, transparent)`,
                        backgroundColor: `color-mix(in srgb, ${style.tierVar} 14%, var(--rg-n-950))`,
                        color: style.tierVar,
                      }}
                    >
                      {isFirst && <Crown size={12} aria-hidden="true" />}
                      <span>#{globalRank} · {style.rankLabel}</span>
                    </div>

                    <div className="relative mb-5">
                      <AvatarWithBadge
                        src={p.avatar || undefined}
                        name={p.name || 'Player'}
                        registered={p.registered}
                        size={style.avatarSize}
                        className="transition-transform duration-200 ease-out group-hover:scale-105"
                      />
                    </div>

                    <div className="mb-1.5 flex w-full min-w-0 items-center justify-center gap-2">
                      <h3 className={cn('min-w-0 max-w-full truncate font-display font-bold tracking-tight text-white', isFirst ? 'text-2xl' : 'text-xl')}>
                        {p.name}
                      </h3>
                      {p.registered && <MemberBadge compact />}
                    </div>

                    {/* Mini stat trio */}
                    <div className="mb-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-mono text-[11px] text-[var(--rg-text-2)] tabular-nums">
                      <span>K/D <strong className="text-white">{p.kd ? Number(p.kd).toFixed(2) : '—'}</strong></span>
                      <span aria-hidden="true" className="text-white/20">·</span>
                      <span>ADR <strong className="text-white">{p.adr ? Number(p.adr).toFixed(0) : '—'}</strong></span>
                      <span aria-hidden="true" className="text-white/20">·</span>
                      <span>HS <strong className="text-white">{p.hs_percent ? `${Number(p.hs_percent).toFixed(0)}%` : '—'}</strong></span>
                    </div>

                    <div className="mt-auto mb-5 flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-xl border border-white/10 bg-[var(--rg-n-950)]/75 px-3.5 py-3 xl:px-4">
                      <span className="font-mono text-[11px] font-semibold tracking-wider text-muted uppercase">CS Rating</span>
                      <PremierRatingBadge rating={p.rating} large />
                    </div>

                    <Link
                      to={`/player/${p.steamId}`}
                      onPointerEnter={() => prefetchJson(`/api/player/${encodeURIComponent(p.steamId)}`)}
                      onFocus={() => prefetchJson(`/api/player/${encodeURIComponent(p.steamId)}`)}
                      className={cn(
                        'rated-interactive inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-3 text-xs font-bold tracking-wider uppercase transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                        isFirst
                          ? 'rated-btn-glow bg-accent text-[var(--rg-on-accent)] hover:bg-[var(--rg-accent-hover)]'
                          : 'border border-white/15 bg-white/[0.04] text-white hover:border-accent hover:bg-accent hover:text-[var(--rg-on-accent)]'
                      )}
                    >
                      View Profile
                      <ArrowUpRight size={14} aria-hidden="true" />
                    </Link>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* RANKING DATABASE */}
        <div className="rated-glow-card rounded-2xl border border-white/10 bg-surface/90 shadow-2xl overflow-hidden backdrop-blur-md">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[800px]">
              <thead>
                <tr className="bg-[var(--rg-n-900)]/85 border-b border-[var(--rg-border)]">
                  <th scope="col" className="w-20 px-4 py-3.5 text-center text-[11px] font-mono font-semibold text-[var(--rg-text-2)] uppercase tracking-wider">Rank</th>
                  <th scope="col" className="px-4 py-3.5 text-[11px] font-mono font-semibold text-[var(--rg-text-2)] uppercase tracking-wider">Player</th>
                  <th scope="col" className="px-4 py-3.5 text-[11px] font-mono font-semibold text-[var(--rg-text-2)] uppercase tracking-wider text-center">
                    <span className="inline-flex items-center justify-center gap-1">
                      Badge
                      <InfoTip
                        size="xsm"
                        label="About Badge"
                        content="Latest recorded CS Rating (Premier) or Competitive/Wingman rank from indexed matches."
                      />
                    </span>
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-[11px] font-mono font-semibold text-[var(--rg-text-2)] uppercase tracking-wider text-center">
                    <span className="inline-flex items-center justify-center gap-1">
                      K/D
                      <InfoTip
                        size="xsm"
                        label="About K/D"
                        content="Enemy eliminations divided by deaths across indexed matches. ▲ marks 1.10+, ▼ marks below 0.90."
                      />
                    </span>
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-[11px] font-mono font-semibold text-[var(--rg-text-2)] uppercase tracking-wider text-center">
                    <span className="inline-flex items-center justify-center gap-1">
                      ADR
                      <InfoTip
                        size="xsm"
                        label="About ADR"
                        content="Average damage dealt per round. ▲ marks 85+, ▼ marks below 65."
                      />
                    </span>
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-[11px] font-mono font-semibold text-[var(--rg-text-2)] uppercase tracking-wider text-center">
                    <span className="inline-flex items-center justify-center gap-1">
                      HS %
                      <InfoTip
                        size="xsm"
                        label="About HS %"
                        content="Percentage of enemy kills scored by headshot."
                      />
                    </span>
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-[11px] font-mono font-semibold text-[var(--rg-text-2)] uppercase tracking-wider text-center">Status</th>
                  <th scope="col" className="px-4 py-3.5 text-center text-[11px] font-mono font-semibold text-[var(--rg-text-2)] uppercase tracking-wider">Profile</th>
                </tr>
              </thead>
              <tbody aria-busy={loading} className="divide-y divide-white/[0.06] text-xs font-mono">
                {loading ? (
                  [...Array(10)].map((_, i) => (
                    <tr key={i} aria-hidden="true">
                      <td className="px-4 py-4"><Skeleton className="mx-auto h-6 w-10" /></td>
                      <td className="px-4 py-4"><Skeleton className="h-10 w-48" /></td>
                      <td className="px-4 py-4"><Skeleton className="h-8 w-20 mx-auto" /></td>
                      <td className="px-4 py-4"><Skeleton className="h-6 w-12 mx-auto" /></td>
                      <td className="px-4 py-4"><Skeleton className="h-6 w-12 mx-auto" /></td>
                      <td className="px-4 py-4"><Skeleton className="h-6 w-12 mx-auto" /></td>
                      <td className="px-4 py-4"><Skeleton className="h-6 w-16 mx-auto" /></td>
                      <td className="px-4 py-4"><Skeleton className="mx-auto h-9 w-20" /></td>
                    </tr>
                  ))
                ) : (
                  filteredPlayers.map((p, i) => {
                    const rankNum = players.indexOf(p) + 1;
                    const podiumVar =
                      rankNum === 1
                        ? 'var(--rg-tier-gold)'
                        : rankNum === 2
                          ? 'var(--rg-tier-silver)'
                          : rankNum === 3
                            ? 'var(--rg-tier-bronze)'
                            : null;
                    return (
                      <motion.tr
                        key={p.steamId}
                        initial={shouldReduceMotion ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.15, delay: shouldReduceMotion ? 0 : Math.min(i, 15) * 0.015 }}
                        className="group/row transition-colors duration-150 ease-out odd:bg-transparent even:bg-white/[0.015] hover:bg-[var(--rg-n-700)]/55"
                      >
                        <td className="px-4 py-4 text-center">
                          {podiumVar ? (
                            <span
                              className="inline-flex min-w-[2.75rem] items-center justify-center gap-1 rounded-lg border px-2 py-1 font-display text-sm font-black tabular-nums"
                              style={{
                                borderColor: `color-mix(in srgb, ${podiumVar} 50%, transparent)`,
                                backgroundColor: `color-mix(in srgb, ${podiumVar} 14%, var(--rg-n-950))`,
                                color: podiumVar,
                              }}
                            >
                              #{rankNum}
                            </span>
                          ) : (
                            <span className={cn('font-display text-base font-bold tabular-nums', rankNum <= 10 ? 'text-white' : 'text-muted')}>
                              #{rankNum}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          <Link
                            to={`/player/${p.steamId}`}
                            onPointerEnter={() => prefetchJson(`/api/player/${encodeURIComponent(p.steamId)}`)}
                            onFocus={() => prefetchJson(`/api/player/${encodeURIComponent(p.steamId)}`)}
                            className="flex min-w-0 max-w-[240px] sm:max-w-[300px] items-center gap-3.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                          >
                            <AvatarWithBadge
                              src={p.avatar || undefined}
                              name={p.name || p.steamId}
                              registered={p.registered}
                              size={42}
                              className="transition-transform duration-200 ease-out group-hover/row:scale-105"
                            />
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="min-w-0 truncate font-display text-base font-bold text-white transition-colors duration-150 ease-out group-hover/row:text-accent">
                                  {p.name || p.steamId}
                                </span>
                                {p.registered && <MemberBadge compact />}
                              </div>
                              <span className="truncate font-mono text-[11px] tracking-wider text-muted tabular-nums">{p.steamId}</span>
                            </div>
                          </Link>
                        </td>
                        <td className="px-4 py-4 text-center">
                          <div className="flex items-center justify-center">
                            {activeTab === 'premier' ? (
                              <PremierRatingBadge rating={p.rating} />
                            ) : (
                              <img
                                src={getCompRankIcon(p.rating)}
                                className="h-9 w-auto object-contain"
                                alt={`Competitive rank ${p.rating || ''}`}
                                onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
                              />
                            )}
                          </div>
                        </td>
                        <td className={cn("px-4 py-4 text-center text-base font-display font-bold tabular-nums", Number(p.kd) >= 1.1 ? 'text-success' : Number(p.kd) > 0 && Number(p.kd) < 0.9 ? 'text-danger' : 'text-white')}>
                          {p.kd ? (
                            <span className="inline-flex items-center justify-center gap-1">
                              <span>{Number(p.kd).toFixed(2)}</span>
                              {Number(p.kd) >= 1.1 && (
                                <>
                                  <span aria-hidden="true" className="font-mono text-[11px]">▲</span>
                                  <span className="sr-only">Above average</span>
                                </>
                              )}
                              {Number(p.kd) > 0 && Number(p.kd) < 0.9 && (
                                <>
                                  <span aria-hidden="true" className="font-mono text-[11px]">▼</span>
                                  <span className="sr-only">Below average</span>
                                </>
                              )}
                            </span>
                          ) : '—'}
                        </td>
                        <td className={cn("px-4 py-4 text-center text-base font-display font-bold tabular-nums", Number(p.adr) >= 85 ? 'text-success' : Number(p.adr) > 0 && Number(p.adr) < 65 ? 'text-danger' : 'text-white')}>
                          {p.adr ? (
                            <span className="inline-flex items-center justify-center gap-1">
                              <span>{Number(p.adr).toFixed(1)}</span>
                              {Number(p.adr) >= 85 && (
                                <>
                                  <span aria-hidden="true" className="font-mono text-[11px]">▲</span>
                                  <span className="sr-only">Above average</span>
                                </>
                              )}
                              {Number(p.adr) > 0 && Number(p.adr) < 65 && (
                                <>
                                  <span aria-hidden="true" className="font-mono text-[11px]">▼</span>
                                  <span className="sr-only">Below average</span>
                                </>
                              )}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-4 py-4 text-center">
                          <span className="text-base font-display font-bold tabular-nums text-white">{p.hs_percent ? `${Number(p.hs_percent).toFixed(0)}%` : '—'}</span>
                        </td>
                        <td className="px-4 py-4 text-center">
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider uppercase',
                              rankNum <= 10
                                ? 'border-success/35 bg-success/12 text-success'
                                : 'border-white/10 bg-white/[0.03] text-muted'
                            )}
                          >
                            {rankNum <= 10 ? 'TOP 10' : 'RANKED'}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-center">
                          <Link
                            to={`/player/${p.steamId}`}
                            onPointerEnter={() => prefetchJson(`/api/player/${encodeURIComponent(p.steamId)}`)}
                            onFocus={() => prefetchJson(`/api/player/${encodeURIComponent(p.steamId)}`)}
                            aria-label={`View ${p.name || p.steamId} profile`}
                            className="group/btn inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/[0.03] px-3 py-2 font-mono text-[11px] font-bold tracking-wider text-white/85 uppercase transition-[background-color,color,border-color,transform] duration-150 ease-out hover:border-accent hover:bg-accent hover:text-[var(--rg-on-accent)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                          >
                            <span>View</span>
                            <ArrowUpRight size={14} aria-hidden="true" className="transition-transform duration-150 ease-out group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5" />
                          </Link>
                        </td>
                      </motion.tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          
          {loading && <span role="status" className="sr-only">Loading leaderboard</span>}
          {!loading && filteredPlayers.length === 0 && (
            <div className="px-6 py-20 text-center border-t border-white/10">
               <Fingerprint className="w-16 h-16 text-accent/25 mx-auto mb-6" aria-hidden="true" />
               <p className="text-xs font-mono text-muted uppercase tracking-[0.16em] font-semibold">{failed ? 'Leaderboard unavailable.' : 'No players found matching your search.'}</p>
               {failed && <button type="button" onClick={() => setRetry(value => value + 1)} className="rated-interactive mt-5 cursor-pointer rounded-lg bg-accent px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[var(--rg-on-accent)] transition-[transform,background-color] duration-150 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">Try again</button>}
               {!failed && searchQuery.trim() && (
                 <button
                   type="button"
                   onClick={() => setSearchQuery('')}
                   className="rated-interactive mt-5 cursor-pointer rounded-lg border border-accent/45 bg-accent/10 px-4 py-2 text-xs font-bold uppercase tracking-wider text-accent transition-[background-color,transform] duration-150 ease-out hover:bg-accent/20 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                 >
                   Clear search
                 </button>
               )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
