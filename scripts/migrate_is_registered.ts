
import pg from 'pg';
import 'dotenv/config';

const { Client } = pg;
const dbUrl = process.env.DATABASE_URL;

if (!dbUrl) {
  console.error('DATABASE_URL is missing in .env');
  process.exit(1);
}

async function run() {
  const client = new Client({ connectionString: dbUrl });
  try {
    console.log('Connecting to database...');
    await client.connect();
    console.log('Adding is_registered column...');
    await client.query('ALTER TABLE players ADD COLUMN IF NOT EXISTS is_registered BOOLEAN DEFAULT FALSE;');
    console.log('Successfully added column is_registered!');
  } catch (error: any) {
    console.error('Database migration failed:', error.message);
  } finally {
    await client.end();
  }
}

run();
