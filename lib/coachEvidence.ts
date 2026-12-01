/** Missing values stay missing; genuine recorded zeroes remain in the sample. */
export function metricNumber(value: unknown): number | null {
  if (value == null || typeof value === 'boolean' || typeof value === 'string' && !value.trim()) return null;
  const n = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}
export function metricMean(values: unknown[], digits = 1): number | null {
  const numbers = values.map(metricNumber).filter((n): n is number => n != null);
  return numbers.length ? Number((numbers.reduce((a, b) => a + b, 0) / numbers.length).toFixed(digits)) : null;
}
export function enemyKill(event: any): boolean {
  const killer = String(event.killerSid ?? event.killer_sid ?? '');
  const victim = String(event.victimSid ?? event.victim_sid ?? '');
  return /^\d{17}$/.test(killer) && /^\d{17}$/.test(victim) && killer !== victim
    && [2, 3].includes(event.killerTeam) && [2, 3].includes(event.victimTeam) && event.killerTeam !== event.victimTeam;
}

export type CoachSampleQuality = {
  version: 1; status: 'ready' | 'insufficient-evidence'; requiredMatches: number;
  recordedMatches: number; auditedMatches: number; metricSamples: Record<string, number>;
  period: { from: string | null; to: string | null }; independentlyValidated: false;
};

/** Availability alone is insufficient: published values must agree with their round evidence. */
export function auditedCoachRow(row: any): boolean {
  const q = row.matches?.metricQuality;
  const player = q?.players?.[row.steam_id];
  return q?.version === 1 && q.adr?.status === 'consistent' && q.kast?.status === 'consistent'
    && q.damageCountersVerified === true && player != null
    && metricNumber(row.adr) != null && metricNumber(row.kast) != null && metricNumber(row.rating) != null
    && row.adr === player.adr && row.kast === player.kast;
}

export function coachSampleQuality(rows: any[]): CoachSampleQuality {
  const fields = ['adr', 'kast', 'rating', 'hs_percent', 'accuracy', 'avg_time_to_damage', 'avg_reaction_time', 'avg_crosshair_dist'];
  const auditedMatches = rows.filter(auditedCoachRow).length;
  const dates = rows.map(r => r.matches?.played_at).filter(d => typeof d === 'string' && Number.isFinite(Date.parse(d))).sort((a,b) => Date.parse(a)-Date.parse(b));
  return { version: 1, status: auditedMatches >= 10 ? 'ready' : 'insufficient-evidence', requiredMatches: 10,
    recordedMatches: rows.length, auditedMatches, independentlyValidated: false,
    metricSamples: Object.fromEntries(fields.map(key => [key, rows.filter(r => metricNumber(r[key]) != null && (!['adr','kast','rating'].includes(key) || auditedCoachRow(r))).length])),
    period: { from: dates[0] ?? null, to: dates.at(-1) ?? null } };
}
