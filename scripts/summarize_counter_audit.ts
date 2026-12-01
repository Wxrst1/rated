import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { killAccountingStatus } from '../lib/scoreboardAudit';

async function main() {
  const rootArg = process.argv.find(arg => arg.startsWith('--root='))?.slice(7);
  if (!rootArg) throw new Error('--root is required');
  const root = resolve(rootArg);
  const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
  const baseline = JSON.parse(await readFile(join(root, 'scoreboard-snapshot.json'), 'utf8'));
  const folders = (await readdir(root)).filter(name => /^counter-audit(?:-shard-\d+)?$/.test(name));
  const matches: any[] = [];
  const sources: any[] = [];
  const alternateSources: any[] = [];
  const auditHistory: any[] = [];
  for (const folder of folders) {
    try {
      const path = join(root, folder, 'audit.json');
      const audit = JSON.parse(await readFile(path, 'utf8'));
      if (audit.databaseWrites !== false) throw new Error('Unexpected audit write policy');
      sources.push({ path, parserSha256: audit.parserSha256, auditorSha256: audit.auditorSha256, baselineSha256: audit.baselineSha256 });
      for (const row of audit.matches) matches.push({ ...row, evidenceFile: row.players ? join(root, folder, row.matchId + '.events.json') : null });
    } catch (error: any) { if (error.code !== 'ENOENT') throw error; }
  }
  if (new Set(matches.map(row => row.matchId)).size !== matches.length) throw new Error('Duplicate match audits; review before merging');
  for (const file of (await readdir(root)).filter(name => /^counter-alternate-\d+\.json$/.test(name)).sort()) {
    const replacement = JSON.parse(await readFile(join(root, file), 'utf8'));
    if (replacement.databaseWrites !== false) throw new Error('Unexpected alternate audit write policy');
    alternateSources.push({ path: join(root, file), primaryAuditSha256: replacement.primaryAuditSha256, readerSourceSha256: replacement.readerSourceSha256 });
    for (const row of replacement.matches) {
      const index = matches.findIndex(original => original.matchId === row.matchId);
      const original = matches[index];
      if (index < 0 || original.state !== 'needs-review' || !row.supersedes || row.supersedes.exception !== original.exception) {
        throw new Error(`Alternate audit does not explicitly supersede a known failure: ${row.matchId}`);
      }
      auditHistory.push(original);
      matches[index] = row;
    }
  }
  const expected = new Set(manifest.outcomes.map((row: any) => row.matchId));
  if (matches.some(row => !expected.has(row.matchId))) throw new Error('Audit contains an unexpected match');
  const counterBaselineNotes: any[] = [];
  try {
    const evidencePath = join(root, 'nuke-counter-offset-evidence.json');
    const evidence = JSON.parse(await readFile(evidencePath, 'utf8'));
    const match = matches.find(row => row.matchId === evidence.matchId);
    if (match?.state === 'needs-review' && !match.exception) {
      const raw = JSON.parse(await readFile(match.evidenceFile, 'utf8'));
      const deathField = evidence.fields.find((field: string) => field.endsWith('.m_iDeaths'));
      for (const player of match.players.filter((row: any) => !row.countsReconciled)) {
        const atStart = evidence.rows.find((row: any) => row.steamid === player.steamId && row.tick === evidence.matchStartTick);
        const atEnd = evidence.rows.filter((row: any) => row.steamid === player.steamId).sort((a: any, b: any) => b.tick - a.tick)[0];
        const before = raw.classified.filter((row: any) => row.victim === player.steamId && row.phase === 'non-warmup' && row.tick < evidence.matchStartTick);
        const after = raw.classified.filter((row: any) => row.victim === player.steamId && row.phase === 'non-warmup' && row.tick >= evidence.matchStartTick);
        if (before.length > 0 && atStart?.[deathField] === before.length && atEnd?.[deathField] - atStart[deathField] === player.replay.deaths && after.length === player.replay.deaths) {
          counterBaselineNotes.push({ matchId: match.matchId, steamId: player.steamId, evidencePath,
            matchStartTick: evidence.matchStartTick, preStartDeathTicks: before.map((row: any) => row.tick),
            counterAtStart: atStart[deathField], rawFinalCounter: atEnd[deathField], competitiveDeaths: after.length,
            interpretation: 'The game counter retained a pre-match death. Do not replace competitive deaths with the raw total automatically.' });
          match.exception = 'Pre-match death retained in engine counter; baseline adjustment requires explicit scope validation';
        }
      }
    }
  } catch (error: any) { if (error.code !== 'ENOENT') throw error; }
  const count = (rows: any[], key: string) => rows.reduce((totals: any, row: any) => ({ ...totals, [row[key]]: (totals[row[key]] || 0) + 1 }), {});
  const players = matches.flatMap(match => (match.players || []).map((player: any) => ({ ...player, matchId: match.matchId, map: match.map,
    accountingStatus: killAccountingStatus(player.saved.kills, player.observed.enemyKills, player.observed.teamKills, player.engineFinal?.kills) })));
  const changed = players.filter(player => player.saved.kills !== player.replay.kills || player.saved.deaths !== player.replay.deaths);
  const differences = players.flatMap(player => player.differences.map((difference: any) => ({ matchId: player.matchId, steamId: player.steamId, ...difference })));
  const metrics = count(differences, 'field');
  const progress = { completed: matches.length, total: manifest.total, archiveStates: count(manifest.outcomes, 'status'), auditStates: count(matches, 'state'),
    playersCompared: players.length, killDeathDifferences: changed.length, matchesWithKillDeathDifferences: new Set(changed.map(player => player.matchId)).size,
    teamKillEvents: matches.reduce((sum, row) => sum + (row.teamKillEvents?.length || 0), 0),
    ruleExceptions: matches.filter(row => row.savedMinusEnemyEqualsTeamKills === false).map(row => row.matchId),
    advancedParserComparisonRows: players.filter(player => !player.replay.source).length,
    alternateReaderMatches: matches.filter(row => row.parserComparison).length,
    accountingGroups: count(players, 'accountingStatus'),
    derivedDifferences: metrics };
  await writeFile(join(root, 'counter-progress.json'), JSON.stringify(progress, null, 2));
  console.log(JSON.stringify(progress));
  if (process.argv.includes('--partial')) return;
  if (matches.length !== expected.size) throw new Error('Audit incomplete: use --partial for progress only');
  if (new Set(sources.map(source => source.parserSha256)).size !== 1 || new Set(sources.map(source => source.baselineSha256)).size !== 1) {
    throw new Error('Audit shards used different parser or snapshot versions');
  }
  matches.sort((a, b) => a.matchId.localeCompare(b.matchId));
  const merged = { version: 1, generatedAt: new Date().toISOString(), databaseWrites: false, independentManualScoreboardReview: false,
    definition: 'Kills = adversaries only. Deaths include team kills, suicides and world deaths during valid match play.', sources, alternateSources, auditHistory, counterBaselineNotes, progress, matches };
  await writeFile(join(root, 'counter-audit-merged.json'), JSON.stringify(merged, null, 2));
  const candidates = changed.filter(player => player.countsReconciled && player.accountingStatus === 'includes-team-kills').map(player => {
    const before = baseline.players.find((stored: any) => stored.match_id === player.matchId && stored.steam_id === player.steamId);
    const kills = player.engineFinal.kills;
    const deaths = player.engineFinal.deaths;
    const headshots = player.engineFinal.headshots;
    if (before.deaths !== deaths) throw new Error('Do not generate a team-kill correction for mismatched deaths');
    const hsPercent = kills > 0 ? (headshots / kills) * 100 : 0;
    const after = { kills, kd: Math.round((deaths > 0 ? kills / deaths : kills) * 100) / 100,
      headshots, hs_percent: Math.round(hsPercent * 10) / 10 };
    for (const [field, value] of Object.entries(after)) {
      const expected = player.differences.find((difference: any) => difference.field === field)?.replay ?? before[field];
      if (typeof expected === 'number' && Math.abs(value - expected) > 0.00001) throw new Error(`Candidate differs from the verified extraction: ${player.matchId}/${player.steamId}/${field}`);
    }
    return { matchId: player.matchId, steamId: player.steamId, beforeRow: before, proposedFields: after,
      finalCounter: player.engineFinal, observed: player.observed,
      otherMetricDifferencesPending: player.differences.filter((difference: any) => !Object.hasOwn(after, difference.field)) };
  });
  await writeFile(join(root, 'counter-correction-candidates.json'), JSON.stringify({ version: 1, status: 'not-applied',
    databaseWrites: false, candidates,
    note: 'Evidence-backed count candidates only. Other metric differences are retained for separate validation; this file performs no updates.' }, null, 2));
  const clean = (value: unknown) => String(value ?? '—').replace(/[|\r\n]/g, ' ');
  let report = '# Contagens do scoreboard — auditoria por demo e jogador\n\n';
  report += `Partidas do lote: ${manifest.total}. Partidas auditadas: ${matches.length}. Jogadores comparados: ${players.length}.\n\n`;
  report += `Arquivo: ${JSON.stringify(progress.archiveStates)}. Auditoria: ${JSON.stringify(progress.auditStates)}.\n\n`;
  report += '**Não foram alterados dados na base de dados.** As kills são definidas como eliminações adversárias. Team kills não dão kills; suicídios e mortes pelo mapa também não. Todas essas mortes contam nas deaths. Os contadores são os da própria demo; não foi feita uma revisão manual do scoreboard visual.\n\n';
  report += `Foram preparados ${candidates.length} candidatos de correção das contagens em counter-correction-candidates.json, com a linha antiga completa e os campos propostos. Não foram aplicados. Os outros cálculos ficam separados para validação.\n\n`;
  report += `## Regra e grupo de controlo\n\nA regra testada é: kills guardadas − kills adversárias observadas = team kills observadas. Há ${progress.teamKillEvents} team kills nos eventos das demos examinadas.\n\n`;
  report += `- Jogadores com team kills: ${players.filter(player => player.observed.teamKills > 0).length}.\n- Jogadores sem team kills: ${players.filter(player => player.observed.teamKills === 0).length}.\n- Jogadores cujas kills diferem entre o snapshot e o parser: ${changed.length}.\n- Partidas que quebram a regra: ${progress.ruleExceptions.length}.\n\n`;
  for (const matchId of progress.ruleExceptions) report += `- Exceção: ${matchId}.\n`;
  report += '\nEstados da contabilidade (a igualdade da regra não é universal):\n\n| Grupo | Jogadores |\n|---|---|\n';
  for (const [group, total] of Object.entries(progress.accountingGroups)) report += `| ${group} | ${total} |\n`;
  report += '\nPartidas com team kills e kills guardadas iguais ao contador já excluem essas team kills. Não se subtraem team kills novamente desses valores.\n\n';
  report += '| Partida de controlo com TK já separadas | SteamID | Kills guardadas | Kills adversárias | Team kills |\n|---|---|---|---|---|\n';
  for (const player of players.filter(row => row.accountingStatus === 'already-excludes-team-kills')) report += `| ${player.matchId} | ${player.steamId} | ${player.saved.kills} | ${player.observed.enemyKills} | ${player.observed.teamKills} |\n`;
  report += '\n## Diferenças de K/D\n\n| Partida | Mapa | SteamID | Guardado | Extração | Contador da demo | TK | Tick do contador | Regra |\n|---|---|---|---|---|---|---|---|---|\n';
  for (const player of changed) report += `| ${player.matchId} | ${clean(player.map)} | ${player.steamId} | ${player.saved.kills}/${player.saved.deaths} | ${player.replay.kills}/${player.replay.deaths} | ${player.engineFinal?.kills ?? '—'}/${player.engineFinal?.deaths ?? '—'} | ${player.observed.teamKills} | ${player.engineFinal?.tick ?? '—'} | ${player.killEvidence.savedIncludesTeamKills} |\n`;
  report += '\n## Efeitos nas métricas derivadas\n\n| Campo | Linhas com diferença |\n|---|---|\n';
  for (const [field, total] of Object.entries(metrics)) report += `| ${field} | ${total} |\n`;
  report += `\nComparação das métricas avançadas do parser: ${progress.advancedParserComparisonRows} linhas. O leitor alternativo foi usado em ${progress.alternateReaderMatches} partidas para confrontar eventos com contadores; nessa passagem, os restantes cálculos avançados não foram repetidos.\n\n`;
  report += 'Estas diferenças não são automaticamente atribuídas às team kills. ADR, KAST e rating dependem também de dano, rondas e outras regras. Os valores da nova extração continuam sujeitos à validação dessas fontes. Não se deve substituir todos estes campos só porque diferem.\n\n';
  report += 'Os detalhes de cada valor antigo e extraído estão em `counter-metric-differences.csv` e no JSON agregado.\n\n';
  try {
    const ace = JSON.parse(await readFile(join(root, 'ace-evidence.json'), 'utf8'));
    const stored = baseline.players.find((player: any) => player.match_id === ace.matchId && player.steam_id === ace.steamId);
    const final = ace.counters[0];
    const fiveKey = ace.properties.find((key: string) => key.endsWith('.m_iEnemy5Ks'));
    const fourKey = ace.properties.find((key: string) => key.endsWith('.m_iEnemy4Ks'));
    const round = ace.rounds.find((entry: any) => entry.events.filter((event: any) => event.kind === 'enemy-kill').length === 4 && entry.events.filter((event: any) => event.kind === 'team-kill').length === 1);
    if (stored?.kills_5 === 1 && final?.[fiveKey] === 0 && final?.[fourKey] >= 1 && round) {
      report += `### 5K indevido confirmado\n\nNa partida ${ace.matchId}, ${ace.steamId} tem um 5K guardado. Entre os ticks ${round.startTick} e ${round.endTick} ocorreram quatro kills adversárias e uma team kill. Os contadores da demo registam zero 5K e um 4K. Evidência: ace-evidence.json. A proposta de contagens não altera estes campos automaticamente.\n\n`;
    }
  } catch (error: any) { if (error.code !== 'ENOENT') throw error; }
  report += '## Partidas destacadas\n\n';
  for (const match of matches.filter(row => row.matchId.startsWith('5b15b595') || row.matchId.startsWith('f004cfc7'))) {
    report += `### ${match.matchId}\n\nEstado: ${match.state}. Team kills: ${match.teamKillEvents?.length ?? '—'}.\n\n| Tick | Atacante | Vítima | Lados | Arma |\n|---|---|---|---|---|\n`;
    for (const event of match.teamKillEvents || []) report += `| ${event.tick} | ${event.attacker} | ${event.victim} | ${event.attackerTeam}/${event.victimTeam} | ${clean(event.weapon)} |\n`;
    report += '\n';
  }
  report += '## Cobertura e exceções\n\n| Partida | Mapa | Estado | Regra | Observação |\n|---|---|---|---|---|\n';
  for (const match of matches) report += `| ${match.matchId} | ${clean(match.map)} | ${match.state} | ${match.savedMinusEnemyEqualsTeamKills ?? '—'} | ${clean(match.exception)} |\n`;
  report += '\n## Limites e proveniência\n\nOs estados “counts-reconciled” aplicam-se às contagens verificadas, não a todas as métricas. A auditoria procura resets dos contadores e conserva eventos e frames; não certifica, por esse facto, todas as substituições de bots ou rondas reiniciadas.\n\n';
  for (const note of counterBaselineNotes) report += `Exceção de âmbito em ${note.matchId}: ${note.steamId} tem uma morte pré-jogo nos ticks ${note.preStartDeathTicks.join(', ')}. O anúncio de início é no tick ${note.matchStartTick}; o contador já vale ${note.counterAtStart} nesse momento e termina em ${note.rawFinalCounter}. Após o início há ${note.competitiveDeaths} mortes, iguais às do parser e da base de dados. Não se deve corrigir automaticamente ${note.competitiveDeaths} para ${note.rawFinalCounter}. Evidência: nuke-counter-offset-evidence.json.\n\n`;
  report += 'O código antigo `cbb3e59` pedia mortes sem campos adicionais de equipa e admitia atribuir kills quando a equipa da vítima era desconhecida. O gravador copia os valores do parser. Não há versão ou origem individual nas linhas históricas, pelo que não se atribui uma execução concreta a cada linha apenas pelo histórico do código.\n\n';
  report += 'Demos locais previamente conservadas têm identidade comparada por mapa, jogadores, equipas e resultado; apenas downloads vinculados à reserva exata são assinalados como tal no JSON. Os arquivos e os snapshots são conservados; não existe publicação automática destes resultados.\n';
  report += `\nO histórico agregado conserva ${auditHistory.length} falhas do leitor principal e a evidência das novas tentativas, em vez de apagar as falhas anteriores.\n`;
  await writeFile(join(root, 'COUNTER-REPORT.md'), report);
  const csv = ['matchId,steamId,field,saved,replay', ...differences.map(row => [row.matchId, row.steamId, row.field, row.saved, row.replay].join(','))].join('\n') + '\n';
  await writeFile(join(root, 'counter-metric-differences.csv'), csv);
  console.log(join(root, 'COUNTER-REPORT.md'));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
