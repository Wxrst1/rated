import 'dotenv/config';
import { Client } from 'pg';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { confirmedRoundTotal } from '../lib/scoreboardIntegrity';

const apply = process.argv.includes('--apply');
const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
try {
  await client.connect();
  await client.query('BEGIN');
  await client.query("SET LOCAL lock_timeout='5s'");
  await client.query("SET LOCAL statement_timeout='30s'");
  const { rows } = await client.query("SELECT to_jsonb(m) AS original, id, score_team1, score_team2, rounds_played, round_history->'metricQuality' AS quality FROM public.matches m ORDER BY id FOR UPDATE");
  const patches = rows.flatMap(m => {
    const total = confirmedRoundTotal(m);
    return total != null && m.rounds_played === total + 1 ? [{ id: m.id, before: m.original, total }] : [];
  });
  const batch = createHash('sha256').update(JSON.stringify(patches)).digest('hex');
  await mkdir('audits/data-integrity', { recursive: true });
  // Persist the complete original records locally before any write.
  await writeFile(`audits/data-integrity/round-totals-${batch}-${apply ? 'apply' : 'plan'}.json`, JSON.stringify({ batch, apply, patches }, null, 2));
  if (apply) for (const p of patches) {
    const after = (await client.query('UPDATE public.matches m SET rounds_played=$2 WHERE id=$1 RETURNING to_jsonb(m) AS row', [p.id, p.total])).rows[0]?.row;
    if (!isDeepStrictEqual(after, { ...p.before, rounds_played: p.total })) throw new Error('Unexpected match fields changed');
    await client.query('INSERT INTO public.scoreboard_correction_history (batch_sha256,entity_table,entity_id,before_row,after_row,evidence) VALUES ($1,$2,$3,$4,$5,$6)', [batch, 'matches', p.id, p.before, after, { scope: 'rounds_played only', rule: 'stored total is score sum plus one; version 1 consistent round audit has exactly score sum completed non-overlapping rounds', independentlyValidated: false }]);
  }
  await client.query(apply ? 'COMMIT' : 'ROLLBACK');
  console.log(JSON.stringify({ batch, applied: apply, candidates: patches.length, changedPlayerRows: 0 }));
} catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
finally { await client.end(); }
