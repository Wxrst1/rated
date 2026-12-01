import { AlertTriangle, CheckCircle2, Clock, Flag, ShieldAlert } from 'lucide-react';
import { InfoTip } from '@astryxdesign/core/InfoTip';
import { Link } from 'react-router-dom';
import type { ReviewReport } from '../../lib/reviewSignals';
import { evaluatePlayerFlags, type AnomalyCategory, type PlayerFlagSummary } from '../lib/playerFlags';
import { cn } from '../lib/utils';
import BetaBadge from './BetaBadge';

interface ReviewSignalsProps {
  report?: ReviewReport;
  accountStatus?: string;
  flagSummary?: PlayerFlagSummary;
}

const statusTone: Record<
  AnomalyCategory['status'],
  { icon: typeof CheckCircle2; text: string; border: string }
> = {
  'no-impact': {
    icon: CheckCircle2,
    text: 'text-[var(--rg-good)]',
    border: 'border-white/10 bg-[var(--rg-bg)]/60',
  },
  'soft-flag': {
    icon: AlertTriangle,
    text: 'text-[var(--rg-warn)]',
    border: 'border-[var(--rg-warn)]/35 bg-[var(--rg-warn-soft)]',
  },
  'hard-flag': {
    icon: ShieldAlert,
    text: 'text-[var(--rg-bad)]',
    border: 'border-[var(--rg-bad)]/35 bg-[var(--rg-bad-soft)]',
  },
  pending: {
    icon: Clock,
    text: 'text-[var(--rg-text-2)]',
    border: 'border-white/10 bg-[var(--rg-bg)]/45',
  },
  'conduct-good': {
    icon: CheckCircle2,
    text: 'text-[var(--rg-good)]',
    border: 'border-[var(--rg-good)]/25 bg-[var(--rg-good-soft)]/50',
  },
  'conduct-caution': {
    icon: AlertTriangle,
    text: 'text-[var(--rg-warn)]',
    border: 'border-[var(--rg-warn)]/30 bg-[var(--rg-warn-soft)]',
  },
  'conduct-toxic': {
    icon: AlertTriangle,
    text: 'text-[var(--rg-warn)]',
    border: 'border-[var(--rg-warn)]/45 bg-[var(--rg-warn-soft)]',
  },
};

export default function ReviewSignals({ report, accountStatus, flagSummary }: ReviewSignalsProps) {
  if (!report && !flagSummary) return null;

  const summary =
    flagSummary ??
    evaluatePlayerFlags({
      accountStatus,
      statisticalSample: report?.eligibleMatches ?? 0,
      analyzedMatches: report?.eligibleMatches ?? 0,
      reviewReport: report,
    });

  const demoFlags = report?.flags ?? [];

  return (
    <section
      aria-label="Anomalies and flags"
      className="min-w-0 border-t border-white/10 px-4 pb-4 pt-3.5"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-widest text-[var(--rg-text-2)]">
            <span className="font-bold text-[var(--rg-accent)]" aria-hidden="true">//</span>
            <Flag size={13} className="text-[var(--rg-accent)]" aria-hidden="true" />
            Rated Integrity Matrix
          </h2>
          <BetaBadge />
          <InfoTip
            label="About anomalies and flags"
            size="sm"
            content={
              <div className="rg-quality-tooltip">
                <strong>Observational checks</strong>
                <p>
                  Uncalibrated account, timing, kill-pattern, and lobby checks. Flags highlight evidence for manual review and never certify or accuse a player.
                </p>
              </div>
            }
          />
        </div>
        <span className="font-mono text-[11px] text-[var(--rg-text-3)]">
          Observational · Not an anti-cheat verdict
        </span>
      </header>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {summary.categories.map((category) => {
          const style = statusTone[category.status];
          const Icon = style.icon;
          const isConduct = category.id === 'behavior';
          return (
            <div key={category.id} className={cn('rounded-lg border px-3 py-2.5', style.border)}>
              <div className="flex items-center justify-between gap-1.5">
                <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-3)]">
                  {category.title}
                </p>
                <div className="flex items-center gap-1">
                  {isConduct ? (
                    <span className="rounded border border-white/15 bg-[var(--rg-bg)]/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
                      Conduct
                    </span>
                  ) : null}
                  <InfoTip
                    label={`About ${category.title}`}
                    size="xsm"
                    content={
                      <div className="rg-quality-tooltip">
                        <strong>{category.title}</strong>
                        <p>{category.help}</p>
                      </div>
                    }
                  />
                </div>
              </div>
              <p className={cn('mt-1 flex items-center gap-1.5 text-xs font-bold', style.text)}>
                <Icon size={13} aria-hidden="true" className="shrink-0" />
                <span>{category.statusLabel}</span>
              </p>
              <p className="mt-1 text-xs tabular-nums text-[var(--rg-text-2)]">{category.detail}</p>
            </div>
          );
        })}
      </div>

      <p className="mt-2.5 font-mono text-[11px] text-[var(--rg-text-3)]">
        {report
          ? `${report.eligibleMatches} eligible demos · ${report.duels} first-shot duels · ${report.excludedMatches} excluded · thresholds uncalibrated`
          : 'Deterministic observational summary · thresholds uncalibrated'}
      </p>

      {demoFlags.length > 0 ? (
        <div className="mt-3 space-y-2">
          {demoFlags.map((flag) => (
            <details
              key={flag.code}
              className="rounded-lg border border-[var(--rg-warn)]/30 bg-[var(--rg-warn-soft)] px-3 py-2.5"
            >
              <summary className="cursor-pointer text-xs font-semibold text-[var(--rg-warn)]">
                {flag.label}{' '}
                <span className="font-mono text-[11px] font-normal tabular-nums text-[var(--rg-text-2)]">
                  · {flag.count}/{flag.sample} duels across {flag.matches} matches
                </span>
              </summary>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--rg-text-2)]">{flag.explanation}</p>
              <p className="mt-1.5 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                Observed {(flag.rate * 100).toFixed(1)}% · 95% interval {(flag.interval[0] * 100).toFixed(1)}–
                {(flag.interval[1] * 100).toFixed(1)}% · Observational rate only
              </p>
              <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                {flag.examples.map((example) => (
                  <li key={`${example.matchId}-${example.shotTick}`}>
                    <Link
                      className="flex min-h-9 items-center gap-2 rounded px-2 font-mono text-[11px] text-[var(--rg-accent)] transition-colors duration-150 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                      to={`/match/${encodeURIComponent(example.matchId)}?tab=analysis`}
                    >
                      {example.map.replace(/^de_/, '')} · tick {example.shotTick} · {example.reactionMs} ms ·{' '}
                      {example.weapon}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      ) : null}
    </section>
  );
}
