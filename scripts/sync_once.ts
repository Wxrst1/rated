import 'dotenv/config';
import supabase from '../lib/supabase';
import { initSteamBot, waitForBot, isBotReady, logOffSteamBot } from '../lib/demoDownloader';
import { syncAllPlayers } from '../lib/cronJobs';
import {
  crawlQueue,
  demoQueue,
  downloadQueue,
  parseQueue,
  queueMatchAnalysis,
} from '../lib/matchQueue';

const MAX_MINUTES = Math.max(2, Number(process.env.SYNC_ONCE_MAX_MINUTES || 15));
const MAX_RUNTIME_MS = MAX_MINUTES * 60 * 1000;
const POLL_MS = 5000;

async function totalPendingJobs() {
  const [c, m, d, p] = await Promise.all([
    crawlQueue.getJobCounts(),
    demoQueue.getJobCounts(),
    downloadQueue.getJobCounts(),
    parseQueue.getJobCounts(),
  ]);
  return {
    c,
    m,
    d,
    p,
    total:
      c.waiting + c.active +
      m.waiting + m.active +
      d.waiting + d.active +
      p.waiting + p.active,
  };
}

async function main() {
  const startedAt = Date.now();
  console.log(`[SyncOnce] Starting one-shot CS2 demo sync (max ${MAX_MINUTES} min)...`);

  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('[SyncOnce] Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }

  // Keep the short-lived demo worker Invisible on Steam so friends never get Online/Offline/Playing CS2 popups
  if (!process.env.STEAM_BOT_PERSONA) {
    process.env.STEAM_BOT_PERSONA = 'invisible';
  }

  console.log('[SyncOnce] Connecting Steam Bot to CS2 Game Coordinator...');
  await initSteamBot();
  const ready = await waitForBot(35_000);

  if (!ready || !isBotReady()) {
    console.error(
      '[SyncOnce] Steam Bot did not connect to CS2 GC within 35s. ' +
      'Check STEAM_BOT_REFRESH_TOKEN (may be expired) or ensure no other instance is logged into the bot account.'
    );
    process.exit(1);
  }

  console.log('[SyncOnce] Steam Bot + CS2 GC ready. Discovering new player matches...');
  await syncAllPlayers();

  // Also pick up any unprocessed share codes already waiting in Supabase
  const { data: pending, error: pendingErr } = await supabase
    .from('user_share_codes')
    .select('share_code, steam_id')
    .eq('processed', false)
    .order('created_at', { ascending: false })
    .limit(25);

  if (pendingErr) {
    console.warn(`[SyncOnce] Could not query pending share codes: ${pendingErr.message}`);
  } else if (pending && pending.length > 0) {
    console.log(`[SyncOnce] Re-queueing ${pending.length} unprocessed share code(s)...`);
    for (const row of pending) {
      await queueMatchAnalysis(row.share_code, row.steam_id);
    }
  }

  let idleStrikes = 0;
  while (Date.now() - startedAt < MAX_RUNTIME_MS) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    const snap = await totalPendingJobs();
    if (snap.total === 0) {
      idleStrikes += 1;
      if (idleStrikes >= 2) {
        const secs = Math.round((Date.now() - startedAt) / 1000);
        console.log(`[SyncOnce] All queues drained cleanly in ${secs}s. Exiting.`);
        logOffSteamBot();
        await new Promise((r) => setTimeout(r, 800));
        process.exit(0);
      }
    } else {
      idleStrikes = 0;
      console.log(
        `[SyncOnce] Working — Crawl:${snap.c.waiting}w/${snap.c.active}a ` +
        `Meta:${snap.m.waiting}w/${snap.m.active}a ` +
        `DL:${snap.d.waiting}w/${snap.d.active}a ` +
        `Parse:${snap.p.waiting}w/${snap.p.active}a`
      );
    }
  }

  console.log(`[SyncOnce] Reached ${MAX_MINUTES}m time budget; remaining matches will continue on next scheduled run.`);
  logOffSteamBot();
  await new Promise((r) => setTimeout(r, 800));
  process.exit(0);
}

main().catch((err) => {
  console.error('[SyncOnce] Fatal error:', err);
  process.exit(1);
});
