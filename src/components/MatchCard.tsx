import { mapName, canOpenMatch } from '../lib/matchHistory';
export { mapName, canOpenMatch } from '../lib/matchHistory';
import DataQuality from './DataQuality';
import MatchAceBadge from './MatchAceBadge';
import { type Attributes } from 'react';
import { ArrowUpRight, Map as MapIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getMapThumbnail as getMapImage } from '../lib/mapImages';
import { prefetchJson } from '../lib/apiCache';

export function MapFallbackTile({ map }: { map?: string | null }) {
  const label = mapName(map);
  const initial = (label && label !== 'Unknown map' ? label.slice(0, 2) : '?').toUpperCase();
  return (
    <div title={`${label}: map image unavailable`} className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[var(--rg-surface-2)] text-[var(--rg-text-2)]">
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage: 'linear-gradient(to right, var(--rg-border) 1px, transparent 1px), linear-gradient(to bottom, var(--rg-border) 1px, transparent 1px)',
          backgroundSize: '12px 12px',
        }}
      />
      <MapIcon className="relative" size={24} aria-hidden="true" />
    </div>
  );
}

type MatchCardProps = Attributes & {
  id: string;
  map?: string | null;
  mode?: string | null;
  date?: string | number;
  score?: string;
  result?: string;
  status?: string;
  stats?: { label: string; value: string }[];
  evidence?: unknown;
  metricQuality?: unknown;
  aces?: number;
  playerSteamId?: string;
  from: string;
};

export default function MatchCard({ id, map, mode, date, score, result, status, stats, from, evidence, metricQuality, aces, playerSteamId }: MatchCardProps) {
  const image = getMapImage(map);
  const played = date != null ? new Date(date) : null;
  const outcome = result === 'WIN' ? 'Win' : result === 'LOSS' ? 'Loss' : result === 'TIE' ? 'Draw' : null;
  const analysis = status === 'ANALYSIS_UNAVAILABLE' ? 'Analysis unavailable' : status === 'SYNCING' ? 'Import pending' : null;

  const openable = canOpenMatch(id, status);
  const barClass =
    result === 'WIN' ? 'match-card-win' :
    result === 'LOSS' ? 'match-card-loss' :
    result === 'TIE' ? 'match-card-tie' : '';
  const content = (
    <>
      <div className="match-card-map" aria-hidden="true">
        {image ? <img src={image} alt="" loading="lazy" /> : <MapFallbackTile map={map} />}
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><h3 className="match-card-title">{mapName(map)}</h3><MatchAceBadge count={aces}/></div>
        <div className="match-card-meta">
          <span className="capitalize">{mode || 'Unknown mode'}</span>
          {played && Number.isFinite(played.getTime()) && <time dateTime={played.toISOString()}>{played.toLocaleDateString(undefined, { dateStyle: 'medium' })}</time>}
        </div>
        <DataQuality evidence={evidence} metrics={metricQuality} />
        {analysis && <p className="mt-1 text-xs text-accent">{analysis}</p>}
      </div>
      <div className="text-right">
        <span className="block whitespace-nowrap text-xl font-bold tabular-nums">{score || '—'}</span>
        {outcome && <span className={'match-outcome match-outcome-' + result?.toLowerCase()}>{outcome}</span>}
      </div>
      {stats && (
        <dl className="match-card-stats">
          {stats.map(stat => <div key={stat.label}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>)}
        </dl>
      )}
      {openable && <ArrowUpRight aria-hidden="true" size={17} className="match-card-arrow" />}
    </>
  );
  const prefetch = openable ? () => prefetchJson('/api/matches/' + encodeURIComponent(id)) : undefined;
  return openable ? (
    <Link
      to={'/match/' + encodeURIComponent(id)}
      state={{ from, playerSteamId }}
      onPointerEnter={prefetch}
      onFocus={prefetch}
      className={`match-card ${barClass}`}
    >
      {content}
    </Link>
  ) : (
    <article className={`match-card ${barClass}`}>{content}</article>
  );
}

export type PlayerMatch = {
  firstKills?: number | null;
  firstDeaths?: number | null;
  ttd?: number | null;
  preaim?: number | null;
  multiKills?: {k3?:number;k4?:number;k5?:number};
  reviewEvidence?: unknown;
  metricQuality?: unknown;
  id: string;
  map?: string;
  gameMode?: string;
  game_mode?: string;
  time?: number;
  played_at?: string;
  score?: string;
  result?: string;
  status?: string;
  kills?: number;
  deaths?: number;
  assists?: number;
  adr?: number;
  rating?: number;
  kast?: number | null;
  premierRating?: number | null;
};

export function PlayerMatchCard({ match, from, showStats = false }: Attributes & { match: PlayerMatch; from: string; showStats?: boolean }) {
  const analyzed = match.result !== 'TBD' && !['SYNCING', 'ANALYSIS_UNAVAILABLE'].includes(match.status || '');
  const metric = (value: unknown, digits: number) => analyzed && value != null && Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : '—';
  return <MatchCard id={match.id} map={match.map} mode={match.gameMode || match.game_mode}
    date={match.played_at || (match.time ? match.time * 1000 : undefined)}
    score={match.score} result={match.result} status={match.status} from={from} evidence={match.reviewEvidence} metricQuality={match.metricQuality} aces={match.multiKills?.k5}
    stats={showStats ? [
      { label: 'K/D', value: analyzed && match.kills != null && match.deaths != null ? `${match.kills}/${match.deaths}` : '—' },
      { label: 'ADR', value: metric(match.adr, 0) },
      { label: 'Rating', value: metric(match.rating, 2) },
    ] : undefined} />;
}


export function PlayerMatchTable(props: Attributes & { matches: PlayerMatch[]; from: string; playerSteamId?: string }) {
  return <DenseMatchTable {...props} />;
}
import DenseMatchTable from './DenseMatchTable';
