import React, { useId, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '../lib/utils';
import { getMapImage } from '../lib/mapImages';
import { MAP_CONFIGS, radarPoint, type MapEvent } from '../lib/heatmap';
export { MAP_CONFIGS, worldToMap } from '../lib/heatmap';
export type { MapConfig } from '../lib/heatmap';

interface Map2DProps {
  mapName: string; events?: MapEvent[]; viewMode?: 'heatmap' | 'pins' | 'both';
  className?: string; onEventClick?: (event: MapEvent) => void;
  title?: string; tone?: 'kill' | 'death';
}
export default function Map2D({ mapName, events = [], viewMode = 'pins', className, onEventClick, title, tone = 'kill' }: Map2DProps) {
  const mapKey = mapName.toLowerCase().startsWith('de_') ? mapName.toLowerCase() : `de_${mapName.toLowerCase()}`;
  const config = MAP_CONFIGS[mapKey];
  const image = getMapImage(mapKey);
  const reducedMotion = useReducedMotion();
  const id = useId().replace(/:/g, '');
  const [hovered, setHovered] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const plotted = useMemo(() => config ? events.flatMap(ev => {
    const pos = radarPoint(ev.x, ev.y, config);
    if (!pos) return [];
    const other = ev.type === 'death' ? radarPoint(ev.killerX, ev.killerY, config) : radarPoint(ev.victimX, ev.victimY, config);
    return [{ ev, pos, other }];
  }) : [], [events, config]);
  const activeIndex = hovered ?? selected;
  const active = activeIndex == null ? null : plotted[activeIndex];
  const density = viewMode !== 'pins';
  const pins = viewMode !== 'heatmap';
  const excluded = events.length - plotted.length;
  const describe = (ev: MapEvent) => `${ev.type === 'death' ? 'Death' : 'Kill'}${ev.round != null ? ` · Round ${ev.round}` : ''}${ev.weapon ? ` · ${ev.weapon.replace(/^weapon_/, '')}` : ''}${ev.isHeadshot ? ' · Headshot' : ''}`;
  const activate = (index: number) => { setSelected(current => current === index ? null : index); onEventClick?.(plotted[index].ev); };
  return (
    <motion.div initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .18 }}
      className={cn('tactical-radar', className)} data-tone={tone} onKeyDown={e => { if (e.key === 'Escape') { setSelected(null); setHovered(null); } }}>
      <div className="tactical-radar-heading">
        <div><span className="tactical-event-dot" /><h4>{title ?? 'Event locations'}</h4><span className="tactical-radar-count">{plotted.length}</span></div>
        <span>{mapKey.replace(/^de_/, '').replace(/_/g, ' ')}</span>
      </div>
      {!config || !image ? <div className="tactical-map-unavailable">Radar unavailable for this map. Coordinates have not been plotted.</div> : (
        <div className="tactical-radar-frame">
          <div className="tactical-radar-letters" aria-hidden="true">{'ABCDEFGHIJKLMNOP'.split('').map(letter => <span key={letter}>{letter}</span>)}</div>
          <div className="tactical-radar-numbers" aria-hidden="true">{Array.from({ length: 16 }, (_, n) => <span key={n}>{n + 1}</span>)}</div>
          <div className="tactical-radar-stage">
            <img src={image} alt={`${mapKey.replace(/^de_/, '')} radar overview`} draggable={false} />
            <svg className="tactical-radar-svg" viewBox="0 0 100 100" aria-label={`${title ?? 'Events'} on ${mapName}`}>
              <defs>{(['kill', 'death'] as const).map(type => <radialGradient key={type} id={`${id}-${type}`}>
                <stop offset="0" stopColor={type === 'kill' ? '#4fd6c6' : '#ff6b88'} stopOpacity=".5" />
                <stop offset=".4" stopColor={type === 'kill' ? '#4fd6c6' : '#ff6b88'} stopOpacity=".2" />
                <stop offset="1" stopColor={type === 'kill' ? '#4fd6c6' : '#ff6b88'} stopOpacity="0" />
              </radialGradient>)}</defs>
              <g className="tactical-radar-grid" pointerEvents="none">{Array.from({ length: 15 }, (_, n) => (n + 1) * 6.25).map(n => <React.Fragment key={n}><line x1={n} y1="0" x2={n} y2="100" /><line x1="0" y1={n} x2="100" y2={n} /></React.Fragment>)}</g>
              {density && <g pointerEvents="none" opacity={pins ? .65 : 1}>{plotted.map(({ ev, pos }, n) => <circle key={n} cx={pos.x} cy={pos.y} r="3.6" fill={`url(#${id}-${ev.type === 'death' ? 'death' : 'kill'})`} />)}</g>}
              {active?.other && <line x1={active.pos.x} y1={active.pos.y} x2={active.other.x} y2={active.other.y} stroke={active.ev.type === 'death' ? '#ff6b88' : '#4fd6c6'} strokeWidth=".25" strokeDasharray=".8 .7" pointerEvents="none" />}
              {pins && plotted.map(({ ev, pos }, index) => {
                const isActive = activeIndex === index;
                const color = ev.type === 'death' ? '#ff6b88' : '#4fd6c6';
                return <g key={index} className="tactical-radar-pin" role="button" tabIndex={0} aria-label={`${describe(ev)}${ev.actorName ? ` · ${ev.actorName}` : ''}`} aria-pressed={selected === index}
                  onMouseEnter={() => setHovered(index)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(index)} onBlur={() => setHovered(null)} onClick={() => activate(index)}
                  onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(index); } }}>
                  <title>{describe(ev)}</title><circle cx={pos.x} cy={pos.y} r="1.4" fill="transparent" />
                  {isActive && <circle cx={pos.x} cy={pos.y} r="1.25" fill={color} fillOpacity=".15" stroke={color} strokeWidth=".18" />}
                  {ev.type === 'death' ? <path d={`M${pos.x} ${pos.y - .7}l.7 .7-.7 .7-.7-.7z`} fill={color} stroke="#271018" strokeWidth=".18" /> : <circle cx={pos.x} cy={pos.y} r={isActive ? .7 : .55} fill={color} stroke="#082c29" strokeWidth=".18" />}
                </g>;
              })}
            </svg>
            {!plotted.length && <div className="tactical-radar-empty">No recorded locations for this selection</div>}
          </div>
        </div>
      )}
      <div className="tactical-radar-detail" aria-live="polite">
        {active ? <><strong>{active.ev.actorName ?? (active.ev.type === 'death' ? 'Death' : 'Kill')}</strong><span>{active.ev.type === 'death' ? 'killed by' : 'eliminated'} {active.ev.opponentName ?? 'opponent'} · {describe(active.ev)}</span></>
          : <><strong>{pins ? 'Explore the encounters' : 'Event concentration'}</strong><span>{pins ? 'Hover, focus or select a marker to inspect the duel.' : 'Brighter areas contain more recorded events.'}{excluded > 0 ? ` ${excluded} positions outside the radar were omitted.` : ''}</span></>}
      </div>
    </motion.div>
  );
}
