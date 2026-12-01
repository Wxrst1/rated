import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import BetaBadge from './BetaBadge';
import { Panel, Action, ActionLink } from './ui';
import type { ReviewReport } from '../../lib/reviewSignals';
import type { CoachSampleQuality } from '../../lib/coachEvidence';
import CoachingEvidence from './CoachingEvidence';

export default function AnalysisReadiness({ report, onAnalyze, isLoading, error, source, summary, steamId, quality }: {
  report?: ReviewReport; onAnalyze?: () => void; isLoading?: boolean; error?: string | null; source?: string; summary?: string; steamId?: string;
  quality?: CoachSampleQuality;
}) {
  const [status, setStatus] = useState<any>(null);
  const [owner, setOwner] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/analysis/status', { signal: controller.signal }).then(r => r.ok ? r.json() : null).then(setStatus).catch(() => {});
    fetch('/api/auth/me', { signal: controller.signal }).then(r => r.ok ? r.json() : null)
      .then(me => setOwner(me?.authenticated ? String(me.user?.steam_id || me.user?.id || '') : null)).catch(() => {});
    return () => controller.abort();
  }, []);

  const coachReady = Boolean(status?.geminiConfigured || status?.ollamaConfigured);
  const sampleReady = Boolean(report && report.status !== 'insufficient-evidence');

  return (
    <Panel className="analysis-readiness">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2">
            <Sparkles size={16} className="text-accent" aria-hidden="true" />
            AI Match Coach <BetaBadge />
          </h2>
          <p className="mt-1 text-xs text-muted">
            Personalized feedback built from your recorded CS2 demos — highlights aim habits, round impact, and areas to practice.
          </p>
        </div>
        <div className="shrink-0">
          {onAnalyze && owner && owner === String(steamId) && (
            <Action label={isLoading ? 'Analyzing…' : 'Generate my AI report'} onClick={onAnalyze} isDisabled={isLoading} variant="primary" />
          )}
          {!owner && <ActionLink to="/auth/login" label="Sign in to generate your report" variant="primary" />}
          {owner && owner !== String(steamId) && <ActionLink to={`/player/${owner}`} label="Analyze my profile" variant="secondary" />}
        </div>
      </header>

      <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-white/10 bg-background/45 px-3.5 py-3">
          <dt className="font-mono text-[11px] uppercase tracking-wider text-muted">Player sample</dt>
          <dd className="mt-1 text-sm font-semibold text-white">
            {sampleReady ? 'Ready for coaching' : 'Building sample'}
          </dd>
          <p className="mt-1 text-xs text-muted">
            {report
              ? `${report.eligibleMatches}/${report.requiredMatches} matches · ${report.duels}/${report.requiredDuels} duels`
              : 'Sync matches to unlock coaching'}
          </p>
        </div>

        <div className="rounded-lg border border-white/10 bg-background/45 px-3.5 py-3">
          <dt className="font-mono text-[11px] uppercase tracking-wider text-muted">Demo dataset</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums text-white">
            {status?.reference ? `${status.reference.coverage.duels.toLocaleString()} duels` : 'Loading…'}
          </dd>
          <p className="mt-1 text-xs text-muted">
            {status?.reference
              ? `${status.reference.coverage.matches} demos · ${status.reference.coverage.players} players indexed`
              : 'Reference baseline from recorded demos'}
          </p>
        </div>

        <div className="rounded-lg border border-white/10 bg-background/45 px-3.5 py-3">
          <dt className="font-mono text-[11px] uppercase tracking-wider text-muted">Coach engine</dt>
          <dd className="mt-1 text-sm font-semibold text-white">
            {source ? `Last report: ${source}` : !status ? 'Checking…' : coachReady ? 'AI Coach ready' : 'Stats summary mode'}
          </dd>
          <p className="mt-1 text-xs text-muted">
            Owner Steam sign-in required. Coaching is for improvement, never an anti-cheat verdict.
          </p>
        </div>
      </dl>

      {error && <p role="alert" className="mt-3 text-xs text-danger">{error}</p>}
      {summary && <p role="status" className="mt-3 text-xs text-white/85">{summary}</p>}
      {quality && <CoachingEvidence quality={quality} />}
    </Panel>
  );
}
