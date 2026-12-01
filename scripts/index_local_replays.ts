import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseDemo } from '../lib/demoParser';
import { replayMatchesSaved } from '../lib/reprocessIdentity';

async function main() {
  const inventory = JSON.parse(await readFile('temp-demos/reprocess-v5/inventory.json', 'utf8'));
  const index: Record<string, string> = {};
  const failures: { file: string; reason: string }[] = [];
  for (const file of (await readdir('temp-demos')).filter(name => name.endsWith('.dem'))) {
    try {
      const path = resolve('temp-demos', file);
      const parsed = await parseDemo(path);
      const candidates = inventory.filter((match: any) => replayMatchesSaved(parsed, match, match.roster));
      if (candidates.length === 1) index[candidates[0].id] = path;
      else failures.push({ file, reason: candidates.length ? 'Ambiguous match identity' : 'No matching saved scoreboard and roster' });
      await writeFile('temp-demos/reprocess-v5/local-index.json', JSON.stringify(index, null, 2));
      console.log(JSON.stringify({ localDemo: file, matched: candidates.length === 1 ? candidates[0].id : null }));
    } catch (error) { failures.push({ file, reason: error instanceof Error ? error.message : String(error) }); }
  }
  await writeFile('temp-demos/reprocess-v5/local-index-errors.json', JSON.stringify(failures, null, 2));
  console.log(JSON.stringify({ cachedMatches: Object.keys(index).length, unmatched: failures.length }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
