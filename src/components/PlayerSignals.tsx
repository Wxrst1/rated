import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../lib/utils';

/** Custom Rated slanted-R brand glyph with independently tintable accent block */
const RatedMarkSvg: React.FC<{
  className?: string;
  mainColor?: string;
  dotColor?: string;
}> = ({ className = 'h-4 w-4', mainColor = 'currentColor', dotColor = 'var(--rg-accent)' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 64 64"
    className={className}
    aria-hidden="true"
  >
    <g transform="translate(33 32) skewX(-14) translate(-32 -32)">
      <path d="M16 13 H44 V23.5 H26.5 V51 H16 Z" fill={mainColor} />
      <rect x="33" y="40.5" width="10.5" height="10.5" fill={dotColor} />
    </g>
  </svg>
);

export interface PlayerFlag {
  type: string;
  severity: 'high' | 'medium' | 'low';
  description: string;
}

export function formatMemberSince(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const day = d.getDate();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export function FloatingTooltip({
  trigger,
  content,
  align = 'center',
  fullWidth = false,
  delayMs = 110,
  className,
}: {
  trigger: React.ReactNode;
  content: React.ReactNode;
  align?: 'left' | 'center' | 'right';
  fullWidth?: boolean;
  delayMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number; arrowLeft?: number } | null>(null);
  const [visible, setVisible] = useState(false);

  const clearTimers = () => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => clearTimers, []);

  const computePos = () => {
    const el = ref.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const anchorX =
      align === 'left'
        ? rect.left
        : align === 'right'
          ? rect.right
          : rect.left + rect.width / 2;
    return {
      top: Math.max(16, rect.top - 10),
      left: Math.min(window.innerWidth - 16, Math.max(16, anchorX)),
    };
  };

  const open = () => {
    clearTimers();
    openTimerRef.current = window.setTimeout(() => {
      const next = computePos();
      if (!next) return;
      setPos(next);
      window.requestAnimationFrame(() => setVisible(true));
    }, delayMs);
  };

  const close = () => {
    clearTimers();
    setVisible(false);
    closeTimerRef.current = window.setTimeout(() => {
      setPos(null);
    }, 160);
  };

  const translateX = align === 'left' ? '0%' : align === 'right' ? '-100%' : '-50%';

  return (
    <span
      ref={ref}
      onMouseEnter={open}
      onMouseLeave={close}
      onFocus={open}
      onBlur={close}
      className={cn(fullWidth ? 'block w-full' : 'inline-flex', className)}
    >
      {trigger}
      {pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            role="tooltip"
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              transform: `translate(${translateX}, -100%)`,
              zIndex: 9999,
            }}
            className="pointer-events-none block"
          >
            <span
              className={cn(
                'relative block origin-bottom transition-[opacity,transform] duration-200 ease-out will-change-[opacity,transform]',
                visible ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-1.5 scale-[0.97] opacity-0'
              )}
            >
              {content}
              <span
                aria-hidden="true"
                className={cn(
                  'absolute -bottom-[5px] size-2.5 rotate-45 border-b border-r border-white/15 bg-[var(--rg-n-950)]',
                  align === 'left' ? 'left-5' : align === 'right' ? 'right-5' : 'left-1/2 -translate-x-1/2'
                )}
              />
            </span>
          </span>,
          document.body
        )}
    </span>
  );
}

export function getTrustTier(score: number): { label: string; colorClass: string; barColor: string; bgClass: string } {
  if (score >= 85) {
    return {
      label: 'Excellent trust',
      colorClass: 'text-[var(--rg-good)]',
      barColor: 'var(--rg-good)',
      bgClass: 'bg-[var(--rg-good)]/12 border-[var(--rg-good)]/25',
    };
  }
  if (score >= 65) {
    return {
      label: 'Good trust',
      colorClass: 'text-[var(--rg-accent)]',
      barColor: 'var(--rg-accent)',
      bgClass: 'bg-[var(--rg-accent)]/12 border-[var(--rg-accent)]/25',
    };
  }
  if (score >= 40) {
    return {
      label: 'Moderate trust',
      colorClass: 'text-[var(--rg-warn)]',
      barColor: 'var(--rg-warn)',
      bgClass: 'bg-[var(--rg-warn)]/12 border-[var(--rg-warn)]/25',
    };
  }
  if (score >= 20) {
    return {
      label: 'Low trust',
      colorClass: 'text-[var(--rg-warn)]',
      barColor: 'var(--rg-warn)',
      bgClass: 'bg-[var(--rg-warn)]/14 border-[var(--rg-warn)]/30',
    };
  }
  return {
    label: 'Very Poor trust',
    colorClass: 'text-[var(--rg-bad)]',
    barColor: 'var(--rg-bad)',
    bgClass: 'bg-[var(--rg-bad)]/14 border-[var(--rg-bad)]/30',
  };
}

export const TrustScoreBadge: React.FC<{ score?: number | null; sampleCount?: number; className?: string }> = ({
  score,
  sampleCount,
  className,
}) => {
  if (typeof score !== 'number' || !Number.isFinite(score)) {
    const sample =
      typeof sampleCount === 'number' && Number.isFinite(sampleCount) ? Math.max(0, Math.round(sampleCount)) : 0;
    return (
      <FloatingTooltip
        className={className}
        trigger={
          <span
            tabIndex={0}
            aria-label={`Building Rated Trust (${sample}/10 verified matches)`}
            className="inline-flex h-6 min-w-[2.2rem] cursor-default items-center justify-center rounded border border-white/10 bg-white/[0.03] px-1.5 font-mono text-xs text-[var(--rg-text-3)] tabular-nums"
          >
            —
          </span>
        }
        content={
          <span className="block whitespace-nowrap rounded-lg border border-white/15 bg-[var(--rg-n-950)] px-3 py-1.5 font-sans text-xs font-medium text-[var(--rg-text-2)] shadow-2xl">
            Building Rated Trust ({sample}/10 verified matches)
          </span>
        }
      />
    );
  }
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const tier = getTrustTier(clamped);

  return (
    <FloatingTooltip
      className={className}
      trigger={
        <span
          tabIndex={0}
          className={cn(
            'relative inline-flex h-6 min-w-[2.2rem] cursor-default flex-col items-center justify-center overflow-hidden rounded border px-1.5 font-mono text-xs font-bold tabular-nums focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]',
            tier.bgClass,
            tier.colorClass
          )}
        >
          <span className="leading-none">{clamped}</span>
          <span className="absolute inset-x-0 bottom-0 h-[2px] bg-black/35" aria-hidden="true">
            <span className="block h-full" style={{ width: `${clamped}%`, backgroundColor: tier.barColor }} />
          </span>
        </span>
      }
      content={
        <span className="block whitespace-nowrap rounded-lg border border-white/15 bg-[var(--rg-n-950)] px-3 py-1.5 font-sans text-xs font-medium text-white shadow-2xl">
          {tier.label}
        </span>
      }
    />
  );
};

export const RatedFlagsBadge: React.FC<{ flags?: PlayerFlag[] | null; className?: string }> = ({ flags, className }) => {
  if (!flags || flags.length === 0) {
    return <span className={cn('font-mono text-xs text-[var(--rg-text-3)]', className)}>—</span>;
  }

  const severity: 'high' | 'medium' | 'low' = flags.some((f) => f.severity === 'high')
    ? 'high'
    : flags.some((f) => f.severity === 'medium')
      ? 'medium'
      : 'low';
  const severityLabel = severity === 'high' ? 'High' : severity === 'medium' ? 'Medium' : 'Low';
  const dotColor =
    severity === 'high'
      ? 'var(--rg-bad)'
      : severity === 'medium'
        ? 'var(--rg-warn)'
        : 'var(--rg-series-2)';
  const labelList = flags.map((f) => f.type).join(', ');
  const primaryDesc = flags[0]?.description || 'Active signals recorded for this player.';

  return (
    <FloatingTooltip
      align="right"
      className={className}
      trigger={
        <span
          tabIndex={0}
          aria-label={`Rated flags: ${labelList}`}
          className={cn(
            'relative inline-flex h-7 w-7 cursor-default items-center justify-center rounded-md border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]',
            severity === 'high'
              ? 'border-[var(--rg-bad)]/75 bg-[var(--rg-bad)]/14 text-white hover:bg-[var(--rg-bad)]/24'
              : severity === 'medium'
                ? 'border-[var(--rg-warn)]/75 bg-[var(--rg-warn)]/14 text-white hover:bg-[var(--rg-warn)]/24'
                : 'border-[var(--rg-series-2)]/70 bg-[var(--rg-series-2)]/12 text-white hover:bg-[var(--rg-series-2)]/22'
          )}
        >
          <RatedMarkSvg className="h-4 w-4" mainColor="#FFFFFF" dotColor={dotColor} />
          <span
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ring-2 ring-[var(--rg-n-950)]"
            style={{ backgroundColor: dotColor }}
          />
        </span>
      }
      content={
        <span className="block w-72 rounded-xl border border-white/15 bg-[var(--rg-n-950)] text-left shadow-2xl">
          <span className="flex items-center justify-between border-b border-white/10 px-3.5 py-2.5">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--rg-text-2)]">
              <RatedMarkSvg className="h-3.5 w-3.5" mainColor="#FFFFFF" dotColor={dotColor} />
              RATED FLAGS
            </span>
            <span
              className="font-sans text-xs font-bold"
              style={{ color: dotColor }}
            >
              {severityLabel}
            </span>
          </span>
          <span className="flex items-center justify-between gap-3 border-b border-white/10 px-3.5 py-2.5">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--rg-text-3)]">
              FLAGS
            </span>
            <span className="text-right font-sans text-xs font-semibold text-white">{labelList}</span>
          </span>
          <span className="block px-3.5 py-2.5 font-sans text-xs leading-relaxed text-[var(--rg-text-2)]">
            {primaryDesc}
          </span>
        </span>
      }
    />
  );
};

export const MemberIconBadge: React.FC<{ memberSince?: string | null; className?: string }> = ({ memberSince, className }) => {
  const formatted = formatMemberSince(memberSince);
  return (
    <FloatingTooltip
      className={cn('shrink-0', className)}
      trigger={
        <span
          tabIndex={0}
          aria-label={formatted ? `Rated member since ${formatted}` : 'Rated member'}
          className="inline-flex h-5 w-5 cursor-default items-center justify-center rounded border border-[var(--rg-accent)]/45 bg-[var(--rg-accent)]/12 text-white transition-colors duration-150 hover:border-[var(--rg-accent)] hover:bg-[var(--rg-accent)]/20 focus-visible:outline-2 focus-visible:outline-[var(--rg-accent)]"
        >
          <RatedMarkSvg className="h-3.5 w-3.5" mainColor="#FFFFFF" dotColor="var(--rg-accent)" />
        </span>
      }
      content={
        <span className="block whitespace-nowrap rounded-lg border border-white/15 bg-[var(--rg-n-950)] px-3 py-1.5 font-sans text-xs text-[var(--rg-text-2)] shadow-2xl">
          {formatted ? (
            <>
              Member since: <strong className="ml-1 font-mono font-bold text-white tabular-nums">{formatted}</strong>
            </>
          ) : (
            <strong className="font-semibold text-white">Rated Member</strong>
          )}
        </span>
      }
    />
  );
};

const PARTY_COLORS = ['var(--rg-series-2)', 'var(--rg-accent)', 'var(--rg-warn)', 'var(--rg-series-1)'];

export function buildPartyColorMap(players: Array<{ teamGroup?: number | null }>): Map<number, string> {
  const counts = new Map<number, number>();
  for (const p of players) {
    if (typeof p.teamGroup === 'number' && p.teamGroup > 0) {
      counts.set(p.teamGroup, (counts.get(p.teamGroup) || 0) + 1);
    }
  }
  const colorMap = new Map<number, string>();
  let idx = 0;
  for (const [group, count] of counts.entries()) {
    // Ignore team-wide indices (e.g. team_group=1 for all 5 teammates); only highlight real sub-team stacks
    if (count >= 2 && count < players.length) {
      colorMap.set(group, PARTY_COLORS[idx % PARTY_COLORS.length]);
      idx++;
    }
  }
  return colorMap;
}
