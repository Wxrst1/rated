import 'dotenv/config';
import { Client } from 'pg';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { isDeepStrictEqual } from 'node:util';
import { createGunzip } from 'node:zlib';
import unbzip2 from 'unbzip2-stream';
import { downloadDemo } from '../lib/demoDownloader';
import { parseDemo } from '../lib/demoParser';
import { RATED_RATING_VERSION, calculateRatedRating } from '../lib/ratedRating';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

async function extractCompressedDemo(archivePath: string, destDem: string) {
  const decompressor = archivePath.endsWith('.gz') ? createGunzip() : unbzip2();
  await pipeline(createReadStream(archivePath), decompressor, createWriteStream(destDem));
}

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
  const archivedByMatch = new Map<string, string>(
    manifest.outcomes
      .filter((o: any) => ['archived', 'archived-local'].includes(o.status))
      .map((o: any) => [o.matchId, o.archive])
  );

  const snapshotPath = join(outRoot, 'derived-before-backfill.json');
  const auditPath = join(outRoot, 'derived-audit.json');

  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  await client.connect();

  try {
    let snapshot: { matches: any[]; players: any[] };
    try {
      snapshot = JSON.parse(await readFile(snapshotPath, 'utf8'));
    } catch {
      const mRes = await client.query(
        "SELECT id, share_code, map, score_team1, score_team2, demo_url, round_history->'metricQuality'->>'status' AS quality_status FROM public.matches WHERE round_history->'metricQuality'->>'status' = 'consistent' ORDER BY id"
      );
      const ids = mRes.rows.map((r) => r.id);
      const pRes = await client.query(
        'SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id = ANY($1::uuid[]) ORDER BY match_id, steam_id',
        [ids]
      );
      snapshot = { matches: mRes.rows, players: pRes.rows.map((r) => r.row) };
      await writeFile(snapshotPath, JSON.stringify(snapshot, null, 2), { flag: 'wx' });
    }

    const parserSha256 = sha(await readFile('lib/demoParser.ts', 'utf8'));
    const derivedSha256 = sha(await readFile('lib/derivedMetrics.ts', 'utf8'));
    let audit: any;
    try {
      audit = JSON.parse(await readFile(auditPath, 'utf8'));
      if (audit.parserSha256 !== parserSha256 || audit.derivedSha256 !== derivedSha256) {
        throw new Error('Stale derived audit');
      }
    } catch {
      const workDir = join(outRoot, 'work');
      await mkdir(workDir, { recursive: true });
      audit = { version: 1, parserSha256, derivedSha256, matches: [] as any[], skipped: [] as any[] };
      let idx = 0;
      for (const m of snapshot.matches) {
        idx++;
        const localArchive = archivedByMatch.get(m.id);
        let demPath: string | null = null;
        let downloaded = false;
        try {
          if (localArchive) {
            demPath = join(workDir, `${m.id}.dem`);
            await extractCompressedDemo(localArchive, demPath);
          } else if (m.demo_url && m.share_code) {
            demPath = await downloadDemo(m.demo_url, m.share_code);
            downloaded = true;
          } else {
            audit.skipped.push({ matchId: m.id, reason: 'no-archive-or-url' });
            continue;
          }

          const parsed = await parseDemo(demPath);
          const roster = snapshot.players.filter((p) => p.match_id === m.id);
          const same = parsed.scoreTeam1 === m.score_team1 && parsed.scoreTeam2 === m.score_team2;
          const reverse = parsed.scoreTeam1 === m.score_team2 && parsed.scoreTeam2 === m.score_team1;
          if (
            parsed.map !== m.map ||
            (!same && !reverse) ||
            parsed.players.length !== roster.length ||
            !parsed.players.every((p) => roster.some((s) => s.steam_id === p.steamId && s.kills === p.kills && s.deaths === p.deaths))
          ) {
            audit.skipped.push({ matchId: m.id, reason: 'identity-or-basic-count-mismatch' });
            continue;
          }

          const playerWeaponStats = Object.fromEntries(parsed.players.map((p) => [p.steamId, p.weaponStats || {}]));
          const playerHitStats = Object.fromEntries(parsed.players.map((p) => [p.steamId, p.hitStats || {}]));
          audit.matches.push({
            matchId: m.id,
            rounds: (Number(m.score_team1) || 0) + (Number(m.score_team2) || 0),
            players: parsed.players.map((p) => ({
              steamId: p.steamId,
              assists: p.assists,
              shotsHit: p.shotsHit,
              accuracy: p.accuracy,
            })),
            playerWeaponStats,
            playerHitStats,
          });
          if (idx % 10 === 0 || idx === snapshot.matches.length) {
            console.log(`[DerivedBackfill] Parsed ${idx}/${snapshot.matches.length} matches (${audit.matches.length} ok, ${audit.skipped.length} skipped)`);
          }
        } catch (err: any) {
          audit.skipped.push({ matchId: m.id, reason: err?.message || String(err) });
        } finally {
          if (demPath) await rm(demPath, { force: true }).catch(() => {});
          if (downloaded && demPath) await rm(demPath, { force: true }).catch(() => {});
        }
      }
      await rm(workDir, { recursive: true, force: true });
      await writeFile(auditPath, JSON.stringify(audit, null, 2));
    }

    const evidence = {
      parserSha256,
      derivedSha256,
      ratingVersion: RATED_RATING_VERSION,
      snapshotSha256: sha(await readFile(snapshotPath, 'utf8')),
      auditSha256: sha(await readFile(auditPath, 'utf8')),
      scope: 'Step 2 derived metrics backfill (friendly assists, normalized hitStats, overkill-free weaponStats, gun-only shots_hit/accuracy)',
    };
    const batch = sha(JSON.stringify(evidence));

    let committed = false;
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout='10s'");
      await client.query("SET LOCAL statement_timeout='120s'");
      await client.query('LOCK TABLE public.player_match_stats, public.matches, public.players IN SHARE ROW EXCLUSIVE MODE');

      const matchIds = snapshot.matches.map((m) => m.id);
      const current = await client.query(
        'SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id = ANY($1::uuid[]) ORDER BY match_id, steam_id',
        [matchIds]
      );
      if (!isDeepStrictEqual(current.rows.map((r) => r.row), snapshot.players)) {
        throw new Error('player_match_stats changed since snapshot; aborting backfill');
      }

      const history = async (table: string, id: string, before: any, after: any, detail: any) =>
        client.query(
          'INSERT INTO public.scoreboard_correction_history (batch_sha256,entity_table,entity_id,before_row,after_row,evidence) VALUES ($1,$2,$3,$4,$5,$6)',
          [batch, table, id, before, after, { ...evidence, ...detail }]
        );

      let changedPlayerRows = 0;
      let changedMatchRows = 0;
      const touchedSteamIds = new Set<string>();

      for (const m of audit.matches) {
        for (const p of m.players) {
          const before = snapshot.players.find((r) => r.match_id === m.matchId && r.steam_id === p.steamId);
          if (!before) continue;
          const nextRating = calculateRatedRating({
            kills: Number(before.kills),
            deaths: Number(before.deaths),
            assists: p.assists,
            rounds: m.rounds,
            adr: before.adr == null ? null : Number(before.adr),
            kast: before.kast == null ? null : Number(before.kast),
          });
          const expected = {
            ...before,
            assists: p.assists,
            shots_hit: p.shotsHit,
            accuracy: p.accuracy,
            rating: nextRating,
          };
          if (isDeepStrictEqual(expected, before)) continue;

          const after = (
            await client.query(
              'UPDATE public.player_match_stats s SET assists=$2, shots_hit=$3, accuracy=$4, rating=$5 WHERE id=$1 RETURNING to_jsonb(s) AS row',
              [before.id, p.assists, p.shotsHit, p.accuracy, nextRating]
            )
          ).rows[0]?.row;
          if (!isDeepStrictEqual(after, expected)) {
            throw new Error(`Unexpected field changed on row ${before.id}`);
          }
          await history('player_match_stats', before.id, before, after, { scope: 'derived metrics backfill' });
          changedPlayerRows++;
          touchedSteamIds.add(before.steam_id);
        }

        const beforeMatch = (
          await client.query(
            "SELECT id, round_history->'playerWeaponStats' AS ws, round_history->'playerHitStats' AS hs FROM public.matches WHERE id=$1 FOR UPDATE",
            [m.matchId]
          )
        ).rows[0];
        if (!beforeMatch) continue;
        if (!isDeepStrictEqual(beforeMatch.ws, m.playerWeaponStats) || !isDeepStrictEqual(beforeMatch.hs, m.playerHitStats)) {
          await client.query(
            "UPDATE public.matches SET round_history = jsonb_set(jsonb_set(COALESCE(round_history,'{}'::jsonb), '{playerWeaponStats}', $2::jsonb, true), '{playerHitStats}', $3::jsonb, true) WHERE id=$1",
            [m.matchId, JSON.stringify(m.playerWeaponStats), JSON.stringify(m.playerHitStats)]
          );
          await history(
            'matches',
            m.matchId,
            { id: m.matchId, playerWeaponStats: beforeMatch.ws, playerHitStats: beforeMatch.hs },
            { id: m.matchId, playerWeaponStats: m.playerWeaponStats, playerHitStats: m.playerHitStats },
            { scope: 'playerWeaponStats & playerHitStats only' }
          );
          changedMatchRows++;
        }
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
          await history('players', before.id, before, after, { scope: 'avg_rating refreshed after friendly-assist fix' });
          changedSummaryPlayers++;
        }
      }

      await client.query(apply ? 'COMMIT' : 'ROLLBACK');
      committed = apply;

      const report = {
        batch,
        committed: apply,
        auditedMatches: audit.matches.length,
        skippedMatches: audit.skipped.length,
        changedPlayerRows,
        changedMatchRows,
        changedSummaryPlayers,
        skipped: audit.skipped,
        evidence,
      };
      console.log(JSON.stringify(report, null, 2));
      await writeFile(
        join(outRoot, `derived-metrics-${apply ? 'published' : 'dry-run'}-${Date.now()}.json`),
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
