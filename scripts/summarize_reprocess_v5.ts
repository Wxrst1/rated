import { readFile, writeFile } from 'node:fs/promises';

async function main() {
  const root = 'temp-demos/reprocess-v5/';
  const summary = JSON.parse(await readFile(root + 'summary.json', 'utf8'));
  const validation = JSON.parse(await readFile(root + 'validation.json', 'utf8'));
  const checkpoint = JSON.parse(await readFile(root + 'scoreboard-verification.json', 'utf8'));
  const inventory = JSON.parse(await readFile(root + 'inventory.json', 'utf8'));
  const failures = summary.outcomes.filter((row: any) => ['failed', 'partial', 'unavailable'].includes(row.status));
  const rows = failures.map((row: any) => {
    const match = inventory.find((m: any) => m.id === row.matchId);
    return `| ${row.matchId} | ${match?.map ?? 'unknown'} | ${match?.played_at ?? 'unknown'} | ${row.status} | ${String(row.reason).replace(/[|\r\n]/g, ' ')} |`;
  });
  let text = `# Reprocessamento da telemetria v5 — 19/11/2026\n\n`;
  text += `- Partidas do lote original: ${validation.totalMatches}.\n- Partidas com evidência atual para todos os jogadores: ${validation.currentMatches}.\n- Partidas que permanecem na versão antiga: ${validation.legacyMatches}.\n- Valores de pre-aim conferidos contra as evidências por duelo: ${validation.verifiedPreaimRows}.\n`;
  text += `- Resultados, K/D, assistências, equipas e ranks do checkpoint preservados: ${checkpoint.same ? 'sim' : 'NÃO; rever'}.\n\n`;
  text += `O pre-aim desta versão é a mediana do alinhamento estimado cerca de 80 ms antes de primeiros disparos separados por um período sem tiros. Rajadas e eventos de warmup são excluídos. O valor do perfil é a média das medianas das partidas válidas, com amostra mínima de dez partidas. Este cálculo não está calibrado para comparação direta com o Preaim do Leetify ou com profissionais. Valores antigos sem a evidência desta versão não entram na nova média.\n\n`;
  text += `## Exceções\n\n| Partida | Mapa | Data | Estado | Motivo |\n|---|---|---|---|---|\n${rows.join('\n') || '| — | — | — | — | Sem exceções |'}\n\n`;
  text += `## Perfis verificados\n\n`;
  for (const profile of validation.profiles) text += `- ${profile.steamId}: ${profile.validPreaimMatches} partidas com pre-aim válido; média ${profile.preaim == null ? 'ainda sem amostra' : profile.preaim + '°'}; ${profile.review.eligibleMatches} partidas e ${profile.review.duels} duelos elegíveis para sinais; ${profile.review.flags.length} flags experimentais.\n`;
  text += `\n## Divergências históricas\n\n${summary.matchesWithScoreboardDrift} partidas apresentaram diferenças no K/D extraído face ao guardado. Nos downloads, a identidade foi confirmada pelo identificador de reserva exato no URL da Valve, mapa, resultado, roster único e orientação das equipas. As diferenças estão em summary.json e não foram usadas para reescrever K/D ou resultados. Este lote atualiza apenas telemetria e evidências.\n\n`;
  text += `Relatórios: [progresso e resultados](summary.json), [validação dos valores](validation.json), [checkpoint dos resultados](scoreboard-verification.json).\n`;
  await writeFile(root + 'REPORT.md', text);
  console.log(root + 'REPORT.md');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
