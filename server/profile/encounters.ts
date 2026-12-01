import type { ServerDependencies } from '../types';
import type { loadProfileHistory } from './history';
import { hasConfirmedResult } from '../../lib/matchResult';
import { finitePositiveOrNull, modeSafePremierRating } from '../../lib/playerMetrics';

const BAN_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const encounterBanCache = new Map<
    string,
    { vacBanned: boolean; vacBans: number; gameBans: number; daysSinceLastBan: number; expiresAt: number }
>();

export async function fetchEncounterBans(steamIds: string[]): Promise<Map<string, { vacBanned: boolean; vacBans: number; gameBans: number; daysSinceLastBan: number }>> {
    const result = new Map<string, { vacBanned: boolean; vacBans: number; gameBans: number; daysSinceLastBan: number }>();
    const apiKey = process.env.STEAM_API_KEY?.trim();
    if (!apiKey || steamIds.length === 0) return result;

    const now = Date.now();
    const uncached: string[] = [];
    for (const sid of steamIds.slice(0, 100)) {
        const hit = encounterBanCache.get(sid);
        if (hit && hit.expiresAt > now) {
            result.set(sid, hit);
        } else if (/^7656119\d{10}$/.test(sid)) {
            uncached.push(sid);
        }
    }
    if (uncached.length === 0) return result;

    try {
        const url = `https://api.steampowered.com/ISteamUser/GetPlayerBans/v1/?key=${encodeURIComponent(apiKey)}&steamids=${encodeURIComponent(uncached.join(','))}`;
        const resp = await fetch(url, { signal: AbortSignal.timeout(4500) });
        if (!resp.ok) return result;
        const json: any = await resp.json();
        const players: any[] = Array.isArray(json?.players) ? json.players : [];
        for (const p of players) {
            const sid = String(p.SteamId || '');
            if (!sid) continue;
            const info = {
                vacBanned: Boolean(p.VACBanned),
                vacBans: Number(p.NumberOfVACBans) || 0,
                gameBans: Number(p.NumberOfGameBans) || 0,
                daysSinceLastBan: Number(p.DaysSinceLastBan) || 0,
            };
            encounterBanCache.set(sid, { ...info, expiresAt: now + BAN_CACHE_TTL_MS });
            result.set(sid, info);
        }
    } catch {
        // Non-blocking: return cached results only on Steam API timeout
    }
    return result;
}

export interface FaceitBanRecord {
    reason: string;
    type?: string;
    startsAt?: string | null;
    endsAt?: string | null;
}

const faceitBanCache = new Map<string, { bans: FaceitBanRecord[]; expiresAt: number }>();

export async function fetchFaceitBans(steamIds: string[]): Promise<Map<string, FaceitBanRecord[]>> {
    const result = new Map<string, FaceitBanRecord[]>();
    const apiKey = process.env.FACEIT_API_KEY?.trim();
    if (!apiKey || steamIds.length === 0) return result;

    const now = Date.now();
    const uncached: string[] = [];
    for (const sid of steamIds.slice(0, 20)) {
        const hit = faceitBanCache.get(sid);
        if (hit && hit.expiresAt > now) {
            if (hit.bans.length > 0) result.set(sid, hit.bans);
        } else if (/^7656119\d{10}$/.test(sid)) {
            uncached.push(sid);
        }
    }
    if (uncached.length === 0) return result;

    const headers = { Authorization: `Bearer ${apiKey}` };
    await Promise.all(
        uncached.map(async (sid) => {
            try {
                const pRes = await fetch(
                    `https://open.faceit.com/data/v4/players?game=cs2&game_player_id=${encodeURIComponent(sid)}`,
                    { headers, signal: AbortSignal.timeout(3000) }
                );
                if (!pRes.ok) {
                    faceitBanCache.set(sid, { bans: [], expiresAt: now + BAN_CACHE_TTL_MS });
                    return;
                }
                const pData: any = await pRes.json();
                const playerId = pData?.player_id;
                if (!playerId) {
                    faceitBanCache.set(sid, { bans: [], expiresAt: now + BAN_CACHE_TTL_MS });
                    return;
                }
                const bRes = await fetch(
                    `https://open.faceit.com/data/v4/players/${encodeURIComponent(playerId)}/bans?limit=5`,
                    { headers, signal: AbortSignal.timeout(3000) }
                );
                if (!bRes.ok) {
                    faceitBanCache.set(sid, { bans: [], expiresAt: now + BAN_CACHE_TTL_MS });
                    return;
                }
                const bData: any = await bRes.json();
                const items: any[] = Array.isArray(bData?.items) ? bData.items : [];
                const bans: FaceitBanRecord[] = items
                    .map((item) => ({
                        reason: String(item?.reason || item?.type || 'FACEIT Ban'),
                        type: item?.type ? String(item.type) : undefined,
                        startsAt: item?.starts_at ? String(item.starts_at) : null,
                        endsAt: item?.ends_at ? String(item.ends_at) : null,
                    }))
                    .filter((b) => b.reason.length > 0);
                faceitBanCache.set(sid, { bans, expiresAt: now + BAN_CACHE_TTL_MS });
                if (faceitBanCache.size > 2000) {
                    const oldest = faceitBanCache.keys().next().value;
                    if (oldest) faceitBanCache.delete(oldest);
                }
                if (bans.length > 0) result.set(sid, bans);
            } catch {
                // Non-blocking: ignore transient FACEIT timeouts
            }
        })
    );
    return result;
}
export async function findSharedTeammateMatches(
    supabase: ServerDependencies['supabase'],
    viewerSteamId: string,
    targetSteamId: string
): Promise<string[]> {
    if (!viewerSteamId || !targetSteamId || viewerSteamId === targetSteamId) return [];
    const { data: targetRows, error: targetErr } = await supabase
        .from('player_match_stats')
        .select('match_id, team_group')
        .eq('steam_id', targetSteamId)
        .limit(200);
    if (targetErr || !targetRows || targetRows.length === 0) return [];

    const targetGroupByMatch = new Map<string, number>();
    for (const row of targetRows) {
        if (row.match_id && (row.team_group === 0 || row.team_group === 1)) {
            targetGroupByMatch.set(String(row.match_id), Number(row.team_group));
        }
    }
    const candidateIds = Array.from(targetGroupByMatch.keys());
    if (candidateIds.length === 0) return [];

    const shared: string[] = [];
    for (let i = 0; i < candidateIds.length; i += 50) {
        const chunk = candidateIds.slice(i, i + 50);
        const { data: viewerRows, error: viewerErr } = await supabase
            .from('player_match_stats')
            .select('match_id, team_group')
            .eq('steam_id', viewerSteamId)
            .in('match_id', chunk);
        if (viewerErr || !viewerRows) continue;
        for (const row of viewerRows) {
            const mid = String(row.match_id || '');
            const targetGrp = targetGroupByMatch.get(mid);
            if (targetGrp !== undefined && (row.team_group === 0 || row.team_group === 1) && Number(row.team_group) === targetGrp) {
                shared.push(mid);
            }
        }
    }
    return shared;
}

export async function loadProfileEncounters({ matchIds, internalizedMatches, dbStatsRows, matchSteamId, matchesMap }: Pick<Awaited<ReturnType<typeof loadProfileHistory>>, 'matchIds' | 'internalizedMatches' | 'dbStatsRows' | 'matchSteamId' | 'matchesMap'>, { supabase, resolveSteamProfiles }: Pick<ServerDependencies, 'supabase' | 'resolveSteamProfiles'>) {
    // --- Recent Encounters (Teammates & Opponents across recent matches) ---
    let encounters: any[] = [];
    const encounterMatchIds = [...new Set(matchIds)];
    if (encounterMatchIds.length > 0) {
        const confirmedResultByMatch = new Map(internalizedMatches
            .filter(match => match && hasConfirmedResult(match))
            .map(match => [match!.id, match!.result]));
        const myGroupByMatch = new Map<string, number | null>();
        (dbStatsRows || []).forEach((s: any) => {
            myGroupByMatch.set(s.match_id, s.team_group ?? null);
        });
        const matchChunks: string[][] = [];
        for (let start = 0; start < encounterMatchIds.length; start += 50) {
            matchChunks.push(encounterMatchIds.slice(start, start + 50));
        }
        const chunkResults = await Promise.all(matchChunks.map(chunk => supabase.from('player_match_stats')
            .select('match_id, steam_id, team_group, rating, premier_rating_after')
            .in('match_id', chunk)
            .neq('steam_id', matchSteamId)));
        const coPlayerRows: any[] = [];
        for (const { data: rows, error } of chunkResults) {
            if (error)
                throw error;
            if (rows && rows.length > 0)
                coPlayerRows.push(...rows);
        }
        const playedAtByMatch = new Map<string, number>();
        for (const [mid, m] of matchesMap.entries()) {
            playedAtByMatch.set(mid, Date.parse(m?.played_at ?? ''));
        }
        const encMap = new Map<string, {
            steamId: string;
            matches: number;
            together: number;
            against: number;
            winsTogether: number;
            confirmedTogether: number;
            ratingSum: number;
            ratingCount: number;
            premierRating: number;
            premierAt: number;
        }>();
        (coPlayerRows || []).forEach((row: any) => {
            const sid = String(row.steam_id || '').trim();
            if (!sid || sid === '0')
                return;
            let entry = encMap.get(sid);
            if (!entry) {
                entry = {
                    steamId: sid,
                    matches: 0,
                    together: 0,
                    against: 0,
                    winsTogether: 0,
                    confirmedTogether: 0,
                    ratingSum: 0,
                    ratingCount: 0,
                    premierRating: 0,
                    premierAt: -Infinity,
                };
                encMap.set(sid, entry);
            }
            entry.matches++;
            const myGrp = myGroupByMatch.get(row.match_id);
            const sameTeam = (myGrp === 0 || myGrp === 1) && myGrp === row.team_group;
            if (sameTeam) {
                entry.together++;
                const result = confirmedResultByMatch.get(row.match_id);
                if (result)
                    entry.confirmedTogether++;
                if (result === 'WIN')
                    entry.winsTogether++;
            }
            else if ((myGrp === 0 || myGrp === 1) && (row.team_group === 0 || row.team_group === 1)) {
                entry.against++;
            }
            const rowRating = finitePositiveOrNull(row.rating);
            if (rowRating !== null) {
                entry.ratingSum += rowRating;
                entry.ratingCount++;
            }
            const match = matchesMap.get(row.match_id);
            const playedAt = playedAtByMatch.get(row.match_id) ?? NaN;
            const validRowPremier = modeSafePremierRating(match?.game_mode, row.premier_rating_after);
            if (validRowPremier !== null) {
                const effectiveAt = Number.isFinite(playedAt) ? playedAt : 0;
                if (effectiveAt > entry.premierAt) {
                    entry.premierRating = validRowPremier;
                    entry.premierAt = effectiveAt;
                }
            }
        });
        const topEncounters = Array.from(encMap.values())
            .sort((a, b) => b.matches - a.matches || b.together - a.together || a.steamId.localeCompare(b.steamId));
        if (topEncounters.length > 0) {
            const encIds = topEncounters.map(e => e.steamId);
            const profileChunks: string[][] = [];
            for (let start = 0; start < encIds.length; start += 100) {
                profileChunks.push(encIds.slice(start, start + 100));
            }
            const [resolvedBatches, banMap] = await Promise.all([
                Promise.all(profileChunks.map(chunk => resolveSteamProfiles(chunk, false))),
                fetchEncounterBans(encIds),
            ]);
            const encProfiles = new Map();
            for (const profiles of resolvedBatches) {
                for (const [sid, profile] of profiles)
                    encProfiles.set(sid, profile);
            }
            encounters = topEncounters.map(e => {
                const prof = encProfiles.get(e.steamId);
                const ban = banMap.get(e.steamId);
                return {
                    steamId: e.steamId,
                    name: prof?.name || `Player_${e.steamId.slice(-4)}`,
                    avatar: prof?.avatar || '',
                    premierRating: e.premierRating || 0,
                    matches: e.matches,
                    together: e.together,
                    against: e.against,
                    winsTogether: e.winsTogether,
                    winRateTogether: e.confirmedTogether > 0 ? Math.round((e.winsTogether / e.confirmedTogether) * 100) : null,
                    avgRating: e.ratingCount > 0 ? Number((e.ratingSum / e.ratingCount).toFixed(2)) : 0,
                    ...(ban && (ban.vacBanned || ban.gameBans > 0)
                        ? {
                            vacBanned: ban.vacBanned,
                            vacBans: ban.vacBans,
                            gameBans: ban.gameBans,
                            daysSinceLastBan: ban.daysSinceLastBan,
                        }
                        : {}),
                };
            });
        }
    }
    return encounters;
}
