import 'dotenv/config';
import { Client } from 'pg';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

async function main() {
  const outArg = process.argv.find((a) => a.startsWith('--out='))?.slice(6);
  const apply = process.argv.includes('--apply');
  if (!outArg || !process.env.DATABASE_URL) {
    throw new Error('--out=<dir> and DATABASE_URL required');
  }

  const outRoot = resolve(outArg);
  await mkdir(outRoot, { recursive: true });
  const snapshotPath = join(outRoot, 'legacy-ratings-before.json');

  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  await client.connect();

  try {
    let snapshot: { rows: any[] };
    try {
      snapshot = JSON.parse(await readFile(snapshotPath, 'utf8'));
    } catch {
      const res = await client.query(
        `SELECT to_jsonb(s) AS row
         FROM public.player_match_stats s
         JOIN public.matches m ON m.id = s.match_id
         WHERE s.rating IS NOT NULL
           AND (s.adr IS NULL OR s.kast IS NULL OR COALESCE(m.round_history->'metricQuality'->>'status', '') <> 'consistent')
         ORDER BY s.match_id, s.steam_id`
      );
      snapshot = { rows: res.rows.map((r) => r.row) };
      await writeFile(snapshotPath, JSON.stringify(snapshot, null, 2), { flag: 'wx' });
    }

    const batch = sha(
      JSON.stringify({
        purpose: 'null-legacy-unverified-ratings',
        rowIds: snapshot.rows.map((r) => r.id),
      })
    );
    const evidence = {
      purpose: 'Clear legacy unverified rating values where ADR/KAST are null or match is not consistent (expired Valve replays)',
      snapshotPath,
    };

    let committed = false;
    await client.query('BEGIN');
    try {
      const history = async (table: string, id: string, before: any, after: any, detail: any) =>
        client.query(
          'INSERT INTO public.scoreboard_correction_history (batch_sha256,entity_table,entity_id,before_row,after_row,evidence) VALUES ($1,$2,$3,$4,$5,$6)',
          [batch, table, id, before, after, { ...evidence, ...detail }]
        );

      let clearedRows = 0;
      const touchedSteamIds = new Set<string>();
      const touchedMatchIds = new Set<string>();

      for (const row of snapshot.rows) {
        const before = (
          await client.query('SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE id=$1 FOR UPDATE', [row.id])
        ).rows[0]?.row;
        if (!before || before.rating === null) continue;

        const expected = { ...before, rating: null };
        const after = (
          await client.query('UPDATE public.player_match_stats s SET rating=NULL WHERE id=$1 RETURNING to_jsonb(s) AS row', [before.id])
        ).rows[0]?.row;
        if (!isDeepStrictEqual(after, expected)) {
          throw new Error(`Unexpected field changed on row ${before.id}`);
        }
        await history('player_match_stats', before.id, before, after, { scope: 'clear legacy unverified rating' });
        clearedRows++;
        touchedSteamIds.add(before.steam_id);
        touchedMatchIds.add(before.match_id);
      }

      let changedSummaryPlayers = 0;
      for (const steamId of [...touchedSteamIds].sort()) {
        const before = (
          await client.query('SELECT to_jsonb(p) AS row FROM public.players p WHERE steam_id=$1 FOR UPDATE', [steamId])
        ).rows[0]?.row;
        if (!before) continue;
        const after = (
          await client.query(
            'UPDATE public.players p SET avg_rating=s.rating FROM (SELECT avg(rating)::float8 AS rating FROM public.player_match_stats WHERE steam_id=$1 AND rating IS NOT NULL) s WHERE p.steam_id=$1 RETURNING to_jsonb(p) AS row',
            [steamId]
          )
        ).rows[0].row;
        if (!isDeepStrictEqual(before, after)) {
          await history('players', before.id, before, after, { scope: 'avg_rating refreshed after clearing legacy unverified ratings' });
          changedSummaryPlayers++;
        }
      }

      await client.query(apply ? 'COMMIT' : 'ROLLBACK');
      committed = apply;

      const report = {
        batch,
        committed: apply,
        clearedRows,
        touchedMatches: touchedMatchIds.size,
        changedSummaryPlayers,
        evidence,
      };
      console.log(JSON.stringify(report, null, 2));
      await writeFile(
        join(outRoot, `legacy-ratings-${apply ? 'published' : 'dry-run'}-${Date.now()}.json`),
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
