import 'dotenv/config';
import { Client } from 'pg';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { RATED_RATING_VERSION, calculateRatedRating } from '../lib/ratedRating';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

async function main() {
  const outArg = process.argv.find((a) => a.startsWith('--out='))?.slice(6);
  const apply = process.argv.includes('--apply');
  if (!outArg || !process.env.DATABASE_URL) {
    throw new Error('--out=<dir> and DATABASE_URL required');
  }

  const outRoot = resolve(outArg);
  await mkdir(outRoot, { recursive: true });
  const snapshotPath = join(outRoot, 'rating-before-v2.json');

  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  await client.connect();

  try {
    let snapshot: { matches: any[]; players: any[] };
    try {
      snapshot = JSON.parse(await readFile(snapshotPath, 'utf8'));
    } catch {
      const mRes = await client.query(
        "SELECT id, map, score_team1, score_team2, round_history->'metricQuality'->>'status' AS quality_status FROM public.matches WHERE round_history->'metricQuality'->>'status' = 'consistent' ORDER BY id"
      );
      const ids = mRes.rows.map((r) => r.id);
      const pRes = await client.query(
        'SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id = ANY($1::uuid[]) ORDER BY match_id, steam_id',
        [ids]
      );
      snapshot = { matches: mRes.rows, players: pRes.rows.map((r) => r.row) };
      await writeFile(snapshotPath, JSON.stringify(snapshot, null, 2), { flag: 'wx' });
    }

    const roundsByMatch = new Map<string, number>(
      snapshot.matches.map((m) => [m.id, (Number(m.score_team1) || 0) + (Number(m.score_team2) || 0)])
    );

    const evidence = {
      ratingVersion: RATED_RATING_VERSION,
      ratedRatingSha256: sha(await readFile('lib/ratedRating.ts', 'utf8')),
      snapshotSha256: sha(await readFile(snapshotPath, 'utf8')),
      scope: 'Rated Rating v2 recalculation on consistent ADR+KAST matches using real KAST; old ratings preserved in history',
    };
    const batch = sha(JSON.stringify(evidence));

    let committed = false;
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout='10s'");
      await client.query("SET LOCAL statement_timeout='60s'");
      await client.query('LOCK TABLE public.player_match_stats, public.players IN SHARE ROW EXCLUSIVE MODE');

      const matchIds = snapshot.matches.map((m) => m.id);
      const current = await client.query(
        'SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id = ANY($1::uuid[]) ORDER BY match_id, steam_id',
        [matchIds]
      );
      if (!isDeepStrictEqual(current.rows.map((r) => r.row), snapshot.players)) {
        throw new Error('player_match_stats changed since snapshot; aborting rating publication');
      }

      const history = async (table: string, id: string, before: any, after: any, detail: any) =>
        client.query(
          'INSERT INTO public.scoreboard_correction_history (batch_sha256,entity_table,entity_id,before_row,after_row,evidence) VALUES ($1,$2,$3,$4,$5,$6)',
          [batch, table, id, before, after, { ...evidence, ...detail }]
        );

      let changedRows = 0;
      const expectedById = new Map<string, number | null>();
      for (const before of snapshot.players) {
        const rounds = roundsByMatch.get(before.match_id) || 0;
        const nextRating = calculateRatedRating({
          kills: Number(before.kills),
          deaths: Number(before.deaths),
          assists: Number(before.assists),
          rounds,
          adr: before.adr == null ? null : Number(before.adr),
          kast: before.kast == null ? null : Number(before.kast),
        });
        expectedById.set(before.id, nextRating);
        const expected = { ...before, rating: nextRating };
        if (isDeepStrictEqual(expected, before)) continue;

        const after = (
          await client.query(
            'UPDATE public.player_match_stats s SET rating=$2 WHERE id=$1 RETURNING to_jsonb(s) AS row',
            [before.id, nextRating]
          )
        ).rows[0]?.row;
        if (!isDeepStrictEqual(after, expected)) {
          throw new Error(`Unexpected field changed on row ${before.id}`);
        }
        await history('player_match_stats', before.id, before, after, {
          ratingVersion: RATED_RATING_VERSION,
          rounds,
        });
        changedRows++;
      }

      let changedPlayers = 0;
      for (const steamId of [...new Set(snapshot.players.map((p) => p.steam_id))].sort()) {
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
          await history('players', before.id, before, after, { scope: 'avg_rating v2 mean' });
          changedPlayers++;
        }
      }

      const final = await client.query(
        'SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id = ANY($1::uuid[]) ORDER BY match_id, steam_id',
        [matchIds]
      );
      if (
        !isDeepStrictEqual(
          final.rows.map((r) => r.row),
          snapshot.players.map((p) => ({ ...p, rating: expectedById.get(p.id) ?? p.rating }))
        )
      ) {
        throw new Error('Unrelated fields changed during rating publication');
      }

      await client.query(apply ? 'COMMIT' : 'ROLLBACK');
      committed = apply;

      const report = {
        batch,
        committed: apply,
        ratingVersion: RATED_RATING_VERSION,
        consistentMatches: snapshot.matches.length,
        changedPlayerMatchRows: changedRows,
        changedPlayerSummaryRows: changedPlayers,
        otherFieldsPreserved: true,
        evidence,
      };
      console.log(JSON.stringify(report, null, 2));
      await writeFile(
        join(outRoot, `rated-rating-v2-${apply ? 'published' : 'dry-run'}-${Date.now()}.json`),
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
