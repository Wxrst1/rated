import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import supabase from '../lib/supabase';

async function main() {
  const rows: any[] = [];
  for (let start = 0; ; start += 100) {
    const { data, error } = await supabase.from('matches')
      .select('id,map,played_at,demo_url,score_team1,score_team2,round_history').order('id').range(start, start + 99);
    if (error) throw error;
    const ids = data.map(match => match.id);
    const { data: players, error: playerError } = await supabase.from('player_match_stats')
      .select('match_id,steam_id,team_group,kills,deaths').in('match_id', ids);
    if (playerError) throw playerError;
    for (const match of data) {
      const roster = players.filter(player => player.match_id === match.id);
      const evidence = match.round_history?.reviewEvidenceByPlayer;
      rows.push({ ...match, round_history: undefined, roster,
        current: roster.length > 0 && roster.every(player => evidence?.[player.steam_id]?.version === 1 &&
          evidence[player.steam_id].geometryVerified === true && Array.isArray(evidence[player.steam_id].duels)),
      });
    }
    if (data.length < 100) break;
  }
  await mkdir('temp-demos/reprocess-v5', { recursive: true });
  await writeFile('temp-demos/reprocess-v5/inventory.json', JSON.stringify(rows, null, 2));
  console.log(JSON.stringify({ total: rows.length, analyzed: rows.filter(r => r.roster.length).length,
    current: rows.filter(r => r.current).length, pending: rows.filter(r => r.roster.length && !r.current).length,
    noReplayUrl: rows.filter(r => r.roster.length && !r.current && !r.demo_url).length,
    maps: Object.fromEntries([...new Set(rows.map(r => r.map))].map(map => [map, rows.filter(r => r.map === map && r.roster.length && !r.current).length])) }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
