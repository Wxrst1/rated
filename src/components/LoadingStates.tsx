import type { Attributes } from 'react';
import { Skeleton as AstryxSkeleton } from '@astryxdesign/core/Skeleton';
import { Action, ActionLink } from './ui';

export function Skeleton({ className }: Attributes & { className: string }) {
  return (
    <AstryxSkeleton
      aria-hidden="true"
      width={undefined}
      height={undefined}
      className={`rated-skeleton ${className}`}
    />
  );
}

export function MatchRowsSkeleton({ count = 4 }: { count?: number }) {
  return Array.from({ length: count }, (_, index) => (
    <div
      key={index}
      aria-hidden="true"
      className="flex items-center gap-4 rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-3.5 sm:p-4"
      style={{ opacity: Math.max(0.45, 1 - index * 0.1) }}
    >
      <Skeleton className="h-14 w-18 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1 space-y-2.5">
        <div className="flex items-center gap-2">
          <Skeleton className="h-4 w-28 rounded" />
          <Skeleton className="h-4 w-14 rounded-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-3 w-20 rounded" />
          <Skeleton className="h-3 w-24 rounded" />
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <Skeleton className="h-6 w-14 rounded" />
        <Skeleton className="h-3 w-9 rounded" />
      </div>
      <Skeleton className="h-4 w-4 shrink-0 rounded-sm" />
    </div>
  ));
}

export type PageSkeletonKind =
  | 'player'
  | 'match'
  | 'leaderboard'
  | 'compare'
  | 'dashboard'
  | 'tools'
  | 'info';

export function PageSkeleton({ kind }: { kind: PageSkeletonKind }) {
  const title = {
    player: 'Loading player profile',
    match: 'Loading match',
    leaderboard: 'Loading leaderboard',
    compare: 'Loading head-to-head comparison',
    dashboard: 'Loading dashboard',
    tools: 'Loading Steam lookup tools',
    info: 'Loading page',
  }[kind];

  const showTabs = kind === 'player' || kind === 'match' || kind === 'leaderboard' || kind === 'dashboard';
  const showKpis = kind === 'player' || kind === 'match' || kind === 'leaderboard' || kind === 'dashboard';

  return (
    <div role="status" className="mx-auto min-h-[75vh] max-w-[1440px] space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <span className="sr-only">{title}</span>

      {/* Top Hero / Banner Skeleton */}
      <div
        aria-hidden="true"
        className="cyber-corner cyber-corner-tl relative flex min-h-40 flex-wrap items-center justify-between gap-6 overflow-hidden rounded-2xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-6 sm:p-8"
      >
        <div className="flex min-w-0 flex-1 items-center gap-5">
          {(kind === 'player' || kind === 'dashboard') && (
            <Skeleton className="h-16 w-16 shrink-0 rounded-xl sm:h-24 sm:w-24" />
          )}
          {kind === 'match' && <Skeleton className="h-16 w-20 shrink-0 rounded-xl sm:h-20 sm:w-28" />}
          <div className="min-w-0 flex-1 space-y-3">
            <Skeleton className="h-3 w-28 rounded" />
            <Skeleton className="h-9 w-full max-w-64 rounded-md" />
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
          </div>
        </div>

        {kind === 'match' && (
          <div className="flex items-center gap-4">
            <Skeleton className="h-12 w-14 rounded-lg" />
            <Skeleton className="h-4 w-4 rounded-full" />
            <Skeleton className="h-12 w-14 rounded-lg" />
          </div>
        )}

        {(kind === 'player' || kind === 'dashboard') && (
          <div className="flex gap-2.5">
            <Skeleton className="h-10 w-28 rounded-lg" />
            <Skeleton className="h-10 w-10 rounded-lg" />
          </div>
        )}
      </div>

      {/* Navigation Tabs Skeleton */}
      {showTabs && (
        <div aria-hidden="true" className="grid grid-cols-4 gap-2 sm:w-max">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full rounded-lg sm:w-28" />
          ))}
        </div>
      )}

      {/* KPI Tiles */}
      {showKpis && (
        <div aria-hidden="true" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="flex items-center justify-between rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-4 sm:p-5"
            >
              <div className="space-y-2.5">
                <Skeleton className="h-2.5 w-16 rounded" />
                <Skeleton className="h-7 w-14 rounded" />
              </div>
              <Skeleton className="h-9 w-9 rounded-lg" />
            </div>
          ))}
        </div>
      )}

      {/* Kind-specific Body */}
      {kind === 'match' ? (
        <div aria-hidden="true" className="grid gap-6 xl:grid-cols-12">
          <div className="space-y-3 xl:col-span-8">
            <MatchRowsSkeleton count={5} />
          </div>
          <div className="flex aspect-[3/4] flex-col justify-between rounded-2xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-6 xl:col-span-4">
            <Skeleton className="h-5 w-36 rounded" />
            <Skeleton className="mx-auto my-4 h-64 w-36 rounded-2xl" />
            <div className="grid grid-cols-4 gap-2">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-10 w-full rounded-md" />
              ))}
            </div>
          </div>
        </div>
      ) : kind === 'leaderboard' ? (
        <div aria-hidden="true" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <div
                key={i}
                className="flex items-center gap-4 rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-5"
              >
                <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-32 rounded" />
                  <Skeleton className="h-3 w-20 rounded" />
                </div>
                <Skeleton className="h-7 w-16 rounded-md" />
              </div>
            ))}
          </div>
          <div className="grid gap-3">
            <MatchRowsSkeleton count={5} />
          </div>
        </div>
      ) : kind === 'compare' ? (
        <div aria-hidden="true" className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            {Array.from({ length: 2 }, (_, i) => (
              <div
                key={i}
                className="flex items-center gap-4 rounded-2xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-6"
              >
                <Skeleton className="h-16 w-16 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1 space-y-2.5">
                  <Skeleton className="h-5 w-36 rounded" />
                  <Skeleton className="h-3.5 w-24 rounded" />
                </div>
                <Skeleton className="h-9 w-20 rounded-lg" />
              </div>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div
                key={i}
                className="space-y-3 rounded-xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-5"
              >
                <Skeleton className="h-3 w-24 rounded" />
                <div className="flex items-center justify-between gap-4">
                  <Skeleton className="h-7 w-16 rounded" />
                  <Skeleton className="h-7 w-16 rounded" />
                </div>
                <Skeleton className="h-2 w-full rounded-full" />
              </div>
            ))}
          </div>
        </div>
      ) : kind === 'tools' || kind === 'info' ? (
        <div aria-hidden="true" className="grid gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <div
              key={i}
              className="space-y-3 rounded-2xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-6"
            >
              <Skeleton className="h-5 w-44 rounded" />
              <Skeleton className="h-3.5 w-full rounded" />
              <Skeleton className="h-3.5 w-5/6 rounded" />
              <Skeleton className="h-10 w-36 rounded-lg" />
            </div>
          ))}
        </div>
      ) : (
        <div aria-hidden="true" className="grid gap-3 lg:grid-cols-2">
          <MatchRowsSkeleton count={6} />
        </div>
      )}
    </div>
  );
}

export function LoadError({
  title,
  onRetry,
  backTo = '/',
  backLabel = 'Back to Home',
}: {
  title: string;
  onRetry: () => void;
  backTo?: string;
  backLabel?: string;
}) {
  return (
    <section className="mx-auto flex min-h-[65vh] max-w-lg flex-col items-center justify-center gap-5 px-6 text-center">
      <div className="cyber-corner cyber-corner-tl cyber-corner-br w-full rounded-2xl border border-[var(--rg-border)] bg-[var(--rg-surface)] p-8">
        <h1 className="text-3xl text-[var(--rg-text)]">{title}</h1>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Action label="Try again" onClick={onRetry} variant="primary" />
          <ActionLink to={backTo} label={backLabel} variant="secondary" />
        </div>
      </div>
    </section>
  );
}
