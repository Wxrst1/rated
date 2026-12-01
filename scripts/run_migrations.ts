import 'dotenv/config';
import { Client } from 'pg';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/**
 * Explicit dependency-ordered migration manifest.
 * IMPORTANT: 20261120_scoreboard_correction_history.sql MUST precede 20261120_round_metric_history.sql
 * (alphabetical sort would run them in the wrong order).
 */
export const MIGRATION_ORDER = [
  '001_backend_only_access.sql',
  '002_player_registration.sql',
  '003_match_import_fields.sql',
  '20261119_review_evidence.sql',
  '20261120_scoreboard_correction_history.sql',
  '20261120_round_metric_history.sql',
  '20261121_durable_match_jobs.sql',
  '20261123_platform_coverage.sql',
  '20261123_latest_leaderboard.sql',
  '20261127_player_notifications.sql',
] as const;

const sha = (content: string) => createHash('sha256').update(content).digest('hex');

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required to run migrations');
  }

  const dir = resolve('migrations');
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  await client.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        filename TEXT PRIMARY KEY,
        sha256 TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON public.schema_migrations FROM anon, authenticated;
    `);

    const appliedRes = await client.query('SELECT filename, sha256 FROM public.schema_migrations');
    const applied = new Map<string, string>(appliedRes.rows.map((r) => [r.filename, r.sha256]));

    for (const filename of MIGRATION_ORDER) {
      const sql = await readFile(join(dir, filename), 'utf8');
      const checksum = sha(sql);
      if (applied.has(filename)) {
        const prev = applied.get(filename);
        console.log(`⏭️  ${filename} (already applied${prev === checksum ? '' : ' — checksum differs'})`);
        continue;
      }
      if (dryRun) {
        console.log(`🔎 [dry-run] Would apply: ${filename} (${checksum.slice(0, 12)})`);
        continue;
      }
      console.log(`🚀 Applying ${filename}...`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO public.schema_migrations (filename, sha256) VALUES ($1, $2)',
          [filename, checksum]
        );
        await client.query('COMMIT');
        console.log(`✅ Applied ${filename}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    await client.end();
  }
}

const isMain = process.argv[1]?.endsWith('run_migrations.ts');
if (isMain) {
  main().catch((err) => {
    console.error('❌ Migration failed:', err.message || err);
    process.exit(1);
  });
}
