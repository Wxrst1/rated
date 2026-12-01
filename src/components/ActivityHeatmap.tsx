import { useMemo } from 'react';
import { Calendar } from 'lucide-react';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { InfoTip } from '@astryxdesign/core/InfoTip';

export interface ActivityHeatmapMatch {
  time?: number | null;
  played_at?: string | null;
  result?: string | null;
}

export interface ActivityHeatmapProps {
  matches: ActivityHeatmapMatch[];
  days?: number;
}

interface DayBucket {
  key: string;
  date: Date;
  count: number;
  wins: number;
  losses: number;
  ties: number;
  inWindow: boolean;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_LABELS: Array<{ row: number; label: string }> = [
  { row: 0, label: 'Mon' },
  { row: 2, label: 'Wed' },
  { row: 4, label: 'Fri' },
];

function toLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseMatchDate(match: ActivityHeatmapMatch): Date | null {
  if (typeof match.time === 'number' && Number.isFinite(match.time) && match.time > 0) {
    const ms = match.time > 1e12 ? match.time : match.time * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof match.played_at === 'string' && match.played_at.trim()) {
    const ms = Date.parse(match.played_at);
    if (Number.isFinite(ms)) {
      const d = new Date(ms);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  return null;
}

function getIntensityLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count === 2) return 2;
  if (count <= 4) return 3;
  return 4;
}

function getCellBackground(level: 0 | 1 | 2 | 3 | 4): string {
  switch (level) {
    case 0:
      return 'var(--rg-n-900)';
    case 1:
      return 'color-mix(in srgb, var(--rg-accent) 24%, var(--rg-n-900))';
    case 2:
      return 'color-mix(in srgb, var(--rg-accent) 46%, var(--rg-n-900))';
    case 3:
      return 'color-mix(in srgb, var(--rg-accent) 72%, var(--rg-n-900))';
    case 4:
      return 'var(--rg-accent)';
  }
}

function formatTooltipDate(date: Date): string {
  return `${MONTH_SHORT[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

export default function ActivityHeatmap({ matches, days = 90 }: ActivityHeatmapProps) {
  const safeDays = Math.max(7, Math.min(365, Math.round(days)));

  const { weeks, monthLabels, totalMatches, activeDays } = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const windowStart = new Date(today);
    windowStart.setDate(today.getDate() - (safeDays - 1));

    // Align grid start to Monday on or before windowStart
    const startDow = (windowStart.getDay() + 6) % 7; // Mon=0 .. Sun=6
    const gridStart = new Date(windowStart);
    gridStart.setDate(windowStart.getDate() - startDow);

    // Align grid end to Sunday on or after today
    const endDow = (today.getDay() + 6) % 7;
    const gridEnd = new Date(today);
    gridEnd.setDate(today.getDate() + (6 - endDow));

    const countsByKey = new Map<string, { count: number; wins: number; losses: number; ties: number }>();

    for (const match of matches) {
      const date = parseMatchDate(match);
      if (!date) continue;
      const localDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
      if (localDay < windowStart || localDay > today) continue;

      const key = toLocalDayKey(localDay);
      const bucket = countsByKey.get(key) ?? { count: 0, wins: 0, losses: 0, ties: 0 };
      bucket.count++;
      const res = (match.result ?? '').toUpperCase();
      if (res === 'WIN' || res === 'W') bucket.wins++;
      else if (res === 'LOSS' || res === 'L') bucket.losses++;
      else if (res === 'TIE' || res === 'DRAW' || res === 'D') bucket.ties++;
      countsByKey.set(key, bucket);
    }

    const weekColumns: DayBucket[][] = [];
    const cursor = new Date(gridStart);
    let total = 0;
    let active = 0;

    while (cursor <= gridEnd) {
      const column: DayBucket[] = [];
      for (let row = 0; row < 7; row++) {
        const cellDate = new Date(cursor);
        const key = toLocalDayKey(cellDate);
        const inWindow = cellDate >= windowStart && cellDate <= today;
        const stats = inWindow ? countsByKey.get(key) : undefined;
        const count = stats?.count ?? 0;
        if (count > 0) {
          total += count;
          active++;
        }
        column.push({
          key,
          date: cellDate,
          count,
          wins: stats?.wins ?? 0,
          losses: stats?.losses ?? 0,
          ties: stats?.ties ?? 0,
          inWindow,
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      weekColumns.push(column);
    }

    const months: Array<{ col: number; label: string }> = [];
    let lastMonth = -1;
    let lastLabelCol = -3;
    weekColumns.forEach((col, colIndex) => {
      const firstInWindow = col.find(cell => cell.inWindow) ?? col[0];
      const month = firstInWindow.date.getMonth();
      if (month !== lastMonth) {
        if (colIndex - lastLabelCol >= 2) {
          months.push({ col: colIndex, label: MONTH_SHORT[month] });
          lastLabelCol = colIndex;
        }
        lastMonth = month;
      }
    });

    return {
      weeks: weekColumns,
      monthLabels: months,
      totalMatches: total,
      activeDays: active,
    };
  }, [matches, safeDays]);

  return (
    <section
      aria-label={`Match activity heatmap (${safeDays} days)`}
      className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-[color-mix(in_srgb,var(--rg-border)_75%,transparent)] bg-[var(--rg-surface)] p-4"
    >
      <header className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Calendar size={14} aria-hidden="true" className="text-[var(--rg-accent)]" />
          <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--rg-text-2)]">
            Activity
          </h3>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
            {activeDays}d active
          </span>
          <InfoTip
            label="About activity heatmap"
            size="sm"
            content={`Daily match volume over the last ${safeDays} days. Brighter lime cells indicate more matches played on that day.`}
          />
        </div>
      </header>

      <div className="flex flex-1 items-center justify-center overflow-x-auto py-2">
        <div className="inline-flex flex-col gap-1.5">
          {/* Month abbreviations */}
          <div className="flex items-center pl-6">
            <div
              className="grid gap-[4px]"
              style={{ gridTemplateColumns: `repeat(${weeks.length}, 14px)` }}
            >
              {weeks.map((_, colIdx) => {
                const entry = monthLabels.find(m => m.col === colIdx);
                return (
                  <span
                    key={colIdx}
                    className="h-3.5 overflow-visible whitespace-nowrap font-mono text-[11px] leading-none text-[var(--rg-text-3)]"
                  >
                    {entry ? entry.label : ''}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Day labels + Calendar grid */}
          <div className="flex items-stretch gap-1.5">
            <div
              aria-hidden="true"
              className="grid w-4 shrink-0 grid-rows-7 gap-[4px] font-mono text-[11px] leading-none text-[var(--rg-text-3)]"
            >
              {Array.from({ length: 7 }, (_, row) => {
                const item = DAY_LABELS.find(d => d.row === row);
                return (
                  <span key={row} className="flex h-[14px] items-center justify-end pr-0.5">
                    {item ? item.label.slice(0, 1) : ''}
                  </span>
                );
              })}
            </div>

            <div
              role="grid"
              aria-label={`Daily matches over the last ${safeDays} days`}
              className="grid gap-[4px]"
              style={{ gridTemplateColumns: `repeat(${weeks.length}, 14px)` }}
            >
              {weeks.map((week, colIdx) => (
                <div key={colIdx} role="rowgroup" className="grid grid-rows-7 gap-[4px]">
                  {week.map(cell => {
                    if (!cell.inWindow) {
                      return (
                        <span
                          key={cell.key}
                          aria-hidden="true"
                          className="size-[14px] rounded-[3px] opacity-0"
                        />
                      );
                    }

                    const level = getIntensityLevel(cell.count);
                    const bg = getCellBackground(level);
                    const borderColor =
                      level === 0
                        ? 'color-mix(in srgb, var(--rg-n-700) 60%, transparent)'
                        : 'color-mix(in srgb, var(--rg-accent) 35%, transparent)';

                    if (cell.count === 0) {
                      return (
                        <span
                          key={cell.key}
                          role="gridcell"
                          aria-label={`${formatTooltipDate(cell.date)}: 0 matches`}
                          className="size-[14px] rounded-[3px] border"
                          style={{ backgroundColor: bg, borderColor }}
                        />
                      );
                    }

                    const wlParts: string[] = [];
                    if (cell.wins > 0) wlParts.push(`${cell.wins}W`);
                    if (cell.losses > 0) wlParts.push(`${cell.losses}L`);
                    if (cell.ties > 0) wlParts.push(`${cell.ties}D`);
                    const wlSummary = wlParts.length > 0 ? ` · ${wlParts.join(' / ')}` : '';
                    const tooltipText = `${formatTooltipDate(cell.date)} — ${cell.count} ${
                      cell.count === 1 ? 'match' : 'matches'
                    }${wlSummary}`;

                    return (
                      <Tooltip key={cell.key} content={tooltipText} delay={70}>
                        <button
                          type="button"
                          role="gridcell"
                          aria-label={tooltipText}
                          className="size-[14px] cursor-pointer rounded-[3px] border transition-transform duration-150 ease-out hover:scale-110 focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
                          style={{ backgroundColor: bg, borderColor }}
                        />
                      </Tooltip>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <footer className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[color-mix(in_srgb,var(--rg-border)_60%,transparent)] pt-2 font-mono text-[11px] tabular-nums text-[var(--rg-text-3)]">
        <span className="font-semibold text-[var(--rg-text-2)]">
          {totalMatches} MATCHES ({safeDays}D)
        </span>
        <div className="flex items-center gap-1" aria-label="Activity intensity legend">
          <span>1</span>
          {([1, 2, 3, 4] as const).map(level => (
            <span
              key={level}
              aria-hidden="true"
              className="inline-block size-2.5 rounded-[2px] border border-[color-mix(in_srgb,var(--rg-accent)_35%,transparent)]"
              style={{ backgroundColor: getCellBackground(level) }}
            />
          ))}
          <span>+5</span>
        </div>
      </footer>
    </section>
  );
}
