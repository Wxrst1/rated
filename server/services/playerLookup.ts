import { MAP_ID_TO_NAME } from '../profile/rankDetails';
import { getSkinPrices } from './skinPrices';
import type { DatabaseClient } from '../types';
interface PlayerLookupDependencies {
    supabase: DatabaseClient;
    STEAM_API_KEY?: string;
    getPlayerRating: typeof import('../../lib/demoDownloader').getPlayerRating;
}
export function createPlayerLookup({ supabase, STEAM_API_KEY, getPlayerRating }: PlayerLookupDependencies) {
    async function resolveVanityName(vanityName: string) {
        if (!STEAM_API_KEY)
            return null;
        try {
            const response = await fetch(`https://api.steampowered.com/ISteamUser/ResolveVanityURL/v0001/?key=${encodeURIComponent(STEAM_API_KEY)}&vanityurl=${encodeURIComponent(vanityName)}`);
            const data: any = await response.json();
            return data?.response?.steamid || null;
        }
        catch (error) {
            console.error("Steam Resolve API Error:", error);
            return null;
        }
    }
    // --- Advanced Data Fetching ---
    async function fetchSteamMatches(steamId: string, authCode: string) {
        if (!STEAM_API_KEY || !authCode)
            return [];
        try {
            const url = `https://api.steampowered.com/ICSGOPlayers_730/GetMatchHistory/v1?key=${encodeURIComponent(STEAM_API_KEY)}&steamid=${encodeURIComponent(steamId)}&steamidkey=${encodeURIComponent(authCode)}`;
            const response = await fetch(url);
            if (!response.ok)
                return [];
            const data: any = await response.json();
            const matches = data?.result?.matches || [];
            return matches.map((m: any) => ({
                id: m.matchid,
                time: m.matchtime,
                map: "Official Match",
                score: `${m.score || 0}:${m.round - (m.score || 0)}`,
                result: (m.score > m.round / 2) ? 'WIN' : 'LOSS',
                kd: 1.0, // Base value since Steam v1 doesn't have kills/deaths directly
                type: 'OFFICIAL'
            }));
        }
        catch (error) {
            console.error("Steam Match History Error:", error);
            return [];
        }
    }
    const faceitProfileCache = new Map<string, { value: any; expiresAt: number }>();
    const faceitMatchStatsCache = new Map<string, { value: any; expiresAt: number }>();
    const FACEIT_PROFILE_TTL_MS = 5 * 60_000;
    const FACEIT_MATCH_STATS_TTL_MS = 6 * 60 * 60_000;

    async function fetchFaceitStats(steamId: string) {
        try {
            const apiKey = process.env.FACEIT_API_KEY?.trim();
            if (!apiKey)
                return null;
            const cachedProfile = faceitProfileCache.get(steamId);
            if (cachedProfile && cachedProfile.expiresAt > Date.now()) {
                return cachedProfile.value;
            }
            // Mapping via game_player_id
            const playerRes = await fetch(`https://open.faceit.com/data/v4/players?game=cs2&game_player_id=${encodeURIComponent(steamId)}`, {
                headers: { 'Authorization': `Bearer ${apiKey}` },
                signal: AbortSignal.timeout(4000),
            });
            if (!playerRes.ok) {
                faceitProfileCache.set(steamId, { value: null, expiresAt: Date.now() + 60_000 });
                return null;
            }
            const playerData: any = await playerRes.json();
            const playerId = typeof playerData.player_id === 'string' ? playerData.player_id : '';
            if (!playerId)
                return null;
            // Fetch competitive stats + recent CS2 match history in parallel
            const [statsRes, historyRes] = await Promise.all([
                fetch(`https://open.faceit.com/data/v4/players/${encodeURIComponent(playerId)}/stats/cs2`, {
                    headers: { 'Authorization': `Bearer ${apiKey}` },
                    signal: AbortSignal.timeout(4000),
                }),
                fetch(`https://open.faceit.com/data/v4/players/${encodeURIComponent(playerId)}/history?game=cs2&limit=12`, {
                    headers: { 'Authorization': `Bearer ${apiKey}` },
                    signal: AbortSignal.timeout(4000),
                }),
            ]);
            const statsData: any = statsRes.ok ? await statsRes.json() : null;
            const historyData: any = historyRes.ok ? await historyRes.json() : null;
            const historyItems: any[] = Array.isArray(historyData?.items) ? historyData.items : [];

            const faceitMatches = (await Promise.all(
                historyItems.map(async (item: any) => {
                    const matchId = item?.match_id;
                    if (!matchId) return null;
                    try {
                        const cachedMatch = faceitMatchStatsCache.get(matchId);
                        let mStats: any = cachedMatch && cachedMatch.expiresAt > Date.now() ? cachedMatch.value : undefined;
                        if (mStats === undefined) {
                            const mRes = await fetch(`https://open.faceit.com/data/v4/matches/${encodeURIComponent(matchId)}/stats`, {
                                headers: { 'Authorization': `Bearer ${apiKey}` },
                                signal: AbortSignal.timeout(4000),
                            });
                            mStats = mRes.ok ? await mRes.json() : null;
                            if (mStats) {
                                faceitMatchStatsCache.set(matchId, { value: mStats, expiresAt: Date.now() + FACEIT_MATCH_STATS_TTL_MS });
                                if (faceitMatchStatsCache.size > 500) {
                                    const firstKey = faceitMatchStatsCache.keys().next().value;
                                    if (firstKey) faceitMatchStatsCache.delete(firstKey);
                                }
                            }
                        }
                        const round0 = mStats?.rounds?.[0];
                        const allFaceitPlayers = (round0?.teams || []).flatMap((t: any) => t.players || []);
                        const myStats = allFaceitPlayers.find((p: any) => p.player_id === playerId)?.player_stats;

                        const inFaction1 = item?.teams?.faction1?.players?.some((p: any) => p.player_id === playerId);
                        const inFaction2 = item?.teams?.faction2?.players?.some((p: any) => p.player_id === playerId);
                        const myFaction = inFaction1 ? 'faction1' : inFaction2 ? 'faction2' : null;
                        const oppFaction = myFaction === 'faction1' ? 'faction2' : 'faction1';
                        const winner = item?.results?.winner;
                        const result = myFaction && winner
                            ? (winner === myFaction ? 'WIN' : 'LOSS')
                            : (myStats?.Result === '1' ? 'WIN' : myStats?.Result === '0' ? 'LOSS' : 'TIE');

                        const rawScore = item?.results?.score || {};
                        const myScore = myFaction && rawScore[myFaction] != null ? Number(rawScore[myFaction]) : null;
                        const oppScore = myFaction && rawScore[oppFaction] != null ? Number(rawScore[oppFaction]) : null;
                        const score = myScore != null && oppScore != null
                            ? `${myScore}–${oppScore}`
                            : (round0?.round_stats?.Score ? String(round0.round_stats.Score).replace(/\s*\/\s*/, '–') : '—');

                        const kills = Number(myStats?.Kills || 0);
                        const deaths = Number(myStats?.Deaths || 0);
                        const assists = Number(myStats?.Assists || 0);
                        const adr = Number(myStats?.ADR || 0);
                        const kr = Number(myStats?.['K/R Ratio'] || 0);
                        const kd = Number(myStats?.['K/D Ratio'] || (deaths > 0 ? kills / deaths : kills));
                        const hsPercent = Number(myStats?.['Headshots %'] || 0);
                        const estRating = kr > 0 || adr > 0
                            ? Math.round(((kr * 0.65 + (adr / 85) * 0.35)) * 100) / 100
                            : 0;

                        return {
                            id: matchId,
                            matchId,
                            shareCode: matchId,
                            map: round0?.round_stats?.Map || item?.voting?.map?.pick?.[0] || 'Unknown',
                            gameMode: 'faceit',
                            time: Number(item.finished_at || item.started_at || 0),
                            result,
                            score,
                            kills,
                            deaths,
                            assists,
                            adr,
                            kd,
                            rating: estRating,
                            hsPercent,
                            hs: `${Math.round(hsPercent)}%`,
                            firstKills: Number(myStats?.['First Kills'] || 0),
                            multiKills: {
                                k3: Number(myStats?.['Triple Kills'] || 0),
                                k4: Number(myStats?.['Quadro Kills'] || 0),
                                k5: Number(myStats?.['Penta Kills'] || 0),
                            },
                            clutches: {
                                v1: Number(myStats?.['1v1Wins'] || 0),
                                v2: Number(myStats?.['1v2Wins'] || 0),
                                v3: 0,
                                v4: 0,
                                v5: 0,
                            },
                            utilityStats: myStats ? {
                                utilityDamage: Number(myStats['Utility Damage'] || 0),
                                enemiesFlashed: Number(myStats['Enemies Flashed'] || 0),
                                flashDuration: 0,
                            } : null,
                            faceitElo: playerData.games?.cs2?.faceit_elo || 0,
                            faceitLevel: playerData.games?.cs2?.skill_level || 1,
                            source: 'FACEIT',
                        };
                    } catch {
                        return null;
                    }
                })
            )).filter(Boolean);

            const lifetime = statsData?.lifetime || {};
            const result = {
                nickname: playerData.nickname || null,
                level: playerData.games?.cs2?.skill_level || 1,
                elo: playerData.games?.cs2?.faceit_elo || 0,
                kd: parseFloat(lifetime['Average K/D Ratio'] || "0"),
                hs: parseFloat(lifetime['Average Headshots %'] || "0"),
                winRate: parseFloat(lifetime['Win Rate %'] || "0"),
                matches: parseInt(lifetime['Matches'] || "0"),
                recentResults: lifetime['Recent Results'] || [],
                recentMatches: faceitMatches,
                url: playerData.faceit_url?.replace('{lang}', 'en')
            };
            faceitProfileCache.set(steamId, { value: result, expiresAt: Date.now() + FACEIT_PROFILE_TTL_MS });
            if (faceitProfileCache.size > 200) {
                const firstKey = faceitProfileCache.keys().next().value;
                if (firstKey) faceitProfileCache.delete(firstKey);
            }
            return result;
        }
        catch (e) {
            return null;
        }
    }
    async function getSteamPlayer(input: string) {
        if (!STEAM_API_KEY)
            return null;
        try {
            let steamId = input.trim();
            // Trend calculation helper
            const calculateTrend = (matches: any[]) => {
                if (matches.length < 2)
                    return 0;
                const half = Math.floor(matches.length / 2);
                const recent = matches.slice(0, half);
                const older = matches.slice(half);
                const getAvg = (arr: any[]) => arr.reduce((acc, m) => acc + (parseFloat(m.kd) || 0), 0) / arr.length;
                return getAvg(recent) - getAvg(older);
            };
            // 1. Resolve ID and handle vanity names
            if (steamId.includes('steamcommunity.com')) {
                const withoutQuery = steamId.split(/[?#]/)[0];
                const parts = withoutQuery.split('/').filter(Boolean);
                const lastPart = parts[parts.length - 1] || '';
                const typePart = parts[parts.length - 2];
                if (typePart === 'profiles' || /^\d{17}$/.test(lastPart)) {
                    steamId = lastPart;
                }
                else if (typePart === 'id' || isNaN(Number(lastPart))) {
                    const resolved = await resolveVanityName(lastPart);
                    if (resolved)
                        steamId = resolved;
                }
            }
            if (!/^\d{17}$/.test(steamId)) {
                const resolved = await resolveVanityName(steamId);
                if (resolved)
                    steamId = resolved;
                else
                    return null;
            }
            // --- FAST DB FALLBACK CACHE ---
            // If the Web API is failing, we use what we have in the DB first
            const { data: dbCache } = await supabase
                .from('players')
                .select('name, avatar')
                .eq('steam_id', steamId)
                .maybeSingle();
            const { data: ghostCache } = !dbCache ? await supabase
                .from('ghost_profiles')
                .select('name, avatar')
                .eq('steam_id', steamId)
                .single() : { data: null };
            const cachedData = dbCache || ghostCache;
            let playerSummaries: any = null;
            let bans: any = null;
            try {
                const steamController = new AbortController();
                const steamTimeout = setTimeout(() => steamController.abort(), 8000);
                const [summaryRes, bansRes] = await Promise.all([
                    fetch(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${STEAM_API_KEY}&steamids=${steamId}`, { signal: steamController.signal }),
                    fetch(`https://api.steampowered.com/ISteamUser/GetPlayerBans/v1/?key=${STEAM_API_KEY}&steamids=${steamId}`, { signal: steamController.signal })
                ]);
                clearTimeout(steamTimeout);
                const summaryData: any = await summaryRes.json();
                playerSummaries = summaryData?.response?.players?.[0];
                if (bansRes.ok) {
                    const bansData: any = await bansRes.json();
                    bans = bansData?.players?.find((entry: any) => String(entry.SteamId) === steamId);
                }
            }
            catch (e) {
                console.warn(`[Steam] ⚠️ Web API timed out or failed for ${steamId}. Using DB cache.`);
            }
            // FAIL-SAFE: If Web API failed (playerSummaries is null), but we have a DB record, use it.
            if (!playerSummaries && cachedData) {
                playerSummaries = {
                    steamid: steamId,
                    personaname: cachedData.name || null,
                    avatarfull: cachedData.avatar || null
                };
            }
            // TIER 3: STEAM XML FALLBACK (Super robust, public endpoint)
            if (!playerSummaries?.personaname || !playerSummaries?.avatarfull) {
                try {
                    const xmlRes = await fetch(`https://steamcommunity.com/profiles/${steamId}/?xml=1`);
                    if (xmlRes.ok) {
                        const xmlText = await xmlRes.text();
                        const nameMatch = xmlText.match(/<steamID><!\[CDATA\[(.*?)\]\]><\/steamID>/);
                        const avatarMatch = xmlText.match(/<avatarFull><!\[CDATA\[(.*?)\]\]><\/avatarFull>/);
                        if (nameMatch && nameMatch[1]) {
                            playerSummaries = {
                                ...playerSummaries,
                                steamid: steamId,
                                personaname: nameMatch[1],
                                avatarfull: avatarMatch ? avatarMatch[1] : playerSummaries?.avatarfull
                            };
                            console.log(`[Steam-XML] 📡 Recovered identity via XML for ${steamId}: ${nameMatch[1]}`);
                        }
                    }
                }
                catch (e) { }
            }
            // Recover cached medals/medals if bot is currently failing
            const cachedMedals = (cachedData as any)?.medals || [];
            // FINAL RECOVERY: If STILL null or placeholder, we can't show a profile page effectively.
            if (!playerSummaries) {
                // Last ditch: Use the DB cache even if it's thin
                if (cachedData) {
                    playerSummaries = {
                        steamid: steamId,
                        personaname: cachedData.name || `Player_${steamId.substring(13)}`,
                        avatarfull: cachedData.avatar || `https://api.dicebear.com/7.x/identicon/svg?seed=${steamId}`
                    };
                }
                else {
                    return null;
                }
            }
            // 2-6. Fetch Playtime, Level, Cumulative Stats, Steam Inventory, and Faceit IN PARALLEL
            let playtime = 0;
            let steamLevel = 1;
            let stats: any = {};
            let inventoryValue = "Private";
            let inventoryItemCount = 0;
            let collectibles = "0";
            const collectibleItems: Array<{ name: string; iconUrl: string; type: string }> = [];
            const featuredSkins: Array<{ name: string; iconUrl: string; rarity?: string }> = [];
            const STEAM_ICON_CDN = 'https://community.akamai.steamstatic.com/economy/image/';

            const [, , , faceit] = await Promise.all([
                // Playtime & Steam Level
                (async () => {
                    try {
                        const gamesController = new AbortController();
                        const gamesTimeout = setTimeout(() => gamesController.abort(), 5000);
                        const [gamesRes, levelRes] = await Promise.all([
                            fetch(`https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/?key=${STEAM_API_KEY}&steamid=${steamId}&format=json&appids_filter[0]=730`, { signal: gamesController.signal }),
                            fetch(`https://api.steampowered.com/IPlayerService/GetSteamLevel/v1/?key=${STEAM_API_KEY}&steamid=${steamId}`, { signal: gamesController.signal })
                        ]);
                        clearTimeout(gamesTimeout);
                        const gamesData: any = await gamesRes.json();
                        const levelData: any = await levelRes.json();
                        playtime = gamesData?.response?.games?.[0] ? Math.round(gamesData.response.games[0].playtime_forever / 60) : 0;
                        steamLevel = levelData?.response?.player_level || 1;
                    }
                    catch (e) { }
                })(),
                // Cumulative Steam CS2 Stats
                (async () => {
                    try {
                        const statsController = new AbortController();
                        const statsTimeout = setTimeout(() => statsController.abort(), 4000);
                        const statsRes = await fetch(`https://api.steampowered.com/ISteamUserStats/GetUserStatsForGame/v0002/?appid=730&key=${STEAM_API_KEY}&steamid=${steamId}`, { signal: statsController.signal });
                        clearTimeout(statsTimeout);
                        if (statsRes.ok) {
                            const statsData: any = await statsRes.json();
                            statsData?.playerstats?.stats?.forEach((s: any) => {
                                stats[s.name] = s.value;
                            });
                        }
                    }
                    catch (e) { }
                })(),
                // Steam Inventory (Real Market Value, Collectibles/Medals, Featured Skins)
                (async () => {
                    try {
                        const invController = new AbortController();
                        const invTimeout = setTimeout(() => invController.abort(), 5000);
                        const [invRes, prices] = await Promise.all([
                            fetch(`https://steamcommunity.com/inventory/${steamId}/730/2?l=english&count=500`, { signal: invController.signal }),
                            getSkinPrices(),
                        ]);
                        clearTimeout(invTimeout);
                        if (!invRes.ok) return;
                        const invData: any = await invRes.json();
                        if (invData && invData.assets && invData.descriptions) {
                            inventoryItemCount = Number(invData.total_inventory_count) || invData.assets.length;
                            const descByKey = new Map<string, any>();
                            for (const d of invData.descriptions) {
                                descByKey.set(`${d.classid}_${d.instanceid || '0'}`, d);
                            }

                            let realTotalUsd = 0;
                            let pricedCount = 0;
                            for (const asset of invData.assets) {
                                const d = descByKey.get(`${asset.classid}_${asset.instanceid || '0'}`);
                                if (!d || !d.marketable) continue;
                                const mhn = String(d.market_hash_name || d.name || '');
                                const p = prices.get(mhn);
                                if (typeof p === 'number' && p > 0) {
                                    realTotalUsd += p;
                                    pricedCount++;
                                }
                            }

                            let collectCount = 0;
                            const seenCollectibles = new Set<string>();
                            const candidateSkins: Array<{ name: string; iconUrl: string; rarity?: string; price: number }> = [];
                            const seenSkins = new Set<string>();
                            invData.descriptions.forEach((item: any) => {
                                const type = (item.type || '').toLowerCase();
                                const name = item.market_hash_name || item.name || '';
                                const rawIcon = typeof item.icon_url === 'string' && /^[A-Za-z0-9_/-]+$/.test(item.icon_url)
                                    ? item.icon_url
                                    : '';
                                const icon = rawIcon ? `${STEAM_ICON_CDN}${rawIcon}/96fx96f` : '';
                                if (type.includes('collectible') || type.includes('pin') || type.includes('coin') || type.includes('badge') || type.includes('pass') || type.includes('medal')) {
                                    collectCount++;
                                    if (icon && collectibleItems.length < 12 && !seenCollectibles.has(name)) {
                                        seenCollectibles.add(name);
                                        collectibleItems.push({ name, iconUrl: icon, type: item.type || 'Collectible' });
                                    }
                                }
                                if (item.marketable && icon && !seenSkins.has(name)) {
                                    const isWeaponOrGear =
                                        type.includes('knife') || type.includes('gloves') || type.includes('rifle') ||
                                        type.includes('pistol') || type.includes('smg') || type.includes('sniper') ||
                                        type.includes('shotgun') || type.includes('machinegun') || type.includes('agent');
                                    if (isWeaponOrGear) {
                                        seenSkins.add(name);
                                        candidateSkins.push({
                                            name,
                                            iconUrl: icon,
                                            rarity: item.type || undefined,
                                            price: prices.get(name) ?? 0,
                                        });
                                    }
                                }
                            });
                            candidateSkins.sort((a, b) => b.price - a.price);
                            for (const skin of candidateSkins.slice(0, 6)) {
                                featuredSkins.push({ name: skin.name, iconUrl: skin.iconUrl, rarity: skin.rarity });
                            }

                            collectibles = collectCount.toString();
                            if (pricedCount > 0) {
                                inventoryValue = realTotalUsd >= 100
                                    ? `$${Math.round(realTotalUsd).toLocaleString()}`
                                    : `$${realTotalUsd.toFixed(2)}`;
                            } else {
                                inventoryValue = inventoryItemCount > 0 ? `${inventoryItemCount} items` : "Hidden";
                            }
                        }
                    }
                    catch (e) { }
                })(),
                // Faceit Data
                Promise.race([
                    fetchFaceitStats(steamId),
                    new Promise<null>(r => setTimeout(() => r(null), 4000))
                ]).catch(() => null),
            ]);
            const kills = stats.total_kills || 0;
            const deaths = stats.total_deaths || 1;
            const rounds = stats.total_rounds_played || 1;
            const damage = stats.total_damage_done || 0;
            const shotsFired = stats.total_shots_fired || 1;
            const shotsHit = stats.total_shots_hit || 0;
            const headshots = stats.total_kills_headshot || 0;
            const adr = (damage / rounds).toFixed(1);
            const accuracy = (shotsHit / shotsFired) * 100;
            const hs = kills > 0 ? (headshots / kills) * 100 : 0;
            const hltv = ((kills / rounds) * 1.5 + (1 - (deaths / rounds)) * 0.5 + (adr as any / 100)).toFixed(2);
            // Trend Analysis (Simulated for now based on faceit recent results or baseline)
            const trend = faceit?.recentResults ? calculateTrend(faceit.recentResults.map((r: any) => ({ kd: r === 'WIN' ? 1.2 : 0.8 }))) : 0;
            // Leetify API removed — we use our own tick parser data from DB instead
            const leetifyStats = null;
            // 8. Fetch real DB stats if available
            const { data: dbStats } = await supabase
                .rpc('get_player_stats', { p_steam_id: steamId });
            const dbProfile = dbStats?.[0];
            // 9. TRY LIVE RATING VIA BOT (Targeting the GC directly)
            let premierRating = 0;
            let worldRank = 0;
            let wingmanRank = 0;
            let compRank = 0;
            let perMapRanks: any[] = [];
            let medals: number[] = [];
            console.log(`[GC-BOT] 🤖 Attempting live rating fetch via SteamBot for ${steamId}...`);
            const liveRanks = await Promise.race([
                getPlayerRating(steamId),
                new Promise<null>(r => setTimeout(() => r(null), 6000))
            ]).catch(() => null);
            if (liveRanks) {
                medals = liveRanks.medals || [];
                const r = liveRanks.ratings || {};
                if (r[11]) {
                    premierRating = r[11].rating;
                    worldRank = r[11].worldRank;
                }
                if (r[7])
                    wingmanRank = r[7].rating;
                if (r[6]) {
                    compRank = r[6].rating;
                    perMapRanks = (r[6] as any).perMapRanks || [];
                    if (compRank <= 0 && perMapRanks.length > 0) {
                        const mapRankIds = perMapRanks.map((rm: any) => rm.rankId).filter((rid: number) => rid > 0);
                        if (mapRankIds.length > 0)
                            compRank = Math.max(...mapRankIds);
                    }
                }
                console.log(`[GC-BOT] ✅ SUCCESS: Found ranks/medals for ${steamId}`);
            }
            else {
                console.warn(`[GC-BOT] ⚠️ Live fetch failed for ${steamId}. Using DB history...`);
                const { data: latestStatsRaw } = await supabase
                    .from('player_match_stats')
                    .select('premier_rating_after, matches(game_mode, map, played_at)')
                    .eq('steam_id', steamId)
                    .not('premier_rating_after', 'is', null)
                    .limit(1000);
                const latestStats = [...(latestStatsRaw || [])].sort((a: any, b: any) => {
                    const ta = new Date(a?.matches?.played_at || 0).getTime() || 0;
                    const tb = new Date(b?.matches?.played_at || 0).getTime() || 0;
                    return tb - ta;
                });
                if (latestStats.length > 0) {
                    const pMatch = latestStats.find(s => (s as any).matches?.game_mode === 'premier' && s.premier_rating_after > 100)
                        || latestStats.find(s => s.premier_rating_after > 100);
                    const wMatch = latestStats.find(s => (s as any).matches?.game_mode === 'wingman' && s.premier_rating_after > 0 && s.premier_rating_after <= 18);
                    const cMatch = latestStats.find(s => (s as any).matches?.game_mode === 'competitive' && s.premier_rating_after > 0 && s.premier_rating_after <= 18);
                    if (pMatch)
                        premierRating = pMatch.premier_rating_after || 0;
                    if (wMatch)
                        wingmanRank = wMatch.premier_rating_after || 0;
                    if (cMatch)
                        compRank = cMatch.premier_rating_after || 0;
                    // Reconstruct per-map ranks from history
                    const mapToId = Object.entries(MAP_ID_TO_NAME).reduce((acc, [id, name]) => {
                        acc[name] = Number(id);
                        return acc;
                    }, {} as Record<string, number>);
                    perMapRanks = [];
                    const seenMaps = new Set<number>();
                    latestStats.forEach(s => {
                        const m = (s as any).matches;
                        if (m?.game_mode === 'competitive' && s.premier_rating_after > 0 && s.premier_rating_after <= 18) {
                            const mId = mapToId[m.map];
                            if (mId && !seenMaps.has(mId)) {
                                perMapRanks.push({ mapId: mId, rankId: s.premier_rating_after, wins: 0 });
                                seenMaps.add(mId);
                            }
                        }
                    });
                }
            }
            // 10. MERGE PERSISTENT MAP RANKS FROM DB
            try {
                const { data: persistentRanks } = await supabase
                    .from('competitive_map_ranks')
                    .select('map_id, rank_id, wins')
                    .eq('steam_id', steamId);
                if (persistentRanks && persistentRanks.length > 0) {
                    persistentRanks.forEach(pr => {
                        const mId = pr.map_id;
                        if (!mId)
                            return;
                        const existingIdx = perMapRanks.findIndex(r => r.mapId === mId);
                        if (existingIdx >= 0)
                            perMapRanks[existingIdx] = { mapId: mId, rankId: pr.rank_id, wins: pr.wins };
                        else
                            perMapRanks.push({ mapId: mId, rankId: pr.rank_id, wins: pr.wins });
                    });
                }
            }
            catch (dbErr) { }
            if (!premierRating)
                premierRating = dbProfile?.current_premier_rating || 0;
            const rawName = playerSummaries.personaname;
            const finalName = (!rawName || rawName === 'undefined' || rawName === 'null')
                ? `Player_${steamId.substring(13)}`
                : rawName;
            const rawAvatar = playerSummaries.avatarfull || playerSummaries.avatarmedium || playerSummaries.avatar;
            const finalAvatar = (!rawAvatar || rawAvatar === 'undefined' || rawAvatar === 'null')
                ? `https://api.dicebear.com/7.x/identicon/svg?seed=${steamId}`
                : rawAvatar;
            return {
                steamId: playerSummaries.steamid,
                name: finalName,
                avatar: finalAvatar,
                status: playerSummaries.personastate,
                gameId: playerSummaries.gameid,
                gameName: playerSummaries.gameextrainfo,
                timeCreated: playerSummaries.timecreated || null,
                playtime: playtime,
                wins: stats.total_matches_won || 0,
                steamLevel: steamLevel,
                premierRating: Number(premierRating) || 0,
                worldRank: Number(worldRank) || 0,
                wingmanRank: Number(wingmanRank) || 0,
                compRank: Number(compRank) || 0,
                perMapRanks: perMapRanks.map(r => ({
                    map: r.mapId,
                    rank: r.rankId,
                    wins: r.wins
                })),
                medals: medals.length > 0 ? medals : cachedMedals,
                featuredPin: (medals.length > 0 ? medals[0] : (cachedMedals[0] || null)),
                isBanned: Boolean(bans?.VACBanned || bans?.NumberOfGameBans > 0),
                banCheckAvailable: typeof bans?.VACBanned === 'boolean' && Number.isFinite(bans?.NumberOfGameBans),
                faceit: faceit,
                communityVisibility: playerSummaries.communityvisibilitystate,
                // Enhanced Status for "Network Online" replacement
                steamStatus: playerSummaries.gameextrainfo
                    ? `Playing ${playerSummaries.gameextrainfo}`
                    : playerSummaries.personastate === 1 ? 'Online'
                        : playerSummaries.personastate === 2 ? 'Busy'
                            : playerSummaries.personastate === 3 ? 'Away'
                                : playerSummaries.personastate === 4 ? 'Snooze'
                                    : playerSummaries.personastate === 5 ? 'Looking to Trade'
                                        : playerSummaries.personastate === 6 ? 'Looking to Play'
                                            : 'Offline',
                computedStats: {
                    kd: kills / (deaths || 1),
                    hs: hs,
                    accuracy: accuracy,
                    adr: adr,
                    hltv: hltv,
                    kast: dbProfile?.avg_kast || 0,
                    ttd: dbProfile?.avg_ttd || leetifyStats?.ttd || null,
                    reaction: dbProfile?.avg_reaction || leetifyStats?.reaction || null,
                    chp: dbProfile?.avg_crosshair || leetifyStats?.chp || null,
                    // The history endpoint derives this from versioned replay samples.
                    preaim: null,
                    kdTrend: trend,
                    inventoryValue,
                    inventoryItemCount,
                    collectibles,
                    collectibleItems,
                    featuredSkins,
                }
            };
        }
        catch (error) {
            console.error("Advanced Fetch Error:", error);
            return null;
        }
    }
    return { resolveVanityName, fetchSteamMatches, fetchFaceitStats, getSteamPlayer };
}
