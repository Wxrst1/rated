import 'dotenv/config';
import { Client } from 'pg';
import { mkdir, writeFile, rename } from 'node:fs/promises';
import { trainDemoReference } from '../lib/demoReference';
const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
try {
  await client.connect();
  const { rows } = await client.query("SELECT id, map, round_history->'reviewEvidenceByPlayer' AS evidence FROM matches WHERE round_history ? 'reviewEvidenceByPlayer'");
  const model = trainDemoReference(rows.map(row => ({ id: row.id, map: row.map, evidenceByPlayer: row.evidence })));
  await mkdir('data/models', { recursive: true });
  await writeFile('data/models/demo-reference.next.json', JSON.stringify(model, null, 2));
  await rename('data/models/demo-reference.next.json', 'data/models/demo-reference.json');
  console.log(JSON.stringify(model));
} finally { await client.end(); }
