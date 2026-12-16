import BetaBadge from '../components/BetaBadge';
import DataQuality from '../components/DataQuality';
import MatchAceBadge from '../components/MatchAceBadge';
import WeeklyDrillsCard from '../components/WeeklyDrillsCard';
import type { MatchCoachReport } from '../../lib/aiCoach';
import { selectMatchPlayer } from '../lib/matchPlayer';
import SectionTabs from '../components/SectionTabs';
import { Panel, ActionLink } from '../components/ui';
import { InfoTip } from '@astryxdesign/core/InfoTip';
import { Selector } from '@astryxdesign/core/Selector';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { panelMotion } from '../lib/panelMotion';
import { getMapThumbnail as getMapImage } from '../lib/mapImages';
import { LoadError, PageSkeleton } from '../components/LoadingStates';
import React, { Suspense, lazy, useState, useEffect, useMemo } from 'react';
import { useParams, Link, useLocation, useSearchParams } from 'react-router-dom';
import { 
  ChevronLeft, Users, Crosshair, BarChart3, Target, Sword, Shield, Zap, TrendingUp, TrendingDown,
  Clock, Scan, Activity, Award, Star, Info, Timer, Globe, Binary, Eye, Flame, Heart, Map as MapIcon,
  Navigation, CheckCircle2, AlertTriangle, Box, Search, MousePointer2, Disc, ShieldAlert, Fingerprint, RefreshCw, Hash, ShieldCheck, User, ArrowUpRight, ArrowUpDown, Crown, Share2
} from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { cn } from '../lib/utils';
import { getPremierBadge, getPremierColor } from '../lib/ranks';
import { 
  SectionHeader, RatingBadge, AvatarWithBadge, StatTile, CyberCorner, StatusBadge, MemberBadge 
} from '../components/Tactical';
import type { RoundEvent } from '../components/Replay2D';
const Replay2D = lazy(() => import('../components/Replay2D'));
const TacticalHeatmap = lazy(() => import('../components/TacticalHeatmap'));
import BodyOutline from '../components/Forensics/BodyOutline';
import { ScoreboardTable, TelemetryCard, TelemetryRow, getStatColor, sanitizePlayerName } from '../components/Match/ScoreboardTable';
import MomentumTimeline from '../components/Match/MomentumTimeline';
import { ApiFetchError, fetchCachedJson, getCachedJson, prefetchJson } from '../lib/apiCache';
import { exportMatchShareCard } from '../lib/shareCard';
import { useRatedToast } from '../components/ToastProvider';

const HeaderBadge = ({ label, value, color = 'gold' }: { label: string, value: string, color?: string }) => (
  <div className="flex flex-col items-center px-8 border-r border-white/5 last:border-0 min-w-max">
    <span className="text-[11px] font-mono text-muted uppercase tracking-[0.25em] mb-2">{label}</span>
    <span className={cn("text-xl font-display font-black tracking-widest tabular-nums", color === 'gold' ? 'text-accent font-glow' : 'text-white')}>{value}</span>
  </div>
);

const matchTabs = ['Overview', 'Analysis', 'Rounds', 'Players', 'Weapons', 'Duels'];

export default function MatchDetail() {
  const { matchId } = useParams();
  const { state } = useLocation();
  const returnPath = typeof state?.from === 'string' && /^(?:\/$|\/player\/[^/]+\?(?=[^#]*\btab=(?:matches|analysis)(?:&|$))[^#]+$|\/dashboard\?tab=received$)/.test(state.from) ? state.from : '/';
  const returnLabel = returnPath === '/' ? 'Recent matches' : new URLSearchParams(returnPath.split('?')[1]).get('tab') === 'analysis' ? 'Player analysis' : 'Match history';
  const matchUrl = `/api/matches/${encodeURIComponent(matchId || '')}`;
  const initialMatch = getCachedJson<any>(matchUrl);
  const [section, setSection] = useSearchParams();
  const [loadError, setLoadError] = useState('Match unavailable');
  const [data, setData] = useState<any>(initialMatch?.match ? initialMatch : null);
  const [loading, setLoading] = useState(!initialMatch?.match);
  const [retry, setRetry] = useState(0);
  const rawRoundParam = section.get('round');
  const parsedRoundParam = rawRoundParam ? Number.parseInt(rawRoundParam, 10) : NaN;
  const hasRoundParam = Number.isInteger(parsedRoundParam) && parsedRoundParam >= 1;
  const explicitTab = matchTabs.find(tab => tab.toLowerCase() === section.get('tab'));
  const activeTab = (explicitTab || (hasRoundParam ? 'Rounds' : 'Overview')).toUpperCase();
  const [focusedPlayer, setFocusedPlayer] = useState<string | null>(null);
  const [activeRound, setActiveRound] = useState(() => (hasRoundParam ? parsedRoundParam : 1));
  const [activeWeapon, setActiveWeapon] = useState<string | null>(null);
  const [coachReports, setCoachReports] = useState<Record<string, MatchCoachReport>>({});
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [authSteamId, setAuthSteamId] = useState<string | null>(null);
  const toast = useRatedToast();

  useEffect(() => {
    const controller = new AbortController();
    fetchCachedJson<any>('/api/auth/me', { signal: controller.signal, ttlMs: 60_000 })
      .then((me) => {
        if (me?.authenticated) {
          const sid = me.user?.steam_id || me.user?.id || me.user?._json?.steamid;
          if (sid) setAuthSteamId(String(sid));
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const routePlayerMatch = returnPath.match(/^\/player\/([^/?]+)/);
  const currentSteamId = section.get('player') || state?.playerSteamId || routePlayerMatch?.[1] || authSteamId;

  const runAiCoach = async (targetSteamId: string) => {
    if (!matchId || !targetSteamId || coachLoading) return;
    setCoachLoading(true);
    setCoachError(null);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ steamId: targetSteamId }),
      });
      if (!res.ok) throw new Error('Analysis failed');
      const report = await res.json();
      setCoachReports(prev => ({ ...prev, [targetSteamId]: report }));
    } catch {
      setCoachError('Could not generate match analysis right now.');
    } finally {
      setCoachLoading(false);
    }
  };

  useEffect(() => {
    if (hasRoundParam) {
      setActiveRound(parsedRoundParam);
    }
  }, [hasRoundParam, parsedRoundParam]);

  useEffect(() => {
    const controller = new AbortController();
    const url = `/api/matches/${encodeURIComponent(matchId || '')}`;
    const cached = retry === 0 ? getCachedJson<any>(url) : undefined;
    if (!hasRoundParam) setActiveRound(1);
    setActiveWeapon(null);
    setFocusedPlayer(null);
    setLoadError('Match unavailable');
    if (cached?.match) {
      setData(cached);
      setLoading(false);
      return () => controller.abort();
    }
    setData(null);
    setLoading(true);
    const timeout = window.setTimeout(() => {
      controller.abort();
      setLoadError('Match request timed out');
      setLoading(false);
    }, 20000);
    fetchCachedJson<any>(url, { signal: controller.signal, force: retry > 0, ttlMs: 120_000 })
      .then(result => {
        if (!result?.match) throw new Error('Invalid match response');
        setData(result);
        setFocusedPlayer(null);
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          if (error instanceof ApiFetchError) {
            setLoadError(error.status === 404 ? 'Match not found' : 'Could not load this match');
          } else {
            setLoadError(error instanceof Error ? error.message : 'Match unavailable');
          }
        }
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [matchId, retry]);

  const stats = useMemo(() => {
    if (!data || data.error) return null;
    const m = data.match;
    if (!m) return null;

    const team1 = data.team1 || [];
    const team2 = data.team2 || [];
    const players = [...team1, ...team2];
    
    // Defensive check for roundHistory structure
    const rh = m.roundHistory && typeof m.roundHistory === 'object' && !Array.isArray(m.roundHistory) 
               ? m.roundHistory 
               : { kills: [], rounds: [], clutches: [], killLog: [] };

    const killLog = Array.isArray(rh.killLog) ? rh.killLog : Array.isArray(rh.kills) ? rh.kills : [];
    const rounds = Array.isArray(m.roundHistory) ? m.roundHistory : Array.isArray(rh.rounds) ? rh.rounds : [];

    // ── Weapon aggregation (all players combined) ──────────────────────────
    const weaponMap = new Map<string, { name: string; kills: number; hs: number; dmg: number }>();
    players.forEach(p => {
      const ws = p.weaponStats || {};
      Object.entries(ws).forEach(([wKey, wVal]: [string, any]) => {
        const w = wKey.replace('weapon_', '').toLowerCase();
        if (!weaponMap.has(w)) weaponMap.set(w, { name: w, kills: 0, hs: 0, dmg: 0 });
        const e = weaponMap.get(w)!;
        e.kills += wVal.kills || 0;
        e.hs    += wVal.headshots || 0;
        e.dmg   += wVal.damage || 0;
      });
    });

    // ── Duel matrix ─────────────────────────────────────────────────────────
    const matrix: Record<string, Record<string, number>> = {};
    killLog.forEach((k: any) => {
      const ksid = k.killerSid || k.killer_sid;
      const vsid = k.victimSid || k.victim_sid;
      if (!ksid || !vsid || ksid === vsid) return;
      if (!matrix[ksid]) matrix[ksid] = {};
      matrix[ksid][vsid] = (matrix[ksid][vsid] || 0) + 1;
    });

    // ── Opening kills (first kill per round) ─────────────────────────────────
    const openingKills: Record<string, number> = {};
    const openingDeaths: Record<string, number> = {};
    rounds.forEach((r: any) => {
      const kills = r.kills || [];
      if (kills.length === 0) return;
      const first = kills[0];
      const ksid = first.killerSid || first.killer_sid;
      const vsid = first.victimSid || first.victim_sid;
      if (ksid) openingKills[ksid] = (openingKills[ksid] || 0) + 1;
      if (vsid) openingDeaths[vsid] = (openingDeaths[vsid] || 0) + 1;
    });

    // ── Per-player rating per round (for chart) ──────────────────────────────
    const playerRoundKills: Record<string, number[]> = {};
    players.forEach(p => { playerRoundKills[p.steamId] = new Array(rounds.length).fill(0); });
    rounds.forEach((r: any, idx: number) => {
      (r.kills || []).forEach((k: any) => {
        const sid = k.killerSid || k.killer_sid;
        if (sid && playerRoundKills[sid]) playerRoundKills[sid][idx]++;
      });
    });

    // ── Team comparison telemetry (Team 1 vs Team 2) ─────────────────────────
    const toFinite = (v: unknown): number | null => {
      if (v == null || v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };

    const clutchesArr = Array.isArray(rh.clutches) ? rh.clutches : [];
    const computeTeamTotals = (team: any[]) => {
      const teamIds = new Set(team.map((p: any) => p.steamId));
      const totalKills = team.reduce((acc, p) => acc + (Number(p.kills) || 0), 0);

      const adrVals = team.map((p) => toFinite(p.adr)).filter((v): v is number => v !== null);
      const avgAdr = adrVals.length > 0 ? Math.round(adrVals.reduce((a, b) => a + b, 0) / adrVals.length) : null;

      const kastVals = team.map((p) => toFinite(p.kast)).filter((v): v is number => v !== null);
      const avgKast = kastVals.length > 0 ? Math.round(kastVals.reduce((a, b) => a + b, 0) / kastVals.length) : null;

      const fkTotal = team.reduce((acc, p) => {
        const fk = toFinite(p.firstKills);
        return acc + (fk !== null ? fk : (openingKills[p.steamId] || 0));
      }, 0);

      const hasTrades = team.some((p) => toFinite(p.trades) !== null);
      const tradesTotal = hasTrades
        ? team.reduce((acc, p) => acc + (toFinite(p.trades) ?? 0), 0)
        : null;

      const multiKills = team.reduce(
        (acc, p) => acc + (Number(p.kills3) || 0) + (Number(p.kills4) || 0) + (Number(p.kills5) || 0),
        0
      );

      const playerClutchSum = team.reduce(
        (acc, p) =>
          acc +
          (Number(p.clutch1v1) || 0) +
          (Number(p.clutch1v2) || 0) +
          (Number(p.clutch1v3) || 0) +
          (Number(p.clutch1v4) || 0) +
          (Number(p.clutch1v5) || 0),
        0
      );
      const clutchesWon =
        clutchesArr.length > 0
          ? clutchesArr.filter((c: any) => c.won && teamIds.has(c.steamId)).length
          : playerClutchSum;

      let teamHsPct: number | null = null;
      if (totalKills > 0) {
        const weightedHs = team.reduce((acc, p) => {
          const hsCount = toFinite(p.headshots);
          if (hsCount !== null) return acc + hsCount;
          const k = Number(p.kills) || 0;
          const hsP = toFinite(p.hsPercent) ?? 0;
          return acc + (k * hsP) / 100;
        }, 0);
        teamHsPct = Math.round((weightedHs / totalKills) * 100);
      } else {
        const hsVals = team.map((p) => toFinite(p.hsPercent)).filter((v): v is number => v !== null);
        if (hsVals.length > 0) {
          teamHsPct = Math.round(hsVals.reduce((a, b) => a + b, 0) / hsVals.length);
        }
      }

      return { totalKills, avgAdr, avgKast, fkTotal, tradesTotal, multiKills, clutchesWon, teamHsPct };
    };

    const t1Totals = computeTeamTotals(team1);
    const t2Totals = computeTeamTotals(team2);
    const teamComparison = [
      { key: 'kills', label: 'Total Kills', t1: t1Totals.totalKills, t2: t2Totals.totalKills, suffix: '' },
      { key: 'adr', label: 'Avg ADR', t1: t1Totals.avgAdr, t2: t2Totals.avgAdr, suffix: '' },
      { key: 'kast', label: 'Avg KAST %', t1: t1Totals.avgKast, t2: t2Totals.avgKast, suffix: '%' },
      { key: 'fk', label: 'Opening Kills (FK)', t1: t1Totals.fkTotal, t2: t2Totals.fkTotal, suffix: '' },
      { key: 'trades', label: 'Trades', t1: t1Totals.tradesTotal, t2: t2Totals.tradesTotal, suffix: '' },
      { key: 'multikills', label: 'Multi-Kills (3K+)', t1: t1Totals.multiKills, t2: t2Totals.multiKills, suffix: '' },
      { key: 'clutches', label: 'Clutches Won', t1: t1Totals.clutchesWon, t2: t2Totals.clutchesWon, suffix: '' },
      { key: 'hs', label: 'Team HS %', t1: t1Totals.teamHsPct, t2: t2Totals.teamHsPct, suffix: '%' },
    ];

    return {
      match: m,
      team1,
      team2,
      players,
      killLog,
      rounds,
      weapons: Array.from(weaponMap.values()).sort((a, b) => b.kills - a.kills),
      duelMatrix: matrix,
      clutches: clutchesArr,
      openingKills,
      openingDeaths,
      playerRoundKills,
      teamComparison,
    };
  }, [data]);

  if (loading) return <PageSkeleton kind="match" />;
  if (!stats) return <LoadError title={loadError} onRetry={() => setRetry(value => value + 1)} backTo={returnPath === '/' ? '/#recent-matches' : returnPath} backLabel={returnLabel} />;

  const selectRound = (roundNum: number, openRoundsTab = false) => {
    const clamped = stats.rounds.length > 0
      ? Math.min(Math.max(1, roundNum), stats.rounds.length)
      : Math.max(1, roundNum);
    setActiveRound(clamped);
    const next = new URLSearchParams(section);
    if (openRoundsTab || activeTab === 'ROUNDS') {
      next.set('tab', 'rounds');
    }
    next.set('round', String(clamped));
    setSection(next, { state });
  };

  const effectiveActiveRound = stats.rounds.length > 0
    ? Math.min(Math.max(1, activeRound), stats.rounds.length)
    : 1;
  const round = stats.rounds[effectiveActiveRound - 1];
  const zeroBasedRounds = stats.killLog.some((event: any) => Number(event.round) === 0);
  const roundNumber = zeroBasedRounds ? effectiveActiveRound - 1 : effectiveActiveRound;
  const roundClutchRaw = stats.clutches.find(
    (c: any) =>
      c.won &&
      (Number(c.round) === effectiveActiveRound || (zeroBasedRounds && Number(c.round) === effectiveActiveRound - 1))
  );
  const roundClutch = roundClutchRaw
    ? {
        playerName: sanitizePlayerName(
          stats.players.find((p: any) => p.steamId === String(roundClutchRaw.steamId))?.name,
          roundClutchRaw.steamId
        ),
        situation: String(roundClutchRaw.situation || '1v1').toUpperCase(),
        won: Boolean(roundClutchRaw.won),
      }
    : null;
  const rawWinnerSide = round?.winnerSide ?? round?.winningSide ?? round?.winner;
  const normalizedWinnerSide =
    rawWinnerSide === 3 || String(rawWinnerSide).toUpperCase() === 'CT'
      ? 'CT'
      : rawWinnerSide === 2 || String(rawWinnerSide).toUpperCase() === 'T'
        ? 'T'
        : null;
  const roundWinnerLabel =
    round?.winnerGroup === 0 || round?.winnerGroup === 1
      ? normalizedWinnerSide
        ? `Team ${round.winnerGroup + 1} · ${normalizedWinnerSide} Win`
        : `Team ${round.winnerGroup + 1} Won`
      : normalizedWinnerSide
        ? `${normalizedWinnerSide} Win`
        : null;
  const kills = Array.isArray(round?.kills) && round.kills.length ? round.kills : stats.killLog.filter((event: any) => Number(event.round) === roundNumber);
  const toCoord = (v: unknown): number | null => {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const roundEvents: RoundEvent[] = activeTab === 'ROUNDS' ? kills.map((event: any) => ({
    tick: Number.isFinite(Number(event.tick)) && event.tick != null ? Number(event.tick) : undefined,
    killer: stats.players.find(player => player.steamId === String(event.killerSid ?? event.killer_sid))?.name || event.killerName || event.killer_name || 'Unknown',
    victim: stats.players.find(player => player.steamId === String(event.victimSid ?? event.victim_sid))?.name || event.victimName || event.victim_name || 'Unknown',
    weapon: event.weapon,
    headshot: event.headshot,
    smoke: event.smoke,
    wallbang: event.wallbang,
    killerX: toCoord(event.kx ?? event.killerX ?? event.killer_x ?? event.attackerX ?? event.attacker_X ?? event.x),
    killerY: toCoord(event.ky ?? event.killerY ?? event.killer_y ?? event.attackerY ?? event.attacker_Y ?? event.y),
    victimX: toCoord(event.vx ?? event.victimX ?? event.victim_x ?? event.user_X),
    victimY: toCoord(event.vy ?? event.victimY ?? event.victim_y ?? event.user_Y),
    killerTeam: toCoord(event.killerTeam ?? event.killer_team),
    victimTeam: toCoord(event.victimTeam ?? event.victim_team),
  })).sort((left: RoundEvent, right: RoundEvent) => (left.tick ?? Infinity) - (right.tick ?? Infinity)) : [];

  const activePlayerData = selectMatchPlayer<any>(stats.players,focusedPlayer,currentSteamId);
  // Helper: format map name for display
  const formatMap = (map: string | null | undefined) => {
    if (!map) return 'UNKNOWN';
    return map.replace('de_', '').replace('cs_', '').toUpperCase();
  };
  const matchDurationMins = Math.floor((stats.match.roundHistory?.durationSeconds || 0) / 60);
  const matchDurationSecs = (stats.match.roundHistory?.durationSeconds || 0) % 60;
  const durationStr = matchDurationMins > 0
    ? `${matchDurationMins}:${String(matchDurationSecs).padStart(2, '0')}`
    : `${stats.rounds.length} RDS`;

  // Max kills per round for chart scaling
  const maxRoundKills = Math.max(1, ...stats.rounds.map((r: any) => (r.kills || []).length));

  const matchMvp = stats.players.length
    ? [...stats.players]
        .filter((p: any) => Number(p.rating || 0) > 0)
        .sort((a: any, b: any) => Number(b.rating || 0) - Number(a.rating || 0))[0] || null
    : null;
  const score1 = stats.match.scoreTeam1;
  const score2 = stats.match.scoreTeam2;
  const hasScores = score1 != null && score2 != null;
  const team1Won = hasScores && score1 > score2;
  const team2Won = hasScores && score2 > score1;
  const isDraw = hasScores && score1 === score2;
  const inTeam1 = Boolean(authSteamId && stats.team1.some((p: any) => p.steamId === authSteamId));
  const inTeam2 = Boolean(authSteamId && stats.team2.some((p: any) => p.steamId === authSteamId));
  const isUserInMatch = inTeam1 || inTeam2;
  const mapImage = getMapImage(stats.match.map);
  const playedDate = stats.match.playedAt || stats.match.played_at;

  return (
    <div className="bg-transparent min-h-screen text-white pb-32">
      <header className="match-hero match-summary relative overflow-hidden border-b border-white/10">
        {mapImage && (
          <img src={mapImage} alt="" className="match-hero-image opacity-45" />
        )}
        {/* Broadcast-grade layered dark scrim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-[1]"
          style={{
            background:
              'linear-gradient(180deg, color-mix(in srgb, var(--rg-n-950) 78%, transparent) 0%, color-mix(in srgb, var(--rg-n-900) 64%, transparent) 48%, color-mix(in srgb, var(--rg-n-950) 94%, transparent) 100%), radial-gradient(ellipse 75% 65% at 50% 20%, color-mix(in srgb, var(--rg-accent) 9%, transparent), transparent 70%)',
          }}
        />

        <div className="relative mx-auto max-w-[1440px] px-4 pt-5 pb-6 sm:px-6 sm:pt-6 sm:pb-8">
          {/* Top broadcast utility bar: back link + map/mode/date metadata + MVP spotlight pill */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <Link
                to={returnPath === '/' ? '/#recent-matches' : returnPath}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/15 bg-[var(--rg-n-950)]/70 px-3 text-xs font-semibold text-white/90 backdrop-blur-sm transition-[border-color,color,transform] duration-150 ease-out hover:border-accent hover:text-accent active:scale-[0.97]"
              >
                <ChevronLeft size={16} aria-hidden="true" /> {returnLabel}
              </Link>
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[var(--rg-n-950)]/65 px-3 py-2 font-mono text-[11px] text-[var(--rg-text-2)] backdrop-blur-sm">
                <span className="font-bold tracking-wider text-white uppercase">{formatMap(stats.match.map)}</span>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span className="font-semibold tracking-wider text-accent uppercase">{stats.match.gameMode || 'Premier'}</span>
                {playedDate && (
                  <>
                    <span aria-hidden="true" className="text-white/25">·</span>
                    <time dateTime={playedDate} className="tabular-nums">
                      {new Date(playedDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                    </time>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const toRows = (arr: any[]) =>
                      [...arr]
                        .sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0))
                        .slice(0, 5)
                        .map((p) => ({
                          name: sanitizePlayerName(p.name, p.steamId),
                          k: Number(p.kills || 0),
                          d: Number(p.deaths || 0),
                          adr: Number(p.adr || 0),
                          rating: Number(p.rating || 0),
                        }));
                    const mode = await exportMatchShareCard({
                      map: formatMap(stats.match.map),
                      mode: stats.match.gameMode || 'Premier',
                      mapImageUrl: mapImage || null,
                      scoreTeam1: score1,
                      scoreTeam2: score2,
                      mvpName: matchMvp ? sanitizePlayerName(matchMvp.name, matchMvp.steamId) : null,
                      mvpRating: matchMvp ? Number(matchMvp.rating || 0) : null,
                      team1Top: toRows(stats.team1),
                      team2Top: toRows(stats.team2),
                    });
                    toast.showToast({
                      message: mode === 'copied' ? 'Match Share Card copied — paste into Discord!' : 'Match Share Card PNG downloaded!',
                      tone: 'good',
                    });
                  } catch {
                    toast.showToast({ message: 'Could not export Match Share Card.', tone: 'warn' });
                  }
                }}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[var(--rg-n-950)]/70 px-3 font-mono text-xs font-semibold text-white/90 backdrop-blur-sm transition-[border-color,color,transform] duration-150 ease-out hover:border-accent hover:text-accent active:scale-[0.97]"
              >
                <Share2 size={14} aria-hidden="true" />
                <span>Share Card</span>
              </button>
            </div>

            {matchMvp && (
              <Tooltip content="Match MVP — highest impact rating in the lobby" placement="below">
                <Link
                  to={`/player/${matchMvp.steamId}`}
                  onPointerEnter={() => prefetchJson(`/api/player/${encodeURIComponent(matchMvp.steamId)}`)}
                  onFocus={() => prefetchJson(`/api/player/${encodeURIComponent(matchMvp.steamId)}`)}
                  className="group inline-flex items-center gap-2.5 rounded-full border border-[var(--rg-tier-gold)]/40 bg-[var(--rg-n-950)]/80 py-1.5 pr-3.5 pl-2 backdrop-blur-sm transition-[border-color,background-color,transform] duration-150 ease-out hover:border-[var(--rg-tier-gold)] hover:bg-[var(--rg-n-900)] active:scale-[0.98]"
                >
                  <AvatarWithBadge
                    src={matchMvp.avatar}
                    name={sanitizePlayerName(matchMvp.name, matchMvp.steamId)}
                    registered={matchMvp.registered}
                    size={28}
                  />
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--rg-tier-gold)]/15 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider text-[var(--rg-tier-gold)] uppercase">
                      <Crown size={11} aria-hidden="true" /> MVP
                    </span>
                    <span className="max-w-[130px] truncate text-xs font-bold text-white transition-colors duration-150 ease-out group-hover:text-accent">
                      {sanitizePlayerName(matchMvp.name, matchMvp.steamId)}
                    </span>
                    <span className="font-mono text-xs font-bold tabular-nums text-success">
                      {Number(matchMvp.rating).toFixed(2)}
                    </span>
                  </div>
                </Link>
              </Tooltip>
            )}
          </div>

          {/* Centerpiece Broadcast Scoreboard */}
          <div className="mt-6 rounded-2xl border border-white/12 bg-[var(--rg-n-950)]/65 px-4 py-6 backdrop-blur-md sm:px-8 sm:py-7">
            <div className="grid grid-cols-2 items-stretch gap-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:items-center lg:gap-6">
              {/* Team 1 */}
              <div className="flex min-w-0 flex-col-reverse items-center gap-3 rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)]/65 p-3 text-center lg:flex-row lg:justify-end lg:border-0 lg:bg-transparent lg:p-0 lg:text-right">
                <div className="flex flex-col items-center lg:items-end">
                  <div className="flex flex-wrap items-center gap-2">
                    {inTeam1 && (
                      <span className="rounded bg-accent px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none text-[var(--rg-on-accent)] uppercase">
                        YOUR TEAM
                      </span>
                    )}
                    {team1Won && (
                      <span className="inline-flex items-center gap-1 rounded border border-success/40 bg-success/15 px-2 py-0.5 font-mono text-[11px] font-bold leading-none text-success uppercase">
                        <Crown size={10} aria-hidden="true" /> WIN
                      </span>
                    )}
                    {team2Won && (
                      <span className="rounded border border-danger/35 bg-danger/10 px-2 py-0.5 font-mono text-[11px] font-bold leading-none text-danger uppercase">
                        LOSS
                      </span>
                    )}
                    {isDraw && (
                      <span className="rounded border border-white/15 bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] font-bold leading-none text-[var(--rg-text-2)] uppercase">
                        DRAW
                      </span>
                    )}
                  </div>
                  <p className={cn('mt-1.5 font-display text-lg font-bold tracking-wider uppercase sm:text-xl', inTeam1 ? 'text-accent' : 'text-white')}>
                    Team 1
                  </p>
                </div>
                <div
                  className={cn(
                    'flex h-14 w-full items-center justify-center rounded-xl border px-3 font-display text-4xl lg:w-auto font-black tabular-nums sm:h-20 sm:min-w-[5.5rem] sm:text-5xl',
                    team1Won
                      ? 'border-success/45 bg-success/12 text-success'
                      : team2Won
                        ? 'border-white/12 bg-[var(--rg-n-900)]/80 text-white/75'
                        : 'border-white/15 bg-[var(--rg-n-900)]/80 text-white'
                  )}
                  aria-label={`Team 1 score: ${score1 ?? 'unavailable'}`}
                >
                  {score1 ?? '—'}
                </div>
              </div>

              {/* Center divider + Map Title */}
              <div className="col-span-2 row-start-1 mb-2 flex flex-col items-center text-center lg:col-span-1 lg:col-start-2 lg:mb-0">
                <span className="font-mono text-[11px] font-bold tracking-[0.2em] text-muted uppercase">
                  FINAL SCORE
                </span>
                <h1 className="mt-1 font-display text-2xl font-black tracking-tight text-white uppercase sm:text-3xl">
                  {formatMap(stats.match.map)}
                </h1>
                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2 font-mono text-[11px] text-[var(--rg-text-2)] tabular-nums">
                  <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5">
                    {matchDurationMins > 0 ? durationStr : '—'}
                  </span>
                  <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5">
                    {stats.rounds.length || '—'} RDS
                  </span>
                  <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5">
                    {stats.players.length || '—'} PLAYERS
                  </span>
                </div>
              </div>

              {/* Team 2 */}
              <div className="flex min-w-0 flex-col-reverse items-center gap-3 rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)]/65 p-3 text-center lg:flex-row-reverse lg:justify-end lg:border-0 lg:bg-transparent lg:p-0 lg:text-left">
                <div className="flex flex-col items-center lg:items-start">
                  <div className="flex flex-wrap items-center gap-2">
                    {inTeam2 && (
                      <span className="rounded bg-accent px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none text-[var(--rg-on-accent)] uppercase">
                        YOUR TEAM
                      </span>
                    )}
                    {team2Won && (
                      <span className="inline-flex items-center gap-1 rounded border border-success/40 bg-success/15 px-2 py-0.5 font-mono text-[11px] font-bold leading-none text-success uppercase">
                        <Crown size={10} aria-hidden="true" /> WIN
                      </span>
                    )}
                    {team1Won && (
                      <span className="rounded border border-danger/35 bg-danger/10 px-2 py-0.5 font-mono text-[11px] font-bold leading-none text-danger uppercase">
                        LOSS
                      </span>
                    )}
                    {isDraw && (
                      <span className="rounded border border-white/15 bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] font-bold leading-none text-[var(--rg-text-2)] uppercase">
                        DRAW
                      </span>
                    )}
                  </div>
                  <p className={cn('mt-1.5 font-display text-lg font-bold tracking-wider uppercase sm:text-xl', inTeam2 ? 'text-accent' : 'text-white')}>
                    Team 2
                  </p>
                </div>
                <div
                  className={cn(
                    'flex h-14 w-full items-center justify-center rounded-xl border px-3 font-display text-4xl lg:w-auto font-black tabular-nums sm:h-20 sm:min-w-[5.5rem] sm:text-5xl',
                    team2Won
                      ? 'border-success/45 bg-success/12 text-success'
                      : team1Won
                        ? 'border-white/12 bg-[var(--rg-n-900)]/80 text-white/75'
                        : 'border-white/15 bg-[var(--rg-n-900)]/80 text-white'
                  )}
                  aria-label={`Team 2 score: ${score2 ?? 'unavailable'}`}
                >
                  {score2 ?? '—'}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4">
            <DataQuality evidence={stats.match.roundHistory?.reviewEvidenceByPlayer?.[activePlayerData?.steamId]} metrics={stats.match.roundHistory?.metricQuality} />
          </div>
        </div>

        {/* Bottom broadcast momentum strip */}
        {stats.rounds.length > 0 && (
          <div className="match-momentum flex h-1.5 gap-[2px] bg-[var(--rg-n-950)]/80" aria-hidden="true">
            {stats.rounds.map((r: any, i: number) => (
              <div
                key={i}
                className="h-full flex-1"
                style={{
                  backgroundColor: r.winnerGroup === 0 ? 'var(--rg-series-1)' : 'var(--rg-series-2)',
                  opacity: 0.85,
                }}
                title={`Round ${i + 1}`}
              />
            ))}
          </div>
        )}
      </header>

      {/* ── TABS NAV ── */}
      <nav aria-label="Match sections" className="match-section-nav border-b border-border bg-surface">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-8">
          <SectionTabs label="Match sections" value={activeTab} items={matchTabs.map(label=>({value:label.toUpperCase(),label}))}
            onChange={tab=>{
              const next=new URLSearchParams(section);
              if(tab==='OVERVIEW')next.delete('tab');else next.set('tab',tab.toLowerCase());
              if(tab!=='ROUNDS')next.delete('round');
              setSection(next,{state});
            }}/>
        </div>
      </nav>

      <div className="max-w-[1600px] mx-auto px-4 sm:px-8 mt-8 sm:mt-12">
        {stats.players.length === 0 && (
          <div className="mb-12 bg-accent/10 border border-accent/30 p-8 flex items-center gap-4">
            <AlertTriangle className="text-accent" size={32} />
            <div className="flex flex-col">
              <span className="text-xl font-display font-black text-white uppercase tracking-wider">{data?.incompleteTeams ? 'Team lineups unavailable' : 'Match statistics unavailable'}</span>
              <span className="text-[11px] font-mono text-muted uppercase tracking-[0.2em] mt-1 font-bold">
                {data?.incompleteTeams ? 'The score is available. The player lineups could not be confirmed.' : 'Player statistics will appear here when analysis is complete.'}
              </span>
            </div>
          </div>
        )}
        <AnimatePresence mode="wait" initial={false}>

          {/* ══════════════════════════════════════════════════════
              TAB: OVERVIEW
          ══════════════════════════════════════════════════════ */}
          {activeTab === 'OVERVIEW' && (
            <motion.div key="OVERVIEW" {...panelMotion} className="space-y-16">
              <div className="grid grid-cols-1 2xl:grid-cols-2 gap-6">
                <ScoreboardTable
                  teamName={inTeam1 ? 'YOUR TEAM · TEAM 1' : 'TEAM 1'}
                  players={stats.team1}
                  isWinner={stats.match.scoreTeam1 > stats.match.scoreTeam2}
                  selfSteamId={authSteamId}
                  highlightSteamId={currentSteamId}
                  isUserTeam={inTeam1}
                />
                <ScoreboardTable
                  teamName={inTeam2 ? 'YOUR TEAM · TEAM 2' : 'TEAM 2'}
                  players={stats.team2}
                  isWinner={stats.match.scoreTeam2 > stats.match.scoreTeam1}
                  isBravo
                  selfSteamId={authSteamId}
                  highlightSteamId={currentSteamId}
                  isUserTeam={inTeam2}
                />
              </div>

              {/* Team Comparison Telemetry Panel */}
              {stats.players.length > 0 && (
                <section
                  aria-label="Team comparison telemetry"
                  className="rated-glow-card rounded-2xl border border-white/10 bg-surface/90 p-5 sm:p-7"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
                    <div className="flex items-start gap-2">
                      <SectionHeader title="TEAM COMPARISON" sub="HEAD-TO-HEAD MATCH TELEMETRY" />
                      <div className="mt-0.5">
                        <InfoTip
                          size="sm"
                          label="About Team Comparison"
                          content="Head-to-head match totals and averages computed from parsed player telemetry. Team 1 is shown on the left and Team 2 on the right, with a ▲ indicator on the leading side."
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] font-bold tracking-wider uppercase">
                      <span className="inline-flex items-center gap-2 text-white">
                        <span
                          className="h-2.5 w-2.5 rounded-sm"
                          style={{ backgroundColor: 'var(--rg-series-1)' }}
                          aria-hidden="true"
                        />
                        {inTeam1 ? 'YOUR TEAM · TEAM 1' : 'TEAM 1'}
                      </span>
                      <span aria-hidden="true" className="text-[var(--rg-text-3)]">VS</span>
                      <span className="inline-flex items-center gap-2 text-white">
                        <span
                          className="h-2.5 w-2.5 rounded-sm"
                          style={{ backgroundColor: 'var(--rg-series-2)' }}
                          aria-hidden="true"
                        />
                        {inTeam2 ? 'YOUR TEAM · TEAM 2' : 'TEAM 2'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-x-10 gap-y-5 lg:grid-cols-2">
                    {stats.teamComparison.map((row) => {
                      const hasBoth = row.t1 != null && row.t2 != null;
                      const t1Leads = hasBoth && row.t1! > row.t2!;
                      const t2Leads = hasBoth && row.t2! > row.t1!;
                      const maxVal = Math.max(row.t1 ?? 0, row.t2 ?? 0);
                      const t1Pct =
                        row.t1 != null && maxVal > 0
                          ? Math.max(row.t1 > 0 ? 4 : 0, Math.round((row.t1 / maxVal) * 100))
                          : 0;
                      const t2Pct =
                        row.t2 != null && maxVal > 0
                          ? Math.max(row.t2 > 0 ? 4 : 0, Math.round((row.t2 / maxVal) * 100))
                          : 0;
                      const formatVal = (val: number | null) => (val == null ? '—' : `${val}${row.suffix}`);

                      return (
                        <div
                          key={row.key}
                          className="rounded-xl border border-white/[0.07] bg-[var(--rg-n-950)]/55 px-4 py-3"
                        >
                          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                            {/* Team 1 value */}
                            <div className="flex items-center justify-start gap-1.5 font-mono text-sm font-bold tabular-nums">
                              <span className={t1Leads ? 'text-white' : 'text-[var(--rg-text-2)]'}>
                                {formatVal(row.t1)}
                              </span>
                              {t1Leads && (
                                <span
                                  className="text-[11px] leading-none"
                                  style={{ color: 'var(--rg-series-1)' }}
                                  aria-label="Team 1 leads"
                                  title="Team 1 leads"
                                >
                                  ▲
                                </span>
                              )}
                            </div>

                            {/* Center metric label */}
                            <span className="text-center font-mono text-[11px] font-semibold tracking-wider text-[var(--rg-text-2)] uppercase">
                              {row.label}
                            </span>

                            {/* Team 2 value */}
                            <div className="flex items-center justify-end gap-1.5 font-mono text-sm font-bold tabular-nums">
                              {t2Leads && (
                                <span
                                  className="text-[11px] leading-none"
                                  style={{ color: 'var(--rg-series-2)' }}
                                  aria-label="Team 2 leads"
                                  title="Team 2 leads"
                                >
                                  ▲
                                </span>
                              )}
                              <span className={t2Leads ? 'text-white' : 'text-[var(--rg-text-2)]'}>
                                {formatVal(row.t2)}
                              </span>
                            </div>
                          </div>

                          {/* Center-mirrored proportional bars */}
                          <div
                            className="mt-2.5 grid grid-cols-2 items-center gap-[3px]"
                            aria-hidden="true"
                          >
                            <div className="flex h-2 justify-end overflow-hidden rounded-l-full bg-white/[0.06]">
                              <div
                                className="h-full rounded-l-full transition-[width] duration-300 ease-out"
                                style={{
                                  width: `${t1Pct}%`,
                                  backgroundColor: 'var(--rg-series-1)',
                                  opacity: t1Leads || !t2Leads ? 0.95 : 0.6,
                                }}
                              />
                            </div>
                            <div className="flex h-2 justify-start overflow-hidden rounded-r-full bg-white/[0.06]">
                              <div
                                className="h-full rounded-r-full transition-[width] duration-300 ease-out"
                                style={{
                                  width: `${t2Pct}%`,
                                  backgroundColor: 'var(--rg-series-2)',
                                  opacity: t2Leads || !t1Leads ? 0.95 : 0.6,
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Interactive Match Momentum & Key Swing Timeline + Match Summary */}
              {(stats.rounds.length > 0 || stats.killLog.length > 0) && (
                <div className={cn('grid grid-cols-1 gap-8', stats.rounds.length > 0 && 'lg:grid-cols-3')}>
                  {stats.rounds.length > 0 && (
                    <div className="lg:col-span-2">
                      <MomentumTimeline
                        rounds={stats.rounds}
                        killLog={stats.killLog}
                        clutches={stats.clutches}
                        players={stats.players}
                        team1Label={inTeam1 ? 'YOUR TEAM' : 'TEAM 1'}
                        team2Label={inTeam2 ? 'YOUR TEAM' : 'TEAM 2'}
                        onInspectRound={(roundNum) => selectRound(roundNum, true)}
                      />
                    </div>
                  )}

                  {/* Match summary */}
                  <div className="rated-glow-card rounded-xl border border-accent/25 bg-surface/85 p-5 sm:p-8 relative flex flex-col justify-between">
                    <SectionHeader title="MATCH SUMMARY" sub="KEY STATISTICS" />
                    <div className="space-y-3.5 mt-6">
                      {[
                        { label: 'Total Kills', val: stats.killLog.length },
                        { label: 'Total Rounds', val: stats.rounds.length },
                        { label: 'Clutches', val: stats.clutches.length },
                        { label: 'HS Kills', val: stats.killLog.filter((k: any) => k.headshot).length },
                        { label: 'Smoke Kills', val: stats.killLog.filter((k: any) => k.smoke).length },
                        { label: 'Wallbang Kills', val: stats.killLog.filter((k: any) => k.wallbang).length },
                      ].map(({ label, val }) => (
                        <div key={label} className="flex items-center justify-between border-b border-white/10 pb-2.5">
                          <span className="text-[11px] font-mono text-white/65 uppercase tracking-wider">{label}</span>
                          <span className="text-lg font-display font-black text-accent tabular-nums">{val}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* ══════════════════════════════════════════════════════
              TAB: ANALYSIS
          ══════════════════════════════════════════════════════ */}
          {activeTab === 'ANALYSIS' && (
            <motion.div key="ANALYSIS" {...panelMotion} className="match-analysis-content space-y-16">
              <Panel className="match-focus-panel flex flex-wrap items-center justify-between gap-4 p-5">
                <SectionHeader title="Player Focus" sub="Detailed match telemetry" />
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[11px] font-mono text-muted uppercase tracking-widest font-bold">Select player:</span>
                  <Selector label="Select player" isLabelHidden value={activePlayerData?.steamId || ''} onChange={setFocusedPlayer} size="lg" width={210}
                    options={stats.players.map(p=>({value:p.steamId,label:p.name}))}/>
                  {activePlayerData?.steamId && (
                    <ActionLink to={`/player/${activePlayerData.steamId}`} label="View profile" variant="secondary" endContent={<ArrowUpRight size={14}/>}/>
                  )}
                </div>
              </Panel>

              {/* AI Match Coach Panel */}
              {(() => {
                const activeReport = activePlayerData?.steamId ? coachReports[activePlayerData.steamId] : null;
                return (
                  <section aria-label="AI Match Coach" className="rated-glow-card rounded-xl border border-white/10 bg-surface/85 p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold tracking-wider text-accent uppercase">
                            AI Demo Coach
                          </span>
                          <BetaBadge />
                          <InfoTip
                            size="sm"
                            label="About AI Demo Coach"
                            content="Generates tactical takeaways from this match's parsed demo telemetry. Metrics and ratings are still being validated."
                          />
                          {activeReport && (
                            <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-[11px] text-white/75">
                              {activeReport.source === 'local-ai'
                                ? activeReport.model
                                  ? `Local AI (${activeReport.model})`
                                  : 'Local AI'
                                : activeReport.source === 'gemini'
                                  ? 'Gemini 2.5 Flash'
                                  : activeReport.source === 'ollama'
                                    ? `Ollama (${activeReport.model || 'Local'})`
                                    : 'Tactical Engine'}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1 text-lg font-bold text-white">
                          {activeReport ? activeReport.headline : `Analyze ${activePlayerData?.name || 'player'} in this demo`}
                        </h3>
                      </div>
                      <button
                        type="button"
                        disabled={coachLoading || !activePlayerData?.steamId}
                        onClick={() => activePlayerData?.steamId && void runAiCoach(activePlayerData.steamId)}
                        className="min-h-[44px] cursor-pointer rounded-xl bg-accent px-5 py-2.5 text-xs font-bold text-[var(--rg-on-accent)] transition-[background-color,transform,opacity] duration-150 ease-out hover:bg-white active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
                      >
                        {coachLoading ? 'Analyzing demo…' : activeReport ? 'Refresh analysis' : 'Analyze with AI'}
                      </button>
                    </div>

                    {coachError && (
                      <p className="mt-3 text-xs text-danger">{coachError}</p>
                    )}

                    {activeReport && (
                      <div className="mt-5 space-y-5 border-t border-white/10 pt-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <p className="max-w-3xl text-sm text-white/80">{activeReport.summary}</p>
                          <StatusBadge
                            label={activeReport.ratingVerdict}
                            color={activeReport.ratingVerdict === 'Carry' || activeReport.ratingVerdict === 'Solid' ? 'gold' : 'blue'}
                          />
                        </div>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                          <div className="rounded-lg border border-success/25 bg-success/5 p-4">
                            <span className="block font-mono text-[11px] font-bold tracking-wider text-success uppercase">
                              Strengths
                            </span>
                            <ul className="mt-2.5 space-y-2 text-xs text-white/85">
                              {(activeReport.strengths || []).map((item: string, idx: number) => (
                                <li key={idx} className="flex items-start gap-2">
                                  <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div className="rounded-lg border border-accent/25 bg-accent/5 p-4">
                            <span className="block font-mono text-[11px] font-bold tracking-wider text-accent uppercase">
                              Areas to Improve
                            </span>
                            <ul className="mt-2.5 space-y-2 text-xs text-white/85">
                              {(activeReport.improvements || []).map((item: string, idx: number) => (
                                <li key={idx} className="flex items-start gap-2">
                                  <Target size={14} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                        {Array.isArray(activeReport.keyRounds) && activeReport.keyRounds.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] font-semibold tracking-wider text-muted uppercase">
                              Key Rounds:
                            </span>
                            {activeReport.keyRounds
                              .map((kr) => ({ round: Math.round(Number(kr?.round)), note: kr?.note }))
                              .filter((kr) => Number.isFinite(kr.round) && kr.round >= 1)
                              .map((kr) => (
                                <button
                                  key={`${kr.round}-${kr.note}`}
                                  type="button"
                                  onClick={() => selectRound(kr.round, true)}
                                  title={`Jump to Round ${kr.round} in 2D Replay`}
                                  aria-label={`Jump to Round ${kr.round} in 2D Replay: ${kr.note}`}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--rg-border)] bg-[var(--rg-bg)]/70 px-2.5 py-1 font-mono text-[11px] text-[var(--rg-text)] transition-[border-color,color,transform] duration-150 ease-out hover:border-[var(--rg-accent)]/60 hover:text-[var(--rg-accent)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                                >
                                  <span>R{kr.round} · {kr.note}</span>
                                  <ArrowUpRight size={12} aria-hidden="true" />
                                </button>
                              ))}
                          </div>
                        )}
                        <WeeklyDrillsCard
                          drills={activeReport.weeklyDrills}
                          storageScope={activePlayerData?.steamId}
                        />
                      </div>
                    )}
                  </section>
                );
              })()}

              {/* Real telemetry cards */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-bold tracking-wider text-[var(--rg-text-2)] uppercase">
                    Aim &amp; Mechanics Telemetry
                  </span>
                  <BetaBadge />
                  <InfoTip
                    size="sm"
                    label="About Aim & Mechanics Telemetry"
                    content="Preaim, reaction time, and time to damage are estimated from demo tick telemetry and are still in Beta."
                  />
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
                  <TelemetryCard icon={Target} label="Aim Accuracy" value={Number(activePlayerData.accuracy) > 0 ? `${Number(activePlayerData.accuracy).toFixed(1)}%` : 'N/A'} sub="Shots Hit / Shots Fired" color="gold" />
                  <TelemetryCard icon={Zap} label="Time to Damage" value={Number(activePlayerData.avgTTD) > 0 ? `${Math.round(activePlayerData.avgTTD)}ms` : 'N/A'} sub="Estimated exposure to damage" color="gold" />
                  <TelemetryCard icon={Activity} label="Reaction Time" value={Number(activePlayerData.avgReaction) > 0 ? `${Math.round(activePlayerData.avgReaction)}ms` : 'N/A'} sub="Estimated exposure to shot" color="gold" />
                  <TelemetryCard icon={Crosshair} label="Preaim" value={activePlayerData.preaim != null && Number.isFinite(Number(activePlayerData.preaim)) ? `${Number(activePlayerData.preaim).toFixed(1)}°` : 'N/A'} sub="Angle before firing" color="gold" />
                </div>
              </div>

              <Suspense fallback={<div className="h-[340px] animate-pulse rounded-xl border border-white/10 bg-[var(--rg-surface)]" />}>
                <TacticalHeatmap
                  key={matchId}
                  mapName={stats.match.map}
                  killLog={stats.killLog || []}
                  playerId={activePlayerData.steamId}
                  playerName={activePlayerData.name}
                  players={stats.players}
                />
              </Suspense>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-12">
                <div className="xl:col-span-8 space-y-8">
                  <SectionHeader title="PERFORMANCE BY ROUND" sub="KILLS PER ROUND FOR SELECTED OPERATOR" />
                  <div className="h-48 flex items-end gap-1.5 rounded-xl bg-surface/85 border border-white/10 p-4">
                    {(stats.playerRoundKills[activePlayerData.steamId] || []).map((k: number, i: number) => {
                      const r = stats.rounds[i] || {};
                      const t1 = stats.team1.find((p: any) => p.steamId === activePlayerData.steamId);
                      const won = t1 ? r.winnerGroup === 0 : r.winnerGroup === 1;
                      return (
                        <div key={i} className="flex-1 h-full flex flex-col items-center justify-end gap-1 group">
                          <motion.div
                            initial={{ height: 0 }}
                            animate={{ height: k > 0 ? `${Math.max(14, (k / 5) * 100)}%` : '4px' }}
                            transition={{ delay: i * 0.02, duration: 0.4 }}
                            className={cn("w-full rounded-t-sm min-h-[4px]",
                              k === 0 ? 'bg-white/10' :
                              k >= 4 ? 'bg-accent shadow-[0_0_8px_var(--color-accent-glow)]' :
                              won ? 'bg-accent/70' : 'bg-blue-500/60'
                            )}
                            title={`Round ${i+1}: ${k}K`}
                          />
                          <span className="text-[11px] font-mono text-muted group-hover:text-white tabular-nums">{i+1}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Detailed telemetry table */}
                  <div className="rounded-xl border border-white/10 bg-surface/85 overflow-hidden">
                    <table className="w-full text-left font-mono text-xs border-collapse">
                      <thead>
                        <tr className="bg-white/[0.04] text-muted uppercase tracking-wider text-[11px]">
                          <th scope="col" className="p-4">METRIC</th>
                          <th scope="col" className="p-4 text-right font-bold">VALUE</th>
                          <th scope="col" className="p-4">STATUS</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {(() => {
                          const toFinite = (v: unknown): number | null => {
                            if (v == null || v === '') return null;
                            const n = Number(v);
                            return Number.isFinite(n) ? n : null;
                          };
                          const hsNum = toFinite(activePlayerData.hsPercent);
                          const kdNum = toFinite(activePlayerData.kd);
                          const adrNum = toFinite(activePlayerData.adr);
                          const kastNum = toFinite(activePlayerData.kast);
                          const reactionNum = toFinite(activePlayerData.avgReaction);
                          const smokeKills = toFinite(activePlayerData.smokeKills) ?? 0;
                          const wallbangKills = toFinite(activePlayerData.wallbangKills) ?? 0;
                          const multiKills =
                            (Number(activePlayerData.kills3) || 0) +
                            (Number(activePlayerData.kills4) || 0) +
                            (Number(activePlayerData.kills5) || 0);

                          return (
                            <>
                              <TelemetryRow
                                label="HEADSHOT PRECISION"
                                value={hsNum == null ? '—' : `${Math.round(hsNum)}%`}
                                rating={hsNum == null ? 'PARTIAL' : hsNum >= 55 ? 'ELITE' : hsNum >= 40 ? 'SOLID' : 'STABLE'}
                                title="Percentage of kills scored by headshot"
                              />
                              <TelemetryRow
                                label="K/D RATIO"
                                value={kdNum == null ? '—' : kdNum.toFixed(2)}
                                rating={kdNum == null ? 'PARTIAL' : kdNum >= 1.3 ? 'ELITE' : kdNum >= 1.0 ? 'SOLID' : 'STABLE'}
                                title="Total kills divided by total deaths"
                              />
                              <TelemetryRow
                                label="ADR"
                                value={adrNum == null ? '—' : Math.round(adrNum)}
                                rating={adrNum == null ? 'PARTIAL' : adrNum >= 90 ? 'ELITE' : adrNum >= 75 ? 'SOLID' : 'STABLE'}
                                title="Average Damage per Round (80+ is strong)"
                              />
                              <TelemetryRow
                                label="KAST"
                                value={kastNum == null ? '—' : `${Math.round(kastNum)}%`}
                                rating={kastNum == null ? 'PARTIAL' : kastNum >= 78 ? 'ELITE' : kastNum >= 68 ? 'SOLID' : 'STABLE'}
                                title="Rounds with a Kill, Assist, Survival, or Traded death (70%+ is strong)"
                              />
                              <TelemetryRow
                                label="REACTION TIME"
                                value={reactionNum != null && reactionNum > 0 ? `${Math.round(reactionNum)}ms` : 'N/A'}
                                rating={reactionNum != null && reactionNum > 0 ? 'BETA EST.' : 'N/A'}
                                title="Estimated time from enemy visibility to first shot (Beta)"
                              />
                              <TelemetryRow
                                label="SMOKE KILLS"
                                value={smokeKills}
                                rating={smokeKills >= 4 ? 'HIGH' : 'STABLE'}
                                color={smokeKills >= 4 ? 'text-accent' : ''}
                                title="Kills scored through active smoke grenades"
                              />
                              <TelemetryRow
                                label="WALLBANG KILLS"
                                value={wallbangKills}
                                rating={wallbangKills >= 4 ? 'HIGH' : 'STABLE'}
                                color={wallbangKills >= 4 ? 'text-accent' : ''}
                                title="Kills scored through penetrable surfaces"
                              />
                              <TelemetryRow
                                label="MULTI-KILLS (3K+)"
                                value={multiKills}
                                rating={multiKills >= 3 ? 'ELITE' : multiKills >= 1 ? 'SOLID' : 'STABLE'}
                                title="Rounds with 3, 4, or 5 kills"
                              />
                            </>
                          );
                        })()}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="xl:col-span-4 space-y-6">
                  {/* Rating card */}
                  <div className="rated-glow-card rounded-xl bg-accent/[0.06] p-10 border border-accent/25 flex flex-col items-center justify-center relative">
                    <CyberCorner position="top-right" size={20} />
                    <SectionHeader title="HLTV RATING" sub="MATCH PERFORMANCE" />
                    <div className={cn("text-8xl sm:text-9xl font-display font-black tabular-nums drop-shadow-[0_0_30px_var(--color-accent-glow)] mt-10 mb-6",
                      (activePlayerData.rating || 0) >= 1.2 ? 'text-accent' : (activePlayerData.rating || 0) >= 1.0 ? 'text-white' : 'text-danger/70'
                    )}>
                      {(activePlayerData.rating || 0).toFixed(2)}
                    </div>
                    <StatusBadge label={
                      (activePlayerData.rating || 0) >= 1.3 ? 'LEGENDARY' :
                      (activePlayerData.rating || 0) >= 1.1 ? 'SOLID_OPERATOR' :
                      (activePlayerData.rating || 0) >= 0.9 ? 'AVERAGE' : 'BELOW_AVG'
                    } color={(activePlayerData.rating || 0) >= 1.1 ? 'gold' : 'blue'} />
                  </div>

                  {/* Premier rating */}
                  {activePlayerData.premierRatingAfter > 0 && (
                    <div className="rated-glow-card rounded-xl bg-surface/85 border border-white/10 p-6 sm:p-7">
                      <span className="text-[11px] font-mono text-muted uppercase tracking-widest block mb-3">PREMIER RATING</span>
                      <div className="flex items-center gap-4">
                        <span className="text-3xl font-display font-black tabular-nums text-accent">{activePlayerData.premierRatingAfter.toLocaleString()}</span>
                      </div>
                    </div>
                  )}

                  {/* Opening duels */}
                  <div className="rated-glow-card rounded-xl bg-surface/85 border border-white/10 p-6 sm:p-7">
                    <div className="mb-5 flex items-center gap-1.5">
                      <span className="text-[11px] font-mono text-muted uppercase tracking-widest">OPENING DUELS</span>
                      <InfoTip size="xsm" label="About Opening Duels" content="First kill or first death of each round." />
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono text-white/70 uppercase">Entry Kills</span>
                      <span className="text-2xl font-display font-black tabular-nums text-accent">{stats.openingKills[activePlayerData.steamId] || 0}</span>
                    </div>
                    <div className="flex items-center justify-between mt-4">
                      <span className="text-[11px] font-mono text-white/70 uppercase">Entry Deaths</span>
                      <span className="text-2xl font-display font-black tabular-nums text-danger/85">{stats.openingDeaths[activePlayerData.steamId] || 0}</span>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* ══════════════════════════════════════════════════════
              TAB: ROUNDS
          ══════════════════════════════════════════════════════ */}
          {activeTab === 'ROUNDS' && (
            <motion.div key="ROUNDS" {...panelMotion} className="space-y-12">
              {stats.rounds.length > 0 && (
                <section aria-labelledby="round-timeline-title" className="rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-3 sm:p-5">
                  <h2 id="round-timeline-title" className="mb-3 text-lg font-bold normal-case">Round timeline</h2>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] gap-2" role="group" aria-labelledby="round-timeline-title">
                    {stats.rounds.map((r: any, i: number) => {
                      const team = r.winnerGroup === 0 || r.winnerGroup === 1 ? r.winnerGroup + 1 : null;
                      const score = r.scoreTeam1 != null && r.scoreTeam2 != null ? `${r.scoreTeam1}–${r.scoreTeam2}` : '—';
                      return (
                        <button key={i} type="button" aria-label={`Round ${i + 1}, ${team ? 'Team ' + team + ' won' : 'winner unavailable'}, score ${score}`}
                          aria-pressed={effectiveActiveRound === i + 1} onClick={() => selectRound(i + 1)}
                          className={cn(
                            'flex min-h-14 flex-col items-center justify-center rounded-lg border px-1 py-1.5 font-mono text-xs tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                            effectiveActiveRound === i + 1 ? 'border-accent bg-accent text-[var(--rg-on-accent)]' : 'border-[var(--rg-border)] bg-[var(--rg-bg)] text-[var(--rg-text)] hover:border-accent'
                          )}>
                          <span className="font-bold">R{i + 1} · {team ? 'T' + team : '—'}</span>
                          <span>{score}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {round ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <h2 className="font-sans text-xl font-semibold normal-case">Round {effectiveActiveRound}</h2>
                    <span className="text-sm tabular-nums text-white/75">{round.scoreTeam1 ?? '—'}–{round.scoreTeam2 ?? '—'}</span>
                    {roundWinnerLabel ? <span className="text-sm text-accent">{roundWinnerLabel}</span> : null}
                  </div>
                  <details open className="rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-3 sm:p-4">
                    <summary className="cursor-pointer rounded font-semibold focus-visible:outline-2 focus-visible:outline-accent">
                      Eliminations · {roundEvents.length}
                    </summary>
                    {roundEvents.length ? (
                      <ol className="mt-2 divide-y divide-[var(--rg-border)]">
                        {roundEvents.map((event, index) => (
                          <li key={index} className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-2 py-2 text-sm [overflow-wrap:anywhere]">
                            <span className="font-mono text-xs text-[var(--rg-text-2)]">{index + 1}.</span>
                            <span><strong>{event.killer}</strong> eliminated <strong>{event.victim}</strong>{event.weapon ? ` · ${event.weapon}` : ''}</span>
                          </li>
                        ))}
                      </ol>
                    ) : <p className="mt-2 text-sm text-[var(--rg-text-2)]">No elimination events were recorded for this round.</p>}
                  </details>
                  <Suspense fallback={<div className="h-[520px] animate-pulse rounded-xl border border-white/10 bg-[var(--rg-surface)]" />}>
                    <Replay2D
                      key={String(effectiveActiveRound)}
                      events={roundEvents}
                      frames={Array.isArray(round.frames) ? round.frames : undefined}
                      utility={Array.isArray(round.utility) ? round.utility : undefined}
                      playerNames={Object.fromEntries(
                        stats.players.map((p: any) => [String(p.steamId), sanitizePlayerName(p.name, p.steamId)])
                      )}
                      tickRate={Number(stats.match.tickRate) || 64}
                      mapName={stats.match.map}
                      matchId={matchId}
                      roundNumber={effectiveActiveRound}
                      totalRounds={stats.rounds.length}
                      scoreTeam1={round.scoreTeam1 ?? null}
                      scoreTeam2={round.scoreTeam2 ?? null}
                      winnerLabel={roundWinnerLabel}
                      winnerGroup={round.winnerGroup === 0 || round.winnerGroup === 1 ? round.winnerGroup : null}
                      clutch={roundClutch}
                      onShareFeedback={(message, tone) => toast.showToast({ message, tone })}
                    />
                  </Suspense>
                </div>
              ) : <p className="rounded-xl border border-border bg-surface p-6 text-sm text-white/70">Round data is unavailable for this match.</p>}
            </motion.div>
          )}

          {/* ══════════════════════════════════════════════════════
              TAB: PLAYERS
          ══════════════════════════════════════════════════════ */}
          {activeTab === 'PLAYERS' && (
            <motion.div key="PLAYERS" {...panelMotion} className="space-y-12">
              <div className="rated-glow-card rounded-xl border border-white/10 bg-surface/85 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="flex items-center gap-6 sm:gap-8">
                  <AvatarWithBadge src={activePlayerData.avatar} name={activePlayerData.name} size={96} />
                  <div className="flex flex-col">
                    <span className="text-3xl sm:text-5xl font-display font-black text-white tracking-tight uppercase mb-2">{activePlayerData.name}</span>
                    <div className="flex flex-wrap items-center gap-3">
                      <StatusBadge label={activePlayerData.registered ? 'Tracking active' : 'Public profile'} color="gold" />
                      <span className="text-[11px] font-mono text-white/55 uppercase tracking-widest">ID: {activePlayerData.steamId}</span>
                      {activePlayerData.premierRatingAfter > 0 && (
                        <span className="text-[11px] font-mono font-bold text-accent tabular-nums">PREMIER: {activePlayerData.premierRatingAfter.toLocaleString()}</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Selector label="Select player" isLabelHidden value={activePlayerData?.steamId || ''} onChange={setFocusedPlayer} size="lg" width={210}
                      options={stats.players.map(p=>({value:p.steamId,label:p.name}))}/>
                  {activePlayerData?.steamId && (
                    <ActionLink to={`/player/${activePlayerData.steamId}`} label="View profile" variant="secondary" endContent={<ArrowUpRight size={14}/>}/>
                  )}
                </div>
              </div>

              {/* Stats overview row */}
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
                {[
                  { label: 'K/D', val: (activePlayerData.kd || 0).toFixed(2), accent: (activePlayerData.kd || 0) >= 1.0, tip: 'Total kills divided by total deaths' },
                  { label: 'Kills', val: activePlayerData.kills || 0, accent: true, tip: 'Total enemy eliminations' },
                  { label: 'Deaths', val: activePlayerData.deaths || 0, accent: false, tip: 'Total deaths' },
                  { label: 'Assists', val: activePlayerData.assists || 0, accent: false, tip: 'Damage or flash assists' },
                  { label: 'ADR', val: activePlayerData.adr == null ? '—' : Math.round(activePlayerData.adr), accent: (activePlayerData.adr || 0) >= 85, tip: 'Average Damage per Round (80+ is strong)' },
                  { label: 'KAST', val: activePlayerData.kast == null ? '—' : `${Math.round(activePlayerData.kast)}%`, accent: (activePlayerData.kast || 0) >= 70, tip: 'Rounds with a Kill, Assist, Survival, or Traded death (70%+ is strong)' },
                  { label: 'Opening kills / deaths', val: `${activePlayerData.firstKills ?? '—'} / ${activePlayerData.firstDeaths ?? '—'}`, accent: false, tip: 'First kill vs. first death of a round' },
                  { label: 'Trade kills', val: activePlayerData.trades ?? '—', accent: false, tip: 'Kills scored shortly after a teammate died to the same opponent' },
                  { label: 'Deaths traded', val: activePlayerData.tradeDeaths ?? '—', accent: false, tip: 'Deaths that were avenged by a teammate shortly after' },
                  { label: 'Rating', val: (activePlayerData.rating || 0).toFixed(2), accent: (activePlayerData.rating || 0) >= 1.1, tip: 'Overall match impact rating (1.00 is average)' },
                ].map(({ label, val, accent, tip }) => (
                  <div key={label} className="rated-glow-card rounded-xl bg-surface/85 border border-white/10 p-5 text-center">
                    <span className="mb-2 inline-flex items-center justify-center gap-1 text-[11px] font-mono text-muted uppercase tracking-wider">
                      <span>{label}</span>
                      <InfoTip size="xsm" label={`About ${label}`} content={tip} />
                    </span>
                    <span className={cn("block text-2xl font-display font-black tabular-nums", accent ? 'text-accent' : 'text-white')}>{val}</span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-10 items-start">
                <div className="xl:col-span-4 space-y-6">
                  <SectionHeader title="HIT DISTRIBUTION" sub={activeWeapon ? `FILTERED: ${activeWeapon.toUpperCase()}` : 'ANATOMICAL IMPACT'} />
                  <div className="rated-glow-card rounded-xl cyber-corner cyber-corner-tl cyber-corner-br bg-surface/85 border border-white/10 p-4 sm:p-5 aspect-[3/5] relative">
                    <BodyOutline hitStats={(() => {
                      const base = activeWeapon
                        ? (activePlayerData.weaponStats?.[activeWeapon]?.hitStats || activePlayerData.weaponStats?.[`weapon_${activeWeapon}`]?.hitStats || {})
                        : (activePlayerData.hitStats || {});
                      return { head: base.head || 0, chest: base.chest || 0, stomach: base.stomach || 0, leftArm: base.leftArm || 0, rightArm: base.rightArm || 0, leftLeg: base.leftLeg || 0, rightLeg: base.rightLeg || 0, neck: base.neck || 0 };
                    })()} />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="rated-glow-card rounded-xl bg-surface/85 border border-white/10 p-5 text-center">
                      <span className="mb-1 inline-flex items-center justify-center gap-1 text-[11px] font-mono text-muted uppercase tracking-widest">
                        HS%
                        <InfoTip size="xsm" label="About HS%" content="Percentage of kills scored by headshot." />
                      </span>
                      <span className="block text-2xl font-display font-black text-accent tabular-nums">{(activePlayerData.hsPercent || 0).toFixed(1)}%</span>
                    </div>
                    <div className="rated-glow-card rounded-xl bg-surface/85 border border-white/10 p-5 text-center">
                      <span className="mb-1 inline-flex items-center justify-center gap-1 text-[11px] font-mono text-muted uppercase tracking-widest">
                        ACC%
                        <InfoTip size="xsm" label="About ACC%" content="Shots landed divided by shots fired." />
                      </span>
                      <span className="block text-2xl font-display font-black text-white tabular-nums">{(activePlayerData.accuracy || 0).toFixed(1)}%</span>
                    </div>
                  </div>
                </div>

                <div className="xl:col-span-8 space-y-10">
                  {/* Combat Impact */}
                  <div>
                    <SectionHeader title="COMBAT IMPACT" sub="DUELS & SPECIAL KILLS" />
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6">
                      {[
                        { label: 'Opening Kills', val: stats.openingKills[activePlayerData.steamId] || 0, tone: 'text-accent' },
                        { label: 'Opening Deaths', val: stats.openingDeaths[activePlayerData.steamId] || 0, tone: 'text-danger/85' },
                        { label: 'Smoke Kills', val: activePlayerData.smokeKills || 0, tone: 'text-white' },
                        { label: 'Wallbang Kills', val: activePlayerData.wallbangKills || 0, tone: 'text-white' },
                      ].map(({ label, val, tone }) => (
                        <div key={label} className="rated-glow-card rounded-xl bg-surface/85 border border-white/10 p-5 text-center">
                          <span className={cn("text-3xl font-display font-black tabular-nums", tone)}>{val}</span>
                          <span className="text-[11px] font-mono text-muted uppercase tracking-wider block mt-2">{label}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Clutches */}
                  <div>
                    <SectionHeader title="CLUTCH ANALYSIS" sub="CRITICAL ENGAGEMENT PERFORMANCE" />
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mt-6">
                      {[
                        { label: '1V1', key: 'clutch1v1', icon: User },
                        { label: '1V2', key: 'clutch1v2', icon: Users },
                        { label: '1V3', key: 'clutch1v3', icon: Zap },
                        { label: '1V4', key: 'clutch1v4', icon: Flame },
                        { label: '1V5', key: 'clutch1v5', icon: Award }
                      ].map((c) => {
                        const count = activePlayerData[c.key] || 0;
                        const details = stats.clutches?.filter((cd: any) => cd.steamId === activePlayerData.steamId && cd.situation === c.label.toLowerCase());
                        return (
                          <div key={c.label} className={cn("rated-glow-card rounded-xl border p-6 flex flex-col items-center transition-[background-color,border-color] duration-150 ease-out relative overflow-hidden", count > 0 ? 'bg-accent/[0.06] border-accent/30' : 'bg-surface/85 border-white/10')}>
                            <c.icon size={20} className={cn("mb-3", count > 0 ? 'text-accent' : 'text-white/40')} aria-hidden="true" />
                            <span className={cn("text-3xl font-display font-black tabular-nums mb-1.5", count > 0 ? 'text-white' : 'text-white/55')}>{count}</span>
                            <span className="text-[11px] font-mono text-muted uppercase tracking-[.2em] font-bold">{c.label}</span>
                            {count > 0 && details?.length > 0 && (
                              <div className="mt-4 w-full space-y-1.5">
                                {details.map((cd: any, idx: number) => (
                                  <div key={idx} className="flex items-center justify-between border-t border-white/10 pt-1.5">
                                    <span className="text-[11px] font-mono text-muted uppercase tabular-nums">R{cd.round}</span>
                                    <span className={cn("text-[11px] font-mono font-black", cd.won ? 'text-success' : 'text-danger')}>{cd.won ? 'WON' : 'LOST'}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Multi-kills */}
                  <div>
                    <SectionHeader title="MULTI-KILLS" sub="ROUND IMPACT" />
                    <div className="grid grid-cols-3 gap-4 mt-6">
                      {[
                        { label: '3K', val: activePlayerData.kills3 || 0, color: 'text-white' },
                        { label: '4K', val: activePlayerData.kills4 || 0, color: 'text-accent' },
                        { label: 'Ace (5K)', val: activePlayerData.kills5 || 0, color: 'text-accent' },
                      ].map(({ label, val, color }) => (
                        <div key={label} className="rated-glow-card rounded-xl bg-surface/85 border border-white/10 p-6 text-center">
                          <span className={cn("text-4xl font-display font-black tabular-nums", color)}>{val}</span>
                          <span className="text-[11px] font-mono text-muted uppercase tracking-wider block mt-2">{label} Rounds</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Weapon breakdown */}
                  <div>
                    <SectionHeader title="WEAPON PROTOCOLS" sub="CLICK TO FILTER HIT DISTRIBUTION" />
                    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4 mt-6">
                      {Object.entries(activePlayerData.weaponStats || {})
                        .filter(([, ws]: any) => ws.kills > 0 || ws.damage > 0)
                        .sort((a: any, b: any) => (b[1].kills || 0) - (a[1].kills || 0))
                        .slice(0, 10)
                        .map(([wName, wStats]: any) => {
                          const name = wName.replace('weapon_', '');
                          const hsP = wStats.kills > 0 ? Math.round((wStats.headshots / wStats.kills) * 100) : 0;
                          return (
                            <button
                              type="button"
                              key={name}
                              aria-pressed={activeWeapon === name}
                              onClick={() => setActiveWeapon(activeWeapon === name ? null : name)}
                              className={cn("rated-glow-card cursor-pointer rounded-xl border p-5 flex flex-col items-center transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97]", activeWeapon === name ? 'border-accent bg-accent/10' : 'bg-surface/85 border-white/10 hover:border-white/25')}
                            >
                              <span className="text-3xl font-display font-black text-white tabular-nums mb-1">{wStats.kills || 0}</span>
                              <span className="text-[11px] font-mono text-white/80 uppercase tracking-[.15em] font-bold">{name.toUpperCase()}</span>
                              <span className="text-[11px] font-mono text-accent mt-2 tabular-nums">{hsP}% HS</span>
                              <span className="text-[11px] font-mono text-muted mt-1 tabular-nums">{wStats.damage || 0} dmg</span>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* ══════════════════════════════════════════════════════
              TAB: WEAPONS
          ══════════════════════════════════════════════════════ */}
          {activeTab === 'WEAPONS' && (
            <motion.div key="WEAPONS" {...panelMotion} className="space-y-12">
              <SectionHeader title="WEAPON TELEMETRY" sub="FULL MUNITIONS DATA" />
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-12">
                <div className="xl:col-span-8 space-y-12">
                  {[
                    { label: 'Rifles', types: ['ak47', 'm4a1_silencer', 'm4a1', 'famas', 'galilar', 'aug', 'sg556'] },
                    { label: 'Snipers', types: ['awp', 'ssg08', 'scar20', 'g3sg1'] },
                    { label: 'Pistols', types: ['glock', 'usp_silencer', 'deagle', 'p2000', 'fiveseven', 'tec9', 'hkp2000', 'cz75a', 'revolver', 'p250'] },
                    { label: 'SMGs', types: ['mp9', 'mp7', 'mac10', 'ump45', 'p90', 'bizon', 'mp5sd'] },
                    { label: 'Other', types: ['world', 'knife', 'hegrenade', 'inferno', 'flashbang', 'smokegrenade', 'molotov', 'incgrenade', 'decoy', 'taser', 'nova', 'xm1014', 'mag7', 'sawedoff', 'm249', 'negev'] }
                  ].map(cat => {
                    const weapons = stats.weapons.filter(w => cat.types.includes(w.name.toLowerCase()));
                    if (weapons.length === 0) return null;
                    return (
                      <div key={cat.label} className="space-y-4">
                        <h3 className="text-[11px] font-mono text-muted uppercase tracking-[0.25em] font-black">{cat.label}</h3>
                        <div className="rounded-xl border border-white/10 bg-surface/85 overflow-hidden shadow-lg">
                          <table className="w-full text-left font-mono text-xs border-collapse">
                            <thead>
                              <tr className="border-b border-white/10 bg-white/[0.04] text-muted uppercase tracking-wider font-semibold text-[11px]">
                                <th scope="col" className="p-4">Weapon</th>
                                <th scope="col" className="p-4 text-center">Kills</th>
                                <th scope="col" className="p-4 text-center">Damage</th>
                                <th scope="col" className="p-4 text-center">HS%</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                              {weapons.map(w => (
                                <tr key={w.name} onClick={() => setActiveWeapon(activeWeapon === w.name ? null : w.name)}
                                  className={cn("hover:bg-accent/[0.06] transition-colors duration-150 ease-out cursor-pointer group", activeWeapon === w.name ? 'bg-accent/10 border-l-2 border-accent' : '')}>
                                  <td className="p-4 font-display font-black text-white uppercase group-hover:text-accent">{w.name}</td>
                                  <td className="p-4 text-center font-black text-sm text-white tabular-nums">{w.kills}</td>
                                  <td className="p-4 text-center font-bold text-white/75 tabular-nums">{(w.dmg || 0).toLocaleString()}</td>
                                  <td className="p-4 text-center font-black text-accent tabular-nums">{w.kills > 0 ? Math.round((w.hs / w.kills) * 100) : 0}%</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="xl:col-span-4 sticky top-32 space-y-12 h-fit">
                  <div className="rated-glow-card cyber-corner cyber-corner-tl cyber-corner-br bg-white/[0.02] border border-white/10 p-5 sm:p-6 relative">
                    <div className="mb-6 flex items-center justify-between gap-2">
                      <h3 className="text-[11px] font-mono text-accent uppercase tracking-[0.25em] font-black">
                        {activeWeapon ? `IMPACT [${activeWeapon.toUpperCase()}]` : "HIT DISTRIBUTION"}
                      </h3>
                      {activeWeapon && (
                        <button
                          type="button"
                          onClick={() => setActiveWeapon(null)}
                          className="cursor-pointer rounded border border-white/15 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-muted transition-[border-color,color] duration-150 ease-out hover:border-accent/50 hover:text-accent"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="aspect-[3/5] relative mb-4 max-w-[300px] mx-auto">
                      <BodyOutline hitStats={(() => {
                        if (activeWeapon) {
                          const wData = activePlayerData.weaponStats?.[activeWeapon] || activePlayerData.weaponStats?.[`weapon_${activeWeapon}`];
                          return wData?.hitStats || { head: 0, chest: 0, stomach: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0, neck: 0 };
                        }
                        return activePlayerData.hitStats || { head: 0, chest: 0, stomach: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0, neck: 0 };
                      })()} />
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* ══════════════════════════════════════════════════════
              TAB: DUELS
          ══════════════════════════════════════════════════════ */}
          {activeTab === 'DUELS' && (
            <motion.div key="DUELS" {...panelMotion} className="space-y-16">
              <SectionHeader title="DUEL MATRIX" sub="HEAD-TO-HEAD KILLS : DEATHS · TEAM 1 (ROWS) VS TEAM 2 (COLUMNS)" />

              <div className="overflow-x-auto border border-white/10 bg-black/60">
                <table className="w-full text-left text-[11px] font-mono border-collapse">
                  <thead>
                    <tr>
                      <th scope="col" className="p-6 bg-white/5 border-b border-r border-white/10 font-display font-black tracking-[0.2em] uppercase">OPERATOR \ TARGET</th>
                      {stats.team2.map((p: any) => (
                        <th scope="col" key={p.steamId} className="p-6 text-center border-b border-white/10 bg-blue-500/[0.03] min-w-[140px]">
                          <Link
                            to={`/player/${p.steamId}`}
                            className="group flex flex-col items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg"
                          >
                            <AvatarWithBadge src={p.avatar} name={p.name} registered={p.registered} size={40} />
                            <span className="text-white font-black uppercase text-[11px] truncate max-w-[110px] tracking-wider transition-colors duration-150 group-hover:text-accent">{p.name || 'ANON'}</span>
                          </Link>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {stats.team1.map((kp: any) => (
                      <tr key={kp.steamId} className="hover:bg-accent/[0.02] transition-colors duration-150 ease-out">
                        <td className="p-6 bg-accent/[0.05] border-r border-white/10">
                          <Link
                            to={`/player/${kp.steamId}`}
                            className="group flex items-center gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg"
                          >
                            <AvatarWithBadge src={kp.avatar} name={kp.name} registered={kp.registered} size={36} />
                            <span className="text-white font-black uppercase text-[11px] tracking-wider transition-colors duration-150 group-hover:text-accent">{kp.name}</span>
                          </Link>
                        </td>
                        {stats.team2.map((vp: any) => {
                          const kills = stats.duelMatrix[kp.steamId]?.[vp.steamId] || 0;
                          const deaths = stats.duelMatrix[vp.steamId]?.[kp.steamId] || 0;
                          return (
                            <td
                              key={vp.steamId}
                              aria-label={`${kp.name} ${kills} to ${deaths} ${vp.name}`}
                              className={cn("p-6 text-center border-white/10 transition-colors duration-150 ease-out",
                                kills > deaths ? 'bg-success/[0.04]' : kills < deaths ? 'bg-danger/[0.03]' : '')}
                            >
                              <Tooltip delay={100} content={`${kp.name} ${kills}–${deaths} ${vp.name}`}>
                                <span
                                  tabIndex={0}
                                  className={cn("inline-block rounded px-1 text-2xl font-display font-black tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                                    kills > deaths ? 'text-success' : kills < deaths ? 'text-danger/80' : 'text-muted')}
                                >
                                  {kills}:{deaths}
                                </span>
                              </Tooltip>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Opening duels summary */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                <div className="bg-white/[0.02] border border-white/5 p-10">
                  <SectionHeader title="TOP ENTRY FRAGGERS" sub="FIRST KILL OF ROUND" />
                  <div className="space-y-4 mt-8">
                    {stats.players
                      .filter((p: any) => (stats.openingKills[p.steamId] || 0) > 0)
                      .sort((a: any, b: any) => (stats.openingKills[b.steamId] || 0) - (stats.openingKills[a.steamId] || 0))
                      .slice(0, 5)
                      .map((p: any) => (
                        <Link
                          key={p.steamId}
                          to={`/player/${p.steamId}`}
                          className="group flex items-center justify-between p-4 border border-white/5 hover:border-accent/35 transition-colors duration-150 ease-out"
                        >
                          <div className="flex items-center gap-4">
                            <AvatarWithBadge src={p.avatar} name={p.name} registered={p.registered} size={32} />
                            <span className="text-[11px] font-display font-black uppercase text-white transition-colors duration-150 group-hover:text-accent">{p.name}</span>
                          </div>
                          <span className="text-xl font-display font-black text-accent tabular-nums">{stats.openingKills[p.steamId] || 0}</span>
                        </Link>
                      ))}
                  </div>
                </div>
                <div className="bg-white/[0.02] border border-white/5 p-10">
                  <SectionHeader title="MOST TRADED PLAYERS" sub="DIED FIRST IN ROUND" />
                  <div className="space-y-4 mt-8">
                    {stats.players
                      .filter((p: any) => (stats.openingDeaths[p.steamId] || 0) > 0)
                      .sort((a: any, b: any) => (stats.openingDeaths[b.steamId] || 0) - (stats.openingDeaths[a.steamId] || 0))
                      .slice(0, 5)
                      .map((p: any) => (
                        <Link
                          key={p.steamId}
                          to={`/player/${p.steamId}`}
                          className="group flex items-center justify-between p-4 border border-white/5 hover:border-danger/35 transition-colors duration-150 ease-out"
                        >
                          <div className="flex items-center gap-4">
                            <AvatarWithBadge src={p.avatar} name={p.name} registered={p.registered} size={32} />
                            <span className="text-[11px] font-display font-black uppercase text-white transition-colors duration-150 group-hover:text-accent">{p.name}</span>
                          </div>
                          <span className="text-xl font-display font-black text-danger/80 tabular-nums">{stats.openingDeaths[p.steamId] || 0}</span>
                        </Link>
                      ))}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

        </AnimatePresence>
      </div>
    </div>
  );
}
