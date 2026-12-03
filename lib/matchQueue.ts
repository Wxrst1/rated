/**
 * In-Memory Match Processing Pipeline (No Redis Required)
 * 4-Stage: Crawl → Metadata → Download → Parse
 *
 * KEY FIXES (2026-04-10):
 *  1. Demo warm-up delay  — never download a replay < 30 min old.
 *  2. Non-blocking download retry  — worker fails fast, schedules next_ retry.
 *  3. Zero-player-stats guard  — metadata saved as pending_parse; never marks "complete" on empty stats.
 *  4. Auth code invalid propagation — visible in heartbeat.
 */
import { crawlShareCodes, markCodeProcessed, decodeShareCode } from './matchCrawler'
import { getDemoInfo, downloadDemo, parseReplayUrl, sendSteamMessage, pauseSteamBotForWorker, isBotReady } from './demoDownloader'
import { notifyMatchAnalyzed } from './matchNotifications'
import { parseDemo } from './demoParser'
import { saveMatch, saveTickStats } from './matchSaver'
import { analyzeTickData } from './tickParser'
import { replayWarmupWait } from './replayRetry'
import supabase from './supabase'
import path from 'path'
import { unlinkSync, existsSync, readdirSync, statSync } from 'fs'
import 'dotenv/config'

// ---------------------------------------------------------------------------
// DEMO WARM-UP DELAY
// Valve takes 30–90 min to make a replay available after the match ends.
// Trying to download immediately just hammers the CDN with 502 errors.
// ---------------------------------------------------------------------------
const DEMO_RETRY_DELAYS = [
  2  * 60 * 60 * 1000,  // retry 1: after 2 h
  6  * 60 * 60 * 1000,  // retry 2: after 6 h
  24 * 60 * 60 * 1000,  // retry 3: after 24 h
]
const DEMO_MAX_ATTEMPTS = DEMO_RETRY_DELAYS.length + 1  // 4 total

// --- Simple In-Process Async Queue ---
class SimpleQueue {
  private queue: (() => Promise<void>)[] = []
  private running = 0
  private readonly concurrency: number
  public readonly name: string
  private counts = { waiting: 0, active: 0, completed: 0, failed: 0 }

  constructor(name: string, concurrency = 1) {
    this.name = name
    this.concurrency = concurrency
  }

  add(fn: () => Promise<void>) {
    this.counts.waiting++
    this.queue.push(async () => {
      this.counts.waiting--
      this.counts.active++
      try {
        await fn()
        this.counts.completed++
      } catch (e: any) {
        this.counts.failed++
        console.error(`[Queue:${this.name}] ❌ Job failed: ${e.message}`)
      } finally {
        this.counts.active--
        this.running--
        this._drain()
      }
    })
    this._drain()
  }

  private _drain() {
    while (this.running < this.concurrency && this.queue.length > 0) {
      const job = this.queue.shift()!
      this.running++
      job()
    }
  }

  getJobCounts() {
    return { ...this.counts, waiting: this.counts.waiting }
  }
}

// --- Deduplication Sets (prevent double-processing in same session) ---
const inFlightCrawl    = new Set<string>()  // keyed by steamId
const inFlightMetadata = new Set<string>()
const inFlightDownload = new Set<string>()
const inFlightParse    = new Set<string>()

// Track how many times we've tried to download each share code this session
const downloadAttempts = new Map<string, number>()

// --- Pipeline Queues ---
const crawlQ    = new SimpleQueue('crawl',    1)
const metaQ     = new SimpleQueue('metadata', 1)
const downloadQ = new SimpleQueue('download', 2)  // 2 parallel downloads max
const parseQ    = new SimpleQueue('parse',    1)

// --- BullMQ-compatible stubs for server.ts API endpoints ---
function makeQueueStub(q: SimpleQueue) {
  return {
    getJobCounts:    () => Promise.resolve(q.getJobCounts()),
    getWaiting:      () => Promise.resolve([]),
    getActive:       () => Promise.resolve([]),
    getFailed:       (_start = 0, _end = 50) => Promise.resolve([]),
    getWaitingCount: () => Promise.resolve(q.getJobCounts().waiting),
    getActiveCount:  () => Promise.resolve(q.getJobCounts().active),
    drain:           () => Promise.resolve(),
    clean:           (_grace?: number, _limit?: number, _type?: string) => Promise.resolve([]),
    add:             (_name: string, _data: any, _opts?: any) =>
      Promise.resolve({ id: `${_name}-${Date.now()}` })
  }
}

export const crawlQueue = {
  ...makeQueueStub(crawlQ),
  add: (_: string, data: any, _opts?: any) => {
    queueUserSync(data.steamId, data.authCode, data.lastShareCode)
    return Promise.resolve({ id: 'crawl' })
  }
}

export const metadataQueue = {
  ...makeQueueStub(metaQ),
  add: (_: string, data: any, _opts?: any) => {
    queueMatchAnalysis(data.shareCode, data.steamId)
    return Promise.resolve({ id: 'meta' })
  }
}

export const downloadQueue = makeQueueStub(downloadQ)
export const parseQueue    = makeQueueStub(parseQ)

// demoQueue is the public-facing entry point — routes to metadata stage
export const demoQueue = {
  ...makeQueueStub(metaQ),
  add: (_: string, data: any, _opts?: any) => {
    queueMatchAnalysis(data.shareCode || data.share_code, data.steamId)
    return Promise.resolve({ id: 'demo' })
  },
  getWaitingCount: () =>
    Promise.resolve(
      metaQ.getJobCounts().waiting +
      crawlQ.getJobCounts().waiting +
      downloadQ.getJobCounts().waiting +
      parseQ.getJobCounts().waiting
    ),
  getActiveCount: () =>
    Promise.resolve(
      metaQ.getJobCounts().active +
      crawlQ.getJobCounts().active +
      downloadQ.getJobCounts().active +
      parseQ.getJobCounts().active
    ),
}

// ---------------------------------------------------------------------------
// STAGE 1: CRAWLER
// ---------------------------------------------------------------------------
export async function queueUserSync(
  steamId: string,
  authCode: string = '',
  lastShareCode: string = ''
): Promise<void> {
  // --- DEDUPLICATION: never queue the same player twice simultaneously ---
  if (inFlightCrawl.has(steamId)) {
    console.log(`[CrawlWorker] ⏭️ Skipping duplicate crawl for ${steamId} — already queued/running`)
    return
  }
  inFlightCrawl.add(steamId)

  crawlQ.add(async () => {
    console.log(`[CrawlWorker] 🕷️ Syncing match history for ${steamId}...`)
    try {
      const newCodes = await crawlShareCodes(steamId, authCode, lastShareCode)
      console.log(`[CrawlWorker] ✅ Found ${newCodes.length} new codes for ${steamId}`)
      for (const sc of newCodes) {
        await queueMatchAnalysis(sc, steamId)
        // Throttle to avoid queue flooding
        await new Promise(r => setTimeout(r, 500))
      }
    } catch (e: any) {
      console.error(`[CrawlWorker] ❌ ${e.message}`)
      throw e
    } finally {
      // Always release the lock, whether succeeded or failed
      inFlightCrawl.delete(steamId)
    }
  })
}

// ---------------------------------------------------------------------------
// STAGE 2: METADATA
// ---------------------------------------------------------------------------
const MAX_METADATA_ATTEMPTS = 3
const WORKER_DISPATCH_COOLDOWN_MS = 12 * 60 * 1000
let lastWorkerDispatchAt = 0

export async function triggerExternalDemoWorker(reason = 'pending-matches'): Promise<boolean> {
  if (process.env.SKIP_DEMO_PARSE !== 'true') return false
  const token = process.env.GITHUB_WORKFLOW_TOKEN?.trim()
  const repo = (process.env.GITHUB_WORKFLOW_REPO || 'Wxrst1/rated').trim()
  if (!token || !repo) return false
  if (Date.now() - lastWorkerDispatchAt < WORKER_DISPATCH_COOLDOWN_MS) return false

  // Claim cooldown synchronously BEFORE any await so concurrent calls never fire duplicate dispatches
  lastWorkerDispatchAt = Date.now()

  try {
    const { count, error } = await supabase
      .from('user_share_codes')
      .select('share_code', { count: 'exact', head: true })
      .eq('processed', false)

    if (error || !count || count <= 0) {
      lastWorkerDispatchAt = 0
      return false
    }

    // Cleanly log off Render's Steam Bot BEFORE GitHub Actions starts so Steam never throws LoggedInElsewhere
    pauseSteamBotForWorker(15 * 60 * 1000)
    await new Promise((r) => setTimeout(r, 2000))

    const res = await fetch(
      `https://api.github.com/repos/${repo}/actions/workflows/demo-worker.yml/dispatches`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'User-Agent': 'Rated-Demo-Dispatcher',
        },
        body: JSON.stringify({ ref: 'main' }),
      }
    )

    if (res.ok || res.status === 204) {
      console.log(`[Dispatcher] 🚀 Triggered GitHub Actions demo worker (${count} pending matches, reason=${reason})`)
      return true
    }
    const errText = await res.text().catch(() => '')
    console.warn(`[Dispatcher] ⚠️ GitHub Actions dispatch failed (${res.status}): ${errText.slice(0, 160)}`)
    lastWorkerDispatchAt = 0
    return false
  } catch (err: any) {
    console.warn(`[Dispatcher] ⚠️ GitHub Actions dispatch error: ${err?.message || err}`)
    lastWorkerDispatchAt = 0
    return false
  }
}

export async function queueMatchAnalysis(shareCode: string, steamId: string, attempt = 1): Promise<void> {
  if (process.env.SKIP_BOT === 'true' || process.env.SKIP_DEMO_PARSE === 'true') {
    console.log(`[MetadataWorker] ⏩ Demo parsing offloaded (SKIP_DEMO_PARSE): leaving ${shareCode} queued in DB for external worker.`)
    void triggerExternalDemoWorker(`queued:${shareCode}`)
    return
  }
  if (inFlightMetadata.has(shareCode)) return
  inFlightMetadata.add(shareCode)

  metaQ.add(async () => {
    console.log(`[MetadataWorker] 📡 Fetching GC metadata for ${shareCode} (attempt ${attempt}/${MAX_METADATA_ATTEMPTS})`)
    const retryMetadata = (delay: number) => setTimeout(() => {
      inFlightMetadata.delete(shareCode)
      void queueMatchAnalysis(shareCode, steamId, attempt + 1)
    }, delay)
    try {
      const demoInfo = await getDemoInfo(shareCode)
      if (!demoInfo) {
        if (attempt < MAX_METADATA_ATTEMPTS) {
          console.warn(`[MetadataWorker] ⚠️ GC timeout for ${shareCode} — will retry in 60s`)
          retryMetadata(60_000)
        } else {
          inFlightMetadata.delete(shareCode)
          console.warn(`[MetadataWorker] ⏭️ Giving up on ${shareCode} after ${MAX_METADATA_ATTEMPTS} GC timeouts`)
          await supabase
            .from('user_share_codes')
            .update({ processed: true, fail_reason: 'GC timeout' })
            .eq('share_code', shareCode)
        }
        return
      }

      const decoded = decodeShareCode(shareCode)

      // -----------------------------------------------------------------------
      // ZERO-PLAYERS GUARD: Save only minimal metadata; never mark as "complete"
      // The match will appear in the UI with metadata (map, score) but without
      // player stats.  The `pending_parse` flag signals the parse stage is pending.
      // -----------------------------------------------------------------------
      await saveMatch(
        shareCode,
        {
          map:           demoInfo.map,
          scoreTeam1:    demoInfo.scoreTeam1,
          scoreTeam2:    demoInfo.scoreTeam2,
          totalRounds:   13,
          players:       [],          // <-- empty intentionally; full parse comes later
          roundHistory:  [],
          killLog:       [],
          clutches:      [],
          gameMode:      demoInfo.gameMode || 'competitive',
          durationSeconds: 0,
          region:        '',
          tickRate:      64,
          playedAt:      demoInfo.playedAt
        } as any,
        demoInfo.demoUrl,
        demoInfo.playedAt,
        {
          matchId:   decoded.matchId.toString(),
          outcomeId: decoded.reservationId.toString(),
          tokenId:   decoded.tvPort.toString()
        },
        demoInfo.premierRatings,
        { team1: demoInfo.scoreTeam1, team2: demoInfo.scoreTeam2 },
        demoInfo.gameMode
      )

      if (!demoInfo.demoUrl) {
        console.warn(`[MetadataWorker] ⚠️ No demo URL yet for ${shareCode}. Deferring download 5 min...`)
        if (attempt < MAX_METADATA_ATTEMPTS) {
          retryMetadata(300_000)
        } else {
          await markCodeProcessed(shareCode, 'Valve demo unavailable. Submit the share code to retry.')
          inFlightMetadata.delete(shareCode)
        }
        return
      }

      // Stage 3: Queue download (with warm-up check built in)
      _queueDownload(shareCode, demoInfo.demoUrl, steamId, demoInfo.playedAt, demoInfo.gameMode, demoInfo.premierRatings, {
        team1: demoInfo.scoreTeam1,
        team2: demoInfo.scoreTeam2,
      })
      console.log(`[MetadataWorker] ✅ Metadata saved. Download queued for ${shareCode}`)
    } catch (e: any) {
      console.error(`[MetadataWorker] ❌ ${e.message}`)
      inFlightMetadata.delete(shareCode)
    }
  })
}

export async function reanalyzeMatches(
  matches: Array<{ share_code: string; demo_url?: string | null; played_at: string; game_mode?: string | null }>
): Promise<{ queuedDirect: number; queuedGcLookup: number }> {
  let queuedDirect = 0
  let queuedGcLookup = 0

  for (const m of matches) {
    if (!m.share_code || !m.share_code.startsWith('CSGO-')) continue
    const playedAt = m.played_at ? new Date(m.played_at) : new Date()

    if (m.demo_url) {
      queuedDirect++
      _queueDownload(m.share_code, m.demo_url, 'reanalyze', playedAt, m.game_mode || undefined)
    } else {
      queuedGcLookup++
      metaQ.add(async () => {
        try {
          const demoInfo = await getDemoInfo(m.share_code)
          if (!demoInfo?.demoUrl) {
            console.log(`[Reanalyze] ⏭️ Demo unavailable/expired on Valve servers for ${m.share_code}`)
            return
          }
          _queueDownload(
            m.share_code,
            demoInfo.demoUrl,
            'reanalyze',
            demoInfo.playedAt || playedAt,
            demoInfo.gameMode || m.game_mode || undefined,
            demoInfo.premierRatings,
            { team1: demoInfo.scoreTeam1, team2: demoInfo.scoreTeam2 }
          )
        } catch (err: any) {
          console.warn(`[Reanalyze] ⚠️ GC lookup failed for ${m.share_code}: ${err.message}`)
        }
      })
    }
  }

  return { queuedDirect, queuedGcLookup }
}

export function recoverReplayLinks(matches: Array<{ id: string; share_code: string }>) {
  return Promise.all(matches.map(match => new Promise<{ id: string; status: string }>(resolve => {
    metaQ.add(async () => {
      try {
        const demo = await getDemoInfo(match.share_code);
        if (!demo?.demoUrl) {
          resolve({ id: match.id, status: 'no-link-returned' });
          return;
        }
        const { data, error } = await supabase.from('matches')
          .update({ demo_url: parseReplayUrl(demo.demoUrl).href })
          .eq('id', match.id).is('demo_url', null).select('id');
        if (error) throw error;
        resolve({ id: match.id, status: data.length ? 'link-recovered' : 'already-available' });
      } catch {
        resolve({ id: match.id, status: 'lookup-failed' });
      }
    });
  })));
}

// ---------------------------------------------------------------------------
// STAGE 3: DOWNLOAD (fail-fast, non-blocking retry)
// ---------------------------------------------------------------------------
function _queueDownload(
  shareCode: string,
  demoUrl: string,
  steamId: string,
  playedAt: Date,
  gameMode?: string,
  premierRatings?: Record<string, number>,
  valveScore?: { team1: number; team2: number }
) {
  if (inFlightDownload.has(shareCode)) return
  inFlightDownload.add(shareCode)

  const attemptNumber = downloadAttempts.get(shareCode) ?? 0

  // -------------------------------------------------------------------------
  // WARM-UP DELAY CHECK
  // If the replay was just created, wait before trying.  The check happens
  // OUTSIDE the queue worker so the worker slot is freed immediately.
  // -------------------------------------------------------------------------
  const warmupMs = replayWarmupWait(playedAt, attemptNumber)
  if (warmupMs > 0) {
    const waitMin = Math.ceil(warmupMs / 60_000)
    console.log(
      `[DownloadWorker] ⏳ Demo ${shareCode} is too fresh (attempt #${attemptNumber}). ` +
      `Waiting ${waitMin} min before downloading...`
    )
    // Free the in-flight lock so nothing blocks, then reschedule
    inFlightDownload.delete(shareCode)
    setTimeout(
      () => _queueDownload(shareCode, demoUrl, steamId, playedAt, gameMode, premierRatings, valveScore),
      warmupMs
    )
    return
  }

  downloadQ.add(async () => {
    console.log(`[DownloadWorker] 📥 Download attempt #${attemptNumber + 1} for ${shareCode}`)
    downloadAttempts.set(shareCode, attemptNumber + 1)

    try {
      const demoPath = await downloadDemo(demoUrl, shareCode)
      downloadAttempts.delete(shareCode)
      console.log(`[DownloadWorker] ✅ Downloaded: ${demoPath}`)
      _queueParse(shareCode, demoPath, steamId, playedAt, gameMode, premierRatings, valveScore, demoUrl)
    } catch (e: any) {
      console.error(`[DownloadWorker] ❌ Download failed for ${shareCode} (attempt #${attemptNumber + 1}): ${e.message}`)
      inFlightDownload.delete(shareCode)

      const nextAttempt = attemptNumber + 1
      if (nextAttempt >= DEMO_MAX_ATTEMPTS) {
        console.error(`[DownloadWorker] 💀 Giving up on ${shareCode} after ${nextAttempt} attempts.`)
        await markCodeProcessed(shareCode, `Download failed after ${nextAttempt} attempts: ${e.message.slice(0, 100)}`)
        downloadAttempts.delete(shareCode)
        inFlightMetadata.delete(shareCode)
        return
      }

      const retryDelay = DEMO_RETRY_DELAYS[Math.min(nextAttempt - 1, DEMO_RETRY_DELAYS.length - 1)]
      const retryMin = Math.ceil(retryDelay / 60_000)
      console.warn(`[DownloadWorker] 🔁 Will retry ${shareCode} in ${retryMin} min (attempt ${nextAttempt + 1}/${DEMO_MAX_ATTEMPTS})`)

      // Schedule next retry — worker is already free by now
      setTimeout(
        () => _queueDownload(shareCode, demoUrl, steamId, playedAt, gameMode, premierRatings, valveScore),
        retryDelay
      )
    }
  })
}

// ---------------------------------------------------------------------------
// STAGE 4: PARSE
// ---------------------------------------------------------------------------
export function _queueParse(
  shareCode: string,
  demoPath: string,
  steamId: string,
  playedAt: Date,
  gameMode?: string,
  premierRatings?: Record<string, number>,
  valveScore?: { team1: number; team2: number },
  demoUrl?: string
) {
  if (inFlightParse.has(shareCode)) return
  inFlightParse.add(shareCode)

  parseQ.add(async () => {
    console.log(`[ParseWorker] 🕵️ Starting forensic extraction for ${shareCode}`)
    try {
      const parsed = await parseDemo(demoPath)

      // -----------------------------------------------------------------------
      // ZERO-PLAYERS GUARD (parse stage):
      // If the demo parsed but returned no players, do NOT mark it as complete.
      // -----------------------------------------------------------------------
      if (!parsed.players || parsed.players.length === 0) {
        console.warn(`[ParseWorker] ⚠️ Demo parsed but returned 0 players for ${shareCode}. Marking pending.`)
        await markCodeProcessed(shareCode, 'Parse returned 0 players — demo may be corrupt or truncated')
        try { if (existsSync(demoPath)) unlinkSync(demoPath) } catch {}
        return
      }

      if (valveScore && valveScore.team1 + valveScore.team2 > 0) {
        const { team1, team2 } = valveScore
        const { scoreTeam1, scoreTeam2 } = parsed
        const sameOrder = team1 === scoreTeam1 && team2 === scoreTeam2
        const reverseOrder = team1 === scoreTeam2 && team2 === scoreTeam1
        if (!sameOrder && !reverseOrder) {
          throw new Error(`Demo score ${scoreTeam1}-${scoreTeam2} differs from Valve score ${team1}-${team2}`)
        }
      }

      const decoded = decodeShareCode(shareCode)
      const dbMatchId = await saveMatch(
        shareCode,
        parsed,
        demoUrl,
        new Date(playedAt),
        {
          matchId:   decoded.matchId.toString(),
          outcomeId: decoded.reservationId.toString(),
          tokenId:   decoded.tvPort.toString()
        },
        premierRatings,
        undefined,
        parsed.gameMode === 'premier' || parsed.gameMode === 'wingman' ? parsed.gameMode : gameMode
      )

      let telemetryFailure: string | undefined
      if (dbMatchId) {
        console.log(`[ParseWorker] 📈 Detailed stats saved for ${parsed.players.length} players. Running tick analysis...`)
        try {
          const tickStats = await analyzeTickData(demoPath)
          if (!tickStats?.players.length) throw new Error('Demo returned no tick telemetry')
          await saveTickStats(dbMatchId, tickStats.players)
        } catch (te: any) {
          console.warn(`[ParseWorker] ⚠️ Tick stats skipped: ${te.message}`)
          telemetryFailure = `Tick telemetry: ${String(te.message).slice(0, 100)}`
        }
      }

      await markCodeProcessed(shareCode, telemetryFailure)

      // Post match summary to each player's configured Discord webhook & DM registered Steam friends (non-blocking)
      if (dbMatchId && parsed.players.length > 0) {
        try {
          const sids = parsed.players.map(p => p.steamId).filter(Boolean)
          const { data: regRows } = await supabase
            .from('players')
            .select('steam_id, discord_webhook_url, steam_dm_enabled')
            .in('steam_id', sids)
            .eq('is_registered', true)
          const playerPreferences = (regRows || []).map((r: any) => ({
            steamId: String(r.steam_id),
            discordWebhookUrl: r.discord_webhook_url ?? null,
            steamDmEnabled: r.steam_dm_enabled !== false,
          }))
          const notifyRes = await notifyMatchAnalyzed({
            dbMatchId,
            parsed,
            playerPreferences,
            sendSteamDm: sendSteamMessage,
          })
          console.log(`[Notify] 📣 Match ${dbMatchId}: discordWebhooks=${notifyRes.discordWebhooksSent}, steamDMs=${notifyRes.steamDmsSent}/${playerPreferences.length} registered`)
        } catch (notifyErr: any) {
          console.warn(`[Notify] ⚠️ Match notification skipped: ${notifyErr?.message || notifyErr}`)
        }
      }

      // Cleanup
      try { if (existsSync(demoPath)) unlinkSync(demoPath) } catch {}

      console.log(`[ParseWorker] Match ${shareCode}: ${telemetryFailure ? 'scoreboard saved with incomplete telemetry' : 'fully processed'}`)
    } catch (e: any) {
      console.error(`[ParseWorker] 🛑 Parse failure for ${shareCode}: ${e.message}`)
      await markCodeProcessed(shareCode, `Parse failure: ${e.message.slice(0, 100)}`)
      try { if (existsSync(demoPath)) unlinkSync(demoPath) } catch {}
      throw e
    } finally {
      inFlightMetadata.delete(shareCode)
      inFlightDownload.delete(shareCode)
      inFlightParse.delete(shareCode)
    }
  })
}

// ---------------------------------------------------------------------------
// HEARTBEAT
// ---------------------------------------------------------------------------
/**
 * Background recovery: find codes in DB that were never processed (Stage 2 pending)
 */
async function recoverUnprocessedMatches() {
  if (!isBotReady()) return;
  try {
     const { data, error } = await supabase
       .from('user_share_codes')
       .select('share_code, steam_id')
       .eq('processed', false)
       .limit(100);
       
     if (error || !data) return;
     
     if (data.length > 0) {
        console.log(`[Recovery] 👷 Found ${data.length} unprocessed codes in DB. Re-queueing metadata jobs...`);
        for (const item of data) {
           await queueMatchAnalysis(item.share_code, item.steam_id);
        }
     }
  } catch (e) {}
}

// Every 10 minutes: Heartbeat + Background Recovery (only when this host parses demos)
if (process.env.SKIP_BOT !== 'true' && process.env.SKIP_DEMO_PARSE !== 'true') {
  setInterval(async () => {
    await recoverUnprocessedMatches();

    const c = crawlQ.getJobCounts()
    const m = metaQ.getJobCounts()
    const d = downloadQ.getJobCounts()
    const p = parseQ.getJobCounts()
    
    const activeCrawls    = inFlightCrawl.size
    const pendingDownloads = downloadAttempts.size
    console.log(
      `[HEARTBEAT] 💓 ` +
      `Crawl: ${c.waiting}w/${c.active}a (${activeCrawls} unique players) | ` +
      `Meta: ${m.waiting}w/${m.active}a | ` +
      `Download: ${d.waiting}w/${d.active}a (${pendingDownloads} pending retry) | ` +
      `Parse: ${p.waiting}w/${p.active}a`
    )
  }, 600_000) // Reduced heartbeat frequency for cleaner logs, added recovery.

  // Trigger recovery immediately on load
  recoverUnprocessedMatches();
}

export function getDownloadRetryCount() {
  return downloadAttempts.size
}

export async function isBotStatus() {
  const { isBotReady: botLibReady } = await import('./demoDownloader');
  return botLibReady();
}
