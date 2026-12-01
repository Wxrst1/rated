import React, { useMemo, useState } from 'react';
import { cn } from '../../lib/utils';

type HitZoneKey =
  | 'head'
  | 'neck'
  | 'chest'
  | 'stomach'
  | 'leftArm'
  | 'rightArm'
  | 'leftLeg'
  | 'rightLeg';

interface BodyOutlineProps {
  className?: string;
  hitStats: Record<HitZoneKey, number>;
  colors?: Record<string, string>;
}

const ZONE_META: Record<HitZoneKey, { label: string; short: string; anchor: [number, number] }> = {
  head: { label: 'HEAD', short: 'HD', anchor: [100, 32] },
  neck: { label: 'NECK', short: 'NK', anchor: [100, 56] },
  chest: { label: 'CHEST', short: 'CH', anchor: [100, 92] },
  stomach: { label: 'STOMACH', short: 'ST', anchor: [100, 144] },
  leftArm: { label: 'L. ARM', short: 'LA', anchor: [46, 118] },
  rightArm: { label: 'R. ARM', short: 'RA', anchor: [154, 118] },
  leftLeg: { label: 'L. LEG', short: 'LL', anchor: [76, 240] },
  rightLeg: { label: 'R. LEG', short: 'RL', anchor: [124, 240] },
};

function getHeatColor(hits: number, maxHits: number, isHovered: boolean): string {
  if (hits <= 0) {
    return isHovered ? 'rgba(75, 141, 248, 0.26)' : 'rgba(75, 141, 248, 0.08)';
  }
  const intensity = Math.min(1, hits / Math.max(maxHits, 1));
  // Smoothly transition from amber-gold (#f5c842) to hot crimson-orange (#ff4d4d) on high density
  if (intensity > 0.72) {
    const alpha = 0.42 + intensity * 0.45;
    return `rgba(255, 92, 64, ${alpha.toFixed(2)})`;
  }
  const alpha = 0.2 + intensity * 0.58;
  return `rgba(245, 200, 66, ${alpha.toFixed(2)})`;
}

function getStrokeColor(hits: number, maxHits: number, isHovered: boolean): string {
  if (isHovered) return '#f5c842';
  if (hits <= 0) return 'rgba(148, 184, 232, 0.28)';
  const intensity = Math.min(1, hits / Math.max(maxHits, 1));
  return intensity > 0.72 ? 'rgba(255, 120, 82, 0.9)' : 'rgba(245, 200, 66, 0.78)';
}

export default function BodyOutline({ className, hitStats, colors = {} }: BodyOutlineProps) {
  const [hoveredZone, setHoveredZone] = useState<HitZoneKey | null>(null);

  const { total, maxHits, topZone, summary } = useMemo(() => {
    const entries = (Object.keys(ZONE_META) as HitZoneKey[]).map((key) => ({
      key,
      val: Number(hitStats[key]) || 0,
    }));
    const sum = entries.reduce((acc, e) => acc + e.val, 0);
    const max = Math.max(...entries.map((e) => e.val), 0);
    const sorted = [...entries].sort((a, b) => b.val - a.val);
    const top = sorted[0]?.val > 0 ? sorted[0].key : null;

    const pct = (v: number) => (sum > 0 ? Math.round((v / sum) * 100) : 0);
    return {
      total: sum,
      maxHits: max,
      topZone: top,
      summary: [
        { label: 'HEAD', pct: pct((hitStats.head || 0) + (hitStats.neck || 0)), accent: true },
        { label: 'CHEST', pct: pct(hitStats.chest || 0) },
        { label: 'STOMACH', pct: pct(hitStats.stomach || 0) },
        {
          label: 'LIMBS',
          pct: pct(
            (hitStats.leftArm || 0) +
              (hitStats.rightArm || 0) +
              (hitStats.leftLeg || 0) +
              (hitStats.rightLeg || 0)
          ),
        },
      ],
    };
  }, [hitStats]);

  const activeZone = hoveredZone ?? topZone;
  const activeHits = activeZone ? Number(hitStats[activeZone]) || 0 : 0;
  const activePct = total > 0 ? ((activeHits / total) * 100).toFixed(1) : '0.0';

  const zoneProps = (zone: HitZoneKey) => {
    const hits = Number(hitStats[zone]) || 0;
    const isHovered = hoveredZone === zone;
    const isTop = topZone === zone && total > 0;
    return {
      fill: colors[zone] || getHeatColor(hits, maxHits, isHovered),
      stroke: getStrokeColor(hits, maxHits, isHovered),
      strokeWidth: isHovered ? 1.8 : hits > 0 ? 1.25 : 0.85,
      filter: isHovered || isTop ? 'url(#forensic-glow)' : undefined,
      className: 'cursor-pointer transition-all duration-300',
      onMouseEnter: () => setHoveredZone(zone),
      onMouseLeave: () => setHoveredZone(null),
      onClick: () => setHoveredZone((prev) => (prev === zone ? null : zone)),
    };
  };

  return (
    <div className={cn('relative flex h-full w-full flex-col justify-between select-none', className)}>
      {/* Top HUD Readout */}
      <div className="relative z-10 flex items-center justify-between gap-2 rounded-lg border border-white/15 bg-background/80 px-3 py-2 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <span className="rated-live-dot text-accent" aria-hidden="true" />
          <span className="font-mono text-[10px] font-bold tracking-wider text-accent uppercase">
            {activeZone ? ZONE_META[activeZone].label : 'HIT DISTRIBUTION'}
          </span>
        </div>
        <span className="font-mono text-[11px] font-bold tabular-nums text-white/90">
          {total > 0 && activeZone ? `${activeHits} HITS · ${activePct}%` : 'NO IMPACT DATA'}
        </span>
      </div>

      {/* Tactical Silhouette Stage */}
      <div className="relative my-1 flex-1 min-h-0 flex items-center justify-center overflow-hidden">
        {/* Subtle radial glow behind operator */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-4 rounded-full bg-[radial-gradient(circle,rgba(245,200,66,0.12)_0%,rgba(75,141,248,0.05)_48%,transparent_75%)]"
        />

        {/* Animated Biometric Scanline */}
        <div aria-hidden="true" className="rated-body-scanline z-10" />

        <svg
          viewBox="0 0 200 340"
          className="relative z-0 h-full w-full max-h-full drop-shadow-[0_0_24px_rgba(75,141,248,0.12)]"
          role="img"
          aria-label="Anatomical hit distribution diagram"
        >
          <defs>
            <filter id="forensic-glow" x="-35%" y="-35%" width="170%" height="170%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <pattern id="forensic-grid" width="16" height="16" patternUnits="userSpaceOnUse">
              <path
                d="M 16 0 L 0 0 0 16"
                fill="none"
                stroke="rgba(255,255,255,0.035)"
                strokeWidth="0.6"
              />
            </pattern>
          </defs>

          {/* Tactical Grid & Target Rings */}
          <rect x="8" y="4" width="184" height="332" fill="url(#forensic-grid)" rx="6" />
          <circle
            cx="100"
            cy="140"
            r="74"
            fill="none"
            stroke="rgba(245,200,66,0.08)"
            strokeWidth="0.8"
            strokeDasharray="3 5"
          />
          <circle
            cx="100"
            cy="140"
            r="46"
            fill="none"
            stroke="rgba(75,141,248,0.1)"
            strokeWidth="0.7"
          />
          <line x1="100" y1="8" x2="100" y2="332" stroke="rgba(255,255,255,0.04)" strokeWidth="0.7" strokeDasharray="2 4" />
          <line x1="16" y1="140" x2="184" y2="140" stroke="rgba(255,255,255,0.04)" strokeWidth="0.7" strokeDasharray="2 4" />

          {/* ── HEAD (Contoured Tactical Helmet + Visor + Comms) ── */}
          <g {...zoneProps('head')}>
            <path d="M84 31 C82 14, 118 14, 116 31 C116 39, 113 48, 106 51 Q100 53, 94 51 C87 48, 84 39, 84 31 Z" />
            <path
              d="M87 28 C93 24, 107 24, 113 28 L111 35 C104 33, 96 33, 89 35 Z"
              fill="rgba(8,12,18,0.68)"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="0.7"
              pointerEvents="none"
            />
            <rect x="95" y="17" width="10" height="4" rx="1.5" fill="rgba(255,255,255,0.16)" pointerEvents="none" />
            <path d="M80 28 C79 28, 79 39, 80 39 L84 39 L84 28 Z" fill="rgba(255,255,255,0.18)" pointerEvents="none" />
            <path d="M116 28 L120 28 C121 28, 121 39, 120 39 L116 39 Z" fill="rgba(255,255,255,0.18)" pointerEvents="none" />
          </g>

          {/* ── NECK / COLLAR ── */}
          <path
            d="M91 50 C96 53, 104 53, 109 50 L114 63 C105 66, 95 66, 86 63 Z"
            {...zoneProps('neck')}
          />

          {/* ── CHEST (Sculpted Kevlar Plate Carrier) ── */}
          <g {...zoneProps('chest')}>
            <path d="M62 72 C68 65, 79 62, 87 62 Q100 67, 113 62 C121 62, 132 65, 138 72 C137 88, 134 106, 131 118 Q100 124, 69 118 C66 106, 63 88, 62 72 Z" />
            <path
              d="M80 73 L120 73 L116 110 Q100 113, 84 110 Z"
              fill="none"
              stroke="rgba(255,255,255,0.18)"
              strokeWidth="0.7"
              pointerEvents="none"
            />
            <line x1="100" y1="68" x2="100" y2="115" stroke="rgba(255,255,255,0.14)" strokeWidth="0.6" pointerEvents="none" />
          </g>

          {/* ── STOMACH / CORE & TACTICAL BELT ── */}
          <g {...zoneProps('stomach')}>
            <path d="M69 120 Q100 126, 131 120 C131 138, 129 154, 128 166 C118 172, 108 176, 100 177 C92 176, 82 172, 72 166 C71 154, 69 138, 69 120 Z" />
            <path d="M71 154 Q100 158, 129 154" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" pointerEvents="none" />
            <rect x="94" y="151" width="12" height="6" rx="1.5" fill="rgba(245,200,66,0.25)" stroke="rgba(245,200,66,0.45)" strokeWidth="0.6" pointerEvents="none" />
          </g>

          {/* ── LEFT ARM (Contoured Deltoid, Forearm & Glove) ── */}
          <g {...zoneProps('leftArm')}>
            <path d="M61 72 C51 74, 45 81, 43 93 L37 125 L31 163 C31 170, 35 176, 40 176 C45 176, 48 171, 49 164 L54 128 L63 92 Z" />
            <path d="M40 125 L52 126" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="0.7" pointerEvents="none" />
          </g>

          {/* ── RIGHT ARM (Contoured Deltoid, Forearm & Glove) ── */}
          <g {...zoneProps('rightArm')}>
            <path d="M139 72 C149 74, 155 81, 157 93 L163 125 L169 163 C169 170, 165 176, 160 176 C155 176, 152 171, 151 164 L146 128 L137 92 Z" />
            <path d="M148 126 L160 125" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="0.7" pointerEvents="none" />
          </g>

          {/* ── LEFT LEG (Thigh, Kneepad, Calf & Boot) ── */}
          <g {...zoneProps('leftLeg')}>
            <path d="M72 168 L97 178 C96 205, 95 224, 93 242 C92 266, 91 292, 90 314 C83 319, 73 320, 66 316 C65 307, 68 298, 70 286 L71 242 C67 218, 67 192, 72 168 Z" />
            <rect x="74" y="232" width="16" height="14" rx="4" fill="rgba(8,12,18,0.28)" stroke="rgba(255,255,255,0.2)" strokeWidth="0.7" pointerEvents="none" />
            <path d="M68 302 Q79 305, 90 302" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="0.8" pointerEvents="none" />
          </g>

          {/* ── RIGHT LEG (Thigh, Kneepad, Calf & Boot) ── */}
          <g {...zoneProps('rightLeg')}>
            <path d="M128 168 L103 178 C104 205, 105 224, 107 242 C108 266, 109 292, 110 314 C117 319, 127 320, 134 316 C135 307, 132 298, 130 286 L129 242 C133 218, 133 192, 128 168 Z" />
            <rect x="110" y="232" width="16" height="14" rx="4" fill="rgba(8,12,18,0.28)" stroke="rgba(255,255,255,0.2)" strokeWidth="0.7" pointerEvents="none" />
            <path d="M110 302 Q121 305, 132 302" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="0.8" pointerEvents="none" />
          </g>

          {/* Active Target Reticle Marker */}
          {activeZone && (
            <g pointerEvents="none">
              <circle
                cx={ZONE_META[activeZone].anchor[0]}
                cy={ZONE_META[activeZone].anchor[1]}
                r="10"
                fill="none"
                stroke="#f5c842"
                strokeWidth="1"
                strokeDasharray="3 2"
                opacity="0.9"
              />
              <circle
                cx={ZONE_META[activeZone].anchor[0]}
                cy={ZONE_META[activeZone].anchor[1]}
                r="2.4"
                fill="#f5c842"
              />
            </g>
          )}
        </svg>
      </div>

      {/* Bottom Zone Breakdown Bar */}
      <div className="relative z-10 grid grid-cols-4 gap-1.5 pt-1">
        {summary.map((item) => (
          <div
            key={item.label}
            className="rounded-lg border border-white/15 bg-background/75 px-1.5 py-1.5 text-center"
          >
            <div className="font-mono text-[9px] font-semibold tracking-wider text-white/60">{item.label}</div>
            <div
              className={cn(
                'font-mono text-[11px] font-bold tabular-nums',
                item.accent ? 'text-accent' : 'text-white/90'
              )}
            >
              {item.pct}%
            </div>
            <div className="mt-0.5 h-[2px] w-full overflow-hidden bg-white/10">
              <div
                className={cn('h-full transition-all duration-500', item.accent ? 'bg-accent' : 'bg-ct')}
                style={{ width: `${Math.min(100, item.pct)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
