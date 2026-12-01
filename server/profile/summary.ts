import type { ServerDependencies } from '../types';
import type { SteamPlayer, loadProfileHistory } from './history';
import { MIN_PROFILE_MATCHES } from '../../src/lib/profileSample';
import { hasConfirmedResult } from '../../lib/matchResult';
import {
    finiteNonNegativeOrNull,
    finitePercentOrNull,
    firstFiniteNonNegative,
    firstFinitePositive,
} from '../../lib/playerMetrics';
import { calculateMapSkillRating } from './rankDetails';
export async function loadMapSkillData(matchSteamId: string, { supabase }: Pick<ServerDependencies, 'supabase'>) {
    // --- Calculate Per-Map MSR (True Skill Rating) ---
    const { data: mapPerformance } = await supabase
        .from('player_match_stats')
        .select('rating, kd, adr, kast, matches(map)')
        .eq('steam_id', matchSteamId);
    const mapStatsMap = new Map();
    (mapPerformance || []).forEach((ps: any) => {
        const mapName = ps.matches?.map;
        if (!mapName)
            return;
        if (!mapStatsMap.has(mapName)) {
            mapStatsMap.set(mapName, { count: 0, rating: 0, kd: 0, adr: 0, kast: 0 });
        }
        if (typeof ps.rating !== 'number' || !Number.isFinite(ps.rating) || ps.rating <= 0
            || ![ps.kd, ps.adr, ps.kast].every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0)
            || ps.kast > 100)
            return;
        const entry = mapStatsMap.get(mapName);
        entry.count++;
        entry.rating += ps.rating || 0;
        entry.kd += ps.kd || 0;
        entry.adr += ps.adr || 0;
        entry.kast += ps.kast || 0;
    });
    const ratedSkillData = Array.from(mapStatsMap.entries()).map(([map, s]) => ({
        map,
        msr: s.count < MIN_PROFILE_MATCHES ? null : calculateMapSkillRating({
            rating: s.rating / s.count,
            kd: s.kd / s.count,
            adr: s.adr / s.count,
            kast: s.kast / s.count
        }),
        matchCount: s.count
    }));
    return ratedSkillData;
}
export async function loadProfileSummary({ internalizedMatches, dbProfile, steamData, allMatches }: {
    internalizedMatches: Awaited<ReturnType<typeof loadProfileHistory>>['internalizedMatches'];
    dbProfile: any;
    steamData: SteamPlayer;
    allMatches: any[];
}, { supabase }: Pick<ServerDependencies, 'supabase'>, matchSteamId: string) {
    const preaimSamples = internalizedMatches.flatMap(match => match && typeof match.preaim === 'number' && Number.isFinite(match.preaim) ? [match.preaim] : []);
    // Calculate advanced averages from database if available, otherwise fallback to external if reasonable
    // Preserves genuine 0 values and keeps missing/non-finite metrics as null (never fake 0 or NaN)
    const finalStats = {
        kd: firstFiniteNonNegative(dbProfile?.avg_kd, steamData.computedStats?.kd),
        hs: firstFiniteNonNegative(dbProfile?.avg_hs, steamData.computedStats?.hs),
        adr: firstFiniteNonNegative(dbProfile?.avg_adr, steamData.computedStats?.adr),
        kast: finitePercentOrNull(dbProfile?.avg_kast),
        accuracy: firstFiniteNonNegative(dbProfile?.avg_accuracy, steamData.computedStats?.accuracy),
        ttd: firstFinitePositive(dbProfile?.avg_ttd, steamData.computedStats?.ttd),
        reaction: firstFinitePositive(dbProfile?.avg_reaction, steamData.computedStats?.reaction),
        chp: firstFiniteNonNegative(dbProfile?.avg_crosshair, steamData.computedStats?.chp),
        preaim: preaimSamples.length >= 10 ? preaimSamples.reduce((sum, value) => sum + value, 0) / preaimSamples.length : null,
        rating: firstFiniteNonNegative(dbProfile?.avg_rating, steamData.computedStats?.hltv),
        avgTeamDamage: finiteNonNegativeOrNull(dbProfile?.avg_team_damage) ?? 0,
        toxicMessagesTotal: finiteNonNegativeOrNull(dbProfile?.toxic_messages_total) ?? 0,
    };
    // Total multi-kills and other advanced data from player_match_stats directly
    const { data: rawAggregates } = await supabase
        .from('player_match_stats')
        .select('kills, wallbang_kills, smoke_kills, clutch_1v1, clutch_1v2, clutch_1v3, clutch_1v4, clutch_1v5, kills_3, kills_4, kills_5')
        .eq('steam_id', matchSteamId);
    let killsSum = 0;
    let wallbangSum = 0;
    let smokeSum = 0;
    let k3 = 0, k4 = 0, k5 = 0;
    let v1 = 0, v2 = 0, v3 = 0, v4 = 0, v5 = 0;
    for (const curr of rawAggregates || []) {
        killsSum += curr.kills || 0;
        wallbangSum += curr.wallbang_kills || 0;
        smokeSum += curr.smoke_kills || 0;
        k3 += curr.kills_3 || 0;
        k4 += curr.kills_4 || 0;
        k5 += curr.kills_5 || 0;
        v1 += curr.clutch_1v1 || 0;
        v2 += curr.clutch_1v2 || 0;
        v3 += curr.clutch_1v3 || 0;
        v4 += curr.clutch_1v4 || 0;
        v5 += curr.clutch_1v5 || 0;
    }
    const aggregates = {
        total_kills: killsSum,
        wallbang: killsSum > 0 ? (wallbangSum / killsSum) * 100 : 0,
        smoke: killsSum > 0 ? (smokeSum / killsSum) * 100 : 0,
        multiKills: { k3, k4, k5 },
        clutches: { v1, v2, v3, v4, v5 }
    };
    const accountStatus = steamData.banCheckAvailable
        ? (steamData.isBanned ? 'BAN_RECORDED' : 'NO_BAN_REPORTED')
        : 'UNAVAILABLE';
    // --- Behavioral Analysis (Rolling 30-Match Toxicity Meter) ---
    const behavioralAnomalies: string[] = [];
    let behavioralScore = 100;
    // Use rolling 30-match average for more dynamic behavioral scoring
    const rollingTeamDamage = finalStats.avgTeamDamage || 0;
    const rollingToxicTotal = finalStats.toxicMessagesTotal || 0;
    if (rollingTeamDamage > 20) {
        behavioralAnomalies.push("HIGH_TEAM_DAMAGE");
        behavioralScore -= Math.min(40, (rollingTeamDamage - 20) * 2);
    }
    if (rollingToxicTotal > 0) {
        // Calculation based on the smaller of (total matches or 30 window)
        const windowSize = Math.min(dbProfile?.total_matches || 1, 30);
        const toxicPerMatch = rollingToxicTotal / windowSize;
        if (toxicPerMatch > 0.1) {
            behavioralAnomalies.push("TOXIC_COMMUNICATION_REPORTS");
            behavioralScore -= Math.min(50, toxicPerMatch * 100);
        }
    }
    behavioralScore = Math.max(0, behavioralScore);
    // --- Compute Map Win/Loss Stats from matches ---
    const mapWinLossMap: Record<string, {
        wins: number;
        losses: number;
        ties: number;
        totalRating: number;
        ratingCount: number;
        count: number;
    }> = {};
    allMatches.forEach((m: any) => {
        if (!m.map)
            return;
        const mapKey = m.map.toLowerCase();
        if (!mapWinLossMap[mapKey])
            mapWinLossMap[mapKey] = { wins: 0, losses: 0, ties: 0, totalRating: 0, ratingCount: 0, count: 0 };
        if (m.result === 'WIN')
            mapWinLossMap[mapKey].wins++;
        else if (m.result === 'LOSS')
            mapWinLossMap[mapKey].losses++;
        else
            mapWinLossMap[mapKey].ties++;
        const rated = hasConfirmedResult(m) ? finiteNonNegativeOrNull(m.rating) : null;
        if (rated !== null) {
            mapWinLossMap[mapKey].totalRating += rated;
            mapWinLossMap[mapKey].ratingCount++;
        }
        mapWinLossMap[mapKey].count++;
    });
    const mapStats = Object.entries(mapWinLossMap).map(([map, s]) => ({
        map, wins: s.wins, losses: s.losses, ties: s.ties,
        avgRating: s.ratingCount > 0 ? (s.totalRating / s.ratingCount) : 0,
        matches: s.count
    })).sort((a, b) => b.matches - a.matches);
    // --- Recent Form (last 10 results) & Win Rate ---
    const confirmedMatches = allMatches.filter(hasConfirmedResult);
    const recentForm = confirmedMatches.slice(0, 10).map((m: any) => m.result === 'WIN' ? 1 : m.result === 'TIE' ? 2 : 0);
    let totalW = 0, totalL = 0, totalT = 0;
    for (const m of confirmedMatches) {
        if (m.result === 'WIN')
            totalW++;
        else if (m.result === 'LOSS')
            totalL++;
        else if (m.result === 'TIE')
            totalT++;
    }
    const winRate = confirmedMatches.length > 0 ? (totalW / confirmedMatches.length) * 100 : null;
    return { finalStats, aggregates, accountStatus, behavioralAnomalies, behavioralScore, mapStats, recentForm, totalW, totalL, totalT, winRate };
}
