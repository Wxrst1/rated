import { readdir, readFile, writeFile } from 'node:fs/promises';

async function main() {
  const outcomes: any[] = [];
  const retries = (await readdir('temp-demos/reprocess-v5')).filter(file => /^retry-\d+\.log$/.test(file)).sort();
  for (const log of ['cached-run.log', 'remote-0.log', 'remote-1.log', ...retries]) {
    try {
      const header = (await readFile(`temp-demos/reprocess-v5/${log}`, 'utf8')).split(/\r?\n/).find(line => line.startsWith('{"report":'));
      if (!header) continue;
      const path = JSON.parse(header).report;
      outcomes.push(...JSON.parse(await readFile(path, 'utf8')));
    } catch { /* A report may be between writes while the worker is running. */ }
  }
  const latest = [...new Map(outcomes.map(row => [row.matchId, row])).values()];
  const totals = latest.reduce((result, row) => ({ ...result, [row.status]: (result[row.status] ?? 0) + 1 }), {} as Record<string, number>);
  const summary = { completed: latest.length, total: 80, totals,
    matchesWithScoreboardDrift: latest.filter(row => row.statisticDifferences?.length).length,
    issues: latest.filter(row => ['failed', 'partial', 'unavailable'].includes(row.status)),
  };
  await writeFile('temp-demos/reprocess-v5/summary.json', JSON.stringify({ ...summary, outcomes: latest }, null, 2));
  console.log(JSON.stringify(summary));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
