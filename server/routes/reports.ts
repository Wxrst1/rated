import type { Express } from 'express';
import type { ServerDependencies } from '../types';
import express from 'express';
import { requireOwner, validSteamId } from '../../lib/apiSecurity';
import { evaluateReviewSignals, versionedPreaim } from '../../lib/reviewSignals';
import { buildMetricsCacheFingerprint } from '../../lib/ratedRating';
import { auditedCoachRow, coachSampleQuality, metricMean, metricNumber } from '../../lib/coachEvidence';
import { loadCoachingMatches } from '../profile/coaching';
export function registerMatchReport(app: Express, { supabase, getCached, resolveSteamProfiles }: Pick<ServerDependencies, 'supabase' | 'getCached' | 'resolveSteamProfiles'>) {
    app.post('/api/matches/:matchId/analyze', express.json(), requireOwner(req => req.body?.steamId), async (req, res) => {
        try {
            const { matchId } = req.params;
            const targetSteamId = typeof req.body?.steamId === 'string' && validSteamId(req.body.steamId)
                ? req.body.steamId
                : '';
            const { data: match, error: matchErr } = await supabase
                .from('matches')
                .select('id, map, score_team1, score_team2, game_mode, round_history')
                .eq('id', matchId)
                .maybeSingle();
            if (matchErr || !match) {
                return res.status(404).json({ error: 'Match not found' });
            }
            const [{ data: statsRows }, { data: rounds }] = await Promise.all([
                supabase.from('player_match_stats').select('*').eq('match_id', match.id),
                supabase.from('match_rounds').select('round_number, winner_group, win_reason, kills').eq('match_id', match.id).order('round_number', { ascending: true }),
            ]);
            const selected = (statsRows || []).find((s: any) => String(s.steam_id) === targetSteamId);
            if (!selected) {
                return res.status(404).json({ error: 'Player stats not available for this match yet' });
            }
            const resolvedProfiles = await resolveSteamProfiles([String(selected.steam_id)]);
            const rh = (match.round_history as any) || {};
            const playerName = resolvedProfiles.get(String(selected.steam_id))?.name || `Player_${String(selected.steam_id).slice(-4)}`;
            const reference = await loadDemoReference();
            const aiTag = `reference:${reference?.generatedAt || 'none'}:${process.env.AI_PROVIDER || 'auto'}:${process.env.OLLAMA_MODEL || ''}:${process.env.GEMINI_API_KEY ? 'g' : ''}`;
            const preaimVal = versionedPreaim(selected.preaim_percent, rh.reviewEvidenceByPlayer?.[String(selected.steam_id)]);
            const metricsHash = buildMetricsCacheFingerprint({
                kills: selected.kills,
                deaths: selected.deaths,
                assists: selected.assists,
                adr: selected.adr,
                kast: selected.kast,
                rating: selected.rating,
                hsPercent: selected.hs_percent,
                accuracy: selected.accuracy,
                avgTTD: selected.avg_time_to_damage,
                avgReaction: selected.avg_reaction_time,
                avgCrosshair: selected.avg_crosshair_dist,
                preaim: preaimVal,
                metricQualityStatus: rh.metricQuality?.status ?? null,
                context: { map: match.map, mode: match.game_mode, score: [match.score_team1, match.score_team2], rounds, history: rh, selected },
            });
            const cacheKey = `ai:match:v3:${match.id}:${selected.steam_id}:${aiTag}:${metricsHash}`;
            const report = await getCached(cacheKey, async () => {
                const { analyzeMatchForPlayer } = await import('../../lib/aiCoach');
                return analyzeMatchForPlayer({
                    map: match.map || 'unknown',
                    gameMode: match.game_mode || 'competitive',
                    scoreTeam1: Number(match.score_team1 || 0),
                    scoreTeam2: Number(match.score_team2 || 0),
                    totalRounds: Number(match.score_team1 || 0) + Number(match.score_team2 || 0),
                    rounds: rounds && rounds.length > 0 ? rounds : (rh.rounds || []),
                    killLog: rh.killLog || [],
                    clutches: rh.clutches?.[String(selected.steam_id)] || null,
                    analyzedDemos: 1,
                    reviewEvidence: rh.reviewEvidenceByPlayer?.[String(selected.steam_id)] ?? null,
                    player: {
                        steamId: String(selected.steam_id),
                        name: playerName,
                        result: selected.result,
                        kills: Number(selected.kills || 0),
                        deaths: Number(selected.deaths || 0),
                        assists: Number(selected.assists || 0),
                        adr: metricNumber(selected.adr),
                        rating: metricNumber(selected.rating),
                        kast: metricNumber(selected.kast),
                        hsPercent: metricNumber(selected.hs_percent),
                        accuracy: metricNumber(selected.accuracy),
                        avgTTD: selected.avg_time_to_damage ?? null,
                        avgReaction: selected.avg_reaction_time ?? null,
                        avgCrosshair: selected.avg_crosshair_dist ?? null,
                        preaim: preaimVal,
                        firstKills: Number(selected.first_kills || 0),
                        firstDeaths: Number(selected.first_deaths || 0),
                        trades: Number(selected.trades || 0),
                        tradeDeaths: Number(selected.trade_deaths || 0),
                        kills3: Number(selected.kills_3 || 0),
                        kills4: Number(selected.kills_4 || 0),
                        kills5: Number(selected.kills_5 || 0),
                        clutch1v1: Number(selected.clutch_1v1 || 0),
                        clutch1v2: Number(selected.clutch_1v2 || 0),
                        clutch1v3: Number(selected.clutch_1v3 || 0),
                        clutch1v4: Number(selected.clutch_1v4 || 0),
                        clutch1v5: Number(selected.clutch_1v5 || 0),
                        wallbangKills: Number(selected.wallbang_kills || 0),
                        smokeKills: Number(selected.smoke_kills || 0),
                        utilityDamage: metricNumber(selected.utility_damage),
                        enemiesFlashed: metricNumber(selected.enemies_flashed),
                        flashDuration: metricNumber(selected.flash_duration),
                        teamDamage: metricNumber(selected.team_damage),
                        toxicMessages: Number(selected.toxic_messages_count || 0),
                        weaponStats: rh.playerWeaponStats?.[selected.steam_id] || {},
                        hitStats: rh.playerHitStats?.[selected.steam_id] || undefined,
                    },
                });
            }, 3600);
            res.json(report);
        }
        catch (e: any) {
            console.error(`[API] ❌ 500 in /api/matches/${req.params.matchId}/analyze:`, e);
            res.status(500).json({ error: 'Failed to analyze match' });
        }
    });
}
export function registerPlayerReport(app: Express, { supabase, getCached, resolveSteamProfiles, getSteamPlayer }: Pick<ServerDependencies, 'supabase' | 'getCached' | 'resolveSteamProfiles' | 'getSteamPlayer'>) {
    app.post('/api/player/:idOrVanity/ai-report', requireOwner(req => {
        const user = (req as typeof req & {
            user?: {
                id?: string;
                _json?: {
                    steamid?: string;
                };
            };
        }).user;
        return validSteamId(req.params.idOrVanity)
            ? req.params.idOrVanity
            : user?.id || user?._json?.steamid;
    }), async (req, res) => {
        try {
            const rawId = String(req.params.idOrVanity || '').trim();
            if (!rawId)
                return res.status(400).json({ error: 'Missing player identifier' });
            let targetSteamId = rawId;
            if (!validSteamId(targetSteamId)) {
                const steamData = await getSteamPlayer(rawId).catch(() => null);
                if (steamData?.steamId && validSteamId(String(steamData.steamId))) {
                    targetSteamId = String(steamData.steamId);
                }
                else {
                    return res.status(404).json({ error: 'Player not found' });
                }
            }
            // Resolve vanity names before checking ownership of the report target.
            let isOwner = false;
            requireOwner(() => targetSteamId)(req, res, () => { isOwner = true; });
            if (!isOwner)
                return;
            const [{ data: playerRow, error: playerError }, matchRows] = await Promise.all([
                supabase
                    .from('players')
                    .select('steam_id, name, faceit_elo')
                    .eq('steam_id', targetSteamId)
                    .maybeSingle(),
                loadCoachingMatches(supabase, targetSteamId),
            ]);
            if (playerError) throw new Error('Player identity could not be loaded');
            const dataQuality = coachSampleQuality(matchRows);
            const rows = matchRows.map((r: any) => auditedCoachRow(r) ? r : { ...r, adr: null, kast: null, rating: null });
            const totalMatches = rows.length;
            const analyzedMatches = dataQuality.auditedMatches;
            const metricSamples = dataQuality.metricSamples;
            const wins = rows.filter((r: any) => r.result === 'WIN').length;
            const winRate = totalMatches > 0 ? Number(((wins / totalMatches) * 100).toFixed(1)) : 0;
            const totalKills = rows.reduce((s: number, r: any) => s + Number(r.kills || 0), 0);
            const totalDeaths = rows.reduce((s: number, r: any) => s + Number(r.deaths || 0), 0);
            const totalAssists = rows.reduce((s: number, r: any) => s + Number(r.assists || 0), 0);
            const kd = totalDeaths > 0 ? Number((totalKills / totalDeaths).toFixed(2)) : totalKills;
            const avgOf = (fn: (r: any) => number | null | undefined): number | null => {
                return metricMean(rows.map(fn));
            };
            const adr = avgOf((r) => metricNumber(r.adr));
            const rating = metricMean(rows.map((r: any) => r.rating), 2);
            const kast = avgOf((r) => metricNumber(r.kast));
            const hsPercent = avgOf((r) => metricNumber(r.hs_percent));
            const accuracy = avgOf((r) => metricNumber(r.accuracy));
            const ttd = avgOf((r) => (r.avg_time_to_damage != null ? Number(r.avg_time_to_damage) : null));
            const reaction = avgOf((r) => (r.avg_reaction_time != null ? Number(r.avg_reaction_time) : null));
            const chp = avgOf((r) => (r.avg_crosshair_dist != null ? Number(r.avg_crosshair_dist) : null));
            const preaim = avgOf((r) => versionedPreaim(r.preaim_percent, r.matches?.reviewEvidenceByPlayer?.[targetSteamId]));
            const openingKills = rows.reduce((s: number, r: any) => s + Number(r.first_kills || 0), 0);
            const openingDeaths = rows.reduce((s: number, r: any) => s + Number(r.first_deaths || 0), 0);
            const trades = rows.reduce((s: number, r: any) => s + Number(r.trades || 0), 0);
            const tradeDeaths = rows.reduce((s: number, r: any) => s + Number(r.trade_deaths || 0), 0);
            const wallbangKills = rows.reduce((s: number, r: any) => s + Number(r.wallbang_kills || 0), 0);
            const smokeKills = rows.reduce((s: number, r: any) => s + Number(r.smoke_kills || 0), 0);
            const avgTeamDamage = avgOf((r) => {
                const td = metricNumber(r.team_damage);
                return td != null && td <= 300 ? td : null;
            });
            const toxicMessagesTotal = rows.reduce((s: number, r: any) => s + Number(r.toxic_messages_count || 0), 0);
            const reviewReport = evaluateReviewSignals(
                rows.map((r: any) => ({
                    id: String(r.match_id || r.matches?.id || ''),
                    map: r.matches?.map || 'unknown',
                    reviewEvidence: r.matches?.reviewEvidenceByPlayer?.[targetSteamId],
                })).filter((m: any) => Boolean(m.id))
            );
            const latestPremier = rows.find((r: any) => Number(r.premier_rating_after) > 0)?.premier_rating_after;
            const premierRating = Number(latestPremier || 0);
            const mapAgg = new Map<string, {
                matches: number;
                wins: number;
                ratingSum: number;
                ratingCount: number;
            }>();
            for (const r of rows as any[]) {
                const mapName = r.matches?.map || 'unknown';
                const entry = mapAgg.get(mapName) || { matches: 0, wins: 0, ratingSum: 0, ratingCount: 0 };
                entry.matches += 1;
                if (r.result === 'WIN')
                    entry.wins += 1;
                const mapRating = metricNumber(r.rating);
                if (mapRating != null) { entry.ratingSum += mapRating; entry.ratingCount++; }
                mapAgg.set(mapName, entry);
            }
            const topMaps = Array.from(mapAgg.entries())
                .map(([map, s]) => ({
                map,
                matches: s.matches,
                winRate: Math.round((s.wins / Math.max(1, s.matches)) * 100),
                avgRating: s.ratingCount ? Number((s.ratingSum / s.ratingCount).toFixed(2)) : null,
            }))
                .sort((a, b) => b.matches - a.matches)
                .slice(0, 5);
            const recentForm = rows.slice(0, 10).map((r: any) => ({
                map: r.matches?.map || 'unknown',
                result: String(r.result || 'UNKNOWN'),
                rating: metricNumber(r.rating),
                adr: metricNumber(r.adr),
            }));
            const resolvedProfile = await resolveSteamProfiles([targetSteamId]);
            const playerName = playerRow?.name || resolvedProfile.get(targetSteamId)?.name || `Player_${targetSteamId.slice(-4)}`;
            const reference = await loadDemoReference();
            const aiTag = `reference:${reference?.generatedAt || 'none'}:${process.env.AI_PROVIDER || 'auto'}:${process.env.OLLAMA_MODEL || ''}:${process.env.GEMINI_API_KEY ? 'g' : ''}`;
            const metricsHash = buildMetricsCacheFingerprint({
                totalMatches,
                analyzedMatches,
                metricSamples,
                winRate,
                kd,
                adr,
                rating,
                kast,
                hsPercent,
                accuracy,
                ttd,
                reaction,
                chp,
                preaim,
                openingKills,
                openingDeaths,
                wallbangKills,
                smokeKills,
                avgTeamDamage,
                toxicMessagesTotal,
                reviewStatus: reviewReport.status,
                context: rows,
            });
            const cacheKey = `ai:player:v4:${targetSteamId}:${totalMatches}:${aiTag}:${metricsHash}`;
            const report = await getCached(cacheKey, async () => {
                const { analyzePlayerProfile } = await import('../../lib/aiCoach');
                return analyzePlayerProfile({
                    steamId: targetSteamId,
                    playerName,
                    premierRating,
                    totalMatches,
                    analyzedMatches,
                    metricSamples,
                    winRate,
                    kd,
                    kills: totalKills,
                    deaths: totalDeaths,
                    assists: totalAssists,
                    adr,
                    rating,
                    kast,
                    hsPercent,
                    accuracy,
                    ttd,
                    reaction,
                    chp,
                    preaim,
                    openingKills,
                    openingDeaths,
                    trades,
                    tradeDeaths,
                    wallbangKills,
                    smokeKills,
                    reviewReport,
                    avgTeamDamage,
                    toxicMessagesTotal,
                    multiKills: {
                        k3: rows.reduce((s: number, r: any) => s + Number(r.kills_3 || 0), 0),
                        k4: rows.reduce((s: number, r: any) => s + Number(r.kills_4 || 0), 0),
                        k5: rows.reduce((s: number, r: any) => s + Number(r.kills_5 || 0), 0),
                    },
                    clutches: {
                        v1: rows.reduce((s: number, r: any) => s + Number(r.clutch_1v1 || 0), 0),
                        v2: rows.reduce((s: number, r: any) => s + Number(r.clutch_1v2 || 0), 0),
                        v3: rows.reduce((s: number, r: any) => s + Number(r.clutch_1v3 || 0), 0),
                        v4: rows.reduce((s: number, r: any) => s + Number(r.clutch_1v4 || 0), 0),
                        v5: rows.reduce((s: number, r: any) => s + Number(r.clutch_1v5 || 0), 0),
                    },
                    topMaps,
                    recentForm,
                });
            }, 3600);
            res.json({ ...report, dataQuality });
        }
        catch (e: any) {
            console.error(`[API] ❌ 500 in /api/player/${req.params.idOrVanity}/ai-report:`, e);
            res.status(500).json({ error: 'Failed to generate player AI report' });
        }
    });
}
import { loadDemoReference } from '../../lib/demoReferenceStore';
