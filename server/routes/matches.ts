import { fetchEncounterBans, fetchFaceitBans, type FaceitBanRecord } from '../profile/encounters';
import type { Express } from 'express';
import type { ServerDependencies } from '../types';
import { requireOwner, validShareCode, validSteamId } from '../../lib/apiSecurity';
import { matchPremierRating, resolveMatchTeam } from '../../lib/matchDisplay';
import { finiteNonNegativeOrNull, finitePercentOrNull, finitePositiveOrNull } from '../../lib/playerMetrics';
import { versionedPreaim } from '../../lib/reviewSignals';
export function registerManualMatchAnalysis(app: Express, { supabase, demoQueue }: Pick<ServerDependencies, 'supabase' | 'demoQueue'>) {
    app.post('/api/matches/analyze', async (req: any, res) => {
        if (!req.isAuthenticated())
            return res.status(401).json({ error: 'Unauthorized' });
        const { shareCode } = req.body;
        const steamId = req.user.id || req.user._json?.steamid;
        if (!validSteamId(steamId))
            return res.status(401).json({ error: 'Unauthorized' });
        if (!validShareCode(shareCode))
            return res.status(400).json({ error: "Missing share code" });
        try {
            console.log(`[POST /api/matches/analyze] 🔍 New analysis request: ${shareCode} from ${steamId}`);
            // 1. Add to shared codes table without overwriting another user's ownership or re-queueing active/done matches
            const { data: inserted, error: upsertErr } = await supabase.from('user_share_codes').upsert({
                steam_id: steamId,
                share_code: shareCode,
                processed: false
            }, { onConflict: 'share_code', ignoreDuplicates: true }).select('share_code').maybeSingle();
            if (upsertErr)
                throw upsertErr;
            if (!inserted) {
                const retry = await supabase.from('user_share_codes')
                    .update({ processed: false, fail_reason: null, processed_at: null })
                    .eq('share_code', shareCode).eq('steam_id', steamId)
                    .eq('processed', true).not('fail_reason', 'is', null)
                    .select('share_code').maybeSingle();
                if (retry.error)
                    throw retry.error;
                if (!retry.data)
                    return res.status(409).json({ error: 'Match already submitted' });
            }
            // 2. Push to queue
            console.log(`[POST /api/matches/analyze] 🏗️ Adding to Forensic Queue...`);
            await demoQueue.add('process-manual', { shareCode, steamId }, {
                attempts: 5,
                backoff: { type: 'exponential', delay: 10000 }
            });
            console.log(`[POST /api/matches/analyze] ✅ Job Finalized (${shareCode})`);
            res.json({ success: true, message: "Match added to analysis queue" });
        }
        catch (error: any) {
            res.status(500).json({ error: "Internal Server Error" });
        }
    });
}
export function registerMatchSubmission(app: Express, { supabase }: Pick<ServerDependencies, 'supabase'>) {
    app.post('/api/match/submit', requireOwner(req => req.body?.steamId), async (req, res) => {
        const { shareCode, steamId } = req.body;
        if (!validShareCode(shareCode) || !validSteamId(steamId))
            return res.status(400).json({ error: "Missing shareCode or steamId" });
        try {
            console.log(`[API] 📥 Manual match submission: ${shareCode} for ${steamId}`);
            // 1. Save to DB for recovery/tracking
            const { data: inserted, error: upsertErr } = await supabase
                .from('user_share_codes')
                .upsert({
                share_code: shareCode,
                steam_id: steamId,
                processed: false,
                created_at: new Date()
            }, { onConflict: 'share_code', ignoreDuplicates: true }).select('share_code').maybeSingle();
            if (upsertErr)
                throw upsertErr;
            if (!inserted) {
                const retry = await supabase.from('user_share_codes')
                    .update({ processed: false, fail_reason: null, processed_at: null })
                    .eq('share_code', shareCode).eq('steam_id', steamId)
                    .eq('processed', true).not('fail_reason', 'is', null)
                    .select('share_code').maybeSingle();
                if (retry.error)
                    throw retry.error;
                if (!retry.data)
                    return res.status(409).json({ error: 'Match already submitted' });
            }
            // 2. Queue for immediate analysis
            const { queueMatchAnalysis } = await import('../../lib/matchQueue');
            await queueMatchAnalysis(shareCode, steamId);
            res.json({ success: true, message: "Match queued for analysis. It should appear in your profile shortly." });
        }
        catch (error: any) {
            console.error("[API] Submit Error:", error.message);
            res.status(500).json({ error: "Failed to queue match analysis." });
        }
    });
}
const MATCH_CACHE_TTL_MS = 60_000;
const MATCH_CACHE_MAX_ENTRIES = 100;
export const MIN_TRUST_MATCHES = 10;

const INVISIBLE_NAME_CHARS =
    /[\u0000-\u001F\u007F-\u009F\u00A0\u034F\u115F\u1160\u17B4\u17B5\u180E\u2000-\u200F\u2028-\u202F\u205F\u2060-\u206F\u2800\u3000\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFFD]/g;

export function sanitizeMatchPlayerName(name: string | null | undefined, fallbackSteamId: string): string {
    const stripped = (name || '').replace(INVISIBLE_NAME_CHARS, '').trim();
    return /\S/.test(stripped) ? stripped : fallbackSteamId;
}

export interface MatchTrustScoreInput {
    careerCount: number;
    registered: boolean;
    vacBanned: boolean;
    faceitBans: FaceitBanRecord[];
    flags: Array<{ type: string; severity: 'high' | 'medium' | 'low'; description: string }>;
    reputation?: { score: number; votes: number } | null;
}

export function computeMatchTrustScore(input: MatchTrustScoreInput): { tr: number | null; trSample: number } {
    const careerCount = Math.max(1, Math.floor(Number.isFinite(input.careerCount) ? input.careerCount : 0));
    const hasHardFaceitBan = input.faceitBans.some((fb) =>
        /cheat|evasion|platform abuse|boost|match.?fix|win.?trad/i.test(String(fb.reason || ''))
    );
    const hasHardAccountBan = Boolean(input.vacBanned) || hasHardFaceitBan;
    const hasSufficientSample = careerCount >= MIN_TRUST_MATCHES;

    if (!hasSufficientSample && !hasHardAccountBan) {
        return { tr: null, trSample: careerCount };
    }

    // Do not drop Trust Score from single-match outliers when careerCount < 10
    const scoredFlags = hasSufficientSample
        ? input.flags
        : input.flags.filter((f) => f.type !== 'Match Autoflag');
    const highCount = scoredFlags.filter((f) => f.severity === 'high').length;
    const medCount = scoredFlags.filter((f) => f.severity === 'medium').length;
    const lowCount = scoredFlags.filter((f) => f.severity === 'low').length;
    const startBase = hasSufficientSample || input.registered ? 100 : 95;
    let base = startBase - highCount * 55 - medCount * 25 - lowCount * 10;
    if (input.reputation && input.reputation.votes > 0 && Number.isFinite(input.reputation.score)) {
        base = Math.round(base * 0.8 + input.reputation.score * 0.2);
    }
    return {
        tr: Math.max(5, Math.min(100, Math.round(base))),
        trSample: careerCount,
    };
}

export function registerMatchDetails(app: Express, { supabase, resolveSteamProfiles }: Pick<ServerDependencies, 'supabase' | 'resolveSteamProfiles'>) {
    const matchDetailCache = new Map<string, { payload: any; expiresAt: number }>();
    app.get('/api/matches/:matchId', async (req, res) => {
        try {
            const { matchId } = req.params;
            const isShareCode = typeof matchId === 'string' && /^CSGO(?:-[A-Za-z0-9]{5}){5}$/.test(matchId);
            const isUUID = typeof matchId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(matchId);
            const isNumericMatchId = typeof matchId === 'string' && /^\d{1,24}$/.test(matchId);
            const isFaceitMatchId = typeof matchId === 'string' && /^1-[0-9a-f-]{8,64}$/i.test(matchId);
            if (!isShareCode && !isUUID && !isNumericMatchId && !isFaceitMatchId) {
                return res.status(400).json({ error: 'Valid Match ID or Share Code is required' });
            }
            const bypassCache = req.query?.fresh === '1';
            const cacheKey = String(matchId).trim();
            if (!bypassCache && typeof matchDetailCache !== 'undefined') {
                const cached = matchDetailCache.get(cacheKey);
                if (cached && cached.expiresAt > Date.now()) {
                    return res.json(cached.payload);
                }
            }
            if (isFaceitMatchId) {
                const apiKey = process.env.FACEIT_API_KEY?.trim();
                if (!apiKey) return res.status(503).json({ error: 'FACEIT API key not configured' });
                const [metaRes, statsRes] = await Promise.all([
                    fetch(`https://open.faceit.com/data/v4/matches/${encodeURIComponent(matchId)}`, {
                        headers: { Authorization: `Bearer ${apiKey}` },
                        signal: AbortSignal.timeout(5000),
                    }),
                    fetch(`https://open.faceit.com/data/v4/matches/${encodeURIComponent(matchId)}/stats`, {
                        headers: { Authorization: `Bearer ${apiKey}` },
                        signal: AbortSignal.timeout(5000),
                    }),
                ]);
                if (!metaRes.ok && !statsRes.ok) return res.status(404).json({ error: 'FACEIT match not found' });
                const meta: any = metaRes.ok ? await metaRes.json() : null;
                const fStats: any = statsRes.ok ? await statsRes.json() : null;
                const round0 = fStats?.rounds?.[0];
                const rosterByFaceitId = new Map<string, { steamId: string; avatar: string | null; nickname: string; gamePlayerName: string | null; skillLevel: number }>();
                for (const faction of ['faction1', 'faction2']) {
                    for (const rp of meta?.teams?.[faction]?.roster || []) {
                        if (rp?.player_id) {
                            rosterByFaceitId.set(rp.player_id, {
                                steamId: rp.game_player_id || rp.player_id,
                                avatar: rp.avatar || null,
                                nickname: rp.nickname || rp.game_player_name || 'Player',
                                gamePlayerName: rp.game_player_name || null,
                                skillLevel: Number(rp.game_skill_level || 0),
                            });
                        }
                    }
                }
                const teams = round0?.teams || [];
                const faceitSteamIds = Array.from(rosterByFaceitId.values())
                    .map(r => r.steamId)
                    .filter(sid => /^\d{17}$/.test(String(sid || '')));

                const [profileMap, { data: reputations }, bansMap, faceitBansMap, { data: careerRows }] = faceitSteamIds.length > 0
                    ? await Promise.all([
                        resolveSteamProfiles(faceitSteamIds),
                        supabase.from('reputation_scores').select('user_id, score, total_votes').in('user_id', faceitSteamIds),
                        fetchEncounterBans(faceitSteamIds),
                        fetchFaceitBans(faceitSteamIds),
                        supabase
                            .from('player_match_stats')
                            .select('steam_id, preaim_percent, avg_time_to_damage, hs_percent, rating')
                            .in('steam_id', faceitSteamIds)
                            .limit(1000),
                    ])
                    : [
                        new Map<string, { name: string; avatar: string | null; registered: boolean; memberSince?: string | null }>(),
                        { data: [] },
                        new Map<string, { vacBanned: boolean; vacBans: number; gameBans: number; daysSinceLastBan: number }>(),
                        new Map<string, FaceitBanRecord[]>(),
                        { data: [] },
                    ];

                const repMap = new Map<string, { score: number; votes: number }>();
                for (const r of reputations || []) {
                    if (typeof r.score === 'number' && Number.isFinite(r.score)) {
                        repMap.set(r.user_id, { score: r.score, votes: Number(r.total_votes || 0) });
                    }
                }
                const careerAgg = new Map<string, { matches: number; preaimSum: number; preaimN: number; ttdSum: number; ttdN: number; hsSum: number; hsN: number; ratingSum: number; ratingN: number }>();
                for (const row of careerRows || []) {
                    const sid = String(row.steam_id || '');
                    if (!sid) continue;
                    const agg = careerAgg.get(sid) || { matches: 0, preaimSum: 0, preaimN: 0, ttdSum: 0, ttdN: 0, hsSum: 0, hsN: 0, ratingSum: 0, ratingN: 0 };
                    agg.matches++;
                    if (typeof row.preaim_percent === 'number' && Number.isFinite(row.preaim_percent) && row.preaim_percent > 0 && row.preaim_percent <= 45) {
                        agg.preaimSum += row.preaim_percent;
                        agg.preaimN++;
                    }
                    if (typeof row.avg_time_to_damage === 'number' && Number.isFinite(row.avg_time_to_damage) && row.avg_time_to_damage >= 50 && row.avg_time_to_damage <= 3000) {
                        agg.ttdSum += row.avg_time_to_damage;
                        agg.ttdN++;
                    }
                    if (typeof row.hs_percent === 'number' && Number.isFinite(row.hs_percent) && row.hs_percent >= 0 && row.hs_percent <= 100) {
                        agg.hsSum += row.hs_percent;
                        agg.hsN++;
                    }
                    if (typeof row.rating === 'number' && Number.isFinite(row.rating) && row.rating > 0) {
                        agg.ratingSum += row.rating;
                        agg.ratingN++;
                    }
                    careerAgg.set(sid, agg);
                }

                const mapFaceitPlayer = (p: any, teamNum: number) => {
                    const ps = p?.player_stats || {};
                    const roster = rosterByFaceitId.get(p.player_id);
                    const sid = roster?.steamId || p.player_id;
                    const steamProf = profileMap.get(sid);
                    const kills = Number(ps.Kills || 0);
                    const deaths = Number(ps.Deaths || 0);
                    const assists = Number(ps.Assists || 0);
                    const adr = Number(ps.ADR || 0);
                    const kr = Number(ps['K/R Ratio'] || 0);
                    const rating = kr > 0 || adr > 0 ? Math.round(((kr * 0.65 + (adr / 85) * 0.35)) * 100) / 100 : 0;

                    const flags: Array<{ type: string; severity: 'high' | 'medium' | 'low'; description: string }> = [];
                    const ban = bansMap.get(sid);
                    if (ban?.vacBanned) {
                        flags.push({
                            type: 'VAC Ban',
                            severity: 'high',
                            description: `${ban.vacBans || 1} VAC ban(s) recorded on Steam (${ban.daysSinceLastBan}d ago).`,
                        });
                    }
                    const fBans = faceitBansMap.get(sid) || [];
                    for (const fb of fBans) {
                        const cleanReason = String(fb.reason || 'FACEIT Ban').trim();
                        flags.push({
                            type: 'FACEIT Ban',
                            severity: /cheat|smurf|ban evasion|multi/i.test(cleanReason) ? 'high' : 'medium',
                            description: `FACEIT infraction on record: ${cleanReason}.`,
                        });
                    }
                    const career = careerAgg.get(sid);
                    const rep = repMap.get(sid);
                    const careerCount = Math.max(1, career?.matches || 0);
                    const ratedTrust = computeMatchTrustScore({
                        careerCount,
                        registered: Boolean(steamProf?.registered),
                        vacBanned: Boolean(ban?.vacBanned),
                        faceitBans: fBans,
                        flags,
                        reputation: rep ?? null,
                    });

                    const resolvedName = steamProf?.name && !steamProf.name.startsWith('Player_')
                        ? steamProf.name
                        : (roster?.gamePlayerName || p.nickname || roster?.nickname || 'Player');

                    return {
                        steamId: sid,
                        name: sanitizeMatchPlayerName(resolvedName, sid),
                        faceitNickname: p.nickname || roster?.nickname || null,
                        avatar: steamProf?.avatar || roster?.avatar || null,
                        registered: Boolean(steamProf?.registered),
                        memberSince: steamProf?.memberSince ?? null,
                        faceitLevel: roster?.skillLevel || 0,
                        tr: ratedTrust.tr,
                        trSample: ratedTrust.trSample,
                        flags,
                        teamNumber: teamNum,
                        kills,
                        deaths,
                        assists,
                        headshots: Number(ps.Headshots || 0),
                        hsPercent: Number(ps['Headshots %'] || 0),
                        adr,
                        kast: 0,
                        rating,
                        kd: Number(ps['K/D Ratio'] || (deaths > 0 ? kills / deaths : kills)),
                        clutch1v1: Number(ps['1v1Wins'] || 0),
                        clutch1v2: Number(ps['1v2Wins'] || 0),
                        clutch1v3: 0,
                        clutch1v4: 0,
                        clutch1v5: 0,
                        kills3: Number(ps['Triple Kills'] || 0),
                        kills4: Number(ps['Quadro Kills'] || 0),
                        kills5: Number(ps['Penta Kills'] || 0),
                    };
                };
                const team1 = (teams[0]?.players || []).map((p: any) => mapFaceitPlayer(p, 2));
                const team2 = (teams[1]?.players || []).map((p: any) => mapFaceitPlayer(p, 3));
                const score1 = Number(teams[0]?.team_stats?.['Final Score'] ?? meta?.results?.score?.faction1 ?? 0);
                const score2 = Number(teams[1]?.team_stats?.['Final Score'] ?? meta?.results?.score?.faction2 ?? 0);
                const payload = {
                    match: {
                        id: matchId,
                        matchId,
                        shareCode: matchId,
                        map: round0?.round_stats?.Map || meta?.voting?.map?.pick?.[0] || 'Unknown',
                        playedAt: meta?.finished_at ? new Date(meta.finished_at * 1000).toISOString() : new Date().toISOString(),
                        scoreTeam1: score1,
                        scoreTeam2: score2,
                        gameMode: 'faceit',
                        tickRate: 128,
                        durationSeconds: meta?.finished_at && meta?.started_at ? Math.max(0, meta.finished_at - meta.started_at) : 0,
                    },
                    team1,
                    team2,
                    players: [...team1, ...team2],
                    rounds: [],
                    killLog: [],
                    clutches: [],
                    openingKills: {},
                    openingDeaths: {},
                };
                matchDetailCache.set(cacheKey, { payload, expiresAt: Date.now() + 5 * 60_000 });
                return res.json(payload);
            }
            // Get match info
            let query = supabase.from('matches').select('id, match_id, share_code, map, played_at, score_team1, score_team2, game_mode, tick_rate, round_history');
            if (isShareCode) {
                query = query.eq('share_code', matchId);
            }
            else if (isUUID) {
                query = query.eq('id', matchId);
            }
            else {
                // Must be a Valve Match ID
                query = query.eq('match_id', matchId);
            }
            const { data: match, error: matchErr } = await query.maybeSingle();
            if (matchErr) {
                console.error(`[API] ❌ Match query error for ${matchId}:`, matchErr);
                throw matchErr;
            }
            if (!match)
                return res.status(404).json({ error: 'Match not found' });
            const realId = match.id;
            // Get all player stats for this match using the REAL internal ID
            const { data: stats, error: statsErr } = await supabase
                .from('player_match_stats')
                .select('*')
                .eq('match_id', realId);
            if (statsErr) {
                console.error(`[API] ❌ Failed to load stats:`, statsErr);
                return res.status(500).json({ error: 'Failed to load stats' });
            }
            // Get names/avatars + TR + Steam Bans + FACEIT Bans + career telemetry summary in parallel
            const steamIds = (stats || []).map((s: any) => s.steam_id).filter(Boolean);
            const [profileMap, { data: reputations }, bansMap, faceitBansMap, { data: careerRows }] = steamIds.length > 0
                ? await Promise.all([
                    resolveSteamProfiles(steamIds),
                    supabase.from('reputation_scores').select('user_id, score, total_votes').in('user_id', steamIds),
                    fetchEncounterBans(steamIds),
                    fetchFaceitBans(steamIds),
                    supabase
                        .from('player_match_stats')
                        .select('steam_id, preaim_percent, avg_time_to_damage, hs_percent, rating')
                        .in('steam_id', steamIds)
                        .limit(1000),
                ])
                : [
                    new Map<string, { name: string; avatar: string | null; registered: boolean; memberSince?: string | null }>(),
                    { data: [] },
                    new Map<string, { vacBanned: boolean; vacBans: number; gameBans: number; daysSinceLastBan: number }>(),
                    new Map<string, FaceitBanRecord[]>(),
                    { data: [] },
                ];
            const repMap = new Map<string, { score: number; votes: number }>();
            for (const r of reputations || []) {
                if (typeof r.score === 'number' && Number.isFinite(r.score)) {
                    repMap.set(r.user_id, { score: r.score, votes: Number(r.total_votes || 0) });
                }
            }
            // Aggregate profile-level career telemetry per player (requires >= 5 matches to flag a profile)
            const careerAgg = new Map<string, { matches: number; preaimSum: number; preaimN: number; ttdSum: number; ttdN: number; hsSum: number; hsN: number; ratingSum: number; ratingN: number }>();
            for (const row of careerRows || []) {
                const sid = String(row.steam_id || '');
                if (!sid) continue;
                const agg = careerAgg.get(sid) || { matches: 0, preaimSum: 0, preaimN: 0, ttdSum: 0, ttdN: 0, hsSum: 0, hsN: 0, ratingSum: 0, ratingN: 0 };
                agg.matches++;
                if (typeof row.preaim_percent === 'number' && Number.isFinite(row.preaim_percent) && row.preaim_percent > 0) { agg.preaimSum += row.preaim_percent; agg.preaimN++; }
                if (typeof row.avg_time_to_damage === 'number' && Number.isFinite(row.avg_time_to_damage) && row.avg_time_to_damage > 0) { agg.ttdSum += row.avg_time_to_damage; agg.ttdN++; }
                if (typeof row.hs_percent === 'number' && Number.isFinite(row.hs_percent) && row.hs_percent >= 0 && row.hs_percent <= 100) { agg.hsSum += row.hs_percent; agg.hsN++; }
                if (typeof row.rating === 'number' && Number.isFinite(row.rating) && row.rating > 0) { agg.ratingSum += row.rating; agg.ratingN++; }
                careerAgg.set(sid, agg);
            }
            const rh = match.round_history || {};
            const enrichedStats = (stats || []).map((s: any) => {
                const profile = profileMap.get(s.steam_id) || { name: `Player_${s.steam_id.substring(13)}`, avatar: null, registered: false, memberSince: null };
                const ban = bansMap.get(s.steam_id);
                const faceitBans = faceitBansMap.get(s.steam_id) || [];
                const preaimVal = versionedPreaim(s.preaim_percent, rh.reviewEvidenceByPlayer?.[s.steam_id]);
                const rawPreaim = typeof s.preaim_percent === 'number' && Number.isFinite(s.preaim_percent) ? s.preaim_percent : null;
                const effectivePreaim = preaimVal ?? rawPreaim;
                const flags: Array<{ type: string; severity: 'high' | 'medium' | 'low'; description: string }> = [];
                if (ban?.vacBanned) {
                    flags.push({
                        type: 'VAC Ban',
                        severity: 'high',
                        description: `Active Valve Anti-Cheat ban on record${ban.daysSinceLastBan ? ` (${ban.daysSinceLastBan}d ago)` : ''}. Weighs on account reputation.`,
                    });
                }
                if ((ban?.gameBans || 0) > 0) {
                    flags.push({
                        type: 'Game Ban',
                        severity: 'low',
                        description: 'Steam Game Ban on record (may originate from another Steam title). Informational signal.',
                    });
                }
                if (faceitBans.length > 0) {
                    const classifyFaceitBan = (reasonRaw: string): 'high' | 'medium' | 'low' => {
                        if (/cheat|evasion|platform abuse|boost|match.?fix|win.?trad/i.test(reasonRaw)) return 'high';
                        if (/smurf|multi|grief|ghost|unsportsmanlike|troll|throw/i.test(reasonRaw)) return 'medium';
                        return 'low';
                    };
                    // Pick the most severe FACEIT ban to display cleanly with its exact reason
                    const rankSev = { high: 3, medium: 2, low: 1 };
                    const sortedBans = [...faceitBans].sort(
                        (a, b) => rankSev[classifyFaceitBan(b.reason)] - rankSev[classifyFaceitBan(a.reason)]
                    );
                    const topBan = sortedBans[0];
                    const cleanReason = topBan.reason.trim().slice(0, 48);
                    const sev = classifyFaceitBan(cleanReason);
                    flags.push({
                        type: `FACEIT Ban (${cleanReason})`,
                        severity: sev,
                        description:
                            sev === 'high'
                                ? `Severe FACEIT ban on record: ${cleanReason}. Weighs heavily on account reputation.`
                                : sev === 'medium'
                                    ? `FACEIT conduct/account ban on record: ${cleanReason}.`
                                    : `Minor FACEIT infraction on record: ${cleanReason}. Informational signal.`,
                    });
                }
                // Profile-level sustained statistical outlier (>= 5 analyzed matches)
                const career = careerAgg.get(s.steam_id);
                const careerPreaim = career && career.preaimN >= 5 ? career.preaimSum / career.preaimN : null;
                const careerTtd = career && career.ttdN >= 5 ? career.ttdSum / career.ttdN : null;
                const careerHs = career && career.hsN >= 5 ? career.hsSum / career.hsN : null;
                const careerRating = career && career.ratingN >= 5 ? career.ratingSum / career.ratingN : null;
                const hasProfileOutlier =
                    (careerPreaim != null && careerPreaim <= 5.2 && careerRating != null && careerRating >= 1.35) ||
                    (careerTtd != null && careerTtd < 320 && careerHs != null && careerHs >= 62);

                // Single-match extreme evidence ONLY (multiple converging extreme signals)
                const wbAndSmoke = (Number(s.wallbang_kills) || 0) + (Number(s.smoke_kills) || 0);
                const killsNum = Number(s.kills || 0);
                const hsNum = Number(s.hs_percent || 0);
                const hasExtremeMatchEvidence =
                    (effectivePreaim != null && effectivePreaim > 0 && effectivePreaim <= 4.8 && killsNum >= 20 && wbAndSmoke >= 3) ||
                    (typeof s.avg_time_to_damage === 'number' && s.avg_time_to_damage > 0 && s.avg_time_to_damage < 260 && killsNum >= 15 && hsNum >= 65);

                if (hasProfileOutlier) {
                    flags.push({
                        type: 'Autoflag',
                        severity: 'high',
                        description: `Sustained statistical outlier across ${career?.matches || 5}+ analyzed demos on this profile. Review POV in 2D Replay.`,
                    });
                } else if (hasExtremeMatchEvidence) {
                    flags.push({
                        type: 'Match Autoflag',
                        severity: 'high',
                        description: 'Multiple extreme statistical anomalies converged in this match (pre-aim, occluded kills, or TTD). Review POV in 2D Replay.',
                    });
                }
                // Compute Rated Trust Score aligned with evaluatePlayerFlags (>= 10 matches or confirmed hard account ban)
                const rep = repMap.get(s.steam_id);
                const careerCount = Math.max(1, career?.matches || 0);
                const ratedTrust = computeMatchTrustScore({
                    careerCount,
                    registered: Boolean(profile.registered),
                    vacBanned: Boolean(ban?.vacBanned),
                    faceitBans,
                    flags,
                    reputation: rep ?? null,
                });

                // Extract forensic stats from round_history if they exist
                const wStats = rh.playerWeaponStats?.[s.steam_id] || {};
                const hStats = rh.playerHitStats?.[s.steam_id] || { head: 0, chest: 0, stomach: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0, neck: 0 };
                return {
                    steamId: s.steam_id,
                    name: sanitizeMatchPlayerName(profile.name, s.steam_id),
                    avatar: profile.avatar,
                    registered: profile.registered,
                    memberSince: profile.memberSince ?? null,
                    teamNumber: s.team_number,
                    result: s.result,
                    kills: s.kills,
                    deaths: s.deaths,
                    assists: s.assists,
                    headshots: s.headshots,
                    hsPercent: finitePercentOrNull(s.hs_percent),
                    adr: finiteNonNegativeOrNull(s.adr),
                    kd: finiteNonNegativeOrNull(s.kd),
                    kast: finitePercentOrNull(s.kast),
                    rating: finiteNonNegativeOrNull(s.rating),
                    premierRatingAfter: matchPremierRating(match.game_mode, s.premier_rating_after),
                    premierRatingBefore: matchPremierRating(match.game_mode, s.premier_rating_before),
                    kills2: s.kills_2 || 0,
                    kills3: s.kills_3 || 0,
                    kills4: s.kills_4 || 0,
                    kills5: s.kills_5 || 0,
                    wallbangKills: s.wallbang_kills || 0,
                    smokeKills: s.smoke_kills || 0,
                    clutch1v1: s.clutch_1v1 || 0,
                    clutch1v2: s.clutch_1v2 || 0,
                    avgTTD: finitePositiveOrNull(s.avg_time_to_damage),
                    avgReaction: finitePositiveOrNull(s.avg_reaction_time),
                    avgCrosshair: finiteNonNegativeOrNull(s.avg_crosshair_dist),
                    preaim: preaimVal,
                    firstKills: s.first_kills || 0,
                    firstDeaths: s.first_deaths || 0,
                    trades: s.trades || 0,
                    tradeDeaths: s.trade_deaths || 0,
                    mvps: s.mvps || 0,
                    tr: ratedTrust.tr,
                    trSample: ratedTrust.trSample,
                    vacBanned: Boolean(ban?.vacBanned),
                    gameBans: ban?.gameBans || 0,
                    flags,
                    teamGroup: s.team_group,
                    teamDamage: s.team_damage || 0,
                    accuracy: Number(s.shots_fired) > 0 ? finitePercentOrNull(s.accuracy) : null,
                    shotsFired: s.shots_fired || 0,
                    shotsHit: s.shots_hit || 0,
                    weaponStats: wStats,
                    hitStats: hStats
                };
            });
            // --- Smarter Team Splitting ---
            const groupStats = enrichedStats.map(player => ({
                ...player,
                group: resolveMatchTeam(player, match.score_team1, match.score_team2),
            }));
            const team1 = groupStats.filter(player => player.group === 0);
            const team2 = groupStats.filter(player => player.group === 1);
            const incompleteTeams = groupStats.length > 0 && (!team1.length || !team2.length || team1.length + team2.length !== groupStats.length);
            // Strip redundant/unused per-player blobs from roundHistory (weaponStats & hitStats are already on each player)
            const compactRoundHistory = match.round_history && typeof match.round_history === 'object' && !Array.isArray(match.round_history)
                ? (() => {
                    const { playerWeaponStats: _w, playerHitStats: _h, playerUtilityStats: _u, ...rest } = match.round_history;
                    return rest;
                })()
                : match.round_history;
            const payload = {
                match: {
                    id: match.id,
                    shareCode: match.share_code,
                    map: match.map,
                    playedAt: match.played_at,
                    scoreTeam1: match.score_team1,
                    scoreTeam2: match.score_team2,
                    totalRounds: Number.isFinite(Number(match.score_team1)) && Number.isFinite(Number(match.score_team2))
                        ? Number(match.score_team1) + Number(match.score_team2)
                        : 0,
                    gameMode: match.game_mode,
                    tickRate: match.tick_rate || 64,
                    roundHistory: compactRoundHistory
                },
                incompleteTeams,
                team1: (incompleteTeams ? [] : team1).sort((a: any, b: any) => (b.rating ?? -1) - (a.rating ?? -1)),
                team2: (incompleteTeams ? [] : team2).sort((a: any, b: any) => (b.rating ?? -1) - (a.rating ?? -1))
            };
            if (typeof matchDetailCache !== 'undefined') {
                const expiresAt = Date.now() + MATCH_CACHE_TTL_MS;
                matchDetailCache.set(cacheKey, { payload, expiresAt });
                if (match.id && String(match.id) !== cacheKey)
                    matchDetailCache.set(String(match.id), { payload, expiresAt });
                if (match.share_code && String(match.share_code) !== cacheKey)
                    matchDetailCache.set(String(match.share_code), { payload, expiresAt });
                while (matchDetailCache.size > MATCH_CACHE_MAX_ENTRIES) {
                    const oldestKey = matchDetailCache.keys().next().value;
                    if (!oldestKey)
                        break;
                    matchDetailCache.delete(oldestKey);
                }
            }
            res.json(payload);
        }
        catch (e: any) {
            console.error(`[API] ❌ 500 in /api/matches/${req.params.matchId}:`, e);
            res.status(500).json({ error: "Internal Server Error" });
        }
    });
}
