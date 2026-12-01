import { Tooltip } from '@astryxdesign/core/Tooltip';
import { CheckCircle2, Info } from 'lucide-react';

export function hasCurrentTelemetry(evidence: unknown): boolean {
  const value = evidence as { version?: number; geometryVerified?: boolean; duels?: unknown } | null;
  return value?.version === 1 && value.geometryVerified === true && Array.isArray(value.duels);
}

const REASON_DESCRIPTIONS: Record<string, string> = {
  'missing-round-roster': 'Round participants could not be confirmed',
  'round-count-mismatch': 'The recorded rounds do not fully reconcile',
  'damage-counter-mismatch': 'Damage events differ from the demo scoreboard',
  'missing-damage-counter': 'The demo damage counter is unavailable',
  'health-ledger-mismatch': 'Some health changes remain unexplained',
  'round-metric-audit-incomplete': 'The round audit is incomplete',
  'HTTP 404': 'The original Valve replay has expired or is no longer available',
  'unfinished-or-restarted-round': 'An incomplete or restarted round needs review',
  'event-team-conflicts-with-round-roster': 'Recorded player teams need review',
  'unconfirmed-assister-team': 'An assist could not be assigned to a confirmed team',
  'survival-ledger-needs-review': 'A life or health change needs review before survival can be confirmed',
};

export default function DataQuality({ evidence, metrics, compact = false }: { evidence?: unknown; metrics?: any; compact?: boolean }) {
  const known = metrics?.version === 1;
  const isConsistent = Boolean(
    known &&
      metrics.adr?.status === 'consistent' &&
      metrics.kast?.status === 'consistent',
  );

  const metricLabel = !known
    ? 'ADR / KAST awaiting audit'
    : isConsistent
      ? 'ADR / KAST checks passed'
      : metrics.kast?.status === 'consistent'
        ? 'ADR partial · KAST checks passed'
        : metrics.adr?.status === 'consistent'
          ? 'ADR checks passed · KAST partial'
          : 'ADR / KAST partial';

  const reasons = known
    ? [...new Set([...(metrics.adr?.reasons || []), ...(metrics.kast?.reasons || [])])]
        .map((reason) => REASON_DESCRIPTIONS[String(reason)] || 'Some recorded evidence still needs review')
        .join('. ')
    : 'No round-by-round audit recorded.';

  const telemetryStatus = isConsistent
    ? hasCurrentTelemetry(evidence)
      ? 'Full demo telemetry'
      : 'Demo scoreboard & round ledger verified'
    : hasCurrentTelemetry(evidence)
      ? 'Telemetry updated'
      : 'Partial data';

  const full = isConsistent
    ? `Verified demo. ${metricLabel}. ${telemetryStatus}. Automated consistency checks verify internal demo reconciliation and do not certify independent validation or parity with other providers.`
    : `Partial data. ${metricLabel}. ${telemetryStatus}. Scoreboard under review. ${reasons || 'Some recorded evidence still needs review.'} This does not certify metric accuracy or the scoreboard. Automated consistency checks do not certify independent validation or parity with other providers.`;

  return (
    <Tooltip
      content={
        <div className="rg-quality-tooltip max-w-72 space-y-1 text-xs leading-relaxed">
          <strong>{metricLabel}</strong>
          {isConsistent ? (
            <>
              <p>{telemetryStatus}.</p>
              <p>Round ledger checks passed.</p>
              <p>Automated consistency checks verify internal demo reconciliation and do not certify third-party parity.</p>
            </>
          ) : (
            <>
              <p>{telemetryStatus}. Scoreboard under review.</p>
              <p>{reasons || 'Some recorded evidence still needs review.'}</p>
              <p>Consistency checks do not certify all statistics or parity with other providers.</p>
            </>
          )}
        </div>
      }
    >
      <span
        tabIndex={0}
        role="note"
        aria-label={full}
        className={`ui-quality-chip${compact ? ' ui-quality-chip--compact' : ''}`}
        data-state={isConsistent ? 'consistent' : 'partial'}
      >
        {isConsistent ? (
          <CheckCircle2 size={compact ? 15 : 11} aria-hidden="true" />
        ) : (
          <Info size={compact ? 15 : 11} aria-hidden="true" />
        )}
        {!compact && (isConsistent ? 'Verified demo' : 'Partial data')}
      </span>
    </Tooltip>
  );
}

