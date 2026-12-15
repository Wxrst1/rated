import { loadProfileEncounters, fetchFaceitBans, findSharedTeammateMatches } from '../profile/encounters';
import { loadMapSkillData, loadProfileSummary } from '../profile/summary';
import { loadProfileHistory, loadStoredProfileHistory, mergeProfileHistory, decorateProfileHistory } from '../profile/history';
import { getSkinPrices } from '../services/skinPrices';
import type { Express } from 'express';
import type { ServerDependencies } from '../types';
import { requireOwner } from '../../lib/apiSecurity';
import { ratedTrust } from '../../lib/ratedTrust';
import { evaluateReviewSignals } from '../../lib/reviewSignals';
import { validPremierRatingOrNull } from '../../lib/playerMetrics';
import { MAP_ID_TO_NAME } from '../profile/rankDetails';
import { isValidSteamId64, isValidVanityOrSteamId } from '../middleware';
const PROFILE_CACHE_TTL_MS = 60_000;
const profileCacheRegistries = new Set<Map<string, { payload: any; expiresAt: number }>>();

export function invalidatePlayerProfileCache(steamId?: string) {
    for (const cache of profileCacheRegistries) {
        if (!steamId) {
            cache.clear();
            continue;
        }
        for (const key of cache.keys()) {
            if (key === steamId.toLowerCase()) cache.delete(key);
        }
        for (const [key, entry] of cache.entries()) {
            if (entry.payload?.profile?.steamid === steamId) cache.delete(key);
        }
    }
}

export function registerPlayerProfile(app: Express, { supabase, getSteamPlayer, fetchSteamMatches, resolveSteamProfiles }: Pick<ServerDependencies, 'supabase' | 'getSteamPlayer' | 'fetchSteamMatches' | 'resolveSteamProfiles'>) {
    const responseCache = new Map<string, { payload: any; expiresAt: number }>();
    profileCacheRegistries.add(responseCache);

    async function withViewerReviewEligibility(req: any, payload: any) {
        const viewerId = req?.isAuthenticated?.() ? (req.user?.id || req.user?._json?.steamid) : null;
        const targetId = payload?.profile?.steamid ? String(payload.profile.steamid) : null;
        if (!viewerId || !targetId) return payload;
        if (String(viewerId) === targetId) {
            return {
                ...payload,
                social: {
                    ...(payload.social || {}),
                    viewerSteamId: String(viewerId),
                    viewerTeammateMatchIds: [],
                },
            };
        }
        try {
            const viewerTeammateMatchIds = await findSharedTeammateMatches(supabase, String(viewerId), targetId);
            return {
                ...payload,
                social: {
                    ...(payload.social || {}),
                    viewerSteamId: String(viewerId),
                    viewerTeammateMatchIds,
                },
            };
        } catch {
            return {
                ...payload,
                social: {
                    ...(payload.social || {}),
                    viewerSteamId: String(viewerId),
                    viewerTeammateMatchIds: [],
                },
            };
        }
    }

    app.get('/api/player/:idOrVanity', async (req, res) => {
        const idOrVanity = String(req.params.idOrVanity || '').trim();
        if (!isValidVanityOrSteamId(idOrVanity)) {
            return res.status(400).json({ error: 'Invalid player identifier' });
        }
        const cacheKey = idOrVanity.toLowerCase();
        const bypassCache = req.query?.fresh === '1';
        if (!bypassCache && req.query?.view !== 'stored' && cacheKey) {
            const cached = responseCache.get(cacheKey);
            if (cached && cached.expiresAt > Date.now()) {
                return res.json(await withViewerReviewEligibility(req, cached.payload));
            }
        }
        try {
            if (req.query?.view === 'stored') {
                if (!isValidSteamId64(idOrVanity)) return res.status(404).json({ error: 'Stored profile unavailable' });
                const [identity, history] = await Promise.all([
                    supabase.from('players').select('name, avatar, level, is_registered').eq('steam_id', idOrVanity).maybeSingle(),
                    loadStoredProfileHistory(idOrVanity, { supabase }, false),
                ]);
                const player = identity.data;
                const ghost = player?.name ? null : (await supabase.from('ghost_profiles')
                    .select('name, avatar').eq('steam_id', idOrVanity).maybeSingle()).data;
                const saved = player?.name ? player : ghost;
                if (!saved?.name) return res.status(404).json({ error: 'Stored profile unavailable' });

                const matches = [...history.internalizedMatches].sort((a, b) => (b!.time || 0) - (a!.time || 0));
                return res.json({
                    profile: { steamid: idOrVanity, name: saved.name, personaname: saved.name, avatarfull: saved.avatar, player_level: player?.level },
                    user: {
                        isRegistered: Boolean(player?.is_registered),
                        premierRating: matches.find(match => match?.premierRating)?.premierRating ?? null,
                    },
                    matches,
                });
            }
            const steamData = await getSteamPlayer(idOrVanity);
            if (!steamData)
                return res.status(404).json({ error: "Steam ID not found" });
            // Sync identity to DB (only use columns that exist in the players table)
            // Note: medals column does NOT exist in the players table — do NOT include it
            await supabase.from('players')
                .update({
                name: steamData.name,
                avatar: steamData.avatar,
                updated_at: new Date().toISOString()
            })
                .eq('steam_id', steamData.steamId);
            const steamId = steamData.steamId;
            let { data: player } = await supabase
                .from('players')
                .select('*')
                .eq('steam_id', steamId)
                .maybeSingle();
            if (!player) {
                const { data: newPlayer } = await supabase
                    .from('players')
                    .insert({
                    steam_id: steamId,
                    name: steamData.name,
                    avatar: steamData.avatar,
                    kd: steamData.faceit?.kd || 0,
                    win_rate: steamData.faceit?.winRate || 0,
                    total_hours: steamData.playtime || 0,
                    hs_percentage: steamData.faceit?.hs || 0,
                    level: steamData.steamLevel || 1,
                    aim_score: steamData.faceit?.hs || 0,
                    leetify_rating: 0,
                    faceit_elo: steamData.faceit?.elo || 0
                })
                    .select()
                    .single();
                player = newPlayer;
            }
            else {
                const updateData: any = {
                    name: steamData.name,
                    avatar: steamData.avatar,
                    total_hours: steamData.playtime || player.total_hours,
                    level: steamData.steamLevel || player.level
                };
                if (steamData.faceit && steamData.faceit.elo > 0) {
                    updateData.kd = steamData.faceit.kd;
                    updateData.win_rate = steamData.faceit.winRate;
                    updateData.hs_percentage = steamData.faceit.hs;
                    updateData.faceit_elo = steamData.faceit.elo;
                }
                // If faceit data is not available or elo is not positive, these fields will not be updated
                // and will retain their previous values or default to 0 if they were never set.
                const { data: updatedPlayer } = await supabase.from('players')
                    .update(updateData)
                    .eq('steam_id', steamId)
                    .select()
                    .single();
                if (updatedPlayer)
                    player = updatedPlayer;
            }
            const waitingMatchesCount = (player as any)?.waiting_matches || 0;
            const { data: repData } = await supabase
                .from('reputation_scores')
                .select('*')
                .eq('user_id', steamId)
                .maybeSingle();
            console.log(`🔍 Profiling ${steamData.name}: Level ${steamData.steamLevel}, Vis ${steamData.communityVisibility}`);
            const { matchSteamId, dbStatsRows, matchIds, matchesMap, internalizedMatches, officialMatches, faceitMatches } = await loadProfileHistory({ steamData, player, steamId }, { supabase, fetchSteamMatches });
            // --- Fetch Aggregated Database Stats ---
            const { data: dbStats } = await supabase.rpc('get_player_stats', { p_steam_id: matchSteamId });
            const dbProfile = dbStats?.[0];
            const dedupeMap = await mergeProfileHistory({ internalizedMatches, officialMatches, faceitMatches, matchSteamId }, { supabase });
            const ratedSkillData = await loadMapSkillData(matchSteamId, { supabase });
            const allMatches = decorateProfileHistory(dedupeMap, steamData);
            const { finalStats, aggregates, accountStatus, behavioralAnomalies, behavioralScore, mapStats, recentForm, totalW, totalL, totalT, winRate } = await loadProfileSummary({ internalizedMatches, dbProfile, steamData, allMatches }, { supabase }, matchSteamId);
            const encounters = await loadProfileEncounters({ matchIds, internalizedMatches, dbStatsRows, matchSteamId, matchesMap }, { supabase, resolveSteamProfiles });
            const perMapRanks = (steamData.perMapRanks || []).map((r: any) => ({
                map: MAP_ID_TO_NAME[r.map] || String(r.map),
                rank: Number(r.rank) || 0,
            })).filter((r: any) => r.rank > 0);
            const validPremier = (v: unknown) => validPremierRatingOrNull(v) ?? 0;
            const resolvedPremierRating = validPremier(steamData.premierRating) ||
                validPremier((player as any)?.current_premier_rating) ||
                validPremier(allMatches.find((m: any) => String(m.gameMode || '').toLowerCase() === 'premier' && validPremier(m.premierRating) > 0)?.premierRating) ||
                0;
            const faceitBansMap = process.env.FACEIT_API_KEY?.trim() ? await fetchFaceitBans([steamId]) : new Map();
            const profileFaceitBans = faceitBansMap.get(steamId) || [];
            const responsePayload = {
                profile: {
                    ...steamData,
                    steamid: steamId,
                    personaname: steamData.name,
                    avatarfull: steamData.avatar,
                    player_level: steamData.steamLevel || 1,
                },
                user: {
                    registered: !!player,
                    syncConfigured: Boolean(player?.auth_code && player.auth_code !== "0"),
                    isRegistered: Boolean((player as any)?.is_registered || (player as any)?.auth_code),
                    auth_code_valid: (player as any)?.auth_code_valid,
                    premierRating: resolvedPremierRating,
                    perMapRanks,
                    msrByMap: ratedSkillData,
                    stats: {
                        ...finalStats,
                        ...aggregates,
                        winRate: winRate,
                        hsPercent: finalStats.hs ?? null,
                        totalMatches: allMatches.length,
                        totalWins: totalW,
                        totalLosses: totalL,
                        totalTies: totalT,
                        mapStats: mapStats,
                        recentForm: recentForm,
                        leetifyRating: finalStats.rating != null && Number.isFinite(Number(finalStats.rating)) && Number(finalStats.rating) > 0 ? (Number(finalStats.rating) - 1).toFixed(2) : null,
                        worldRank: steamData.worldRank || 0,
                        inventoryValue: steamData.computedStats?.inventoryValue || "Private",
                        collectibles: steamData.computedStats?.collectibles || "0"
                    },
                    forensic: {
                        score: null,
                        accountStatus,
                        anomalies: accountStatus === 'BAN_RECORDED' ? ['VAC_OR_GAME_BAN_DETECTED'] : [],
                        reviewSignals: evaluateReviewSignals(internalizedMatches.filter(Boolean) as any),
                        ...(profileFaceitBans.length > 0 ? { faceitBans: profileFaceitBans } : {}),
                    }
                },
                matches: allMatches,
                encounters,
                social: {
                    commends_friendly: (repData as any)?.votes_friendly || 0,
                    commends_teacher: (repData as any)?.votes_teacher || 0,
                    commends_leader: (repData as any)?.votes_leader || 0,
                    trust: ratedTrust(repData?.positive_votes, repData?.total_votes),
                    behavioral: {
                        score: behavioralScore,
                        anomalies: behavioralAnomalies,
                        label: behavioralScore >= 80 ? 'CLEAN' : behavioralScore >= 40 ? 'DISRUPTIVE' : 'TOXIC'
                    }
                }
            };
            const expiresAt = Date.now() + PROFILE_CACHE_TTL_MS;
            if (cacheKey) responseCache.set(cacheKey, { payload: responsePayload, expiresAt });
            if (steamId) responseCache.set(String(steamId).toLowerCase(), { payload: responsePayload, expiresAt });
            if (responseCache.size > 100) {
                const oldestKey = responseCache.keys().next().value;
                if (oldestKey) responseCache.delete(oldestKey);
            }
            res.json(await withViewerReviewEligibility(req, responsePayload));
        }
        catch (error: any) {
            console.error(`[API] Error fetching player ${idOrVanity}:`, error);
            res.status(500).json({ error: "Internal Server Error" });
        }
    });
}
export function registerPlayerRefresh(app: Express, { supabase, getSteamPlayer, isBotReady, queueUserSync }: Pick<ServerDependencies, 'supabase' | 'getSteamPlayer' | 'isBotReady' | 'queueUserSync'>) {
    app.post('/api/player/:steamId/refresh', requireOwner(req => req.params.steamId), async (req: any, res) => {
        const { steamId } = req.params;
        try {
            console.log(`[API] 🔄 Force refresh requested for ${steamId}`);
            invalidatePlayerProfileCache(steamId);
            // Trigger background sync if bot is ready
            if (isBotReady()) {
                const { data: p } = await supabase.from('players').select('auth_code').eq('steam_id', steamId).maybeSingle();
                queueUserSync(steamId, p?.auth_code || '');
            }
            const steamData = await getSteamPlayer(steamId);
            res.json({ success: true, data: steamData });
        }
        catch (error: any) {
            res.status(500).json({ error: "Internal Server Error" });
        }
    });
}

const INVENTORY_CACHE_TTL_MS = 10 * 60 * 1000;
const inventoryCache = new Map<string, { payload: any; expiresAt: number }>();

const RARITY_RANK: Record<string, number> = {
    'contraband': 8,
    'extraordinary': 7,
    'covert': 6,
    'classified': 5,
    'restricted': 4,
    'mil-spec grade': 3,
    'industrial grade': 2,
    'consumer grade': 1,
    'base grade': 0,
};

function classifyInventoryCategory(typeStr: string, tags: any[]): 'weapons' | 'cases' | 'stickers' | 'medals' | 'other' {
    const t = typeStr.toLowerCase();
    const typeTag = String(tags.find((tg: any) => tg.category === 'Type')?.localized_tag_name || '').toLowerCase();
    if (t.includes('container') || typeTag.includes('container') || t.includes('case') || t.includes('capsule')) return 'cases';
    if (t.includes('sticker') || typeTag.includes('sticker') || t.includes('patch') || t.includes('graffiti') || t.includes('charm')) return 'stickers';
    if (t.includes('collectible') || t.includes('pin') || t.includes('coin') || t.includes('medal') || t.includes('pass') || typeTag.includes('collectible')) return 'medals';
    if (
        t.includes('knife') || t.includes('gloves') || t.includes('rifle') || t.includes('pistol') ||
        t.includes('smg') || t.includes('shotgun') || t.includes('sniper') || t.includes('machinegun') ||
        t.includes('agent') || typeTag.includes('rifle') || typeTag.includes('pistol') || typeTag.includes('knife') ||
        typeTag.includes('gloves') || typeTag.includes('smg') || typeTag.includes('sniper') || typeTag.includes('shotgun')
    ) return 'weapons';
    return 'other';
}

export function registerPlayerInventory(app: Express) {
    app.get('/api/player/:steamId/inventory', async (req, res) => {
        const steamId = String(req.params.steamId || '').trim();
        if (!isValidSteamId64(steamId)) {
            return res.status(400).json({ error: 'Invalid SteamID64' });
        }
        const bypassCache = req.query?.fresh === '1';
        if (!bypassCache) {
            const cached = inventoryCache.get(steamId);
            if (cached && cached.expiresAt > Date.now()) {
                return res.json(cached.payload);
            }
        }
        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 8000);
            const [invRes, prices] = await Promise.all([
                fetch(
                    `https://steamcommunity.com/inventory/${steamId}/730/2?l=english&count=500`,
                    {
                        signal: controller.signal,
                        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RatedGG/1.0)' },
                    }
                ),
                getSkinPrices(),
            ]);
            clearTimeout(timeout);

            if (invRes.status === 403 || invRes.status === 401) {
                const payload = { steamId, visibility: 'private', totalCount: 0, items: [] };
                return res.json(payload);
            }
            if (invRes.status === 429) {
                return res.status(429).json({ error: 'Steam inventory rate limit reached. Try again in a moment.' });
            }
            if (!invRes.ok) {
                return res.status(502).json({ error: 'Steam inventory unavailable' });
            }

            const raw: any = await invRes.json();
            if (!raw || raw.success === 0 || !Array.isArray(raw.assets) || !Array.isArray(raw.descriptions)) {
                const payload = { steamId, visibility: 'private', totalCount: 0, items: [] };
                return res.json(payload);
            }

            const descMap = new Map<string, any>();
            for (const d of raw.descriptions) {
                descMap.set(`${d.classid}_${d.instanceid || '0'}`, d);
            }

            const STEAM_CDN = 'https://community.akamai.steamstatic.com/economy/image/';
            const items = raw.assets
                .map((asset: any) => {
                    const desc = descMap.get(`${asset.classid}_${asset.instanceid || '0'}`);
                    if (!desc) return null;
                    const tags: any[] = Array.isArray(desc.tags) ? desc.tags : [];
                    const rarityTag = tags.find((tg: any) => tg.category === 'Rarity');
                    const exteriorTag = tags.find((tg: any) => tg.category === 'Exterior');
                    const marketHashName = String(desc.market_hash_name || desc.name || '');
                    const name = String(desc.name || marketHashName);
                    const rarityName = String(rarityTag?.localized_tag_name || desc.type || 'Base Grade');
                    const rawColor = rarityTag?.color ? String(rarityTag.color).replace(/^#/, '') : '';
                    const rarityColor = /^[0-9a-fA-F]{6}$/.test(rawColor) ? `#${rawColor}` : '#5e98d9';
                    const wear = exteriorTag?.localized_tag_name ? String(exteriorTag.localized_tag_name) : null;
                    const statTrak = marketHashName.includes('StatTrak™') || name.includes('StatTrak™');
                    const souvenir = marketHashName.includes('Souvenir') || name.includes('Souvenir');
                    const rawIcon = typeof desc.icon_url_large === 'string' && /^[A-Za-z0-9_/-]+$/.test(desc.icon_url_large)
                        ? desc.icon_url_large
                        : typeof desc.icon_url === 'string' && /^[A-Za-z0-9_/-]+$/.test(desc.icon_url)
                            ? desc.icon_url
                            : '';
                    const iconUrl = rawIcon ? `${STEAM_CDN}${rawIcon}/256fx192f` : '';
                    const category = classifyInventoryCategory(String(desc.type || ''), tags);
                    const rarityOrder = RARITY_RANK[rarityName.toLowerCase()] ?? (category === 'weapons' ? 2 : 0);

                    const priceUsd = desc.marketable ? (prices.get(marketHashName) ?? null) : null;

                    return {
                        assetId: String(asset.assetid),
                        name: name.replace(/^StatTrak™\s*/i, '').replace(/^Souvenir\s*/i, ''),
                        marketHashName,
                        wear,
                        statTrak,
                        souvenir,
                        rarityName,
                        rarityColor,
                        rarityOrder,
                        category,
                        tradable: Boolean(desc.tradable),
                        marketable: Boolean(desc.marketable),
                        priceUsd,
                        iconUrl,
                        marketUrl: desc.marketable && marketHashName
                            ? `https://steamcommunity.com/market/listings/730/${encodeURIComponent(marketHashName)}`
                            : null,
                    };
                })
                .filter(Boolean);

            const totalValueUsd = Number(
                items.reduce((sum: number, item: any) => sum + (typeof item.priceUsd === 'number' ? item.priceUsd : 0), 0).toFixed(2)
            );

            const payload = {
                steamId,
                visibility: 'public',
                totalCount: Number(raw.total_inventory_count) || items.length,
                totalValueUsd,
                items,
            };

            inventoryCache.set(steamId, { payload, expiresAt: Date.now() + INVENTORY_CACHE_TTL_MS });
            if (inventoryCache.size > 60) {
                const oldest = inventoryCache.keys().next().value;
                if (oldest) inventoryCache.delete(oldest);
            }

            return res.json(payload);
        } catch (err: any) {
            console.error(`[API] Inventory error for ${steamId}:`, err?.message || err);
            return res.status(503).json({ error: 'Failed to load Steam inventory' });
        }
    });
}
