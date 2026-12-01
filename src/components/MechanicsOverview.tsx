import { useRef, useState } from 'react';
import { ChevronDown, CircleHelp, ArrowUpRight, X, Map as MapIcon, GitCompareArrows } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { mapName } from './MatchCard';
import { getMapImage } from '../lib/mapImages';
import { getRelativeTime } from '../lib/displayHelpers';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { InfoTip } from '@astryxdesign/core/InfoTip';
import { Popover } from '@astryxdesign/core/Popover';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { useChartAnimation } from '../lib/useChartAnimation';
import BetaBadge from './BetaBadge';

import {
  MIN_PROFILE_MATCHES,
  profileAverage,
  profileMetricEntries,
  profileMetrics,
  profileSampleLabel,
  type ProfileMetric,
  type ProfileSample,
} from '../lib/profileSample';

export type MechanicsSampleWindow = 10 | 30 | 90;

export interface MechanicsOverviewProps {
  matches: (ProfileSample & { map?: string; id?: string; result?: string; score?: string })[];
  compareTo?: string;
  sampleWindow?: MechanicsSampleWindow;
  onSampleWindowChange?: (window: MechanicsSampleWindow) => void;
}

const HISTOGRAM_BINS = 24;

interface MetricDistConfig {
  min: number;
  max: number;
  soft: number;
  hard: number;
  extreme: 'low' | 'high';
}

const METRIC_DIST_CONFIG: Record<string, MetricDistConfig> = {
  'Time to damage': { min: 220, max: 780, soft: 390, hard: 320, extreme: 'low' },
  'Reaction time': { min: 150, max: 600, soft: 270, hard: 215, extreme: 'low' },
  'Crosshair placement': { min: 1, max: 18, soft: 4.5, hard: 3.0, extreme: 'low' },
  Preaim: { min: 1, max: 20, soft: 5.5, hard: 3.5, extreme: 'low' },
  'K/D ratio': { min: 0.2, max: 2.8, soft: 1.9, hard: 2.3, extreme: 'high' },
  ADR: { min: 30, max: 150, soft: 115, hard: 132, extreme: 'high' },
  Accuracy: { min: 5, max: 42, soft: 30, hard: 36, extreme: 'high' },
  'Head accuracy': { min: 0, max: 35, soft: 22, hard: 28, extreme: 'high' },
  'Wallbang kills': { min: 0, max: 20, soft: 10, hard: 15, extreme: 'high' },
  'Smoke kills': { min: 0, max: 22, soft: 12, hard: 17, extreme: 'high' },
  Rating: { min: 0.4, max: 2.0, soft: 1.55, hard: 1.78, extreme: 'high' },
  KAST: { min: 35, max: 100, soft: 86, hard: 93, extreme: 'high' },
};

const KNOWN_MAP_ICONS = new Set([
  'ancient',
  'anubis',
  'cache',
  'dust2',
  'inferno',
  'mirage',
  'nuke',
  'overpass',
  'train',
  'vertigo',
]);

function mapIconSrc(rawMap?: string): string | null {
  if (!rawMap) return null;
  const key = rawMap.toLowerCase().replace(/^(de|cs)_/, '');
  if (key === 'cbble' || key === 'cobblestone') return '/maps/icons/de_cbble.png';
  return KNOWN_MAP_ICONS.has(key) ? `/maps/icons/de_${key}.webp` : null;
}

type DistEntry = {
  value: number;
  match: ProfileSample & { map?: string; id?: string; result?: string; score?: string };
};

function buildDistribution(entries: DistEntry[], label: string, average: number) {
  const values = entries.map(e => e.value);
  const cfg = METRIC_DIST_CONFIG[label];
  const min = cfg ? cfg.min : Math.min(...values);
  const max = cfg ? cfg.max : Math.max(...values);
  const span = Math.max(max - min, 0.0001);
  const buckets: DistEntry[][] = Array.from({ length: HISTOGRAM_BINS }, () => []);
  for (const entry of entries) {
    const ratio = (entry.value - min) / span;
    const idx = Math.max(0, Math.min(HISTOGRAM_BINS - 1, Math.floor(ratio * HISTOGRAM_BINS)));
    buckets[idx].push(entry);
  }
  const maxCount = Math.max(1, ...buckets.map(b => b.length));
  const toPct = (v: number) => Math.max(2, Math.min(98, ((v - min) / span) * 100));
  const totalValues = Math.max(1, entries.length);

  const bins = buckets.map((binEntries, idx) => {
    const count = binEntries.length;
    const binStart = min + (idx / HISTOGRAM_BINS) * span;
    const binEnd = min + ((idx + 1) / HISTOGRAM_BINS) * span;
    const binMid = (binStart + binEnd) / 2;
    let zone: 'normal' | 'soft' | 'hard' = 'normal';
    if (cfg) {
      if (cfg.extreme === 'low') {
        if (binMid <= cfg.hard) zone = 'hard';
        else if (binMid <= cfg.soft) zone = 'soft';
      } else {
        if (binMid >= cfg.hard) zone = 'hard';
        else if (binMid >= cfg.soft) zone = 'soft';
      }
    }
    return {
      count,
      entries: binEntries,
      pct: Math.round((count / totalValues) * 100),
      binStart,
      binEnd,
      heightPct: count === 0 ? 5 : Math.max(18, Math.round((count / maxCount) * 100)),
      zone,
    };
  });

  return {
    bins,
    avgPct: toPct(average),
    softPct: cfg ? toPct(cfg.soft) : null,
    hardPct: cfg ? toPct(cfg.hard) : null,
  };
}

export default function MechanicsOverview({
  matches,
  compareTo,
  sampleWindow,
  onSampleWindowChange,
}: MechanicsOverviewProps) {
  const [internalLimit, setInternalLimit] = useState<MechanicsSampleWindow>(90);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedMap, setSelectedMap] = useState('');
  const [pinnedBar, setPinnedBar] = useState<string | null>(null);
  const location = useLocation();
  const root = useRef<HTMLElement>(null);

  const limit: MechanicsSampleWindow = sampleWindow ?? internalLimit;
  const handleLimitChange = (next: MechanicsSampleWindow) => {
    setInternalLimit(next);
    onSampleWindowChange?.(next);
    setPinnedBar(null);
  };

  const sample = matches
    .filter(match => match.source === 'INTERNAL')
    .sort((left, right) => (right.time ?? 0) - (left.time ?? 0))
    .slice(0, limit);

  const cards = profileMetrics
    .filter(metric => metric.label !== 'Utility damage / match' && metric.label !== 'Headshot kills')
    .map(metric => ({
      metric,
      entries: profileMetricEntries(sample, metric),
    }));

  const activeCard = cards.find(
    card => card.metric.label === selected && card.entries.length >= MIN_PROFILE_MATCHES
  );
  const active = activeCard?.metric;
  const entries = activeCard?.entries ?? [];
  const readyCount = cards.filter(card => card.entries.length >= MIN_PROFILE_MATCHES).length;
  const maps = [...new Set(entries.map(({ match }) => match.map || 'unknown'))];
  const visibleMap = maps.includes(selectedMap) ? selectedMap : maps[0];

  const revision =
    String(limit) + cards.map(card => card.entries.map(entry => entry.value).join(',')).join('|');
  useChartAnimation(root, revision);

  return (
    <section ref={root} aria-labelledby="mechanics-overview" className="min-w-0 p-3.5 sm:p-4">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="mechanics-overview" className="profile-data-heading uppercase tracking-wide">
              Stats overview
            </h2>
            <BetaBadge />
            <Popover
              label="Reading the telemetry"
              width={320}
              placement="below"
              alignment="start"
              presentation="adaptive"
              content={
                <div className="stats-guide space-y-2.5 text-xs">
                  <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-accent)]">
                    Reading the distribution
                  </h3>
                  <p className="text-[var(--rg-text-2)]">
                    Each card plots how this stat was distributed across your analyzed matches — taller bars mean more matches landed in that range.
                  </p>
                  <ul className="space-y-1 text-[var(--rg-text-2)]">
                    <li className="flex items-center gap-2">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: 'color-mix(in srgb, var(--rg-series-2) 78%, var(--rg-accent))' }}
                        aria-hidden="true"
                      />
                      <span><strong className="text-white">Normal</strong> — within typical CS2 range</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="size-2 shrink-0 rounded-full bg-[var(--rg-warn)]" aria-hidden="true" />
                      <span><strong className="text-white">Elevated</strong> — past the soft review threshold</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="size-2 shrink-0 rounded-full bg-[var(--rg-bad)]" aria-hidden="true" />
                      <span><strong className="text-white">Outlier</strong> — past the hard review threshold</span>
                    </li>
                  </ul>
                  <div className="space-y-1 border-t border-white/10 pt-2 font-mono text-[11px] text-[var(--rg-text-3)]">
                    <p><span className="text-[var(--rg-warn)]">- -</span> Soft threshold · <span className="text-[var(--rg-bad)]">- -</span> Hard threshold</p>
                    <p><span className="font-bold text-[var(--rg-accent)]">◆|</span> Player overall value · Click any bar for matches</p>
                  </div>
                </div>
              }
            >
              <button
                type="button"
                aria-label="How to read the stats overview"
                className="stats-help"
              >
                <CircleHelp size={15} aria-hidden="true" />
              </button>
            </Popover>
          </div>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
            {sample.length} analyzed
            <span className="mx-1.5 text-[var(--rg-border-strong)]">/</span>
            <span className="text-[var(--rg-good)]">
              {readyCount}/{cards.length} active
            </span>
            <span className="hidden sm:inline"> · Click card for map split</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {compareTo && (
            <Link
              to={compareTo}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-[color-mix(in_srgb,var(--rg-accent)_40%,transparent)] bg-[color-mix(in_srgb,var(--rg-accent)_10%,transparent)] px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-accent)] transition-colors duration-150 ease-out hover:border-[var(--rg-accent)] hover:bg-[color-mix(in_srgb,var(--rg-accent)_18%,transparent)] focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
            >
              <GitCompareArrows size={13} aria-hidden="true" />
              vs Compare
            </Link>
          )}
          <SegmentedControl
            label="Performance sample"
            size="sm"
            value={String(limit)}
            onChange={value => handleLimitChange(Number(value) as MechanicsSampleWindow)}
          >
            {([10, 30, 90] as const).map(count => (
              <SegmentedControlItem key={count} value={String(count)} label={'Last ' + count} />
            ))}
          </SegmentedControl>
        </div>
      </header>

      <dl className="stats-overview-grid">
        {cards.map(({ metric, entries: cardEntries }) => {
          const values = cardEntries.map(entry => entry.value);
          const average = profileAverage(values);
          const directionCue =
            metric.direction === 'lower'
              ? 'Lower is better'
              : metric.direction === 'higher'
                ? 'Higher is better'
                : null;
          const metricHelp = (
            <div className="rg-quality-tooltip space-y-1">
              <strong>
                {metric.label}
                {directionCue ? ` · ${directionCue}` : ''}
              </strong>
              <p>{metric.plainEnglish}</p>
              {metric.proNote && <p className="font-mono text-[11px]">{metric.proNote}</p>}
            </div>
          );

          if (average === null) {
            const pct = Math.min(100, Math.round((values.length / MIN_PROFILE_MATCHES) * 100));
            return (
              <div
                key={metric.label}
                data-animate-card
                className="profile-stat-tile stats-card stats-card-pending !p-2.5 sm:!p-3"
              >
                <dt className="flex min-h-5 items-center justify-between gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-[var(--rg-text-2)]">
                  <span className="flex min-w-0 flex-wrap items-center gap-1 leading-tight">
                    <span className="truncate">{metric.label}</span>
                    {metric.beta && <BetaBadge />}
                  </span>
                  <span className="flex shrink-0 items-center">
                    <InfoTip label={`About ${metric.label}`} size="sm" content={metricHelp} />
                  </span>
                </dt>
                <dd className="mt-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-[var(--rg-text-3)]">
                      Need {MIN_PROFILE_MATCHES}m
                    </span>
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--rg-text)]">
                      {values.length}/{MIN_PROFILE_MATCHES}
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuenow={values.length}
                    aria-valuemin={0}
                    aria-valuemax={MIN_PROFILE_MATCHES}
                    aria-label={metric.label + ' sample progress'}
                    className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--rg-n-50)_10%,transparent)]"
                  >
                    <div
                      className="h-full rounded-full bg-[var(--rg-accent)] transition-[width] duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </dd>
              </div>
            );
          }

          const dist = buildDistribution(cardEntries, metric.label, average);
          const isSelected = selected === metric.label;

          return (
            <div
              key={metric.label}
              data-animate-card
              data-selected={isSelected}
              className="group/card profile-stat-tile stats-card !rounded-lg !border-white/8 !border-l-2 !border-l-white/15 !bg-[var(--rg-n-950)]/55 !px-3 !py-2.5 transition-colors duration-150 hover:!border-white/20 hover:!border-l-[var(--rg-accent)] data-[selected=true]:!border-l-[var(--rg-accent)]"
            >
              <dt className="flex min-h-4 items-center justify-between gap-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--rg-text-3)]">
                <button
                  type="button"
                  aria-expanded={isSelected}
                  aria-controls="mechanics-map-detail"
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded text-left transition-colors duration-150 ease-out hover:text-[var(--rg-accent)] focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)] aria-expanded:text-[var(--rg-accent)] after:absolute after:inset-0 after:rounded-lg"
                  onClick={() => {
                    setSelected(isSelected ? null : metric.label);
                    setSelectedMap('');
                  }}
                >
                  <span className="truncate">{metric.label}</span>
                  {metric.beta && <BetaBadge />}
                </button>
              </dt>

              <dd className="mt-2 flex items-end justify-between gap-3">
                <Tooltip content={metricHelp} delay={120}>
                  <span className="stats-card-value relative z-20 shrink-0 !text-[1.35rem] leading-none tabular-nums">
                    {average.toFixed(metric.digits)}
                    {metric.unit && (
                      <small className="ml-0.5 text-xs font-semibold text-[var(--rg-text-2)]">
                        {metric.unit}
                      </small>
                    )}
                  </span>
                </Tooltip>

                <div
                  role="group"
                  aria-label={`${metric.label} distribution across ${values.length} matches`}
                  className="relative z-20 flex h-9 min-w-0 flex-1 items-end gap-[1.5px] border-b border-white/10 pb-[1px]"
                >
                  {dist.softPct !== null && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 z-10 border-l border-dashed border-[var(--rg-warn)]/70"
                      style={{ left: `${dist.softPct}%` }}
                    />
                  )}
                  {dist.hardPct !== null && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 z-10 border-l border-dashed border-[var(--rg-bad)]/75"
                      style={{ left: `${dist.hardPct}%` }}
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 z-20 w-[1.5px] bg-[var(--rg-accent)]"
                    style={{ left: `${dist.avgPct}%` }}
                  >
                    <span className="absolute -left-[2.25px] -top-[2px] size-1.5 rotate-45 bg-[var(--rg-accent)]" />
                  </div>
                  {dist.bins.map((bin, idx) => {
                    const rangeLabel = `${bin.binStart.toFixed(metric.digits)}–${bin.binEnd.toFixed(metric.digits)}${metric.unit || ''}`;
                    const barColor =
                      bin.count === 0
                        ? 'color-mix(in srgb, var(--rg-n-50) 6%, transparent)'
                        : bin.zone === 'hard'
                          ? 'var(--rg-bad)'
                          : bin.zone === 'soft'
                            ? 'var(--rg-warn)'
                            : 'color-mix(in srgb, var(--rg-series-2) 78%, var(--rg-accent))';

                    const barHeightPx =
                      bin.count === 0 ? 2 : Math.max(5, Math.round((bin.heightPct / 100) * 34));

                    if (bin.count === 0) {
                      return (
                        <span
                          key={idx}
                          aria-hidden="true"
                          className="relative z-[5] flex h-9 flex-1 items-end"
                        >
                          <span
                            data-animate-bar
                            className="block w-full rounded-t-[1px]"
                            style={{ height: `${barHeightPx}px`, backgroundColor: barColor }}
                          />
                        </span>
                      );
                    }

                    const popoverContent = (
                      <div className="min-w-[240px] max-w-[280px] text-xs">
                        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-2 font-mono text-[11px] uppercase tracking-wider">
                          <span className="font-bold text-white">
                            {bin.count} {bin.count === 1 ? 'Match' : 'Matches'}
                          </span>
                          <span className="tabular-nums text-[var(--rg-text-3)]">{rangeLabel}</span>
                        </div>
                        <ul className="mt-1.5 max-h-56 divide-y divide-white/5 overflow-y-auto pr-0.5">
                          {bin.entries.map((entry, eIdx) => {
                            const icon = mapIconSrc(entry.match.map);
                            const res = String(entry.match.result || '').toUpperCase();
                            const resLetter = res === 'WIN' ? 'W' : res === 'LOSS' ? 'L' : res === 'TIE' ? 'D' : null;
                            const resTone =
                              res === 'WIN'
                                ? 'bg-[var(--rg-good-soft)] text-[var(--rg-good)]'
                                : res === 'LOSS'
                                  ? 'bg-[var(--rg-bad-soft)] text-[var(--rg-bad)]'
                                  : 'bg-white/10 text-[var(--rg-text-2)]';
                            const scoreTone =
                              res === 'WIN'
                                ? 'text-[var(--rg-good)]'
                                : res === 'LOSS'
                                  ? 'text-[var(--rg-bad)]'
                                  : 'text-[var(--rg-text-2)]';
                            const when = entry.match.time
                              ? getRelativeTime(new Date(entry.match.time > 1e12 ? entry.match.time : entry.match.time * 1000))
                              : '';
                            const rowBody = (
                              <div className="flex items-center justify-between gap-2.5 rounded px-1.5 py-1.5 transition-colors duration-100 hover:bg-white/[0.06]">
                                <div className="flex min-w-0 items-center gap-2">
                                  {icon ? (
                                    <img
                                      src={icon}
                                      alt=""
                                      aria-hidden="true"
                                      className="size-5 shrink-0 rounded-sm object-contain"
                                    />
                                  ) : (
                                    <MapIcon size={15} aria-hidden="true" className="shrink-0 text-[var(--rg-text-3)]" />
                                  )}
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold text-white">
                                      {mapName(entry.match.map)}
                                    </p>
                                    {when && (
                                      <p className="font-mono text-[11px] text-[var(--rg-text-3)]">{when}</p>
                                    )}
                                  </div>
                                </div>
                                <div className="shrink-0 text-right font-mono tabular-nums">
                                  <p className="text-xs font-bold text-white">
                                    {entry.value.toFixed(metric.digits)}
                                    {metric.unit || ''}
                                  </p>
                                  {(resLetter || entry.match.score) && (
                                    <p className="mt-0.5 flex items-center justify-end gap-1 text-[11px]">
                                      {resLetter && (
                                        <span className={`rounded px-1 font-bold ${resTone}`}>
                                          {resLetter}
                                        </span>
                                      )}
                                      {entry.match.score && (
                                        <span className={scoreTone}>{entry.match.score}</span>
                                      )}
                                    </p>
                                  )}
                                </div>
                              </div>
                            );
                            return (
                              <li key={`${entry.match.id ?? eIdx}-${eIdx}`}>
                                {entry.match.id ? (
                                  <Link
                                    to={`/match/${encodeURIComponent(entry.match.id)}`}
                                    state={{ from: location.pathname }}
                                    className="block focus-visible:outline-1 focus-visible:outline-[var(--rg-accent)]"
                                  >
                                    {rowBody}
                                  </Link>
                                ) : (
                                  rowBody
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    );

                    return (
                      <div key={idx} className="relative z-[5] flex h-9 flex-1 items-end [&>*]:h-9 [&>*]:w-full">
                        <Popover
                          label={`${bin.count} matches in ${rangeLabel}`}
                          width={276}
                          placement="above"
                          alignment="center"
                          presentation="adaptive"
                          content={popoverContent}
                        >
                          <button
                            type="button"
                            aria-label={`${bin.count} matches in ${rangeLabel}`}
                            className="group/bin flex h-9 w-full min-w-[3px] cursor-pointer items-end hover:bg-white/[0.08] focus-visible:outline-1 focus-visible:outline-[var(--rg-accent)]"
                          >
                            <span
                              aria-hidden="true"
                              data-animate-bar
                              className="block w-full rounded-t-[1px] transition-[opacity,filter] duration-100 group-hover/bin:brightness-125"
                              style={{
                                height: `${barHeightPx}px`,
                                backgroundColor: barColor,
                                opacity: 0.9,
                              }}
                            />
                          </button>
                        </Popover>
                      </div>
                    );
                  })}
                </div>
              </dd>
            </div>
          );
        })}
      </dl>

      <div id="mechanics-map-detail">
        {active && (
          <section aria-label={active.label + ' by map'} className="stats-map-detail">
            <p className="mb-2.5 text-xs leading-relaxed text-[var(--rg-text-2)]">
              {active.plainEnglish}
              {active.proNote ? ` ${active.proNote}` : ''}
            </p>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold normal-case text-[var(--rg-text)]">
                  <MapIcon size={16} className="text-[var(--rg-accent)]" />
                  {active.label} by map
                  {active.beta && <BetaBadge />}
                </h3>
                <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
                  {entries.length} matches · Map averages unlock at {MIN_PROFILE_MATCHES} per map
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close metric details"
                className="stats-help"
              >
                <X size={15} />
              </button>
            </div>
            {maps.length ? (
              <>
                <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Select map">
                  {maps.map(map => {
                    const mapEntries = entries.filter(
                      ({ match }) => (match.map || 'unknown') === map
                    );
                    const avg = profileAverage(mapEntries.map(entry => entry.value));
                    const image = getMapImage(map);
                    return (
                      <button
                        key={map}
                        type="button"
                        aria-pressed={visibleMap === map}
                        onClick={() => setSelectedMap(map)}
                        className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-[var(--rg-border)] bg-[var(--rg-surface)] px-2.5 text-xs transition-[border-color,background-color,color,transform] duration-150 ease-out hover:border-[var(--rg-accent)] hover:text-[var(--rg-accent)] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)] aria-pressed:border-[var(--rg-accent)] aria-pressed:bg-[color-mix(in_srgb,var(--rg-accent)_12%,transparent)]"
                      >
                        {image && (
                          <img
                            src={image}
                            alt=""
                            width={36}
                            height={22}
                            className="h-5 w-9 rounded object-cover"
                          />
                        )}
                        <span className="font-semibold capitalize">{mapName(map)}</span>
                        <span className="font-mono text-[11px] tabular-nums text-[var(--rg-text-2)]">
                          {avg === null
                            ? profileSampleLabel(mapEntries.length)
                            : avg.toFixed(active.digits) + (active.unit || '')}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <ul
                  aria-label={mapName(visibleMap) + ' matches'}
                  className="mt-2.5 max-h-60 divide-y divide-[color-mix(in_srgb,var(--rg-border)_60%,transparent)] overflow-auto"
                >
                  {entries
                    .filter(({ match }) => (match.map || 'unknown') === visibleMap)
                    .map(({ match, value }) => (
                      <li
                        key={match.id}
                        className="flex min-h-9 items-center justify-between gap-2 rounded-md px-2 text-xs transition-colors duration-150 ease-out hover:bg-[color-mix(in_srgb,var(--rg-n-50)_4%,transparent)]"
                      >
                        {match.id && (
                          <Link
                            to={'/match/' + encodeURIComponent(match.id)}
                            state={{ from: location.pathname + location.search }}
                            className="rounded py-1.5 text-[var(--rg-text)] transition-colors duration-150 ease-out hover:text-[var(--rg-accent)] focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                          >
                            {match.time
                              ? new Date(match.time * 1000).toLocaleString()
                              : 'View match'}
                          </Link>
                        )}
                        <span className="flex items-center gap-1.5 font-mono text-xs font-semibold tabular-nums text-[var(--rg-accent)]">
                          {value.toFixed(active.digits)}
                          {active.unit}
                          <ArrowUpRight
                            size={12}
                            className="text-[var(--rg-text-3)]"
                            aria-hidden="true"
                          />
                        </span>
                      </li>
                    ))}
                </ul>
              </>
            ) : (
              <p className="mt-2 text-xs text-[var(--rg-text-2)]">
                No match data for this metric in the selected range.
              </p>
            )}
          </section>
        )}
      </div>
    </section>
  );
}
