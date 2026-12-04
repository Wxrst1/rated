import SteamUser from 'steam-user'
import GlobalOffensive from 'globaloffensive'
import { createWriteStream, mkdirSync, existsSync, unlinkSync, promises as fsPromises } from 'fs'
import fs from 'fs'
import path from 'path'
import { Transform, Readable, Writable } from 'node:stream'
import { createInterface, type Interface } from 'node:readline'
import { pipeline } from 'node:stream/promises'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import unbzip2 from 'unbzip2-stream' 
import { decodeMatchShareCode, encodeMatch } from 'csgo-sharecode'
import SteamID from 'steamid'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)

export function sendSteamMessage(steamId: string, message: string): boolean {
  if (!client || !botReady) {
    console.warn(`[Bot] ⚠️ Steam DM skipped for ${steamId}: bot not ready`)
    return false
  }
  // Only message Steam accounts that are confirmed friends with the bot (prevents spam/flags)
  const rel = client.myFriends?.[steamId]
  if (rel !== SteamUser.EFriendRelationship.Friend) {
    console.log(`[Bot] ℹ️ Steam DM skipped for ${steamId}: not a confirmed friend (rel=${rel ?? 'none'})`)
    return false
  }
  try {
    if (client.chat?.sendFriendMessage) {
      Promise.resolve(client.chat.sendFriendMessage(steamId, message))
        .then(() => console.log(`[Bot] 💬 Steam DM sent to ${steamId}`))
        .catch((err: any) => console.warn(`[Bot] ⚠️ Steam DM delivery failed for ${steamId}: ${err?.message || err}`))
    } else {
      client.chatMessage(steamId, message)
      console.log(`[Bot] 💬 Steam DM queued to ${steamId}`)
    }
    return true
  } catch (err: any) {
    console.warn(`[Bot] ⚠️ Steam DM error for ${steamId}: ${err?.message || err}`)
    return false
  }
}

export interface DemoInfo {
  demoUrl: string
  matchId: string
  map: string
  playedAt: Date
  scoreTeam1: number
  scoreTeam2: number
  premierRatings?: Record<string, number>
  gameMode?: string
}

let client: any = null
let csgo: any = null
let botReady = false
let botInitPromise: Promise<void> | null = null
let triedEnvOnce = false
let botReconnectTimer: ReturnType<typeof setTimeout> | null = null

export function logOffSteamBot(): void {
  if (botReconnectTimer) {
    clearTimeout(botReconnectTimer)
    botReconnectTimer = null
  }
  botReady = false
  botInitPromise = null
  if (client) {
    try {
      client.logOff()
    } catch {}
    client = null
    csgo = null
  }
}

export function pauseSteamBotForWorker(resumeAfterMs = 15 * 60 * 1000): void {
  if (botReconnectTimer) {
    clearTimeout(botReconnectTimer)
    botReconnectTimer = null
  }
  botReady = false
  botInitPromise = null
  if (client) {
    try {
      console.log(`[Bot] 🤝 Logging off Steam cleanly so external demo worker can connect (auto-resume in ${Math.round(resumeAfterMs / 60000)}m)...`)
      client.logOff()
    } catch {}
    client = null
    csgo = null
  }
  botReconnectTimer = setTimeout(() => {
    botReconnectTimer = null
    console.log('[Bot] 🔄 Resuming Steam Bot session after external demo worker window...')
    initSteamBot().catch(e => console.error('[Bot] Auto-resume failed:', e.message))
  }, resumeAfterMs)
}

export function isBotReady(): boolean {
  return botReady
}

let pendingGuard = false

export function getBotStatus(): { ready: boolean; gcConnected: boolean; pendingGuard: boolean } {
  return {
    ready: botReady,
    gcConnected: botReady && csgo?.haveGCSession,
    pendingGuard: pendingGuard
  }
}

export async function waitForBot(timeoutMs: number = 60000): Promise<boolean> {
  if (botReady) return true
  
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (botReady) return true
    await new Promise(r => setTimeout(r, 2000))
  }
  return botReady
}

export async function initSteamBot(): Promise<void> {
  if (botReady) return
  if (botInitPromise) return botInitPromise

  botInitPromise = new Promise<void>((resolve, reject) => {
    const username = process.env.STEAM_BOT_USERNAME
    const password = process.env.STEAM_BOT_PASSWORD
    const envRefreshToken = process.env.STEAM_BOT_REFRESH_TOKEN?.trim()

    if (!envRefreshToken && (!username || !password)) {
      console.warn('[Bot] ⚠️ Bot credentials not set — demo downloads disabled')
      botInitPromise = null
      resolve()
      return
    }

    // Use a persistent data directory so login tokens are saved between restarts
    const dataDir = path.resolve(process.env.STEAM_BOT_DATA_DIR || path.join(homedir(), '.ratedgg', 'steam-bot'))
    if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true, mode: 0o700 })

    // RATE LIMIT COOLDOWN: Don't attempt login if we were recently rate-limited
    const cooldownFile = path.join(dataDir, 'rate_limit_cooldown.txt')
    if (existsSync(cooldownFile)) {
      try {
        const cooldownUntil = parseInt(fs.readFileSync(cooldownFile, 'utf-8').trim())
        const remaining = cooldownUntil - Date.now()
        if (remaining > 0) {
          const mins = Math.ceil(remaining / 60000)
          console.log(`[Bot] ⏳ Rate limit cooldown active. Will auto-retry in ${mins} minute(s)...`)
          console.log(`[Bot] 💡 Do NOT restart the server — it will connect automatically.`)
          botInitPromise = null
          setTimeout(() => {
            try { unlinkSync(cooldownFile) } catch(e) {}
            console.log('[Bot] 🔄 Cooldown expired. Attempting login...')
            initSteamBot().catch(e => console.error('[Bot] Auto-retry failed:', e.message))
          }, remaining)
          resolve()
          return
        } else {
          // Cooldown expired, delete file
          try { unlinkSync(cooldownFile) } catch(e) {}
        }
      } catch(e) {}
    }

    client = new SteamUser({ dataDirectory: dataDir })
    csgo = new GlobalOffensive(client)

    let guardPrompt: Interface | undefined
    const closeGuardPrompt = () => {
      guardPrompt?.close()
      guardPrompt = undefined
      pendingGuard = false
    }

    client.on('steamGuard', (domain: string | null, callback: (code: string) => void) => {
      closeGuardPrompt()
      // Option 1: Read from env var (ONLY ONCE)
      const envCode = process.env.STEAM_GUARD_CODE
      if (envCode && envCode.trim().length >= 5 && !triedEnvOnce) {
        triedEnvOnce = true;
        console.log(`[Bot] 🔐 Auto-attempting with Steam Guard code from environment...`)
        callback(envCode.trim())
        return
      }

      pendingGuard = true
      if (!process.stdin.isTTY) {
        console.warn('[Bot] Steam Guard required. Run npm start in an interactive terminal.')
        return
      }

      // Readline handles editing while the output sink prevents the code from being echoed.
      const output = new Writable({ write(_chunk, _encoding, done) { done() } })
      guardPrompt = createInterface({ input: process.stdin, output, terminal: true })
      const ask = () => {
        process.stderr.write(`[Bot] Enter the current Steam Guard code from ${domain ? 'your email' : 'the Steam app'} (input hidden): `)
        guardPrompt?.question('', answer => {
          process.stderr.write('\n')
          const code = answer.trim().toUpperCase()
          if (!/^[A-Z0-9]{5}$/.test(code)) {
            ask()
            return
          }
          closeGuardPrompt()
          callback(code)
        })
      }
      guardPrompt.once('SIGINT', () => {
        closeGuardPrompt()
        process.kill(process.pid, 'SIGINT')
      })
      ask()
    })

    console.log(`[Bot] Logging in as ${username || 'token-session'}...`)
    
    // Check for saved refresh token from environment (cloud deploys) or disk
    const tokenPath = path.join(dataDir, `refreshToken_${username || 'default'}.txt`)
    let logOnOptions: any = {}
    
    if (envRefreshToken) {
       console.log(`[Bot] ♻️ Found STEAM_BOT_REFRESH_TOKEN in environment! Attempting passwordless login...`)
       logOnOptions.refreshToken = envRefreshToken
    } else if (fs.existsSync(tokenPath)) {
       console.log(`[Bot] ♻️ Found saved Session Token! Attempting passwordless login...`)
       logOnOptions.refreshToken = fs.readFileSync(tokenPath, 'utf8').trim()
    } else {
       logOnOptions.accountName = username
       logOnOptions.password = password
    }

    client.logOn(logOnOptions)

    client.on('refreshToken', (token: string) => {
      console.log(`[Bot] 💾 Saving new Session Token to prevent future Steam Guard prompts.`)
      try { fs.writeFileSync(tokenPath, token, { mode: 0o600 }) } catch(e) {}
    })

    client.on('loggedOn', () => {
      closeGuardPrompt()
      console.log('[Bot] ✅ Logged into Steam')
      // Default to Invisible so Steam friends never get spammed with Online/Offline/Playing CS2 popups
      // while Render wakes or GitHub Actions syncs demos. Invisible still supports friend requests, DMs, and CS2 GC!
      const personaMode = (process.env.STEAM_BOT_PERSONA || 'invisible').trim().toLowerCase()
      const personaState =
        personaMode === 'online'
          ? SteamUser.EPersonaState.Online
          : personaMode === 'away'
            ? SteamUser.EPersonaState.Away
            : SteamUser.EPersonaState.Invisible
      client.setPersona(personaState)

      // When SKIP_DEMO_PARSE=true (Render web host), skip launching CS2 GC here — only the demo worker needs AppID 730.
      if (process.env.SKIP_DEMO_PARSE === 'true') {
        botReady = true
        resolve()
        return
      }
      setTimeout(() => {
        if (client?.gamesPlayed) client.gamesPlayed([730])
      }, 2000)
    })


    // --- AUTOMATED FRIEND MANAGEMENT (LEETIFY PARITY) ---
    client.on('friendsList', () => {
       // Loop through all friends and accept pending requests on startup
       for (const sid in client.myFriends) {
          if (client.myFriends[sid] === SteamUser.EFriendRelationship.RequestRecipient) {
             console.log(`[Bot] 🤝 Accepting pending friend request from ${sid}`);
             client.addFriend(sid);
          }
       }
    });

    client.on('friendRelationship', (sid: any, status: number) => {
      if (status === SteamUser.EFriendRelationship.RequestRecipient) {
        const sid64 = sid.getSteamID64()
        console.log(`[Bot] 🤝 Receiving new friend request from ${sid64}`)
        client.addFriend(sid, (err: any) => {
          if (!err) {
            setTimeout(() => {
               const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '')
               sendSteamMessage(sid64, `✅ [Rated] Connected! You will automatically receive match summaries here after every analyzed CS2 game. Profile: ${appUrl}/player/${sid64}`)
            }, 3000)
          }
        })
      }
    });

    // Respond to simple friend chat commands so players can verify bot DMs anytime
    client.chat?.on('friendMessage', (msg: any) => {
      try {
        const sid64 = msg?.steamid_friend?.getSteamID64?.()
        const body = String(msg?.message || '').trim().toLowerCase()
        if (!sid64 || !body) return
        if (body === '!ping' || body === '!rated' || body === '!stats' || body === 'ping' || body === 'help') {
          const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '')
          sendSteamMessage(sid64, `[Rated] Bot online! Your CS2 profile & stats: ${appUrl}/player/${sid64}`)
        }
      } catch {}
    });

    client.on('error', (err: any) => {
      closeGuardPrompt()
      console.error('[Bot] ❌ Login error:', err.message)
      if (err.message === 'LoggedInElsewhere') {
        console.warn('[Bot] ⚠️ Account is logged in elsewhere (e.g. demo worker). Will auto-reconnect in 3 minutes...');
        botReady = false;
        botInitPromise = null;
        setTimeout(() => {
          console.log('[Bot] 🔄 Auto-reconnecting Steam Bot after LoggedInElsewhere...');
          initSteamBot().catch(e => console.error('[Bot] Auto-reconnect failed:', e.message));
        }, 3 * 60 * 1000);
        resolve(); // Allow server to continue without bot
      } else if (err.message === 'RateLimitExceeded') {
        const cooldownMs = 10 * 60 * 1000 // 10 minutes
        const cooldownFile = path.join(process.cwd(), '.steam-bot-data', 'rate_limit_cooldown.txt')
        try { fs.writeFileSync(cooldownFile, String(Date.now() + cooldownMs)) } catch(e) {}
        
        if (triedEnvOnce) {
           console.log('[Bot] 💡 Automated login attempt failed. Resetting flag to allow manual entry next attempt.')
           console.log('[Bot] 💡 If the code in .env is incorrect, please update or remove it.')
           triedEnvOnce = false;
        }

        console.log('[Bot] ⏳ Steam rate limit hit. Saved cooldown — will auto-retry in 10 minutes.')
        console.log('[Bot] 💡 Do NOT restart the server. The bot will reconnect automatically.')
        botInitPromise = null
        setTimeout(() => {
          try { unlinkSync(cooldownFile) } catch(e) {}
          console.log('[Bot] 🔄 Retrying Steam login after rate limit cooldown...')
          initSteamBot().catch(e => console.error('[Bot] Retry failed:', e.message))
        }, cooldownMs)
        resolve()
      } else {
        botInitPromise = null
        resolve() // Don't reject — let server start without bot
      }
    })

    csgo.on('connectedToGC', () => {
      console.log('[Bot] ✅ Connected to CS2 GC — stabilizing...')
      botReady = true
      
      // PERIODIC HANDSHAKE (KEEP-ALIVE)
      // Sending a simple hello every 5 mins to prevent GC timeout
      setInterval(() => {
          if (botReady && csgo.haveGCSession) {
             try {
                // @ts-ignore
                csgo._send(require('globaloffensive/language.js').Hello, require('globaloffensive/protobufs/generated/_load.js').CMsgClientHello, {});
                console.log('[Bot] 💓 Periodic heart-beat sent to GC.');
             } catch(e) {}
          }
      }, 300000);

      // --- Map Rank Integration Support ---
      const Language = require('globaloffensive/language.js');
      const Protos = require('globaloffensive/protobufs/generated/_load.js');
      
      const RANK_MAP_ID_TO_NAME: Record<number, string> = {
        6: 'de_mirage',
        7: 'de_inferno',
        8: 'de_dust2',
        9: 'de_nuke',
        10: 'de_ancient',
        11: 'de_vertigo',
        12: 'de_anubis'
      };

      // Ensure GC message ID 9194 (ClientGCRankUpdate) is decoded
      const RANK_UPDATE_ID = Language.ClientGCRankUpdate || 9194;
      if (!csgo._handlers[RANK_UPDATE_ID]) {
        csgo._handlers[RANK_UPDATE_ID] = function(body: any) {
          try {
            let data;
            // Check if globaloffensive already decoded the packet, otherwise decode standard buffer
            if (Buffer.isBuffer(body) || body instanceof Uint8Array) {
               const proto = Protos.CMsgGCCStrike15_v2_ClientGCRankUpdate.decode(body);
               data = Protos.CMsgGCCStrike15_v2_ClientGCRankUpdate.toObject(proto, { defaults: true });
            } else if (typeof body === 'object') {
               data = body;
            } else {
               console.warn(`[BotRank] ⚠️ Unknown payload format for rank update.`);
               return;
            }
            this.emit('playerRankingInfo', data);
          } catch (e) {}
        };
      }

      // Listen for ranking events
      csgo.on('playerRankingInfo', async (data: any) => {
        const rankings = data.rankings || data.per_map_rank;
        if (!rankings || !data.account_id) return;
        const sid64 = new SteamID(`[U:1:${data.account_id}]`).getSteamID64();
        console.log(`[BotRank] 📡 Received real-time ranking update for ${sid64}`);

        const steamId = (BigInt(data.account_id) + 76561197960265728n).toString();
        
        try {
          const { default: supabase } = await import('./supabase');
          for (const r of rankings) {
            const mapName = RANK_MAP_ID_TO_NAME[r.rank_type_id];
            if (!mapName) continue;

            const rank = r.rank_id || r.rank_new || 0;
            if (rank <= 0) continue;

            await supabase.from('competitive_map_ranks').upsert({
              steam_id: steamId,
              map_id: r.rank_type_id, // rank_type_id is the map 6, 7, 8 etc
              rank_id: rank,
              wins: r.wins || 0,
              updated_at: new Date().toISOString()
            }, { onConflict: 'steam_id,map_id' });
            
            console.log(`[Bot] 📊 CAPTURED: Map ID ${r.rank_type_id} rank ${rank} for ${steamId}`);
          }
        } catch (e) {
          console.warn('[BotRank] ⚠️ Failed to save ranking:', e);
        }
      });

      // --- REAL-TIME MATCH LISTENER (LEETIFY MODE) ---
      csgo.on('matchList', async (matches: any[]) => {
        if (!matches || matches.length === 0) return;
        
        console.log(`[Bot-Radar] 📡 Detected ${matches.length} matches in the stream!`);
        const { default: supabase } = await import('./supabase');

        for (const m of matches) {
           try {
              const info = {
                matchId: BigInt(m.matchid || 0),
                reservationId: BigInt(m.outcomeid || m.reservationid || 0),
                tvPort: Number(m.token || m.tv_port || 0)
              };

              if (info.matchId > 0n && info.reservationId > 0n && info.tvPort > 0) {
                const sc = encodeMatch(info);
                if (!sc) continue;

                const { data: exists } = await supabase.from('user_share_codes').select('share_code').eq('share_code', sc).maybeSingle();
                if (exists) continue;

                const incidentAccountIds = (m.roundstatsall?.[m.roundstatsall.length - 1]?.reservation?.account_ids || []).map((id: number) => 
                  (BigInt(id) + 76561197960265728n).toString()
                );

                if (incidentAccountIds.length > 0) {
                   const { data: trackedPlayers } = await supabase.from('players').select('steam_id').in('steam_id', incidentAccountIds);
                   
                   for (const tp of (trackedPlayers || [])) {
                      console.log(`[Bot-Radar] 🎯 CAPTURED NEW MATCH for ${tp.steam_id}: ${sc}`);
                      await supabase.from('user_share_codes').upsert({
                         steam_id: tp.steam_id,
                         share_code: sc,
                         match_id: info.matchId.toString(),
                         outcome_id: info.reservationId.toString(),
                         token: info.tvPort.toString(),
                         processed: false
                      }, { onConflict: 'share_code' });

                      const { queueMatchAnalysis } = await import('./matchQueue');
                      await queueMatchAnalysis(sc, tp.steam_id);
                   }
                }
              }
           } catch (e) {}
        }
      });

      botReady = true;
      resolve();
    });

    setTimeout(() => {
      if (!botReady) {
        closeGuardPrompt()
        botInitPromise = null
        reject(new Error('GC Timeout (Took too long to login or enter Steam Guard code)'))
      }
    }, 300000) // Increased to 5 minutes so users have time to input Steam Guard codes
  })

  return botInitPromise
}

/**
 * Request recent match history from GC for a specific user.
 * This is used to "seed" the crawler when no share codes are known.
 */
export async function requestUserMatchHistory(steamId: string, authCode: string = ''): Promise<string[]> {
  if (!botReady || !csgo) return [];
  
  const sid = new SteamID(steamId);
  if (!sid.isValid()) return [];

  console.log(`[Bot] 📡 Seeding match history via GC for ${steamId}... (${authCode ? 'AUTH_KEY_ACTIVE' : 'FRIEND_MODE'})`);

  return new Promise((resolve) => {
    const handler = (matches: any[]) => {
      console.log(`[Bot:Debug] RAW MatchList received from GC for ${steamId}: ${matches?.length || 0} matches.`);
      if (matches && matches.length > 0) {
        console.log(`[Bot:Debug] First match sample:`, JSON.stringify(matches[0]).substring(0, 500));
      }
      
      clearTimeout(timeout);
      csgo.removeListener('matchList', handler);

      if (!matches || matches.length === 0) {
        console.warn(`[Bot] ⚠️ No matches returned from GC for ${steamId}`);
        return resolve([]);
      }

      const codes: string[] = [];
      matches.forEach(m => {
        try {
          const info = {
            matchId: BigInt(m.matchid || 0),
            reservationId: BigInt(m.outcomeid || m.reservationid || 0),
            tvPort: Number(m.token || m.tv_port || 0)
          };
          if (info.matchId > 0n && info.reservationId > 0n && info.tvPort > 0) {
            const sc = encodeMatch(info);
            if (sc) codes.push(sc);
          }
        } catch (e) {}
      });

      console.log(`[Bot] 🕵️ Successfully seeded ${codes.length} codes from GC for ${steamId}`);
      resolve(codes);
    };

    const timeout = setTimeout(() => {
      console.warn(`[Bot] ⌛ GC seed timeout for ${steamId} (Usually means GC ignored request)`);
      csgo.removeListener('matchList', handler);
      resolve([]);
    }, 60000);

    csgo.once('matchList', handler);
    

    // Force GC session refresher to improve response rates
    if (csgo.haveGCSession) {
       console.log(`[Bot] 🕵️ Bot GC session detected. Delivering request to Valve...`);
    } else {
       console.warn(`[Bot] ⚠️ No active GC session for ${steamId}. Attempting boot-up...`);
       // @ts-ignore
       if (csgo._send) {
          try {
             csgo._send(require('globaloffensive/language.js').Hello, require('globaloffensive/protobufs/generated/_load.js').CMsgClientHello, {});
          } catch(e) {}
       }
    }

    const rel = client.myFriends[sid.getSteamID64()];
    console.log(`[Bot] 🕵️ Current relationship with ${steamId}: ${rel}`);

    if (rel === SteamUser.EFriendRelationship.Friend) {
        console.log(`[Bot] 🤝 Requesting via Friendship (v2): ${steamId}`);
        csgo.requestRecentGames(steamId); 
    } else if (authCode && authCode.length > 5) {
        console.log(`[Bot] 🕵️ Requesting with AuthKey (v2): ${steamId}`);
        csgo.requestRecentGames(steamId, { accountid: sid.accountid, steamidkey: authCode });
    } else {
        console.log(`[Bot] 📬 Bot is not friends with ${steamId}. Sending friend request to enable GC sync...`);
        client.addFriend(sid);
        console.log(`[Bot] 📬 Friend request sent to ${sid.getSteamID64()}. User MUST accept for bot sync to work.`);
        
        // Fallback try with authCode even if not friends (might work if public code)
        if (authCode && authCode.length > 5) {
           csgo.requestRecentGames(steamId, { accountid: sid.accountid, steamidkey: authCode });
        }
    }

    // Global listener for ALL matchList packets to ensure we catch it
    const globalHandler = (matches: any[]) => {
       if (!matches || matches.length === 0) return;
       const isTarget = matches.some(m => {
          const ids = (m.roundstatsall?.[m.roundstatsall.length - 1]?.reservation?.account_ids || []);
          return ids.includes(sid.accountid);
       });
       
       if (isTarget) {
          console.log(`[Bot] ✅ Target match history received via global stream.`);
          csgo.removeListener('matchList', handler);
          csgo.removeListener('matchList', globalHandler);
          handler(matches);
       }
    };
    
    // Stabilize listeners
    csgo.setMaxListeners(20);
    csgo.removeAllListeners('matchList'); 
    
    csgo.on('matchList', globalHandler);
    csgo.once('matchList', handler);
  });
}

/**
 * High-level wrapper for MatchCrawler to find the first seed code.
 */
export async function bootstrapPlayerFromBot(steamId: string, authCode: string): Promise<string | null> {
   if (!botReady) {
      const ok = await waitForBot(30000);
      if (!ok) return null;
   }
   const codes = await requestUserMatchHistory(steamId);
   return codes[0] || null;
}

export async function getDemoInfo(shareCode: string): Promise<DemoInfo | null> {
  if (!botReady || !csgo) {
    console.error('[Bot] Not ready')
    return null
  }

  if (!shareCode.toUpperCase().startsWith('CSGO-')) {
    console.error(`[Bot] ❌ Invalid share code format: ${shareCode}`)
    return null
  }

  return new Promise(async (resolve) => {
    try {
      const decoded = decodeMatchShareCode(shareCode)
      const matchIdStr = decoded.matchId.toString()
      console.log(`[Bot] 📡 Queueing request for matchId=${matchIdStr}`)

      // Linearization: Always wait at least 7.5s between GC metadata requests to avoid Valve ignoring us
      const LAST_GC_REQ_TIME = (global as any)._LAST_GC_REQ_TIME || 0;
      const now = Date.now();
      const diff = now - LAST_GC_REQ_TIME;
      if (diff < 7500) {
        const wait = 7500 - diff;
        console.log(`[Bot] ⏳ Throttling GC request for ${wait}ms...`);
        await new Promise(r => setTimeout(r, wait));
      }
      (global as any)._LAST_GC_REQ_TIME = Date.now();

      // Use internal _send because the library's requestGame has a strict check that prevents requestType
      const Language = require('globaloffensive/language.js');
      const Protos = require('globaloffensive/protobufs/generated/_load.js');
      
      // Patch the encoder TEMPORARILY to support request_type (field id 4)
      const ProtoClass = Protos.CMsgGCCStrike15_v2_MatchListRequestFullGameInfo;
      const originalEncode = ProtoClass.encode;
      
      ProtoClass.encode = function(message: any, writer: any) {
        const w = originalEncode.call(this, message, writer);
        if (message.request_type !== undefined) {
          w.uint32(32).uint32(message.request_type); // Field 4, wire type 0
        }
        return w;
      };

      try {
        csgo._send(Language.MatchListRequestFullGameInfo, ProtoClass, {
          matchid: matchIdStr,
          outcomeid: decoded.reservationId.toString(),
          token: decoded.tvPort.toString(),
          request_type: 3
        });
      } finally {
        // Restore original encode immediately after use to prevent leaking into other requests
        ProtoClass.encode = originalEncode;
      }


      const timeout = setTimeout(() => {
        console.warn(`[Bot] Timeout for ${shareCode}`)
        csgo.removeListener('matchList', handler)
        resolve(null)
      }, 120000)

      async function handler(matches: any[]) {
        const match = matches?.find(m => m.matchid?.toString() === matchIdStr)
        if (match) {
          csgo.removeListener('matchList', handler)
          clearTimeout(timeout)
          
          // DEBUG: Remove file writing to prevent Vite reloads
          // fs.writeFileSync(path.join(process.cwd(), 'debug_gc_match.json'), JSON.stringify(match, (key, value) =>
          //   typeof value === 'bigint' ? value.toString() : value, 2));

          console.log(`[Bot] FULL MATCH info received for ${matchIdStr}`)
          if (match.roundstats_legacy) {
            console.log(`[Bot] roundstats_legacy info:`, JSON.stringify(match.roundstats_legacy, null, 2));
          }

          const rounds = match.roundstatsall || []
          const lastRound = rounds[rounds.length - 1]

          if (!lastRound?.map) {
            console.warn(`[Bot] No demo URL in response for ${matchIdStr}`)
            return resolve(null)
          }

          const demoUrl = lastRound?.map || ''
          const rawScores = match.team_scores || lastRound?.team_scores || lastRound?.teamScores || match.roundstats_legacy?.team_scores || []
          const scoreTeam1 = Number(rawScores[0] || 0)
          const scoreTeam2 = Number(rawScores[1] || 0)
          
          const mapName = match.watchablematchinfo?.map || demoUrl.match(/de_[a-z0-9_]+/)?.[0] || 'unknown'

          // --- Game Mode Accurate Identification ---
          const gameTypeRaw = lastRound.reservation?.game_type || 0
          const reservationAccountIds = lastRound.reservation?.account_ids || []
          const numPlayers = Math.max((match.player_stats || []).length, reservationAccountIds.length)
          let gameMode = 'competitive'

          // 1. Check Reservation Rankings (GC source of truth)
          const searchIn = match.last_round || lastRound; 
          if (searchIn?.reservation?.rankings) {
             for (const r of searchIn.reservation.rankings) {
                if (r.rank_type_id === 11) { gameMode = 'premier'; break; }
                if (r.rank_type_id === 7) { gameMode = 'wingman'; break; }
                if (r.rank_type_id === 6) { gameMode = 'competitive'; break; }
             }
          }

          // 2. Bitwise Fallbacks (CS2 bitmasks)
          if (gameMode === 'competitive') {
             if ((gameTypeRaw & 512) !== 0) gameMode = 'premier'
             else if ((gameTypeRaw & 16) !== 0 || numPlayers <= 4) gameMode = 'wingman'
          }

          console.log(`[Bot] ID_ACCURACY: type=${gameTypeRaw} players=${numPlayers} mode=${gameMode}`)
          console.log(`[Bot] ✅ GC Stats Capture: ${scoreTeam1}-${scoreTeam2} [${gameMode.toUpperCase()}]`)

          // Extract Premier ratings for ALL 10 players
          const premierRatings: Record<string, number> = {}
          const playerStats = match.player_stats || []
          
          // 1. Try extracting from player_stats
          playerStats.forEach((ps: any, index: number) => {
            const accountId = ps.accountid
            const rank = Number(ps.rank || ps.premier_rating || 0)
            if (accountId && rank > 0) {
              const sid = (BigInt(accountId) + 76561197960265728n).toString()
              if (rank > 100) {
                premierRatings[sid] = rank
                gameMode = 'premier' // Correctly identify Premier from player_stats if rank > 100
              }
            }
          })
          
          // 2. Try extracting from RICH rankings in reservation (Best for CS2)
          const lastRound_ = lastRound.reservation?.rankings?.length ? lastRound : match.last_round; // Renamed to avoid conflict with existing 'lastRound'
          if (lastRound_ && lastRound_.reservation && Array.isArray(lastRound_.reservation.rankings)) {
            console.log(`[Bot] GC-PROBE: Found ${lastRound_.reservation.rankings.length} rankings in reservation for match ${matchIdStr}`);
            for (const r of lastRound_.reservation.rankings) {
              if (r.account_id) {
                const sid = (BigInt(r.account_id) + 76561197960265728n).toString();
                const type = r.rank_type_id || 0;
                const value = r.rank_id || 0;
                
                console.log(`[Bot] GC-DETAIL: Player ${sid} type=${type} value=${value}`);
                
                // Track ALL valid rankings found. Type 11 is Premier, Type 6 is Comp, Type 7 is Wingman.
                // In CS2, type 6 rankings are the MAP-SPECIFIC ranks.
                if (value > 0) {
                   if (type === 11) premierRatings[sid] = value;
                   if (type === 11) gameMode = 'premier';
                   else if (type === 7) gameMode = 'wingman';
                   else if (type === 6) {
                      if (gameMode !== 'premier') gameMode = 'competitive';
                      // PROACTIVE PERSISTENCE for MAP RANKS
                      try {
                         const { default: supabase } = await import('./supabase');
                         await supabase.from('competitive_map_ranks').upsert({
                            steam_id: sid,
                            map_id: type, // This is the map ID from the ranking!
                            rank_id: value,
                            updated_at: new Date().toISOString()
                         }, { onConflict: 'steam_id,map_id' });
                         console.log(`[Bot] 🕵️ HISTORIC MAP RANK saved for ${sid}: ${type} -> ${value}`);
                      } catch (e) {}
                   }
                }
              }
            }
            console.log(`[Bot] Rankings check: Final mode is ${gameMode}`)
          }
          
          if (Object.keys(premierRatings).length > 0) {
            console.log(`[Bot] 📊 Captured Premier ratings for ${Object.keys(premierRatings).length} players in match ${matchIdStr}`)
          }

          console.log(`[Bot] ✅ Found Demo: ${mapName} ${scoreTeam1}-${scoreTeam2} (Ratings: ${Object.keys(premierRatings).length})`)
          return resolve({
            demoUrl,
            matchId: matchIdStr,
            map: mapName,
            playedAt: new Date((match.matchtime || 0) * 1000), 
            scoreTeam1,
            scoreTeam2,
            premierRatings,
            gameMode
          })
        }
      }

      csgo.on('matchList', handler)
    } catch (e: any) {
      console.error('[Bot] Error:', e.message)
      resolve(null)
    }
  })
}

export interface MapRank {
  mapId: number;
  rankId: number;
  wins?: number;
}

export interface PlayerRanks {
  ratings: {
    [type: number]: {
      rating: number;
      worldRank: number;
      perMapRanks?: MapRank[];
    };
  };
  medals?: number[];
  commends?: any;
}

/**
 * Fetch Live Rankings for a player
 * Uses requestPlayersProfile to get data directly from CS2 GC
 */
export async function getPlayerRating(steamId64: string): Promise<PlayerRanks | null> {
  if (!botReady || !csgo) {
    console.log('[Bot] ❌ Bot not ready for rating fetch');
    return null;
  }

  return new Promise((resolve) => {
    let resolved = false;

    const timeout = setTimeout(() => {
      if (!resolved) {
        console.log(`[Bot] ⏳ Timeout fetching rating for ${steamId64} (GC usually ignores non-friends)`);
        resolved = true;
        resolve(null);
      }
    }, 8000);

    try {
      const sid = new SteamID(steamId64)
      csgo.requestPlayersProfile(sid, async (data: any) => {
        if (resolved) return;
        
        console.log(`[Bot] 📡 Received Profile Data for ${steamId64}`);
        
        const ranks: Record<number, any> = {};
        const medals = data?.display_items_defidx || [];
        const commends = data?.player_commendation || {};

        if (data?.rankings && Array.isArray(data.rankings)) {
          // --- DEBUG: VER O QUE A VALVE ENVIA ---
          console.log(`[GC-BOT] 🔍 RAW rankings for ${steamId64}:`, JSON.stringify(data.rankings, null, 2));

          const CS2_MAPS: Record<number, string> = {
            1: 'de_mirage', 2: 'de_inferno', 3: 'de_overpass', 4: 'de_vertigo',
            5: 'de_ancient', 6: 'de_nuke', 7: 'de_anubis', 8: 'de_dust2', 9: 'de_office'
          };

          for (const r of data.rankings) {
            const type = r.rank_type_id || 0;
            if (type <= 0) continue;

            const perMapRanks: MapRank[] = [];
            if (r.per_map_rank && Array.isArray(r.per_map_rank)) {
              for (const m of r.per_map_rank) {
                 const mapName = CS2_MAPS[m.map_id] || `map_${m.map_id}`;
                 perMapRanks.push({
                   mapId: m.map_id,
                   rankId: m.rank_id,
                   wins: m.wins
                 });

                  // PERSISTÊNCIA: Se for competitivo (tipo 6), guarda cada mapa na BD
                  if (type === 6 && m.rank_id > 0) {
                    try {
                       const { default: supabase } = await import('./supabase');
                       await supabase.from('competitive_map_ranks').upsert({
                         steam_id: steamId64,
                         map_id: m.map_id,
                         rank_id: m.rank_id,
                         wins: m.wins || 0,
                         updated_at: new Date().toISOString()
                       }, { onConflict: 'steam_id,map_id' });
                    } catch (e) {}
                  }
               }
            }

            ranks[type] = {
              rating: r.rank_id || 0,
              worldRank: r.world_rank || 0,
              perMapRanks: perMapRanks.length > 0 ? perMapRanks : undefined
            };
          }
        }

        if (Object.keys(ranks).length > 0 || medals.length > 0) {
          resolved = true;
          clearTimeout(timeout);
          console.log(`[Bot] ✅ Found ${Object.keys(ranks).length} ranks and ${medals.length} medals for ${steamId64}`);
          
          // PERSIST SOCIAL STATS
          try {
             const { default: supabase } = await import('./supabase');
             await supabase.from('player_social_stats').upsert({
                steam_id: steamId64,
                commends_friendly: commends.commendation_friendly || 0,
                commends_teacher: commends.commendation_teacher || 0,
                commends_leader: commends.commendation_leader || 0,
                updated_at: new Date().toISOString()
             }, { onConflict: 'steam_id' });
          } catch (e) {}

          resolve({ ratings: ranks, medals, commends });
        } else {
          resolved = true;
          clearTimeout(timeout);
          console.log(`[Bot] ℹ️ Profile fetched but no data found for ${steamId64}`);
          resolve(null);
        }
      });
    } catch (e: any) {
      console.error(`[Bot] ❌ Error in requestPlayersProfile:`, e.message);
      if (!resolved) {
        resolved = true;
        clearTimeout(timeout);
        resolve(null);
      }
    }
  });
}

export function parseReplayUrl(value: string | URL): URL {
  const url = new URL(value)
  // Some Valve replay hosts only serve the original HTTP link from the GC.
  if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password ||
      !/^replay[0-9]+[.]valve[.]net$/.test(url.hostname)) {
    throw new Error('Replay origin is not allowed')
  }
  return url
}

function limitBytes(max: number): Transform {
  let total = 0
  return new Transform({
    transform(chunk, _encoding, done) {
      total += chunk.length
      if (total > max) return done(new Error('Replay exceeds size limit'))
      done(null, chunk)
    }
  })
}

async function* replayChunks(response: Response, url: URL, signal: AbortSignal) {
  const lengthHeader = response.headers.get('content-length')
  const total = lengthHeader === null ? null : Number(lengthHeader)
  const validator = response.headers.get('etag') || response.headers.get('last-modified')
  const supportsRanges = response.headers.get('accept-ranges') === 'bytes'
  let received = 0
  let resumes = 0

  for (;;) {
    if (!response.body) throw new Error('Replay response has no body')
    const reader = response.body.getReader()
    let interrupted: unknown
    try {
      for (;;) {
        const chunk = await reader.read()
        if (chunk.done) break
        received += chunk.value.byteLength
        if (total !== null && received > total) throw new Error('Replay exceeds its declared length')
        yield chunk.value
      }
    } catch (error) {
      interrupted = error
    } finally {
      await reader.cancel().catch(() => {})
      reader.releaseLock()
    }

    if (total !== null && received === total) return
    if (total === null && !interrupted) return
    if (signal.aborted || !supportsRanges || !validator || total === null ||
        received <= 0 || received >= total || resumes >= 3) {
      throw interrupted || new Error('Replay download ended before its declared length')
    }

    resumes++
    console.warn(`[Download] Resuming ${url.hostname} at byte ${received}/${total} (${resumes}/3)`)
    response = await fetch(url, {
      headers: { Range: `bytes=${received}-`, 'If-Range': validator },
      redirect: 'manual',
      signal,
    })
    const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') || '')
    const sameVersion = (response.headers.get('etag') || response.headers.get('last-modified')) === validator
    if (response.status !== 206 || !range || Number(range[1]) !== received ||
        Number(range[2]) !== total - 1 || Number(range[3]) !== total || !sameVersion) {
      await response.body?.cancel()
      throw new Error('Replay resume response has a mismatched range or version')
    }
  }
}

export async function downloadDemo(demoUrl: string, matchId: string): Promise<string> {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(matchId)) throw new Error('Invalid replay identifier')
  let url = parseReplayUrl(demoUrl)
  const tempDir = path.resolve(process.cwd(), 'temp-demos')
  await fsPromises.mkdir(tempDir, { recursive: true })
  const outputPath = path.join(tempDir, `${matchId}.dem`)
  const partial = path.join(tempDir, `${randomUUID()}.part`)
  const signal = AbortSignal.timeout(300_000)
  try {
    for (let hop = 0; hop <= 3; hop++) {
      const response = await fetch(url, { redirect: 'manual', signal }).catch((error: unknown) => {
        const cause = error instanceof Error ? error.cause as { code?: string } | undefined : undefined
        throw new Error(`Replay connection to ${url.hostname} failed (${cause?.code ?? (error instanceof Error ? error.name : 'unknown')})`, { cause: error })
      })
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel()
        const location = response.headers.get('location')
        if (!location || hop === 3) throw new Error('Invalid replay redirect')
        const destination = parseReplayUrl(new URL(location, url))
        if (url.protocol === 'https:' && destination.protocol !== 'https:') {
          throw new Error('Replay redirect cannot downgrade HTTPS')
        }
        url = destination
        continue
      }
      const maxDownload = 256 * 1024 * 1024
      if (response.status !== 200 || !response.body ||
          Number(response.headers.get('content-length')) > maxDownload) {
        await response.body?.cancel()
        throw new Error(`Replay download rejected (HTTP ${response.status})`)
      }
      const source = Readable.from(replayChunks(response, url, signal), { objectMode: false })
      const file = createWriteStream(partial, { flags: 'wx', mode: 0o600 })
      if (url.pathname.toLowerCase().endsWith('.bz2')) {
        await pipeline(source, limitBytes(maxDownload), unbzip2(), limitBytes(768 * 1024 * 1024), file, { signal })
      } else {
        await pipeline(source, limitBytes(maxDownload), file, { signal })
      }
      if (!(await fsPromises.stat(partial)).size) throw new Error('Empty replay')
      await fsPromises.rename(partial, outputPath)
      return outputPath
    }
    throw new Error('Too many replay redirects')
  } finally {
    await fsPromises.rm(partial, { force: true })
  }
}

export async function disconnectBot(): Promise<void> {
  if (client) {
    client.logOff()
    botReady = false
    console.log('[Bot] Disconnected')
  }
}
