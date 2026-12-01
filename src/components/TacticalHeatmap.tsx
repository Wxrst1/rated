import { useMemo, useState } from 'react';
import { Crosshair, Info, Map as MapIcon } from 'lucide-react';
import Map2D from './Map2D';
import { buildHeatmapEvents } from '../lib/heatmap';

interface Props {
  mapName: string;
  killLog: Parameters<typeof buildHeatmapEvents>[0];
  playerId: string;
  playerName: string;
  players: { steamId: string; name: string }[];
}

function Options<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return <fieldset className="tactical-control"><legend>{label}</legend><div className="tactical-options">{options.map(option => <button type="button" key={option.value} aria-pressed={value === option.value} onClick={() => onChange(option.value)}>{option.label}</button>)}</div></fieldset>;
}

export default function TacticalHeatmap({ mapName, killLog, playerId, playerName, players }: Props) {
  const [scope, setScope] = useState<'player' | 'all'>('player');
  const [mode, setMode] = useState<'pins' | 'heatmap' | 'both'>('pins');
  const [layer, setLayer] = useState<'all' | 'kill' | 'death'>('all');
  const [round, setRound] = useState('all');
  const names = useMemo(() => Object.fromEntries(players.map(player => [player.steamId, player.name])), [players]);
  const events = useMemo(() => buildHeatmapEvents(killLog, scope === 'all' ? null : playerId, names), [killLog, scope, playerId, names]);
  const rounds = useMemo(() => [...new Set(events.flatMap(event => event.round != null ? [event.round] : []))].sort((a, b) => a - b), [events]);
  const filtered = useMemo(() => events.filter(event => round === 'all' || event.round === Number(round)), [events, round]);
  const kills = useMemo(() => filtered.filter(event => event.type === 'kill'), [filtered]);
  const deaths = useMemo(() => filtered.filter(event => event.type === 'death'), [filtered]);
  const revision = `${scope}-${playerId}-${round}-${mode}`;

  return <section className="tactical-heatmap" aria-label="2D Tactical Position Heatmap">
    <header className="tactical-heatmap-header">
      <div><span className="tactical-eyebrow"><Crosshair size={12} aria-hidden="true" /> Spatial analysis</span><h3>Where the duels happened</h3><p>{scope === 'player' ? playerName : 'All players'} <span>·</span> {round === 'all' ? 'Entire match' : `Round ${round}`}</p></div>
      <span className="tactical-map-label"><MapIcon size={13} aria-hidden="true" />{mapName.replace(/^de_/, '').replace(/_/g, ' ')}</span>
    </header>
    <div className="tactical-heatmap-layout">
      <aside className="tactical-heatmap-controls" aria-label="Heatmap filters">
        <Options<typeof scope> label="Scope" value={scope} onChange={setScope} options={[{ value: 'player', label: 'Player' }, { value: 'all', label: 'Match' }]} />
        <Options<typeof mode> label="Display" value={mode} onChange={setMode} options={[{ value: 'pins', label: 'Events' }, { value: 'heatmap', label: 'Density' }, { value: 'both', label: 'Both' }]} />
        <Options<typeof layer> label="Locations" value={layer} onChange={setLayer} options={[{ value: 'all', label: 'Both' }, { value: 'kill', label: 'Kills' }, { value: 'death', label: 'Deaths' }]} />
        <label className="tactical-round-label">Round<select value={round} onChange={event => setRound(event.target.value)}><option value="all">All rounds</option>{rounds.map(value => <option key={value} value={value}>Round {value}</option>)}</select></label>
        <div className="tactical-location-totals" aria-live="polite"><div><span><i /> Kill locations</span><strong>{kills.length}</strong></div><div data-tone="death"><span><i /> Death locations</span><strong>{deaths.length}</strong></div></div>
        <p className="tactical-heatmap-help"><Info size={14} aria-hidden="true" /><span>Kills mark the shooter's position. Deaths mark the victim's. Select an event to see the line between them.</span></p>
      </aside>
      <div className="tactical-heatmap-maps" data-single={layer !== 'all'}>
        {layer !== 'death' && <Map2D key={`kills-${revision}`} mapName={mapName} events={kills} viewMode={mode} title="Kill locations" tone="kill" />}
        {layer !== 'kill' && <Map2D key={`deaths-${revision}`} mapName={mapName} events={deaths} viewMode={mode} title="Death locations" tone="death" />}
      </div>
    </div>
    <footer className="tactical-heatmap-footer"><span><i /> Demo event coordinates</span><span>{mode === 'heatmap' ? 'Density shows event frequency, not movement or time spent.' : 'Circles = kills · Diamonds = deaths · Select a marker for duel details'}</span></footer>
  </section>;
}
