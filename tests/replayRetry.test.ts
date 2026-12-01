import assert from 'node:assert/strict';
import { test } from 'node:test';
import { replayWarmupWait } from '../lib/replayRetry';

test('a scheduled download retry runs instead of scheduling the same delay again', () => {
  const now = Date.UTC(2026, 10, 18, 12);
  const recentMatch = new Date(now - 10 * 60 * 1000);
  assert.equal(replayWarmupWait(recentMatch, 0, now), 20 * 60 * 1000);
  assert.equal(replayWarmupWait(new Date(now - 60 * 60 * 1000), 0, now), 0);
  assert.equal(replayWarmupWait(recentMatch, 1, now), 0);
  assert.equal(replayWarmupWait(recentMatch, 3, now), 0);
});
