import { MAP_ID_TO_NAME } from './rankDetails';
import { versionedPreaim } from '../../lib/reviewSignals';
import {
    finiteNonNegativeOrNull,
    finitePercentOrNull,
    finitePositiveOrNull,
    modeSafePremierRating,
    safeUnixSeconds,
    validCompetitiveRankOrNull,
} from '../../lib/playerMetrics';
import type { ServerDependencies } from '../types';
export type SteamPlayer = NonNullable<Awaited<ReturnType<ServerDependencies['getSteamPlayer']>>>;
export async function loadProfileHistory({ steamData, player, steamId }: {
    steamData: SteamPlayer;
    player: any;
    steamId: string;
}, { supabase, fetchSteamMatches }: Pick<ServerDependencies, 'supabase' | 'fetchSteamMatches'>) {
    // --- Fetch Matches (FACEIT + OFFICIAL + INTERNAL) ---
    const faceitMatches = Array.isArray((steamData.faceit as any)?.recentMatches)
        ? (steamData.faceit as any).recentMatches
        : [];
    let officialMatches: any[] = [];
    if (player?.auth_code) {
        officialMatches = await fetchSteamMatches(steamId, player.auth_code);
    }
    let matchSteamId = steamId;
    // Check if we have data for this SteamID in our stats
    const { count: statsCount } = await supabase
        .from('player_match_stats')
        .select('id', { count: 'exact', head: true })
        .eq('steam_id', steamId);
    if (!statsCount || statsCount === 0) {
        // If we don't have matches for the ID, maybe we have them under a ghost name?
        // (Legacy fallback, but let's keep it scoped to real ID primarily)
        const { data: ghostRow } = await supabase
            .from('ghost_profiles')
            .select('steam_id')
            .eq('steam_id', steamId) // Direct ID match is best
            .maybeSingle();
        if (ghostRow) {
            matchSteamId = ghostRow.steam_id;
            console.log(`[Profile] Resolved ${steamId} via Ghost Profile`);
        }
    }
    const stored = await loadStoredProfileHistory(matchSteamId, { supabase });
    return { ...stored, officialMatches, faceitMatches };
}

export async function loadStoredProfileHistory(
    matchSteamId: string,
    { supabase }: Pick<ServerDependencies, 'supabase'>,
    includeTelemetry = true,
) {
    console.log(`[Profile] Fetching matches for matchSteamId: ${matchSteamId}`);
    // Fetch stats first
    const { data: dbStatsRows, error: dbMatchError } = await supabase
        .from('player_match_stats')
        .select('match_id, result, kills, deaths, assists, first_kills, first_deaths, adr, kast, headshots, hs_percent, accuracy, shots_fired, rating, premier_rating_after, team_number, team_group, avg_time_to_damage, avg_reaction_time, avg_crosshair_dist, preaim_percent, wallbang_kills, smoke_kills, clutch_1v1, clutch_1v2, clutch_1v3, clutch_1v4, clutch_1v5, kills_3, kills_4, kills_5')
        .order('id', { ascending: false })
        .eq('steam_id', matchSteamId)
        .limit(1000);
    if (dbMatchError) {
        console.error(`[Profile] ❌ Database error fetching matches for ${matchSteamId}:`, dbMatchError.message);
        if (dbMatchError.message.includes('fetch failed')) {
            console.warn(`[Profile] ⚠️ Network failure: Project ${process.env.SUPABASE_URL} is unreachable.`);
        }
    }
    console.log(`[Profile] ${dbStatsRows?.length || 0} internal records retrieved.`);
    // Fetch matches for these stats separately to avoid join errors
    const matchIds = dbStatsRows?.map(s => s.match_id).filter(Boolean) || [];
    const matchColumns = 'id, map, played_at, score_team1, score_team2, match_id, share_code, game_mode, tick_rate, server_region, match_duration';
    // The full replay telemetry is only needed after the saved results have rendered.
    const { data: dbMatchesData } = matchIds.length
        ? await supabase.from('matches')
            .select(includeTelemetry ? `${matchColumns}, round_history` : matchColumns)
            .in('id', matchIds)
        : { data: [] };
    console.log(`[Profile] Found ${dbMatchesData?.length || 0} matching match summaries`);
    const matchesMap = new Map<string, any>(dbMatchesData?.map(m => [m.id, m] as const) || []);
    const internalizedMatches = (dbStatsRows || []).map((dbm: any) => {
        const m = matchesMap.get(dbm.match_id);
        if (!m)
            return null;
        const s1 = m.score_team1 || 0;
        const s2 = m.score_team2 || 0;
        const hasScore = m.score_team1 != null && m.score_team2 != null;
        const savedGroup = dbm.team_group;
        const knownGroup = savedGroup === 0 || savedGroup === 1;
        let playerGroup = knownGroup ? savedGroup : null;
        if (!knownGroup && hasScore && s1 !== s2 && ['WIN', 'LOSS'].includes(dbm.result)) {
            const winningGroup = s1 > s2 ? 0 : 1;
            playerGroup = dbm.result === 'WIN' ? winningGroup : 1 - winningGroup;
        }
        const score = hasScore ? (playerGroup === 1 ? `${s2}–${s1}` : `${s1}–${s2}`) : '—';
        let calculatedResult = dbm.result;
        if (hasScore && s1 === s2)
            calculatedResult = 'TIE';
        else if (hasScore && knownGroup)
            calculatedResult = (s1 > s2) === (savedGroup === 0) ? 'WIN' : 'LOSS';
        const hitStats = m.round_history?.playerHitStats?.[matchSteamId];
        const headHits = hitStats && typeof hitStats.head === 'number' && Number.isFinite(hitStats.head) ? hitStats.head : null;
        const headAccuracy = Number(dbm.shots_fired) > 0 && headHits != null && headHits >= 0
            ? Math.min(100, Math.round((headHits / Number(dbm.shots_fired)) * 1000) / 10)
            : null;
        const gameMode = m.game_mode || 'competitive';
        const hsPercentVal = finitePercentOrNull(dbm.hs_percent);
        return {
            id: m.id,
            shareCode: m.share_code || m.match_id,
            map: m.map || null, // null = not parsed yet
            gameMode,
            time: safeUnixSeconds(m.played_at),
            result: calculatedResult,
            score,
            kills: dbm.kills,
            deaths: dbm.deaths,
            assists: dbm.assists,
            ...(dbm.first_kills != null ? { firstKills: dbm.first_kills } : {}),
            ...(dbm.first_deaths != null ? { firstDeaths: dbm.first_deaths } : {}),
            adr: finiteNonNegativeOrNull(dbm.adr),
            kast: finitePercentOrNull(dbm.kast),
            rating: finiteNonNegativeOrNull(dbm.rating),
            premierRating: modeSafePremierRating(gameMode, dbm.premier_rating_after),
            hs: hsPercentVal !== null ? `${hsPercentVal}%` : null,
            hsPercent: hsPercentVal,
            ...(headAccuracy !== null ? { headAccuracy } : {}),
            accuracy: Number(dbm.shots_fired) > 0 ? finitePercentOrNull(dbm.accuracy) : null,
            tickRate: m.tick_rate,
            region: m.server_region,
            duration: m.match_duration,
            ttd: finitePositiveOrNull(dbm.avg_time_to_damage),
            reaction: finitePositiveOrNull(dbm.avg_reaction_time),
            chp: finiteNonNegativeOrNull(dbm.avg_crosshair_dist),
            preaim: versionedPreaim(dbm.preaim_percent, m.round_history?.reviewEvidenceByPlayer?.[matchSteamId]),
            wallbangKills: dbm.wallbang_kills ?? null,
            smokeKills: dbm.smoke_kills ?? null,
            multiKills: {
                k3: dbm.kills_3 || 0,
                k4: dbm.kills_4 || 0,
                k5: dbm.kills_5 || 0,
            },
            clutches: {
                v1: dbm.clutch_1v1 || 0,
                v2: dbm.clutch_1v2 || 0,
                v3: dbm.clutch_1v3 || 0,
                v4: dbm.clutch_1v4 || 0,
                v5: dbm.clutch_1v5 || 0,
            },
            weaponStats: m.round_history?.playerWeaponStats?.[matchSteamId] || {},
            utilityStats: m.round_history?.playerUtilityStats?.[matchSteamId] || null,
            reviewEvidence: m.round_history?.reviewEvidenceByPlayer?.[matchSteamId] ?? null,
            metricQuality: m.round_history?.metricQuality
                ? {
                    version: m.round_history.metricQuality.version,
                    status: m.round_history.metricQuality.status,
                    adr: m.round_history.metricQuality.adr,
                    kast: m.round_history.metricQuality.kast,
                }
                : null,
            source: 'INTERNAL'
        };
    }).filter(Boolean);
    return { matchSteamId, dbStatsRows, matchIds, matchesMap, internalizedMatches };
}
export async function mergeProfileHistory({ internalizedMatches, officialMatches, faceitMatches = [], matchSteamId }: Pick<Awaited<ReturnType<typeof loadProfileHistory>>, 'internalizedMatches' | 'officialMatches' | 'faceitMatches' | 'matchSteamId'>, { supabase }: Pick<ServerDependencies, 'supabase'>) {
    // --- Deduplicate and sort all sources --- 
    // PRECEDENCE: INTERNAL (with stats) > FACEIT > OFFICIAL (Steam metadata only) > CRAWLER (Queued)
    const dedupeMap = new Map();
    // 1. Internal matches (highest precedence)
    internalizedMatches.forEach(m => {
        const dKey = (m.shareCode || m.id)?.toString();
        if (dKey)
            dedupeMap.set(dKey, m);
    });
    // 1.5 FACEIT matches
    faceitMatches.forEach((m: any) => {
        const fid = (m?.id || m?.matchId)?.toString();
        if (fid && !dedupeMap.has(fid)) {
            dedupeMap.set(fid, m);
        }
    });
    // 2. Official matches
    officialMatches.forEach(m => {
        const mid = m.shareCode || m.id || (m as any).matchId;
        if (mid) {
            const dKey = mid.toString();
            if (!dedupeMap.has(dKey)) {
                dedupeMap.set(dKey, {
                    ...m,
                    id: mid.toString(), // Ensure ID is the Share Code
                    status: 'SYNCING',
                    kills: 0, deaths: 0, assists: 0, adr: 0, rating: 0,
                    score: m.score || '---',
                    result: m.result || 'TIE',
                    source: 'OFFICIAL'
                });
            }
        }
    });
    // 3. Crawler Queued matches (user_share_codes)
    const { data: queuedResults } = await supabase
        .from('user_share_codes')
        .select('share_code, created_at, processed, fail_reason')
        .eq('steam_id', matchSteamId.toString())
        .order('created_at', { ascending: false })
        .limit(100);
    const pendingCodes = (queuedResults || []).filter(q => !q.processed || q.fail_reason);
    const { data: importedMetadata } = pendingCodes.length
        ? await supabase.from('matches').select('id, share_code, map, played_at, game_mode, score_team1, score_team2')
            .in('share_code', pendingCodes.map(q => q.share_code))
        : { data: [] };
    const metadataByCode = new Map(importedMetadata?.map(m => [m.share_code, m] as const));
    console.log(`[Profile] Syncing: ${queuedResults?.length || 0} queued matches found for ${matchSteamId}`);
    pendingCodes.forEach(q => {
        const dKey = q.share_code.toString();
        if (q.share_code.includes('AAAAA-AAAAA'))
            return;
        const metadata = metadataByCode.get(dKey);
        const qAgeDays = (Date.now() - new Date(q.created_at).getTime()) / (1000 * 60 * 60 * 24);
        if (!metadata && qAgeDays > 22)
            return;
        if (!dedupeMap.has(dKey)) {
            dedupeMap.set(dKey, {
                id: metadata?.id || q.share_code,
                shareCode: q.share_code,
                map: metadata?.map || 'Unknown',
                gameMode: metadata?.game_mode,
                status: q.fail_reason ? 'ANALYSIS_UNAVAILABLE' : 'SYNCING',
                retryAvailable: Boolean(q.fail_reason),
                time: safeUnixSeconds(metadata?.played_at || q.created_at),
                kills: 0, deaths: 0, assists: 0, adr: 0, rating: 0,
                score: metadata ? `${metadata.score_team1}–${metadata.score_team2}` : '—',
                result: 'TBD',
                source: 'CRAWLER'
            });
        }
    });
    return dedupeMap;
}
export function decorateProfileHistory(dedupeMap: Map<any, any>, steamData: Pick<SteamPlayer, 'perMapRanks'>) {
    const allMatches = Array.from(dedupeMap.values())
        .map(m => {
        const isPremier = String(m.gameMode || '').toLowerCase() === 'premier';
        const sanitized = 'premierRating' in m
            ? { ...m, premierRating: modeSafePremierRating(m.gameMode, m.premierRating) }
            : m;
        // Never leak competitive map rank IDs (1..18) into premierRating; expose separately as competitiveRank
        if (!isPremier && String(m.gameMode || '').toLowerCase() === 'competitive') {
            const normalizedMap = (m.map || '').toLowerCase();
            const liveRankForMap = steamData.perMapRanks?.find((r: any) => {
                const mapName = MAP_ID_TO_NAME[r.map] || '';
                return mapName && normalizedMap.includes(mapName.toLowerCase().replace('de_', ''));
            });
            const compRank = validCompetitiveRankOrNull(liveRankForMap?.rank);
            if (compRank !== null) {
                return { ...sanitized, competitiveRank: compRank };
            }
        }
        return sanitized;
    })
        .sort((a, b) => (b.time || 0) - (a.time || 0));
    console.log(`[Profile] ✅ Finalized ${allMatches.length} matches with live map rank injection.`);
    return allMatches;
}
