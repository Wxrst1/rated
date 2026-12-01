import React from 'react';
import { cn } from '../../lib/utils';
import { FloatingTooltip, formatMemberSince } from '../PlayerSignals';
import { Shield, ShieldAlert, Award, Star, Zap, TrendingUp, TrendingDown, Clock, Crosshair, Target, Sword, Disc, Activity } from 'lucide-react';

interface RatingBadgeProps {
  rating?: number;
  rank?: number;
  mode?: 'premier' | 'competitive' | 'wingman';
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const RatingBadge: React.FC<RatingBadgeProps> = ({ rating, rank, mode = 'premier', className, size = 'md' }) => {
  const getPremierTokenClass = (r: number) => {
    if (r >= 30000) return 'text-[var(--rg-tier-gold)]';
    if (r >= 25000) return 'text-[var(--rg-bad)]';
    if (r >= 20000) return 'text-[var(--rg-series-4)]';
    if (r >= 15000) return 'text-[var(--rg-special)]';
    if (r >= 10000) return 'text-[var(--rg-info)]';
    if (r >= 5000) return 'text-[var(--rg-tier-platinum)]';
    if (r >= 1) return 'text-[var(--rg-tier-silver)]';
    return 'text-[var(--rg-text-3)]';
  };

  if (mode === 'premier') {
    const colorClass = getPremierTokenClass(rating || 0);
    return (
      <div className={cn("flex items-center gap-2 font-display font-bold", className)}>
        <Shield className={cn(size === 'sm' ? 'w-4 h-4' : 'w-6 h-6', colorClass)} fill="currentColor" fillOpacity={0.1} />
        <span className={cn(size === 'sm' ? 'text-[11px]' : 'text-lg', "monospace-number tracking-tighter", colorClass)}>
          {(rating || 0).toLocaleString()}
        </span>
      </div>
    );
  }

  return (
    <div className={cn("flex items-center gap-2 font-display font-bold", className)}>
      <Award className={cn(size === 'sm' ? 'w-4 h-4' : 'w-6 h-6', "text-accent")} />
      <span className={cn(size === 'sm' ? 'text-[11px]' : 'text-lg', "text-[var(--rg-text)] uppercase tracking-widest")}>
        {rank ? `RANK ${rank}` : 'UNRANKED'}
      </span>
    </div>
  );
};

interface AvatarWithBadgeProps {
  src?: string;
  name?: string;
  registered?: boolean;
  rating?: number;
  trustScore?: number;
  size?: number;
  className?: string;
}

export type TierLevel = 1 | 2 | 3 | 4 | 5;

export function getTierFromRating(rating?: number | null): TierLevel {
  const r = Number(rating);
  if (!Number.isFinite(r) || r <= 0) return 1;
  if (r >= 1.25) return 5; // Diamante (~top 7-8%)
  if (r >= 1.05) return 4; // Platina (~top 20%)
  if (r >= 0.85) return 3; // Ouro (~top 42%)
  if (r >= 0.65) return 2; // Prata (~top 70%)
  return 1;                // Bronze (~bottom 30%)
}

export const TierBadge: React.FC<{
  level?: TierLevel;
  rating?: number;
  trustScore?: number;
  size?: number;
  className?: string;
  showLabel?: boolean;
}> = ({
  level,
  rating,
  trustScore,
  size = 24,
  className,
  showLabel = false,
}) => {
  // Rating tiers are hidden until their inputs and thresholds are validated.
  return null;
};

export const MemberBadge: React.FC<{ compact?: boolean; memberSince?: string | null; className?: string }> = ({ compact = false, memberSince, className }) => {
  const formattedSince = formatMemberSince(memberSince);
  return (
    <FloatingTooltip
      className={cn('shrink-0', className)}
      trigger={
        <span
          tabIndex={0}
          className={cn(
            'inline-flex shrink-0 cursor-default items-center gap-1 rounded-full border border-accent/60 bg-accent/15 font-mono text-[11px] font-bold uppercase tracking-wider text-accent',
            compact ? 'px-1.5 py-0.5' : 'px-2 py-0.5'
          )}
        >
          <img src="/logo/symbol.svg?v=b-slant" alt="" className="size-3 shrink-0 rounded-[2px]" aria-hidden="true" />
          <span>{compact ? 'RATED' : 'RATED MEMBER'}</span>
        </span>
      }
      content={
        <span className="block whitespace-nowrap rounded-lg border border-white/15 bg-[var(--rg-n-950)] px-3 py-1.5 font-sans text-xs text-[var(--rg-text-2)] shadow-2xl">
          {formattedSince ? (
            <>
              Member since: <strong className="ml-1 font-mono font-bold text-white tabular-nums">{formattedSince}</strong>
            </>
          ) : (
            <strong className="font-semibold text-white">Rated Member · Signed in with Steam</strong>
          )}
        </span>
      }
    />
  );
};

export const AvatarWithBadge: React.FC<AvatarWithBadgeProps> = ({ src, name, registered, rating, trustScore, size = 40, className }) => {
  const badgeSize = size >= 56 ? 'size-6' : size >= 36 ? 'size-4.5' : 'size-4';
  return (
    <div className={cn("relative shrink-0", className)} style={{ width: size, height: size }}>
      <img
        src={src || `https://api.dicebear.com/7.x/identicon/svg?seed=${name || 'guest'}`}
        alt={name}
        className={cn(
          'w-full h-full object-cover rounded-lg border',
          registered
            ? 'border-[var(--rg-accent)]/65 shadow-[0_0_14px_color-mix(in_srgb,var(--rg-accent)_22%,transparent)]'
            : 'border-[var(--rg-border)]'
        )}
      />
      {registered && (
        <span
          title="Rated member · Signed in with Steam"
          className={cn(
            'absolute -bottom-1.5 -right-1.5 flex items-center justify-center rounded-md border border-[var(--rg-accent)]/80 bg-[var(--rg-n-950)] p-0.5 shadow-[0_2px_8px_color-mix(in_srgb,var(--rg-n-950)_90%,transparent)]',
            badgeSize
          )}
        >
          <img src="/logo/symbol.svg?v=b-slant" alt="Rated member" className="h-full w-full object-contain" />
        </span>
      )}
    </div>
  );
};

interface StatTileProps {
  label: string;
  value: string | number;
  sub?: string;
  trend?: 'up' | 'down';
  trendValue?: string;
  color?: 'green' | 'yellow' | 'red' | 'gold' | 'white';
  className?: string;
}

export const StatTile: React.FC<StatTileProps> = ({ label, value, sub, trend, trendValue, color = 'white', className }) => {
  const colors: Record<string, string> = {
    green: 'text-success',
    yellow: 'text-t',
    red: 'text-danger',
    gold: 'text-success',
    white: 'text-text'
  };

  return (
    <div className={cn("bg-surface border border-border rounded-xl p-4 relative overflow-hidden group transition-[border-color,box-shadow,transform] duration-150 ease-out hover:border-[var(--rg-border-strong)]", className)}>
      <div className="text-[11px] font-mono text-muted uppercase tracking-[0.16em] mb-2">{label}</div>
      <div className={cn("text-2xl font-display font-bold tabular-nums leading-none", colors[color] || 'text-text')}>
        {value}
      </div>
      {sub && <div className="text-[11px] font-mono text-muted mt-1.5 uppercase tracking-wider">{sub}</div>}
      {trend && (
        <div className={cn("absolute top-4 right-4 flex items-center gap-1 text-[11px] font-mono font-bold", trend === 'up' ? 'text-success' : 'text-danger')}>
          {trend === 'up' ? '▲' : '▼'} {trendValue}
        </div>
      )}
    </div>
  );
};

export const SectionHeader: React.FC<{ title: string, sub?: string, className?: string, centered?: boolean }> = ({ title, sub, className, centered }) => (
  <div className={cn(
    "mb-4",
    centered ? "text-center" : "relative pl-3.5 py-0.5",
    className
  )}>
    {!centered && (
      <span
        aria-hidden="true"
        className="absolute inset-y-1 left-0 w-[3px] -skew-x-12 rounded-[1px] bg-[var(--rg-accent)]"
      />
    )}
    <h2 className="text-lg font-display font-bold text-text tracking-tight leading-snug">{title}</h2>
    {sub && <p className="text-[11px] font-mono text-muted uppercase tracking-[0.1em] mt-1.5">{sub}</p>}
  </div>
);

export const CyberCorner = ({ position = 'top-left', size = 8, color }: { position?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right', size?: number, color?: string }) => {
  const styles = {
    'top-left': 'top-[-2px] left-[-2px] border-t-2 border-l-2',
    'top-right': 'top-[-2px] right-[-2px] border-t-2 border-r-2',
    'bottom-left': 'bottom-[-2px] left-[-2px] border-b-2 border-l-2',
    'bottom-right': 'bottom-[-2px] right-[-2px] border-r-2 border-b-2'
  };
  return (
    <div 
      className={cn("absolute border-accent opacity-60 pointer-events-none z-10", styles[position])} 
      style={{ width: size, height: size, borderColor: color }}
    />
  );
};

export const StatusBadge = ({ label, color = 'gold' }: { label: string, color?: 'gold' | 'red' | 'blue' }) => {
  const colors = {
    gold: 'border-accent/40 text-accent bg-accent/5',
    red: 'border-danger/40 text-danger bg-danger/5',
    blue: 'border-[var(--rg-info)]/40 text-[var(--rg-info)] bg-[var(--rg-info-soft)]'
  };
  return (
    <span className={cn("text-[11px] font-mono px-3 py-1 border tracking-[0.14em] font-bold uppercase whitespace-nowrap rounded", colors[color])}>
      {label}
    </span>
  );
};
