import { readFile } from 'node:fs/promises';
import { parseDemo } from '../lib/demoParser';

async function main() {
  const path = process.argv.find(arg => arg.startsWith('--demo='))?.slice(7);
  if (!path) throw new Error('--demo is required');
  const parsed = await parseDemo(path);
  const inventory = JSON.parse(await readFile('temp-demos/reprocess-v5/inventory.json', 'utf8'));
  const candidates = inventory.filter((match: any) => match.map === parsed.map &&
    parsed.players.length === match.roster.length && parsed.players.every(player => match.roster.some((row: any) => row.steam_id === player.steamId)));
  console.log(JSON.stringify({ parsed: { map: parsed.map, score: [parsed.scoreTeam1, parsed.scoreTeam2] }, candidates: candidates.map((match: any) => ({
    id: match.id, savedScore: [match.score_team1, match.score_team2],
    players: parsed.players.map(player => ({ id: player.steamId, parsed: [player.kills, player.deaths, player.group],
      saved: match.roster.filter((r: any) => r.steam_id === player.steamId).map((r: any) => [r.kills, r.deaths, r.team_group])[0] })),
  })) }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
