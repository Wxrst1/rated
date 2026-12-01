import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Database,
  Flag,
  Info,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { InfoTip } from '@astryxdesign/core/InfoTip';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import type { ReviewReport } from '../../lib/reviewSignals';
import {
  evaluatePlayerFlags,
  type EvaluatePlayerFlagsInput,
  type PlayerFlagSummary,
} from '../lib/playerFlags';
import { MIN_PROFILE_MATCHES } from '../lib/profileSample';
import { cn } from '../lib/utils';
import BetaBadge from './BetaBadge';
import { FloatingTooltip } from './PlayerSignals';

interface ProfileTrustProps {
  accountStatus?: string;
  analyzed: number;
  total: number;
  statisticalSample: number;
  reviewReport?: ReviewReport;
  flagSummary?: PlayerFlagSummary;
  vacBanned?: boolean;
  gameBans?: number;
  economyBan?: string;
  steamLevel?: number | null;
  isRegistered?: boolean;
  averages?: EvaluatePlayerFlagsInput['averages'];
  behavioralAnomalies?: string[];
  avgTeamDamage?: number;
  toxicMessagesTotal?: number;
}

export default function ProfileTrust({
  accountStatus,
  analyzed,
  total,
  statisticalSample,
  reviewReport,
  flagSummary,
  vacBanned,
  gameBans,
  economyBan,
  steamLevel,
  isRegistered,
  averages,
  behavioralAnomalies,
  avgTeamDamage,
  toxicMessagesTotal,
}: ProfileTrustProps) {
  const [flagsExpanded, setFlagsExpanded] = useState(false);

  const summary =
    flagSummary ??
    evaluatePlayerFlags({
      accountStatus,
      vacBanned,
      gameBans,
      economyBan,
      steamLevel,
      isRegistered,
      statisticalSample,
      analyzedMatches: analyzed,
      reviewReport,
      averages,
      behavioralAnomalies,
      avgTeamDamage,
      toxicMessagesTotal,
    });

  const {
    hardFlags,
    softFlags,
    allFlags,
    conductFlags,
    conductStatus,
    trustScore,
    statisticalTrust,
    accountFlagsScore,
    anomaliesScore,
    accountBonus,
    tiles,
  } = summary;

  const conductTone =
    conductStatus === 'toxic'
      ? {
          label: 'Toxic Behavior',
          pill: 'border-[var(--rg-warn)]/45 bg-[var(--rg-warn-soft)] text-[var(--rg-warn)]',
          Icon: AlertTriangle,
        }
      : conductStatus === 'caution'
        ? {
            label: 'Caution',
            pill: 'border-[var(--rg-warn)]/35 bg-[var(--rg-warn-soft)] text-[var(--rg-warn)]',
            Icon: AlertTriangle,
          }
        : {
            label: 'Good Standing',
            pill: 'border-[var(--rg-good)]/35 bg-[var(--rg-good-soft)] text-[var(--rg-good)]',
            Icon: CheckCircle2,
          };
  const ConductIcon = conductTone.Icon;

  const hasHard = hardFlags.length > 0;
  const hasSoft = softFlags.length > 0;
  const isBuilding = trustScore === null;

  const heroState: 'hard' | 'soft' | 'building' | 'clear' = hasHard
    ? 'hard'
    : isBuilding
      ? 'building'
      : hasSoft
        ? 'soft'
        : 'clear';

  const heroTitle =
    heroState === 'hard'
      ? 'Hard flag'
      : heroState === 'building'
        ? 'Building'
        : heroState === 'soft'
          ? 'Soft flag'
          : 'No flags';

  const statusPill =
    heroState === 'hard'
      ? 'HARD FLAG'
      : heroState === 'soft'
        ? 'SOFT FLAG'
        : heroState === 'building'
          ? 'BUILDING SAMPLE'
          : 'NO FLAGS';

  const heroTone =
    heroState === 'hard'
      ? {
          text: 'text-[var(--rg-bad)]',
          pill: 'border-[var(--rg-bad)]/40 bg-[var(--rg-bad-soft)] text-[var(--rg-bad)]',
          bar: 'bg-[var(--rg-bad)]',
          barPct: trustScore ?? 15,
          Icon: ShieldAlert,
        }
      : heroState === 'soft'
        ? {
            text: 'text-[var(--rg-warn)]',
            pill: 'border-[var(--rg-warn)]/40 bg-[var(--rg-warn-soft)] text-[var(--rg-warn)]',
            bar: 'bg-[var(--rg-warn)]',
            barPct: trustScore ?? 65,
            Icon: AlertTriangle,
          }
        : heroState === 'building'
          ? {
              text: 'text-[var(--rg-text)]',
              pill: 'border-white/15 bg-white/5 text-[var(--rg-text-2)]',
              bar: 'bg-[var(--rg-accent)]',
              barPct: Math.min(100, Math.round((statisticalSample / MIN_PROFILE_MATCHES) * 100)),
              Icon: Clock,
            }
          : {
              text: 'text-[var(--rg-good)]',
              pill: 'border-[var(--rg-good)]/40 bg-[var(--rg-good-soft)] text-[var(--rg-good)]',
              bar: 'bg-[var(--rg-good)]',
              barPct: trustScore ?? 100,
              Icon: ShieldCheck,
            };

  const HeroIcon = heroTone.Icon;

  const barTone = (score: number | null) => {
    if (score === null) return 'bg-[var(--rg-accent)]';
    if (score < 60) return 'bg-[var(--rg-bad)]';
    if (score < 90) return 'bg-[var(--rg-warn)]';
    return 'bg-[var(--rg-good)]';
  };

  const valueTone = (score: number | null) => {
    if (score === null) return 'text-[var(--rg-text-2)]';
    if (score < 60) return 'text-[var(--rg-bad)]';
    if (score < 90) return 'text-[var(--rg-warn)]';
    return 'text-[var(--rg-good)]';
  };

  const breakdownRows = [
    {
      label: 'Statistical Trust',
      weight: '25% weight',
      value: statisticalTrust !== null ? `${statisticalTrust}%` : `${statisticalSample}/${MIN_PROFILE_MATCHES} min`,
      pct:
        statisticalTrust !== null
          ? statisticalTrust
          : Math.min(100, Math.round((statisticalSample / MIN_PROFILE_MATCHES) * 100)),
      barClass: barTone(statisticalTrust),
      valueClass: valueTone(statisticalTrust),
      help: 'Unlocks at 10 verified demos. Starts at 100% and drops by -40% per hard aim/timing flag or -15% per soft aim/kill-pattern flag (wallbang >10%, smoke >12%). Recovers as clean demos dilute outliers.',
    },
    {
      label: 'Account Flags',
      weight: '45% weight',
      value: `${accountFlagsScore}%`,
      pct: accountFlagsScore,
      barClass: barTone(accountFlagsScore),
      valueClass: valueTone(accountFlagsScore),
      help: 'Starts at 100%. Drops by -55% per hard flag (VAC ban, Economy ban, severe FACEIT ban) and -12% per soft flag (Steam Game Ban, minor FACEIT ban, Steam level <5, private/unavailable status).',
    },
    {
      label: 'Anomalies',
      weight: '30% weight',
      value: `${anomaliesScore}%`,
      pct: anomaliesScore,
      barClass: barTone(anomaliesScore),
      valueClass: valueTone(anomaliesScore),
      help: 'Starts at 100%. Drops by -40% per hard gameplay anomaly and -15% per soft gameplay anomaly across verified demos. Lobby conduct (team damage / chat) is tracked separately and never reduces this score.',
    },
  ];

  return (
    <aside
      aria-label="Rated Trust breakdown"
      className="relative flex h-full min-w-0 flex-col justify-between overflow-hidden p-4 sm:p-5"
      style={{
        background:
          heroState === 'hard'
            ? 'radial-gradient(ellipse 95% 42% at 50% 0%, color-mix(in srgb, var(--rg-bad) 14%, transparent), transparent 72%)'
            : heroState === 'soft'
              ? 'radial-gradient(ellipse 95% 42% at 50% 0%, color-mix(in srgb, var(--rg-warn) 14%, transparent), transparent 72%)'
              : heroState === 'clear'
                ? 'radial-gradient(ellipse 95% 42% at 50% 0%, color-mix(in srgb, var(--rg-accent) 12%, transparent), transparent 72%)'
                : undefined,
      }}
    >
      {/* Subtle Rated.gg B-Slant watermark */}
      <img
        src="/logo/symbol.svg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute -right-4 -top-4 size-24 select-none opacity-[0.045]"
      />
      <div className="relative">
        <div className="flex items-center justify-center gap-1.5">
          <h2 className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-widest text-[var(--rg-text-2)]">
            <span className="font-bold text-[var(--rg-accent)]" aria-hidden="true">//</span>
            Rated Trust
          </h2>
          <BetaBadge />
          <InfoTip
            label="About Rated Trust"
            size="sm"
            content={
              <div className="rg-quality-tooltip">
                <strong>About Rated Trust</strong>
                <p>
                  Deterministic summary of public Steam standing, demo coverage, and experimental review flags. Observational only, never an anti-cheat verdict.
                </p>
              </div>
            }
          />
        </div>

        <div className="mt-3 border-b border-white/10 pb-4 text-center">
          <p
            className={cn(
              'font-display text-5xl font-bold leading-none tracking-tight tabular-nums',
              heroState === 'clear' ? 'text-[var(--rg-accent)]' : heroTone.text
            )}
          >
            {trustScore !== null ? (
              <>
                {trustScore}
                <span className="ml-0.5 text-2xl font-semibold opacity-75">%</span>
              </>
            ) : (
              heroTitle
            )}
          </p>
          <div className="mt-2.5 flex justify-center">
            <span
              className={cn(
                'inline-flex -skew-x-12 items-center gap-1 rounded-sm border px-3 py-0.5 font-mono text-[11px] font-bold tracking-wider',
                heroState === 'clear'
                  ? 'border-[var(--rg-accent)]/40 bg-[color-mix(in_srgb,var(--rg-accent)_12%,transparent)] text-[var(--rg-accent)]'
                  : heroTone.pill
              )}
            >
              <span className="inline-flex skew-x-12 items-center gap-1">
                <HeroIcon size={11} aria-hidden="true" />
                {statusPill}
              </span>
            </span>
          </div>

          {/* Rated.gg 20-segment tactical LED meter */}
          <div className="mt-3.5 grid grid-cols-20 gap-[2px]" aria-hidden="true">
            {Array.from({ length: 20 }, (_, i) => {
              const filled = ((i + 1) / 20) * 100 <= heroTone.barPct;
              const segColor =
                heroState === 'hard'
                  ? 'bg-[var(--rg-bad)]'
                  : heroState === 'soft'
                    ? 'bg-[var(--rg-warn)]'
                    : 'bg-[var(--rg-accent)]';
              return (
                <span
                  key={i}
                  className={cn(
                    'h-1.5 -skew-x-12 rounded-[1px]',
                    filled ? segColor : 'bg-white/10'
                  )}
                />
              );
            })}
          </div>
          <div className="sr-only">{heroTone.barPct}%</div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
            {hasHard ? (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--rg-bad)]/35 bg-[var(--rg-bad-soft)] px-1.5 py-0.5 font-semibold text-[var(--rg-bad)] tabular-nums">
                <ShieldAlert size={11} aria-hidden="true" />
                {hardFlags.length} Hard
              </span>
            ) : null}
            {hasSoft ? (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--rg-warn)]/35 bg-[var(--rg-warn-soft)] px-1.5 py-0.5 font-semibold text-[var(--rg-warn)] tabular-nums">
                <AlertTriangle size={11} aria-hidden="true" />
                {softFlags.length} Soft
              </span>
            ) : null}
            {!hasHard && !hasSoft ? (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--rg-good)]/35 bg-[var(--rg-good-soft)] px-1.5 py-0.5 font-semibold text-[var(--rg-good)]">
                <CheckCircle2 size={11} aria-hidden="true" />
                0 Flags
              </span>
            ) : null}
            <span className="ml-auto text-[var(--rg-text-3)] tabular-nums">
              {analyzed}/{total} demos
            </span>
          </div>
        </div>

        <div className="pt-3.5">
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-3)]">
            Breakdown
          </p>
          <dl className="mt-2.5 space-y-2.5 text-xs">
            {breakdownRows.map((row) => (
              <div key={row.label}>
                <div className="flex items-center justify-between gap-2">
                  <FloatingTooltip
                    align="left"
                    trigger={
                      <dt
                        tabIndex={0}
                        className="inline-flex cursor-help items-center gap-1.5 text-[var(--rg-text-2)] transition-colors duration-150 hover:text-white focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                      >
                        <span>{row.label}</span>
                        <Info size={11} className="opacity-55" aria-hidden="true" />
                      </dt>
                    }
                    content={
                      <div className="w-[270px] overflow-hidden rounded-xl border border-white/15 bg-[var(--rg-n-950)] text-left font-normal shadow-2xl">
                        <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.03] px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider">
                          <span className="text-white">{row.label}</span>
                          <span className="text-[var(--rg-accent)]">{row.weight}</span>
                        </div>
                        <p className="p-3 font-sans text-[12px] font-normal leading-relaxed text-[var(--rg-text-2)]">
                          {row.help}
                        </p>
                      </div>
                    }
                  />
                  <dd className={cn('font-mono text-[11px] font-semibold tabular-nums', row.valueClass)}>
                    {row.value}
                  </dd>
                </div>
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                  <div
                    className={cn('h-full rounded-full motion-safe:transition-[width] motion-safe:duration-300', row.barClass)}
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
              </div>
            ))}
            {accountBonus > 0 ? (
              <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                <FloatingTooltip
                  align="left"
                  trigger={
                    <dt
                      tabIndex={0}
                      className="inline-flex cursor-help items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-2)] transition-colors duration-150 hover:text-white focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                    >
                      <span>+ Account Bonus</span>
                      <Info size={11} className="opacity-65" aria-hidden="true" />
                    </dt>
                  }
                  content={
                    <div className="w-[270px] overflow-hidden rounded-xl border border-white/15 bg-[var(--rg-n-950)] text-left font-normal shadow-2xl">
                      <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.03] px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider">
                        <span className="text-white">Account Bonus</span>
                        <span className="text-[var(--rg-good)]">+{accountBonus}%</span>
                      </div>
                      <div className="space-y-2 p-3 font-sans text-[12px] font-normal leading-relaxed text-[var(--rg-text-2)]">
                        <p>Granted when all 3 standing checks pass:</p>
                        <ul className="space-y-1 font-mono text-[11px]">
                          <li className="text-[var(--rg-good)]">✓ Verified Rated Member</li>
                          <li className="text-[var(--rg-good)]">✓ 0 Steam VAC / Game Bans</li>
                          <li className="text-[var(--rg-good)]">✓ 0 Hard Integrity Flags</li>
                        </ul>
                        <p className="border-t border-white/10 pt-2 text-[11px] text-[var(--rg-text-3)]">
                          Added to weighted Rated Trust (max 100%). Removed if a Hard Flag or Steam ban is recorded.
                        </p>
                      </div>
                    </div>
                  }
                />
                <dd className="font-mono text-[11px] font-bold tabular-nums text-[var(--rg-good)]">
                  +{accountBonus}%
                </dd>
              </div>
            ) : null}
          </dl>
        </div>
      </div>

      <div className="mt-4 border-t border-white/10 pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-3)]">
            Account Flags
          </p>
          <span className="font-mono text-[11px] text-[var(--rg-text-3)]">{tiles.visibility}</span>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[11px]">
          <Tooltip
            content={
              tiles.steamBans > 0
                ? `${tiles.steamBans} public Steam VAC or game ban(s) recorded.`
                : accountStatus === 'UNAVAILABLE'
                  ? 'Steam ban status could not be verified.'
                  : 'No public Steam VAC or game bans recorded.'
            }
          >
            <div className="flex items-center justify-between gap-1.5 rounded-md border border-white/10 bg-[var(--rg-bg)]/70 px-2.5 py-1.5 transition-colors duration-150 hover:border-white/20">
              <span className="flex items-center gap-1.5 text-[var(--rg-text-2)]">
                {tiles.steamBans > 0 ? (
                  <ShieldAlert size={12} className="shrink-0 text-[var(--rg-bad)]" aria-hidden="true" />
                ) : (
                  <CheckCircle2
                    size={12}
                    className={cn(
                      'shrink-0',
                      accountStatus === 'NO_BAN_REPORTED' ? 'text-[var(--rg-good)]' : 'text-[var(--rg-text-3)]'
                    )}
                    aria-hidden="true"
                  />
                )}
                Steam
              </span>
              <span
                className={cn(
                  'font-semibold tabular-nums',
                  tiles.steamBans > 0
                    ? 'text-[var(--rg-bad)]'
                    : accountStatus === 'NO_BAN_REPORTED'
                      ? 'text-[var(--rg-good)]'
                      : 'text-[var(--rg-text-2)]'
                )}
              >
                {tiles.steamBans > 0 ? `${tiles.steamBans} ban` : accountStatus === 'UNAVAILABLE' ? '?' : '0'}
              </span>
            </div>
          </Tooltip>

          <Tooltip content={`${tiles.demoFlags} experimental duel-timing flag(s) triggered across analyzed demos.`}>
            <div className="flex items-center justify-between gap-1.5 rounded-md border border-white/10 bg-[var(--rg-bg)]/70 px-2.5 py-1.5 transition-colors duration-150 hover:border-white/20">
              <span className="flex items-center gap-1.5 text-[var(--rg-text-2)]">
                <Database size={12} className="shrink-0 text-[var(--rg-accent)]" aria-hidden="true" />
                Demo
              </span>
              <span
                className={cn(
                  'font-semibold tabular-nums',
                  tiles.demoFlags >= 2
                    ? 'text-[var(--rg-bad)]'
                    : tiles.demoFlags === 1
                      ? 'text-[var(--rg-warn)]'
                      : 'text-[var(--rg-text)]'
                )}
              >
                {tiles.demoFlags}
              </span>
            </div>
          </Tooltip>

          <Tooltip content="Hard flags reflect Steam bans, economy restrictions, or multi-signal duel timing outliers.">
            <div className="flex items-center justify-between gap-1.5 rounded-md border border-white/10 bg-[var(--rg-bg)]/70 px-2.5 py-1.5 transition-colors duration-150 hover:border-white/20">
              <span className="flex items-center gap-1.5 text-[var(--rg-text-2)]">
                <ShieldAlert
                  size={12}
                  className={cn('shrink-0', tiles.hardCount > 0 ? 'text-[var(--rg-bad)]' : 'text-[var(--rg-text-3)]')}
                  aria-hidden="true"
                />
                Hard
              </span>
              <span
                className={cn(
                  'font-semibold tabular-nums',
                  tiles.hardCount > 0 ? 'text-[var(--rg-bad)]' : 'text-[var(--rg-good)]'
                )}
              >
                {tiles.hardCount}
              </span>
            </div>
          </Tooltip>

          <Tooltip content="Soft flags note single experimental signals, elevated kill-pattern shares, low Steam level, or small sample size.">
            <div className="flex items-center justify-between gap-1.5 rounded-md border border-white/10 bg-[var(--rg-bg)]/70 px-2.5 py-1.5 transition-colors duration-150 hover:border-white/20">
              <span className="flex items-center gap-1.5 text-[var(--rg-text-2)]">
                <Flag
                  size={12}
                  className={cn('shrink-0', tiles.softCount > 0 ? 'text-[var(--rg-warn)]' : 'text-[var(--rg-text-3)]')}
                  aria-hidden="true"
                />
                Soft
              </span>
              <span
                className={cn(
                  'font-semibold tabular-nums',
                  tiles.softCount > 0 ? 'text-[var(--rg-warn)]' : 'text-[var(--rg-good)]'
                )}
              >
                {tiles.softCount}
              </span>
            </div>
          </Tooltip>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
          <Tooltip content="Lobby conduct tracks friendly-fire averages and chat notes separately. It never reduces Fair-Play Trust scores.">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-3)]">
              Conduct
            </span>
          </Tooltip>
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-semibold',
              conductTone.pill
            )}
          >
            <ConductIcon size={11} aria-hidden="true" />
            {conductTone.label}
          </span>
        </div>

        {allFlags.length > 0 ? (
          <div className="mt-3 border-t border-white/10 pt-2.5">
            <button
              type="button"
              aria-expanded={flagsExpanded}
              onClick={() => setFlagsExpanded((open) => !open)}
              className="flex w-full items-center justify-between gap-2 rounded py-1 text-left font-mono text-[11px] font-semibold text-[var(--rg-text-2)] transition-colors duration-150 hover:text-[var(--rg-text)] focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
            >
              <span>
                Integrity flags ({allFlags.length})
              </span>
              <ChevronDown
                size={13}
                aria-hidden="true"
                className={cn('shrink-0 transition-transform duration-150', flagsExpanded && 'rotate-180')}
              />
            </button>

            {flagsExpanded ? (
              <ul className="mt-2 space-y-1.5">
                {allFlags.map((flag) => {
                  const isHard = flag.severity === 'hard';
                  return (
                    <li
                      key={flag.code}
                      className={cn(
                        'rounded-md border px-2.5 py-2 text-xs',
                        isHard
                          ? 'border-[var(--rg-bad)]/30 bg-[var(--rg-bad-soft)]'
                          : 'border-[var(--rg-warn)]/30 bg-[var(--rg-warn-soft)]'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'font-semibold',
                            isHard ? 'text-[var(--rg-bad)]' : 'text-[var(--rg-warn)]'
                          )}
                        >
                          {flag.title}
                        </span>
                        {flag.metric ? (
                          <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--rg-text)]">
                            {flag.metric}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs leading-snug text-[var(--rg-text-2)]">{flag.detail}</p>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        ) : null}

        {conductFlags.length > 0 ? (
          <details className="mt-2.5 border-t border-white/10 pt-2">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--rg-warn)] hover:text-[var(--rg-text)]">
              <span>Conduct notes ({conductFlags.length})</span>
              <ChevronDown size={13} aria-hidden="true" className="shrink-0" />
            </summary>
            <ul className="mt-2 space-y-1.5">
              {conductFlags.map((flag) => (
                <li
                  key={flag.code}
                  className="rounded-md border border-[var(--rg-warn)]/30 bg-[var(--rg-warn-soft)] px-2.5 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--rg-warn)]">{flag.title}</span>
                    {flag.metric ? (
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--rg-text)]">
                        {flag.metric}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-xs leading-snug text-[var(--rg-text-2)]">{flag.detail}</p>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </aside>
  );
}
