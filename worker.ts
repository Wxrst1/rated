import 'dotenv/config';
import path from 'node:path';
import { initSteamBot } from './lib/demoDownloader';
import { PostgresJobStore } from './lib/durableQueue';
import { cleanupTempDemos } from './lib/demoRetention';
import { queueMatchAnalysis, queueUserSync } from './lib/matchQueue';
import supabase from './lib/supabase';

const WORKER_ID = `worker-${process.pid}-${Date.now()}`;
const POLL_INTERVAL_MS = Number(process.env.WORKER_POLL_MS || 15_000);
const RETENTION_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
const TEMP_DEMOS_DIR = path.resolve(process.cwd(), 'temp-demos');

const store = new PostgresJobStore(supabase);
let stopping = false;

async function pollOnce() {
  if (stopping) return;
  try {
    const due = await store.claimDue({ workerId: WORKER_ID, limit: 5 });
    for (const job of due) {
      try {
        if (job.stage === 'crawl') {
          await queueUserSync(
            String(job.payload.steamId || job.dedupeKey),
            String(job.payload.authCode || ''),
            String(job.payload.lastShareCode || ''),
          );
        } else if (job.stage === 'metadata' || job.stage === 'download') {
          await queueMatchAnalysis(
            String(job.payload.shareCode || job.dedupeKey),
            String(job.payload.steamId || 'worker'),
          );
        }
        await store.markCompleted(job.id);
      } catch (err: any) {
        await store.scheduleRetry({
          id: job.id,
          delayMs: 5 * 60 * 1000,
          error: err?.message || String(err),
        });
      }
    }
  } catch (err: any) {
    // Table may not be migrated yet in dev; log once per poll cycle quietly
    if (!String(err?.message || '').includes('match_processing_jobs')) {
      console.warn(`[Worker] Poll error: ${err?.message || err}`);
    }
  }
}

async function main() {
  console.log(`[Worker] Starting standalone worker ${WORKER_ID}`);
  if (process.env.SKIP_BOT !== 'true') {
    await initSteamBot();
  }

  // Initial retention sweep (strictly preserves temp-demos/evidence-archives and parser-validation.dem)
  const initialCleanup = cleanupTempDemos(TEMP_DEMOS_DIR);
  if (initialCleanup.removed.length > 0) {
    console.log(
      `[Retention] Removed ${initialCleanup.removed.length} stale temp files (${Math.round(initialCleanup.freedBytes / 1024 / 1024)} MB freed).`
    );
  }

  await pollOnce();
  const pollTimer = setInterval(pollOnce, POLL_INTERVAL_MS);
  const retentionTimer = setInterval(() => {
    const res = cleanupTempDemos(TEMP_DEMOS_DIR);
    if (res.removed.length > 0) {
      console.log(`[Retention] Cleaned ${res.removed.length} stale temp files.`);
    }
  }, RETENTION_INTERVAL_MS);

  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    console.log(`[Worker] Graceful shutdown requested for ${WORKER_ID}`);
    clearInterval(pollTimer);
    clearInterval(retentionTimer);
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[Worker] Fatal error:', err);
  process.exit(1);
});
