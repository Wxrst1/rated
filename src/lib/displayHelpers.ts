export const getStatColor = (value: number, type: 'rating' | 'adr' | 'hs' | 'kast') => {
  if (type === 'rating') {
    return 'text-[var(--rg-text)]';
  }
  if (type === 'adr') {
    if (value >= 85) return 'text-success';
    if (value > 0 && value < 65) return 'text-danger';
    return 'text-[#F2F5F8]';
  }
  if (type === 'hs') {
    if (value >= 50) return 'text-success';
    if (value > 0 && value < 25) return 'text-danger';
    return 'text-[#F2F5F8]';
  }
  if (type === 'kast') {
    if (value >= 75) return 'text-success';
    if (value > 0 && value < 60) return 'text-danger';
    return 'text-[#F2F5F8]';
  }
  return 'text-[#F2F5F8]';
};

export function sanitizePlayerName(name: string | null | undefined, fallbackSteamId: string): string {
  const stripped = (name || '')
    .replace(/[\u0000-\u001F\u007F-\u009F\u00A0\u2000-\u200F\u2028-\u202F\u2060-\u206F\u2800\u3164\uFEFF\uFFA0\uFFFD]/g, '')
    .trim();
  return /\S/.test(stripped) ? stripped : fallbackSteamId;
}

export function filterEncounters<T extends { name?: string | null; steamId: string }>(
  encounters: T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return encounters;
  return encounters.filter(
    (enc) => (enc.name || '').toLowerCase().includes(q) || String(enc.steamId || '').toLowerCase().includes(q)
  );
}

export function getRelativeTime(date: Date, nowMs = Date.now()): string {
  const diff = nowMs - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m AGO`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h AGO`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d AGO`;
  return date.toLocaleDateString();
}
