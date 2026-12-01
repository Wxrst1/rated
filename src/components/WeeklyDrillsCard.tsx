import React, { useEffect, useMemo, useState } from 'react';
import { Check, Clock, Dumbbell, Target } from 'lucide-react';
import type { WeeklyDrill } from '../../lib/aiCoach';
import { cn } from '../lib/utils';

export type { WeeklyDrill };

export interface WeeklyDrillsCardProps {
  drills?: WeeklyDrill[] | null;
  storageScope?: string;
  title?: string;
  className?: string;
}

function getIsoWeekKey(date: Date = new Date()): string {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function getDrillId(drill: WeeklyDrill): string {
  return drill.title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function readCompletedIds(storageKey: string): string[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function writeCompletedIds(storageKey: string, ids: string[]): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(ids));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export default function WeeklyDrillsCard({
  drills,
  storageScope,
  title = 'Weekly Training Drills',
  className,
}: WeeklyDrillsCardProps) {
  const validDrills = useMemo(() => {
    if (!Array.isArray(drills)) return [];
    return drills.filter(
      (d): d is WeeklyDrill =>
        Boolean(d) &&
        typeof d.title === 'string' &&
        d.title.trim().length > 0 &&
        typeof d.focus === 'string' &&
        d.focus.trim().length > 0
    );
  }, [drills]);

  const weekKey = useMemo(() => getIsoWeekKey(), []);
  const storageKey = `rated:weekly-drills:${weekKey}:${storageScope?.trim() || 'default'}`;

  const [completedIds, setCompletedIds] = useState<string[]>(() =>
    typeof window === 'undefined' ? [] : readCompletedIds(storageKey)
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setCompletedIds(readCompletedIds(storageKey));
  }, [storageKey]);

  if (validDrills.length === 0) {
    return null;
  }

  const completedSet = new Set(completedIds);
  const completedCount = validDrills.filter((d) => completedSet.has(getDrillId(d))).length;
  const totalCount = validDrills.length;
  const allCompleted = completedCount === totalCount;
  const progressPct = Math.round((completedCount / totalCount) * 100);

  const toggleDrill = (drillId: string) => {
    setCompletedIds((prev) => {
      const next = prev.includes(drillId)
        ? prev.filter((id) => id !== drillId)
        : [...prev, drillId];
      writeCompletedIds(storageKey, next);
      return next;
    });
  };

  return (
    <section
      aria-label={title}
      className={cn(
        'rounded-xl border border-[var(--rg-border)] bg-[var(--rg-bg)]/55 p-3.5 sm:p-4',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Dumbbell size={14} className="shrink-0 text-[var(--rg-accent)]" aria-hidden="true" />
          <span className="font-mono text-[11px] font-bold tracking-wider text-[var(--rg-text)] uppercase">
            {title}
          </span>
          <span className="rounded border border-[var(--rg-border)] bg-[var(--rg-surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--rg-text-3)] tabular-nums">
            {weekKey}
          </span>
        </div>

        <span
          role="status"
          className={cn(
            'inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tabular-nums',
            allCompleted ? 'text-[var(--rg-good)]' : 'text-[var(--rg-text-2)]'
          )}
        >
          {allCompleted && <Check size={12} aria-hidden="true" />}
          {completedCount}/{totalCount} completed this week
        </span>
      </div>

      {/* Subtle weekly progress bar */}
      <div
        className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-[var(--rg-border)]/70"
        aria-hidden="true"
      >
        <div
          className="h-full rounded-full transition-[width,background-color] duration-200 ease-out"
          style={{
            width: `${progressPct}%`,
            backgroundColor: allCompleted ? 'var(--rg-good)' : 'var(--rg-accent)',
          }}
        />
      </div>

      <ul className="mt-3 space-y-2">
        {validDrills.map((drill) => {
          const drillId = getDrillId(drill);
          const isDone = completedSet.has(drillId);
          const duration = Number.isFinite(Number(drill.durationMin)) && Number(drill.durationMin) > 0
            ? Math.round(Number(drill.durationMin))
            : null;

          return (
            <li key={drillId}>
              <button
                type="button"
                role="checkbox"
                aria-checked={isDone}
                onClick={() => toggleDrill(drillId)}
                className={cn(
                  'group flex w-full cursor-pointer items-start gap-3 rounded-lg border p-3 text-left transition-[background-color,border-color,opacity] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rg-accent)]',
                  isDone
                    ? 'border-[var(--rg-good)]/35 bg-[var(--rg-good)]/[0.06]'
                    : 'border-[var(--rg-border)] bg-[var(--rg-surface)]/75 hover:border-[var(--rg-border-strong)] hover:bg-[var(--rg-surface)]'
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition-[background-color,border-color,color] duration-150 ease-out',
                    isDone
                      ? 'border-[var(--rg-good)] bg-[var(--rg-good)] text-[var(--rg-on-accent)]'
                      : 'border-[var(--rg-border-strong)] bg-[var(--rg-bg)] text-transparent group-hover:border-[var(--rg-accent)]'
                  )}
                >
                  <Check size={12} strokeWidth={3} />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={cn(
                        'text-xs font-bold sm:text-sm',
                        isDone ? 'text-[var(--rg-text-3)] line-through' : 'text-[var(--rg-text)]'
                      )}
                    >
                      {drill.title}
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {isDone && (
                        <span className="inline-flex items-center gap-1 rounded border border-[var(--rg-good)]/40 bg-[var(--rg-good)]/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--rg-good)] uppercase">
                          Done
                        </span>
                      )}
                      {duration !== null && (
                        <span className="inline-flex items-center gap-1 rounded border border-[var(--rg-border)] bg-[var(--rg-bg)]/70 px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--rg-text-2)] tabular-nums">
                          <Clock size={11} className="shrink-0 text-[var(--rg-text-3)]" aria-hidden="true" />
                          {duration} min
                        </span>
                      )}
                    </div>
                  </div>

                  <p
                    className={cn(
                      'mt-1 text-xs leading-relaxed',
                      isDone ? 'text-[var(--rg-text-3)]' : 'text-[var(--rg-text-2)]'
                    )}
                  >
                    {drill.focus}
                  </p>

                  {drill.targetMetric && drill.targetMetric.trim().length > 0 && (
                    <div className="mt-2">
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--rg-border)] bg-[var(--rg-bg)]/80 px-2 py-0.5 font-mono text-[11px] text-[var(--rg-text-2)]">
                        <Target size={11} className="shrink-0 text-[var(--rg-info)]" aria-hidden="true" />
                        <span>{drill.targetMetric}</span>
                      </span>
                    </div>
                  )}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
