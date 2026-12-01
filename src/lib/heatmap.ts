export interface MapConfig { pos_x: number; pos_y: number; scale: number }
// Valve overview files, verified 2026-11-19:
// https://github.com/SteamTracking/GameTracking-CS2/tree/master/game/csgo/pak01_dir/resource/overviews
// Preserve the entire 1024px radar frame; never guess an unknown map.
export const MAP_CONFIGS: Record<string, MapConfig> = {
  de_mirage: { pos_x: -3230, pos_y: 1713, scale: 5 },
  de_dust2: { pos_x: -2476, pos_y: 3239, scale: 4.4 },
  de_inferno: { pos_x: -2087, pos_y: 3870, scale: 4.9 },
  de_nuke: { pos_x: -3453, pos_y: 2887, scale: 7 },
  de_ancient: { pos_x: -2953, pos_y: 2164, scale: 5 },
  de_anubis: { pos_x: -2796, pos_y: 3328, scale: 5.22 },
  de_vertigo: { pos_x: -3168, pos_y: 1762, scale: 4 },
  de_overpass: { pos_x: -4831, pos_y: 1781, scale: 5.2 },
};
const MAP_ALIASES: Record<string, string> = {
  'dust 2': 'de_dust2',
  'dust ii': 'de_dust2',
  'dust_2': 'de_dust2',
  'dust_ii': 'de_dust2',
  'de_dust_2': 'de_dust2',
  'de_dust_ii': 'de_dust2',
};
export function normalizeMapKey(mapName?: string | null): string {
  const raw = (mapName || '').toLowerCase().trim();
  if (!raw) return '';
  if (MAP_ALIASES[raw]) return MAP_ALIASES[raw];
  const compact = raw.replace(/\s+/g, '_');
  if (MAP_ALIASES[compact]) return MAP_ALIASES[compact];
  return compact.startsWith('de_') || compact.startsWith('cs_') ? compact : `de_${compact}`;
}
export interface MapEvent {
  type: 'kill' | 'death' | 'shot' | 'utility';
  x: number; y: number;
  killerX?: number; killerY?: number; victimX?: number; victimY?: number;
  team?: 'CT' | 'T'; weapon?: string; isHeadshot?: boolean; round?: number;
  actorName?: string; opponentName?: string;
}
export const worldToMap = (x: number, y: number, config: MapConfig) => ({
  x: ((x - config.pos_x) / config.scale / 1024) * 100,
  y: ((config.pos_y - y) / config.scale / 1024) * 100,
});
export function radarPoint(x: unknown, y: unknown, config: MapConfig) {
  if (x == null || y == null || x === '' || y === '') return null;
  if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) return null;
  const point = worldToMap(Number(x), Number(y), config);
  return point.x >= 0 && point.x <= 100 && point.y >= 0 && point.y <= 100 ? point : null;
}
interface KillRecord {
  killerSid?: string; killer_sid?: string; victimSid?: string; victim_sid?: string;
  killerName?: string; killer_name?: string; victimName?: string; victim_name?: string;
  kx?: number | null; ky?: number | null; vx?: number | null; vy?: number | null;
  round?: number; weapon?: string; headshot?: boolean;
}
export function buildHeatmapEvents(log: KillRecord[], playerId: string | null, names: Record<string, string> = {}): MapEvent[] {
  const zeroBased = log.some(item => item.round != null && Number(item.round) === 0);
  const events: MapEvent[] = [];
  const valid = (x: unknown, y: unknown) => x != null && y != null && x !== '' && y !== '' && Number.isFinite(Number(x)) && Number.isFinite(Number(y));
  for (const item of log) {
    const killer = String(item.killerSid ?? item.killer_sid ?? '');
    const victim = String(item.victimSid ?? item.victim_sid ?? '');
    const killerName = names[killer] ?? item.killerName ?? item.killer_name ?? 'Unknown player';
    const victimName = names[victim] ?? item.victimName ?? item.victim_name ?? 'Unknown player';
    const common = {
      killerX: valid(item.kx, item.ky) ? Number(item.kx) : undefined,
      killerY: valid(item.kx, item.ky) ? Number(item.ky) : undefined,
      victimX: valid(item.vx, item.vy) ? Number(item.vx) : undefined,
      victimY: valid(item.vx, item.vy) ? Number(item.vy) : undefined,
      weapon: item.weapon, isHeadshot: !!item.headshot,
      round: item.round != null && Number.isFinite(Number(item.round)) ? Number(item.round) + (zeroBased ? 1 : 0) : undefined,
    };
    if ((playerId == null || killer === playerId) && killer && killer !== '0' && killer !== victim && valid(item.kx, item.ky)) {
      events.push({ ...common, type: 'kill', x: Number(item.kx), y: Number(item.ky), actorName: killerName, opponentName: victimName });
    }
    if ((playerId == null || victim === playerId) && victim && victim !== '0' && valid(item.vx, item.vy)) {
      events.push({ ...common, type: 'death', x: Number(item.vx), y: Number(item.vy), actorName: victimName, opponentName: killerName });
    }
  }
  return events;
}
