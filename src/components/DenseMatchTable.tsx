import { Fragment, useMemo, useState } from 'react';
import { Table, TableHeader, TableHeaderCell, TableBody, TableRow, TableCell } from '@astryxdesign/core/Table';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Check, ChevronDown, Copy, Gamepad2, Loader2 } from 'lucide-react';
import { getMapThumbnail } from '../lib/mapImages';
import { getPremierBadge, getPremierColor, getFaceitIcon, getCompRankIcon, getWingmanRankIcon } from '../lib/ranks';
import { getRelativeTime, sanitizePlayerName } from '../lib/displayHelpers';
import { historyValue, sortMatchHistory, type HistorySort, canOpenMatch, mapName } from '../lib/matchHistory';
import type { PlayerMatch } from './MatchCard';
import MatchAceBadge from './MatchAceBadge';
import DataQuality from './DataQuality';
import {
  MemberIconBadge,
  RatedFlagsBadge,
  TrustScoreBadge,
  buildPartyColorMap,
  type PlayerFlag,
} from './PlayerSignals';

type DensePlayerMatch = PlayerMatch & {
  shareCode?: string | null;
  share_code?: string | null;
  faceitLevel?: number | null;
  faceitElo?: number | null;
  competitiveRank?: number | null;
};

interface ExpandedMatchPlayer {
  steamId: string;
  name: string;
  faceitNickname?: string | null;
  avatar?: string | null;
  registered?: boolean;
  memberSince?: string | null;
  premierRatingAfter?: number;
  premierRatingBefore?: number;
  faceitLevel?: number | null;
  faceitElo?: number | null;
  tr?: number | null;
  trSample?: number;
  kills: number;
  deaths: number;
  assists: number;
  kd?: number;
  teamGroup?: number | null;
  flags?: PlayerFlag[];
}

interface ExpandedMatchPayload {
  scoreTeam1: number;
  scoreTeam2: number;
  teamAlpha: ExpandedMatchPlayer[];
  teamBravo: ExpandedMatchPlayer[];
}

const headings: [HistorySort, string, string?][] = [
  ['map', 'Map'],
  ['score', 'Score'],
  ['mode', 'Mode'],
  ['rank', 'Rank'],
  ['kills', 'K / D / A'],
  ['difference', '+/−', 'Kills minus deaths'],
  ['firstKills', 'FK', 'Opening kills'],
  ['firstDeaths', 'FD', 'Opening deaths'],
  ['openingDifference', '+/−', 'Opening kills minus opening deaths'],
  ['adr', 'ADR'],
  ['ttd', 'TTD', 'Time to damage · experimental'],
  ['preaim', 'Preaim', 'Preaim angle · experimental'],
  ['date', 'Date'],
];

const signed = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? `${n > 0 ? '+' : ''}${n}` : '—');
const outcome = (r?: string) => (r === 'WIN' ? 'W' : r === 'LOSS' ? 'L' : r === 'TIE' ? 'D' : '—');

function ExpandedTeamTable({
  label,
  score,
  status,
  players,
  highlightSteamId,
}: {
  label: string;
  score: number;
  status: 'Win' | 'Lost' | 'Tie';
  players: ExpandedMatchPlayer[];
  highlightSteamId?: string;
}) {
  const partyColors = useMemo(() => buildPartyColorMap(players), [players]);
  const sorted = useMemo(
    () => [...players].sort((a, b) => Number(b.kills || 0) - Number(a.kills || 0)),
    [players]
  );

  return (
    <div className="overflow-hidden rounded-xl border border-white/10 bg-[var(--rg-surface)]/95">
      <div className="flex items-center gap-2.5 border-b border-white/10 bg-[var(--rg-n-950)]/70 px-3.5 py-2.5">
        <span
          className={`font-display text-lg font-black tabular-nums leading-none ${
            status === 'Win' ? 'text-[var(--rg-good)]' : status === 'Lost' ? 'text-[var(--rg-bad)]' : 'text-white'
          }`}
        >
          {score}
        </span>
        <span className="font-mono text-xs font-bold uppercase tracking-wider text-white">{label}</span>
        <span
          className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
            status === 'Win'
              ? 'bg-[var(--rg-good)]/15 text-[var(--rg-good)]'
              : status === 'Lost'
                ? 'bg-[var(--rg-bad)]/15 text-[var(--rg-bad)]'
                : 'bg-white/10 text-[var(--rg-text-2)]'
          }`}
        >
          {status}
        </span>
      </div>

      {/* CSS Grid layout inside horizontal scroll wrapper so 375px phones never clip columns */}
      <div className="overflow-x-auto">
      <div className="min-w-[440px] font-mono text-xs">
        <div className="grid grid-cols-[minmax(120px,1.5fr)_68px_42px_26px_26px_26px_34px_40px_38px] items-center gap-1 border-b border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
          <span>Player</span>
          <span className="text-center">Rank</span>
          <span className="text-center">TS</span>
          <span className="text-right">K</span>
          <span className="text-right">D</span>
          <span className="text-right">A</span>
          <span className="text-right">+/-</span>
          <span className="text-right">K/D</span>
          <span className="text-center">Flags</span>
        </div>

        <div className="divide-y divide-white/[0.06]">
          {sorted.map((p) => {
            const diff = Number(p.kills || 0) - Number(p.deaths || 0);
            const kd = p.deaths > 0 ? (p.kills / p.deaths).toFixed(2) : Number(p.kills || 0).toFixed(2);
            const isHighlighted = Boolean(highlightSteamId && p.steamId === highlightSteamId);
            const hasHighFlags = Array.isArray(p.flags) && p.flags.some((f) => f.severity === 'high');
            const partyBar = typeof p.teamGroup === 'number' ? partyColors.get(p.teamGroup) : undefined;
            const cleanName = sanitizePlayerName(
              typeof p.name === 'string'
                ? p.name.replace(/[\u034F\u115F\u1160\u17B4\u17B5\u180E\u205F\u3000\uFE00-\uFE0F]/g, '')
                : p.name,
              p.steamId
            );
            const premier = Number(p.premierRatingAfter || p.premierRatingBefore || 0);

            return (
              <div
                key={p.steamId}
                style={partyBar ? { boxShadow: `inset 3px 0 0 ${partyBar}` } : undefined}
                className={`grid grid-cols-[minmax(120px,1.5fr)_68px_42px_26px_26px_26px_34px_40px_38px] items-center gap-1 px-3 py-2 transition-colors duration-150 ${
                  hasHighFlags
                    ? 'bg-[var(--rg-bad)]/[0.07] hover:bg-[var(--rg-bad)]/[0.12]'
                    : isHighlighted
                      ? 'bg-[var(--rg-accent)]/[0.08] hover:bg-[var(--rg-accent)]/[0.13]'
                      : 'hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <Link
                    to={`/player/${p.steamId}`}
                    title={p.faceitNickname && p.faceitNickname.toLowerCase() !== cleanName.toLowerCase() ? `${cleanName} (FACEIT: ${p.faceitNickname})` : cleanName}
                    className="flex min-w-0 items-center gap-2 hover:text-[var(--rg-accent)]"
                  >
                    {p.avatar ? (
                      <img src={p.avatar} alt="" className="h-6 w-6 shrink-0 rounded border border-white/10 object-cover" loading="lazy" />
                    ) : (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-white/10 bg-white/[0.05] text-[11px] font-bold text-[var(--rg-text-3)]">
                        ?
                      </span>
                    )}
                    <span
                      className={`truncate font-sans text-xs font-semibold ${
                        isHighlighted ? 'text-[var(--rg-accent)]' : 'text-white'
                      }`}
                    >
                      {cleanName}
                    </span>
                  </Link>
                  {p.registered && <MemberIconBadge memberSince={p.memberSince} />}
                </div>

                <div className="flex items-center justify-center">
                  {Number(p.faceitLevel || 0) > 0 ? (
                    (() => {
                      const fLvl = Number(p.faceitLevel);
                      const fIcon = getFaceitIcon(fLvl);
                      return fIcon ? (
                        <img src={fIcon} alt={`FACEIT Level ${fLvl}`} title={`FACEIT Level ${fLvl}`} className="h-5 w-5" />
                      ) : (
                        <span className="rounded border border-[#ff5500]/40 bg-[#ff5500]/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#ff5500]">
                          L{fLvl}
                        </span>
                      );
                    })()
                  ) : premier > 100 ? (
                    <span className="relative inline-flex items-center justify-center">
                      <img src={getPremierBadge(premier)} alt={`Premier ${premier}`} className="h-5 w-auto" />
                      <span
                        className="absolute inset-0 flex items-center justify-center pl-2 font-display text-[11px] font-bold tabular-nums leading-none"
                        style={{ color: getPremierColor(premier) }}
                      >
                        {premier.toLocaleString('en-US')}
                      </span>
                    </span>
                  ) : (
                    <span className="text-[var(--rg-text-3)]">—</span>
                  )}
                </div>

                <div className="flex items-center justify-center">
                  <TrustScoreBadge
                    score={typeof p.tr === 'number' ? p.tr : null}
                    sampleCount={typeof p.trSample === 'number' ? p.trSample : undefined}
                  />
                </div>

                <span className="text-right font-bold text-white tabular-nums">{p.kills}</span>
                <span className="text-right text-[var(--rg-text-2)] tabular-nums">{p.deaths}</span>
                <span className="text-right text-[var(--rg-text-3)] tabular-nums">{p.assists}</span>
                <span
                  className={`text-right font-bold tabular-nums ${
                    diff > 0 ? 'text-[var(--rg-good)]' : diff < 0 ? 'text-[var(--rg-bad)]' : 'text-[var(--rg-text-3)]'
                  }`}
                >
                  {diff > 0 ? `+${diff}` : diff}
                </span>
                <span className="text-right font-semibold text-white tabular-nums">{kd}</span>
                <div className="flex items-center justify-center">
                  <RatedFlagsBadge flags={p.flags} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
      </div>
    </div>
  );
}

export default function DenseMatchTable({
  matches,
  from,
  playerSteamId,
}: {
  matches: DensePlayerMatch[];
  from: string;
  playerSteamId?: string;
}) {
  const [sort, setSort] = useState<{ key: HistorySort; direction: 'asc' | 'desc' }>({ key: 'date', direction: 'desc' });
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [matchCache, setMatchCache] = useState<Record<string, ExpandedMatchPayload>>({});
  const [loadingMatchId, setLoadingMatchId] = useState<string | null>(null);
  const [loadErrorId, setLoadErrorId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(25);

  const rows = useMemo(() => sortMatchHistory(matches, sort.key, sort.direction) as DensePlayerMatch[], [matches, sort]);
  const visibleRows = useMemo(() => rows.slice(0, visibleCount), [rows, visibleCount]);
  const remainingCount = Math.max(0, rows.length - visibleRows.length);
  const changeSort = (key: HistorySort) =>
    setSort((current) => ({ key, direction: current.key === key && current.direction === 'desc' ? 'asc' : 'desc' }));

  const copyShareCode = async (matchId: string, shareCode: string) => {
    try {
      await navigator.clipboard?.writeText(shareCode);
      setCopiedId(matchId);
      window.setTimeout(() => setCopiedId((current) => (current === matchId ? null : current)), 2000);
    } catch {
      // Clipboard API unavailable in non-secure contexts
    }
  };

  const toggleExpand = async (matchId: string, canOpen: boolean) => {
    if (!canOpen) return;
    if (expandedId === matchId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(matchId);
    setLoadErrorId(null);
    if (matchCache[matchId]) return;

    setLoadingMatchId(matchId);
    try {
      const resp = await fetch(`/api/matches/${encodeURIComponent(matchId)}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = await resp.json();
      const payload: ExpandedMatchPayload = {
        scoreTeam1: Number(json?.match?.scoreTeam1 ?? json?.match?.score_team1 ?? 0),
        scoreTeam2: Number(json?.match?.scoreTeam2 ?? json?.match?.score_team2 ?? 0),
        teamAlpha: Array.isArray(json?.team1) ? json.team1 : [],
        teamBravo: Array.isArray(json?.team2) ? json.team2 : [],
      };
      setMatchCache((prev) => ({ ...prev, [matchId]: payload }));
    } catch {
      setLoadErrorId(matchId);
    } finally {
      setLoadingMatchId((cur) => (cur === matchId ? null : cur));
    }
  };

  return (
    <section className="dense-match-history" aria-label="Match statistics">
      {/* Native mobile card list (< 768px) — zero horizontal scrolling, touch-friendly targets */}
      <div className="divide-y divide-white/10 md:hidden">
        {visibleRows.map((m) => {
          const open = canOpenMatch(m.id, m.status);
          const image = getMapThumbnail(m.map);
          const target = '/match/' + encodeURIComponent(m.id);
          const ready = !['SYNCING', 'ANALYSIS_UNAVAILABLE'].includes(m.status || '') && m.result !== 'TBD';
          const numeric = (value: unknown, digits = 0, suffix = '') =>
            ready && typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) + suffix : '—';
          const time = historyValue(m, 'date');
          const date = typeof time === 'number' ? new Date(time) : null;
          const modeLower = (m.gameMode || m.game_mode || '').toLowerCase();
          const premier =
            modeLower === 'premier' && Number(m.premierRating) > 100
              ? Number(m.premierRating)
              : null;
          const faceitLvl = modeLower === 'faceit' ? Number(m.faceitLevel || 0) : 0;
          const faceitElo = modeLower === 'faceit' ? Number(m.faceitElo || 0) : 0;
          const faceitIcon = faceitLvl > 0 ? getFaceitIcon(faceitLvl) : undefined;
          const shareCode = m.shareCode || m.share_code || null;
          const isCopied = copiedId === m.id;
          const state = { from, playerSteamId };
          const resultLower = m.result?.toLowerCase();
          const resultBadgeClass =
            resultLower === 'win'
              ? 'border-[var(--rg-good)]/35 bg-[var(--rg-good)]/12 text-[var(--rg-good)]'
              : resultLower === 'loss'
                ? 'border-[var(--rg-bad)]/35 bg-[var(--rg-bad)]/12 text-[var(--rg-bad)]'
                : 'border-white/15 bg-white/[0.05] text-[var(--rg-text-2)]';

          return (
            <article key={m.id} className="relative overflow-hidden bg-[var(--rg-surface)]/80 px-3.5 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  {image && (
                    <img
                      src={image}
                      alt=""
                      loading="lazy"
                      className="h-9 w-12 shrink-0 rounded-md border border-white/10 object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {open ? (
                        <Link
                          to={target}
                          state={state}
                          className="truncate font-display text-sm font-bold text-white hover:text-[var(--rg-accent)]"
                        >
                          {mapName(m.map)}
                        </Link>
                      ) : (
                        <span className="truncate font-display text-sm font-bold text-[var(--rg-text-2)]">
                          {mapName(m.map)}
                        </span>
                      )}
                      <MatchAceBadge count={m.multiKills?.k5} />
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[var(--rg-text-3)]">
                      <span className="capitalize">{m.gameMode || m.game_mode || '—'}</span>
                      <span>·</span>
                      <span>{date ? getRelativeTime(date) : '—'}</span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {premier && (
                    <span
                      className="font-mono text-[11px] font-bold tabular-nums"
                      style={{ color: getPremierColor(premier) }}
                    >
                      {premier.toLocaleString('en-US')}
                    </span>
                  )}
                  {!premier && (faceitIcon || faceitElo > 0) && (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#ff5500] tabular-nums">
                      {faceitIcon && <img src={faceitIcon} alt={`Level ${faceitLvl}`} className="h-4 w-4" />}
                      {faceitElo > 0 && <span>{faceitElo}</span>}
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-xs font-bold tabular-nums ${resultBadgeClass}`}
                  >
                    <span>{outcome(m.result)}</span>
                    <span>{m.score || '—'}</span>
                  </span>
                </div>
              </div>

              <div className="mt-2.5 grid grid-cols-4 gap-1.5 rounded-lg border border-white/[0.07] bg-[var(--rg-n-950)]/55 px-2.5 py-2 font-mono text-[11px] tabular-nums">
                <div>
                  <span className="block text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">K/D/A</span>
                  <span className="font-semibold text-white">
                    {ready ? `${numeric(m.kills)}/${numeric(m.deaths)}/${numeric(m.assists)}` : '—'}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">ADR</span>
                  <span className="font-semibold text-white">{numeric(m.adr, 1)}</span>
                </div>
                <div>
                  <span className="block text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">TTD</span>
                  <span className="font-semibold text-[var(--rg-text-2)]">{numeric(m.ttd, 0, 'ms')}</span>
                </div>
                <div>
                  <span className="block text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">Preaim</span>
                  <span className="font-semibold text-[var(--rg-text-2)]">{numeric(m.preaim, 1, '°')}</span>
                </div>
              </div>

              <div className="mt-2 flex items-center justify-between gap-2">
                <DataQuality compact evidence={m.reviewEvidence} metrics={m.metricQuality} />
                <div className="flex items-center gap-1.5">
                  {shareCode && (
                    <button
                      type="button"
                      onClick={() => void copyShareCode(m.id, shareCode)}
                      aria-label={isCopied ? 'Share code copied' : 'Copy share code'}
                      className="inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[var(--rg-text-2)] transition-colors duration-150 hover:text-[var(--rg-accent)]"
                    >
                      {isCopied ? <Check size={14} className="text-[var(--rg-good)]" /> : <Copy size={14} />}
                    </button>
                  )}
                  {open && (
                    <>
                      <Link
                        to={target + '?tab=rounds'}
                        state={state}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 font-mono text-[11px] font-semibold text-[var(--rg-text-2)] transition-colors duration-150 hover:text-white"
                      >
                        <Gamepad2 size={14} aria-hidden="true" />
                        <span>2D</span>
                      </Link>
                      <Link
                        to={target}
                        state={state}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--rg-accent)]/35 bg-[var(--rg-accent)]/12 px-3 font-mono text-[11px] font-bold text-[var(--rg-accent)] transition-colors duration-150 hover:bg-[var(--rg-accent)]/20"
                      >
                        <span>Match</span>
                        <ArrowUpRight size={14} aria-hidden="true" />
                      </Link>
                    </>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Desktop 14-column high-density table (>= 768px) */}
      <div className="hidden md:block">
      <Table density="compact" dividers="grid">
        <colgroup>
          {Array.from({ length: 14 }, (_, index) => (
            <col key={index} />
          ))}
        </colgroup>
        <TableHeader>
          <TableRow>
            {headings.map(([key, label, help]) => (
              <TableHeaderCell
                key={key}
                aria-sort={sort.key === key ? (sort.direction === 'desc' ? 'descending' : 'ascending') : 'none'}
              >
                <button
                  type="button"
                  className="history-sort"
                  onClick={() => changeSort(key)}
                  title={help || `Sort by ${label}`}
                >
                  {label}
                  <ChevronDown
                    size={11}
                    aria-hidden="true"
                    className={sort.key === key && sort.direction === 'asc' ? 'history-sort-up' : ''}
                  />
                </button>
              </TableHeaderCell>
            ))}
            <TableHeaderCell>Actions</TableHeaderCell>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visibleRows.map((m) => {
            const open = canOpenMatch(m.id, m.status);
            const image = getMapThumbnail(m.map);
            const target = '/match/' + encodeURIComponent(m.id);
            const ready = !['SYNCING', 'ANALYSIS_UNAVAILABLE'].includes(m.status || '') && m.result !== 'TBD';
            const numeric = (value: unknown, digits = 0, suffix = '') =>
              ready && typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) + suffix : '—';
            const diff = ready ? historyValue(m, 'difference') : null;
            const opening = ready ? historyValue(m, 'openingDifference') : null;
            const time = historyValue(m, 'date');
            const date = typeof time === 'number' ? new Date(time) : null;
            const modeLower = (m.gameMode || m.game_mode || '').toLowerCase();
            const premier =
              modeLower === 'premier' && Number(m.premierRating) > 100
                ? Number(m.premierRating)
                : null;
            const faceitLvl = modeLower === 'faceit' ? Number(m.faceitLevel || 0) : 0;
            const faceitElo = modeLower === 'faceit' ? Number(m.faceitElo || 0) : 0;
            const faceitIcon = faceitLvl > 0 ? getFaceitIcon(faceitLvl) : undefined;
            const compRank = (modeLower === 'competitive' || modeLower === 'wingman') && Number(m.competitiveRank) > 0
              ? Number(m.competitiveRank)
              : 0;
            const compIcon = compRank > 0
              ? (modeLower === 'wingman' ? getWingmanRankIcon(compRank) : getCompRankIcon(compRank))
              : undefined;
            const shareCode = m.shareCode || m.share_code || null;
            const isCopied = copiedId === m.id;
            const isExpanded = expandedId === m.id;
            const cached = matchCache[m.id];
            const state = { from, playerSteamId };
            const mapContent = (
              <>
                {image && <img className="history-map-art" src={image} alt="" loading="lazy" />}
                <Text type="label">{mapName(m.map)}</Text>
                <MatchAceBadge count={m.multiKills?.k5} />
              </>
            );

            const alphaScore = cached?.scoreTeam1 ?? 0;
            const bravoScore = cached?.scoreTeam2 ?? 0;
            const alphaStatus: 'Win' | 'Lost' | 'Tie' =
              alphaScore > bravoScore ? 'Win' : alphaScore < bravoScore ? 'Lost' : 'Tie';
            const bravoStatus: 'Win' | 'Lost' | 'Tie' =
              bravoScore > alphaScore ? 'Win' : bravoScore < alphaScore ? 'Lost' : 'Tie';

            return (
              <Fragment key={m.id}>
                <TableRow
                  data-result={m.result?.toLowerCase()}
                  className={open ? 'cursor-pointer' : undefined}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('a, button')) return;
                    void toggleExpand(m.id, open);
                  }}
                >
                  <TableCell className="history-map-cell">
                    {open ? (
                      <button
                        type="button"
                        onClick={() => void toggleExpand(m.id, open)}
                        aria-expanded={isExpanded}
                        className="history-map-link w-full cursor-pointer text-left"
                      >
                        {mapContent}
                      </button>
                    ) : (
                      <HStack className="history-map-link">{mapContent}</HStack>
                    )}
                  </TableCell>
                  <TableCell>
                    <HStack gap={1} align="center" className={`history-score history-score-${m.result?.toLowerCase()}`}>
                      <Text type="code" className="history-outcome">
                        {outcome(m.result)}
                      </Text>
                      <Text type="code" hasTabularNumbers>
                        {m.score || '—'}
                      </Text>
                    </HStack>
                  </TableCell>
                  <TableCell>
                    <Text type="supporting" className="capitalize">
                      {m.gameMode || m.game_mode || '—'}
                    </Text>
                  </TableCell>
                  <TableCell>
                    {premier ? (
                      <HStack className="history-premier" style={{ color: getPremierColor(premier) }}>
                        <img src={getPremierBadge(premier)} alt="" />
                        <Text type="code" color="inherit" hasTabularNumbers>
                          {premier.toLocaleString('en-US')}
                        </Text>
                      </HStack>
                    ) : faceitIcon || faceitElo > 0 ? (
                      <HStack gap={1.5} align="center">
                        {faceitIcon && <img src={faceitIcon} alt={`FACEIT Level ${faceitLvl}`} className="h-5 w-5 shrink-0" />}
                        {faceitElo > 0 && (
                          <Text type="code" hasTabularNumbers className="text-xs font-semibold text-[#ff5500]">
                            {faceitElo}
                          </Text>
                        )}
                      </HStack>
                    ) : compIcon ? (
                      <img src={compIcon} alt={`Rank ${compRank}`} className="h-5 w-auto" />
                    ) : (
                      <Text type="supporting">—</Text>
                    )}
                  </TableCell>
                  <TableCell>
                    <Text type="code" hasTabularNumbers>
                      {ready ? `${numeric(m.kills)} / ${numeric(m.deaths)} / ${numeric(m.assists)}` : '—'}
                    </Text>
                  </TableCell>
                  <TableCell
                    className={
                      typeof diff === 'number' && diff > 0
                        ? 'history-positive'
                        : typeof diff === 'number' && diff < 0
                          ? 'history-negative'
                          : ''
                    }
                  >
                    {signed(diff)}
                  </TableCell>
                  <TableCell>{numeric(m.firstKills)}</TableCell>
                  <TableCell>{numeric(m.firstDeaths)}</TableCell>
                  <TableCell
                    className={
                      typeof opening === 'number' && opening > 0
                        ? 'history-positive'
                        : typeof opening === 'number' && opening < 0
                          ? 'history-negative'
                          : ''
                    }
                  >
                    {signed(opening)}
                  </TableCell>
                  <TableCell>{numeric(m.adr, 1)}</TableCell>
                  <TableCell>{numeric(m.ttd, 0, 'ms')}</TableCell>
                  <TableCell>{numeric(m.preaim, 1, '°')}</TableCell>
                  <TableCell>
                    {date ? (
                      <time dateTime={date.toISOString()} title={date.toLocaleString()}>
                        {getRelativeTime(date)}
                      </time>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell>
                    <HStack gap={1} align="center" justify="center">
                      <DataQuality compact evidence={m.reviewEvidence} metrics={m.metricQuality} />
                      {shareCode && (
                        <Tooltip content={isCopied ? 'Share code copied' : 'Copy share code'}>
                          <button
                            type="button"
                            onClick={() => void copyShareCode(m.id, shareCode)}
                            aria-label={
                              isCopied
                                ? `Share code copied for ${mapName(m.map)}`
                                : `Copy share code for ${mapName(m.map)}`
                            }
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-[var(--rg-text-2)] transition-colors duration-150 ease-out hover:bg-white/10 hover:text-[var(--rg-accent)] focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                          >
                            {isCopied ? (
                              <Check size={14} className="text-[var(--rg-good)]" aria-hidden="true" />
                            ) : (
                              <Copy size={14} aria-hidden="true" />
                            )}
                          </button>
                        </Tooltip>
                      )}
                      {open && (
                        <>
                          <Tooltip content="2D Replay">
                            <Link
                              to={target + '?tab=rounds'}
                              state={state}
                              aria-label={`Replay ${mapName(m.map)} match`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--rg-text-2)] transition-colors duration-150 ease-out hover:bg-white/10 hover:text-[var(--rg-accent)] focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                            >
                              <Gamepad2 size={15} aria-hidden="true" />
                            </Link>
                          </Tooltip>
                          <Tooltip content="Open match">
                            <Link
                              to={target}
                              state={state}
                              aria-label={`Open ${mapName(m.map)} match`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--rg-text-2)] transition-colors duration-150 ease-out hover:bg-white/10 hover:text-[var(--rg-accent)] focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                            >
                              <ArrowUpRight size={15} aria-hidden="true" />
                            </Link>
                          </Tooltip>
                        </>
                      )}
                    </HStack>
                  </TableCell>
                </TableRow>

                {isExpanded && (
                  <tr className="bg-[var(--rg-n-950)]/85">
                    <td colSpan={14} className="p-3 sm:p-4">
                      {loadingMatchId === m.id && !cached ? (
                        <div className="flex items-center justify-center gap-2 py-8 font-mono text-xs text-[var(--rg-text-2)]">
                          <Loader2 size={15} className="animate-spin text-[var(--rg-accent)]" aria-hidden="true" />
                          Loading match scoreboard…
                        </div>
                      ) : loadErrorId === m.id ? (
                        <div className="py-6 text-center font-mono text-xs text-[var(--rg-bad)]">
                          Could not load scoreboard for this match.
                        </div>
                      ) : cached ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                            <ExpandedTeamTable
                              label="TEAM A"
                              score={alphaScore}
                              status={alphaStatus}
                              players={cached.teamAlpha}
                              highlightSteamId={playerSteamId}
                            />
                            <ExpandedTeamTable
                              label="TEAM B"
                              score={bravoScore}
                              status={bravoStatus}
                              players={cached.teamBravo}
                              highlightSteamId={playerSteamId}
                            />
                          </div>
                          <Link
                            to={target}
                            state={state}
                            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] py-2.5 font-sans text-xs font-semibold text-[var(--rg-text-2)] transition-colors duration-150 hover:border-[var(--rg-accent)]/40 hover:bg-[var(--rg-accent)]/10 hover:text-white"
                          >
                            View Full Match Details <ArrowRight size={14} aria-hidden="true" />
                          </Link>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
      </div>
      {remainingCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[var(--rg-n-950)]/40 px-4 py-3">
          <span className="font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
            Showing {visibleRows.length} of {rows.length} matches
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + 25)}
              className="cursor-pointer rounded-lg border border-[var(--rg-accent)]/40 bg-[var(--rg-accent)]/12 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-accent)] transition-colors duration-150 hover:bg-[var(--rg-accent)]/20 focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
            >
              Show {Math.min(25, remainingCount)} more
            </button>
            {remainingCount > 25 && (
              <button
                type="button"
                onClick={() => setVisibleCount(rows.length)}
                className="cursor-pointer rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-2)] transition-colors duration-150 hover:border-white/25 hover:text-white focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
              >
                Show all ({rows.length})
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
