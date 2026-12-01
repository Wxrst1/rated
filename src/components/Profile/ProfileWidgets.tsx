import React from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '../../lib/utils';
export { getRelativeTime } from '../../lib/displayHelpers';

export const CommendBadge = ({ label, value, icon: Icon }: any) => (
  <div className="flex items-center gap-3">
    <Icon size={14} className="text-accent/70" aria-hidden="true" />
    <span className="text-xl font-display font-black text-white tabular-nums">{value}</span>
    <span className="text-[11px] font-mono text-muted uppercase tracking-widest">{label}</span>
  </div>
);

export const StatMini = ({ label, value, trend, color = 'white' }: any) => {
  const colors: Record<string, string> = { green: 'text-success', gold: 'text-accent', accent: 'text-white/80', white: 'text-white' };
  return (
    <div className="flex flex-col items-center md:items-start px-4">
      <span className="text-[11px] font-mono text-muted uppercase tracking-[0.2em] mb-1">{label}</span>
      <div className="flex items-baseline gap-2">
        <span className={cn("text-3xl font-display font-black tracking-tighter tabular-nums leading-none", colors[color] || 'text-white')}>{value}</span>
        {trend && (
          <span
            className={cn("text-[11px] font-mono font-bold", trend === 'up' ? 'text-success' : 'text-danger')}
            aria-label={trend === 'up' ? 'Trending up' : 'Trending down'}
          >
            {trend === 'up' ? '▲' : '▼'}
          </span>
        )}
      </div>
    </div>
  );
};

export const PerformanceBar = ({
  label,
  value,
  average,
  trend,
  trendValue,
}: {
  label: string;
  value: number;
  average: number;
  trend: 'up' | 'down';
  trendValue: number;
}) => (
  <div className="space-y-2 group cursor-default">
    <div className="flex justify-between items-end">
      <span className="text-[11px] font-mono font-bold text-muted group-hover:text-white transition-colors duration-150 ease-out uppercase tracking-[0.16em]">{label}</span>
      <div className="flex items-center gap-3">
        <span className="text-[11px] font-mono text-white/85 tabular-nums monospace-number">{value}</span>
        <div className={cn("flex items-center gap-1 text-[11px] font-mono font-bold tabular-nums", trend === 'up' ? 'text-success' : 'text-danger')}>
          {trend === 'up' ? <TrendingUp size={11} aria-hidden="true" /> : <TrendingDown size={11} aria-hidden="true" />}
          {trendValue > 0 ? (trend === 'up' ? `+${trendValue}` : `-${trendValue}`) : trendValue}
        </div>
      </div>
    </div>
    <div className="h-1.5 bg-white/5 relative overflow-hidden rounded-full">
      <div
        className="absolute top-0 bottom-0 w-0.5 bg-white/30 z-10"
        style={{ left: `${average}%` }}
        title={`Average: ${average}`}
      />
      <motion.div
        initial={{ width: 0 }}
        animate={{ width: `${value}%` }}
        transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
        className={cn("absolute top-0 bottom-0 h-full rounded-full", value >= average ? 'bg-white' : 'bg-white/40')}
      />
    </div>
  </div>
);

export const GaugeCard = ({ label, value, sub, color }: any) => (
  <div className="bg-white/[0.02] border border-white/10 p-8 flex flex-col items-center justify-center relative overflow-hidden group">
    <svg className="w-32 h-32" viewBox="0 0 128 128">
      <circle cx="64" cy="64" r="58" fill="none" stroke="currentColor" strokeWidth="6" className="text-white/5" />
      <motion.circle
        cx="64"
        cy="64"
        r="58"
        fill="none"
        stroke="currentColor"
        strokeWidth="6"
        className={cn(color === 'success' ? 'text-success' : 'text-accent')}
        strokeDasharray={364}
        initial={{ strokeDashoffset: 364 }}
        animate={{ strokeDashoffset: 364 - (364 * value) / 100 }}
        transition={{ duration: 0.8, ease: [0.23, 1, 0.32, 1] }}
        transform="rotate(-90 64 64)"
      />
      <text x="64" y="54" textAnchor="middle" className="fill-white font-display font-black tabular-nums">
        <tspan x="64" dy="-5" className="text-4xl">{value}</tspan>
        <tspan x="64" dy="22" className="fill-white/70 text-[11px] font-mono font-bold uppercase tracking-widest">{sub}</tspan>
      </text>
    </svg>
    <div className="text-[11px] font-mono font-bold text-white uppercase tracking-[0.25em] mt-5">{label}</div>
  </div>
);
