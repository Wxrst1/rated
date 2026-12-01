import type { Express } from 'express';
import type { ServerDependencies } from '../types';
import { validSteamId } from '../../lib/apiSecurity';
import { ratedTrust } from '../../lib/ratedTrust';
import { clampPaginationLimit, isValidSteamId64, isValidVanityOrSteamId } from '../middleware';
import { findSharedTeammateMatches } from '../profile/encounters';
export function registerPlayerVote(app: Express, { supabase }: Pick<ServerDependencies, 'supabase'>) {
    const recentVotes = new Map<string, number>();
    app.post('/api/player/:steamId/vote', (req: any, res, next) => req.isAuthenticated() ? next() : res.sendStatus(401), async (req: any, res) => {
        const { steamId } = req.params;
        const { type, matchId, tags } = req.body || {};
        const voterId = req.user?.id || req.user?._json?.steamid;
        if (!validSteamId(voterId))
            return res.sendStatus(401);
        if (!validSteamId(steamId))
            return res.status(400).json({ error: 'Invalid Steam ID' });
        if (type !== 'POSITIVE' && type !== 'NEGATIVE')
            return res.status(400).json({ error: 'Invalid vote type' });
        if (voterId && voterId === steamId)
            return res.status(400).json({ error: 'You cannot vote on your own profile' });

        // Require at least one verified shared match on the same team
        const sharedTeammateMatchIds = await findSharedTeammateMatches(supabase, String(voterId), String(steamId));
        if (sharedTeammateMatchIds.length === 0) {
            return res.status(403).json({
                error: 'You can only rate players you have played with on the same team in a verified match.',
            });
        }
        if (matchId && !sharedTeammateMatchIds.includes(String(matchId))) {
            return res.status(403).json({
                error: 'You were not on the same team in the selected match.',
            });
        }

        const now = Date.now();
        if (recentVotes.size > 5000) {
            for (const [key, ts] of recentVotes) {
                if (now - ts >= 60 * 60 * 1000) recentVotes.delete(key);
            }
        }
        const voteKey = `${voterId}:${steamId}`;
        const lastVote = recentVotes.get(voteKey) || 0;
        if (now - lastVote < 60 * 60 * 1000) {
            return res.status(429).json({ error: 'You already voted on this player recently' });
        }
        recentVotes.set(voteKey, now);
        try {
            const { data: existingRep, error: readError } = await supabase
                .from('reputation_scores')
                .select('*')
                .eq('user_id', steamId)
                .maybeSingle();
            if (readError)
                throw readError;
            const trust = ratedTrust((existingRep?.positive_votes ?? 0) + Number(type === 'POSITIVE'), (existingRep?.total_votes ?? 0) + 1);
            if (trust.score === null)
                throw new Error('Invalid vote totals');
            const values = { total_votes: trust.total, positive_votes: trust.positive, score: trust.score, updated_at: new Date() };
            const write = existingRep
                ? supabase.from('reputation_scores').update(values).eq('user_id', steamId).eq('total_votes', existingRep.total_votes)
                : supabase.from('reputation_scores').insert({ user_id: steamId, ...values });
            const { data, error } = await write.select('user_id').maybeSingle();
            if (error && error.code !== '23505')
                throw error;
            if (!data) {
                recentVotes.delete(voteKey);
                return res.status(409).json({ error: 'Another vote was saved at the same time. Try again.' });
            }
            // Best-effort persist structured review tags + match reference into `reviews` table
            try {
                const cleanTags = Array.isArray(tags)
                    ? tags
                        .map((t: unknown) => String(t || '').trim().slice(0, 40))
                        .filter(Boolean)
                        .slice(0, 3)
                    : [];
                const cleanMatch = typeof matchId === 'string' && matchId.trim() ? `Match ${matchId.trim().slice(0, 80)}` : null;
                await supabase.from('reviews').insert({
                    author_id: String(voterId),
                    target_id: String(steamId),
                    rating: type,
                    comment: cleanMatch,
                    badges: cleanTags.length > 0 ? cleanTags.join(',') : null,
                });
            } catch {
                // Non-blocking: ghost targets may not satisfy FK constraint on reviews.target_id
            }
            res.json({ success: true, trust });
        }
        catch {
            recentVotes.delete(voteKey);
            res.status(500).json({ error: 'Failed to vote' });
        }
    });
}
export function registerPlayerReviews(app: Express, { supabase, getSteamPlayer }: Pick<ServerDependencies, 'supabase' | 'getSteamPlayer'>) {
    app.get('/api/player/:idOrVanity/reviews', async (req, res) => {
        const rawId = String(req.params.idOrVanity || '').trim();
        if (!isValidVanityOrSteamId(rawId)) {
            return res.status(400).json({ error: 'Invalid player identifier' });
        }
        const limit = clampPaginationLimit(req.query?.limit, { defaultLimit: 50, max: 100 });
        try {
            const steamData = await getSteamPlayer(rawId);
            const steamId = steamData?.steamId || (isValidSteamId64(rawId) ? rawId : null);
            if (!steamId || !isValidSteamId64(steamId)) {
                return res.json([]);
            }
            // Fetch reviews only
            const { data: reviews, error: reviewError } = await supabase
                .from('reviews')
                .select('*')
                .eq('target_id', steamId)
                .order('created_at', { ascending: false })
                .limit(limit);
            if (reviewError)
                throw reviewError;
            const authorIds = Array.from(
                new Set(
                    (reviews || [])
                        .map((r: any) => String(r?.author_id || '').trim())
                        .filter((id) => isValidSteamId64(id))
                )
            );
            const authorMap = new Map<string, { name: string; avatar: string; steamId: string }>();
            if (authorIds.length > 0) {
                const [pAuthors, gAuthors] = await Promise.all([
                    supabase.from('players').select('steam_id, name, avatar').in('steam_id', authorIds),
                    supabase.from('ghost_profiles').select('steam_id, name, avatar').in('steam_id', authorIds),
                ]);
                for (const row of gAuthors.data || []) {
                    const sid = String(row.steam_id || '');
                    if (sid) authorMap.set(sid, { steamId: sid, name: String(row.name || sid), avatar: String(row.avatar || '') });
                }
                for (const row of pAuthors.data || []) {
                    const sid = String(row.steam_id || '');
                    if (sid) authorMap.set(sid, { steamId: sid, name: String(row.name || sid), avatar: String(row.avatar || '') });
                }
            }
            res.json(reviews?.map(r => {
                const aid = String(r.author_id || '');
                const author = authorMap.get(aid) || { steamId: aid, name: 'Rated Player', avatar: '' };
                return {
                    id: r.id,
                    author,
                    rating: r.rating,
                    comment: r.comment,
                    badges: r.badges ? String(r.badges).split(',').map((b: string) => b.trim()).filter(Boolean) : [],
                    createdAt: r.created_at
                };
            }) || []);
        }
        catch (error) {
            res.status(500).json({ error: "Failed to get reviews" });
        }
    });
}
