import React, { useId, useMemo, useState } from 'react';
import { ArrowUpRight, Flame, Shield, Sparkles, Swords, Trophy, Zap } from 'lucide-react';
import { InfoTip } from '@astryxdesign/core/InfoTip';
import { SectionHeader } from '../Tactical';
import { sanitizePlayerName } from './ScoreboardTable';
import { cn } from '../../lib/utils';

export interface MomentumKillEvent {
  round?: number;
  tick?: number;
  killerSid?: string;
  killer_sid?: string;
  victimSid?: string;
  victim_sid?: string;
  killerName?: string;
  killer_name?: string;
  weapon?: string;
  headshot?: boolean;
  wallbang?: boolean;
  smoke?: boolean;
  killerTeam?: number;
  killer_team?: number;
  victimTeam?: number;
  victim_team?: number;
  isFirstKill?: boolean;
}

export interface MomentumUtilityEvent {
  tick?: number;
  type?: string;
}

export interface MomentumRound {
  winnerGroup: number;
  winningTeam?: number; // 2 = T, 3 = CT
  scoreTeam1?: number;
  scoreTeam2?: number;
  kills?: MomentumKillEvent[];
  utility?: MomentumUtilityEvent[];
}

export interface MomentumClutch {
  round: number;
  steamId: string;
  situation: string;
  won: boolean;
  survived?: boolean;
  kills?: number;
}

export interface MomentumPlayer {
  steamId: string;
  name?: string | null;
}

export type SwingType = 'clutch' | 'ace' | '4k' | 'streak-breaker' | 'pistol';

interface EnrichedRound {
  roundNum: number;
  winnerGroup: 0 | 1;
  winningSide: 'CT' | 'T' | null;
  score1: number;
  score2: number;
  diff: number; // score1 - score2
  killCount: number;
  swingType: SwingType | null;
  swingBadges: Array<{ type: SwingType; label: string }>;
  highlightPlayer: string | null;
  highlightDetail: string | null;
  openingKiller: string | null;
  objectiveNote: string | null;
  streakBroken: number;
  impactWeight: number;
}

export interface MomentumTimelineProps {
  rounds: MomentumRound[];
  killLog?: MomentumKillEvent[];
  clutches?: MomentumClutch[];
  players?: MomentumPlayer[];
  team1Label: string;
  team2Label: string;
  onInspectRound?: (roundNumber: number) => void;
}

const CHART_WIDTH = 860;
const CHART_HEIGHT = 224;
const PAD_LEFT = 42;
const PAD_RIGHT = 20;
const PAD_TOP = 28;
const PAD_BOTTOM = 28;

const SWING_META: Record<
  SwingType,
  {
    shortLabel: string;
    colorVar: string;
    softBg: string;
  }
> = {
  clutch: {
    shortLabel: 'Clutch',
    colorVar: 'var(--rg-accent)',
    softBg: 'color-mix(in srgb, var(--rg-accent) 14%, transparent)',
  },
  ace: {
    shortLabel: 'Ace 5K',
    colorVar: 'var(--rg-accent)',
    softBg: 'color-mix(in srgb, var(--rg-accent) 14%, transparent)',
  },
  '4k': {
    shortLabel: '4K',
    colorVar: 'var(--rg-series-5)',
    softBg: 'color-mix(in srgb, var(--rg-series-5) 14%, transparent)',
  },
  'streak-breaker': {
    shortLabel: 'Streak Breaker',
    colorVar: 'var(--rg-warn)',
    softBg: 'var(--rg-warn-soft)',
  },
  pistol: {
    shortLabel: 'Pistol',
    colorVar: 'var(--rg-text-2)',
    softBg: 'color-mix(in srgb, var(--rg-n-300) 12%, transparent)',
  },
};

function isEnemyKill(k: MomentumKillEvent): boolean {
  const ksid = String(k.killerSid ?? k.killer_sid ?? '');
  const vsid = String(k.victimSid ?? k.victim_sid ?? '');
  if (!ksid || !vsid || ksid === vsid) return false;
  const kt = Number(k.killerTeam ?? k.killer_team);
  const vt = Number(k.victimTeam ?? k.victim_team);
  if (Number.isFinite(kt) && Number.isFinite(vt) && kt > 0 && vt > 0 && kt === vt) {
    return false;
  }
  return true;
}

export default function MomentumTimeline({
  rounds,
  killLog = [],
  clutches = [],
  players = [],
  team1Label,
  team2Label,
  onInspectRound,
}: MomentumTimelineProps) {
  const uid = useId().replace(/:/g, '');
  const [hoveredRound, setHoveredRound] = useState<number | null>(null);
  const [pinnedRound, setPinnedRound] = useState<number | null>(null);

  const playerNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of players) {
      if (p.steamId) {
        map.set(String(p.steamId), sanitizePlayerName(p.name, p.steamId));
      }
    }
    return map;
  }, [players]);

  const { enriched, maxAbsDiff, halftimeScore, biggestLead, longestStreak, swingCount, defaultRound } =
    useMemo(() => {
      if (!Array.isArray(rounds) || rounds.length === 0) {
        return {
          enriched: [] as EnrichedRound[],
          maxAbsDiff: 4,
          halftimeScore: null as { t1: number; t2: number } | null,
          biggestLead: { team: 0 as 0 | 1 | null, lead: 0 },
          longestStreak: { team: 0 as 0 | 1 | null, length: 0 },
          swingCount: 0,
          defaultRound: 1,
        };
      }

      const zeroBasedKills = killLog.some((e) => Number(e.round) === 0);
      const zeroBasedClutches = clutches.some((c) => Number(c.round) === 0);

      let runningT1 = 0;
      let runningT2 = 0;
      let prevWinner: 0 | 1 | null = null;
      let currentStreak = 0;
      let bestStreakLen = 0;
      let bestStreakTeam: 0 | 1 | null = null;
      let maxDiffVal = 0;
      let maxDiffTeam: 0 | 1 | null = null;

      const list: EnrichedRound[] = rounds.map((r, idx) => {
        const roundNum = idx + 1;
        const winnerGroup: 0 | 1 = r.winnerGroup === 1 ? 1 : 0;

        if (winnerGroup === 0) runningT1 += 1;
        else runningT2 += 1;

        const score1 =
          typeof r.scoreTeam1 === 'number' && Number.isFinite(r.scoreTeam1)
            ? r.scoreTeam1
            : runningT1;
        const score2 =
          typeof r.scoreTeam2 === 'number' && Number.isFinite(r.scoreTeam2)
            ? r.scoreTeam2
            : runningT2;
        const diff = score1 - score2;

        if (Math.abs(diff) > maxDiffVal) {
          maxDiffVal = Math.abs(diff);
          maxDiffTeam = diff > 0 ? 0 : diff < 0 ? 1 : null;
        }

        let streakBroken = 0;
        if (prevWinner === winnerGroup) {
          currentStreak += 1;
        } else {
          if (prevWinner !== null && currentStreak >= 3) {
            streakBroken = currentStreak;
          }
          prevWinner = winnerGroup;
          currentStreak = 1;
        }
        if (currentStreak > bestStreakLen) {
          bestStreakLen = currentStreak;
          bestStreakTeam = winnerGroup;
        }

        const winningSide: 'CT' | 'T' | null =
          r.winningTeam === 3 ? 'CT' : r.winningTeam === 2 ? 'T' : null;

        // Gather real enemy kills for this round
        const rawKills =
          Array.isArray(r.kills) && r.kills.length > 0
            ? r.kills
            : killLog.filter(
                (k) => Number(k.round) === (zeroBasedKills ? idx : roundNum)
              );
        const enemyKills = rawKills.filter(isEnemyKill);

        // Count kills per player in this round
        const killsByPlayer = new Map<string, { count: number; fallbackName?: string }>();
        for (const k of enemyKills) {
          const sid = String(k.killerSid ?? k.killer_sid ?? '');
          if (!sid) continue;
          const prev = killsByPlayer.get(sid);
          const fallbackName = k.killerName ?? k.killer_name;
          killsByPlayer.set(sid, {
            count: (prev?.count ?? 0) + 1,
            fallbackName: prev?.fallbackName || fallbackName,
          });
        }

        let topFraggerSid: string | null = null;
        let topFraggerKills = 0;
        let topFraggerFallback: string | undefined;
        for (const [sid, info] of killsByPlayer.entries()) {
          if (info.count > topFraggerKills) {
            topFraggerKills = info.count;
            topFraggerSid = sid;
            topFraggerFallback = info.fallbackName;
          }
        }

        const resolveName = (sid: string | null, fallback?: string): string | null => {
          if (!sid) return fallback || null;
          return playerNameMap.get(sid) || fallback || sanitizePlayerName(null, sid);
        };

        // Opening kill
        const sortedKills = [...enemyKills].sort(
          (a, b) => (Number(a.tick) || 0) - (Number(b.tick) || 0)
        );
        const firstKill = sortedKills[0];
        const openingKiller = firstKill
          ? resolveName(
              String(firstKill.killerSid ?? firstKill.killer_sid ?? ''),
              firstKill.killerName ?? firstKill.killer_name
            )
          : null;

        // Objective outcome from utility telemetry if present
        let objectiveNote: string | null = null;
        if (Array.isArray(r.utility) && r.utility.length > 0) {
          if (r.utility.some((u) => u.type === 'defuse')) objectiveNote = 'Bomb Defused';
          else if (r.utility.some((u) => u.type === 'explode')) objectiveNote = 'Bomb Detonated';
          else if (r.utility.some((u) => u.type === 'plant')) objectiveNote = 'Bomb Planted';
        }

        // Clutches won in this round
        const roundClutch = clutches.find(
          (c) => c.won && Number(c.round) === (zeroBasedClutches ? idx : roundNum)
        );

        const swingBadges: Array<{ type: SwingType; label: string }> = [];
        let primarySwing: SwingType | null = null;
        let highlightPlayer: string | null = null;
        let highlightDetail: string | null = null;
        let impactWeight = 0;

        if (roundClutch) {
          const clutchName = resolveName(String(roundClutch.steamId));
          const sit = String(roundClutch.situation || '1v1').toUpperCase();
          swingBadges.push({ type: 'clutch', label: `${sit} Clutch` });
          primarySwing = 'clutch';
          highlightPlayer = clutchName;
          highlightDetail = `${sit} clutch win`;
          impactWeight += 5;
        }

        if (topFraggerKills >= 5) {
          const aceName = resolveName(topFraggerSid, topFraggerFallback);
          swingBadges.push({ type: 'ace', label: 'Ace (5K)' });
          if (!primarySwing) {
            primarySwing = 'ace';
            highlightPlayer = aceName;
            highlightDetail = '5-kill ace round';
          }
          impactWeight += 5;
        } else if (topFraggerKills === 4) {
          const quadName = resolveName(topFraggerSid, topFraggerFallback);
          swingBadges.push({ type: '4k', label: '4K Multi-Kill' });
          if (!primarySwing) {
            primarySwing = '4k';
            highlightPlayer = quadName;
            highlightDetail = '4-kill round';
          }
          impactWeight += 3;
        }

        if (streakBroken >= 3) {
          swingBadges.push({
            type: 'streak-breaker',
            label: `Snapped ${streakBroken}-rd streak`,
          });
          if (!primarySwing) {
            primarySwing = 'streak-breaker';
            highlightPlayer = topFraggerKills >= 2 ? resolveName(topFraggerSid, topFraggerFallback) : openingKiller;
            highlightDetail = `Ended ${streakBroken}-round run`;
          }
          impactWeight += 2;
        }

        if (roundNum === 1 || roundNum === 13) {
          swingBadges.push({
            type: 'pistol',
            label: roundNum === 1 ? '1st Half Pistol' : '2nd Half Pistol',
          });
          if (!primarySwing) {
            primarySwing = 'pistol';
            highlightPlayer = topFraggerKills >= 2 ? resolveName(topFraggerSid, topFraggerFallback) : openingKiller;
            highlightDetail = roundNum === 1 ? 'Opening pistol round' : 'Second-half pistol round';
          }
          impactWeight += 1;
        }

        if (!highlightPlayer && topFraggerKills >= 3) {
          highlightPlayer = resolveName(topFraggerSid, topFraggerFallback);
          highlightDetail = `${topFraggerKills}K impact round`;
        } else if (!highlightPlayer && openingKiller) {
          highlightPlayer = openingKiller;
          highlightDetail = 'Opening kill';
        }

        return {
          roundNum,
          winnerGroup,
          winningSide,
          score1,
          score2,
          diff,
          killCount: enemyKills.length,
          swingType: primarySwing,
          swingBadges,
          highlightPlayer,
          highlightDetail,
          openingKiller,
          objectiveNote,
          streakBroken,
          impactWeight,
        };
      });

      const ht =
        list.length > 12
          ? { t1: list[11].score1, t2: list[11].score2 }
          : null;

      // Pick the most impactful swing round as default selection (fallback to last round)
      let bestDefault = list[list.length - 1]?.roundNum ?? 1;
      let bestWeight = -1;
      for (const item of list) {
        if (item.impactWeight > bestWeight) {
          bestWeight = item.impactWeight;
          bestDefault = item.roundNum;
        }
      }

      return {
        enriched: list,
        maxAbsDiff: Math.max(3, maxDiffVal),
        halftimeScore: ht,
        biggestLead: { team: maxDiffTeam, lead: maxDiffVal },
        longestStreak: { team: bestStreakTeam, length: bestStreakLen },
        swingCount: list.filter((item) => item.swingType !== null).length,
        defaultRound: bestDefault,
      };
    }, [rounds, killLog, clutches, playerNameMap]);

  if (enriched.length === 0) {
    return null;
  }

  const totalRounds = enriched.length;
  const activeRoundNum = hoveredRound ?? pinnedRound ?? defaultRound;
  const activeRound =
    enriched.find((r) => r.roundNum === activeRoundNum) ?? enriched[enriched.length - 1];

  // Coordinate mapping
  const plotW = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
  const zeroY = PAD_TOP + plotH / 2;
  const yScale = (plotH / 2 - 8) / maxAbsDiff;

  const getX = (roundIndex: number) =>
    PAD_LEFT + (roundIndex / totalRounds) * plotW;
  const getY = (diff: number) => zeroY - diff * yScale;

  // Build SVG path from (0, 0) through all played rounds
  const points = [
    { x: getX(0), y: getY(0) },
    ...enriched.map((r) => ({ x: getX(r.roundNum), y: getY(r.diff) })),
  ];

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${zeroY.toFixed(
    1
  )} L ${points[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`;

  // Y-axis ticks (symmetric)
  const tickStep = maxAbsDiff <= 4 ? 2 : maxAbsDiff <= 8 ? 4 : Math.ceil(maxAbsDiff / 2);
  const yTicks = [maxAbsDiff, 0, -maxAbsDiff];
  if (tickStep < maxAbsDiff) {
    yTicks.splice(1, 0, tickStep);
    yTicks.splice(3, 0, -tickStep);
  }

  const halftimeX = totalRounds > 12 ? (getX(12) + getX(13)) / 2 : null;
  const otX = totalRounds > 24 ? (getX(24) + getX(25)) / 2 : null;
  const activeX = getX(activeRound.roundNum);
  const activeY = getY(activeRound.diff);

  const colWidth = plotW / totalRounds;
  const winnerLabel = activeRound.winnerGroup === 0 ? team1Label : team2Label;
  const winnerSeriesColor =
    activeRound.winnerGroup === 0 ? 'var(--rg-series-1)' : 'var(--rg-series-2)';

  const leadStatusText =
    activeRound.diff > 0
      ? `▲ +${activeRound.diff} ${team1Label}`
      : activeRound.diff < 0
        ? `▼ +${Math.abs(activeRound.diff)} ${team2Label}`
        : 'Tied';

  const clipAboveId = `rg-mom-above-${uid}`;
  const clipBelowId = `rg-mom-below-${uid}`;
  const gradT1Id = `rg-mom-grad-t1-${uid}`;
  const gradT2Id = `rg-mom-grad-t2-${uid}`;

  return (
    <section
      aria-label="Match momentum and key swing timeline"
      className="rated-glow-card relative rounded-2xl border border-[var(--rg-border)] bg-[var(--rg-surface)]/90 p-5 sm:p-7"
    >
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--rg-border)] pb-4">
        <div className="flex items-start gap-2">
          <SectionHeader
            title="MATCH MOMENTUM"
            sub="SCORE DIFFERENTIAL & KEY SWING ROUNDS"
          />
          <div className="mt-0.5">
            <InfoTip
              size="sm"
              label="About Match Momentum"
              content="Tracks the round-by-round score differential between Team 1 and Team 2 from parsed match telemetry. Highlighted markers indicate clutches, 4K/Ace multi-kills, streak breakers, and pistol rounds."
            />
          </div>
        </div>

        {/* Legend & summary chips */}
        <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11px]">
          {halftimeScore && (
            <span className="rounded-md border border-[var(--rg-border)] bg-[var(--rg-n-900)] px-2.5 py-1 text-[var(--rg-text-2)] tabular-nums">
              HT {halftimeScore.t1}–{halftimeScore.t2}
            </span>
          )}
          {biggestLead.lead > 0 && biggestLead.team !== null && (
            <span className="rounded-md border border-[var(--rg-border)] bg-[var(--rg-n-900)] px-2.5 py-1 text-[var(--rg-text-2)] tabular-nums">
              MAX LEAD{' '}
              <strong
                style={{
                  color:
                    biggestLead.team === 0
                      ? 'var(--rg-series-1)'
                      : 'var(--rg-series-2)',
                }}
              >
                +{biggestLead.lead}
              </strong>
            </span>
          )}
          {longestStreak.length >= 2 && longestStreak.team !== null && (
            <span className="rounded-md border border-[var(--rg-border)] bg-[var(--rg-n-900)] px-2.5 py-1 text-[var(--rg-text-2)] tabular-nums">
              STREAK{' '}
              <strong
                style={{
                  color:
                    longestStreak.team === 0
                      ? 'var(--rg-series-1)'
                      : 'var(--rg-series-2)',
                }}
              >
                {longestStreak.length}R
              </strong>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 text-[var(--rg-text-2)]">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: 'var(--rg-series-1)' }}
              aria-hidden="true"
            />
            {team1Label}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--rg-text-2)]">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: 'var(--rg-series-2)' }}
              aria-hidden="true"
            />
            {team2Label}
          </span>
        </div>
      </div>

      {/* SVG Momentum Curve */}
      <div className="mt-5 overflow-x-auto pb-1">
        <div className="min-w-[560px] rounded-xl border border-[var(--rg-border)] bg-[var(--rg-n-950)]/70 p-3 sm:p-4">
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            className="block h-auto w-full select-none"
            role="img"
            aria-label={`Match momentum chart across ${totalRounds} rounds between ${team1Label} and ${team2Label}`}
            onMouseLeave={() => setHoveredRound(null)}
          >
            <defs>
              <clipPath id={clipAboveId}>
                <rect x={PAD_LEFT} y={0} width={plotW} height={zeroY} />
              </clipPath>
              <clipPath id={clipBelowId}>
                <rect
                  x={PAD_LEFT}
                  y={zeroY}
                  width={plotW}
                  height={CHART_HEIGHT - zeroY}
                />
              </clipPath>
              <linearGradient id={gradT1Id} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--rg-series-1)" stopOpacity="0.34" />
                <stop offset="100%" stopColor="var(--rg-series-1)" stopOpacity="0.03" />
              </linearGradient>
              <linearGradient id={gradT2Id} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--rg-series-2)" stopOpacity="0.03" />
                <stop offset="100%" stopColor="var(--rg-series-2)" stopOpacity="0.34" />
              </linearGradient>
            </defs>

            {/* Horizontal reference gridlines */}
            {yTicks.map((tick) => {
              const y = getY(tick);
              const isZero = tick === 0;
              return (
                <g key={tick}>
                  <line
                    x1={PAD_LEFT}
                    y1={y}
                    x2={CHART_WIDTH - PAD_RIGHT}
                    y2={y}
                    stroke={isZero ? 'var(--rg-border-strong)' : 'var(--rg-border)'}
                    strokeWidth={isZero ? 1.25 : 1}
                    strokeDasharray={isZero ? '4 4' : '2 4'}
                    opacity={isZero ? 0.85 : 0.45}
                  />
                  <text
                    x={PAD_LEFT - 10}
                    y={y + 4}
                    textAnchor="end"
                    fill={
                      tick > 0
                        ? 'var(--rg-series-1)'
                        : tick < 0
                          ? 'var(--rg-series-2)'
                          : 'var(--rg-text-3)'
                    }
                    style={{
                      fontFamily: 'var(--rg-font-mono)',
                      fontSize: '11px',
                      fontWeight: isZero ? 700 : 500,
                    }}
                  >
                    {tick > 0 ? `+${tick}` : tick < 0 ? `${tick}` : '0'}
                  </text>
                </g>
              );
            })}

            {/* Halftime divider at R12 */}
            {halftimeX !== null && (
              <g>
                <line
                  x1={halftimeX}
                  y1={PAD_TOP - 6}
                  x2={halftimeX}
                  y2={CHART_HEIGHT - PAD_BOTTOM + 4}
                  stroke="var(--rg-border-strong)"
                  strokeWidth={1.25}
                  strokeDasharray="3 3"
                  opacity={0.85}
                />
                <rect
                  x={halftimeX - 16}
                  y={4}
                  width={32}
                  height={18}
                  rx={4}
                  fill="var(--rg-surface-2)"
                  stroke="var(--rg-border-strong)"
                  strokeWidth={1}
                />
                <text
                  x={halftimeX}
                  y={16.5}
                  textAnchor="middle"
                  fill="var(--rg-text-2)"
                  style={{
                    fontFamily: 'var(--rg-font-mono)',
                    fontSize: '11px',
                    fontWeight: 700,
                  }}
                >
                  HT
                </text>
              </g>
            )}

            {/* Overtime divider at R24 */}
            {otX !== null && (
              <g>
                <line
                  x1={otX}
                  y1={PAD_TOP - 6}
                  x2={otX}
                  y2={CHART_HEIGHT - PAD_BOTTOM + 4}
                  stroke="var(--rg-warn)"
                  strokeWidth={1.25}
                  strokeDasharray="3 3"
                  opacity={0.8}
                />
                <rect
                  x={otX - 16}
                  y={4}
                  width={32}
                  height={18}
                  rx={4}
                  fill="var(--rg-warn-soft)"
                  stroke="var(--rg-warn)"
                  strokeWidth={1}
                />
                <text
                  x={otX}
                  y={16.5}
                  textAnchor="middle"
                  fill="var(--rg-warn)"
                  style={{
                    fontFamily: 'var(--rg-font-mono)',
                    fontSize: '11px',
                    fontWeight: 700,
                  }}
                >
                  OT
                </text>
              </g>
            )}

            {/* Split area fills */}
            <path d={areaPath} fill={`url(#${gradT1Id})`} clipPath={`url(#${clipAboveId})`} />
            <path d={areaPath} fill={`url(#${gradT2Id})`} clipPath={`url(#${clipBelowId})`} />

            {/* Base curve stroke for zero crossings */}
            <path
              d={linePath}
              fill="none"
              stroke="var(--rg-text-3)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity={0.5}
            />

            {/* Team 1 (above zero) & Team 2 (below zero) colored strokes */}
            <path
              d={linePath}
              fill="none"
              stroke="var(--rg-series-1)"
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              clipPath={`url(#${clipAboveId})`}
            />
            <path
              d={linePath}
              fill="none"
              stroke="var(--rg-series-2)"
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              clipPath={`url(#${clipBelowId})`}
            />

            {/* Active vertical crosshair */}
            <line
              x1={activeX}
              y1={PAD_TOP}
              x2={activeX}
              y2={CHART_HEIGHT - PAD_BOTTOM}
              stroke="var(--rg-accent)"
              strokeWidth={1.25}
              strokeDasharray="2 3"
              opacity={0.7}
            />

            {/* Interactive round columns + swing markers */}
            {enriched.map((r) => {
              const cx = getX(r.roundNum);
              const cy = getY(r.diff);
              const isSelected = r.roundNum === activeRound.roundNum;
              const isPinned = r.roundNum === pinnedRound;
              const dotColor =
                r.winnerGroup === 0 ? 'var(--rg-series-1)' : 'var(--rg-series-2)';
              const swingMeta = r.swingType ? SWING_META[r.swingType] : null;
              const isMajorSwing =
                r.swingType === 'clutch' ||
                r.swingType === 'ace' ||
                r.swingType === '4k' ||
                r.swingType === 'streak-breaker';

              return (
                <g
                  key={r.roundNum}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredRound(r.roundNum)}
                  onClick={() =>
                    setPinnedRound((prev) => (prev === r.roundNum ? null : r.roundNum))
                  }
                >
                  {/* Generous invisible hit column */}
                  <rect
                    x={cx - colWidth / 2}
                    y={PAD_TOP - 4}
                    width={Math.max(colWidth, 12)}
                    height={plotH + 12}
                    fill="transparent"
                  />

                  {/* Swing round outer indicator */}
                  {swingMeta && isMajorSwing && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isSelected ? 9.5 : 7.5}
                      fill={swingMeta.softBg}
                      stroke={swingMeta.colorVar}
                      strokeWidth={1.25}
                      opacity={isSelected ? 1 : 0.85}
                    />
                  )}

                  {/* Round point */}
                  {r.swingType === 'clutch' || r.swingType === 'ace' ? (
                    <polygon
                      points={`${cx},${cy - (isSelected ? 5.5 : 4.5)} ${cx + (isSelected ? 5.5 : 4.5)},${cy} ${cx},${cy + (isSelected ? 5.5 : 4.5)} ${cx - (isSelected ? 5.5 : 4.5)},${cy}`}
                      fill="var(--rg-accent)"
                      stroke="var(--rg-n-950)"
                      strokeWidth={1.5}
                    />
                  ) : (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isSelected ? 5.2 : r.swingType ? 4 : 2.6}
                      fill={isSelected ? dotColor : swingMeta ? swingMeta.colorVar : dotColor}
                      stroke="var(--rg-n-950)"
                      strokeWidth={isSelected || r.swingType ? 1.5 : 1}
                    />
                  )}

                  {/* Pinned indicator ring */}
                  {isPinned && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={11}
                      fill="none"
                      stroke="var(--rg-accent)"
                      strokeWidth={1.25}
                      strokeDasharray="2 2"
                    />
                  )}

                  {/* X-axis round label (show key intervals to prevent crowding) */}
                  {(r.roundNum === 1 ||
                    r.roundNum === 12 ||
                    r.roundNum === 13 ||
                    r.roundNum === 24 ||
                    r.roundNum === totalRounds ||
                    r.roundNum % 6 === 0 ||
                    isSelected) && (
                    <text
                      x={cx}
                      y={CHART_HEIGHT - 8}
                      textAnchor="middle"
                      fill={isSelected ? 'var(--rg-text)' : 'var(--rg-text-3)'}
                      style={{
                        fontFamily: 'var(--rg-font-mono)',
                        fontSize: '11px',
                        fontWeight: isSelected ? 700 : 500,
                      }}
                    >
                      R{r.roundNum}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Active point glow ring */}
            <circle
              cx={activeX}
              cy={activeY}
              r={8.5}
              fill="none"
              stroke={winnerSeriesColor}
              strokeWidth={1.5}
              opacity={0.75}
              pointerEvents="none"
            />
          </svg>

          {/* Compact round-by-round interactive selector rail */}
          <div
            className="mt-2.5 flex items-center gap-[3px] border-t border-[var(--rg-border)]/60 pt-2.5"
            role="group"
            aria-label="Select round"
          >
            {enriched.map((r) => {
              const isSelected = r.roundNum === activeRound.roundNum;
              const isHalftimeAfter = r.roundNum === 12 && totalRounds > 12;
              const isOtAfter = r.roundNum === 24 && totalRounds > 24;
              const barColor =
                r.winnerGroup === 0 ? 'var(--rg-series-1)' : 'var(--rg-series-2)';

              return (
                <React.Fragment key={r.roundNum}>
                  <button
                    type="button"
                    onMouseEnter={() => setHoveredRound(r.roundNum)}
                    onFocus={() => setHoveredRound(r.roundNum)}
                    onClick={() =>
                      setPinnedRound((prev) => (prev === r.roundNum ? null : r.roundNum))
                    }
                    aria-pressed={isSelected}
                    aria-label={`Round ${r.roundNum}: ${
                      r.winnerGroup === 0 ? team1Label : team2Label
                    } win, score ${r.score1} to ${r.score2}${
                      r.swingType ? `, ${SWING_META[r.swingType].shortLabel}` : ''
                    }`}
                    className={cn(
                      'group relative flex h-7 flex-1 cursor-pointer flex-col items-center justify-center rounded transition-[background-color,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-accent)] active:scale-[0.96]',
                      isSelected
                        ? 'bg-[var(--rg-surface-2)] ring-1 ring-[var(--rg-accent)]/70'
                        : 'hover:bg-[var(--rg-surface-2)]/70'
                    )}
                  >
                    <span
                      className="h-1.5 w-full max-w-[16px] rounded-full"
                      style={{
                        backgroundColor: barColor,
                        opacity: isSelected ? 1 : 0.72,
                      }}
                    />
                    <span
                      className="mt-1 h-1 w-1 rounded-full"
                      style={{
                        backgroundColor: r.swingType
                          ? SWING_META[r.swingType].colorVar
                          : 'transparent',
                      }}
                    />
                  </button>
                  {(isHalftimeAfter || isOtAfter) && (
                    <span
                      aria-hidden="true"
                      className="mx-0.5 h-5 w-px shrink-0"
                      style={{
                        backgroundColor: isOtAfter
                          ? 'var(--rg-warn)'
                          : 'var(--rg-border-strong)',
                      }}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </div>

      {/* Inline Round Breakdown Card — fixed min-height for zero layout shift */}
      <div
        className="mt-4 flex min-h-[88px] flex-col justify-between gap-3 rounded-xl border border-[var(--rg-border)] bg-[var(--rg-n-950)]/75 px-4 py-3.5 transition-[border-color,background-color] duration-150 ease-out sm:flex-row sm:items-center sm:px-5"
        aria-live="polite"
      >
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          {/* Round number & score block */}
          <div className="flex items-center gap-3">
            <span
              className="inline-flex h-11 min-w-[3rem] items-center justify-center rounded-lg border px-2 font-mono text-sm font-bold tabular-nums"
              style={{
                borderColor: winnerSeriesColor,
                backgroundColor: `color-mix(in srgb, ${winnerSeriesColor} 14%, transparent)`,
                color: winnerSeriesColor,
              }}
            >
              R{activeRound.roundNum}
            </span>
            <div className="flex flex-col">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-base font-bold text-[var(--rg-text)] tabular-nums">
                  {activeRound.score1} – {activeRound.score2}
                </span>
                <span className="font-mono text-[11px] font-semibold text-[var(--rg-text-2)] uppercase">
                  {winnerLabel} WIN
                </span>
                {activeRound.winningSide && (
                  <span
                    className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none uppercase"
                    style={{
                      borderColor:
                        activeRound.winningSide === 'CT'
                          ? 'color-mix(in srgb, var(--rg-info) 45%, transparent)'
                          : 'color-mix(in srgb, var(--rg-warn) 45%, transparent)',
                      backgroundColor:
                        activeRound.winningSide === 'CT'
                          ? 'var(--rg-info-soft)'
                          : 'var(--rg-warn-soft)',
                      color:
                        activeRound.winningSide === 'CT'
                          ? 'var(--rg-info)'
                          : 'var(--rg-warn)',
                    }}
                  >
                    {activeRound.winningSide === 'CT' ? (
                      <Shield size={10} aria-hidden="true" />
                    ) : (
                      <Swords size={10} aria-hidden="true" />
                    )}
                    {activeRound.winningSide}
                  </span>
                )}
              </div>

              {/* Lead delta + highlight line */}
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--rg-text-2)]">
                <span className="font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                  {leadStatusText}
                </span>
                {activeRound.highlightPlayer && activeRound.highlightDetail && (
                  <>
                    <span aria-hidden="true" className="text-[var(--rg-border-strong)]">
                      ·
                    </span>
                    <span className="text-[var(--rg-text)]">
                      <strong className="font-semibold text-[var(--rg-text)]">
                        {activeRound.highlightPlayer}
                      </strong>{' '}
                      <span className="text-[var(--rg-text-2)]">
                        — {activeRound.highlightDetail}
                      </span>
                    </span>
                  </>
                )}
                {activeRound.objectiveNote && (
                  <>
                    <span aria-hidden="true" className="text-[var(--rg-border-strong)]">
                      ·
                    </span>
                    <span className="font-mono text-[11px] text-[var(--rg-text-2)]">
                      {activeRound.objectiveNote}
                    </span>
                  </>
                )}
                {activeRound.killCount > 0 && (
                  <>
                    <span aria-hidden="true" className="text-[var(--rg-border-strong)]">
                      ·
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                      {activeRound.killCount}{' '}
                      {activeRound.killCount === 1 ? 'kill' : 'kills'}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Swing tags + Inspect Round CTA */}
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {activeRound.swingBadges.map((badge, idx) => {
            const meta = SWING_META[badge.type];
            return (
              <span
                key={`${badge.type}-${idx}`}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold leading-none uppercase"
                style={{
                  borderColor: `color-mix(in srgb, ${meta.colorVar} 45%, transparent)`,
                  backgroundColor: meta.softBg,
                  color: meta.colorVar,
                }}
              >
                {badge.type === 'clutch' && <Trophy size={11} aria-hidden="true" />}
                {badge.type === 'ace' && <Sparkles size={11} aria-hidden="true" />}
                {badge.type === '4k' && <Zap size={11} aria-hidden="true" />}
                {badge.type === 'streak-breaker' && <Flame size={11} aria-hidden="true" />}
                {badge.label}
              </span>
            );
          })}

          {onInspectRound && (
            <button
              type="button"
              onClick={() => onInspectRound(activeRound.roundNum)}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-[var(--rg-border-strong)] bg-[var(--rg-surface-2)] px-3 font-mono text-[11px] font-bold tracking-wider text-[var(--rg-text)] uppercase transition-[border-color,color,transform] duration-150 ease-out hover:border-[var(--rg-accent)] hover:text-[var(--rg-accent)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-accent)]"
            >
              Inspect R{activeRound.roundNum}
              <ArrowUpRight size={13} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Key Swings Quick-Jump Footer */}
      {swingCount > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] font-semibold tracking-wider text-[var(--rg-text-3)] uppercase">
            Key Swings ({swingCount}):
          </span>
          {enriched
            .filter((r) => r.swingType !== null)
            .slice(0, 8)
            .map((r) => {
              const meta = SWING_META[r.swingType!];
              const isSelected = r.roundNum === activeRound.roundNum;
              return (
                <button
                  key={r.roundNum}
                  type="button"
                  onMouseEnter={() => setHoveredRound(r.roundNum)}
                  onMouseLeave={() => setHoveredRound(null)}
                  onClick={() => setPinnedRound(r.roundNum)}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px] font-semibold tabular-nums transition-[border-color,background-color,color,transform] duration-150 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--rg-accent)]',
                    isSelected
                      ? 'border-[var(--rg-accent)] bg-[var(--rg-surface-2)] text-[var(--rg-text)]'
                      : 'border-[var(--rg-border)] bg-[var(--rg-n-950)]/60 text-[var(--rg-text-2)] hover:border-[var(--rg-border-strong)] hover:text-[var(--rg-text)]'
                  )}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: meta.colorVar }}
                    aria-hidden="true"
                  />
                  <span>R{r.roundNum}</span>
                  <span className="text-[var(--rg-text-3)]">{meta.shortLabel}</span>
                </button>
              );
            })}
        </div>
      )}
    </section>
  );
}
