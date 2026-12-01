import PlatformShowcase from '../components/PlatformShowcase';
import ProductPreview from '../components/ProductPreview';
import HeroBackdrop from '../components/HeroBackdrop';
import SearchPreviewDropdown from '../components/SearchPreviewDropdown';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Info,
  Search,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import MatchCard, { mapName, MapFallbackTile } from '../components/MatchCard';
import { MatchRowsSkeleton } from '../components/LoadingStates';
import { playerPath } from '../lib/playerPath';
import { getMapThumbnail as getMapImage } from '../lib/mapImages';
import { getPremierBadge, getPremierColor } from '../lib/ranks';
import { AvatarWithBadge, MemberBadge } from '../components/Tactical';
import { Action, ActionLink, Field } from '../components/ui';
import { fetchCachedJson } from '../lib/apiCache';
import { useCardSpotlight } from '../lib/useCardSpotlight';

type FeedMatch = {
  id: string;
  map: string | null;
  game_mode: string | null;
  played_at: string;
  score_team1: number | null;
  score_team2: number | null;
  result?: string;
  metricQuality?: any;
};

type LeaderboardEntry = {
  steamId: string;
  name: string;
  avatar: string | null;
  rating: number;
  registered?: boolean;
  kd?: number;
  adr?: number;
  hs?: number;
};

type PlatformStats = {
  playerCount: number;
  matchCount: number;
  activeSyncs: number;
};

function PremierCrest({ rating }: { rating: number }) {
  const badge = getPremierBadge(rating);
  const color = getPremierColor(rating);
  const thousands = Math.floor(rating / 1000);
  const remainder = String(rating % 1000).padStart(3, '0');

  return (
    <div className="relative inline-flex h-8 w-[84px] shrink-0 items-center justify-center select-none">
      {badge && (
        <img src={badge} alt={`Premier ${rating.toLocaleString()}`} className="h-full w-full object-contain" />
      )}
      <span
        className="absolute inset-0 flex items-baseline justify-center pt-1.5 pl-2 font-display font-bold leading-none tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
        style={{ color }}
      >
        <span className="text-[15px]">{thousands.toLocaleString()}</span>
        <span className="text-[11px] opacity-90">,{remainder}</span>
      </span>
    </div>
  );
}

function clampBar(value: number | undefined, max: number): number {
  if (value == null || !Number.isFinite(Number(value)) || max <= 0) return 0;
  return Math.max(6, Math.min(100, Math.round((Number(value) / max) * 100)));
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

export default function Home() {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [leaderboardFailed, setLeaderboardFailed] = useState(false);
  const [feed, setFeed] = useState<FeedMatch[] | null>(null);
  const [topPlayers, setTopPlayers] = useState<LeaderboardEntry[]>([]);
  const [activePreviewIdx, setActivePreviewIdx] = useState(0);
  const [featuredDetails, setFeaturedDetails] = useState<
    Record<
      string,
      {
        kd?: number;
        adr?: number;
        hs?: number;
        latestMatch?: {
          id: string;
          map: string | null;
          gameMode: string | null;
          score: string | null;
          result?: string;
        } | null;
      }
    >
  >({});
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const navigate = useNavigate();
  const { hash } = useLocation();
  const shouldReduceMotion = useReducedMotion();
  const spotlight = useCardSpotlight();

  useEffect(() => {
    const controller = new AbortController();
    async function read(url: string) {
      const response = await fetch(url, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
      });
      if (!response.ok) throw new Error('Data unavailable');
      return response.json();
    }
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      await Promise.all([
        read('/api/stats')
          .then((data) => {
            if ([data.playerCount, data.matchCount, data.activeSyncs].every(Number.isFinite)) {
              setStats(data);
            }
          })
          .catch(() => {}),
        read('/api/matches/feed')
          .then((data) => {
            if (!Array.isArray(data)) throw new Error('Invalid match feed');
            setFeed(data);
            setFailed(false);
          })
          .catch(() => {
            if (!controller.signal.aborted) setFailed(true);
          }),
        read('/api/leaderboard?mode=premier')
          .then((data) => {
            if (!Array.isArray(data)) throw new Error('Invalid leaderboard');
            setTopPlayers(data.slice(0, 6));
            setLeaderboardFailed(false);
          })
          .catch(() => {
            if (!controller.signal.aborted) setLeaderboardFailed(true);
          }),
      ]);
      if (!controller.signal.aborted) timer = setTimeout(refresh, 60_000);
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [retry]);

  useEffect(() => {
    if (hash === '#recent-matches' && (feed || failed)) {
      document.getElementById('recent-matches')?.scrollIntoView({
        behavior: shouldReduceMotion ? 'auto' : 'smooth',
      });
    }
  }, [hash, Boolean(feed), failed, shouldReduceMotion]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const path = playerPath(query);
    if (path) navigate(path);
  }

  const isConsistent = (m?: FeedMatch | null) =>
    Boolean(
      m &&
        m.metricQuality?.version === 1 &&
        m.metricQuality?.adr?.status === 'consistent' &&
        m.metricQuality?.kast?.status === 'consistent',
    );

  const showcase =
    feed?.find((m) => isConsistent(m) && getMapImage(m.map)) ??
    feed?.find(isConsistent) ??
    feed?.[0];

  const sampleProfiles = topPlayers.slice(0, 3);
  const safePreviewIdx =
    sampleProfiles.length > 0 ? Math.min(activePreviewIdx, sampleProfiles.length - 1) : 0;
  const featuredPlayer = sampleProfiles[safePreviewIdx] ?? null;
  const featuredDetail = featuredPlayer ? featuredDetails[featuredPlayer.steamId] : undefined;
  const featuredKd = featuredDetail?.kd ?? featuredPlayer?.kd;
  const featuredAdr = featuredDetail?.adr ?? featuredPlayer?.adr;
  const featuredHs = featuredDetail?.hs ?? featuredPlayer?.hs;
  const featuredMatch = featuredDetail?.latestMatch ?? null;
  const featuredMatchImg = featuredMatch?.map ? getMapImage(featuredMatch.map) : null;
  const showcaseAudited = isConsistent(showcase);

  useEffect(() => {
    const sid = featuredPlayer?.steamId;
    if (!sid || featuredDetails[sid]) return;
    const controller = new AbortController();
    fetchCachedJson<any>(`/api/player/${encodeURIComponent(sid)}`, {
      signal: controller.signal,
      ttlMs: 120_000,
    })
      .then((data) => {
        if (controller.signal.aborted || !data) return;
        const playerMatches: any[] = Array.isArray(data.matches) ? data.matches : [];
        const validMatches = playerMatches.filter((m) => m && m.status !== 'SYNCING');
        const totalKills = validMatches.reduce((acc, m) => acc + (Number(m.kills) || 0), 0);
        const totalDeaths = validMatches.reduce((acc, m) => acc + (Number(m.deaths) || 0), 0);
        const kd =
          validMatches.length > 0
            ? totalDeaths > 0
              ? totalKills / totalDeaths
              : totalKills
            : undefined;
        const adrVals = validMatches
          .map((m) => Number(m.adr))
          .filter((v) => Number.isFinite(v) && v > 0);
        const adr =
          adrVals.length > 0
            ? adrVals.reduce((a, b) => a + b, 0) / adrVals.length
            : undefined;
        const hsVals = validMatches
          .map((m) => Number(m.hsPercent ?? m.hs_percent))
          .filter((v) => Number.isFinite(v) && v >= 0);
        const hs =
          hsVals.length > 0
            ? hsVals.reduce((a, b) => a + b, 0) / hsVals.length
            : undefined;
        const latest = validMatches[0];
        const latestId = latest?.id || latest?.matchId || latest?.match_id;
        const latestScore =
          typeof latest?.score === 'string' && latest.score.trim()
            ? latest.score.trim()
            : latest?.scoreTeam1 != null && latest?.scoreTeam2 != null
              ? `${latest.scoreTeam1}–${latest.scoreTeam2}`
              : latest?.score_team1 != null && latest?.score_team2 != null
                ? `${latest.score_team1}–${latest.score_team2}`
                : null;
        setFeaturedDetails((prev) => ({
          ...prev,
          [sid]: {
            kd,
            adr,
            hs,
            latestMatch: latestId
              ? {
                  id: String(latestId),
                  map: latest.map ?? null,
                  gameMode: latest.gameMode || latest.game_mode || 'Premier',
                  score: latestScore,
                  result: latest.result,
                }
              : null,
          },
        }));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [featuredPlayer?.steamId, featuredDetails]);

  const enterInitial = shouldReduceMotion
    ? { opacity: 0 }
    : { opacity: 0, transform: 'translateY(10px)' };
  const enterAnimate = shouldReduceMotion
    ? { opacity: 1 }
    : { opacity: 1, transform: 'translateY(0px)' };

  return (
    <div className="relative overflow-hidden">
      {/* ── SPLIT FLAGSHIP HERO ── */}
      <section className="relative overflow-hidden border-b border-white/10 bg-[var(--rg-n-950)]">
        <HeroBackdrop />
        <div className="rg-hero-grid" aria-hidden="true" />
        <div className="rg-hero-glow" aria-hidden="true" />

        <div className="relative mx-auto max-w-[1360px] px-5 pt-10 pb-12 sm:px-8 sm:pt-14 sm:pb-16 lg:pt-16 lg:pb-18">
          <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
            {/* LEFT (7 cols): Headline, Subtitle, Search, Live Pills & Metrics */}
            <div className="text-left lg:col-span-7">
              <motion.div
                initial={enterInitial}
                animate={enterAnimate}
                transition={{ duration: 0.22, ease: EASE_OUT }}
                className="inline-flex items-center gap-2 rounded-full border border-accent/35 bg-accent/10 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-widest text-accent"
              >
                <img
                  src="/logo/symbol.svg?v=b-slant"
                  alt=""
                  className="size-3.5 rounded-[2px]"
                  aria-hidden="true"
                />
                <span>Counter-Strike 2 · Demo-verified analytics</span>
              </motion.div>

              <motion.h1
                initial={enterInitial}
                animate={enterAnimate}
                transition={{ duration: 0.24, delay: 0.04, ease: EASE_OUT }}
                className="mt-4 max-w-2xl font-display text-4xl font-bold leading-[1.03] tracking-tight text-white normal-case sm:text-5xl lg:text-[3.75rem]"
              >
                Every CS2 round,{' '}
                <span className="text-accent">decoded.</span>
              </motion.h1>

              <motion.p
                initial={enterInitial}
                animate={enterAnimate}
                transition={{ duration: 0.24, delay: 0.08, ease: EASE_OUT }}
                className="mt-4 max-w-xl text-sm leading-relaxed text-[var(--rg-text-2)] sm:text-base"
              >
                Paste any Steam profile for audited ADR, KAST, aim timing, map distributions, and round-by-round breakdowns — clear for beginners and deep enough for CS2 veterans.
              </motion.p>

              <motion.form
                role="search"
                autoComplete="off"
                aria-label="Player lookup"
                onSubmit={search}
                onFocus={() => setSearchOpen(true)}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setSearchOpen(false);
                  }
                }}
                initial={enterInitial}
                animate={enterAnimate}
                transition={{ duration: 0.24, delay: 0.12, ease: EASE_OUT }}
                className="relative z-30 mt-6 max-w-xl"
              >
                <div className="relative z-40">
                  <div className="home-search">
                    <Field
                      id="home-player"
                      type="search"
                      autoComplete="off"
                      label="Search SteamID64, Profile URL, or Custom ID"
                      isLabelHidden
                      isRequired
                      value={query}
                      onChange={setQuery}
                      startIcon={<Search size={18} />}
                      placeholder="Paste a Steam URL, custom ID, or SteamID64"
                    />
                    <Action
                      type="submit"
                      label="Find player"
                      variant="primary"
                      endContent={<ArrowRight size={16} />}
                    />
                  </div>

                  <SearchPreviewDropdown
                    query={query}
                    open={searchOpen}
                    onSelectPlayer={(player) => {
                      setSearchOpen(false);
                      setQuery('');
                      navigate(`/player/${encodeURIComponent(player.steamId)}`);
                    }}
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--rg-text-2)]">
                  {sampleProfiles.length > 0 ? (
                    <>
                      <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
                        Live profiles:
                      </span>
                      {sampleProfiles.map((p) => (
                        <Link
                          key={p.steamId}
                          to={`/player/${p.steamId}`}
                          className="rated-interactive inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[var(--rg-surface)]/85 px-2.5 py-1 text-xs font-medium text-white hover:border-accent/55 hover:text-accent"
                        >
                          {p.avatar && (
                            <img
                              src={p.avatar}
                              alt=""
                              className="size-4 rounded-full object-cover"
                              aria-hidden="true"
                            />
                          )}
                          <span className="max-w-28 truncate">{p.name}</span>
                        </Link>
                      ))}
                    </>
                  ) : (
                    <span>Supports Steam64, /id/ and /profiles/ links</span>
                  )}
                </div>

                {/* Quick Action Chips */}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Link
                    to="/compare"
                    className="rated-interactive rg-ticker-chip inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-white hover:text-accent"
                  >
                    <span>1v1 Player Compare</span>
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </Link>
                  <Link
                    to="/leaderboard"
                    className="rated-interactive rg-ticker-chip inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-white hover:text-accent"
                  >
                    <Trophy size={12} aria-hidden="true" className="text-accent" />
                    <span>Premier Leaderboard</span>
                  </Link>
                </div>
              </motion.form>

              {/* Compact Live Platform Metrics */}
              <motion.div
                initial={enterInitial}
                animate={enterAnimate}
                transition={{ duration: 0.24, delay: 0.16, ease: EASE_OUT }}
                className="mt-7 grid max-w-xl grid-cols-3 divide-x divide-white/10 rounded-xl border border-white/10 bg-[var(--rg-surface)]/80 py-3 backdrop-blur-md"
              >
                <div className="px-3.5 sm:px-4">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted">Players</p>
                  <p className="mt-0.5 font-display text-lg font-bold tabular-nums text-white sm:text-xl">
                    {stats ? stats.playerCount.toLocaleString() : '—'}
                  </p>
                </div>
                <div className="px-3.5 sm:px-4">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                    Audited matches
                  </p>
                  <p className="mt-0.5 font-display text-lg font-bold tabular-nums text-white sm:text-xl">
                    {stats ? stats.matchCount.toLocaleString() : '—'}
                  </p>
                </div>
                <div className="px-3.5 sm:px-4">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                    Sync status
                  </p>
                  <p className="mt-0.5 inline-flex items-center gap-1.5 font-display text-lg font-bold tabular-nums text-success sm:text-xl">
                    <span className="rated-live-dot" aria-hidden="true" />
                    <span>{stats && stats.activeSyncs > 0 ? `${stats.activeSyncs} active` : 'Live'}</span>
                  </p>
                </div>
              </motion.div>
            </div>

            {/* RIGHT (5 cols): Live Interactive CS2 Analytics Preview Card */}
            <motion.aside
              aria-label="Live CS2 telemetry preview"
              initial={enterInitial}
              animate={enterAnimate}
              transition={{ duration: 0.26, delay: 0.1, ease: EASE_OUT }}
              className="lg:col-span-5"
            >
              <div
                {...spotlight}
                className="rated-glow-card overflow-hidden rounded-2xl border border-[var(--rg-border-strong)] bg-[var(--rg-surface)]/92 shadow-2xl backdrop-blur-xl"
              >
                {/* Card Top Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[var(--rg-n-900)]/85 px-4 py-2.5">
                  <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text)]">
                    <span className="rated-live-dot text-success" aria-hidden="true" />
                    <span>Live CS2 telemetry</span>
                  </div>

                  {showcase ? (
                    showcaseAudited ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-success/35 bg-success/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-success">
                        <CheckCircle2 size={12} aria-hidden="true" />
                        <span>Verified demo</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--rg-warn)] bg-[var(--rg-warn-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--rg-warn)]">
                        <Info size={12} aria-hidden="true" />
                        <span>Partial data</span>
                      </span>
                    )
                  ) : (
                    <span className="font-mono text-[11px] text-muted">Syncing…</span>
                  )}
                </div>

                {/* Card Body */}
                <div className="space-y-4 p-4 sm:p-5">
                  {featuredPlayer ? (
                    <>
                      {/* Interactive Player Switcher */}
                      {sampleProfiles.length > 1 && (
                        <div
                          role="tablist"
                          aria-label="Preview top Premier players"
                          className="grid grid-cols-3 gap-1.5 rounded-lg border border-white/10 bg-[var(--rg-n-900)]/75 p-1"
                        >
                          {sampleProfiles.map((p, idx) => {
                            const selected = idx === safePreviewIdx;
                            return (
                              <button
                                key={p.steamId}
                                type="button"
                                role="tab"
                                aria-selected={selected}
                                onClick={() => setActivePreviewIdx(idx)}
                                className={`cursor-pointer truncate rounded-md px-2 py-1.5 font-mono text-[11px] font-semibold transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] ${
                                  selected
                                    ? 'bg-accent text-[var(--rg-on-accent)]'
                                    : 'text-[var(--rg-text-2)] hover:bg-white/[0.06] hover:text-white'
                                }`}
                              >
                                #{idx + 1} {p.name}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Player Identity + Premier Crest */}
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <AvatarWithBadge
                            src={featuredPlayer.avatar || undefined}
                            name={featuredPlayer.name}
                            registered={featuredPlayer.registered}
                            size={48}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate font-display text-base font-bold text-white">
                                {featuredPlayer.name}
                              </p>
                              {featuredPlayer.registered && <MemberBadge compact />}
                            </div>
                            <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                              Premier #{safePreviewIdx + 1} · Live profile
                            </p>
                          </div>
                        </div>
                        <PremierCrest rating={featuredPlayer.rating || 0} />
                      </div>

                      {/* Real Telemetry KPIs + Mini Distribution Bars */}
                      <div className="grid grid-cols-3 gap-2.5">
                        <div className="rounded-xl border border-white/10 bg-[var(--rg-n-900)]/80 p-3">
                          <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                            K/D
                          </p>
                          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                            {featuredKd != null ? Number(featuredKd).toFixed(2) : '—'}
                          </p>
                          <div
                            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10"
                            aria-hidden="true"
                          >
                            {featuredKd != null && (
                              <div
                                className="h-full rounded-full bg-[var(--rg-series-1)] transition-[width] duration-200 ease-out"
                                style={{ width: `${clampBar(featuredKd, 2.0)}%` }}
                              />
                            )}
                          </div>
                        </div>

                        <div className="rounded-xl border border-white/10 bg-[var(--rg-n-900)]/80 p-3">
                          <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                            ADR
                          </p>
                          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                            {featuredAdr != null ? Math.round(featuredAdr) : '—'}
                          </p>
                          <div
                            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10"
                            aria-hidden="true"
                          >
                            {featuredAdr != null && (
                              <div
                                className="h-full rounded-full bg-[var(--rg-series-2)] transition-[width] duration-200 ease-out"
                                style={{ width: `${clampBar(featuredAdr, 130)}%` }}
                              />
                            )}
                          </div>
                        </div>

                        <div className="rounded-xl border border-white/10 bg-[var(--rg-n-900)]/80 p-3">
                          <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                            HS %
                          </p>
                          <p className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                            {featuredHs != null ? `${Math.round(featuredHs)}%` : '—'}
                          </p>
                          <div
                            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10"
                            aria-hidden="true"
                          >
                            {featuredHs != null && (
                              <div
                                className="h-full rounded-full bg-[var(--rg-series-5)] transition-[width] duration-200 ease-out"
                                style={{ width: `${clampBar(featuredHs, 100)}%` }}
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-3" aria-busy={!leaderboardFailed}>
                      <div className="flex items-center gap-3">
                        <div className="rated-skeleton size-12 rounded-full" />
                        <div className="flex-1 space-y-2">
                          <div className="rated-skeleton h-4 w-32" />
                          <div className="rated-skeleton h-3 w-24" />
                        </div>
                        <div className="rated-skeleton h-8 w-20 rounded-md" />
                      </div>
                      <div className="grid grid-cols-3 gap-2.5">
                        <div className="rated-skeleton h-20 rounded-xl" />
                        <div className="rated-skeleton h-20 rounded-xl" />
                        <div className="rated-skeleton h-20 rounded-xl" />
                      </div>
                    </div>
                  )}

                  {/* Featured Player's Own Latest Match Strip */}
                  {featuredPlayer && featuredMatch && (
                    <Link
                      to={`/match/${encodeURIComponent(featuredMatch.id)}?player=${encodeURIComponent(featuredPlayer.steamId)}`}
                      className="rated-interactive group flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[var(--rg-n-900)]/85 p-2.5 hover:border-accent/45"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="h-10 w-16 shrink-0 overflow-hidden rounded-lg border border-white/10">
                          {featuredMatchImg ? (
                            <img
                              src={featuredMatchImg}
                              alt=""
                              className="h-full w-full object-cover"
                              aria-hidden="true"
                            />
                          ) : (
                            <MapFallbackTile map={featuredMatch.map} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                            Latest match · {featuredMatch.gameMode || 'CS2'}
                          </p>
                          <p className="truncate text-sm font-semibold capitalize text-white group-hover:text-accent">
                            {mapName(featuredMatch.map)}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-base font-bold tabular-nums text-white">
                          {featuredMatch.score || '—'}
                        </span>
                        <ArrowUpRight
                          size={15}
                          aria-hidden="true"
                          className="text-muted transition-[color,transform] duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent"
                        />
                      </div>
                    </Link>
                  )}
                </div>

                {/* Card Footer CTA */}
                {featuredPlayer && (
                  <div className="border-t border-white/10 bg-[var(--rg-n-900)]/75 px-4 py-3 sm:px-5">
                    <Link
                      to={`/player/${featuredPlayer.steamId}`}
                      className="rated-interactive flex w-full items-center justify-between text-xs font-semibold text-accent hover:underline"
                    >
                      <span>Open {featuredPlayer.name}&apos;s full telemetry profile</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  </div>
                )}
              </div>
            </motion.aside>
          </div>
          {/* Live Audited Match Ticker Strip */}
          {feed && feed.length > 0 && (
            <motion.div
              initial={enterInitial}
              animate={enterAnimate}
              transition={{ duration: 0.24, delay: 0.2, ease: EASE_OUT }}
              className="mt-8 flex items-center gap-3 border-t border-white/10 pt-5"
            >
              <span className="inline-flex shrink-0 items-center gap-2 pl-1 font-mono text-[11px] font-bold uppercase tracking-wider text-accent">
                <span className="rated-live-dot text-accent" aria-hidden="true" />
                Live feed
              </span>
              <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-1">
                {feed.slice(0, 6).map((m) => (
                  <Link
                    key={m.id}
                    to={`/match/${encodeURIComponent(m.id)}`}
                    className="rated-interactive rg-ticker-chip inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 font-mono text-[11px] text-white"
                  >
                    <span className="font-semibold capitalize text-white">{mapName(m.map)}</span>
                    <span className="tabular-nums font-bold text-accent">
                      {m.score_team1 ?? '—'}–{m.score_team2 ?? '—'}
                    </span>
                    <span className="text-[var(--rg-text-3)] uppercase">{m.game_mode || 'CS2'}</span>
                  </Link>
                ))}
              </div>
            </motion.div>
          )}
        </div>
      </section>

      {/* ── MAIN CONTENT ── */}
      <div className="mx-auto max-w-[1360px] space-y-14 px-5 py-12 sm:px-8 sm:py-16">
        {/* 1. Interactive 6-Tab Platform Feature Showcase */}
        <PlatformShowcase />

        {/* 2. Inside a Real Match */}
        {showcase && <ProductPreview matchId={showcase.id} />}

        {/* 3. Live Top Ranked Players */}
        {leaderboardFailed && (
          <div className="rated-placeholder flex flex-wrap items-center justify-between gap-4 p-4">
            <p role="status" className="text-sm text-[var(--rg-text-2)]">
              Leaderboard refresh unavailable.
            </p>
            <button
              type="button"
              onClick={() => {
                setLeaderboardFailed(false);
                setRetry((value) => value + 1);
              }}
              className="min-h-10 cursor-pointer rounded-lg border border-accent px-4 text-xs font-semibold text-accent transition-[background-color,color,transform] duration-150 ease-out hover:bg-accent/15 active:scale-[0.97]"
            >
              Try again
            </button>
          </div>
        )}
        {!leaderboardFailed && topPlayers.length > 0 && (
          <section aria-labelledby="top-players-title">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Trophy size={20} className="text-accent" aria-hidden="true" />
                <h2 id="top-players-title" className="text-2xl font-bold text-white sm:text-3xl">
                  Top Ranked Players
                </h2>
              </div>
              <Link
                to="/leaderboard"
                className="rated-interactive inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
              >
                Full leaderboard <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {topPlayers.map((player, index) => (
                <Link
                  key={player.steamId}
                  to={`/player/${player.steamId}`}
                  {...spotlight}
                  className="rated-glow-card rated-interactive flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-[var(--rg-surface)]/85 p-4 hover:border-accent/45"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span
                      className={`w-6 font-mono text-xs font-bold tabular-nums ${
                        index === 0 ? 'text-accent' : 'text-muted'
                      }`}
                    >
                      #{index + 1}
                    </span>
                    <AvatarWithBadge
                      src={player.avatar || undefined}
                      name={player.name}
                      registered={player.registered}
                      size={44}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate font-semibold text-white">{player.name}</p>
                        {player.registered && <MemberBadge compact />}
                      </div>
                      <p className="font-mono text-xs tabular-nums text-[var(--rg-text-2)]">
                        {player.kd != null ? `K/D ${Number(player.kd).toFixed(2)}` : 'Premier'}
                        {player.adr != null ? ` · ${Math.round(player.adr)} ADR` : ''}
                      </p>
                    </div>
                  </div>
                  <PremierCrest rating={player.rating || 0} />
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* 4. Recent Matches (Public feed — never show Win/Loss) */}
        <section id="recent-matches" className="scroll-mt-28" aria-labelledby="recent-title">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Activity size={20} className="text-accent" aria-hidden="true" />
              <h2 id="recent-title" className="text-2xl font-bold text-white sm:text-3xl">
                Recent matches
              </h2>
            </div>
            <Link
              to="/tools"
              className="rated-interactive inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--rg-text-2)] hover:text-accent"
            >
              <span>Steam 1-click shortcut</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          {failed ? (
            <div className="rated-placeholder flex flex-wrap items-center justify-between gap-4 p-5">
              <p role="alert">Recent matches are temporarily unavailable.</p>
              <button
                type="button"
                onClick={() => {
                  setFailed(false);
                  setRetry((value) => value + 1);
                }}
                className="min-h-11 cursor-pointer rounded-lg border border-accent px-4 text-sm font-semibold text-accent transition-[background-color,color,transform] duration-150 ease-out hover:bg-accent/15 active:scale-[0.97]"
              >
                Try again
              </button>
            </div>
          ) : !feed ? (
            <div className="grid gap-3 lg:grid-cols-2" aria-busy="true">
              <span role="status" className="sr-only">
                Loading recent matches
              </span>
              <MatchRowsSkeleton count={4} />
            </div>
          ) : feed.length ? (
            <div className="match-feed-enter grid gap-3 lg:grid-cols-2">
              {feed.map((match) => (
                <MatchCard
                  key={match.id}
                  id={match.id}
                  map={match.map}
                  mode={match.game_mode}
                  date={match.played_at}
                  score={
                    match.score_team1 != null && match.score_team2 != null
                      ? `${match.score_team1}–${match.score_team2}`
                      : undefined
                  }
                  metricQuality={match.metricQuality}
                  from="/"
                />
              ))}
            </div>
          ) : (
            <p className="rated-placeholder p-6 text-sm text-[var(--rg-text-2)]">
              No matches have been recorded yet.
            </p>
          )}
        </section>

        {/* 5. Connect Steam CTA */}
        <section
          aria-label="Connect Steam account"
          {...spotlight}
          className="rated-glow-card flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-accent/25 bg-gradient-to-r from-[var(--rg-surface)] via-[var(--rg-surface)] to-accent/10 p-6 sm:p-8"
        >
          <div className="max-w-xl">
            <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-widest text-accent">
              <ShieldCheck size={14} aria-hidden="true" />
              <span>Free · Official Steam Sign-In</span>
            </div>
            <h2 className="mt-2 text-2xl font-bold normal-case text-white sm:text-3xl">
              Connect your Steam account and track every match automatically.
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--rg-text-2)]">
              Unlock your Rated Member badge, automatic demo syncing, and full transparent methodology with zero hidden scores.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ActionLink
              to="/auth/login"
              label="Sign in with Steam"
              variant="primary"
              endContent={<ArrowRight size={16} />}
            />
            <ActionLink to="/methodology" label="How we calculate" variant="secondary" />
          </div>
        </section>
      </div>
    </div>
  );
}
