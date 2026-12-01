import { useMemo } from 'react';
import { Crosshair, Flame, Swords, Zap } from 'lucide-react';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { InfoTip } from '@astryxdesign/core/InfoTip';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { getWeaponIcon } from '../lib/weaponIcons';
import { cn } from '../lib/utils';

export type CareerSampleWindow = 10 | 30 | 90;

export interface CareerCombatBreakdownProps {
  matches: any[];
  sampleWindow: CareerSampleWindow;
  onSampleWindowChange: (window: CareerSampleWindow) => void;
}

const UTILITY_WEAPONS = new Set([
  'hegrenade',
  'inferno',
  'molotov',
  'incgrenade',
  'flashbang',
  'smokegrenade',
  'decoy',
]);

const IGNORED_WEAPONS = new Set(['world', 'worldent', 'c4', 'planted_c4', 'unknown']);

const WEAPON_LABELS: Record<string, string> = {
  ak47: 'AK-47',
  m4a1_silencer: 'M4A1-S',
  m4a1_s: 'M4A1-S',
  m4a1: 'M4A4',
  m4a4: 'M4A4',
  awp: 'AWP',
  deagle: 'Desert Eagle',
  usp_silencer: 'USP-S',
  usp_s: 'USP-S',
  glock: 'Glock-18',
  hkp2000: 'P2000',
  p250: 'P250',
  fiveseven: 'Five-SeveN',
  tec9: 'Tec-9',
  cz75a: 'CZ75-Auto',
  elite: 'Dual Berettas',
  revolver: 'R8 Revolver',
  famas: 'FAMAS',
  galilar: 'Galil AR',
  aug: 'AUG',
  sg556: 'SG 553',
  ssg08: 'SSG 08',
  scar20: 'SCAR-20',
  g3sg1: 'G3SG1',
  mac10: 'MAC-10',
  mp9: 'MP9',
  mp7: 'MP7',
  mp5sd: 'MP5-SD',
  ump45: 'UMP-45',
  p90: 'P90',
  bizon: 'PP-Bizon',
  nova: 'Nova',
  xm1014: 'XM1014',
  mag7: 'MAG-7',
  sawedoff: 'Sawed-Off',
  m249: 'M249',
  negev: 'Negev',
  taser: 'Zeus x27',
  knife: 'Knife',
  knife_t: 'Knife',
  bayonet: 'Knife',
};

function formatWeaponName(raw: string): string {
  const clean = raw.toLowerCase().replace(/^weapon_/, '').trim();
  if (WEAPON_LABELS[clean]) return WEAPON_LABELS[clean];
  if (clean.startsWith('knife_') || clean.includes('bayonet')) return 'Knife';
  return clean
    .split('_')
    .filter(Boolean)
    .map(part => part.toUpperCase())
    .join(' ');
}

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function parseRoundsFromScore(score: unknown): number | null {
  if (typeof score !== 'string') return null;
  const match = score.match(/(\d+)\s*[–:\-]\s*(\d+)/);
  if (!match) return null;
  const total = Number(match[1]) + Number(match[2]);
  return Number.isFinite(total) && total > 0 ? total : null;
}

function formatFrequency(count: number, matchCount: number): string {
  if (count <= 0 || matchCount <= 0) return `0 in ${matchCount}m`;
  const every = matchCount / count;
  if (every < 1) return `${(count / matchCount).toFixed(1)} / m`;
  return `1 in ${every >= 10 ? Math.round(every) : every.toFixed(1)}m`;
}

interface CompactRingGaugeProps {
  label: string;
  percent: number | null;
  displayValue: string;
  sublabel: string;
  cue?: string;
  strokeToken: string;
  info: string;
}

function CompactRingGauge({
  label,
  percent,
  displayValue,
  sublabel,
  cue,
  strokeToken,
  info,
}: CompactRingGaugeProps) {
  const radius = 21;
  const circumference = 2 * Math.PI * radius;
  const clamped = percent === null ? 0 : Math.max(0, Math.min(100, percent));
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex flex-col justify-between rounded-lg border border-[color-mix(in_srgb,var(--rg-border)_65%,transparent)] bg-[var(--rg-surface)] p-2.5">
      <div className="flex items-center justify-between gap-1">
        <span className="truncate font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
          {label}
        </span>
        <InfoTip label={`About ${label}`} size="sm" content={info} />
      </div>

      <div className="mt-2 flex items-center gap-2.5">
        <div className="relative flex size-14 shrink-0 items-center justify-center">
          <svg
            viewBox="0 0 54 54"
            className="size-14 -rotate-90"
            role="img"
            aria-label={`${label}: ${displayValue}`}
          >
            <circle
              cx="27"
              cy="27"
              r={radius}
              fill="none"
              stroke="var(--rg-n-800)"
              strokeWidth="5"
            />
            {percent !== null && (
              <circle
                cx="27"
                cy="27"
                r={radius}
                fill="none"
                stroke={strokeToken}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-[stroke-dashoffset] duration-500 ease-out"
              />
            )}
          </svg>
          <span className="absolute font-mono text-[11px] font-bold tabular-nums text-[var(--rg-text)]">
            {displayValue}
          </span>
        </div>

        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="truncate font-mono text-[11px] font-semibold tabular-nums text-[var(--rg-text)]">
            {sublabel}
          </p>
          {cue && (
            <p className="truncate font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
              {cue}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CareerCombatBreakdown({
  matches,
  sampleWindow,
  onSampleWindowChange,
}: CareerCombatBreakdownProps) {
  const analytics = useMemo(() => {
    let wins = 0;
    let losses = 0;
    let ties = 0;

    let totalKills = 0;
    let totalDeaths = 0;
    let totalRounds = 0;
    let survivedRounds = 0;
    let survivalRateSum = 0;
    let survivalRateDirectCount = 0;

    let firstKills = 0;
    let firstDeaths = 0;
    let openingMatches = 0;

    let trades = 0;
    let tradeDeaths = 0;
    let tradeMatches = 0;

    const multiKills = { k3: 0, k4: 0, k5: 0 };
    const clutches = { v1: 0, v2: 0, v3: 0, v4: 0, v5: 0 };
    let clutchAttempts = 0;
    let matchesWithClutch = 0;

    let wallbangKills = 0;
    let smokeKills = 0;
    let hasWallbangTelemetry = false;
    let hasSmokeTelemetry = false;

    const weaponMap = new Map<
      string,
      {
        key: string;
        label: string;
        kills: number;
        headshots: number;
        damage: number;
        shots: number;
        hits: number;
      }
    >();

    let utilityDamage = 0;
    let enemiesFlashed = 0;
    let flashDuration = 0;
    let utilityMatches = 0;
    let flashMatches = 0;
    let flashDurationMatches = 0;
    let hasFlashTelemetry = false;
    let hasFlashDurationTelemetry = false;

    for (const m of matches) {
      if (!m || typeof m !== 'object') continue;

      const res = String(m.result ?? '').toUpperCase();
      if (res === 'WIN' || res === 'W') wins++;
      else if (res === 'LOSS' || res === 'L') losses++;
      else if (res === 'TIE' || res === 'DRAW' || res === 'D') ties++;

      const kills = finiteNumber(m.kills) ?? 0;
      const deaths = finiteNumber(m.deaths);
      totalKills += kills;
      if (deaths !== null) totalDeaths += deaths;

      const directSurvival = finiteNumber(m.survivalRate ?? m.survival_rate);
      if (directSurvival !== null) {
        survivalRateSum += directSurvival;
        survivalRateDirectCount++;
      } else {
        const rounds =
          finiteNumber(m.roundsPlayed ?? m.rounds_played ?? m.rounds) ??
          parseRoundsFromScore(m.score);
        if (rounds !== null && rounds > 0 && deaths !== null) {
          totalRounds += rounds;
          survivedRounds += Math.max(0, rounds - deaths);
        }
      }

      const fk = finiteNumber(m.firstKills ?? m.first_kills ?? m.openingKills ?? m.opening_kills);
      const fd = finiteNumber(m.firstDeaths ?? m.first_deaths ?? m.openingDeaths ?? m.opening_deaths);
      if (fk !== null || fd !== null) {
        openingMatches++;
        firstKills += fk ?? 0;
        firstDeaths += fd ?? 0;
      }

      const tr = finiteNumber(m.trades ?? m.tradeKills ?? m.trade_kills);
      const td = finiteNumber(m.tradeDeaths ?? m.tradedDeaths ?? m.trade_deaths);
      if (tr !== null || td !== null) {
        tradeMatches++;
        trades += tr ?? 0;
        tradeDeaths += td ?? 0;
      }

      if (m.multiKills && typeof m.multiKills === 'object') {
        multiKills.k3 += finiteNumber(m.multiKills.k3) ?? 0;
        multiKills.k4 += finiteNumber(m.multiKills.k4) ?? 0;
        multiKills.k5 += finiteNumber(m.multiKills.k5) ?? 0;
      }

      let matchClutchTotal = 0;
      if (m.clutches && typeof m.clutches === 'object') {
        const v1 = finiteNumber(m.clutches.v1) ?? 0;
        const v2 = finiteNumber(m.clutches.v2) ?? 0;
        const v3 = finiteNumber(m.clutches.v3) ?? 0;
        const v4 = finiteNumber(m.clutches.v4) ?? 0;
        const v5 = finiteNumber(m.clutches.v5) ?? 0;
        clutches.v1 += v1;
        clutches.v2 += v2;
        clutches.v3 += v3;
        clutches.v4 += v4;
        clutches.v5 += v5;
        matchClutchTotal = v1 + v2 + v3 + v4 + v5;
        const att = finiteNumber(m.clutches.attempts ?? m.clutchAttempts);
        if (att !== null && att > 0) clutchAttempts += att;
      } else if (finiteNumber(m.v1Clutches) !== null) {
        const v1 = finiteNumber(m.v1Clutches) ?? 0;
        clutches.v1 += v1;
        matchClutchTotal = v1;
      }
      if (matchClutchTotal > 0) matchesWithClutch++;

      const wb = finiteNumber(m.wallbangKills ?? m.wallbang_kills);
      if (wb !== null) {
        hasWallbangTelemetry = true;
        wallbangKills += wb;
      }
      const smk = finiteNumber(m.smokeKills ?? m.smoke_kills);
      if (smk !== null) {
        hasSmokeTelemetry = true;
        smokeKills += smk;
      }

      let matchHeDmg = 0;
      let matchMoloDmg = 0;

      if (m.weaponStats && typeof m.weaponStats === 'object') {
        for (const [rawKey, rawStat] of Object.entries(m.weaponStats as Record<string, unknown>)) {
          if (!rawStat || typeof rawStat !== 'object') continue;
          const ws = rawStat as Record<string, unknown>;
          const normalized = rawKey.toLowerCase().replace(/^weapon_/, '').trim();
          if (!normalized || IGNORED_WEAPONS.has(normalized)) continue;

          const wKills = finiteNumber(ws.kills) ?? 0;
          const wHs = finiteNumber(ws.headshots ?? ws.hs) ?? 0;
          const wDmg = finiteNumber(ws.damage ?? ws.dmg) ?? 0;
          const wShots = finiteNumber(ws.shots ?? ws.shotsFired) ?? 0;
          const wHits = finiteNumber(ws.hits) ?? 0;

          if (normalized === 'hegrenade') matchHeDmg += wDmg;
          if (normalized === 'inferno' || normalized === 'molotov' || normalized === 'incgrenade') {
            matchMoloDmg += wDmg;
          }

          if (UTILITY_WEAPONS.has(normalized)) continue;
          if (wKills <= 0 && wDmg <= 0) continue;

          const label = formatWeaponName(normalized);
          const groupKey = label === 'Knife' ? 'knife' : normalized;
          const existing = weaponMap.get(groupKey) ?? {
            key: groupKey,
            label,
            kills: 0,
            headshots: 0,
            damage: 0,
            shots: 0,
            hits: 0,
          };
          existing.kills += wKills;
          existing.headshots += wHs;
          existing.damage += wDmg;
          existing.shots += wShots;
          existing.hits += wHits;
          weaponMap.set(groupKey, existing);
        }
      }

      if (m.utilityStats && typeof m.utilityStats === 'object') {
        const u = m.utilityStats as Record<string, unknown>;
        utilityMatches++;
        const uDmg = finiteNumber(u.utilityDamage ?? u.damage ?? m.utilityDamage ?? m.utility_damage);
        utilityDamage += uDmg !== null ? uDmg : matchHeDmg + matchMoloDmg;

        const flashed = finiteNumber(
          u.enemiesFlashed ?? u.flashedEnemies ?? m.enemiesFlashed ?? m.enemies_flashed
        );
        if (flashed !== null) {
          hasFlashTelemetry = true;
          flashMatches++;
          enemiesFlashed += flashed;
        }

        const fDur = finiteNumber(
          u.flashDuration ??
            u.flashDurationTotal ??
            u.flash_duration ??
            u.blindDuration ??
            m.flashDuration ??
            m.flash_duration ??
            m.flashDurationSec
        );
        if (fDur !== null) {
          hasFlashDurationTelemetry = true;
          flashDurationMatches++;
          flashDuration += fDur;
        }
      } else {
        const topUtilDmg = finiteNumber(m.utilityDamage ?? m.utility_damage);
        if (topUtilDmg !== null || matchHeDmg > 0 || matchMoloDmg > 0) {
          utilityMatches++;
          utilityDamage += topUtilDmg !== null ? topUtilDmg : matchHeDmg + matchMoloDmg;
        }

        const topFlashed = finiteNumber(m.enemiesFlashed ?? m.enemies_flashed);
        if (topFlashed !== null) {
          hasFlashTelemetry = true;
          flashMatches++;
          enemiesFlashed += topFlashed;
        }

        const topFlashDur = finiteNumber(
          m.flashDuration ?? m.flash_duration ?? m.flashDurationSec
        );
        if (topFlashDur !== null) {
          hasFlashDurationTelemetry = true;
          flashDurationMatches++;
          flashDuration += topFlashDur;
        }
      }
    }

    const weapons = Array.from(weaponMap.values()).sort(
      (a, b) => b.kills - a.kills || b.damage - a.damage
    );
    const totalWeaponKills = weapons.reduce((sum, w) => sum + w.kills, 0);

    const decidedMatches = wins + losses + ties;
    const winratePct = decidedMatches > 0 ? (wins / decidedMatches) * 100 : null;

    const openingTotal = firstKills + firstDeaths;
    const openingWinPct = openingTotal > 0 ? (firstKills / openingTotal) * 100 : null;

    const tradeTotal = trades + tradeDeaths;
    const tradeRatePct = tradeTotal > 0 ? (trades / tradeTotal) * 100 : null;

    const survivalPct =
      totalRounds > 0
        ? (survivedRounds / totalRounds) * 100
        : survivalRateDirectCount > 0
          ? survivalRateSum / survivalRateDirectCount
          : null;

    const totalClutches = clutches.v1 + clutches.v2 + clutches.v3 + clutches.v4 + clutches.v5;
    const clutchSuccessPct =
      clutchAttempts > 0
        ? (totalClutches / clutchAttempts) * 100
        : matches.length > 0
          ? (matchesWithClutch / matches.length) * 100
          : null;
    const maxClutch = Math.max(clutches.v1, clutches.v2, clutches.v3, clutches.v4, clutches.v5, 1);

    return {
      matchCount: matches.length,
      record: {
        wins,
        losses,
        ties,
        decided: decidedMatches,
        winratePct,
      },
      totalKills,
      totalDeaths,
      survival: {
        pct: survivalPct,
        survivedRounds,
        totalRounds,
      },
      opening: {
        fk: firstKills,
        fd: firstDeaths,
        total: openingTotal,
        diff: firstKills - firstDeaths,
        winPct: openingWinPct,
        fkPerMatch: openingMatches > 0 ? firstKills / openingMatches : null,
        matches: openingMatches,
        hasTelemetry: openingMatches > 0,
      },
      trading: {
        trades,
        tradeDeaths,
        total: tradeTotal,
        diff: trades - tradeDeaths,
        ratePct: tradeRatePct,
        tradesPerMatch: tradeMatches > 0 ? trades / tradeMatches : null,
        matches: tradeMatches,
        hasTelemetry: tradeMatches > 0,
      },
      multiKills,
      clutches,
      totalClutches,
      clutchAttempts,
      matchesWithClutch,
      clutchSuccessPct,
      maxClutch,
      specialKills: {
        wallbangKills,
        smokeKills,
        hasWallbangTelemetry,
        hasSmokeTelemetry,
      },
      weapons,
      totalWeaponKills,
      utility: {
        totalDamage: Math.round(utilityDamage),
        avgDamage: utilityMatches > 0 ? Math.round(utilityDamage / utilityMatches) : null,
        enemiesFlashed,
        enemiesFlashedPerMatch: flashMatches > 0 ? enemiesFlashed / flashMatches : null,
        totalFlashDuration:
          hasFlashDurationTelemetry ? Math.round(flashDuration * 10) / 10 : null,
        avgFlashDurationPerMatch:
          flashDurationMatches > 0
            ? Math.round((flashDuration / flashDurationMatches) * 10) / 10
            : null,
        utilityMatches,
        flashMatches,
        hasFlashTelemetry,
        hasFlashDurationTelemetry,
      },
    };
  }, [matches]);

  const clutchRows = [
    { label: '1vX', count: analytics.totalClutches, isTotal: true },
    { label: '1v1', count: analytics.clutches.v1, isTotal: false },
    { label: '1v2', count: analytics.clutches.v2, isTotal: false },
    { label: '1v3', count: analytics.clutches.v3, isTotal: false },
    { label: '1v4', count: analytics.clutches.v4, isTotal: false },
    { label: '1v5', count: analytics.clutches.v5, isTotal: false },
  ];

  const multiKillCards = [
    { label: '3K', count: analytics.multiKills.k3 },
    { label: '4K', count: analytics.multiKills.k4 },
    { label: 'Ace', count: analytics.multiKills.k5 },
  ];

  const recordSummary = `${analytics.record.wins}W-${analytics.record.losses}L${
    analytics.record.ties > 0 ? `-${analytics.record.ties}D` : ''
  }`;

  const heroRadius = 38;
  const heroCircumference = 2 * Math.PI * heroRadius;
  const heroWinrateClamped =
    analytics.record.winratePct === null
      ? 0
      : Math.max(0, Math.min(100, analytics.record.winratePct));
  const heroDashOffset =
    heroCircumference - (heroWinrateClamped / 100) * heroCircumference;
  const heroStrokeToken =
    analytics.record.winratePct !== null && analytics.record.winratePct >= 50
      ? 'var(--rg-good)'
      : 'var(--rg-bad)';

  const tradeBadge =
    !analytics.trading.hasTelemetry || analytics.trading.ratePct === null
      ? {
          label: 'No telemetry',
          className:
            'border-[color-mix(in_srgb,var(--rg-border)_75%,transparent)] bg-[color-mix(in_srgb,var(--rg-n-950)_60%,transparent)] text-[var(--rg-text-3)]',
        }
      : analytics.trading.ratePct >= 55
        ? {
            label: '▲ Active Trader',
            className:
              'border-[color-mix(in_srgb,var(--rg-good)_40%,transparent)] bg-[color-mix(in_srgb,var(--rg-good)_12%,transparent)] text-[var(--rg-good)]',
          }
        : analytics.trading.ratePct >= 42
          ? {
              label: 'Balanced',
              className:
                'border-[color-mix(in_srgb,var(--rg-info)_40%,transparent)] bg-[color-mix(in_srgb,var(--rg-info)_12%,transparent)] text-[var(--rg-info)]',
            }
          : {
              label: '▼ Low Trade Rate',
              className:
                'border-[color-mix(in_srgb,var(--rg-bad)_40%,transparent)] bg-[color-mix(in_srgb,var(--rg-bad)_12%,transparent)] text-[var(--rg-bad)]',
            };

  const hasTradeableEntryCredit =
    analytics.opening.hasTelemetry &&
    analytics.opening.fd > 0 &&
    analytics.trading.hasTelemetry &&
    analytics.trading.tradeDeaths > 0;

  return (
    <section
      aria-labelledby="career-combat-heading"
      className="rated-glow-card min-w-0 rounded-xl border border-[color-mix(in_srgb,var(--rg-border)_75%,transparent)] bg-[var(--rg-surface)] p-3.5 sm:p-4"
    >
      <header className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="career-combat-heading" className="profile-data-heading uppercase tracking-wide">
              <Swords size={15} aria-hidden="true" className="text-[var(--rg-accent)]" />
              Career combat breakdown
            </h2>
            <InfoTip
              label="About career combat breakdown"
              size="sm"
              content="Always-visible round-level combat efficiency, clutches, multi-kills, utility & special kills, and full weapon usage breakdown across the selected sample window."
            />
          </div>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
            {analytics.matchCount} analyzed {analytics.matchCount === 1 ? 'match' : 'matches'}
            <span className="mx-1.5 text-[var(--rg-border-strong)]">·</span>
            Window: Last {sampleWindow}
          </p>
        </div>

        <SegmentedControl
          label="Combat breakdown sample window"
          size="sm"
          value={String(sampleWindow)}
          onChange={value => onSampleWindowChange(Number(value) as CareerSampleWindow)}
        >
          {([10, 30, 90] as const).map(count => (
            <SegmentedControlItem key={count} value={String(count)} label={`Last ${count}`} />
          ))}
        </SegmentedControl>
      </header>

      {analytics.matchCount === 0 ? (
        <div className="mt-3.5 rounded-lg border border-[color-mix(in_srgb,var(--rg-border)_70%,transparent)] bg-[color-mix(in_srgb,var(--rg-n-950)_55%,transparent)] p-5 text-center">
          <p className="text-xs font-medium text-[var(--rg-text-2)]">
            No analyzed matches available in the selected window yet.
          </p>
        </div>
      ) : (
        <>
          {/* ROLE-AWARE IMPACT STRIP: ENTRY, TRADE & SUPPORT IMPACT */}
          <div
            aria-labelledby="role-impact-heading"
            className="mt-3.5 rounded-lg border border-[color-mix(in_srgb,var(--rg-border)_70%,transparent)] bg-[color-mix(in_srgb,var(--rg-n-950)_55%,transparent)] p-3.5"
          >
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Zap size={14} aria-hidden="true" className="text-[var(--rg-accent)]" />
                <h3
                  id="role-impact-heading"
                  className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]"
                >
                  Role Impact
                </h3>
                <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
                  Entry, Trade &amp; Support Impact
                </span>
              </div>
              <InfoTip
                label="About role impact"
                size="sm"
                content="Credits opening space creation, trade discipline, and flash/utility support from verified match telemetry so entry fraggers and support players are evaluated beyond passive K/D."
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {/* Tile 1: Space Creation (Entry) */}
              <div className="flex flex-col justify-between rounded-lg border border-[color-mix(in_srgb,var(--rg-border)_65%,transparent)] bg-[var(--rg-surface)] p-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
                      Space Creation (Entry)
                    </span>
                    <span
                      className={cn(
                        'rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums',
                        !analytics.opening.hasTelemetry || analytics.opening.total === 0
                          ? 'border-[color-mix(in_srgb,var(--rg-border)_75%,transparent)] text-[var(--rg-text-3)]'
                          : analytics.opening.diff >= 0
                            ? 'border-[color-mix(in_srgb,var(--rg-good)_40%,transparent)] bg-[color-mix(in_srgb,var(--rg-good)_12%,transparent)] text-[var(--rg-good)]'
                            : 'border-[color-mix(in_srgb,var(--rg-bad)_40%,transparent)] bg-[color-mix(in_srgb,var(--rg-bad)_12%,transparent)] text-[var(--rg-bad)]'
                      )}
                    >
                      {analytics.opening.hasTelemetry && analytics.opening.total > 0
                        ? analytics.opening.diff >= 0
                          ? `▲ +${analytics.opening.diff}`
                          : `▼ ${analytics.opening.diff}`
                        : '—'}
                    </span>
                  </div>

                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="font-display text-xl font-black tabular-nums text-[var(--rg-text)]">
                      {analytics.opening.winPct !== null
                        ? `${Math.round(analytics.opening.winPct)}%`
                        : '—'}
                    </span>
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--rg-text-2)]">
                      {analytics.opening.fkPerMatch !== null
                        ? `${analytics.opening.fkPerMatch.toFixed(1)} FK / match`
                        : 'No telemetry'}
                    </span>
                  </div>

                  <p className="mt-1 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                    {analytics.opening.hasTelemetry
                      ? analytics.opening.total > 0
                        ? `${analytics.opening.fk} FK · ${analytics.opening.fd} FD (${analytics.opening.total} duels)`
                        : '0 opening duels recorded'
                      : 'Opening duel telemetry unavailable'}
                  </p>
                </div>

                <div
                  className={cn(
                    'mt-2.5 rounded-md border px-2 py-1.5 font-mono text-[11px] tabular-nums',
                    hasTradeableEntryCredit
                      ? 'border-[color-mix(in_srgb,var(--rg-good)_35%,transparent)] bg-[color-mix(in_srgb,var(--rg-good)_10%,transparent)] text-[var(--rg-good)]'
                      : 'border-[color-mix(in_srgb,var(--rg-border)_55%,transparent)] bg-[color-mix(in_srgb,var(--rg-n-950)_45%,transparent)] text-[var(--rg-text-3)]'
                  )}
                >
                  {hasTradeableEntryCredit ? (
                    <span>
                      ▲ Tradeable Entry · {analytics.trading.tradeDeaths} team-traded{' '}
                      {analytics.trading.tradeDeaths === 1 ? 'death' : 'deaths'} ({analytics.opening.fd}{' '}
                      FD)
                    </span>
                  ) : analytics.opening.hasTelemetry &&
                    analytics.opening.fd === 0 &&
                    analytics.opening.fk > 0 ? (
                    <span className="text-[var(--rg-good)]">
                      ▲ Uncontested Entry · {analytics.opening.fk} FK, 0 FD
                    </span>
                  ) : analytics.opening.hasTelemetry && analytics.trading.hasTelemetry ? (
                    <span>Tradeable Entry · 0 team-traded deaths</span>
                  ) : (
                    <span>Tradeable Entry · No telemetry</span>
                  )}
                </div>
              </div>

              {/* Tile 2: Trade Discipline */}
              <div className="flex flex-col justify-between rounded-lg border border-[color-mix(in_srgb,var(--rg-border)_65%,transparent)] bg-[var(--rg-surface)] p-3">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
                      Trade Discipline
                    </span>
                    <span
                      className={cn(
                        'rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold',
                        tradeBadge.className
                      )}
                    >
                      {tradeBadge.label}
                    </span>
                  </div>

                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="font-display text-xl font-black tabular-nums text-[var(--rg-text)]">
                      {analytics.trading.ratePct !== null
                        ? `${Math.round(analytics.trading.ratePct)}%`
                        : '—'}
                    </span>
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--rg-text-2)]">
                      {analytics.trading.hasTelemetry
                        ? `${analytics.trading.trades}T / ${analytics.trading.tradeDeaths}TD`
                        : 'No telemetry'}
                    </span>
                  </div>

                  <p className="mt-1 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                    {analytics.trading.hasTelemetry
                      ? analytics.trading.total > 0
                        ? `${analytics.trading.trades} trades made · ${analytics.trading.tradeDeaths} trade deaths`
                        : '0 trade events recorded'
                      : 'Trade telemetry unavailable'}
                  </p>
                </div>

                <div className="mt-2.5 rounded-md border border-[color-mix(in_srgb,var(--rg-border)_55%,transparent)] bg-[color-mix(in_srgb,var(--rg-n-950)_45%,transparent)] px-2 py-1.5 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                  {analytics.trading.hasTelemetry && analytics.trading.tradesPerMatch !== null ? (
                    <span>
                      {analytics.trading.tradesPerMatch.toFixed(1)} trades / match ·{' '}
                      <span
                        className={
                          analytics.trading.diff >= 0
                            ? 'text-[var(--rg-good)]'
                            : 'text-[var(--rg-bad)]'
                        }
                      >
                        {analytics.trading.diff >= 0
                          ? `▲ +${analytics.trading.diff} net`
                          : `▼ ${analytics.trading.diff} net`}
                      </span>
                    </span>
                  ) : (
                    <span>No telemetry in sampled matches</span>
                  )}
                </div>
              </div>

              {/* Tile 3: Support & Flash Utility */}
              <div className="flex flex-col justify-between rounded-lg border border-[color-mix(in_srgb,var(--rg-border)_65%,transparent)] bg-[var(--rg-surface)] p-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
                      Support &amp; Flash Utility
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                      {analytics.utility.hasFlashTelemetry
                        ? `${analytics.utility.enemiesFlashed.toLocaleString()} total`
                        : 'No telemetry'}
                    </span>
                  </div>

                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="font-display text-xl font-black tabular-nums text-[var(--rg-text)]">
                      {analytics.utility.enemiesFlashedPerMatch !== null
                        ? analytics.utility.enemiesFlashedPerMatch.toFixed(1)
                        : '—'}
                    </span>
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--rg-text-2)]">
                      {analytics.utility.enemiesFlashedPerMatch !== null
                        ? 'flashed / match'
                        : 'No telemetry'}
                    </span>
                  </div>
                </div>

                <dl className="mt-2.5 grid grid-cols-2 gap-2 border-t border-[color-mix(in_srgb,var(--rg-border)_55%,transparent)] pt-2">
                  <div>
                    <dt className="font-mono text-[11px] uppercase text-[var(--rg-text-3)]">
                      Blind time
                    </dt>
                    <dd className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--rg-text)]">
                      {analytics.utility.avgFlashDurationPerMatch !== null
                        ? `${analytics.utility.avgFlashDurationPerMatch.toFixed(1)}s/m`
                        : '—'}
                      {analytics.utility.totalFlashDuration !== null && (
                        <span className="ml-1 font-normal text-[var(--rg-text-3)]">
                          ({analytics.utility.totalFlashDuration.toFixed(0)}s)
                        </span>
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt className="font-mono text-[11px] uppercase text-[var(--rg-text-3)]">
                      Util DMG/M
                    </dt>
                    <dd className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--rg-text)]">
                      {analytics.utility.avgDamage !== null
                        ? `${analytics.utility.avgDamage} HP`
                        : '—'}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* LEFT COLUMN (lg:col-span-7): PERFORMANCE + CLUTCHES + MULTI-KILL / UTILITY FOOTER */}
          <div className="flex min-w-0 flex-col gap-3 lg:col-span-7">
            {/* PERFORMANCE CARD */}
            <div className="rounded-lg border border-[color-mix(in_srgb,var(--rg-border)_70%,transparent)] bg-[color-mix(in_srgb,var(--rg-n-950)_55%,transparent)] p-3.5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
                  Performance
                </h3>
                <InfoTip
                  label="About performance gauges"
                  size="sm"
                  content="Match winrate paired with round-level opening duel conversion, clutch conversion, trade efficiency, and survival rate."
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                {/* Large Winrate Ring */}
                <div className="flex flex-col items-center justify-center rounded-lg border border-[color-mix(in_srgb,var(--rg-border)_65%,transparent)] bg-[var(--rg-surface)] p-3 text-center sm:col-span-4">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
                    Winrate
                  </span>
                  <div className="relative mt-2.5 flex size-24 items-center justify-center">
                    <svg
                      viewBox="0 0 92 92"
                      className="size-24 -rotate-90"
                      role="img"
                      aria-label={`Winrate: ${
                        analytics.record.winratePct !== null
                          ? `${Math.round(analytics.record.winratePct)}%`
                          : 'No results'
                      }`}
                    >
                      <circle
                        cx="46"
                        cy="46"
                        r={heroRadius}
                        fill="none"
                        stroke="var(--rg-n-800)"
                        strokeWidth="6.5"
                      />
                      {analytics.record.winratePct !== null && (
                        <circle
                          cx="46"
                          cy="46"
                          r={heroRadius}
                          fill="none"
                          stroke={heroStrokeToken}
                          strokeWidth="6.5"
                          strokeLinecap="round"
                          strokeDasharray={heroCircumference}
                          strokeDashoffset={heroDashOffset}
                          className="transition-[stroke-dashoffset] duration-500 ease-out"
                        />
                      )}
                    </svg>
                    <span className="absolute font-display text-xl font-black tabular-nums text-[var(--rg-text)]">
                      {analytics.record.winratePct !== null
                        ? `${Math.round(analytics.record.winratePct)}%`
                        : '—'}
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-[11px] font-semibold tabular-nums text-[var(--rg-text)]">
                    {analytics.record.decided > 0 ? recordSummary : 'No results'}
                  </p>
                  <p
                    className={cn(
                      'mt-0.5 font-mono text-[11px] tabular-nums',
                      analytics.record.winratePct === null
                        ? 'text-[var(--rg-text-3)]'
                        : analytics.record.winratePct >= 50
                          ? 'text-[var(--rg-good)]'
                          : 'text-[var(--rg-bad)]'
                    )}
                  >
                    {analytics.record.winratePct !== null
                      ? analytics.record.winratePct >= 50
                        ? '▲ Above 50%'
                        : '▼ Below 50%'
                      : 'Pending'}
                  </p>
                </div>

                {/* 2x2 Compact SVG Rings */}
                <div className="grid grid-cols-1 gap-2.5 sm:col-span-8 sm:grid-cols-2">
                  <CompactRingGauge
                    label="Opening Success"
                    percent={analytics.opening.winPct}
                    displayValue={
                      analytics.opening.winPct !== null
                        ? `${Math.round(analytics.opening.winPct)}%`
                        : '—'
                    }
                    sublabel={
                      analytics.opening.hasTelemetry && analytics.opening.total > 0
                        ? `${analytics.opening.fk} FK / ${analytics.opening.fd} FD`
                        : 'No sample'
                    }
                    cue={
                      analytics.opening.hasTelemetry && analytics.opening.total > 0
                        ? analytics.opening.diff >= 0
                          ? `▲ +${analytics.opening.diff} diff`
                          : `▼ ${analytics.opening.diff} diff`
                        : 'Unrecorded'
                    }
                    strokeToken={
                      analytics.opening.winPct !== null && analytics.opening.winPct >= 50
                        ? 'var(--rg-good)'
                        : 'var(--rg-accent)'
                    }
                    info="First kills divided by total opening duels (FK + FD) across this sample window."
                  />

                  <CompactRingGauge
                    label="Clutch Success"
                    percent={analytics.clutchSuccessPct}
                    displayValue={
                      analytics.clutchSuccessPct !== null
                        ? `${Math.round(analytics.clutchSuccessPct)}%`
                        : '—'
                    }
                    sublabel={
                      analytics.clutchAttempts > 0
                        ? `${analytics.totalClutches}/${analytics.clutchAttempts} won`
                        : `${analytics.totalClutches} won`
                    }
                    cue={
                      analytics.clutchAttempts > 0
                        ? formatFrequency(analytics.totalClutches, analytics.matchCount)
                        : `${analytics.matchesWithClutch}/${analytics.matchCount}m`
                    }
                    strokeToken="var(--rg-accent)"
                    info={
                      analytics.clutchAttempts > 0
                        ? 'Clutches won divided by total clutch situations faced.'
                        : 'Share of matches in this window with at least one 1vX clutch won.'
                    }
                  />

                  <CompactRingGauge
                    label="Trade Kills"
                    percent={analytics.trading.ratePct}
                    displayValue={
                      analytics.trading.ratePct !== null
                        ? `${Math.round(analytics.trading.ratePct)}%`
                        : '—'
                    }
                    sublabel={
                      analytics.trading.hasTelemetry && analytics.trading.total > 0
                        ? `${analytics.trading.trades}T / ${analytics.trading.tradeDeaths}TD`
                        : 'No sample'
                    }
                    cue={
                      analytics.trading.hasTelemetry && analytics.trading.total > 0
                        ? analytics.trading.diff >= 0
                          ? `▲ +${analytics.trading.diff} diff`
                          : `▼ ${analytics.trading.diff} diff`
                        : 'Unrecorded'
                    }
                    strokeToken={
                      analytics.trading.ratePct !== null && analytics.trading.ratePct >= 50
                        ? 'var(--rg-good)'
                        : 'var(--rg-accent)'
                    }
                    info="Trade kills divided by combined trade kills and traded deaths within the trade window."
                  />

                  <CompactRingGauge
                    label="Survival Rate"
                    percent={analytics.survival.pct}
                    displayValue={
                      analytics.survival.pct !== null
                        ? `${Math.round(analytics.survival.pct)}%`
                        : '—'
                    }
                    sublabel={
                      analytics.survival.totalRounds > 0
                        ? `${analytics.survival.survivedRounds}/${analytics.survival.totalRounds} rnds`
                        : analytics.survival.pct !== null
                          ? 'Round survival'
                          : 'No sample'
                    }
                    cue={
                      analytics.matchCount > 0 && analytics.totalDeaths > 0
                        ? `${(analytics.totalDeaths / analytics.matchCount).toFixed(1)} deaths/m`
                        : 'Unrecorded'
                    }
                    strokeToken={
                      analytics.survival.pct !== null && analytics.survival.pct >= 35
                        ? 'var(--rg-good)'
                        : 'var(--rg-info)'
                    }
                    info="Percentage of played rounds survived without dying across matches with recorded scores."
                  />
                </div>
              </div>
            </div>

            {/* CLUTCHES CARD */}
            <div className="rounded-lg border border-[color-mix(in_srgb,var(--rg-border)_70%,transparent)] bg-[color-mix(in_srgb,var(--rg-n-950)_55%,transparent)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
                    Clutches
                  </h3>
                  <span className="rounded border border-[color-mix(in_srgb,var(--rg-accent)_35%,transparent)] bg-[color-mix(in_srgb,var(--rg-accent)_10%,transparent)] px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[var(--rg-accent)]">
                    {analytics.totalClutches} won
                  </span>
                </div>
                <InfoTip
                  label="About clutches"
                  size="sm"
                  content="Rounds won as the last surviving player on your team, shown as total 1vX and split across 1v1 through 1v5 with share percentages."
                />
              </div>

              <dl className="mt-2.5 space-y-1.5">
                {clutchRows.map(row => {
                  const denom = row.isTotal
                    ? Math.max(analytics.totalClutches, 1)
                    : analytics.maxClutch;
                  const widthPct =
                    row.count > 0 ? Math.max(6, Math.round((row.count / denom) * 100)) : 0;
                  const rowPct = row.isTotal
                    ? analytics.clutchSuccessPct !== null
                      ? `${Math.round(analytics.clutchSuccessPct)}%`
                      : '0%'
                    : analytics.totalClutches > 0
                      ? `${Math.round((row.count / analytics.totalClutches) * 100)}%`
                      : '0%';

                  return (
                    <Tooltip
                      key={row.label}
                      content={`${row.label}: ${row.count} won (${formatFrequency(
                        row.count,
                        analytics.matchCount
                      )})`}
                      delay={100}
                    >
                      <div
                        className={cn(
                          'grid grid-cols-[2.5rem_minmax(0,1fr)_5.25rem] items-center gap-2.5',
                          row.isTotal &&
                            'border-b border-[color-mix(in_srgb,var(--rg-border)_55%,transparent)] pb-1.5'
                        )}
                      >
                        <dt
                          className={cn(
                            'font-mono text-[11px] font-bold uppercase',
                            row.isTotal ? 'text-[var(--rg-accent)]' : 'text-[var(--rg-text-2)]'
                          )}
                        >
                          {row.label}
                        </dt>
                        <div className="h-2 overflow-hidden rounded-full bg-[var(--rg-n-800)]">
                          <div
                            className="h-full rounded-full transition-[width] duration-300 ease-out"
                            style={{
                              width: `${widthPct}%`,
                              backgroundColor: row.isTotal
                                ? 'var(--rg-good)'
                                : 'var(--rg-accent)',
                            }}
                          />
                        </div>
                        <dd className="flex items-baseline justify-end gap-1.5 text-right font-mono tabular-nums">
                          <span className="text-xs font-bold text-[var(--rg-text)]">
                            {row.count}
                          </span>
                          <span className="w-9 text-[11px] text-[var(--rg-text-3)]">{rowPct}</span>
                        </dd>
                      </div>
                    </Tooltip>
                  );
                })}
              </dl>
            </div>

            {/* MULTI-KILL ROUNDS STRIP + UTILITY & SPECIAL KILLS FOOTER */}
            <div className="rounded-lg border border-[color-mix(in_srgb,var(--rg-border)_70%,transparent)] bg-[color-mix(in_srgb,var(--rg-n-950)_55%,transparent)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Flame size={14} aria-hidden="true" className="text-[var(--rg-accent)]" />
                  <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
                    Multi-Kill Rounds
                  </h3>
                </div>
                <InfoTip
                  label="About multi-kill rounds and utility"
                  size="sm"
                  content="3K, 4K, and Ace rounds with match frequency, followed by average utility damage per match, enemies flashed, wallbang kills, and kills through smoke."
                />
              </div>

              <dl className="mt-2.5 grid grid-cols-3 gap-2">
                {multiKillCards.map(card => (
                  <div
                    key={card.label}
                    className="rounded-md border border-[color-mix(in_srgb,var(--rg-border)_65%,transparent)] bg-[var(--rg-surface)] px-2.5 py-2 text-center"
                  >
                    <dt className="font-mono text-[11px] font-bold uppercase text-[var(--rg-accent)]">
                      {card.label}
                    </dt>
                    <dd className="mt-0.5 font-display text-xl font-black tabular-nums text-[var(--rg-text)]">
                      {card.count}
                    </dd>
                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                      {formatFrequency(card.count, analytics.matchCount)}
                    </p>
                  </div>
                ))}
              </dl>

              {/* Compact Utility & Special Kills Footer Row */}
              <dl
                aria-label="Utility and special kills"
                className="mt-2.5 grid grid-cols-2 gap-2 border-t border-[color-mix(in_srgb,var(--rg-border)_55%,transparent)] pt-2.5 sm:grid-cols-4"
              >
                <div className="rounded-md border border-[color-mix(in_srgb,var(--rg-border)_60%,transparent)] bg-[var(--rg-surface)] px-2.5 py-1.5">
                  <dt className="font-mono text-[11px] uppercase text-[var(--rg-text-3)]">
                    Util DMG/M
                  </dt>
                  <dd className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[var(--rg-text)]">
                    {analytics.utility.avgDamage !== null
                      ? `${analytics.utility.avgDamage} HP`
                      : '—'}
                  </dd>
                </div>

                <div className="rounded-md border border-[color-mix(in_srgb,var(--rg-border)_60%,transparent)] bg-[var(--rg-surface)] px-2.5 py-1.5">
                  <dt className="font-mono text-[11px] uppercase text-[var(--rg-text-3)]">
                    Flashed
                  </dt>
                  <dd className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[var(--rg-text)]">
                    {analytics.utility.hasFlashTelemetry
                      ? analytics.utility.enemiesFlashed.toLocaleString()
                      : '—'}
                  </dd>
                </div>

                <div className="rounded-md border border-[color-mix(in_srgb,var(--rg-border)_60%,transparent)] bg-[var(--rg-surface)] px-2.5 py-1.5">
                  <dt className="font-mono text-[11px] uppercase text-[var(--rg-text-3)]">
                    Wallbangs
                  </dt>
                  <dd className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[var(--rg-text)]">
                    {analytics.specialKills.hasWallbangTelemetry
                      ? analytics.specialKills.wallbangKills.toLocaleString()
                      : '—'}
                  </dd>
                </div>

                <div className="rounded-md border border-[color-mix(in_srgb,var(--rg-border)_60%,transparent)] bg-[var(--rg-surface)] px-2.5 py-1.5">
                  <dt className="font-mono text-[11px] uppercase text-[var(--rg-text-3)]">
                    Smoke kills
                  </dt>
                  <dd className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[var(--rg-text)]">
                    {analytics.specialKills.hasSmokeTelemetry
                      ? analytics.specialKills.smokeKills.toLocaleString()
                      : '—'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* RIGHT COLUMN (lg:col-span-5): ALWAYS-VISIBLE DENSE WEAPON USAGE TABLE */}
          <div className="flex min-w-0 flex-col rounded-lg border border-[color-mix(in_srgb,var(--rg-border)_70%,transparent)] bg-[color-mix(in_srgb,var(--rg-n-950)_55%,transparent)] p-3.5 lg:col-span-5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Crosshair size={14} aria-hidden="true" className="text-[var(--rg-accent)]" />
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
                  Weapon Usage
                </h3>
                <InfoTip
                  label="About weapon usage"
                  size="sm"
                  content="Aggregated weapon kill share, total kills, damage dealt, and headshot percentage across the active sample window."
                />
              </div>
              {analytics.totalWeaponKills > 0 && (
                <span className="font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                  {analytics.totalWeaponKills.toLocaleString()} kills
                </span>
              )}
            </div>

            {analytics.weapons.length > 0 ? (
              <div className="max-h-[600px] flex-1 overflow-x-auto overflow-y-auto rounded-md border border-[color-mix(in_srgb,var(--rg-border)_65%,transparent)] bg-[var(--rg-surface)]">
                <table className="w-full min-w-[330px] border-collapse text-left text-xs tabular-nums">
                  <thead className="sticky top-0 z-10 border-b border-[color-mix(in_srgb,var(--rg-border)_75%,transparent)] bg-[var(--rg-surface)] font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
                    <tr>
                      <th scope="col" className="px-2.5 py-2">
                        Weapon
                      </th>
                      <th scope="col" className="px-2 py-2">
                        Usage
                      </th>
                      <th scope="col" className="px-2 py-2 text-right">
                        Kills
                      </th>
                      <th scope="col" className="px-2 py-2 text-right">
                        Damage
                      </th>
                      <th scope="col" className="px-2.5 py-2 text-right">
                        HS%
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[color-mix(in_srgb,var(--rg-border)_45%,transparent)]">
                    {analytics.weapons.map(weapon => {
                      const hsPct =
                        weapon.kills > 0
                          ? Math.round((weapon.headshots / weapon.kills) * 100)
                          : null;
                      const sharePct =
                        analytics.totalWeaponKills > 0
                          ? (weapon.kills / analytics.totalWeaponKills) * 100
                          : 0;
                      const accuracyNote =
                        weapon.shots > 0 && weapon.hits >= 0
                          ? ` · ${((weapon.hits / weapon.shots) * 100).toFixed(1)}% hit acc`
                          : '';

                      const weaponIcon = getWeaponIcon(weapon.key) || getWeaponIcon(weapon.label);

                      return (
                        <tr
                          key={weapon.key}
                          className="transition-colors duration-150 ease-out hover:bg-[color-mix(in_srgb,var(--rg-n-50)_4%,transparent)]"
                        >
                          <th
                            scope="row"
                            className="px-2.5 py-2 font-semibold text-[var(--rg-text)]"
                          >
                            <Tooltip content={weapon.label} delay={80}>
                              <span className="inline-flex items-center gap-2">
                                {weaponIcon ? (
                                  <img
                                    src={weaponIcon}
                                    alt={weapon.label}
                                    loading="lazy"
                                    className="h-4 w-11 shrink-0 object-contain object-left opacity-90"
                                  />
                                ) : (
                                  <span className="max-w-[96px] truncate">{weapon.label}</span>
                                )}
                              </span>
                            </Tooltip>
                          </th>
                          <td className="w-[88px] px-2 py-2">
                            <Tooltip
                              content={`${weapon.label}: ${weapon.kills} kills (${sharePct.toFixed(
                                1
                              )}% usage)${accuracyNote}`}
                              delay={100}
                            >
                              <div className="flex items-center gap-1.5">
                                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--rg-n-800)]">
                                  <div
                                    className="h-full rounded-full transition-[width] duration-300 ease-out"
                                    style={{
                                      width: `${Math.min(
                                        100,
                                        Math.max(sharePct > 0 ? 5 : 0, sharePct)
                                      )}%`,
                                      backgroundColor: 'var(--rg-accent)',
                                    }}
                                  />
                                </div>
                                <span className="w-7 text-right font-mono text-[11px] text-[var(--rg-text-2)]">
                                  {Math.round(sharePct)}%
                                </span>
                              </div>
                            </Tooltip>
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-[11px] font-bold text-[var(--rg-text)]">
                            {weapon.kills.toLocaleString()}
                          </td>
                          <td className="px-2 py-2 text-right font-mono text-[11px] text-[var(--rg-text-2)]">
                            {Math.round(weapon.damage).toLocaleString()}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono text-[11px] text-[var(--rg-text-2)]">
                            {hsPct !== null ? `${hsPct}%` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center rounded-md border border-[color-mix(in_srgb,var(--rg-border)_65%,transparent)] bg-[var(--rg-surface)] p-5 text-center">
                <p className="text-xs text-[var(--rg-text-3)]">
                  No weapon telemetry recorded for the matches in this sample window.
                </p>
              </div>
            )}
          </div>
        </div>
        </>
      )}
    </section>
  );
}
