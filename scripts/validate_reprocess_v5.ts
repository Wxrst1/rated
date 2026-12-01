import 'dotenv/config';
import { readFile, writeFile } from 'node:fs/promises';
import supabase from '../lib/supabase';
import { evaluateReviewSignals, versionedPreaim, type ReviewEvidence } from '../lib/reviewSignals';

async function main() {
  const inventory = JSON.parse(await readFile('temp-demos/reprocess-v5/inventory.json', 'utf8'));
  const ids = inventory.map((match: any) => match.id);
  const { data: matches, error } = await supabase.from('matches').select('id,map,round_history').in('id', ids);
  if (error) throw error;
  const { data: stats, error: statsError } = await supabase.from('player_match_stats')
    .select('match_id,steam_id,preaim_percent').in('match_id', ids);
  if (statsError) throw statsError;
  const byMatch = new Map(matches.map(match => [match.id, match]));
  let verifiedPreaimRows = 0;
  for (const row of stats) {
    const evidence = byMatch.get(row.match_id)?.round_history?.reviewEvidenceByPlayer?.[row.steam_id] as ReviewEvidence | undefined;
    if (evidence?.version !== 1 || !evidence.geometryVerified) continue;
    const angles = evidence.duels.flatMap(duel => duel.preaimDegrees != null ? [duel.preaimDegrees] : []).sort((a, b) => a - b);
    const middle = Math.floor(angles.length / 2);
    const median = angles.length ? (angles.length % 2 ? angles[middle] : (angles[middle - 1] + angles[middle]) / 2) : null;
    const expected = median == null ? null : Math.round(median * 10) / 10;
    if (expected !== row.preaim_percent) throw new Error(`Stored preaim differs from its evidence for ${row.match_id}/${row.steam_id}`);
    verifiedPreaimRows++;
  }
  const currentMatches = matches.filter(match => {
    const roster = stats.filter(row => row.match_id === match.id);
    return roster.length && roster.every(row => {
      const evidence = match.round_history?.reviewEvidenceByPlayer?.[row.steam_id];
      return evidence?.version === 1 && evidence.geometryVerified === true && Array.isArray(evidence.duels);
    });
  }).length;
  const profiles = ['76561199225914225', '76561199834318197'].map(steamId => {
    const rows = stats.filter(row => row.steam_id === steamId);
    const profileMatches = rows.map(row => ({ id: row.match_id, map: byMatch.get(row.match_id)?.map,
      reviewEvidence: byMatch.get(row.match_id)?.round_history?.reviewEvidenceByPlayer?.[steamId] }));
    const values = rows.flatMap(row => {
      const value = versionedPreaim(row.preaim_percent, byMatch.get(row.match_id)?.round_history?.reviewEvidenceByPlayer?.[steamId]);
      return value == null ? [] : [value];
    });
    return { steamId, validPreaimMatches: values.length,
      preaim: values.length >= 10 ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10) / 10 : null,
      review: evaluateReviewSignals(profileMatches) };
  });
  const report = { totalMatches: matches.length, currentMatches, legacyMatches: matches.length - currentMatches,
    verifiedPreaimRows, profiles };
  await writeFile('temp-demos/reprocess-v5/validation.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
