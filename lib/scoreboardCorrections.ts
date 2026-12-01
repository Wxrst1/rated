import { isDeepStrictEqual } from 'node:util';

export type Correction = { matchId: string; steamId: string; beforeRow: Record<string, any>; proposedFields: Record<string, number>; evidence: any };
export function prepareScoreboardCorrections(bundle: any, snapshot: any, ace: any): Correction[] {
  if (bundle.version !== 1 || bundle.status !== 'not-applied' || bundle.databaseWrites !== false) throw new Error('Invalid candidate bundle');
  const seen = new Set<string>();
  const patches: Correction[] = bundle.candidates.map((c: any) => {
    const key = `${c.matchId}/${c.steamId}`;
    if (seen.has(key)) throw new Error('Duplicate correction');
    seen.add(key);
    const before = snapshot.players.find((p: any) => p.match_id === c.matchId && p.steam_id === c.steamId);
    if (!before || !isDeepStrictEqual(before, c.beforeRow)) throw new Error('Candidate differs from original snapshot');
    const p = c.proposedFields, f = c.finalCounter, o = c.observed;
    if (Object.keys(p).sort().join(',') !== 'headshots,hs_percent,kd,kills'
      || ![p.kills, p.headshots, f.deaths, o.teamKills].every(n => Number.isSafeInteger(n) && n >= 0)
      || o.teamKills < 1 || p.headshots > p.kills || p.kills !== f.kills || p.headshots !== f.headshots
      || before.deaths !== f.deaths || o.allDeaths !== f.deaths || o.enemyKills !== f.kills
      || before.kills - p.kills !== o.teamKills || o.unknownPhaseEvents || o.unclassifiedEvents
      || !Number.isFinite(p.kd) || !Number.isFinite(p.hs_percent)
      || p.kd !== Math.round((p.kills / Math.max(f.deaths, 1)) * 100) / 100
      || p.hs_percent !== Math.round((p.kills ? p.headshots / p.kills * 100 : 0) * 10) / 10) throw new Error(`Unreconciled evidence: ${key}`);
    return { matchId: c.matchId, steamId: c.steamId, beforeRow: before,
      proposedFields: { ...p, plus_minus: p.kills - f.deaths }, evidence: { counter: f, observed: o, scope: 'enemy kills; advanced metrics not validated' } };
  });
  const before = snapshot.players.find((p: any) => p.match_id === ace.matchId && p.steam_id === ace.steamId);
  const counter = ace.counters?.at(-1);
  const four = ace.properties?.find((p: string) => p.endsWith('m_iEnemy4Ks'));
  const five = ace.properties?.find((p: string) => p.endsWith('m_iEnemy5Ks'));
  const confirmedRound = ace.rounds?.some((r: any) => {
    const events = r.events.filter((e: any) => e.tick >= r.startTick && e.tick <= r.endTick && e.attacker === ace.steamId && e.phase === 'non-warmup');
    return events.filter((e: any) => e.kind === 'enemy-kill').length === 4 && events.filter((e: any) => e.kind === 'team-kill').length === 1;
  });
  if (!before || before.kills_5 !== 1 || before.kills_4 !== 0 || counter?.[four] !== 1 || counter?.[five] !== 0 || !confirmedRound) throw new Error('False ace evidence does not reconcile');
  const existing = patches.find(p => p.matchId === ace.matchId && p.steamId === ace.steamId);
  if (existing) { Object.assign(existing.proposedFields, { kills_4: 1, kills_5: 0 }); existing.evidence.ace = ace; }
  else patches.push({ matchId: ace.matchId, steamId: ace.steamId, beforeRow: before, proposedFields: { kills_4: 1, kills_5: 0 }, evidence: { ace } });
  return patches;
}

export async function applyScoreboardCorrections(client: { query: (...args: any[]) => Promise<any> }, patches: Correction[], batch: string, evidence: any) {
  for (const patch of patches) {
    const { rows } = await client.query('SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id=$1 AND steam_id=$2 FOR UPDATE', [patch.matchId, patch.steamId]);
    if (rows.length !== 1 || !isDeepStrictEqual(rows[0].row, patch.beforeRow)) throw new Error(`Snapshot changed: ${patch.matchId}/${patch.steamId}`);
    const fields = Object.keys(patch.proposedFields);
    if (fields.some(f => !['kills','kd','headshots','hs_percent','plus_minus','kills_4','kills_5'].includes(f))) throw new Error('Forbidden correction field');
    const updated = await client.query(`UPDATE public.player_match_stats s SET ${fields.map((f, i) => `${f}=$${i + 3}`).join(',')} WHERE match_id=$1 AND steam_id=$2 RETURNING to_jsonb(s) AS row`, [patch.matchId, patch.steamId, ...fields.map(f => patch.proposedFields[f])]);
    const expected = { ...patch.beforeRow, ...patch.proposedFields };
    if (updated.rows.length !== 1 || !isDeepStrictEqual(updated.rows[0].row, expected)) throw new Error('Unexpected update or trigger changed other fields');
    await client.query('INSERT INTO public.scoreboard_correction_history (batch_sha256,entity_table,entity_id,before_row,after_row,evidence) VALUES ($1,$2,$3,$4,$5,$6)', [batch, 'player_match_stats', patch.beforeRow.id, patch.beforeRow, expected, { ...evidence, ...patch.evidence }]);
  }
}
