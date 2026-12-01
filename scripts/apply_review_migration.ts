import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(await readFile(new URL('../migrations/20261119_review_evidence.sql', import.meta.url), 'utf8'));
    const { rows } = await client.query(`SELECT
      has_function_privilege('anon','public.save_match_review_evidence(uuid,jsonb)','execute') AS anon,
      has_function_privilege('authenticated','public.save_match_review_evidence(uuid,jsonb)','execute') AS authenticated,
      has_function_privilege('service_role','public.save_match_review_evidence(uuid,jsonb)','execute') AS service`);
    if (rows[0].anon || rows[0].authenticated || !rows[0].service) throw new Error('Invalid evidence function permissions');
    await client.query('COMMIT');
    console.log('Review evidence migration applied. Execute permission restricted to service_role.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { await client.end(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
