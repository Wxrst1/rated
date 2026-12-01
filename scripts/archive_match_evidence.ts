import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { appendFile, mkdir, readFile, rename, statfs, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { archiveReplay } from '../lib/replayArchive';

async function hashFile(path: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function main() {
  const root = resolve('temp-demos/evidence-archives', new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID());
  await mkdir(root, { recursive: true });
  const inventory = JSON.parse(await readFile('temp-demos/reprocess-v5/inventory.json', 'utf8'));
  const summary = JSON.parse(await readFile('temp-demos/reprocess-v5/summary.json', 'utf8'));
  const local = JSON.parse(await readFile('temp-demos/reprocess-v5/local-index.json', 'utf8'));
  const priorRoot = resolve('temp-demos/scoreboard-audits/2026-11-20T03-16-54-474Z-662ae353-ec68-4268-9f88-cdbac22e7e55');
  const prior = JSON.parse(await readFile(join(priorRoot, 'audit.json'), 'utf8'));
  const drift = new Set(summary.outcomes.filter((row: any) => row.statisticDifferences?.length).map((row: any) => row.matchId));
  const priority = (id: string) => id.startsWith('5b15b595') || id.startsWith('f004cfc7') ? 0 : drift.has(id) ? 1 : 2;
  const queue = inventory.slice().sort((a: any, b: any) => priority(a.id) - priority(b.id));
  const outcomes: any[] = [];
  const manifestPath = join(root, 'manifest.json');
  console.log(JSON.stringify({ archiveRoot: root, total: queue.length, driftMatches: drift.size }));
  let cursor = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (cursor < queue.length) {
      const match = queue[cursor++];
      const result: any = { matchId: match.id, map: match.map, playedAt: match.played_at,
        sourceUrl: match.demo_url, hadScoreboardDifference: drift.has(match.id), attempts: [], status: 'pending' };
      const previous = prior.eventCases.find((row: any) => row.matchId === match.id && row.archive);
      try {
        if (previous) {
          result.archive = join(priorRoot, previous.archive);
          result.sha256 = await hashFile(result.archive);
          result.demoSha256 = previous.demoSha256;
          result.status = 'archived-local';
          result.decompression = 'previously-parsed';
        } else if (local[match.id]) {
          const filesystem = await statfs(root);
          if (filesystem.bavail * filesystem.bsize < 2 * 1024 ** 3) throw new Error('Less than 2 GiB free');
          result.archive = join(root, match.id + '.dem.gz');
          result.demoSha256 = await hashFile(local[match.id]);
          await pipeline(createReadStream(local[match.id]), createGzip({ level: 1 }), createWriteStream(result.archive, { flags: 'wx', mode: 0o600 }));
          result.sha256 = await hashFile(result.archive);
          result.status = 'archived-local';
          result.decompression = 'previously-parsed';
        } else if (!match.demo_url) {
          result.status = 'no-source'; result.reason = 'No replay URL in the original snapshot';
        } else {
          result.archive = join(root, match.id + '.dem.bz2');
          for (let attempt = 1; attempt <= 2; attempt++) {
            try {
              const filesystem = await statfs(root);
              if (filesystem.bavail * filesystem.bsize < 2 * 1024 ** 3) throw new Error('Less than 2 GiB free');
              const outcome = await archiveReplay(match.demo_url, result.archive);
              result.attempts.push({ attempt, at: new Date().toISOString(), ...outcome });
              Object.assign(result, outcome);
              if (outcome.status === 'archived' || outcome.status === 'unavailable') break;
            } catch (error) {
              result.status = 'download-failed'; result.reason = String(error);
              result.attempts.push({ attempt, at: new Date().toISOString(), status: 'download-failed', reason: String(error) });
            }
          }
        }
      } catch (error) { result.status = 'download-failed'; result.reason = String(error); }
      result.completedAt = new Date().toISOString();
      outcomes.push(result);
      await appendFile(join(root, 'events.jsonl'), JSON.stringify(result) + '\n');
      // Write serialization is synchronous through the snapshot string; use unique temporary files.
      const temporary = manifestPath + '.' + randomUUID();
      await writeFile(temporary, JSON.stringify({ version: 1, total: queue.length, retention: 'No automatic deletion', outcomes: outcomes.slice() }, null, 2));
      await rename(temporary, manifestPath);
      console.log(JSON.stringify({ completed: outcomes.length, total: queue.length, matchId: match.id, status: result.status, bytes: result.bytes, reason: result.reason }));
    }
  }));
  // Final authoritative snapshot after all workers have finished.
  await writeFile(manifestPath, JSON.stringify({ version: 1, total: queue.length, retention: 'No automatic deletion', outcomes }, null, 2));
  console.log(JSON.stringify({ manifest: manifestPath, totals: outcomes.reduce((totals: any, row: any) => ({ ...totals, [row.status]: (totals[row.status] || 0) + 1 }), {}) }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
