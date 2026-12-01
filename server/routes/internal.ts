import type { Express } from 'express';
import type { ServerDependencies } from '../types';
import crypto from 'node:crypto';
import { validShareCode } from '../../lib/apiSecurity';
export function registerInternalRoutes(app: Express, { supabase, production, getBotStatus, recoverReplayLinks, reanalyzeMatches }: Pick<ServerDependencies, 'supabase' | 'production' | 'getBotStatus' | 'recoverReplayLinks' | 'reanalyzeMatches'>) {
    app.post('/api/internal/reanalyze', async (req, res) => {
        const ip = req.ip || '';
        const isLoopback = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
        const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
        const token = req.get('authorization');
        if (!isLoopback || production || !secret || !token)
            return res.sendStatus(403);
        const action = req.body?.action === 'recover-replay-links' ? 'recover-replay-links' : 'reanalyze';
        const digest = (value: string) => crypto.createHash('sha256').update(value).digest();
        const localToken = crypto.createHmac('sha256', secret).update(`rated.gg:${action}`).digest('hex');
        if (!crypto.timingSafeEqual(digest(token), digest('Bearer ' + localToken)))
            return res.sendStatus(403);
        try {
            if (action === 'recover-replay-links') {
                const ids = req.body.matchIds;
                if (!Array.isArray(ids) || !ids.length || ids.length > 10 ||
                    !ids.every(id => typeof id === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id))) {
                    return res.status(400).json({ error: 'Provide up to ten match UUIDs' });
                }
                if (!getBotStatus().gcConnected)
                    return res.status(503).json({ error: 'Steam Game Coordinator unavailable' });
                const { data, error } = await supabase.from('matches').select('id, share_code').in('id', ids).is('demo_url', null);
                if (error)
                    throw error;
                return res.json({ results: await recoverReplayLinks(data.filter(match => validShareCode(match.share_code))) });
            }
            const { data: matches, error } = await supabase
                .from('matches')
                .select('share_code, demo_url, played_at, game_mode')
                .order('played_at', { ascending: false });
            if (error)
                throw error;
            const summary = await reanalyzeMatches(matches || []);
            res.json({ ok: true, total: matches?.length || 0, ...summary });
        }
        catch (e: any) {
            console.error('[Reanalyze] ❌ Error:', e?.message || 'Unknown error');
            res.status(500).json({ error: 'Internal Server Error' });
        }
    });
}
