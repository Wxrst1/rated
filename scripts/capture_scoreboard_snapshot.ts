import 'dotenv/config';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import supabase from '../lib/supabase';

async function main() {
  const root = process.argv.find(arg => arg.startsWith('--root='))?.slice(7);
  if (!root) throw new Error('--root is required');
  const name = process.argv.find(arg => arg.startsWith('--name='))?.slice(7) || 'scoreboard-snapshot.json';
  if (!/^[a-z][a-z0-9-]*\.json$/.test(name)) throw new Error('Invalid snapshot name');
  const ids = JSON.parse(await readFile('temp-demos/reprocess-v5/inventory.json', 'utf8')).map((row: any) => row.id);
  const [{ data: players, error }, { data: matches, error: matchError }] = await Promise.all([
    supabase.from('player_match_stats').select('*').in('match_id', ids).order('match_id').order('steam_id'),
    supabase.from('matches').select('id,map,played_at,game_mode,score_team1,score_team2,outcome_id::text,parsed_at').in('id', ids).order('id'),
  ]);
  if (error || matchError) throw error || matchError;
  const snapshot = { capturedAt: new Date().toISOString(), source: 'read-only API snapshot; not a database transaction', players, matches };
  const path = resolve(root, name);
  await writeFile(path, JSON.stringify(snapshot, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ snapshot: path, players: players.length, matches: matches.length,
    sha256: createHash('sha256').update(JSON.stringify(snapshot)).digest('hex') }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
