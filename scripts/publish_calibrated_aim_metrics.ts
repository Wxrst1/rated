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
import { analyzeTickData } from '../lib/tickParser';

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

  const snapshotPath = join(outRoot, 'aim-before-backfill.json');
  const auditPath = join(outRoot, 'aim-audit.json');

  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  await client.connect();

  try {
    let snapshot: { matches: any[]; players: any[] };
    try {
      snapshot = JSON.parse(await readFile(snapshotPath, 'utf8'));
    } catch {
      const mRes = await client.query(
        "SELECT id, share_code, map, demo_url FROM public.matches WHERE round_history->'metricQuality'->>'status' = 'consistent' ORDER BY id"
      );
      const ids = mRes.rows.map((r) => r.id);
      const pRes = await client.query(
        'SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id = ANY($1::uuid[]) ORDER BY match_id, steam_id',
        [ids]
      );
      snapshot = { matches: mRes.rows, players: pRes.rows.map((r) => r.row) };
      await writeFile(snapshotPath, JSON.stringify(snapshot, null, 2), { flag: 'wx' });
    }

    const tickParserSha256 = sha(await readFile('lib/tickParser.ts', 'utf8'));
    let audit: any;
    try {
      audit = JSON.parse(await readFile(auditPath, 'utf8'));
      if (audit.tickParserSha256 !== tickParserSha256) {
        throw new Error('Stale aim audit');
      }
    } catch {
      const workDir = join(outRoot, 'work');
      await mkdir(workDir, { recursive: true });
      audit = { version: 1, tickParserSha256, matches: [] as any[], skipped: [] as any[] };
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

          const tickRes = await analyzeTickData(demPath);
          if (!tickRes || !tickRes.players.length) {
            audit.skipped.push({ matchId: m.id, reason: 'tick-analysis-empty' });
            continue;
          }

          audit.matches.push({
            matchId: m.id,
            map: tickRes.map,
            players: tickRes.players.map((p) => ({
              steamId: p.steamId,
              avg_time_to_damage: p.avgTimeToFirstDamage ?? null,
              avg_reaction_time: p.avgReactionTime ?? null,
              avg_crosshair_dist: p.avgCrosshairDistance ?? null,
              preaim_percent: p.avgPreaimDegrees ?? null,
            })),
          });
          console.log(`[${idx}/${snapshot.matches.length}] Audited ${m.id} (${m.map}) — ${tickRes.players.length} players`);
        } catch (err: any) {
          audit.skipped.push({ matchId: m.id, reason: err?.message || 'parse-failed' });
          console.warn(`[${idx}/${snapshot.matches.length}] Skipped ${m.id}: ${err?.message || err}`);
        } finally {
          if (demPath && !downloaded) await rm(demPath, { force: true }).catch(() => {});
        }
      }
      await writeFile(auditPath, JSON.stringify(audit, null, 2));
      await rm(workDir, { recursive: true, force: true }).catch(() => {});
    }

    const batch = sha(
      JSON.stringify({
        purpose: 'csrep-calibrated-aim-metrics',
        tickParserSha256,
        matches: audit.matches.map((m: any) => m.matchId),
      })
    );
    const evidence = {
      purpose: 'CSRep/Leetify-aligned TTD (mean <=1500ms), Crosshair Placement (onset, all duels), and Preaim (-350ms onset, all duels)',
      tickParserSha256,
      snapshotPath,
      auditPath,
    };

    let committed = false;
    await client.query('BEGIN');
    try {
      const history = async (table: string, id: string, before: any, after: any, detail: any) =>
        client.query(
          'INSERT INTO public.scoreboard_correction_history (batch_sha256,entity_table,entity_id,before_row,after_row,evidence) VALUES ($1,$2,$3,$4,$5,$6)',
          [batch, table, id, before, after, { ...evidence, ...detail }]
        );

      let changedPlayerRows = 0;
      const touchedSteamIds = new Set<string>();

      for (const m of audit.matches) {
        for (const p of m.players) {
          const before = (
            await client.query(
              'SELECT to_jsonb(s) AS row FROM public.player_match_stats s WHERE match_id=$1 AND steam_id=$2 FOR UPDATE',
              [m.matchId, p.steamId]
            )
          ).rows[0]?.row;
          if (!before) continue;

          const expected = {
            ...before,
            avg_time_to_damage: p.avg_time_to_damage,
            avg_reaction_time: p.avg_reaction_time,
            avg_crosshair_dist: p.avg_crosshair_dist,
            preaim_percent: p.preaim_percent,
          };
          if (isDeepStrictEqual(expected, before)) continue;

          const after = (
            await client.query(
              'UPDATE public.player_match_stats s SET avg_time_to_damage=$2, avg_reaction_time=$3, avg_crosshair_dist=$4, preaim_percent=$5 WHERE id=$1 RETURNING to_jsonb(s) AS row',
              [before.id, p.avg_time_to_damage, p.avg_reaction_time, p.avg_crosshair_dist, p.preaim_percent]
            )
          ).rows[0]?.row;
          if (!isDeepStrictEqual(after, expected)) {
            throw new Error(`Unexpected field changed on row ${before.id}`);
          }
          await history('player_match_stats', before.id, before, after, { scope: 'calibrated aim metrics backfill' });
          changedPlayerRows++;
          touchedSteamIds.add(before.steam_id);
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
            'UPDATE public.players p SET avg_ttd=s.ttd FROM (SELECT COALESCE(avg(avg_time_to_damage), 0)::float8 AS ttd FROM public.player_match_stats WHERE steam_id=$1 AND avg_time_to_damage IS NOT NULL) s WHERE p.steam_id=$1 RETURNING to_jsonb(p) AS row',
            [steamId]
          )
        ).rows[0].row;
        if (!isDeepStrictEqual(before, after)) {
          await history('players', before.id, before, after, { scope: 'avg_ttd refreshed after aim calibration' });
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
        changedSummaryPlayers,
        skipped: audit.skipped,
        evidence,
      };
      console.log(JSON.stringify(report, null, 2));
      await writeFile(
        join(outRoot, `calibrated-aim-${apply ? 'published' : 'dry-run'}-${Date.now()}.json`),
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
