import HeroBackdrop from '../components/HeroBackdrop';
import SearchPreviewDropdown from '../components/SearchPreviewDropdown';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Search,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import MatchCard, { mapName } from '../components/MatchCard';
import { MatchRowsSkeleton } from '../components/LoadingStates';
import { playerPath } from '../lib/playerPath';
import { getMapThumbnail as getMapImage } from '../lib/mapImages';
import { getPremierBadge, getPremierColor } from '../lib/ranks';
import { AvatarWithBadge, MemberBadge } from '../components/Tactical';
import { Action, ActionLink, Field } from '../components/ui';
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

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

export default function Home() {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [leaderboardFailed, setLeaderboardFailed] = useState(false);
  const [feed, setFeed] = useState<FeedMatch[] | null>(null);
  const [topPlayers, setTopPlayers] = useState<LeaderboardEntry[]>([]);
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
  const matchPath = showcase ? `/match/${encodeURIComponent(showcase.id)}` : '/#recent-matches';
  const featuredScore = showcase?.score_team1 != null && showcase.score_team2 != null
    ? `${showcase.score_team1}–${showcase.score_team2}`
    : null;
  const featuredRounds = featuredScore && showcase
    ? (showcase.score_team1 ?? 0) + (showcase.score_team2 ?? 0)
    : null;
  const featuredImage = showcase ? getMapImage(showcase.map) : null;

  const enterInitial = shouldReduceMotion
    ? { opacity: 0 }
    : { opacity: 0, transform: 'translateY(10px)' };
  const enterAnimate = shouldReduceMotion
    ? { opacity: 1 }
    : { opacity: 1, transform: 'translateY(0px)' };

  return (
    <div className="relative overflow-hidden">
      <section className="home-cinematic relative isolate border-b border-[var(--rg-border)] bg-[var(--rg-n-950)]" aria-labelledby="home-title">
        <HeroBackdrop />
        <div className="rg-cinema-content">
          <div className="rg-cinema-brand">
            <img src="/logo/logo-dark.svg?v=b-slant" alt="Rated.gg" width={236} height={64} />
          </div>
              <motion.h1
                initial={enterInitial}
                animate={enterAnimate}
                transition={{ duration: 0.24, delay: 0.04, ease: EASE_OUT }}
                id="home-title"
                className="rg-cinema-title text-[var(--rg-text)] normal-case"
              >
                See what decided{' '}
                <span className="text-accent">your CS2 match.</span>
              </motion.h1>

              <motion.p
                initial={enterInitial}
                animate={enterAnimate}
                transition={{ duration: 0.24, delay: 0.08, ease: EASE_OUT }}
                className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-[var(--rg-text-2)]"
              >
                Find a Steam profile to explore match history, aim stats and round-by-round breakdowns.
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
                className="relative z-30 mx-auto mt-8 max-w-2xl"
              >
                <div className="relative z-40">
                  <div className="home-search backdrop-blur-md">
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
                      placeholder="Steam URL or ID"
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

                <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--rg-text-2)]">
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

              </motion.form>

          <div className="home-featured mx-auto mt-5 max-w-2xl text-left">
            {showcase ? (
              <Link to={matchPath} state={{ from: '/' }} className="home-featured-link">
                {featuredImage && <img src={featuredImage} alt="" width={120} height={72} />}
                <span className="min-w-0">
                  <span className="block text-xs font-medium text-[var(--rg-text-2)]">Explore a real match</span>
                  <span className="block font-display text-lg font-bold text-[var(--rg-text)]">{mapName(showcase.map)}</span>
                  <span className="block text-xs capitalize text-[var(--rg-text-2)]">
                    {showcase.game_mode || 'CS2'}
                    {featuredRounds != null && ` · ${featuredRounds} rounds`}
                  </span>
                </span>
                <span className="text-right">
                  {featuredScore && <span className="block whitespace-nowrap font-display text-xl font-bold tabular-nums text-[var(--rg-text)]">{featuredScore}</span>}
                  <ArrowUpRight size={17} className="ml-auto text-accent" aria-hidden="true" />
                </span>
              </Link>
            ) : (
              <a href="#recent-matches" className="home-featured-link">
                <span>{failed ? 'Browse recent matches' : feed ? 'Recent match history' : 'Find a recent match'}</span>
                <ArrowUpRight size={17} className="ml-auto text-accent" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1360px] space-y-14 px-5 py-10 sm:px-8 sm:py-14">
        <section aria-labelledby="home-tools-title">
          <h2 id="home-tools-title" className="mb-4 font-display text-2xl font-bold text-[var(--rg-text)]">What do you want to explore?</h2>
          <div className="grid gap-3 md:grid-cols-3">
            {[
              { to: playerPath(sampleProfiles[0]?.steamId ?? '') ?? '/leaderboard', title: 'Track player progress', description: 'See Premier ratings and performance by map.', icon: Trophy },
              { to: showcase ? `${matchPath}?tab=rounds` : '/#recent-matches', title: 'Analyse a round', description: 'Follow the events that changed the score.', icon: Activity },
              { to: '/compare', title: 'Compare players', description: 'Put two Steam profiles side by side.', icon: ArrowUpRight },
            ].map(({ to, title, description, icon: Icon }) => (
              <Link key={title} to={to} className="home-feature-link">
                <Icon size={20} className="text-accent" aria-hidden="true" />
                <span><strong className="block text-[var(--rg-text)]">{title}</strong><span className="mt-1 block text-sm text-[var(--rg-text-2)]">{description}</span></span>
                <ArrowRight size={16} className="ml-auto shrink-0 text-accent" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>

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
            <div className="home-recent-matches match-feed-enter grid gap-3 lg:grid-cols-2">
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
