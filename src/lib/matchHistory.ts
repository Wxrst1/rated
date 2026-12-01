export function mapName(map?: string | null) {
  return map && map.toLowerCase() !== 'unknown'
    ? map
        .replace(/^(de|cs)_/i, '')
        .replaceAll('_', ' ')
        .replace(/^dust2$/i, 'Dust II')
        .replace(/^cbble$/i, 'Cobblestone')
        .replace(/\b\w/g, letter => letter.toUpperCase())
    : 'Unknown map';
}

export function canOpenMatch(id: string, status?: string) {
  return !status || (!['SYNCING', 'ANALYSIS_UNAVAILABLE'].includes(status) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));
}

export type HistorySort = 'map' | 'score' | 'mode' | 'rank' | 'kills' | 'difference' | 'firstKills' | 'firstDeaths' | 'openingDifference' | 'adr' | 'ttd' | 'preaim' | 'date';
const number = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null;
export function historyValue(m: any, key: HistorySort): number | string | null {
  if (key === 'map') return m.map?.toLowerCase() ?? null;
  if (key === 'mode') return (m.gameMode || m.game_mode)?.toLowerCase() ?? null;
  if (key === 'date') { const value = m.played_at ? Date.parse(m.played_at) : typeof m.time === 'number' ? m.time * 1000 : NaN; return Number.isFinite(value) ? value : null; }
  if (key === 'rank') return (m.gameMode || m.game_mode)?.toLowerCase() === 'premier' ? number(m.premierRating) : null;
  if (key === 'score') { const match = m.score?.match(/^(\d+)\s*[–:-]\s*(\d+)$/); return match ? Number(match[1]) - Number(match[2]) : null; }
  if (key === 'difference') return number(m.kills) != null && number(m.deaths) != null ? m.kills - m.deaths : null;
  if (key === 'openingDifference') return number(m.firstKills) != null && number(m.firstDeaths) != null ? m.firstKills - m.firstDeaths : null;
  return number(m[key]);
}
export function sortMatchHistory<T>(rows: T[], key: HistorySort, direction: 'asc' | 'desc'): T[] {
  return rows.map((row, index) => ({row,index})).sort((a,b) => {
    const av=historyValue(a.row,key),bv=historyValue(b.row,key);
    if(av==null || bv==null) return av==null && bv==null ? a.index-b.index : av==null ? 1 : -1;
    const diff=typeof av==='string' ? av.localeCompare(String(bv)) : av-Number(bv);
    return (direction==='asc'?diff:-diff)||a.index-b.index;
  }).map(({row})=>row);
}
