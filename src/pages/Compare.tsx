import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Link2,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { InfoTip } from '@astryxdesign/core/InfoTip';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import BetaBadge from '../components/BetaBadge';
import { HeadToHeadMapVeto } from '../components/MapVetoAdvisor';
import { Skeleton } from '../components/LoadingStates';
import { AvatarWithBadge, MemberBadge } from '../components/Tactical';
import { Action, Field, PageHeading } from '../components/ui';
import { playerPath } from '../lib/playerPath';
import {
  MIN_PROFILE_MATCHES,
  profileAverage,
  profileMetricEntries,
  profileMetrics,
  type ProfileSample,
} from '../lib/profileSample';
import { getPremierBadge, getPremierColor } from '../lib/ranks';
import { cn } from '../lib/utils';

type PlayerMatch = ProfileSample & {
  id?: string;
  map?: string;
  result?: string;
};

type PlayerData = {
  profile: {
    steamid: string;
    personaname: string;
    avatarfull?: string;
    player_level?: number;
  };
  user?: {
    isRegistered?: boolean;
    registered?: boolean;
    premierRating?: number;
  } | null;
  matches: PlayerMatch[];
};

type SlotState = {
  status: 'idle' | 'loading' | 'ready' | 'error';
  data: PlayerData | null;
  error: string | null;
};

type LeaderboardQuickPick = {
  steamId: string;
  name: string;
  avatar?: string | null;
  rating: number;
  registered?: boolean;
};

const COMPARE_METRICS = profileMetrics.filter(
  metric => metric.label !== 'Utility damage / match' && metric.label !== 'Headshot kills',
);

function parsePlayerId(input: string): string | null {
  const path = playerPath(input);
  if (!path) return null;
  const raw = path.replace(/^\/player\//, '');
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function formatMetricValue(value: number | null, digits: number, unit?: string) {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}${unit ?? ''}`;
}

function PremierRatingPill({ rating }: { rating?: number }) {
  const value = typeof rating === 'number' && rating > 0 ? rating : 0;
  if (value <= 0) {
    return (
      <span className="inline-flex items-center rounded-md border border-[var(--rg-border)] bg-[var(--rg-n-950)]/70 px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
        Unranked
      </span>
    );
  }
  return (
    <span className="relative inline-flex h-8 shrink-0 align-middle text-base">
      <img src={getPremierBadge(value)} alt="" className="h-full w-auto" />
      <span
        className="absolute inset-y-0 left-[24%] right-[9%] flex items-center justify-center whitespace-nowrap font-display font-bold leading-none tracking-tight tabular-nums"
        style={{ color: getPremierColor(value) }}
      >
        {value.toLocaleString()}
      </span>
    </span>
  );
}

function usePlayerSlot(playerId: string, retryKey: number): SlotState {
  const [state, setState] = useState<SlotState>({ status: 'idle', data: null, error: null });

  useEffect(() => {
    const id = playerId.trim();
    if (!id) {
      setState({ status: 'idle', data: null, error: null });
      return;
    }

    const controller = new AbortController();
    setState({ status: 'loading', data: null, error: null });

    fetch(`/api/player/${encodeURIComponent(id)}`, {
      cache: 'no-store',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    })
      .then(async response => {
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.profile) {
          throw new Error(
            response.status === 404
              ? 'Player not found. Check the Steam URL, vanity name, or SteamID64.'
              : payload?.error || 'Could not load player profile.',
          );
        }
        return payload as PlayerData;
      })
      .then(data => {
        if (!controller.signal.aborted) {
          setState({
            status: 'ready',
            data: {
              profile: data.profile,
              user: data.user ?? null,
              matches: Array.isArray(data.matches) ? data.matches : [],
            },
            error: null,
          });
        }
      })
      .catch(err => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          data: null,
          error: err instanceof Error ? err.message : 'Unable to load player.',
        });
      });

    return () => controller.abort();
  }, [playerId, retryKey]);

  return state;
}

function PlayerHeaderCard({
  slot,
  side,
  sampleLimit,
  onRetry,
  onClear,
}: {
  slot: SlotState;
  side: 'a' | 'b';
  sampleLimit: number;
  onRetry: () => void;
  onClear: () => void;
}) {
  const seriesVar = side === 'a' ? 'var(--rg-series-1)' : 'var(--rg-series-2)';
  const label = side === 'a' ? 'Player A' : 'Player B';

  if (slot.status === 'loading') {
    return (
      <div
        role="status"
        className="rated-placeholder flex min-h-[138px] items-center gap-4 rounded-2xl p-5"
      >
        <span className="sr-only">Loading {label}</span>
        <Skeleton className="h-14 w-14 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1 space-y-2.5">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-6 w-40" />
          <div className="flex gap-2">
            <Skeleton className="h-5 w-20 rounded-md" />
            <Skeleton className="h-5 w-24 rounded-md" />
          </div>
        </div>
      </div>
    );
  }

  if (slot.status === 'error') {
    return (
      <div
        role="alert"
        className="flex min-h-[138px] flex-col justify-between gap-3 rounded-2xl border border-[var(--rg-bad)]/40 bg-[var(--rg-bad-soft)] p-5"
      >
        <div>
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-bad)]">
            {label} unavailable
          </span>
          <p className="mt-1.5 text-sm text-[var(--rg-text)]">{slot.error}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--rg-border-strong)] bg-[var(--rg-surface)] px-3 text-xs font-semibold text-[var(--rg-text)] transition-[background-color,border-color,transform] duration-150 ease-out hover:border-[var(--rg-accent)] hover:bg-[var(--rg-surface-2)] active:scale-[0.97]"
          >
            <RefreshCw size={13} aria-hidden="true" />
            Retry
          </button>
          <button
            type="button"
            onClick={onClear}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-transparent px-3 text-xs font-semibold text-[var(--rg-text-2)] transition-[color,background-color,transform] duration-150 ease-out hover:bg-[var(--rg-surface)] hover:text-[var(--rg-text)] active:scale-[0.97]"
          >
            <X size={13} aria-hidden="true" />
            Clear slot
          </button>
        </div>
      </div>
    );
  }

  if (slot.status !== 'ready' || !slot.data) {
    return (
      <div className="flex min-h-[138px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--rg-border)] bg-[var(--rg-surface)]/45 p-5 text-center">
        <span
          className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]"
        >
          <span
            aria-hidden="true"
            className="size-2 rounded-full"
            style={{ backgroundColor: seriesVar }}
          />
          {label}
        </span>
        <p className="text-xs text-[var(--rg-text-3)]">
          Enter a Steam profile above or pick a ranked player to load stats.
        </p>
      </div>
    );
  }

  const { profile, user, matches } = slot.data;
  const isRegistered = Boolean(user?.isRegistered);
  const analyzedCount = matches.filter(m => m.source === 'INTERNAL').length;
  const sampledCount = Math.min(analyzedCount, sampleLimit);

  return (
    <article
      className="relative overflow-hidden rounded-2xl border border-[var(--rg-border)] bg-[var(--rg-surface)]/90 p-5 backdrop-blur-md"
      style={{
        borderTopColor: `color-mix(in srgb, ${seriesVar} 55%, var(--rg-border))`,
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
        style={{ backgroundColor: seriesVar }}
      />
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3.5">
          <AvatarWithBadge
            src={profile.avatarfull}
            name={profile.personaname}
            registered={isRegistered}
            size={56}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full"
                  style={{ backgroundColor: seriesVar }}
                />
                {label}
              </span>
              {isRegistered && <MemberBadge compact />}
            </div>
            <Link
              to={`/player/${encodeURIComponent(profile.steamid)}`}
              className="group mt-1 inline-flex max-w-full items-center gap-1 text-lg font-bold tracking-tight text-[var(--rg-text)] transition-colors duration-150 ease-out hover:text-[var(--rg-accent)]"
            >
              <span className="truncate">{profile.personaname}</span>
              <ArrowUpRight
                size={15}
                aria-hidden="true"
                className="shrink-0 text-[var(--rg-text-3)] transition-[transform,color] duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--rg-accent)]"
              />
            </Link>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-[var(--rg-text-2)] tabular-nums">
              <span>{matches.length} matches</span>
              <span aria-hidden="true" className="text-[var(--rg-border-strong)]">·</span>
              <span>{sampledCount} analyzed in sample</span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2">
          <PremierRatingPill rating={user?.premierRating} />
          <button
            type="button"
            onClick={onClear}
            aria-label={`Remove ${profile.personaname} from ${label}`}
            className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md px-2 font-mono text-[11px] text-[var(--rg-text-3)] transition-[color,background-color,transform] duration-150 ease-out hover:bg-[var(--rg-surface-2)] hover:text-[var(--rg-text)] active:scale-[0.97]"
          >
            <X size={12} aria-hidden="true" />
            Remove
          </button>
        </div>
      </div>
    </article>
  );
}

export default function Compare() {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramA = searchParams.get('a')?.trim() || '';
  const paramB = searchParams.get('b')?.trim() || '';

  const [inputA, setInputA] = useState(paramA);
  const [inputB, setInputB] = useState(paramB);
  const [sampleLimit, setSampleLimit] = useState(90);
  const [retryA, setRetryA] = useState(0);
  const [retryB, setRetryB] = useState(0);
  const [copied, setCopied] = useState(false);

  const [quickPicks, setQuickPicks] = useState<LeaderboardQuickPick[]>([]);
  const [picksLoading, setPicksLoading] = useState(true);

  useEffect(() => {
    setInputA(paramA);
  }, [paramA]);

  useEffect(() => {
    setInputB(paramB);
  }, [paramB]);

  useEffect(() => {
    const controller = new AbortController();
    setPicksLoading(true);
    fetch('/api/leaderboard?mode=premier', {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      cache: 'no-store',
    })
      .then(res => (res.ok ? res.json() : []))
      .then(data => {
        if (!controller.signal.aborted && Array.isArray(data)) {
          setQuickPicks(data.slice(0, 8));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setQuickPicks([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setPicksLoading(false);
      });
    return () => controller.abort();
  }, []);

  const slotA = usePlayerSlot(paramA, retryA);
  const slotB = usePlayerSlot(paramB, retryB);

  const updateSlots = useCallback(
    (nextA: string, nextB: string) => {
      const next = new URLSearchParams();
      if (nextA.trim()) next.set('a', nextA.trim());
      if (nextB.trim()) next.set('b', nextB.trim());
      setSearchParams(next);
    },
    [setSearchParams],
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedA = parsePlayerId(inputA) || '';
    const parsedB = parsePlayerId(inputB) || '';
    updateSlots(parsedA, parsedB);
  }

  function handleSwap() {
    updateSlots(paramB, paramA);
  }

  function handleQuickPick(steamId: string) {
    if (paramA === steamId) {
      updateSlots('', paramB);
      return;
    }
    if (paramB === steamId) {
      updateSlots(paramA, '');
      return;
    }
    if (!paramA) {
      updateSlots(steamId, paramB);
    } else if (!paramB) {
      updateSlots(paramA, steamId);
    } else {
      updateSlots(paramA, steamId);
    }
  }

  function handleCompareTopTwo() {
    if (quickPicks.length < 2) return;
    updateSlots(quickPicks[0].steamId, quickPicks[1].steamId);
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const sampleA = useMemo(() => {
    if (!slotA.data) return [];
    return slotA.data.matches
      .filter(match => match.source === 'INTERNAL')
      .sort((l, r) => (r.time ?? 0) - (l.time ?? 0))
      .slice(0, sampleLimit);
  }, [slotA.data, sampleLimit]);

  const sampleB = useMemo(() => {
    if (!slotB.data) return [];
    return slotB.data.matches
      .filter(match => match.source === 'INTERNAL')
      .sort((l, r) => (r.time ?? 0) - (l.time ?? 0))
      .slice(0, sampleLimit);
  }, [slotB.data, sampleLimit]);

  const metricRows = useMemo(() => {
    return COMPARE_METRICS.map(metric => {
      const entriesA = profileMetricEntries(sampleA, metric);
      const entriesB = profileMetricEntries(sampleB, metric);
      const avgA = profileAverage(entriesA.map(e => e.value));
      const avgB = profileAverage(entriesB.map(e => e.value));

      let winner: 'a' | 'b' | 'tie' | null = null;
      if (avgA !== null && avgB !== null && metric.direction !== 'neutral') {
        const roundFactor = Math.pow(10, metric.digits);
        const roundedA = Math.round(avgA * roundFactor);
        const roundedB = Math.round(avgB * roundFactor);
        if (roundedA === roundedB) {
          winner = 'tie';
        } else if (metric.direction === 'lower') {
          winner = roundedA < roundedB ? 'a' : 'b';
        } else {
          winner = roundedA > roundedB ? 'a' : 'b';
        }
      }

      const maxVal = Math.max(avgA ?? 0, avgB ?? 0, 0);
      const pctA = avgA !== null && maxVal > 0 ? Math.max(8, Math.round((avgA / maxVal) * 100)) : 0;
      const pctB = avgB !== null && maxVal > 0 ? Math.max(8, Math.round((avgB / maxVal) * 100)) : 0;

      return {
        metric,
        avgA,
        avgB,
        countA: entriesA.length,
        countB: entriesB.length,
        winner,
        pctA,
        pctB,
      };
    });
  }, [sampleA, sampleB]);

  const edgeSummary = useMemo(() => {
    let aLeads = 0;
    let bLeads = 0;
    let ties = 0;
    for (const row of metricRows) {
      if (row.winner === 'a') aLeads++;
      else if (row.winner === 'b') bLeads++;
      else if (row.winner === 'tie') ties++;
    }
    return { aLeads, bLeads, ties, total: aLeads + bLeads + ties };
  }, [metricRows]);

  const bothReady = slotA.status === 'ready' && slotB.status === 'ready';
  const eitherLoading = slotA.status === 'loading' || slotB.status === 'loading';
  const hasAnySelection = Boolean(paramA || paramB);

  return (
    <div className="min-h-screen bg-transparent pb-24 text-[var(--rg-text)] selection:bg-accent/20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <PageHeading
          eyebrow="Head-to-head"
          title="Compare players"
          icon={<ArrowLeftRight size={15} aria-hidden="true" />}
          description="Put two CS2 players side by side across all 12 core firepower, consistency, and mechanics metrics."
          actions={
            hasAnySelection ? (
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] px-3.5 text-xs font-semibold text-[var(--rg-text)] transition-[border-color,background-color,color,transform] duration-150 ease-out hover:border-[var(--rg-accent)] hover:text-[var(--rg-accent)] active:scale-[0.97]"
              >
                {copied ? <Check size={14} aria-hidden="true" className="text-[var(--rg-good)]" /> : <Link2 size={14} aria-hidden="true" />}
                <span>{copied ? 'Link copied' : 'Copy share link'}</span>
              </button>
            ) : undefined
          }
        />

        {/* Dual Player Selector */}
        <section
          aria-label="Select two players to compare"
          className="mb-8 rounded-2xl border border-[var(--rg-border)] bg-[var(--rg-surface)]/85 p-4 sm:p-5 backdrop-blur-md"
        >
          <form onSubmit={handleSubmit} className="grid grid-cols-1 items-end gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto]">
            <div>
              <label
                htmlFor="compare-player-a"
                className="mb-1.5 flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]"
              >
                <span aria-hidden="true" className="size-2 rounded-full bg-[var(--rg-series-1)]" />
                Player A
              </label>
              <Field
                id="compare-player-a"
                type="search"
                autoComplete="off"
                label="Player A Steam URL, vanity name, or SteamID64"
                isLabelHidden
                placeholder="Steam URL, /id/vanity, or SteamID64"
                value={inputA}
                onChange={setInputA}
                startIcon={<Search size={15} />}
              />
            </div>

            <div className="flex justify-center md:pb-0.5">
              <Tooltip content="Swap Player A and Player B" placement="above">
                <button
                  type="button"
                  onClick={handleSwap}
                  disabled={!paramA && !paramB}
                  aria-label="Swap Player A and Player B"
                  className="inline-flex size-11 cursor-pointer items-center justify-center rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface-2)] text-[var(--rg-text-2)] transition-[border-color,color,background-color,transform] duration-150 ease-out hover:border-[var(--rg-accent)] hover:text-[var(--rg-accent)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ArrowLeftRight size={16} aria-hidden="true" />
                </button>
              </Tooltip>
            </div>

            <div>
              <label
                htmlFor="compare-player-b"
                className="mb-1.5 flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]"
              >
                <span aria-hidden="true" className="size-2 rounded-full bg-[var(--rg-series-2)]" />
                Player B
              </label>
              <Field
                id="compare-player-b"
                type="search"
                autoComplete="off"
                label="Player B Steam URL, vanity name, or SteamID64"
                isLabelHidden
                placeholder="Steam URL, /id/vanity, or SteamID64"
                value={inputB}
                onChange={setInputB}
                startIcon={<Search size={15} />}
              />
            </div>

            <div className="flex md:pb-0.5">
              <Action
                type="submit"
                label="Compare"
                variant="primary"
                icon={<ArrowLeftRight size={15} />}
                className="w-full md:w-auto"
              />
            </div>
          </form>

          {/* Quick-pick leaderboard pills */}
          <div className="mt-4 border-t border-[var(--rg-border)] pt-3.5">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
                <Users size={13} aria-hidden="true" className="text-[var(--rg-accent)]" />
                Quick pick from Premier leaderboard
              </span>
              {!picksLoading && quickPicks.length >= 2 && (!paramA || !paramB) && (
                <button
                  type="button"
                  onClick={handleCompareTopTwo}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--rg-accent)]/40 bg-[var(--rg-accent)]/10 px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-accent)] transition-[background-color,border-color,transform] duration-150 ease-out hover:border-[var(--rg-accent)] hover:bg-[var(--rg-accent)]/18 active:scale-[0.97]"
                >
                  <Sparkles size={12} aria-hidden="true" />
                  Compare #1 vs #2
                </button>
              )}
            </div>

            {picksLoading ? (
              <div className="flex flex-wrap gap-2" aria-hidden="true">
                {Array.from({ length: 6 }, (_, i) => (
                  <Skeleton key={i} className="h-8 w-28 rounded-full" />
                ))}
              </div>
            ) : quickPicks.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {quickPicks.map(player => {
                  const isA = paramA === player.steamId;
                  const isB = paramB === player.steamId;
                  const activeSide = isA ? 'A' : isB ? 'B' : null;
                  return (
                    <button
                      key={player.steamId}
                      type="button"
                      onClick={() => handleQuickPick(player.steamId)}
                      aria-pressed={Boolean(activeSide)}
                      className={cn(
                        'inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-semibold transition-[border-color,background-color,color,transform] duration-150 ease-out active:scale-[0.97]',
                        isA
                          ? 'border-[var(--rg-series-1)] bg-[var(--rg-series-1)]/12 text-[var(--rg-text)]'
                          : isB
                            ? 'border-[var(--rg-series-2)] bg-[var(--rg-series-2)]/12 text-[var(--rg-text)]'
                            : 'border-[var(--rg-border)] bg-[var(--rg-n-950)]/60 text-[var(--rg-text-2)] hover:border-[var(--rg-border-strong)] hover:bg-[var(--rg-surface-2)] hover:text-[var(--rg-text)]',
                      )}
                    >
                      {player.avatar ? (
                        <img
                          src={player.avatar}
                          alt=""
                          className="size-4 rounded-full object-cover"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="size-2 rounded-full bg-[var(--rg-text-3)]"
                        />
                      )}
                      <span className="max-w-28 truncate">{player.name}</span>
                      {player.rating > 0 && (
                        <span className="font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                          {player.rating.toLocaleString()}
                        </span>
                      )}
                      {activeSide && (
                        <span
                          className="rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none text-[var(--rg-n-950)]"
                          style={{
                            backgroundColor: isA ? 'var(--rg-series-1)' : 'var(--rg-series-2)',
                          }}
                        >
                          {activeSide}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[var(--rg-text-3)]">
                Enter any two Steam profiles above to start a comparison.
              </p>
            )}
          </div>
        </section>

        {/* Side-by-side Player Headers */}
        <section aria-label="Selected players" className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          <PlayerHeaderCard
            slot={slotA}
            side="a"
            sampleLimit={sampleLimit}
            onRetry={() => setRetryA(n => n + 1)}
            onClear={() => updateSlots('', paramB)}
          />
          <PlayerHeaderCard
            slot={slotB}
            side="b"
            sampleLimit={sampleLimit}
            onRetry={() => setRetryB(n => n + 1)}
            onClear={() => updateSlots(paramA, '')}
          />
        </section>

        {/* Comparison Controls & Edge Summary */}
        {(bothReady || eitherLoading) && (
          <section
            aria-labelledby="compare-metrics-heading"
            className="rounded-2xl border border-[var(--rg-border)] bg-[var(--rg-surface)]/85 p-4 sm:p-6 backdrop-blur-md"
          >
            <header className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--rg-border)] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="compare-metrics-heading"
                    className="font-display text-lg font-bold tracking-tight text-[var(--rg-text)]"
                  >
                    12-Metric Breakdown
                  </h2>
                  <BetaBadge />
                </div>
                <p className="mt-1 text-xs text-[var(--rg-text-2)]">
                  Each metric unlocks at {MIN_PROFILE_MATCHES} analyzed matches.{' '}
                  <span className="text-[var(--rg-good)] font-semibold">▲</span> marks the stronger value on directional stats.
                </p>
              </div>

              <SegmentedControl
                label="Comparison match sample"
                size="sm"
                value={String(sampleLimit)}
                onChange={value => setSampleLimit(Number(value))}
              >
                {[10, 30, 90].map(count => (
                  <SegmentedControlItem key={count} value={String(count)} label={`Last ${count}`} />
                ))}
              </SegmentedControl>
            </header>

            {/* Edge tally summary when both players have comparable metrics */}
            {bothReady && slotA.data && slotB.data && edgeSummary.total > 0 && (
              <div className="mb-5 grid grid-cols-3 gap-2 rounded-xl border border-[var(--rg-border)] bg-[var(--rg-n-950)]/60 p-3 text-center">
                <div>
                  <span className="block truncate font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-2)]">
                    {slotA.data.profile.personaname}
                  </span>
                  <span className="mt-0.5 inline-flex items-center gap-1 font-display text-xl font-bold tabular-nums text-[var(--rg-text)]">
                    <span aria-hidden="true" className="size-2 rounded-full bg-[var(--rg-series-1)]" />
                    {edgeSummary.aLeads}
                    <span className="font-mono text-[11px] font-normal text-[var(--rg-text-3)]">edges</span>
                  </span>
                </div>
                <div className="border-x border-[var(--rg-border)]">
                  <span className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
                    Tied
                  </span>
                  <span className="mt-0.5 block font-display text-xl font-bold tabular-nums text-[var(--rg-text-2)]">
                    {edgeSummary.ties}
                  </span>
                </div>
                <div>
                  <span className="block truncate font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-2)]">
                    {slotB.data.profile.personaname}
                  </span>
                  <span className="mt-0.5 inline-flex items-center gap-1 font-display text-xl font-bold tabular-nums text-[var(--rg-text)]">
                    <span aria-hidden="true" className="size-2 rounded-full bg-[var(--rg-series-2)]" />
                    {edgeSummary.bLeads}
                    <span className="font-mono text-[11px] font-normal text-[var(--rg-text-3)]">edges</span>
                  </span>
                </div>
              </div>
            )}

            {/* Loading skeleton for metrics */}
            {eitherLoading ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-hidden="true">
                {Array.from({ length: 12 }, (_, idx) => (
                  <div
                    key={idx}
                    className="rated-placeholder space-y-3 rounded-xl p-4"
                    style={{ opacity: Math.max(0.5, 1 - idx * 0.04) }}
                  >
                    <div className="flex items-center justify-between">
                      <Skeleton className="h-3.5 w-32" />
                      <Skeleton className="h-4 w-12 rounded-full" />
                    </div>
                    <div className="flex items-center justify-between">
                      <Skeleton className="h-6 w-16" />
                      <Skeleton className="h-6 w-16" />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <Skeleton className="h-2 w-full rounded-full" />
                      <Skeleton className="h-2 w-full rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {metricRows.map(({ metric, avgA, avgB, countA, countB, winner, pctA, pctB }) => {
                  const directionCue =
                    metric.direction === 'lower'
                      ? 'Lower is better'
                      : metric.direction === 'higher'
                        ? 'Higher is better'
                        : 'Playstyle metric';
                  const metricHelp = (
                    <div className="max-w-64 space-y-1 text-xs leading-relaxed">
                      <p className="font-semibold text-[var(--rg-text)]">
                        {metric.label} · {directionCue}
                      </p>
                      <p className="text-[var(--rg-text-2)]">{metric.plainEnglish}</p>
                      {metric.proNote && (
                        <p className="text-[11px] text-[var(--rg-text-3)]">{metric.proNote}</p>
                      )}
                    </div>
                  );

                  return (
                    <article
                      key={metric.label}
                      className="rounded-xl border border-[var(--rg-border)] bg-[var(--rg-n-950)]/55 p-4 transition-colors duration-150 ease-out hover:border-[var(--rg-border-strong)]"
                    >
                      {/* Metric header */}
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
                            {metric.label}
                          </h3>
                          {metric.beta && <BetaBadge />}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                            {metric.direction === 'lower'
                              ? 'Lower wins'
                              : metric.direction === 'higher'
                                ? 'Higher wins'
                                : 'Neutral'}
                          </span>
                          <InfoTip
                            size="sm"
                            label={`About ${metric.label}`}
                            content={metricHelp}
                          />
                        </div>
                      </div>

                      {/* Values row */}
                      <div className="mb-2.5 flex items-baseline justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-1.5">
                            <span
                              className={cn(
                                'font-display text-xl font-bold tabular-nums leading-none',
                                winner === 'a' ? 'text-[var(--rg-good)]' : 'text-[var(--rg-text)]',
                              )}
                            >
                              {formatMetricValue(avgA, metric.digits, metric.unit)}
                            </span>
                            {winner === 'a' && (
                              <span
                                className="inline-flex items-center font-mono text-[11px] font-bold text-[var(--rg-good)]"
                                title="Stronger value"
                              >
                                <span aria-hidden="true">▲</span>
                                <span className="sr-only">Stronger</span>
                              </span>
                            )}
                          </div>
                          {avgA === null && (
                            <span className="mt-1 block font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                              {countA}/{MIN_PROFILE_MATCHES} matches
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 text-right">
                          <div className="flex items-baseline justify-end gap-1.5">
                            {winner === 'b' && (
                              <span
                                className="inline-flex items-center font-mono text-[11px] font-bold text-[var(--rg-good)]"
                                title="Stronger value"
                              >
                                <span aria-hidden="true">▲</span>
                                <span className="sr-only">Stronger</span>
                              </span>
                            )}
                            <span
                              className={cn(
                                'font-display text-xl font-bold tabular-nums leading-none',
                                winner === 'b' ? 'text-[var(--rg-good)]' : 'text-[var(--rg-text)]',
                              )}
                            >
                              {formatMetricValue(avgB, metric.digits, metric.unit)}
                            </span>
                          </div>
                          {avgB === null && (
                            <span className="mt-1 block font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                              {countB}/{MIN_PROFILE_MATCHES} matches
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Dual proportional bars (mirrored from center) */}
                      <div className="grid grid-cols-2 gap-1.5" aria-hidden="true">
                        <div className="flex h-2 justify-end overflow-hidden rounded-full bg-[var(--rg-surface-2)]">
                          <div
                            className="h-full rounded-full transition-[width] duration-200 ease-out"
                            style={{
                              width: `${pctA}%`,
                              backgroundColor: 'var(--rg-series-1)',
                              opacity: winner === 'b' ? 0.5 : 1,
                            }}
                          />
                        </div>
                        <div className="flex h-2 justify-start overflow-hidden rounded-full bg-[var(--rg-surface-2)]">
                          <div
                            className="h-full rounded-full transition-[width] duration-200 ease-out"
                            style={{
                              width: `${pctB}%`,
                              backgroundColor: 'var(--rg-series-2)',
                              opacity: winner === 'a' ? 0.5 : 1,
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
        )}

        {/* Head-to-Head Map Veto Edge */}
        {bothReady && slotA.data && slotB.data && (
          <HeadToHeadMapVeto
            matchesA={sampleA}
            matchesB={sampleB}
            nameA={slotA.data.profile.personaname}
            nameB={slotB.data.profile.personaname}
          />
        )}

        {/* Empty / single-player prompt */}
        {!bothReady && !eitherLoading && (
          <section className="rounded-2xl border border-[var(--rg-border)] bg-[var(--rg-surface)]/70 p-8 text-center">
            <div className="mx-auto max-w-md space-y-2.5">
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[var(--rg-accent)]">
                {hasAnySelection ? 'One more player needed' : 'Ready to compare'}
              </p>
              <h2 className="font-display text-xl font-bold text-[var(--rg-text)]">
                {hasAnySelection
                  ? 'Select a second player to unlock the 12-metric breakdown'
                  : 'Pick two CS2 players to see how they stack up'}
              </h2>
              <p className="text-xs leading-relaxed text-[var(--rg-text-2)]">
                Paste any Steam profile URL, vanity handle, or SteamID64 above — or tap two players from the Premier quick-pick bar.
              </p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
