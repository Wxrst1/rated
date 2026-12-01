import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

async function main() {
  const rootArg = process.argv.find(arg => arg.startsWith('--root='))?.slice(7);
  if (!rootArg) throw new Error('--root is required');
  const root = resolve(rootArg);
  const revision = 'cbb3e59';
  const source = execFileSync('git', ['show', `${revision}:lib/demoParser.ts`], { encoding: 'utf8', windowsHide: true });
  const modulePath = join(root, `legacy-parser-${revision}.mjs`);
  await writeFile(modulePath, ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText);
  const { parseDemo } = await import(pathToFileURL(modulePath).href);
  const baseline = JSON.parse(await readFile(join(root, 'scoreboard-snapshot.json'), 'utf8'));
  const cases = [
    ['a333d245-bc30-4d9b-ba4f-33c4d918dffa', 'temp-demos/visibility-audit-de_ancient.dem'],
    ['9cf5b348-0d4a-4ee7-899f-c108c76afe86', 'temp-demos/visibility-audit-de_dust2.dem'],
  ];
  const result: any = { revision, sourceSha256: createHash('sha256').update(source).digest('hex'),
    historicalWriterVersionProven: false, databaseWrites: false, cases: [] };
  for (const [matchId, path] of cases) {
    try {
      const parsed = await parseDemo(resolve(path));
      const saved = baseline.players.filter((row: any) => row.match_id === matchId);
      result.cases.push({ matchId, map: parsed.map, score: [parsed.scoreTeam1, parsed.scoreTeam2], rounds: parsed.totalRounds,
        players: parsed.players.map((player: any) => {
          const row = saved.find((entry: any) => entry.steam_id === player.steamId);
          const fields = { kills: player.kills, deaths: player.deaths, kd: player.kd, adr: player.adr,
            kast: player.kast, headshots: player.headshots, hs_percent: player.hsPercent, rating: player.rating,
            kills_3: player.kills3, kills_4: player.kills4, kills_5: player.kills5 };
          return { steamId: player.steamId, fields: Object.fromEntries(Object.entries(fields).map(([field, value]) =>
            [field, { legacy: value, saved: row?.[field], equal: value === row?.[field] }])) };
        }) });
    } catch (error) { result.cases.push({ matchId, error: String(error) }); }
    await writeFile(join(root, 'legacy-reproduction.json'), JSON.stringify(result, null, 2));
  }
  console.log(JSON.stringify({ legacyReproduction: join(root, 'legacy-reproduction.json'), cases: result.cases.length }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
