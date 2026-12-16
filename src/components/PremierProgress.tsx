import { useId, useRef, useState } from 'react';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Switch } from '@astryxdesign/core/Switch';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { useChartAnimation } from '../lib/useChartAnimation';
import { ArrowUpRight, ChevronLeft, ChevronRight, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { mapName } from './MatchCard';
import { getPremierBadge, getPremierColor } from '../lib/ranks';
import { cn } from '../lib/utils';

type RatingMatch = {
  id: string;
  gameMode?: string;
  map?: string;
  time?: number;
  premierRating?: number | null;
  rating?: number | null;
  result?: string;
  source?: string;
};

type ChartMode = 'rank' | 'performance';

const number = new Intl.NumberFormat();
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const formatDate = (time?: number) => time && Number.isFinite(time) ? date.format(time * 1000) : '—';

function computeLinearTrend(values: number[]): { start: number; end: number } | null {
  const n = values.length;
  if (n < 2) return null;
  let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return null;
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return { start: intercept, end: intercept + slope * (n - 1) };
}

export default function PremierProgress({ matches, currentRating, from, playerSteamId }: {
  matches: RatingMatch[];
  currentRating?: number;
  from: string;
  playerSteamId?: string;
}) {
  const [mode, setMode] = useState<ChartMode>('rank');
  const [showTrendLine, setShowTrendLine] = useState(true);
  const [limit, setLimit] = useState(30);
  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const gradient = useId();
  const root = useRef<HTMLElement>(null);

  const series = (
    mode === 'rank'
      ? matches.filter(
          (match) =>
            match.gameMode?.toLowerCase() === 'premier' &&
            Number.isFinite(match.premierRating) &&
            Number(match.premierRating) > 0
        )
      : matches.filter(
          (match) =>
            match.source === 'INTERNAL' &&
            Number.isFinite(match.rating) &&
            Number(match.rating) > 0
        )
  )
    .sort((a, b) => (b.time ?? 0) - (a.time ?? 0))
    .slice(0, limit)
    .reverse();

  const values = series.map((match) =>
    mode === 'rank' ? Number(match.premierRating) : Number(match.rating)
  );
  const formatVal = (v: number) => (mode === 'rank' ? number.format(Math.round(v)) : v.toFixed(2));
  const formatDelta = (d: number) =>
    mode === 'rank'
      ? `${d > 0 ? '+' : ''}${number.format(Math.round(d))}`
      : `${d > 0 ? '+' : ''}${d.toFixed(2)}`;

  const low = values.length ? Math.min(...values) : 0;
  const high = values.length ? Math.max(...values) : 0;
  const bottom =
    mode === 'rank'
      ? Math.max(0, Math.floor((low - 100) / 500) * 500)
      : Math.max(0, Math.floor((low - 0.1) * 5) / 5);
  const top =
    mode === 'rank'
      ? Math.max(bottom + 500, Math.ceil((high + 100) / 500) * 500)
      : Math.max(bottom + 0.4, Math.ceil((high + 0.1) * 5) / 5);

  const hoveredIndex = series.findIndex((match) => match.id === hovered);
  const selectedIndex = series.findIndex((match) => match.id === selected);
  const activeIndex = hoveredIndex >= 0 ? hoveredIndex : selectedIndex >= 0 ? selectedIndex : series.length - 1;
  const match = series[activeIndex];
  const headlineValue =
    mode === 'rank'
      ? values.at(-1) ?? currentRating
      : values.length
        ? values.reduce((s, v) => s + v, 0) / values.length
        : undefined;
  const delta = activeIndex > 0 ? values[activeIndex] - values[activeIndex - 1] : null;
  const CHART_W = 800;
  const CHART_H = 300;
  const PAD_Y = 16;
  const PLOT_H = CHART_H - PAD_Y * 2;
  const xAt = (index: number) => ((index + 0.5) / Math.max(1, series.length)) * CHART_W;
  const yAt = (value: number) => PAD_Y + ((top - value) / (top - bottom)) * PLOT_H;
  const line = values.map((value, index) => (index ? 'L' : 'M') + xAt(index) + ' ' + yAt(value)).join(' ');
  const area = values.length > 1 ? line + 'L' + xAt(values.length - 1) + ' ' + (CHART_H - PAD_Y) + 'L' + xAt(0) + ' ' + (CHART_H - PAD_Y) + 'Z' : '';
  const change = values.length > 1 ? values.at(-1)! - values[0] : null;
  const trend = showTrendLine ? computeLinearTrend(values) : null;
  const clampY = (val: number) => Math.max(PAD_Y, Math.min(CHART_H - PAD_Y, yAt(val)));

  const yTicks = [
    top,
    bottom + (top - bottom) * 0.75,
    bottom + (top - bottom) * 0.5,
    bottom + (top - bottom) * 0.25,
    bottom,
  ];
  const seriesWins = series.filter((m) => ['WIN', 'W'].includes(String(m.result || '').toUpperCase())).length;
  const seriesLosses = series.filter((m) => ['LOSS', 'L'].includes(String(m.result || '').toUpperCase())).length;
  const seriesTies = series.filter((m) => ['TIE', 'DRAW', 'D'].includes(String(m.result || '').toUpperCase())).length;
  const seriesDecided = seriesWins + seriesLosses;
  const seriesWinRate = seriesDecided > 0 ? Math.round((seriesWins / seriesDecided) * 100) : null;
  let bestWinStreak = 0;
  let curStreak = 0;
  for (const m of series) {
    const r = String(m.result || '').toUpperCase();
    if (r === 'WIN' || r === 'W') {
      curStreak++;
      if (curStreak > bestWinStreak) bestWinStreak = curStreak;
    } else if (r === 'LOSS' || r === 'L') {
      curStreak = 0;
    }
  }
  const recentFive = series.slice(-5).map((m) => {
    const r = String(m.result || '').toUpperCase();
    return r === 'WIN' || r === 'W' ? 'W' : r === 'LOSS' || r === 'L' ? 'L' : 'T';
  });

  useChartAnimation(root, `${mode}:${line}`);

  return (
    <section
      ref={root}
      aria-label="Progression trend"
      className="profile-premier-panel rated-glow-card flex h-full min-w-0 flex-col rounded-xl border border-white/10 bg-surface/85 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="profile-data-heading">
              <TrendingUp size={17} aria-hidden="true" />
              {mode === 'rank' ? 'Premier progression' : 'Performance trend'}
            </h2>
            <SegmentedControl
              label="Trend metric"
              size="sm"
              value={mode}
              onChange={(v) => {
                setMode(v as ChartMode);
                setHovered(null);
                setSelected(null);
              }}
            >
              <SegmentedControlItem value="rank" label="Rank" />
              <SegmentedControlItem value="performance" label="Performance" />
            </SegmentedControl>
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-2.5">
            <span className="font-display text-3xl font-black tracking-tight tabular-nums text-white">
              {headlineValue != null ? formatVal(headlineValue) : '—'}
            </span>
            <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-2)]">
              {mode === 'rank' ? 'current' : 'avg rating'}
            </span>
            {change !== null && (
              <span
                className={cn(
                  'inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums',
                  change >= 0
                    ? 'border-success/30 bg-success/10 text-success'
                    : 'border-danger/30 bg-danger/10 text-danger'
                )}
              >
                {change >= 0 ? '▲ ' : '▼ '}
                {formatDelta(change)} in range
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Switch
            label="Trend line"
            labelPosition="start"
            size="sm"
            value={showTrendLine}
            onChange={(checked) => setShowTrendLine(checked)}
          />
          <SegmentedControl
            label="Match range"
            size="sm"
            value={String(limit)}
            onChange={(value) => {
              setLimit(Number(value));
              setHovered(null);
              setSelected(null);
            }}
          >
            {[10, 30, 60, 90].map((count) => (
              <SegmentedControlItem
                key={count}
                value={String(count)}
                label={String(count)}
                aria-label={'Last ' + count + ' matches'}
              />
            ))}
          </SegmentedControl>
        </div>
      </div>

      {match ? (
        <div className="mt-4 flex min-h-0 flex-1 flex-col">
          <div className="grid min-h-[280px] flex-1 grid-cols-[4rem_minmax(0,1fr)] items-stretch gap-x-2.5 sm:min-h-[320px]">
            <div aria-hidden="true" className="flex flex-col justify-between py-2 text-right font-mono text-[11px] tabular-nums text-muted">
              {yTicks.map((tick, i) => (
                <span
                  key={i}
                  className={cn(
                    mode === 'rank'
                      ? 'inline-flex items-center justify-end rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 font-bold italic'
                      : ''
                  )}
                  style={
                    mode === 'rank'
                      ? {
                          color: getPremierColor(tick),
                          borderColor: `color-mix(in srgb, ${getPremierColor(tick)} 40%, transparent)`,
                        }
                      : undefined
                  }
                >
                  {formatVal(tick)}
                </span>
              ))}
            </div>
            <div className="relative min-h-[260px] min-w-0 sm:min-h-[300px]" onPointerLeave={() => setHovered(null)}>
              <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden="true">
                <defs>
                  <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                    <stop stopColor="var(--color-accent)" stopOpacity=".27" />
                    <stop offset="1" stopColor="var(--color-success)" stopOpacity=".02" />
                  </linearGradient>
                </defs>
                {yTicks.map((tick, idx) => (
                  <line
                    key={idx}
                    x2={CHART_W}
                    y1={yAt(tick)}
                    y2={yAt(tick)}
                    stroke="currentColor"
                    className="text-white/12"
                    strokeDasharray="3 5"
                  />
                ))}
                {area && <path d={area} fill={'url(#' + gradient + ')'} />}
                {trend && (
                  <line
                    x1={xAt(0)}
                    y1={clampY(trend.start)}
                    x2={xAt(values.length - 1)}
                    y2={clampY(trend.end)}
                    stroke="currentColor"
                    className="text-white/45"
                    strokeWidth="1.5"
                    strokeDasharray="6 5"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                {values.length > 1 && (
                  <path
                    data-animate-line
                    d={line}
                    fill="none"
                    stroke="var(--color-accent)"
                    strokeWidth="2.25"
                    vectorEffect="non-scaling-stroke"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    className="profile-premier-line"
                  />
                )}
                <line
                  x1={xAt(activeIndex)}
                  x2={xAt(activeIndex)}
                  y1={PAD_Y}
                  y2={CHART_H - PAD_Y}
                  className="text-accent/55"
                  stroke="currentColor"
                  strokeDasharray="3 4"
                />
              </svg>
              <span
                aria-hidden="true"
                className="profile-premier-point pointer-events-none absolute z-10 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-accent shadow-md"
                style={{ left: (xAt(activeIndex) / CHART_W) * 100 + '%', top: (yAt(values[activeIndex]) / CHART_H) * 100 + '%' }}
              />
              {hoveredIndex >= 0 && (
                <span
                  aria-hidden="true"
                  className="rated-enter pointer-events-none absolute top-1 z-20 -translate-x-1/2 whitespace-nowrap rounded-md border border-accent/35 bg-background/95 px-2.5 py-1 font-mono text-[11px] text-white shadow-lg"
                  style={{ left: Math.max(16, Math.min(84, (xAt(activeIndex) / CHART_W) * 100)) + '%' }}
                >
                  {mapName(match.map)} · <strong className="text-accent">{formatVal(values[activeIndex])}</strong>
                </span>
              )}
              <div className="absolute inset-0 flex" role="group" aria-label="Match progression points. Use arrow keys to move between matches.">
                {series.map((point, index) => (
                  <button
                    key={point.id}
                    type="button"
                    tabIndex={index === activeIndex ? 0 : -1}
                    aria-label={mapName(point.map) + ' · ' + formatDate(point.time) + ' · ' + formatVal(values[index])}
                    aria-pressed={selected === point.id}
                    onPointerEnter={(event) => {
                      if (event.pointerType !== 'touch') setHovered(point.id);
                    }}
                    onFocus={() => setHovered(point.id)}
                    onBlur={() => setHovered(null)}
                    onClick={() => setSelected(point.id)}
                    onKeyDown={(event) => {
                      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                      event.preventDefault();
                      const sibling = event.key === 'ArrowLeft' ? event.currentTarget.previousElementSibling : event.currentTarget.nextElementSibling;
                      if (sibling instanceof HTMLButtonElement) {
                        sibling.focus();
                        setSelected(series[index + (event.key === 'ArrowLeft' ? -1 : 1)].id);
                      }
                    }}
                    className="h-full min-w-0 flex-1 cursor-crosshair rounded-sm hover:bg-accent/5 focus-visible:outline-1 focus-visible:outline-accent"
                  />
                ))}
              </div>
            </div>
            <div aria-hidden="true" />
            <div className="mt-1.5 flex justify-between font-mono text-[11px] text-muted">
              <span>{formatDate(series[0]?.time)}</span>
              <span className="text-[var(--rg-text-3)]">Last {series.length} matches</span>
              <span>{formatDate(series.at(-1)?.time)}</span>
            </div>
          </div>

          {/* Selected match bar */}
          <div className="mt-3.5 flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-background/60 px-3.5 py-2 text-sm transition-colors duration-150 ease-out hover:border-white/15">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold capitalize text-white">{mapName(match.map)}</span>
              <span className="font-mono text-[11px] text-[var(--rg-text-2)]">{formatDate(match.time)}</span>
              <span className="font-mono font-bold tabular-nums text-accent">{formatVal(values[activeIndex])}</span>
              {delta !== null && (
                <Tooltip content="Change since the previous recorded match" delay={120}>
                  <span
                    className={cn(
                      'font-mono text-[11px] font-semibold tabular-nums',
                      delta >= 0 ? 'text-success' : 'text-danger'
                    )}
                  >
                    {delta >= 0 ? '▲ ' : '▼ '}
                    {formatDelta(delta)}
                  </span>
                </Tooltip>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous match"
                disabled={activeIndex === 0}
                onClick={() => {
                  setHovered(null);
                  setSelected(series[activeIndex - 1].id);
                }}
                className="flex size-8 cursor-pointer items-center justify-center rounded-md text-[var(--rg-text-2)] transition-[background-color,color,transform] duration-150 ease-out hover:bg-white/10 hover:text-white active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-35"
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next match"
                disabled={activeIndex === series.length - 1}
                onClick={() => {
                  setHovered(null);
                  setSelected(series[activeIndex + 1].id);
                }}
                className="flex size-8 cursor-pointer items-center justify-center rounded-md text-[var(--rg-text-2)] transition-[background-color,color,transform] duration-150 ease-out hover:bg-white/10 hover:text-white active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-35"
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
              <Link
                to={'/match/' + encodeURIComponent(match.id)}
                state={{ from, playerSteamId }}
                className="ml-1 flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold text-white/85 transition-[background-color,color,transform] duration-150 ease-out hover:bg-accent/10 hover:text-accent active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-accent"
              >
                Open match <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Summary footer — Rated tactical stat tiles */}
          <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-white/10 pt-3 sm:grid-cols-4">
            {/* Record + Last 5 Form */}
            <div className="flex flex-col justify-between rounded-lg border border-white/[0.08] bg-[var(--rg-n-950)]/65 px-3 py-2.5">
              <div className="flex items-center justify-between gap-1 font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">
                <span>Record</span>
                {bestWinStreak >= 2 && (
                  <span className="rounded border border-[var(--rg-good)]/35 bg-[var(--rg-good)]/10 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--rg-good)]">
                    W{bestWinStreak}
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <div className="font-mono text-sm font-bold tabular-nums">
                  <span className="text-[var(--rg-good)]">{seriesWins}W</span>
                  <span className="mx-1 text-white/25">/</span>
                  <span className="text-[var(--rg-bad)]">{seriesLosses}L</span>
                  {seriesTies > 0 && (
                    <>
                      <span className="mx-1 text-white/25">/</span>
                      <span className="text-[var(--rg-text-2)]">{seriesTies}T</span>
                    </>
                  )}
                </div>
                {recentFive.length > 0 && (
                  <span className="inline-flex items-center gap-0.5" aria-label="Recent form">
                    {recentFive.map((res, idx) => (
                      <span
                        key={idx}
                        className={cn(
                          'h-2 w-1.5 -skew-x-12 rounded-[1px]',
                          res === 'W' ? 'bg-[var(--rg-good)]' : res === 'L' ? 'bg-[var(--rg-bad)]' : 'bg-white/30'
                        )}
                      />
                    ))}
                  </span>
                )}
              </div>
            </div>

            {/* Winrate + Progress Bar */}
            <div className="flex flex-col justify-between rounded-lg border border-white/[0.08] bg-[var(--rg-n-950)]/65 px-3 py-2.5">
              <div className="flex items-center justify-between gap-1 font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">
                <span>Winrate</span>
                <span
                  className={cn(
                    'font-mono text-sm font-black tabular-nums',
                    seriesWinRate == null ? 'text-[var(--rg-text-3)]' : seriesWinRate >= 50 ? 'text-[var(--rg-good)]' : 'text-[var(--rg-bad)]'
                  )}
                >
                  {seriesWinRate != null ? `${seriesWinRate}%` : 'N/A'}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-300',
                    seriesWinRate != null && seriesWinRate >= 50 ? 'bg-[var(--rg-good)]' : 'bg-[var(--rg-bad)]'
                  )}
                  style={{ width: `${seriesWinRate ?? 0}%` }}
                />
              </div>
            </div>

            {/* Highest Peak */}
            <div className="flex flex-col justify-between rounded-lg border border-white/[0.08] bg-[var(--rg-n-950)]/65 px-3 py-2.5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">
                Peak High
              </div>
              <div className="mt-1 flex items-center">
                {mode === 'rank' && high > 0 ? (
                  <span className="relative inline-flex h-6 w-[76px] items-center justify-center">
                    {getPremierBadge(high) && (
                      <img src={getPremierBadge(high)} alt="" aria-hidden="true" className="h-full w-full object-contain" />
                    )}
                    <span
                      className="absolute inset-0 flex items-center justify-center pl-2 font-mono text-xs font-black italic tracking-tight tabular-nums"
                      style={{ color: getPremierColor(high) }}
                    >
                      {formatVal(high)}
                    </span>
                  </span>
                ) : (
                  <span className="font-mono text-sm font-black tabular-nums text-[var(--rg-accent)]">
                    {formatVal(high)}
                  </span>
                )}
              </div>
            </div>

            {/* Lowest Floor */}
            <div className="flex flex-col justify-between rounded-lg border border-white/[0.08] bg-[var(--rg-n-950)]/65 px-3 py-2.5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--rg-text-3)]">
                Range Low
              </div>
              <div className="mt-1 flex items-center">
                {mode === 'rank' && low > 0 ? (
                  <span className="relative inline-flex h-6 w-[76px] items-center justify-center opacity-85">
                    {getPremierBadge(low) && (
                      <img src={getPremierBadge(low)} alt="" aria-hidden="true" className="h-full w-full object-contain" />
                    )}
                    <span
                      className="absolute inset-0 flex items-center justify-center pl-2 font-mono text-xs font-bold italic tracking-tight tabular-nums"
                      style={{ color: getPremierColor(low) }}
                    >
                      {formatVal(low)}
                    </span>
                  </span>
                ) : (
                  <span className="font-mono text-sm font-bold tabular-nums text-[var(--rg-text-2)]">
                    {formatVal(low)}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-1 items-center justify-center rounded-lg border border-white/10 bg-background/50 p-6 text-sm text-[var(--rg-text-2)]">
          {mode === 'rank'
            ? 'No recorded Premier ratings in this history.'
            : 'No verified match ratings in this history.'}
        </div>
      )}
    </section>
  );
}
