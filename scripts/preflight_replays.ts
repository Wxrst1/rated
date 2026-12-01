import { readFile, writeFile } from 'node:fs/promises';

async function main() {
  const inventory = JSON.parse(await readFile('temp-demos/reprocess-v5/inventory.json', 'utf8'));
  const cached = JSON.parse(await readFile('temp-demos/reprocess-v5/local-index.json', 'utf8'));
  const pending = inventory.filter((match: any) => !match.current && !cached[match.id]);
  const results: { matchId: string; status: number | null; bytes?: number; reason?: string }[] = [];
  let cursor = 0;
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (cursor < pending.length) {
      const match = pending[cursor++];
      try {
        const url = new URL(match.demo_url);
        if (!/^replay\d+\.valve\.net$/.test(url.hostname) || !['http:', 'https:'].includes(url.protocol)) throw new Error('Unexpected replay origin');
        const response = await fetch(url, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(15000) });
        results.push({ matchId: match.id, status: response.status, bytes: Number(response.headers.get('content-length')) || undefined });
      } catch (error) { results.push({ matchId: match.id, status: null, reason: error instanceof Error ? error.message : String(error) }); }
      await writeFile('temp-demos/reprocess-v5/availability.json', JSON.stringify(results, null, 2));
    }
  }));
  console.log(JSON.stringify({ checked: results.length, available: results.filter(r => r.status === 200).length,
    expired: results.filter(r => r.status === 404 || r.status === 410).length, other: results.filter(r => r.status !== 200 && r.status !== 404 && r.status !== 410).length }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
