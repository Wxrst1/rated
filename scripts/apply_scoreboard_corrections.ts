import 'dotenv/config';
import { Client } from 'pg';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { prepareScoreboardCorrections, applyScoreboardCorrections } from '../lib/scoreboardCorrections';

async function main() {
  const rootArg = process.argv.find(a => a.startsWith('--root='))?.slice(7);
  if (!rootArg || !process.env.DATABASE_URL) throw new Error('--root and DATABASE_URL required');
  const root = resolve(rootArg), apply = process.argv.includes('--apply');
  const names = ['counter-correction-candidates.json','scoreboard-snapshot.json','ace-evidence.json','counter-audit-merged.json'];
  const raw = await Promise.all(names.map(n => readFile(resolve(root, n), 'utf8')));
  const [bundle, snapshot, ace, audit] = raw.map(s => JSON.parse(s));
  const sha = (s: string) => createHash('sha256').update(s).digest('hex');
  const evidence = { files: Object.fromEntries(names.map((n, i) => [n, sha(raw[i])])), definition: audit.definition,
    parserSha256: sha(await readFile('lib/demoParser.ts', 'utf8')), advancedMetricsValidated: false };
  const batch = sha(JSON.stringify(evidence));
  const patches = prepareScoreboardCorrections(bundle, snapshot, ace);
  for (const patch of patches) {
    const match = audit.matches.find((m: any) => m.matchId === patch.matchId);
    const player = match?.players.find((p: any) => p.steamId === patch.steamId);
    if (match?.state !== 'counts-reconciled' || !player?.countsReconciled || !match.demoSha256
      || (patch.evidence.counter && !isDeepStrictEqual(player.engineFinal, patch.evidence.counter))) throw new Error('Candidate is not reconciled in audit');
    patch.evidence.demoSha256 = match.demoSha256;
  }
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  await client.connect();
  let committed = false;
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout='10s'");
    await client.query("SET LOCAL statement_timeout='60s'");
    // Block concurrent imports while comparing the original lot and recomputing summaries.
    await client.query('LOCK TABLE public.player_match_stats, public.players IN SHARE ROW EXCLUSIVE MODE');
    const current = await client.query('SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id = ANY($1::uuid[]) ORDER BY match_id,steam_id', [snapshot.matches.map((m: any) => m.id)]);
    if (!isDeepStrictEqual(current.rows.map(r => r.row), snapshot.players)) throw new Error('Audited lot changed since snapshot; no corrections applied');
    await client.query(await readFile(new URL('../migrations/20261120_scoreboard_correction_history.sql', import.meta.url), 'utf8'));
    await applyScoreboardCorrections(client, patches, batch, evidence);
    let summaries = 0;
    for (const steamId of [...new Set(patches.map(p => p.steamId))].sort()) {
      const before = (await client.query('SELECT to_jsonb(p) AS row FROM public.players p WHERE steam_id=$1 FOR UPDATE', [steamId])).rows[0]?.row;
      if (!before) continue;
      // Keep the existing summary definition (mean per-match KD and HS%), touching no other metrics.
      const after = (await client.query(`UPDATE public.players p SET kd=s.kd,avg_kd=s.kd,hs_percentage=s.hs,avg_hs=s.hs
        FROM (SELECT avg(kd)::float8 AS kd,avg(hs_percent)::float8 AS hs FROM public.player_match_stats WHERE steam_id=$1) s
        WHERE p.steam_id=$1 RETURNING to_jsonb(p) AS row`, [steamId])).rows[0].row;
      if (!isDeepStrictEqual(before, after)) {
        await client.query('INSERT INTO public.scoreboard_correction_history (batch_sha256,entity_table,entity_id,before_row,after_row,evidence) VALUES ($1,$2,$3,$4,$5,$6)', [batch,'players',before.id,before,after,{ ...evidence, scope: 'existing KD and HS summary definition' }]);
        summaries++;
      }
    }
    const final = await client.query('SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id=ANY($1::uuid[]) ORDER BY match_id,steam_id', [snapshot.matches.map((m: any) => m.id)]);
    const expected = snapshot.players.map((p: any) => ({ ...p, ...(patches.find(c => c.beforeRow.id === p.id)?.proposedFields || {}) }));
    if (!isDeepStrictEqual(final.rows.map(r => r.row), expected)) throw new Error('Control rows or unrelated fields changed');
    await client.query(apply ? 'COMMIT' : 'ROLLBACK');
    committed = apply;
    const report = { batch, committed, playerRowsCorrected: patches.length, summaries, controlsUnchanged: snapshot.players.length - patches.length,
      fields: [...new Set(patches.flatMap(p => Object.keys(p.proposedFields)))], evidence, at: new Date().toISOString() };
    console.log(JSON.stringify(report, null, 2));
    await writeFile(resolve(root, `correction-${apply ? 'applied' : 'dry-run'}-${Date.now()}.json`), JSON.stringify(report,null,2), { flag:'wx' });
  } catch (error) {
    if (!committed) await client.query('ROLLBACK');
    throw error;
  } finally { await client.end(); }
}
main().catch(error => { console.error(error.message); process.exitCode=1; });
