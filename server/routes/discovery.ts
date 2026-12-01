import type { Express } from 'express';
import type { ServerDependencies } from '../types';
import { isValidSteamId64, sanitizePostgrestFilterValue } from '../middleware';
import { fetchEncounterBans } from '../profile/encounters';
import {
    finiteNonNegativeOrNull,
    finitePercentOrNull,
    modeSafePremierRating,
    validCompetitiveRankOrNull,
    validPremierRatingOrNull,
} from '../../lib/playerMetrics';

interface BatchMapSummary {
    map: string;
    matches: number;
    wins: number;
    losses: number;
    ties: number;
    winRate: number | null;
    avgRating: number | null;
}

function normalizeBatchMapName(raw?: string | null): string | null {
    if (!raw || typeof raw !== 'string') return null;
    const cleaned = raw.trim().toLowerCase().replace(/\s+/g, '');
    if (!cleaned || cleaned === 'unknown' || cleaned.includes('parsing')) return null;
    if (cleaned === 'dust2' || cleaned === 'dustii' || cleaned === 'de_dustii') return 'de_dust2';
    if (cleaned.startsWith('de_') || cleaned.startsWith('cs_')) return cleaned;
    return `de_${cleaned}`;
}

function faceitLevelFromElo(elo?: number | null): number | null {
    const val = Number(elo || 0);
    if (!Number.isFinite(val) || val <= 0) return null;
    if (val >= 2001) return 10;
    if (val >= 1751) return 9;
    if (val >= 1531) return 8;
    if (val >= 1351) return 7;
    if (val >= 1201) return 6;
    if (val >= 1051) return 5;
    if (val >= 901) return 4;
    if (val >= 751) return 3;
    if (val >= 501) return 2;
    return 1;
}

export function registerVanityRedirect(app: Express) {
    app.get('/id/:vanity', (req, res) => res.redirect(`/player/${encodeURIComponent(req.params.vanity)}`));
}
export function registerSteamIdRedirect(app: Express) {
    app.get('/profiles/:steamid', (req, res) => res.redirect(`/player/${encodeURIComponent(req.params.steamid)}`));
}
export function registerSearchPreview(app: Express, { supabase, getSteamPlayer, resolveVanityName }: Pick<ServerDependencies, 'supabase' | 'getSteamPlayer' | 'resolveVanityName'>) {
    app.get('/api/search/preview', async (req, res) => {
        // Batch lobby intel lookup:
        // - GET /api/search/preview?faceitRoom=1-xxxx... (auto-imports all 10 players from FACEIT Data API v4)
        // - GET /api/search/preview?batch=7656119...,id:vanityName,... (max 10 players)
        const faceitRoomParam = typeof req.query.faceitRoom === 'string' ? req.query.faceitRoom.trim() : '';
        if (faceitRoomParam || typeof req.query.batch === 'string') {
            const seenBatch = new Set<string>();
            const batchIds: string[] = [];

            if (faceitRoomParam) {
                if (!/^[a-zA-Z0-9_-]{8,80}$/.test(faceitRoomParam)) {
                    return res.status(400).json({ error: 'Invalid FACEIT match room ID.' });
                }
                const faceitApiKey = process.env.FACEIT_API_KEY?.trim();
                if (!faceitApiKey) {
                    return res.status(503).json({ error: 'FACEIT API key is not configured on this server.' });
                }
                try {
                    const roomRes = await fetch(
                        `https://open.faceit.com/data/v4/matches/${encodeURIComponent(faceitRoomParam)}`,
                        {
                            headers: { Authorization: `Bearer ${faceitApiKey}` },
                            signal: AbortSignal.timeout(4000),
                        }
                    );
                    if (roomRes.status === 404) {
                        return res.status(404).json({ error: 'FACEIT match room not found.' });
                    }
                    if (!roomRes.ok) {
                        return res.status(502).json({ error: `FACEIT API returned ${roomRes.status}.` });
                    }
                    const roomJson: any = await roomRes.json();
                    const rosters = [
                        ...(Array.isArray(roomJson?.teams?.faction1?.roster) ? roomJson.teams.faction1.roster : []),
                        ...(Array.isArray(roomJson?.teams?.faction2?.roster) ? roomJson.teams.faction2.roster : []),
                    ];
                    for (const member of rosters) {
                        const sid = String(member?.game_player_id || '').trim();
                        if (isValidSteamId64(sid) && !seenBatch.has(sid)) {
                            seenBatch.add(sid);
                            batchIds.push(sid);
                            if (batchIds.length >= 10) break;
                        }
                    }
                    if (batchIds.length === 0) {
                        return res.status(404).json({ error: 'No CS2 SteamIDs found in this FACEIT match room.' });
                    }
                } catch {
                    return res.status(502).json({ error: 'Failed to reach FACEIT API for this match room.' });
                }
            } else if (typeof req.query.batch === 'string') {
                const rawTokens = req.query.batch.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 15);
                const resolvedList = await Promise.all(
                    rawTokens.map(async (token) => {
                        if (token.startsWith('id:')) {
                            const vanity = token.slice(3).trim();
                            if (/^[a-zA-Z0-9_-]{2,64}$/.test(vanity)) {
                                try {
                                    const resolved = await resolveVanityName(vanity);
                                    if (resolved && isValidSteamId64(resolved)) return resolved;
                                } catch {
                                    return null;
                                }
                            }
                            return null;
                        }
                        if (isValidSteamId64(token)) return token;
                        return null;
                    })
                );
                for (const sid of resolvedList) {
                    if (sid && !seenBatch.has(sid)) {
                        seenBatch.add(sid);
                        batchIds.push(sid);
                        if (batchIds.length >= 10) break;
                    }
                }
            }

            if (batchIds.length === 0) {
                return res.json({ players: [] });
            }

            try {
                const steamApiKey = process.env.STEAM_API_KEY?.trim();
                const faceitApiKey = process.env.FACEIT_API_KEY?.trim();

                const [
                    playersRes,
                    ghostRes,
                    statsRes,
                    banMap,
                    steamSummaryMap,
                ] = await Promise.all([
                    supabase
                        .from('players')
                        .select('steam_id, name, avatar, faceit_elo, is_registered')
                        .in('steam_id', batchIds),
                    supabase
                        .from('ghost_profiles')
                        .select('steam_id, name, avatar')
                        .in('steam_id', batchIds),
                    supabase
                        .from('player_match_stats')
                        .select('steam_id, match_id, result, team_group, rating, premier_rating_after, premier_rating_before')
                        .in('steam_id', batchIds)
                        .order('id', { ascending: false })
                        .limit(1200),
                    fetchEncounterBans(batchIds).catch(() => new Map<string, { vacBanned: boolean; vacBans: number; gameBans: number; daysSinceLastBan: number }>()),
                    (async () => {
                        const map = new Map<string, { name: string; avatar: string | null; status: string; tone: 'ingame' | 'online' | 'offline' }>();
                        if (!steamApiKey) return map;
                        try {
                            const sRes = await fetch(
                                `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${encodeURIComponent(steamApiKey)}&steamids=${encodeURIComponent(batchIds.join(','))}`,
                                { signal: AbortSignal.timeout(3000) }
                            );
                            if (!sRes.ok) return map;
                            const sJson: any = await sRes.json();
                            for (const sp of sJson?.response?.players || []) {
                                const sid = String(sp.steamid || '');
                                if (!sid) continue;
                                const status = sp.gameextrainfo
                                    ? `Playing ${sp.gameextrainfo}`
                                    : Number(sp.personastate) > 0
                                        ? 'Online'
                                        : 'Offline';
                                const tone: 'ingame' | 'online' | 'offline' = sp.gameextrainfo
                                    ? 'ingame'
                                    : Number(sp.personastate) > 0
                                        ? 'online'
                                        : 'offline';
                                map.set(sid, {
                                    name: String(sp.personaname || '').trim(),
                                    avatar: String(sp.avatarfull || sp.avatar || '').trim() || null,
                                    status,
                                    tone,
                                });
                            }
                        } catch {
                            // Non-blocking fallback to DB profiles
                        }
                        return map;
                    })(),
                ]);

                const localBySid = new Map<string, any>();
                for (const row of playersRes.data || []) {
                    localBySid.set(String(row.steam_id), row);
                }
                const ghostBySid = new Map<string, any>();
                for (const row of ghostRes.data || []) {
                    ghostBySid.set(String(row.steam_id), row);
                }

                // Optional non-blocking FACEIT ELO lookup for players without cached faceit_elo
                const faceitEloBySid = new Map<string, number>();
                for (const sid of batchIds) {
                    const localElo = Number(localBySid.get(sid)?.faceit_elo || 0);
                    if (Number.isFinite(localElo) && localElo > 0) {
                        faceitEloBySid.set(sid, Math.round(localElo));
                    }
                }
                const missingFaceitSids = batchIds.filter((sid) => !faceitEloBySid.has(sid));
                if (faceitApiKey && missingFaceitSids.length > 0) {
                    await Promise.all(
                        missingFaceitSids.map(async (sid) => {
                            try {
                                const fRes = await fetch(
                                    `https://open.faceit.com/data/v4/players?game=cs2&game_player_id=${encodeURIComponent(sid)}`,
                                    {
                                        headers: { Authorization: `Bearer ${faceitApiKey}` },
                                        signal: AbortSignal.timeout(2200),
                                    }
                                );
                                if (!fRes.ok) return;
                                const fJson: any = await fRes.json();
                                const elo = Number(fJson?.games?.cs2?.faceit_elo || 0);
                                if (Number.isFinite(elo) && elo > 0) {
                                    faceitEloBySid.set(sid, Math.round(elo));
                                }
                            } catch {
                                // Non-blocking
                            }
                        })
                    );
                }

                // Fetch match metadata (map, score, game_mode) for indexed player_match_stats rows
                const statsRows = statsRes.data || [];
                const uniqueMatchIds = Array.from(
                    new Set(statsRows.map((r: any) => r.match_id).filter(Boolean))
                );
                const matchesById = new Map<any, any>();
                if (uniqueMatchIds.length > 0) {
                    const { data: matchRows } = await supabase
                        .from('matches')
                        .select('id, map, score_team1, score_team2, game_mode')
                        .in('id', uniqueMatchIds);
                    for (const m of matchRows || []) {
                        matchesById.set(m.id, m);
                    }
                }

                // Aggregate Premier rating + per-map stats per player
                const premierBySid = new Map<string, number>();
                const indexedCountBySid = new Map<string, number>();
                const mapBucketsBySid = new Map<
                    string,
                    Map<string, { matches: number; wins: number; losses: number; ties: number; ratingSum: number; ratingCount: number }>
                >();

                for (const row of statsRows) {
                    const sid = String(row.steam_id || '');
                    if (!sid) continue;
                    const m = matchesById.get(row.match_id);
                    const gameMode = m?.game_mode ? String(m.game_mode) : null;

                    if (!premierBySid.has(sid)) {
                        const premier = gameMode
                            ? (modeSafePremierRating(gameMode, row.premier_rating_after) ?? modeSafePremierRating(gameMode, row.premier_rating_before))
                            : (validPremierRatingOrNull(row.premier_rating_after) ?? validPremierRatingOrNull(row.premier_rating_before));
                        if (premier !== null) {
                            premierBySid.set(sid, premier);
                        }
                    }

                    if (!m) continue;
                    indexedCountBySid.set(sid, (indexedCountBySid.get(sid) || 0) + 1);

                    const normalizedMap = normalizeBatchMapName(m.map);
                    if (!normalizedMap) continue;

                    const s1 = m.score_team1;
                    const s2 = m.score_team2;
                    const hasScore = s1 != null && s2 != null;
                    const savedGroup = row.team_group;
                    const knownGroup = savedGroup === 0 || savedGroup === 1;
                    let outcome = String(row.result || '').toUpperCase();
                    if (hasScore && s1 === s2) {
                        outcome = 'TIE';
                    } else if (hasScore && knownGroup) {
                        outcome = (Number(s1) > Number(s2)) === (savedGroup === 0) ? 'WIN' : 'LOSS';
                    }

                    let playerMaps = mapBucketsBySid.get(sid);
                    if (!playerMaps) {
                        playerMaps = new Map();
                        mapBucketsBySid.set(sid, playerMaps);
                    }
                    let bucket = playerMaps.get(normalizedMap);
                    if (!bucket) {
                        bucket = { matches: 0, wins: 0, losses: 0, ties: 0, ratingSum: 0, ratingCount: 0 };
                        playerMaps.set(normalizedMap, bucket);
                    }
                    bucket.matches += 1;
                    if (outcome === 'WIN') bucket.wins += 1;
                    else if (outcome === 'LOSS') bucket.losses += 1;
                    else if (outcome === 'TIE') bucket.ties += 1;

                    const rating = finiteNonNegativeOrNull(row.rating);
                    if (rating !== null && rating > 0) {
                        bucket.ratingSum += rating;
                        bucket.ratingCount += 1;
                    }
                }

                const players = batchIds.map((sid) => {
                    const local = localBySid.get(sid);
                    const ghost = ghostBySid.get(sid);
                    const live = steamSummaryMap.get(sid);
                    const elo = faceitEloBySid.get(sid) ?? null;
                    const banInfo = banMap.get(sid);
                    const playerMaps = mapBucketsBySid.get(sid);

                    const maps: BatchMapSummary[] = [];
                    if (playerMaps) {
                        for (const [map, b] of playerMaps.entries()) {
                            const decided = b.wins + b.losses;
                            maps.push({
                                map,
                                matches: b.matches,
                                wins: b.wins,
                                losses: b.losses,
                                ties: b.ties,
                                winRate: decided > 0 ? Math.round((b.wins / decided) * 100) : null,
                                avgRating: b.ratingCount > 0 ? Math.round((b.ratingSum / b.ratingCount) * 100) / 100 : null,
                            });
                        }
                        maps.sort((a, b) => b.matches - a.matches || (b.winRate ?? -1) - (a.winRate ?? -1));
                    }

                    const withDecided = maps.filter((m) => m.winRate !== null);
                    const qualified = withDecided.filter((m) => m.wins + m.losses >= 2);
                    const rankPool = qualified.length > 0 ? qualified : withDecided;

                    const topMap = rankPool.length > 0
                        ? [...rankPool].sort((a, b) => (b.winRate ?? -1) - (a.winRate ?? -1) || b.matches - a.matches)[0]
                        : null;
                    const weakestPool = topMap ? rankPool.filter((m) => m.map !== topMap.map) : [];
                    const weakestMap = weakestPool.length > 0
                        ? [...weakestPool].sort((a, b) => (a.winRate ?? 101) - (b.winRate ?? 101) || b.matches - a.matches)[0]
                        : null;

                    return {
                        steamId: sid,
                        name: live?.name || local?.name || ghost?.name || `Player_${sid.slice(-4)}`,
                        avatar: live?.avatar || local?.avatar || ghost?.avatar || null,
                        status: live?.status || 'Offline',
                        statusTone: live?.tone || ('offline' as const),
                        registered: Boolean(local?.is_registered),
                        premierRating: premierBySid.get(sid) ?? null,
                        faceitElo: elo,
                        faceitLevel: faceitLevelFromElo(elo),
                        bans: {
                            checked: Boolean(banInfo),
                            vacBanned: Boolean(banInfo?.vacBanned),
                            vacBans: banInfo?.vacBans ?? 0,
                            gameBans: banInfo?.gameBans ?? 0,
                            daysSinceLastBan: banInfo?.daysSinceLastBan ?? 0,
                        },
                        indexedMatches: indexedCountBySid.get(sid) || 0,
                        topMap,
                        weakestMap,
                        maps,
                    };
                });

                res.setHeader('Cache-Control', 'no-store');
                return res.json({ players });
            } catch (error: any) {
                console.error('❌ Batch preview error:', error?.message || error);
                return res.status(500).json({ error: 'Failed to scan lobby players' });
            }
        }

        const { query } = req.query;
        if (!query || typeof query !== 'string') {
            return res.json(null);
        }
        const cleanedQuery = query.replace(/[\x00-\x1f\x7f]/g, '').trim();
        if (cleanedQuery.length < 2 || cleanedQuery.length > 200) {
            return res.json(null);
        }
        try {
            const results: Array<{
                steamId: string;
                name: string;
                avatar: string | null;
                status: string;
                statusTone: 'ingame' | 'online' | 'offline';
                premierRating: number | null;
                faceitElo: number | null;
                faceitLevel: number | null;
                registered?: boolean;
            }> = [];
            const seen = new Set<string>();

            // 0. Fast local DB search by nickname for instant results (e.g. "wxrst")
            const safeSearch = sanitizePostgrestFilterValue(cleanedQuery, 64);
            if (safeSearch.length >= 2 && !cleanedQuery.includes('steamcommunity.com') && !/^7656119\d{10}$/.test(cleanedQuery)) {
                try {
                    const { data: localPlayers } = await supabase
                        .from('players')
                        .select('steam_id, name, avatar, faceit_elo, is_registered')
                        .ilike('name', `%${safeSearch}%`)
                        .order('is_registered', { ascending: false })
                        .limit(6);

                    const localSids = (localPlayers || []).map((p: any) => String(p.steam_id)).filter(Boolean);
                    const premierBySid = new Map<string, number>();
                    if (localSids.length > 0) {
                        const { data: recentRanks } = await supabase
                            .from('player_match_stats')
                            .select('steam_id, premier_rating_after, premier_rating_before')
                            .in('steam_id', localSids)
                            .gt('premier_rating_after', 100)
                            .order('id', { ascending: false })
                            .limit(30);
                        for (const r of recentRanks || []) {
                            const sid = String(r.steam_id);
                            if (!premierBySid.has(sid)) {
                                const valid = validPremierRatingOrNull(r.premier_rating_after) ?? validPremierRatingOrNull(r.premier_rating_before);
                                if (valid !== null) {
                                    premierBySid.set(sid, valid);
                                }
                            }
                        }
                    }

                    // Optionally fetch live Steam persona state for matched local players
                    const personaBySid = new Map<string, { status: string; tone: 'ingame' | 'online' | 'offline' }>();
                    const apiKey = process.env.STEAM_API_KEY?.trim();
                    if (apiKey && localSids.length > 0) {
                        try {
                            const sRes = await fetch(
                                `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${encodeURIComponent(apiKey)}&steamids=${encodeURIComponent(localSids.join(','))}`,
                                { signal: AbortSignal.timeout(2200) }
                            );
                            if (sRes.ok) {
                                const sJson: any = await sRes.json();
                                for (const sp of sJson?.response?.players || []) {
                                    const sid = String(sp.steamid);
                                    if (sp.gameextrainfo) {
                                        personaBySid.set(sid, { status: `Playing ${sp.gameextrainfo}`, tone: 'ingame' });
                                    } else if (Number(sp.personastate) > 0) {
                                        personaBySid.set(sid, { status: 'Online', tone: 'online' });
                                    } else {
                                        personaBySid.set(sid, { status: 'Offline', tone: 'offline' });
                                    }
                                }
                            }
                        } catch {
                            // Non-blocking
                        }
                    }

                    for (const p of localPlayers || []) {
                        const sid = String(p.steam_id);
                        if (seen.has(sid)) continue;
                        seen.add(sid);
                        const elo = Number(p.faceit_elo || 0) > 0 ? Number(p.faceit_elo) : null;
                        const persona = personaBySid.get(sid);
                        results.push({
                            steamId: sid,
                            name: String(p.name || `Player_${sid.slice(-4)}`),
                            avatar: p.avatar || null,
                            status: persona?.status || 'Offline',
                            statusTone: persona?.tone || 'offline',
                            premierRating: premierBySid.get(sid) || null,
                            faceitElo: elo,
                            faceitLevel: faceitLevelFromElo(elo),
                            registered: Boolean(p.is_registered),
                        });
                    }
                } catch {
                    // Non-blocking
                }
            }

            let steamId = cleanedQuery;
            // 1. Resolve URL if needed (strip query/hash to prevent parameter injection)
            if (cleanedQuery.includes('steamcommunity.com')) {
                const withoutQuery = cleanedQuery.split(/[?#]/)[0];
                const parts = withoutQuery.split('/').filter(Boolean);
                steamId = parts[parts.length - 1] || '';
            }
            // 2. Resolve Vanity if needed — enforce strict vanity charset before outbound lookup
            if (!/^7656119\d{10}$/.test(steamId)) {
                if (/^[A-Za-z0-9_-]{2,64}$/.test(steamId)) {
                    const resolved = await resolveVanityName(steamId);
                    if (resolved)
                        steamId = resolved;
                }
            }
            if (/^7656119\d{10}$/.test(steamId) && !seen.has(steamId)) {
                const steamData = await getSteamPlayer(steamId);
                if (steamData) {
                    const elo = Number(steamData.faceit?.elo || 0) > 0 ? Number(steamData.faceit.elo) : null;
                    const premier = validPremierRatingOrNull((steamData as any)?.premierRating);
                    const gameInfo = (steamData as any)?.gameextrainfo;
                    const personaState = Number((steamData as any)?.personastate ?? 0);
                    const status = gameInfo ? `Playing ${gameInfo}` : personaState > 0 ? 'Online' : 'Offline';
                    const statusTone: 'ingame' | 'online' | 'offline' = gameInfo ? 'ingame' : personaState > 0 ? 'online' : 'offline';

                    seen.add(steamId);
                    results.unshift({
                        steamId,
                        name: steamData.name,
                        avatar: steamData.avatar || null,
                        status,
                        statusTone,
                        premierRating: premier,
                        faceitElo: elo,
                        faceitLevel: faceitLevelFromElo(elo),
                    });

                    // Sync to DB in background
                    void Promise.resolve(supabase.from('players').upsert({
                        steam_id: steamId,
                        name: steamData.name,
                        avatar: steamData.avatar,
                        kd: steamData.faceit?.kd || 0,
                        faceit_elo: steamData.faceit?.elo || 0,
                        level: steamData.steamLevel || 1,
                        wins: steamData.wins || 0,
                        updated_at: new Date()
                    }, { onConflict: 'steam_id' })).catch(() => {});
                }
            }

            if (results.length === 0) {
                return res.json(null);
            }

            const first = results[0];
            res.json({
                steamId: first.steamId,
                name: first.name,
                avatar: first.avatar,
                cs2Rank: first.faceitElo ? `Elo ${first.faceitElo}` : first.premierRating ? `Premier ${first.premierRating}` : 'CS2',
                status: first.status,
                results,
            });
        }
        catch (error: any) {
            console.error("❌ Preview error:", error.message);
            res.json(null);
        }
    });
}
export function registerLeaderboard(app: Express, { supabase }: Pick<ServerDependencies, 'supabase'>) {
    const leaderboardCache = new Map<string, { data: any[]; expiresAt: number }>();
    app.get('/api/leaderboard', async (req, res) => {
        try {
            const mode = String(req.query.mode || 'premier');
            if (!['premier', 'competitive', 'wingman'].includes(mode)) return res.status(400).json({ error: 'Invalid leaderboard mode' });
            const cached = leaderboardCache.get(mode);
            if (cached && cached.expiresAt > Date.now()) {
                res.setHeader('Cache-Control', 'no-store');
                return res.json(cached.data);
            }
            const { data, error } = await supabase.rpc('latest_leaderboard', { requested_mode: mode });
            if (error || !Array.isArray(data)) throw new Error('Leaderboard unavailable');
            const steamIds = data.map((row: any) => String(row.steamId || row.steam_id || '')).filter(isValidSteamId64);
            const isPlaceholderName = (name?: string | null) => !name || name === 'Unknown' || /^Player[_\s]\d{4}$/i.test(String(name).trim());
            const missingSids = data
                .filter((row: any) => {
                    const sid = String(row.steamId || row.steam_id || '');
                    return isValidSteamId64(sid) && (isPlaceholderName(row.name) || !row.avatar);
                })
                .map((row: any) => String(row.steamId || row.steam_id));

            let regSet = new Set<string>();
            const steamSummaryMap = new Map<string, { name: string; avatar: string }>();
            const apiKey = process.env.STEAM_API_KEY?.trim();

            await Promise.all([
                steamIds.length > 0
                    ? supabase
                        .from('players')
                        .select('steam_id')
                        .in('steam_id', steamIds)
                        .eq('is_registered', true)
                        .then(({ data: regRows }) => {
                            regSet = new Set((regRows || []).map((r: any) => String(r.steam_id)));
                        })
                    : Promise.resolve(),
                apiKey && missingSids.length > 0
                    ? (async () => {
                        try {
                            const uniqueMissing = Array.from(new Set(missingSids)).slice(0, 100);
                            const resp = await fetch(
                                `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${encodeURIComponent(apiKey)}&steamids=${encodeURIComponent(uniqueMissing.join(','))}`,
                                { signal: AbortSignal.timeout(3000) }
                            );
                            if (!resp.ok) return;
                            const json: any = await resp.json();
                            const upserts: Array<{ steam_id: string; name: string; avatar: string }> = [];
                            for (const sp of json?.response?.players || []) {
                                const sid = String(sp.steamid || '');
                                const name = String(sp.personaname || '').trim();
                                const avatar = String(sp.avatarfull || sp.avatar || '').trim();
                                if (!sid || !name) continue;
                                steamSummaryMap.set(sid, { name, avatar });
                                upserts.push({ steam_id: sid, name, avatar });
                            }
                            if (upserts.length > 0) {
                                void Promise.resolve(
                                    supabase.from('ghost_profiles').upsert(upserts, { onConflict: 'steam_id' })
                                ).catch(() => {});
                            }
                        } catch {
                            // Non-blocking: fall back to existing rows on Steam API timeout
                        }
                    })()
                    : Promise.resolve(),
            ]);

            const enriched = data
                .filter((row: any) => {
                    if (mode === 'premier') {
                        return validPremierRatingOrNull(row.rating) !== null;
                    }
                    return validCompetitiveRankOrNull(row.rating) !== null;
                })
                .map((row: any) => {
                    const sid = String(row.steamId || row.steam_id || '');
                    const resolved = steamSummaryMap.get(sid);
                    return {
                        ...row,
                        rating: mode === 'premier' ? validPremierRatingOrNull(row.rating) : validCompetitiveRankOrNull(row.rating),
                        ...('kd' in row ? { kd: finiteNonNegativeOrNull(row.kd) } : {}),
                        ...('adr' in row ? { adr: finiteNonNegativeOrNull(row.adr) } : {}),
                        ...('hs_percent' in row ? { hs_percent: finitePercentOrNull(row.hs_percent) } : {}),
                        ...('win_rate' in row ? { win_rate: finitePercentOrNull(row.win_rate) } : {}),
                        name: resolved?.name || row.name,
                        avatar: resolved?.avatar || row.avatar,
                        registered: regSet.has(sid),
                    };
                });
            leaderboardCache.set(mode, { data: enriched, expiresAt: Date.now() + 60_000 });
            res.setHeader('Cache-Control', 'no-store');
            res.json(enriched);
        }
        catch (e: any) {
            console.error('[API] Leaderboard Error:', e);
            res.status(500).json({ error: "Internal Server Error" });
        }
    });
}
