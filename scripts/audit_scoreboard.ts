import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { parseEvent } from '@laihoe/demoparser2';
import { parseDemo } from '../lib/demoParser';
import { classifyDeath, parseScoreboardDifference } from '../lib/scoreboardAudit';

async function sha256(path: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function main() {
  const input = 'temp-demos/reprocess-v5';
  const root = join('temp-demos/scoreboard-audits', new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID());
  await mkdir(root, { recursive: true });
  const summary = JSON.parse(await readFile(join(input, 'summary.json'), 'utf8'));
  const inventory = JSON.parse(await readFile(join(input, 'inventory.json'), 'utf8'));
  const checkpoint = JSON.parse(await readFile(join(input, 'scoreboard-checkpoint.json'), 'utf8'));
  const differences = summary.outcomes.flatMap((row: any) => (row.statisticDifferences ?? []).map((text: string) => ({
    matchId: row.matchId, ...parseScoreboardDifference(text), cause: 'unresolved',
  })));
  const snapshot = { version: 1, createdAt: new Date().toISOString(), parserSourceSha256: await sha256('lib/demoParser.ts'),
    ruleVersion: 'scoreboard-observations-v1', inputSummarySha256: await sha256(join(input, 'summary.json')),
    publication: 'pending-review', differences,
    matches: inventory.map((match: any) => {
      const players = checkpoint.players.filter((row: any) => row.match_id === match.id);
      const issues: string[] = [];
      if (new Set(players.map((row: any) => row.steam_id)).size !== players.length) issues.push('duplicate-player');
      for (const player of players) {
        if (![0, 1].includes(player.team_group)) { issues.push(`${player.steam_id}: unknown-team`); continue; }
        const own = player.team_group === 0 ? match.score_team1 : match.score_team2;
        const opponent = player.team_group === 0 ? match.score_team2 : match.score_team1;
        const expected = own > opponent ? 'WIN' : own < opponent ? 'LOSS' : 'TIE';
        if (expected !== player.result) issues.push(`${player.steam_id}: result-score-inconsistent`);
      }
      const outcome = summary.outcomes.find((row: any) => row.matchId === match.id);
      return { matchId: match.id, map: match.map, playedAt: match.played_at,
        score: [match.score_team1, match.score_team2], players: players.length,
        state: issues.length || differences.some((row: any) => row.matchId === match.id) ? 'needs-review' : 'pending-event-validation',
        checks: { uniquePlayers: !issues.includes('duplicate-player'), resultMatchesStoredTeamAndScore: !issues.some(issue => issue.includes('result-score') || issue.includes('unknown-team')) },
        issues, telemetry: outcome?.status, exception: outcome?.reason ?? null,
        independentScoreboardValidation: false, roundRestartValidation: 'not-checked',
      };
    }),
    eventCases: [] as any[],
  };
  // Each run gets a new directory; never replace previous audit evidence.
  const save = () => writeFile(join(root, 'audit.json'), JSON.stringify(snapshot, null, 2));
  await save();
  for (const arg of process.argv.filter(arg => arg.startsWith('--demo='))) {
    const file = resolve(arg.slice(7));
    try {
      const parsed = await parseDemo(file);
      const candidates = inventory.filter((match: any) => match.map === parsed.map &&
        match.roster.length === parsed.players.length &&
        new Set(parsed.players.map(player => player.steamId)).size === match.roster.length &&
        parsed.players.every(player => match.roster.some((row: any) => row.steam_id === player.steamId)) &&
        ((match.score_team1 === parsed.scoreTeam1 && match.score_team2 === parsed.scoreTeam2) ||
          (match.score_team1 === parsed.scoreTeam2 && match.score_team2 === parsed.scoreTeam1)));
      if (candidates.length !== 1) throw new Error('No unique roster/map/score candidate; cannot associate evidence');
      const match = candidates[0];
      const deaths = parseEvent(file, 'player_death', ['team_num'], ['is_warmup_period']) as any[];
      const rounds = parseEvent(file, 'round_end', [], ['is_warmup_period']);
      const starts = parseEvent(file, 'round_announce_match_start', [], ['is_warmup_period']);
      const classified = deaths.map(classifyDeath);
      const demoHash = await sha256(file);
      const archive = match.id + '.dem.gz';
      await pipeline(createReadStream(file), createGzip({ level: 1 }), createWriteStream(join(root, archive), { flags: 'wx' }));
      await writeFile(join(root, match.id + '.events.json'), JSON.stringify({ deaths, rounds, starts, classified }, null, 2));
      const players = match.roster.map((row: any) => {
        const count = (kind: string, phase = 'non-warmup') => classified.filter(event => event.attacker === row.steam_id && event.kind === kind && event.phase === phase).length;
        const extracted = parsed.players.find(player => player.steamId === row.steam_id)!;
        return { steamId: row.steam_id, saved: { kills: row.kills, deaths: row.deaths },
          parsed: { kills: extracted.kills, deaths: extracted.deaths },
          observations: { enemyKills: count('enemy-kill'), teamKills: count('team-kill'),
            suicides: count('suicide'), worldDeaths: classified.filter(event => event.victim === row.steam_id && event.kind === 'world' && event.phase === 'non-warmup').length,
            nonWarmupDeaths: classified.filter(event => event.victim === row.steam_id && event.phase === 'non-warmup').length,
            warmupKills: count('enemy-kill', 'warmup') + count('team-kill', 'warmup'),
            unknownPhaseEvents: classified.filter(event => (event.attacker === row.steam_id || event.victim === row.steam_id) && event.phase === 'unknown').length,
            unknownTeamKills: count('unclassified') },
          conclusion: 'Unresolved: event counts require round-boundary and final-scoreboard confirmation',
        };
      });
      snapshot.eventCases.push({ matchId: match.id, demoSha256: demoHash, archive,
        association: 'unique-map-roster-score-candidate; reservation-not-verified',
        rawDeathCount: deaths.length, players, independentScoreboardValidation: false });
      console.log(JSON.stringify({ audited: match.id, events: deaths.length, archive }));
    } catch (error) {
      snapshot.eventCases.push({ file, error: String(error), independentScoreboardValidation: false });
      console.error(JSON.stringify({ file, error: String(error) }));
    }
    await save();
  }
  let report = '# Auditoria inicial de equipas, resultados e K/D\n\n';
  report += `Partidas: ${snapshot.matches.length}. Divergências: ${new Set(differences.map((row: any) => row.matchId)).size} partidas / ${differences.length} jogadores.\n\n`;
  report += 'Esta auditoria observa diferenças; não decide qual scoreboard está correto. Não escreve na base de dados. Todos os casos aguardam validação independente. As verificações de resultado usam equipas e scores do mesmo snapshot e não provam a atribuição original de equipa. Não são impostas regras fixas de 5 jogadores ou 13 rondas.\n\n';
  report += '| Partida | Mapa | SteamID | Guardado K/D | Extraído K/D | Δ kills | Δ mortes | Causa |\n|---|---|---|---|---|---|---|---|\n';
  for (const row of differences) report += `| ${row.matchId} | ${inventory.find((match: any) => match.id === row.matchId)?.map} | ${row.steamId} | ${row.savedKills}/${row.savedDeaths} | ${row.replayKills}/${row.replayDeaths} | ${row.killDelta} | ${row.deathDelta} | Por confirmar |\n`;
  report += '\n## Eventos disponíveis\n\n';
  for (const item of snapshot.eventCases) {
    if (item.error) { report += `- Leitura incompleta: ${item.error}\n`; continue; }
    report += `### ${item.matchId}\n\nDemo: ${item.demoSha256}; arquivo: ${item.archive}.\n\n| Jogador | Guardado | Parser | Kills adversárias | Team kills | Suicídios | Mortes pelo mapa | Mortes não-warmup | Warmup kills | Fase desconhecida |\n|---|---|---|---|---|---|---|---|---|---|\n`;
    for (const player of item.players) { const o = player.observations;
      report += `| ${player.steamId} | ${player.saved.kills}/${player.saved.deaths} | ${player.parsed.kills}/${player.parsed.deaths} | ${o.enemyKills} | ${o.teamKills} | ${o.suicides} | ${o.worldDeaths} | ${o.nonWarmupDeaths} | ${o.warmupKills} | ${o.unknownPhaseEvents} |\n`;
    }
    report += '\nContagens brutas por flags dos eventos; rondas reiniciadas, eventos após o fim e substituições de bots ainda não reconciliados. Não equivalem ao scoreboard final.\n\n';
  }
  report += '\nHistórico: cada execução cria uma pasta nova. As demos destes casos são conservadas em gzip, sem eliminação automática. audit.json contém a versão das regras, o hash do parser e estados por partida. Estes estados são locais e ainda não controlam a publicação no servidor.\n';
  await writeFile(join(root, 'REPORT.md'), report);
  console.log(JSON.stringify({ report: join(root, 'REPORT.md'), matches: snapshot.matches.length, differences: differences.length,
    internalConsistencyFailures: snapshot.matches.filter((match: any) => match.issues.length).length }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
