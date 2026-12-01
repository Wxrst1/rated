import type { Express } from 'express';
import type { ServerDependencies } from '../types';
export function registerPlatformStats(app: Express, { supabase, redis, getCached, demoQueue }: Pick<ServerDependencies, 'supabase' | 'redis' | 'getCached' | 'demoQueue'>) {
    app.get('/api/stats', async (req, res) => {
        try {
            // The pipeline runs in this process, independently of Redis. Queue
            // activity must be read live, rather than cached with database totals.
            const [payload, waiting, active] = await Promise.all([
                getCached('platform:coverage:v1', async () => {
                    const { data, error } = await supabase.rpc('platform_coverage');
                    if (error || !data || ![data.playerCount, data.matchCount, data.mapCount].every(Number.isSafeInteger))
                        throw new Error('Stats unavailable');
                    return {
                        playerCount: data.playerCount,
                        matchCount: data.matchCount,
                        mapCount: data.mapCount,
                    };
                }, 15),
                Promise.resolve().then(() => demoQueue.getWaitingCount()),
                Promise.resolve().then(() => demoQueue.getActiveCount()),
            ]);
            res.json({ ...payload, activeSyncs: waiting + active });
        }
        catch (e) {
            res.status(503).json({ error: 'Stats unavailable' });
        }
    });
}
export function registerMatchFeed(app: Express, { supabase, getCached }: Pick<ServerDependencies, 'supabase' | 'getCached'>) {
    app.get('/api/matches/feed', async (req, res) => {
        try {
            const data = await getCached('platform:feed', async () => {
                const { data, error } = await supabase
                    .from('matches')
                    .select('id, match_id, map, score_team1, score_team2, game_mode, played_at, metric_quality:round_history->metricQuality')
                    .order('played_at', { ascending: false })
                    .limit(15);
                if (error)
                    throw error;
                return (data || [])
                    .filter((m: any) => !('map' in m) || (Boolean(m.map) && String(m.map).trim() !== '' && String(m.map).trim().toLowerCase() !== 'unknown'))
                    .slice(0, 10)
                    .map(({ round_history, metric_quality, ...m }: any) => {
                        const mq = metric_quality ?? round_history?.metricQuality;
                        return {
                            ...m,
                            metricQuality: mq ? { version: mq.version, status: mq.status, adr: mq.adr, kast: mq.kast } : null,
                        };
                    });
            }, 60);
            const steamId = (req as any).user?.id || (req as any).user?._json?.steamid;
            if (typeof steamId === 'string' && /^7656119\d{10}$/.test(steamId) && data.length > 0) {
                const { data: myStats } = await supabase
                    .from('player_match_stats')
                    .select('match_id, result, team_number')
                    .eq('steam_id', steamId)
                    .in('match_id', data.map((m: any) => m.id));
                if (myStats && myStats.length > 0) {
                    const byMatch = new Map(myStats.map((s: any) => [s.match_id, s]));
                    const enriched = data.map((m: any) => {
                        const mine: any = byMatch.get(m.id);
                        if (!mine)
                            return m;
                        const isTeam2 = Number(mine.team_number) === 2;
                        return {
                            ...m,
                            result: mine.result,
                            score_team1: isTeam2 ? m.score_team2 : m.score_team1,
                            score_team2: isTeam2 ? m.score_team1 : m.score_team2,
                        };
                    });
                    return res.json(enriched);
                }
            }
            res.json(data);
        }
        catch (e) {
            res.status(503).json({ error: 'Recent matches unavailable' });
        }
    });
}
export function registerHealth(app: Express, { supabase }: Pick<ServerDependencies, 'supabase'>) {
    app.get('/api/health', async (req, res) => {
        try {
            const [
                path,
                { crawlQueue, metadataQueue, downloadQueue, parseQueue, getDownloadRetryCount, isBotStatus },
                { PostgresJobStore },
                { inspectTempDemos },
            ] = await Promise.all([
                import('node:path'),
                import('../../lib/matchQueue'),
                import('../../lib/durableQueue'),
                import('../../lib/demoRetention'),
            ]);
            const durableStore = new PostgresJobStore(supabase);
            const [isBot, c, m, d, p, durableJobs, { error: dbError }] = await Promise.all([
                isBotStatus(),
                crawlQueue.getJobCounts(),
                metadataQueue.getJobCounts(),
                downloadQueue.getJobCounts(),
                parseQueue.getJobCounts(),
                durableStore.getSummary().catch(() => null),
                supabase.from('players').select('count', { head: true, count: 'exact' }),
            ]);
            const pendingRetries = getDownloadRetryCount();
            const tempDemos = inspectTempDemos(path.resolve(process.cwd(), 'temp-demos'));
            res.json({
                status: (!isBot || dbError) ? 'degraded' : 'healthy',
                bot: isBot ? 'ready' : 'offline',
                database: dbError ? 'error' : 'ok',
                queues: {
                    crawl: { waiting: c.waiting, active: c.active },
                    metadata: { waiting: m.waiting, active: m.active },
                    download: { waiting: d.waiting, active: d.active, pendingRetry: pendingRetries },
                    parse: { waiting: p.waiting, active: p.active }
                },
                durableJobs,
                storage: { tempDemos },
                timestamp: new Date().toISOString()
            });
        }
        catch (err: any) {
            res.status(500).json({ status: 'error', message: 'Internal Server Error' });
        }
    });

    const feedbackLimits = new Map<string, { count: number; resetAt: number }>();
    app.post('/api/feedback', async (req: any, res) => {
        const ip = String(req.ip || 'unknown');
        const now = Date.now();
        const entry = feedbackLimits.get(ip);
        if (entry && entry.resetAt > now) {
            if (entry.count >= 5) {
                return res.status(429).json({ error: 'Too many reports. Please wait a few minutes.' });
            }
            entry.count++;
        }
        else {
            feedbackLimits.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
        }

        const rawCategory = typeof req.body?.category === 'string' ? req.body.category.trim().toLowerCase() : 'bug';
        const category = ['bug', 'idea', 'other'].includes(rawCategory) ? rawCategory : 'bug';
        const rawMessage = typeof req.body?.message === 'string' ? req.body.message.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').trim() : '';
        if (rawMessage.length < 5 || rawMessage.length > 1000) {
            return res.status(400).json({ error: 'Please write between 5 and 1000 characters.' });
        }
        const rawPage = typeof req.body?.page === 'string' ? req.body.page.trim().slice(0, 200) : '/';
        const safePage = rawPage.startsWith('/') ? rawPage : '/';
        const steamId = req.isAuthenticated?.() ? String(req.user?.id || req.user?._json?.steamid || '') : '';
        const userName = req.isAuthenticated?.() ? String(req.user?.displayName || '').slice(0, 64) : 'Anonymous';

        const webhookUrl = process.env.DISCORD_FEEDBACK_WEBHOOK_URL?.trim() || '';
        const isDiscordWebhook = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(webhookUrl);

        if (isDiscordWebhook) {
            try {
                const colorMap: Record<string, number> = { bug: 0xef4444, idea: 0xc5f82a, other: 0x38bdf8 };
                const resp = await fetch(webhookUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        embeds: [
                            {
                                title: `[Rated ${category.toUpperCase()}] Tester Report`,
                                description: rawMessage,
                                color: colorMap[category] ?? 0xc5f82a,
                                fields: [
                                    { name: 'Page', value: `\`${safePage}\``, inline: true },
                                    { name: 'Reporter', value: steamId ? `${userName} (\`${steamId}\`)` : 'Anonymous', inline: true },
                                ],
                                timestamp: new Date().toISOString(),
                            },
                        ],
                    }),
                    signal: AbortSignal.timeout(8000),
                });
                if (!resp.ok) {
                    console.warn(`[Feedback] Discord webhook returned HTTP ${resp.status}`);
                }
                else {
                    return res.json({ ok: true, delivered: 'discord' });
                }
            }
            catch (err: any) {
                console.warn('[Feedback] Discord webhook delivery failed:', err?.message || err);
            }
        }

        console.log(`[Feedback:${category}] (${safePage}) ${steamId || 'anon'}: ${rawMessage}`);
        return res.json({ ok: true, delivered: 'log' });
    });
}
