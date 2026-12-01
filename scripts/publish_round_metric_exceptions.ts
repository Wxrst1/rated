import 'dotenv/config';
import { Client } from 'pg';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { isDeepStrictEqual } from 'node:util';
import unbzip2 from 'unbzip2-stream';
import { parseDemo } from '../lib/demoParser';
import { assertRoundMetricPublication } from '../lib/roundMetricPublication';
import { prepareRoundMetricCorrections } from '../lib/roundMetricCorrections';

const EXCEPTION_IDS = [
  'e091ea12-4e5c-45e0-8e97-908cc8532941',
  'f116844f-8939-4d6c-81c0-f0318d353028',
  'cf31ac9c-e683-4487-b878-4e9b593bbd70',
  'fdc6fed9-3152-491a-9697-02e9852eb529',
  '3a0a7b96-2d5f-4066-8dad-2ef8a82824ef',
  'dd2309de-aa39-4cc6-bf9b-a66c32c59992',
  '82119c37-e90c-4f00-a076-5ba12bdcaf2a',
];

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const shaFile = async (p: string) => {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(p)) h.update(chunk);
  return h.digest('hex');
};

async function main() {
  const archiveArg = process.argv.find((a) => a.startsWith('--archive='))?.slice(10);
  const outArg = process.argv.find((a) => a.startsWith('--out='))?.slice(6);
  const apply = process.argv.includes('--apply');
  if (!archiveArg || !outArg || !process.env.DATABASE_URL) {
    throw new Error('--archive=<dir> --out=<dir> and DATABASE_URL required');
  }

  const archiveRoot = resolve(archiveArg);
  const outRoot = resolve(outArg);
  await mkdir(outRoot, { recursive: true });

  const manifest = JSON.parse(await readFile(join(archiveRoot, 'manifest.json'), 'utf8'));
  const prior = JSON.parse(await readFile(join(archiveRoot, 'counter-audit-merged.json'), 'utf8'));

  // 1. Fresh DB snapshot (or reuse if already captured in this new lot dir)
  const snapshotPath = join(outRoot, 'scoreboard-before-exceptions.json');
  const auditPath = join(outRoot, 'round-metric-audit-exceptions.json');

  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  await client.connect();

  let snapshot: { matches: any[]; players: any[] };
  try {
    try {
      snapshot = JSON.parse(await readFile(snapshotPath, 'utf8'));
    } catch {
      const mRes = await client.query(
        'SELECT id, map, score_team1, score_team2 FROM public.matches WHERE id = ANY($1::uuid[]) ORDER BY id',
        [EXCEPTION_IDS]
      );
      const pRes = await client.query(
        'SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id = ANY($1::uuid[]) ORDER BY match_id, steam_id',
        [EXCEPTION_IDS]
      );
      snapshot = { matches: mRes.rows, players: pRes.rows.map((r) => r.row) };
      await writeFile(snapshotPath, JSON.stringify(snapshot, null, 2), { flag: 'wx' });
    }

    // 2. Audit the 7 archived demos (or reuse if already audited in this new lot dir)
    let auditReport: any;
    const parserSha256 = sha(await readFile('lib/demoParser.ts', 'utf8'));
    const roundMetricsSha256 = sha(await readFile('lib/roundMetrics.ts', 'utf8'));
    try {
      auditReport = JSON.parse(await readFile(auditPath, 'utf8'));
      if (auditReport.parserSha256 !== parserSha256 || auditReport.roundMetricsSha256 !== roundMetricsSha256) {
        throw new Error('Stale audit report');
      }
    } catch {
      const workDir = join(outRoot, 'work');
      await mkdir(workDir, { recursive: true });
      auditReport = { version: 1, databaseWrites: false, parserSha256, roundMetricsSha256, matches: [] };
      for (const matchId of EXCEPTION_IDS) {
        const archived = manifest.outcomes.find((o: any) => o.matchId === matchId);
        if (!archived) throw new Error(`Missing archive manifest entry for ${matchId}`);
        if ((await shaFile(archived.archive)) !== archived.sha256) {
          throw new Error(`Compressed archive hash changed for ${matchId}`);
        }
        const demPath = join(workDir, `${matchId}.dem`);
        try {
          const { createWriteStream } = await import('node:fs');
          await pipeline(createReadStream(archived.archive), unbzip2(), createWriteStream(demPath));
          const demoSha256 = await shaFile(demPath);
          if (demoSha256 !== prior.matches.find((m: any) => m.matchId === matchId)?.demoSha256) {
            throw new Error(`Demo hash differs from preserved counter audit for ${matchId}`);
          }
          const parsed = await parseDemo(demPath);
          assertRoundMetricPublication(parsed);
          const saved = snapshot.matches.find((m: any) => m.id === matchId);
          const roster = snapshot.players.filter((p: any) => p.match_id === matchId);
          const same = parsed.scoreTeam1 === saved.score_team1 && parsed.scoreTeam2 === saved.score_team2;
          const reverse = parsed.scoreTeam1 === saved.score_team2 && parsed.scoreTeam2 === saved.score_team1;
          if (
            parsed.map !== saved.map ||
            (!same && !reverse) ||
            parsed.players.length !== roster.length ||
            new Set(parsed.players.map((p) => p.steamId)).size !== roster.length ||
            !parsed.players.every((p) => roster.some((s: any) => s.steam_id === p.steamId && s.kills === p.kills && s.deaths === p.deaths))
          ) {
            throw new Error(`Identity or corrected basic counts mismatch for ${matchId}`);
          }
          auditReport.matches.push({
            matchId,
            demoSha256,
            map: parsed.map,
            quality: parsed.metricQuality,
            identityChecksPassed: true,
            state: parsed.metricQuality.status === 'consistent' ? 'consistent' : 'partial',
            players: parsed.players.map((p) => ({ steamId: p.steamId, damage: p.damage, adr: p.adr, kast: p.kast })),
          });
        } finally {
          await rm(demPath, { force: true });
        }
      }
      await rm(workDir, { recursive: true, force: true });
      await writeFile(auditPath, JSON.stringify(auditReport, null, 2));
    }

    // 3. Prepare guarded publication plan
    const evidence = {
      parserSha256,
      publicationPolicySha256: sha(await readFile('lib/roundMetricCorrections.ts', 'utf8')),
      publicationMetricDefinitionSha256: roundMetricsSha256,
      files: {
        'scoreboard-before-exceptions.json': sha(await readFile(snapshotPath, 'utf8')),
        'round-metric-audit-exceptions.json': sha(await readFile(auditPath, 'utf8')),
      },
      scope: '7 resolved round-metric exceptions (post-round boundary tick & freeze-time reconnect); advanced rating not recalculated',
    };
    const batch = sha(JSON.stringify(evidence));
    const plan = prepareRoundMetricCorrections([auditReport], snapshot);

    // 4. Transactional dry-run (ROLLBACK) or apply (COMMIT)
    let committed = false;
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout='10s'");
      await client.query("SET LOCAL statement_timeout='60s'");
      await client.query('LOCK TABLE public.player_match_stats, public.players, public.matches IN SHARE ROW EXCLUSIVE MODE');

      const current = await client.query(
        'SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id = ANY($1::uuid[]) ORDER BY match_id, steam_id',
        [snapshot.matches.map((m) => m.id)]
      );
      if (!isDeepStrictEqual(current.rows.map((r) => r.row), snapshot.players)) {
        throw new Error('Audited scoreboard changed since snapshot; aborting publication');
      }

      const history = async (table: string, id: string, before: any, after: any, detail: any) =>
        client.query(
          'INSERT INTO public.scoreboard_correction_history (batch_sha256,entity_table,entity_id,before_row,after_row,evidence) VALUES ($1,$2,$3,$4,$5,$6)',
          [batch, table, id, before, after, { ...evidence, ...detail }]
        );

      let changed = 0;
      let unavailable = 0;
      for (const m of plan) {
        for (const p of m.patches) {
          const expected = { ...p.before, ...p.fields };
          if (isDeepStrictEqual(expected, p.before)) continue;
          const after = (
            await client.query(
              'UPDATE public.player_match_stats s SET damage=$2, adr=$3, kast=$4 WHERE id=$1 RETURNING to_jsonb(s) AS row',
              [p.before.id, p.fields.damage, p.fields.adr, p.fields.kast]
            )
          ).rows[0]?.row;
          if (!isDeepStrictEqual(after, expected)) {
            throw new Error('Unexpected field changed while publishing metrics');
          }
          await history('player_match_stats', p.before.id, p.before, after, {
            demoSha256: m.demoSha256,
            metricState: m.publish ? 'consistent' : 'partial',
          });
          changed++;
        }
        if (!m.publish) unavailable++;
        const before = (
          await client.query("SELECT id, round_history->'metricQuality' AS quality FROM public.matches WHERE id=$1 FOR UPDATE", [m.matchId])
        ).rows[0];
        if (!before) throw new Error('Match disappeared');
        await client.query(
          "UPDATE public.matches SET round_history=jsonb_set(COALESCE(round_history,'{}'::jsonb),'{metricQuality}',$2::jsonb,true) WHERE id=$1",
          [m.matchId, JSON.stringify(m.quality)]
        );
        await history(
          'matches',
          m.matchId,
          { id: m.matchId, metricQuality: before.quality },
          { id: m.matchId, metricQuality: m.quality },
          { scope: 'metricQuality field only; other match fields preserved' }
        );
      }

      for (const steamId of [...new Set(snapshot.players.map((p) => p.steam_id))].sort()) {
        const before = (
          await client.query('SELECT to_jsonb(p) AS row FROM public.players p WHERE steam_id=$1 FOR UPDATE', [steamId])
        ).rows[0]?.row;
        if (!before) continue;
        const after = (
          await client.query(
            'UPDATE public.players p SET avg_adr=s.adr, avg_kast=s.kast FROM (SELECT avg(adr)::float8 AS adr, avg(kast)::float8 AS kast FROM public.player_match_stats WHERE steam_id=$1) s WHERE p.steam_id=$1 RETURNING to_jsonb(p) AS row',
            [steamId]
          )
        ).rows[0].row;
        if (!isDeepStrictEqual(before, after)) {
          await history('players', before.id, before, after, { scope: 'existing ADR/KAST summary means' });
        }
      }

      const final = await client.query(
        'SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id = ANY($1::uuid[]) ORDER BY match_id, steam_id',
        [snapshot.matches.map((m) => m.id)]
      );
      const patches = new Map<string, Record<string, number | null>>(
        plan.flatMap((m) => m.patches.map((p) => [p.before.id, p.fields] as const))
      );
      if (!isDeepStrictEqual(final.rows.map((r) => r.row), snapshot.players.map((p) => ({ ...p, ...patches.get(p.id) })))) {
        throw new Error('Unrelated scoreboard values changed');
      }

      await client.query(apply ? 'COMMIT' : 'ROLLBACK');
      committed = apply;

      const report = {
        batch,
        committed: apply,
        matchesWithConsistentMetrics: plan.length - unavailable,
        matchesWithConsistentAdr: plan.filter((m) => m.publishAdr).length,
        matchesWithConsistentKast: plan.filter((m) => m.publishKast).length,
        partialMatches: unavailable,
        changedPlayerRows: changed,
        basicCountsPreserved: true,
        evidence,
      };
      console.log(JSON.stringify(report, null, 2));
      await writeFile(
        join(outRoot, `round-metric-exceptions-${apply ? 'published' : 'dry-run'}-${Date.now()}.json`),
        JSON.stringify(report, null, 2),
        { flag: 'wx' }
      );
    } catch (e) {
      if (!committed) await client.query('ROLLBACK');
      throw e;
    }
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e.message || e);
  process.exitCode = 1;
});
