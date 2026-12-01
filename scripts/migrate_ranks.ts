import pg from 'pg';
import 'dotenv/config';

const { Client } = pg;

async function run() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    console.log('Connected to DB');

    await client.query(`
      CREATE TABLE IF NOT EXISTS competitive_map_ranks (
        steam_id TEXT NOT NULL,
        map_id INTEGER NOT NULL,
        rank_id INTEGER NOT NULL,
        wins INTEGER DEFAULT 0,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()),
        PRIMARY KEY (steam_id, map_id)
      );
    `);
    console.log('Table competitive_map_ranks created/ensured.');

    // Also update players table if necessary (it already has latest_match_id etc)
  } catch (err) {
    console.error('Migration failed:', err);
  } finally {
    await client.end();
  }
}

run();
