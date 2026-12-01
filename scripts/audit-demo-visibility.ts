import { writeFile } from 'node:fs/promises';
import { analyzeTickData, type DuelAudit } from '../lib/tickParser';

async function main() {
  const [demo, output] = process.argv.slice(2);
  if (!demo) throw new Error('Usage: npm exec -- tsx scripts/audit-demo-visibility.ts <demo.dem> [report.json]');
  const duels: DuelAudit[] = [];
  const report = await analyzeTickData(demo, duel => duels.push(duel));
  if (!report) throw new Error('Demo analysis failed');
  const counts: Partial<Record<DuelAudit['status'], number>> = {};
  for (const duel of duels) {
    counts[duel.status] = (counts[duel.status] ?? 0) + 1;
    if (duel.status === 'accepted' && (
      duel.exposureTick === null || duel.damageTick <= duel.exposureTick ||
      (duel.shotTick !== null && (duel.shotTick < duel.exposureTick || duel.shotTick > duel.damageTick))
    )) throw new Error('Invalid duel sequence');
  }
  const summary = { map: report.map, rounds: report.totalRounds, visibility: report.visibility, counts };
  if (output) await writeFile(output, JSON.stringify({ ...summary, players: report.players, duels }, null, 2));
  console.log(JSON.stringify({ ...summary, players: report.players.length }));
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
