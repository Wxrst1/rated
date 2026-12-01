import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { MIGRATION_ORDER } from '../scripts/run_migrations';

test('MIGRATION_ORDER covers every SQL migration and keeps scoreboard_correction_history ahead of round_metric_history', () => {
  const diskFiles = fs
    .readdirSync(path.resolve('migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  assert.deepEqual([...MIGRATION_ORDER].sort(), diskFiles, 'Every SQL file in migrations/ must be listed in MIGRATION_ORDER');
  assert.equal(new Set(MIGRATION_ORDER).size, MIGRATION_ORDER.length, 'MIGRATION_ORDER must not contain duplicates');

  const scoreboardIdx = MIGRATION_ORDER.indexOf('20261120_scoreboard_correction_history.sql');
  const roundMetricIdx = MIGRATION_ORDER.indexOf('20261120_round_metric_history.sql');
  assert.ok(scoreboardIdx >= 0 && roundMetricIdx > scoreboardIdx, 'scoreboard_correction_history must run before round_metric_history');
});
