import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { MemoryJobStore } from '../lib/durableQueue';
import { cleanupTempDemos, inspectTempDemos } from '../lib/demoRetention';

test('MemoryJobStore deduplicates active jobs, persists scheduled retries, and dead-letters after maxAttempts', async () => {
  const store = new MemoryJobStore();
  const t0 = new Date('2026-11-21T10:00:00.000Z');

  const first = await store.enqueue({
    stage: 'download',
    dedupeKey: 'CSGO-test-1',
    payload: { shareCode: 'CSGO-test-1' },
    runAt: t0,
    maxAttempts: 2,
  });
  assert.equal(first.deduplicated, false);

  const dup = await store.enqueue({
    stage: 'download',
    dedupeKey: 'CSGO-test-1',
    payload: { shareCode: 'CSGO-test-1' },
    runAt: t0,
    maxAttempts: 2,
  });
  assert.equal(dup.deduplicated, true);
  assert.equal(dup.job.id, first.job.id);

  // Claim attempt 1
  const claimed1 = await store.claimDue({ workerId: 'w1', now: t0 });
  assert.equal(claimed1.length, 1);
  assert.equal(claimed1[0].attempts, 1);
  assert.equal(claimed1[0].status, 'running');

  // Schedule retry 2 hours later (survives restart because persisted in store)
  const retry = await store.scheduleRetry({
    id: claimed1[0].id,
    delayMs: 2 * 60 * 60 * 1000,
    error: 'Valve CDN 502',
    now: t0,
  });
  assert.equal(retry?.status, 'retry_scheduled');

  // Not due yet at +1h
  const notDue = await store.claimDue({ workerId: 'w2', now: new Date(t0.getTime() + 60 * 60 * 1000) });
  assert.equal(notDue.length, 0);

  // Due at +2h -> claimed by a fresh worker (w2) after restart
  const t2 = new Date(t0.getTime() + 2 * 60 * 60 * 1000);
  const claimed2 = await store.claimDue({ workerId: 'w2', now: t2 });
  assert.equal(claimed2.length, 1);
  assert.equal(claimed2[0].attempts, 2);

  // Second failure hits maxAttempts=2 -> failed (dead-letter)
  const exhausted = await store.scheduleRetry({
    id: claimed2[0].id,
    delayMs: 6 * 60 * 60 * 1000,
    error: 'HTTP 404 expired',
    now: t2,
  });
  assert.equal(exhausted?.status, 'failed');

  const summary = await store.getSummary();
  assert.equal(summary.failed, 1);
  assert.equal(summary.queued, 0);
});

test('MemoryJobStore reclaims stale running jobs after lease expiry (crash recovery)', async () => {
  const store = new MemoryJobStore();
  const t0 = new Date('2026-11-21T10:00:00.000Z');
  await store.enqueue({ stage: 'parse', dedupeKey: 'CSGO-crash', payload: {}, runAt: t0, maxAttempts: 3 });

  const claimed = await store.claimDue({ workerId: 'crashed-worker', now: t0, leaseMs: 60_000 });
  assert.equal(claimed.length, 1);

  // Before lease expires: cannot be reclaimed
  assert.equal((await store.claimDue({ workerId: 'w2', now: new Date(t0.getTime() + 30_000), leaseMs: 60_000 })).length, 0);

  // After lease expires: reclaimed automatically
  const reclaimed = await store.claimDue({ workerId: 'w2', now: new Date(t0.getTime() + 65_000), leaseMs: 60_000 });
  assert.equal(reclaimed.length, 1);
  assert.equal(reclaimed[0].lockedBy, 'w2');
  assert.equal(reclaimed[0].attempts, 2);
});

test('cleanupTempDemos removes only stale .part/.dem files and strictly protects evidence-archives and fixtures', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rated-retention-'));
  try {
    const archiveDir = path.join(tmpDir, 'evidence-archives');
    fs.mkdirSync(archiveDir);
    fs.writeFileSync(path.join(archiveDir, 'keep.dem.bz2'), 'archive-bytes');
    fs.writeFileSync(path.join(tmpDir, 'parser-validation.dem'), 'fixture');
    const stalePart = path.join(tmpDir, 'old.part');
    const freshPart = path.join(tmpDir, 'fresh.part');
    fs.writeFileSync(stalePart, '0123456789');
    fs.writeFileSync(freshPart, '0123');

    const nowMs = Date.now();
    const oldTime = new Date(nowMs - 48 * 60 * 60 * 1000);
    fs.utimesSync(stalePart, oldTime, oldTime);

    const dry = cleanupTempDemos(tmpDir, { maxAgeMs: 24 * 60 * 60 * 1000, dryRun: true, nowMs });
    assert.deepEqual(dry.removed, ['old.part']);
    assert.equal(fs.existsSync(stalePart), true);

    const applied = cleanupTempDemos(tmpDir, { maxAgeMs: 24 * 60 * 60 * 1000, dryRun: false, nowMs });
    assert.deepEqual(applied.removed, ['old.part']);
    assert.equal(applied.freedBytes, 10);
    assert.equal(fs.existsSync(stalePart), false);
    assert.equal(fs.existsSync(freshPart), true);
    assert.equal(fs.existsSync(path.join(tmpDir, 'parser-validation.dem')), true);
    assert.equal(fs.existsSync(path.join(archiveDir, 'keep.dem.bz2')), true);

    const stats = inspectTempDemos(tmpDir);
    assert.equal(stats.tempFiles, 1);
    assert.equal(stats.hasEvidenceArchives, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
