export interface SearchPreviewPlayer {
  steamId: string;
  name: string;
  avatar: string | null;
  status?: string;
  statusTone?: 'ingame' | 'online' | 'offline';
  premierRating?: number | null;
  faceitElo?: number | null;
  faceitLevel?: number | null;
  registered?: boolean;
}

const STORAGE_KEY = 'rated_recent_searches_v1';
const MAX_RECENT = 8;

export function getRecentSearches(): SearchPreviewPlayer[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.steamId === 'string' && typeof item.name === 'string').slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export function saveRecentSearch(player: SearchPreviewPlayer): SearchPreviewPlayer[] {
  if (typeof window === 'undefined' || !player?.steamId) return [];
  const current = getRecentSearches();
  const next: SearchPreviewPlayer[] = [
    {
      steamId: String(player.steamId),
      name: String(player.name || `Player_${String(player.steamId).slice(-4)}`),
      avatar: player.avatar || null,
      status: player.status || 'Offline',
      statusTone: player.statusTone || 'offline',
      premierRating: typeof player.premierRating === 'number' && player.premierRating > 100 ? player.premierRating : null,
      faceitElo: typeof player.faceitElo === 'number' && player.faceitElo > 0 ? player.faceitElo : null,
      faceitLevel: typeof player.faceitLevel === 'number' && player.faceitLevel > 0 ? player.faceitLevel : null,
      registered: Boolean(player.registered),
    },
    ...current.filter((item) => item.steamId !== String(player.steamId)),
  ].slice(0, MAX_RECENT);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / private mode errors
  }
  return next;
}

export function clearRecentSearches(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
