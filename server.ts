import 'dotenv/config';
import { registerAnalysisStatus } from './server/routes/analysisStatus';
import { createServerStartup } from './server/startup';
import { configureSecurity, configureRequestLogging, configureIdempotency } from './server/middleware';
import { configureSession } from './server/session';
import { registerPlayerProfile, registerPlayerRefresh, registerPlayerInventory } from './server/routes/player';
import { registerInternalRoutes } from './server/routes/internal';
import { registerMatchReport, registerPlayerReport } from './server/routes/reports';
import { registerVisionTools } from './server/routes/visionTools';
import { registerOgCards } from './server/routes/ogCards';
import { registerDiscordBot } from './server/routes/discordBot';
import { registerManualMatchAnalysis, registerMatchSubmission, registerMatchDetails } from './server/routes/matches';
import { registerSteamLogin, registerSteamCallback, registerCurrentUser, registerLogout } from './server/routes/auth';
import { registerClearWaiting, registerReadSettings, registerSaveSettings, registerMatchAuth } from './server/routes/settings';
import { registerPlayerVote, registerPlayerReviews } from './server/routes/community';
import { registerVanityRedirect, registerSteamIdRedirect, registerSearchPreview, registerLeaderboard } from './server/routes/discovery';
import { registerPlatformStats, registerMatchFeed, registerHealth } from './server/routes/platform';
import { createPlayerLookup } from './server/services/playerLookup';
import { createSteamProfiles } from './server/services/steamProfiles';
import express from 'express';
import { gzip, deflate } from 'node:zlib';
import { createClient } from '@supabase/supabase-js';
import redis, { getCached } from './lib/redis';
import passport from 'passport';
import './lib/matchQueue';
import { demoQueue, queueUserSync, reanalyzeMatches, recoverReplayLinks } from './lib/matchQueue';
import './lib/cronJobs';
import { onUserRegister } from './lib/auth';
import { initSteamBot, getPlayerRating, isBotReady, getBotStatus } from './lib/demoDownloader';

// --- Supabase Client Setup ---
const SUPABASE_URL = process.env.SUPABASE_URL!;
const supabase = createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!);

console.log("🚀 VERSION 5.0 - AUTOMATED MATCH SYNC + FORENSIC DOSSIER ACTIVE");

// --- Real Connection Health Check ---
async function checkDatabase() {
  try {
    const { error } = await supabase.from('players').select('count', { count: 'exact', head: true });
    if (error) {
      console.error("❌ SUPABASE CONNECTION ERROR:", error.message);
      if (error.message.includes('fetch failed')) {
        console.error("💡 TIP: The Supabase project URL seems invalid or the project is paused/deleted.");
        console.error(`🔗 Check: ${SUPABASE_URL}`);
      }
    } else {
      console.log("✅ Supabase connection verified");
    }
  } catch (e: any) {
    console.error("❌ CRITICAL DATABASE FAULT:", e.message);
  }
}
checkDatabase();

// --- Steam API Setup ---
const app = express();
app.disable('x-powered-by');
// Lightweight gzip/deflate compression for JSON API responses without altering middleware registration order
const originalJson = app.response.json;
app.response.json = function compressedJson(this: express.Response, body: any) {
  const req = this.req;
  if (!req || req.method === 'HEAD' || this.headersSent || this.getHeader('Content-Encoding')) {
    return originalJson.call(this, body);
  }
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const encoding = /\bgzip\b/i.test(acceptEncoding)
    ? 'gzip'
    : /\bdeflate\b/i.test(acceptEncoding)
      ? 'deflate'
      : null;
  if (!encoding) {
    return originalJson.call(this, body);
  }
  const serialized = JSON.stringify(body);
  if (!serialized || serialized.length < 1024) {
    return originalJson.call(this, body);
  }
  const buf = Buffer.from(serialized, 'utf8');
  const compress = encoding === 'gzip' ? gzip : deflate;
  compress(buf, { level: 6 }, (err, compressed) => {
    if (this.headersSent) return;
    if (err || !compressed || compressed.length >= buf.length) {
      originalJson.call(this, body);
      return;
    }
    this.vary('Accept-Encoding');
    this.setHeader('Content-Type', 'application/json; charset=utf-8');
    this.setHeader('Content-Encoding', encoding);
    this.setHeader('Content-Length', String(compressed.length));
    this.end(compressed);
  });
  return this;
};
const production = process.env.NODE_ENV === 'production';
const publicOrigin = new URL(process.env.APP_URL || `http://localhost:${Number(process.env.PORT) || 3000}`);
configureSecurity(app, { production, publicOrigin, redis });

// --- Platform Statistics & Feed ---
registerPlatformStats(app, { supabase, redis, getCached, demoQueue });
registerAnalysisStatus(app);

registerMatchFeed(app, { supabase, getCached });

registerHealth(app, { supabase });

const PORT = Number(process.env.PORT) || 3000;
const STEAM_API_KEY = process.env.STEAM_API_KEY;
const { resolveSteamProfiles } = createSteamProfiles({ supabase, STEAM_API_KEY });
const { resolveVanityName, fetchSteamMatches, getSteamPlayer } = createPlayerLookup({ supabase, STEAM_API_KEY, getPlayerRating });

const APP_URL = publicOrigin.origin;

// --- Discord Slash-Command Interactions Webhook (Ed25519 verified, raw body before express.json) ---
registerDiscordBot(app, { supabase, getSteamPlayer, resolveVanityName });

// --- Logging Middleware ---
configureRequestLogging(app);

if (!STEAM_API_KEY) {
  console.warn("⚠️ STEAM_API_KEY not found in .env! Steam search will not work.");
}

// --- Passport & Session Setup ---
if (!STEAM_API_KEY) {
  console.warn("⚠️ STEAM_API_KEY not found! Authentication will fail.");
}

configureSession(app, { redis, production, passport, STEAM_API_KEY, APP_URL, onUserRegister });

configureIdempotency(app);

// Consolidated Auth Routes
registerSteamLogin(app, { passport, STEAM_API_KEY });

registerSteamCallback(app, { passport });

registerCurrentUser(app, { supabase });

registerClearWaiting(app, { supabase });

registerLogout(app);

registerReadSettings(app, { supabase });

registerSaveSettings(app, { supabase, queueUserSync });

// --- Manual Match Analysis Request ---
registerManualMatchAnalysis(app, { supabase, demoQueue });

// --- Steam Shortcut Redirects ---
// This allows users to use paths like /id/xxx or /profiles/xxx directly
registerVanityRedirect(app);
registerSteamIdRedirect(app);

// --- API Routes ---

registerPlayerVote(app, { supabase });

registerPlayerInventory(app);
registerPlayerProfile(app, { supabase, getSteamPlayer, fetchSteamMatches, resolveSteamProfiles });

registerPlayerRefresh(app, { supabase, getSteamPlayer, isBotReady, queueUserSync });

registerMatchSubmission(app, { supabase });

// --- Player Search and Management ---

// Real-time search preview
registerSearchPreview(app, { supabase, getSteamPlayer, resolveVanityName });

// --- Remaining Routes ---

// Update Match Auth Code
registerMatchAuth(app, { supabase, queueUserSync });

// Get player reviews (Simplified query to avoid relationship errors)
registerPlayerReviews(app, { supabase, getSteamPlayer });

// --- Leaderboard ---
// Get leaderboard data
registerLeaderboard(app, { supabase });

// --- Reparse / Reset Debug Endpoints ---
registerInternalRoutes(app, { supabase, production, getBotStatus, recoverReplayLinks, reanalyzeMatches });

// --- Match Detail ---
registerMatchDetails(app, { supabase, resolveSteamProfiles });

registerMatchReport(app, { supabase, getCached, resolveSteamProfiles });

// --- AI Scouting Report for Player Profile ---
registerPlayerReport(app, { supabase, getCached, resolveSteamProfiles, getSteamPlayer });

// --- Weekly Care Package Screenshot Pricer ---
registerVisionTools(app);

// --- Dynamic OpenGraph PNG Cards (/api/og/player/:id.png & /api/og/match/:id.png) ---
registerOgCards(app, { supabase, getSteamPlayer });

// --- Vite Middleware ---
const { startServer } = createServerStartup(app, { production, PORT, supabase, initSteamBot });

startServer();
