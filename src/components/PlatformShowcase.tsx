import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Code2,
  GitCompareArrows,
  Info,
  Map as MapIcon,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react';
import BetaBadge from './BetaBadge';
import { ActionLink } from './ui';
import { getMapImage } from '../lib/mapImages';

type TabId = 'profile' | 'replay' | 'audit' | 'coach' | 'compare' | 'tools';

type Highlight = {
  num: string;
  title: string;
  detail: string;
};

type ShowcaseTab = {
  id: TabId;
  label: string;
  shortLabel: string;
  icon: typeof BarChart3;
  eyebrow: string;
  title: string;
  description: string;
  highlights: Highlight[];
  primaryCta: { to: string; label: string };
  secondaryCta?: { to: string; label: string };
  isBeta?: boolean;
  statusPill?: string;
};

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

const SHOWCASE_TABS: ShowcaseTab[] = [
  {
    id: 'profile',
    label: '12-Signal Profile',
    shortLabel: '12-Signal',
    icon: BarChart3,
    eyebrow: 'Full player telemetry',
    title: 'Twelve core & aim signals, calibrated to every map.',
    description:
      'Combine audited match fundamentals like ADR, KAST, and entry duels with experimental aim-timing distributions — each with plain-English guides so newcomers and veterans read the same numbers.',
    highlights: [
      {
        num: '01',
        title: 'Audited core fundamentals',
        detail: 'K/D, ADR, KAST%, headshot rate, and opening duels reconciled directly from demo ticks.',
      },
      {
        num: '02',
        title: 'Aim & duel timing histograms',
        detail: 'Time to damage, reaction time, preaim angle, and crosshair placement marked clearly as Beta.',
      },
      {
        num: '03',
        title: 'Map-by-map trend lines',
        detail: 'Spot which maps lift your win rate and where your utility or positioning drops off.',
      },
    ],
    primaryCta: { to: '/leaderboard', label: 'Explore top profiles' },
    secondaryCta: { to: '/methodology', label: 'Metric definitions' },
  },
  {
    id: 'replay',
    label: '2D Replay & Heatmaps',
    shortLabel: '2D Replay',
    icon: MapIcon,
    eyebrow: 'Spatial round breakdown',
    title: 'See every execute, smoke, and duel on a 2D map.',
    description:
      'Step through round timelines without launching CS2. Inspect kill heatmaps, flashbang impact, and post-plant spacing across Mirage, Inferno, Ancient, and the full active duty pool.',
    highlights: [
      {
        num: '01',
        title: 'Kill & death density layers',
        detail: 'Identify high-impact angles and repeated blind spots across T and CT halves.',
      },
      {
        num: '02',
        title: 'Utility & trade visibility',
        detail: 'Overlay smoke timings, flash assists, and HE damage alongside team movement paths.',
      },
      {
        num: '03',
        title: 'Round-by-round scrubbing',
        detail: 'Jump directly to clutch rounds, eco flips, and economy swings in one click.',
      },
    ],
    primaryCta: { to: '/#recent-matches', label: 'Inspect recent matches' },
    secondaryCta: { to: '/methodology', label: 'How demos are parsed' },
  },
  {
    id: 'audit',
    label: 'Demo Audit & Signals',
    shortLabel: 'Demo Audit',
    icon: ShieldCheck,
    eyebrow: 'Transparent verification',
    title: 'Every number checked against the raw CS2 demo.',
    description:
      'Full parsed demos pass tick-level ADR and KAST reconciliation to earn a Verified demo badge. Expired Valve replays are marked transparently, and experimental signals stay badged as Beta — never automated verdicts.',
    highlights: [
      {
        num: '01',
        title: 'Verified demo reconciliation',
        detail: 'ADR and KAST are checked round by round against raw demo events before earning a Verified demo badge.',
      },
      {
        num: '02',
        title: 'Strict kill & duel filtering',
        detail: 'Kills count opponent eliminations only; smoke walls, flash blindness, and wallbangs are excluded from aim timing.',
      },
      {
        num: '03',
        title: 'Transparent expired replays',
        detail: 'When an older Valve replay has expired before download, we still show score and teams with a Partial data badge.',
      },
    ],
    primaryCta: { to: '/methodology', label: 'Read full methodology' },
  },
  {
    id: 'coach',
    label: 'AI Match Coach',
    shortLabel: 'AI Coach',
    icon: Sparkles,
    eyebrow: 'Actionable post-match review',
    title: 'Turn raw round telemetry into three focused fixes.',
    description:
      'After each synced match, AI Match Coach highlights your highest-leverage habits — from over-peeking on CT eco rounds to missed flash conversions — grounded in your actual round numbers.',
    highlights: [
      {
        num: '01',
        title: 'Evidence-backed takeaways',
        detail: 'Every coaching note cites the exact rounds, weapons, and duel timings behind the advice.',
      },
      {
        num: '02',
        title: 'Economy & utility discipline',
        detail: 'Flags unspent grenades on death, low-value force buys, and tradeable positioning.',
      },
      {
        num: '03',
        title: 'Automatic Steam sync',
        detail: 'Sign in with Steam once to queue fresh match reports automatically as you play.',
      },
    ],
    primaryCta: { to: '/auth/login', label: 'Sign in with Steam' },
    secondaryCta: { to: '/methodology', label: 'How coaching works' },
    isBeta: true,
  },
  {
    id: 'compare',
    label: 'Head-to-Head Compare',
    shortLabel: 'Compare',
    icon: GitCompareArrows,
    eyebrow: 'Side-by-side benchmarking',
    title: 'Stack any two CS2 players across all 12 signals.',
    description:
      'Drop in two Steam URLs, vanity IDs, or SteamID64s to compare fundamentals and Beta aim metrics side by side — complete with proportional bars, edge indicators, and shareable links.',
    highlights: [
      {
        num: '01',
        title: 'Instant dual lookup',
        detail: 'Fetches both profiles in parallel with 1-click Premier leaderboard presets to test immediately.',
      },
      {
        num: '02',
        title: 'Direction-aware edge markers',
        detail: 'Highlights higher ADR and KAST alongside lower, faster time-to-damage and tighter preaim.',
      },
      {
        num: '03',
        title: 'Shareable comparison URLs',
        detail: 'Copy a direct link to send your squad or review teammate role overlaps before Premier.',
      },
    ],
    primaryCta: { to: '/compare', label: 'Compare two players' },
    secondaryCta: { to: '/leaderboard', label: 'Pick from leaderboard' },
  },
  {
    id: 'tools',
    label: 'Steam Tools & API',
    shortLabel: 'Tools & API',
    icon: Wrench,
    eyebrow: 'Steam shortcuts · Public API planned',
    statusPill: 'Public API · Coming Soon',
    title: 'One-click Steam shortcuts today. Public API coming soon.',
    description:
      'Jump from any Steam community profile straight to Rated in one click today. External developer API access is not open yet — endpoints remain internal-only while we finalize the public schema.',
    highlights: [
      {
        num: '01',
        title: 'Instant Steam URL shortcut (Live)',
        detail: 'Replace steamcommunity.com with this site’s domain or use our browser bookmarklet on any profile page.',
      },
      {
        num: '02',
        title: 'Public JSON API (Coming Soon · Internal Only)',
        detail: 'External API access and developer keys are not available yet. Preview the planned player telemetry schema on the right.',
      },
      {
        num: '03',
        title: 'Zero-install web workflow',
        detail: 'Works in any desktop or mobile browser with official Steam OpenID sign-in.',
      },
    ],
    primaryCta: { to: '/tools', label: 'Open Steam Tools' },
    secondaryCta: { to: '/methodology', label: 'Methodology & roadmap' },
  },
];

/* ── Bespoke Visual Preview Panels (100% --rg-* tokens, zero raw hex) ── */

function ProfilePreviewPanel() {
  const histogramBars = [42, 58, 51, 74, 66, 88, 79, 92, 68, 84, 96, 81];

  return (
    <div className="space-y-4">
      {/* Top strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-white">
          <BarChart3 size={14} className="text-accent" aria-hidden="true" />
          <span>12-Signal Telemetry Snapshot</span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-success/35 bg-success/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-success">
          <CheckCircle2 size={12} aria-hidden="true" />
          <span>24 Audited Matches</span>
        </span>
      </div>

      {/* Core Audited KPIs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { label: 'ADR', value: '91.4', delta: '▲ +8.2', positive: true, bar: 76, color: 'bg-[var(--rg-series-1)]' },
          { label: 'KAST', value: '75%', delta: '▲ +4%', positive: true, bar: 75, color: 'bg-[var(--rg-series-2)]' },
          { label: 'K/D Ratio', value: '1.28', delta: '▲ +0.14', positive: true, bar: 68, color: 'bg-[var(--rg-series-5)]' },
          { label: 'HS %', value: '52%', delta: '▼ -2%', positive: false, bar: 52, color: 'bg-[var(--rg-series-3)]' },
        ].map((metric) => (
          <div
            key={metric.label}
            className="min-w-0 rounded-xl border border-white/10 bg-[var(--rg-n-900)]/85 p-3"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate font-mono text-[11px] uppercase tracking-wider text-muted">
                {metric.label}
              </span>
              <span
                className={`shrink-0 whitespace-nowrap font-mono text-[11px] font-semibold tabular-nums ${
                  metric.positive ? 'text-success' : 'text-danger'
                }`}
              >
                {metric.delta}
              </span>
            </div>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
              {metric.value}
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
              <div className={`h-full rounded-full ${metric.color}`} style={{ width: `${metric.bar}%` }} />
            </div>
          </div>
        ))}
      </div>

      {/* Mini Match Trend Histogram */}
      <div className="rounded-xl border border-white/10 bg-[var(--rg-n-900)]/80 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-2)]">
            Recent 12-match ADR distribution
          </span>
          <span className="font-mono text-[11px] text-muted">▲ Higher is better</span>
        </div>
        <div className="mt-3 flex h-20 items-end gap-1.5" aria-hidden="true">
          {histogramBars.map((height, idx) => (
            <div
              key={idx}
              className="flex-1 rounded-t-sm transition-[opacity] duration-150 ease-out"
              style={{
                height: `${height}%`,
                background:
                  idx === histogramBars.length - 2
                    ? 'var(--rg-series-1)'
                    : 'color-mix(in srgb, var(--rg-series-2) 72%, transparent)',
              }}
            />
          ))}
        </div>
      </div>

      {/* Experimental Beta Aim Signals */}
      <div className="grid gap-2.5 sm:grid-cols-2">
        {[
          { label: 'Time to Damage', value: '482 ms', hint: '▼ Faster reaction window' },
          { label: 'Preaim Angle', value: '5.4°', hint: '▼ Tighter crosshair placement' },
        ].map((sig) => (
          <div
            key={sig.label}
            className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[var(--rg-n-900)]/80 px-3.5 py-2.5"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-white">{sig.label}</span>
                <BetaBadge />
              </div>
              <p className="mt-0.5 font-mono text-[11px] text-muted">{sig.hint}</p>
            </div>
            <span className="font-mono text-base font-bold tabular-nums text-white">{sig.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const REPLAY_ROUNDS: Record<number, {
  label: string;
  clock: string;
  tick: string;
  killCallouts: string;
  utilityCallouts: string;
  kills: Array<{ ax: number; ay: number; vx: number; vy: number; team: 1 | 2 }>;
  smokes: Array<{ x: number; y: number; r: number; fx: number; fy: number }>;
  flash: { x: number; y: number; fx: number; fy: number; blind: string };
}> = {
  11: {
    label: 'Mid Control Split',
    clock: '01:28',
    tick: '64,820',
    killCallouts: 'Top Mid → Window · Connector → Catwalk',
    utilityCallouts: 'Window · Connector smokes',
    kills: [
      { ax: 67, ay: 46, vx: 40, vy: 46, team: 1 },
      { ax: 50, ay: 52, vx: 54, vy: 42, team: 2 },
    ],
    smokes: [
      { x: 41, y: 46, r: 5.5, fx: 71, fy: 45 },
      { x: 50, y: 50, r: 5.2, fx: 68, fy: 45 },
    ],
    flash: { x: 57, y: 44, fx: 68, fy: 45, blind: '1.9s blind' },
  },
  12: {
    label: 'B Apartments Execute',
    clock: '01:06',
    tick: '71,140',
    killCallouts: 'Apps Balcony → Bench · Short → Market',
    utilityCallouts: 'Market Window · Market Door smokes',
    kills: [
      { ax: 23, ay: 21, vx: 15, vy: 25, team: 1 },
      { ax: 35, ay: 29, vx: 29, vy: 36, team: 1 },
    ],
    smokes: [
      { x: 23, y: 38, r: 5.5, fx: 37, fy: 19 },
      { x: 30, y: 37, r: 5.2, fx: 39, fy: 19 },
    ],
    flash: { x: 24, y: 24, fx: 33, fy: 19, blind: '2.1s blind' },
  },
  13: {
    label: 'A-Site Retake',
    clock: '00:42',
    tick: '77,590',
    killCallouts: 'Jungle → A-Site · Ticket → Default',
    utilityCallouts: 'A Ramp choke smoke',
    kills: [
      { ax: 48, ay: 62, vx: 56, vy: 72, team: 2 },
      { ax: 45, ay: 80, vx: 56, vy: 77, team: 2 },
    ],
    smokes: [
      { x: 61, y: 65, r: 5.5, fx: 46, fy: 62 },
    ],
    flash: { x: 52, y: 70, fx: 46, fy: 62, blind: '1.6s blind' },
  },
  14: {
    label: 'A-Site Execute',
    clock: '01:14',
    tick: '84,210',
    killCallouts: 'Ramp → Stairs · Palace → Ticket · Jungle → Site',
    utilityCallouts: 'CT · Jungle · Stairs smokes',
    kills: [
      { ax: 61, ay: 65, vx: 51, vy: 63, team: 1 },
      { ax: 64, ay: 73, vx: 47, vy: 79, team: 1 },
      { ax: 46, ay: 62, vx: 53, vy: 72, team: 2 },
    ],
    smokes: [
      { x: 45, y: 78, r: 5.5, fx: 74, fy: 64 },
      { x: 48, y: 62, r: 5.2, fx: 74, fy: 62 },
      { x: 53, y: 64, r: 5.2, fx: 73, fy: 65 },
    ],
    flash: { x: 57, y: 69, fx: 67, fy: 64, blind: '2.4s blind' },
  },
  15: {
    label: 'Palace Post-Plant',
    clock: '00:29',
    tick: '91,080',
    killCallouts: 'Palace → Default · Ticket → Triple',
    utilityCallouts: 'Default defuse smoke',
    kills: [
      { ax: 64, ay: 73, vx: 55, vy: 76, team: 1 },
      { ax: 47, ay: 79, vx: 51, vy: 74, team: 2 },
    ],
    smokes: [
      { x: 55, y: 76, r: 5.5, fx: 43, fy: 78 },
    ],
    flash: { x: 56, y: 73, fx: 66, fy: 74, blind: '2.0s blind' },
  },
  16: {
    label: 'A-Ramp Eco Hold',
    clock: '01:32',
    tick: '96,450',
    killCallouts: 'Stairs → A Ramp · Firebox → Tetris',
    utilityCallouts: 'A Ramp defensive smoke',
    kills: [
      { ax: 52, ay: 64, vx: 64, vy: 64, team: 2 },
      { ax: 56, ay: 72, vx: 62, vy: 65, team: 2 },
    ],
    smokes: [
      { x: 63, y: 64, r: 5.5, fx: 52, fy: 64 },
    ],
    flash: { x: 60, y: 65, fx: 48, fy: 62, blind: '2.2s blind' },
  },
};

function ReplayPreviewPanel() {
  const [layer, setLayer] = useState<'kills' | 'utility'>('kills');
  const [activeRound, setActiveRound] = useState<number>(14);

  const rounds = [11, 12, 13, 14, 15, 16];
  const roundData = REPLAY_ROUNDS[activeRound] ?? REPLAY_ROUNDS[14];
  const radarSrc = getMapImage('de_mirage');

  return (
    <div className="space-y-3.5">
      {/* Header + interactive layer switch */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-white">
          <MapIcon size={14} className="text-accent" aria-hidden="true" />
          <span>de_mirage · Round {activeRound} · {roundData.label}</span>
        </div>
        <SegmentedControl
          label="2D replay map layer"
          size="sm"
          value={layer}
          onChange={(next) => setLayer(next as 'kills' | 'utility')}
        >
          <SegmentedControlItem value="kills" label="Kill Heatmap" />
          <SegmentedControlItem value="utility" label="Utility Layer" />
        </SegmentedControl>
      </div>

      {/* Real CS2 Mirage Radar Canvas + Tactical Telemetry Overlay (1:1 square matching 1024x1024 radar) */}
      <div className="overflow-hidden rounded-xl border border-white/10 bg-[var(--rg-n-950)]">
        <div className="relative flex flex-col items-center justify-center px-3 pt-10 pb-2 sm:pt-3">
          {/* Top-left tactical HUD badge */}
          <div className="pointer-events-none absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[var(--rg-n-950)]/90 px-2.5 py-1 font-mono text-[11px] font-semibold text-white backdrop-blur-sm">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
            <span>
              {layer === 'kills'
                ? `${roundData.kills.length} duels plotted`
                : `${roundData.smokes.length} ${roundData.smokes.length === 1 ? 'smoke' : 'smokes'} · 1 flash`}
            </span>
          </div>

          {/* Top-right callout readout */}
          <div className="pointer-events-none absolute right-3 top-3 z-10 hidden max-w-[60%] truncate rounded-md border border-white/10 bg-[var(--rg-n-950)]/85 px-2.5 py-1 font-mono text-[11px] text-[var(--rg-text-2)] backdrop-blur-sm sm:block">
            {layer === 'kills' ? roundData.killCallouts : roundData.utilityCallouts}
          </div>

          <div className="relative aspect-square w-full max-w-[360px] overflow-hidden">
            {radarSrc && (
              <img
                src={radarSrc}
                alt="Mirage top-down tactical radar"
                className="h-full w-full object-contain opacity-95"
              />
            )}

            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="xMidYMid meet"
              className="absolute inset-0 h-full w-full"
              role="img"
              aria-label={`Mirage 2D radar showing ${layer === 'kills' ? 'kill heatmap and duel vectors' : 'smoke and flash utility coverage'} in round ${activeRound}`}
            >
              <defs>
                <radialGradient id="rg-heat-lime">
                  <stop offset="0%" stopColor="var(--rg-series-1)" stopOpacity="0.48" />
                  <stop offset="55%" stopColor="var(--rg-series-1)" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="var(--rg-series-1)" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="rg-heat-blue">
                  <stop offset="0%" stopColor="var(--rg-series-2)" stopOpacity="0.46" />
                  <stop offset="55%" stopColor="var(--rg-series-2)" stopOpacity="0.15" />
                  <stop offset="100%" stopColor="var(--rg-series-2)" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="rg-smoke-cloud">
                  <stop offset="0%" stopColor="var(--rg-n-100)" stopOpacity="0.42" />
                  <stop offset="68%" stopColor="var(--rg-info)" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="var(--rg-info)" stopOpacity="0" />
                </radialGradient>
              </defs>

              {layer === 'kills' ? (
                <>
                  {roundData.kills.map((k, idx) => (
                    <g key={idx}>
                      <circle
                        cx={k.vx}
                        cy={k.vy}
                        r="7.5"
                        fill={k.team === 1 ? 'url(#rg-heat-lime)' : 'url(#rg-heat-blue)'}
                      />
                      <line
                        x1={k.ax}
                        y1={k.ay}
                        x2={k.vx}
                        y2={k.vy}
                        stroke="var(--rg-n-950)"
                        strokeWidth="1.05"
                        opacity="0.55"
                      />
                      <line
                        x1={k.ax}
                        y1={k.ay}
                        x2={k.vx}
                        y2={k.vy}
                        stroke={k.team === 1 ? 'var(--rg-series-1)' : 'var(--rg-series-2)'}
                        strokeWidth="0.6"
                        strokeDasharray="1.6 1.1"
                        opacity="0.95"
                      />
                      <circle
                        cx={k.ax}
                        cy={k.ay}
                        r="1.75"
                        fill={k.team === 1 ? 'var(--rg-series-1)' : 'var(--rg-series-2)'}
                        stroke="var(--rg-n-950)"
                        strokeWidth="0.6"
                      />
                      <g stroke="var(--rg-n-950)" strokeWidth="1.2" strokeLinecap="round">
                        <line x1={k.vx - 1.25} y1={k.vy - 1.25} x2={k.vx + 1.25} y2={k.vy + 1.25} />
                        <line x1={k.vx + 1.25} y1={k.vy - 1.25} x2={k.vx - 1.25} y2={k.vy + 1.25} />
                      </g>
                      <g stroke="var(--rg-bad)" strokeWidth="0.68" strokeLinecap="round">
                        <line x1={k.vx - 1.25} y1={k.vy - 1.25} x2={k.vx + 1.25} y2={k.vy + 1.25} />
                        <line x1={k.vx + 1.25} y1={k.vy - 1.25} x2={k.vx - 1.25} y2={k.vy + 1.25} />
                      </g>
                    </g>
                  ))}
                </>
              ) : (
                <>
                  {roundData.smokes.map((s, idx) => (
                    <g key={idx}>
                      <line
                        x1={s.fx}
                        y1={s.fy}
                        x2={s.x}
                        y2={s.y}
                        stroke="var(--rg-info)"
                        strokeWidth="0.55"
                        strokeDasharray="1.6 1.2"
                        opacity="0.85"
                      />
                      <circle
                        cx={s.fx}
                        cy={s.fy}
                        r="0.95"
                        fill="var(--rg-info)"
                        stroke="var(--rg-n-950)"
                        strokeWidth="0.45"
                      />
                      <circle cx={s.x} cy={s.y} r={s.r * 1.35} fill="url(#rg-smoke-cloud)" />
                      <circle
                        cx={s.x}
                        cy={s.y}
                        r={s.r}
                        fill="none"
                        stroke="var(--rg-info)"
                        strokeWidth="0.5"
                        strokeDasharray="1.5 1"
                        opacity="0.88"
                      />
                    </g>
                  ))}
                  <line
                    x1={roundData.flash.fx}
                    y1={roundData.flash.fy}
                    x2={roundData.flash.x}
                    y2={roundData.flash.y}
                    stroke="var(--rg-warn)"
                    strokeWidth="0.6"
                    opacity="0.9"
                  />
                  <circle
                    cx={roundData.flash.x}
                    cy={roundData.flash.y}
                    r="4"
                    fill="var(--rg-warn)"
                    opacity="0.26"
                    stroke="var(--rg-warn)"
                    strokeWidth="0.55"
                    strokeDasharray="1.2 1"
                  />
                  <circle
                    cx={roundData.flash.x}
                    cy={roundData.flash.y}
                    r="1.35"
                    fill="var(--rg-warn)"
                    stroke="var(--rg-n-950)"
                    strokeWidth="0.45"
                  />
                </>
              )}
            </svg>
          </div>
        </div>

        {/* Legend bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[var(--rg-n-900)]/90 px-3.5 py-2.5 font-mono text-[11px] text-muted">
          <div className="flex flex-wrap items-center gap-3.5">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[var(--rg-series-1)]" aria-hidden="true" />
              Team A
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[var(--rg-series-2)]" aria-hidden="true" />
              Team B
            </span>
            {layer === 'kills' ? (
              <span className="inline-flex items-center gap-1.5 text-danger">
                <span className="size-2 rounded-full bg-danger" aria-hidden="true" />
                Elimination
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[var(--rg-warn)]">
                <span className="size-2 rounded-full bg-[var(--rg-warn)]" aria-hidden="true" />
                Flash ({roundData.flash.blind})
              </span>
            )}
          </div>
          <span className="tabular-nums text-[var(--rg-text-2)]">{roundData.clock} · Tick {roundData.tick}</span>
        </div>
      </div>

      {/* Round Scrubber */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[var(--rg-n-900)]/80 px-3 py-2.5">
        <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
          Round timeline
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {rounds.map((r) => {
            const isSelected = r === activeRound;
            return (
              <button
                key={r}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setActiveRound(r)}
                className={`cursor-pointer rounded-md border px-2 py-1 font-mono text-[11px] font-semibold tabular-nums transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.97] ${
                  isSelected
                    ? 'border-accent bg-accent text-[var(--rg-on-accent)]'
                    : 'border-white/10 bg-[var(--rg-surface)] text-[var(--rg-text-2)] hover:border-accent/45 hover:text-white'
                }`}
              >
                R{r}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function AuditPreviewPanel() {
  const checks = [
    {
      title: 'ADR Reconciliation',
      status: 'consistent' as const,
      detail: 'Tick damage events match scoreboard totals within 0.0% delta.',
    },
    {
      title: 'KAST Coverage',
      status: 'consistent' as const,
      detail: 'All 24 played rounds verified for Kill, Assist, Survival, or Trade.',
    },
    {
      title: 'Opponent-Only Kills',
      status: 'consistent' as const,
      detail: 'Team kills and map deaths excluded from kills and counted as deaths.',
    },
    {
      title: 'Aim & Duel Timing',
      status: 'beta' as const,
      detail: 'Filtered for smoke occlusion, flash blindness, and wallbangs.',
    },
  ];

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-white">
          <ShieldCheck size={14} className="text-accent" aria-hidden="true" />
          <span>Match Audit Pipeline · v1</span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-success/35 bg-success/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-success">
          <CheckCircle2 size={12} aria-hidden="true" />
          <span>Verified demo</span>
        </span>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {checks.map((item) => (
          <div
            key={item.title}
            className="rounded-xl border border-white/10 bg-[var(--rg-n-900)]/85 p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white">{item.title}</span>
              {item.status === 'consistent' ? (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-success">
                  <CheckCircle2 size={12} aria-hidden="true" />
                  <span>Verified</span>
                </span>
              ) : (
                <BetaBadge />
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--rg-text-2)]">{item.detail}</p>
          </div>
        ))}
      </div>

      {/* Primary Verified Demo Callout */}
      <div className="flex items-start gap-3 rounded-xl border border-success/35 bg-success/10 px-3.5 py-3">
        <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
        <div className="text-xs leading-relaxed text-[var(--rg-text)]">
          <span className="font-mono text-[11px] font-semibold text-success">
            Verified demo
          </span>{' '}
          is the primary state for full parsed CS2 demos that pass ADR and KAST round-ledger checks. Expired Valve replays are marked transparently as{' '}
          <span className="font-mono text-[11px] font-semibold text-[var(--rg-warn)]">
            Partial data
          </span>
          , and experimental signals remain statistical context — never automated verdicts.
        </div>
      </div>
    </div>
  );
}

function CoachPreviewPanel() {
  const takeaways = [
    {
      tag: 'Opening Duels',
      badge: '▲ Strength',
      badgeClass: 'border-success/35 bg-success/10 text-success',
      summary: 'Won 64% of T-side Mid peeks on Ancient with an average 475 ms time to damage.',
      rounds: 'Rounds 4, 7, 11, 18',
    },
    {
      tag: 'Utility Conversion',
      badge: '▼ Focus area',
      badgeClass: 'border-danger/35 bg-danger/10 text-danger',
      summary: 'Died with 1.8 unspent grenades on CT retakes. Throw pop-flash before swinging Donut.',
      rounds: 'Rounds 15, 19, 21',
    },
    {
      tag: 'Economy Alignment',
      badge: '✓ Solid',
      badgeClass: 'border-accent/35 bg-accent/10 text-accent',
      summary: '92% synchronized team buys kept full utility ready for late-half gun rounds.',
      rounds: 'Full match',
    },
  ];

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <Sparkles size={14} className="text-accent" aria-hidden="true" />
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-white">
            AI Match Coach Report
          </span>
          <BetaBadge />
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-success/35 bg-success/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-success">
          <span>W · Ancient 13–10</span>
        </span>
      </div>

      <div className="space-y-2.5">
        {takeaways.map((item) => (
          <div
            key={item.tag}
            className="rounded-xl border border-white/10 bg-[var(--rg-n-900)]/85 p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-white">{item.tag}</span>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${item.badgeClass}`}
              >
                {item.badge}
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--rg-text-2)]">{item.summary}</p>
            <p className="mt-1.5 font-mono text-[11px] text-muted">Evidence: {item.rounds}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function ComparePreviewPanel() {
  const rows: Array<{
    label: string;
    a: string;
    b: string;
    aPct: number;
    bPct: number;
    winner: 'a' | 'b';
    direction: 'higher' | 'lower';
    beta?: boolean;
  }> = [
    { label: 'ADR', a: '94.2', b: '81.6', aPct: 86, bPct: 72, winner: 'a', direction: 'higher' },
    { label: 'KAST %', a: '76%', b: '71%', aPct: 76, bPct: 71, winner: 'a', direction: 'higher' },
    { label: 'HS %', a: '49%', b: '56%', aPct: 49, bPct: 56, winner: 'b', direction: 'higher' },
    {
      label: 'Time to Damage',
      a: '468 ms',
      b: '512 ms',
      aPct: 82,
      bPct: 68,
      winner: 'a',
      direction: 'lower',
      beta: true,
    },
    {
      label: 'Preaim Angle',
      a: '5.1°',
      b: '6.4°',
      aPct: 80,
      bPct: 64,
      winner: 'a',
      direction: 'lower',
      beta: true,
    },
  ];

  return (
    <div className="space-y-3.5">
      {/* Player A vs Player B Header */}
      <div className="grid grid-cols-2 gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[var(--rg-n-900)]/85 px-3 py-2">
          <span className="size-2.5 shrink-0 rounded-full bg-[var(--rg-series-1)]" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-white">Player A · Rifler</p>
            <p className="font-mono text-[11px] tabular-nums text-muted">21,450 Premier</p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[var(--rg-n-900)]/85 px-3 py-2">
          <span className="size-2.5 shrink-0 rounded-full bg-[var(--rg-series-2)]" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-white">Player B · AWPer</p>
            <p className="font-mono text-[11px] tabular-nums text-muted">19,820 Premier</p>
          </div>
        </div>
      </div>

      {/* Proportional Comparison Rows */}
      <div className="space-y-2.5">
        {rows.map((row) => (
          <div
            key={row.label}
            className="rounded-xl border border-white/10 bg-[var(--rg-n-900)]/75 px-3.5 py-2.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span
                className={`font-mono font-bold tabular-nums ${
                  row.winner === 'a' ? 'text-success' : 'text-[var(--rg-text-2)]'
                }`}
              >
                {row.winner === 'a' ? (row.direction === 'lower' ? '▼ ' : '▲ ') : ''}
                {row.a}
              </span>

              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-muted">
                <span>{row.label}</span>
                {row.beta && <BetaBadge />}
              </span>

              <span
                className={`font-mono font-bold tabular-nums ${
                  row.winner === 'b' ? 'text-success' : 'text-[var(--rg-text-2)]'
                }`}
              >
                {row.b}
                {row.winner === 'b' ? (row.direction === 'lower' ? ' ▼' : ' ▲') : ''}
              </span>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-1.5" aria-hidden="true">
              <div className="flex justify-end overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-1.5 rounded-full bg-[var(--rg-series-1)]"
                  style={{ width: `${row.aPct}%` }}
                />
              </div>
              <div className="overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-1.5 rounded-full bg-[var(--rg-series-2)]"
                  style={{ width: `${row.bPct}%` }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[var(--rg-n-950)]/80 px-3 py-2 font-mono text-[11px] text-muted">
        <span className="truncate">/compare?a=76561198…&amp;b=76561199…</span>
        <span className="shrink-0 text-accent">Shareable link</span>
      </div>
    </div>
  );
}

function ToolsPreviewPanel() {
  return (
    <div className="space-y-3.5">
      {/* Terminal Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-white">
          <Terminal size={14} className="text-accent" aria-hidden="true" />
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[var(--rg-text-2)]">PREVIEW</span>
          <span className="text-[var(--rg-text-2)]">Planned Public Schema</span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-[var(--rg-warn)] bg-[var(--rg-warn-soft)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--rg-warn)]">
          <Clock size={12} aria-hidden="true" />
          <span>Coming Soon · Internal Only</span>
        </span>
      </div>

      {/* Honest Roadmap Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-dashed border-[var(--rg-warn)]/45 bg-[var(--rg-warn-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--rg-text)]">
        <Info size={15} className="mt-0.5 shrink-0 text-[var(--rg-warn)]" aria-hidden="true" />
        <span>
          External developer API access and API keys are not open yet. Endpoints currently power Rated internally while we finalize the public schema below.
        </span>
      </div>

      {/* Planned JSON Schema Preview */}
      <pre className="overflow-x-auto rounded-xl border border-white/10 bg-[var(--rg-n-950)] p-4 font-mono text-xs leading-relaxed text-[var(--rg-text-2)]">
        <code>
          <span className="text-muted">{'// Planned public response preview (not yet open externally)'}</span>
          {'\n'}
          <span className="text-muted">{'{'}</span>
          {'\n  '}
          <span className="text-[var(--rg-series-2)]">&quot;steamId&quot;</span>
          <span className="text-muted">: </span>
          <span className="text-accent">&quot;76561198000000001&quot;</span>
          <span className="text-muted">,</span>
          {'\n  '}
          <span className="text-[var(--rg-series-2)]">&quot;auditStatus&quot;</span>
          <span className="text-muted">: </span>
          <span className="text-success">&quot;consistent&quot;</span>
          <span className="text-muted">,</span>
          {'\n  '}
          <span className="text-[var(--rg-series-2)]">&quot;auditedMatches&quot;</span>
          <span className="text-muted">: </span>
          <span className="text-white">48</span>
          <span className="text-muted">,</span>
          {'\n  '}
          <span className="text-[var(--rg-series-2)]">&quot;fundamentals&quot;</span>
          <span className="text-muted">: {'{ '}</span>
          <span className="text-[var(--rg-series-2)]">&quot;adr&quot;</span>
          <span className="text-muted">: </span>
          <span className="text-white">91.4</span>
          <span className="text-muted">, </span>
          <span className="text-[var(--rg-series-2)]">&quot;kast&quot;</span>
          <span className="text-muted">: </span>
          <span className="text-white">75.2</span>
          <span className="text-muted">{' },'}</span>
          {'\n  '}
          <span className="text-[var(--rg-series-2)]">&quot;betaSignals&quot;</span>
          <span className="text-muted">: {'{ '}</span>
          <span className="text-[var(--rg-series-2)]">&quot;timeToDamageMs&quot;</span>
          <span className="text-muted">: </span>
          <span className="text-[var(--rg-warn)]">482</span>
          <span className="text-muted">, </span>
          <span className="text-[var(--rg-series-2)]">&quot;preaimDeg&quot;</span>
          <span className="text-muted">: </span>
          <span className="text-[var(--rg-warn)]">5.4</span>
          <span className="text-muted">{' }'}</span>
          {'\n'}
          <span className="text-muted">{'}'}</span>
        </code>
      </pre>

      {/* Steam 1-Click URL Shortcut Preview (Live Today) */}
      <Link
        to="/tools"
        className="rated-interactive group flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[var(--rg-n-900)]/85 px-3.5 py-2.5 transition-[border-color,background-color] duration-150 ease-out hover:border-accent/50"
      >
        <div className="flex items-center gap-2 text-xs text-[var(--rg-text-2)]">
          <Code2 size={14} className="shrink-0 text-accent" aria-hidden="true" />
          <span>Available now · 1-click Steam shortcut:</span>
        </div>
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-white group-hover:text-accent">
          <span>
            <span className="text-accent">/id/</span>your-steam-name
          </span>
          <ArrowUpRight size={13} aria-hidden="true" />
        </span>
      </Link>
    </div>
  );
}

const PREVIEW_PANELS: Record<TabId, () => ReactNode> = {
  profile: () => <ProfilePreviewPanel />,
  replay: () => <ReplayPreviewPanel />,
  audit: () => <AuditPreviewPanel />,
  coach: () => <CoachPreviewPanel />,
  compare: () => <ComparePreviewPanel />,
  tools: () => <ToolsPreviewPanel />,
};

export default function PlatformShowcase() {
  const [activeId, setActiveId] = useState<TabId>('profile');
  const shouldReduceMotion = useReducedMotion();

  const activeIndex = SHOWCASE_TABS.findIndex((t) => t.id === activeId);
  const activeTab = SHOWCASE_TABS[activeIndex] ?? SHOWCASE_TABS[0];

  return (
    <section aria-labelledby="platform-showcase-title" className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-widest text-accent">
            <Activity size={13} aria-hidden="true" />
            <span>Platform showcase</span>
          </div>
          <h2
            id="platform-showcase-title"
            className="mt-3 font-display text-2xl font-bold leading-[1.1] tracking-tight text-white normal-case sm:text-3xl lg:text-4xl"
          >
            Everything regarding Counter-Strike analytics in one platform.
          </h2>
        </div>

        <p className="max-w-md text-xs leading-relaxed text-[var(--rg-text-2)] sm:text-sm">
          Explore six integrated CS2 modules — from 12-signal player profiles and 2D map heatmaps to audited demos, AI coaching, and instant head-to-head comparisons.
        </p>
      </div>

      {/* Native Astryx Tab Bar */}
      <div className="rounded-2xl border border-[var(--rg-border)] bg-[var(--rg-n-900)]/90 px-2 pt-1">
        <TabList
          value={activeTab.id}
          onChange={(val) => setActiveId(val as TabId)}
          role="tablist"
          aria-label="Rated platform capabilities"
          size="md"
        >
          {SHOWCASE_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <Tab
                key={tab.id}
                value={tab.id}
                label={tab.label}
                panelId={`showcase-panel-${tab.id}`}
                icon={<Icon size={15} aria-hidden="true" />}
              />
            );
          })}
        </TabList>
      </div>

      {/* Active Tab Panel — 2-Column Layout */}
      <div
        id={`showcase-panel-${activeTab.id}`}
        role="tabpanel"
        aria-label={activeTab.label}
        className="overflow-hidden rounded-2xl border border-[var(--rg-border-strong)] bg-[var(--rg-surface)]/92 shadow-2xl backdrop-blur-xl"
      >
        <motion.div
          key={activeTab.id}
          initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, transform: 'translateY(6px)' }}
          animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, transform: 'translateY(0px)' }}
          transition={{ duration: 0.16, ease: EASE_OUT }}
          className="grid items-center gap-8 p-5 sm:p-7 lg:grid-cols-12 lg:gap-10 lg:p-8"
        >
          {/* Left Column: Narrative + 01/02/03 Highlights + CTAs */}
          <div className="space-y-5 lg:col-span-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-accent">
                {activeTab.eyebrow}
              </span>
              {activeTab.isBeta && <BetaBadge />}
              {activeTab.statusPill && (
                <span className="inline-flex items-center rounded-full border border-dashed border-[var(--rg-warn)] bg-[var(--rg-warn-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-warn)]">
                  {activeTab.statusPill}
                </span>
              )}
            </div>

            <h3 className="font-display text-2xl font-bold leading-[1.12] tracking-tight text-white normal-case sm:text-[1.75rem]">
              {activeTab.title}
            </h3>

            <p className="text-sm leading-relaxed text-[var(--rg-text-2)]">
              {activeTab.description}
            </p>

            <ol className="space-y-3 pt-1">
              {activeTab.highlights.map((item) => (
                <li key={item.num} className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex shrink-0 items-center justify-center rounded-md border border-accent/30 bg-accent/10 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-accent">
                    {item.num}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--rg-text-2)]">
                      {item.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <ActionLink
                to={activeTab.primaryCta.to}
                label={activeTab.primaryCta.label}
                variant="primary"
                endContent={<ArrowRight size={16} />}
              />
              {activeTab.secondaryCta && (
                <ActionLink
                  to={activeTab.secondaryCta.to}
                  label={activeTab.secondaryCta.label}
                  variant="secondary"
                />
              )}
            </div>
          </div>

          {/* Right Column: Bespoke Dark-Glass Visual Preview Panel */}
          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-white/10 bg-[var(--rg-n-950)]/75 p-4 shadow-inner sm:p-5">
              {PREVIEW_PANELS[activeTab.id]()}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
