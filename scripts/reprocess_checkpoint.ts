import 'dotenv/config';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import supabase from '../lib/supabase';

async function main() {
  const ids = JSON.parse(await readFile('temp-demos/reprocess-v5/inventory.json', 'utf8')).map((row: any) => row.id);
  const { data, error } = await supabase.from('player_match_stats')
    .select('match_id,steam_id,kills,deaths,assists,team_group,result,premier_rating_after').in('match_id', ids).order('match_id').order('steam_id');
  if (error) throw error;
  const { data: matches, error: matchError } = await supabase.from('matches')
    .select('id,map,score_team1,score_team2').in('id', ids).order('id');
  if (matchError) throw matchError;
  const snapshot = { players: data, matches };
  const hash = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  if (process.argv.includes('--verify')) {
    const before = JSON.parse(await readFile('temp-demos/reprocess-v5/scoreboard-checkpoint.json', 'utf8'));
    const same = before.hash === hash;
    await writeFile('temp-demos/reprocess-v5/scoreboard-verification.json', JSON.stringify({ same, matches: matches.length, playerRows: data.length, beforeHash: before.hash, afterHash: hash }, null, 2));
    if (!same) throw new Error('Scoreboard checkpoint changed; review before reporting completion');
    console.log(JSON.stringify({ unchanged: true, matches: matches.length, playerRows: data.length }));
  } else {
    await writeFile('temp-demos/reprocess-v5/scoreboard-checkpoint.json', JSON.stringify({ stage: 'during-reprocessing; before remaining work', hash, ...snapshot }, null, 2));
    console.log(JSON.stringify({ checkpoint: true, matches: matches.length, playerRows: data.length }));
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
