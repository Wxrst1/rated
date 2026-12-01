import { validSteamId } from '../../lib/apiSecurity';
import type { DatabaseClient } from '../types';

const PROFILE_MEM_TTL_MS = 5 * 60_000;
const PROFILE_MEM_MAX_ENTRIES = 5000;

type ResolvedSteamProfile = {
    name: string;
    avatar: string | null;
    registered: boolean;
    memberSince?: string | null;
};

export function createSteamProfiles({ supabase, STEAM_API_KEY }: {
    supabase: DatabaseClient;
    STEAM_API_KEY?: string;
}) {
    const profileCache = new Map<string, { value: ResolvedSteamProfile; expiresAt: number }>();

    function cacheProfile(sid: string, value: ResolvedSteamProfile, expiresAt: number) {
        profileCache.set(sid, { value, expiresAt });
        if (profileCache.size > PROFILE_MEM_MAX_ENTRIES) {
            const oldestKey = profileCache.keys().next().value;
            if (oldestKey)
                profileCache.delete(oldestKey);
        }
    }

    async function resolveSteamProfiles(rawIds: string[], enrich = true): Promise<Map<string, ResolvedSteamProfile>> {
        const steamIds = Array.from(new Set(rawIds.map((id) => String(id).trim()).filter((id) => validSteamId(id))));
        const profileMap = new Map<string, ResolvedSteamProfile>();
        if (steamIds.length === 0)
            return profileMap;
        const isPlaceholder = (name?: string | null) => !name || name === 'Unknown' || /^Player[_\s]\d{4}$/i.test(name.trim());
        const now = Date.now();
        const uncachedIds: string[] = [];
        for (const sid of steamIds) {
            const cached = profileCache.get(sid);
            if (cached && cached.expiresAt > now) {
                profileMap.set(sid, cached.value);
            }
            else {
                uncachedIds.push(sid);
            }
        }
        const missingIds = new Set<string>();
        if (uncachedIds.length > 0) {
            const idChunks: string[][] = [];
            for (let i = 0; i < uncachedIds.length; i += 100) {
                idChunks.push(uncachedIds.slice(i, i + 100));
            }
            const chunkResults = await Promise.all(idChunks.map(chunk => Promise.all([
                supabase.from('players').select('steam_id, name, avatar, is_registered, created_at').in('steam_id', chunk),
                supabase.from('ghost_profiles').select('steam_id, name, avatar').in('steam_id', chunk),
            ])));
            const expiresAt = Date.now() + PROFILE_MEM_TTL_MS;
            for (const [{ data: regRows }, { data: ghostRows }] of chunkResults) {
                for (const g of ghostRows || []) {
                    const sid = String(g.steam_id);
                    const entry: ResolvedSteamProfile = { name: g.name, avatar: g.avatar, registered: false, memberSince: null };
                    profileMap.set(sid, entry);
                    if (!g.avatar || isPlaceholder(g.name)) {
                        missingIds.add(sid);
                    }
                    else {
                        cacheProfile(sid, entry, expiresAt);
                    }
                }
                for (const p of regRows || []) {
                    const sid = String(p.steam_id);
                    const isReg = Boolean(p.is_registered);
                    const entry: ResolvedSteamProfile = {
                        name: p.name,
                        avatar: p.avatar,
                        registered: isReg,
                        memberSince: isReg && p.created_at ? String(p.created_at) : null,
                    };
                    profileMap.set(sid, entry);
                    if (!p.avatar || isPlaceholder(p.name)) {
                        missingIds.add(sid);
                    }
                    else {
                        cacheProfile(sid, entry, expiresAt);
                    }
                }
            }
            for (const sid of uncachedIds) {
                if (!profileMap.has(sid))
                    missingIds.add(sid);
            }
        }
        if (enrich && missingIds.size > 0 && STEAM_API_KEY) {
            const batches: string[][] = [];
            const list = Array.from(missingIds);
            for (let i = 0; i < list.length; i += 100)
                batches.push(list.slice(i, i + 100));
            const expiresAt = Date.now() + PROFILE_MEM_TTL_MS;
            await Promise.all(batches.map(async (batch) => {
                try {
                    const res = await fetch(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${STEAM_API_KEY}&steamids=${batch.join(',')}`, { signal: AbortSignal.timeout(3000) });
                    if (!res.ok)
                        return;
                    const json: any = await res.json();
                    const steamPlayers = json?.response?.players || [];
                    const ghostUpserts: Array<{
                        steam_id: string;
                        name: string;
                        avatar: string;
                    }> = [];
                    const regUpdates: PromiseLike<unknown>[] = [];
                    for (const sp of steamPlayers) {
                        const sid = String(sp.steamid);
                        const existing = profileMap.get(sid);
                        const isReg = existing?.registered || false;
                        const name = String(sp.personaname || `Player_${sid.slice(-4)}`);
                        const avatar = String(sp.avatarfull || sp.avatar || '');
                        const entry: ResolvedSteamProfile = { name, avatar, registered: isReg, memberSince: existing?.memberSince ?? null };
                        profileMap.set(sid, entry);
                        cacheProfile(sid, entry, expiresAt);
                        if (isReg) {
                            regUpdates.push(supabase.from('players').update({ name, avatar }).eq('steam_id', sid));
                        }
                        else {
                            ghostUpserts.push({ steam_id: sid, name, avatar });
                        }
                    }
                    if (ghostUpserts.length > 0) {
                        void Promise.resolve(supabase.from('ghost_profiles').upsert(ghostUpserts, { onConflict: 'steam_id' })).catch(() => { });
                    }
                    if (regUpdates.length > 0)
                        void Promise.allSettled(regUpdates);
                }
                catch (e: any) {
                    console.warn('[API] Steam profile enrichment timed out/failed:', e?.message || e);
                }
            }));
        }
        return profileMap;
    }
    return { resolveSteamProfiles };
}
