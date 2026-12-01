import { decodeMatchShareCode } from 'csgo-sharecode'
export { decodeMatchShareCode as decodeShareCode }
import supabase from './supabase'

const STEAM_API_KEY = process.env.STEAM_API_KEY!

async function registerDiscoveredCode(steamId: string, shareCode: string, newCodes: string[]): Promise<boolean> {
  if (!shareCode || shareCode.includes('AAAAA-AAAAA')) return false;

  let decoded: ReturnType<typeof decodeMatchShareCode>;
  try { decoded = decodeMatchShareCode(shareCode); } catch { return false; }

  const matchId = decoded?.matchId?.toString();
  const outcomeId = decoded?.reservationId?.toString();
  const token = decoded?.tvPort?.toString();

  if (matchId && outcomeId) {
    const { data: alreadyParsed } = await supabase
      .from('matches')
      .select('id, round_history')
      .eq('match_id', matchId)
      .eq('outcome_id', outcomeId)
      .maybeSingle();

    if (alreadyParsed?.round_history?.rounds?.length || (Array.isArray(alreadyParsed?.round_history) && alreadyParsed.round_history.length)) {
      await supabase.from('user_share_codes').upsert(
        { steam_id: steamId, share_code: shareCode, match_id: matchId, outcome_id: outcomeId, token, processed: true },
        { onConflict: 'share_code' }
      );
      return false;
    }
  }

  const { data: existing } = await supabase
    .from('user_share_codes')
    .select('processed, fail_reason')
    .eq('share_code', shareCode)
    .maybeSingle();

  if (existing?.processed && !existing.fail_reason) return false;

  const { error } = await supabase.from('user_share_codes').upsert(
    { steam_id: steamId, share_code: shareCode, match_id: matchId, outcome_id: outcomeId, token, processed: false, fail_reason: null },
    { onConflict: 'share_code' }
  );
  if (error) throw new Error(`Could not register match code: ${error.code}`);
  if (!newCodes.includes(shareCode)) {
    newCodes.push(shareCode);
  }
  return true;
}

/**
 * Crawls all share codes from Valve API + GC recent match history.
 * Hardened with retry logic for 412/403 errors before revoking auth.
 */
export async function crawlShareCodes(
  steamId: string,
  authCode: string,
  lastKnownCode?: string
): Promise<string[]> {
  const newCodes: string[] = []

  if (!authCode || authCode.trim() === '' || authCode === '0') {
    console.log(`[Crawler] ⏭️ Skipping crawl for ${steamId} — no auth code saved.`)
    return newCodes
  }

  // Always check Steam Bot GC recent match history (up to ~8 recent matches, including matches BEFORE lastKnownCode)
  try {
    const { requestUserMatchHistory, isBotReady } = await import('./demoDownloader');
    if (isBotReady()) {
      const recentGcCodes = await requestUserMatchHistory(steamId, authCode);
      if (recentGcCodes.length > 0) {
        console.log(`[Crawler] 🎮 GC returned ${recentGcCodes.length} recent matches for ${steamId}.`);
        for (const gcCode of recentGcCodes) {
          await registerDiscoveredCode(steamId, gcCode, newCodes);
        }
        if (!lastKnownCode || lastKnownCode.trim() === '' || lastKnownCode === '0') {
          lastKnownCode = recentGcCodes[recentGcCodes.length - 1];
        }
      }
    }
  } catch (e: any) {
    console.warn(`[Crawler] ⚠️ GC recent history check failed:`, e?.message || e);
  }
  
  if (!lastKnownCode || lastKnownCode.trim() === '' || lastKnownCode === '0') {
    console.log(`[Crawler] ⚠️ No seed code in player record for ${steamId}. Checking DB for recent codes...`);
    const { data: recentCode } = await supabase
      .from('user_share_codes')
      .select('share_code')
      .eq('steam_id', steamId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (recentCode?.share_code) {
      console.log(`[Crawler] 📁 Found seed code in DB: ${recentCode.share_code}`);
      lastKnownCode = recentCode.share_code;
    } else {
      console.log(`[Crawler] 🤖 No codes in DB. Attempting bot bootstrap for ${steamId}...`);
      const { bootstrapPlayerFromBot } = await import('./demoDownloader')
      const seedCode = await bootstrapPlayerFromBot(steamId, authCode)
      if (seedCode) {
        console.log(`[Crawler] ✅ Bot found seed code: ${seedCode}`);
        lastKnownCode = seedCode;
      } else {
        console.log(`[Crawler] 🧪 Trying seedless Web API fallback for ${steamId}...`);
        try {
          const fallbackUrl = new URL('https://api.steampowered.com/ICSGOPlayers_730/GetNextMatchSharingCode/v1');
          fallbackUrl.searchParams.set('key', STEAM_API_KEY);
          fallbackUrl.searchParams.set('steamid', steamId);
          fallbackUrl.searchParams.set('steamidkey', authCode);
          const fRes = await fetch(fallbackUrl.toString());
          if (fRes.ok) {
            const fData = await fRes.json();
            const fCode = fData?.result?.nextcode;
            if (fCode && fCode !== 'n/a' && fCode !== '0') {
               console.log(`[Crawler] 🌟 Seedless fallback success: ${fCode}`);
               lastKnownCode = fCode;
            }
          }
        } catch (e) {}

        if (!lastKnownCode) {
          console.error(`[Crawler] ❌ Bot failed to find a seed code for ${steamId}. Historical crawl is impossible without a starting point.`);
          return newCodes;
        }
      }
    }
  }

  let currentCode = lastKnownCode
  let latestUsableCode = currentCode
  let attempts = 0
  const MAX_ATTEMPTS = 2500
  const seen = new Set<string>()

  // Valve returns matches after knowncode. Register the seed as well.
  await registerDiscoveredCode(steamId, currentCode, newCodes)

  while (attempts < MAX_ATTEMPTS && !seen.has(currentCode)) {
    seen.add(currentCode)
    attempts++
    await new Promise(r => setTimeout(r, 1200)) // Safety delay

    const url = new URL('https://api.steampowered.com/ICSGOPlayers_730/GetNextMatchSharingCode/v1')
    url.searchParams.set('key', STEAM_API_KEY);
    url.searchParams.set('steamid', steamId);
    url.searchParams.set('steamidkey', authCode);
    url.searchParams.set('knowncode', currentCode);

    let res: Response;
    try {
      res = await fetch(url.toString())
    } catch (e) {
      console.error(`[Crawler] Fetch error for ${steamId}: ${e instanceof Error ? e.message : String(e)}`);
      break;
    }

    // --- ENHANCED AUTH RETRY LOGIC ---
    if (res.status === 412 || res.status === 403) {
      const { data: player } = await supabase.from('players').select('auth_retry_count').eq('steam_id', steamId).maybeSingle();
      const currentRetry = (player?.auth_retry_count || 0) + 1;
      
      console.warn(`[Crawler] ⚠️ Web API Auth failure (${res.status}) for ${steamId}. Attempting GC Bypass...`);
      
      const { requestUserMatchHistory, isBotReady } = await import('./demoDownloader');
      if (isBotReady()) {
         const liveCodes = await requestUserMatchHistory(steamId, authCode);
         if (liveCodes.length > 0) {
            console.log(`[Crawler] ✅ GC Bypass SUCCESS for ${steamId}. Found ${liveCodes.length} codes.`);
            for (const sc of liveCodes) {
               const { data: exists } = await supabase.from('user_share_codes').select('share_code').eq('share_code', sc).maybeSingle();
               if (!exists) {
                  const decoded = decodeMatchShareCode(sc);
                  await supabase.from('user_share_codes').upsert({ steam_id: steamId, share_code: sc, match_id: decoded.matchId.toString(), outcome_id: decoded.reservationId.toString(), token: decoded.tvPort.toString(), processed: false }, { onConflict: 'share_code' });
                  newCodes.unshift(sc);
               }
            }
            break; // Successfully bypassed via GC
         }
      }

      console.warn(`[Crawler] 💡 Tip: Ensure you have added the Bot as friend and your Steam 'Game Details' are Public/FriendsOnly.`);
      if (currentRetry >= 3) {
        console.error(`[Crawler] 💥 Auth permanently revoked for ${steamId}. Please generate a new code and ensure Bot friendship.`);
        await supabase.from('players').update({ auth_code_valid: false, auth_retry_count: 0 }).eq('steam_id', steamId);
      } else {
        await supabase.from('players').update({ auth_retry_count: currentRetry }).eq('steam_id', steamId);
      }
      break;
    }

    // Success! Reset retry count
    await supabase.from('players').update({ auth_retry_count: 0 }).eq('steam_id', steamId);

    if (res.status === 429) {
       console.warn(`[Crawler] ⏳ Rate limited by Valve. Waiting 60s...`);
       await new Promise(r => setTimeout(r, 60000));
       continue;
    }

    if (!res.ok) {
       console.warn(`[Crawler] 🛑 API returned non-OK status: ${res.status}`);
       break;
    }

    const data = await res.json()
    const nextCode: string = data?.result?.nextcode

    if (!nextCode || nextCode === 'n/a' || nextCode === '0' || (currentCode && nextCode === currentCode)) {
      console.log(`[Crawler] 🏁 Reached end of history for ${steamId} at match ${currentCode}`);
      break;
    }

    await registerDiscoveredCode(steamId, nextCode, newCodes);
    if (!nextCode.includes('AAAAA-AAAAA')) latestUsableCode = nextCode;
    currentCode = nextCode;
  }

  if (latestUsableCode !== lastKnownCode) {
    const { error } = await supabase.from('players').update({ latest_match_id: latestUsableCode })
      .eq('steam_id', steamId).eq('latest_match_id', lastKnownCode);
    if (error) console.warn('[Crawler] Could not save match cursor:', error.code);
  }

  return newCodes
}

export async function markCodeProcessed(shareCode: string, failReason?: string): Promise<void> {
  await supabase.from('user_share_codes').update({ 
    processed: true, 
    processed_at: new Date().toISOString(),
    fail_reason: failReason || null
  }).eq('share_code', shareCode)
}