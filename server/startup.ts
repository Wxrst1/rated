import fs from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import { createServer as createViteServer } from 'vite';
import { configureApiFallback } from './middleware';
import type { DatabaseClient } from './types';

function escapeHtmlAttr(val: string): string {
    return val
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

export function injectOpenGraphMeta(html: string, reqPath: string, query: Record<string, any>, appUrl: string): string {
    const base = appUrl.replace(/\/+$/, '');
    let ogTitle: string | null = null;
    let ogDesc: string | null = null;
    let ogImage: string | null = null;
    let ogUrl: string | null = null;

    const playerMatch = /^\/player\/([^/?#]+)$/i.exec(reqPath);
    const matchMatch = /^\/match\/([^/?#]+)$/i.exec(reqPath);

    if (playerMatch) {
        const id = decodeURIComponent(playerMatch[1]);
        ogTitle = `Rated · CS2 Player Profile`;
        ogDesc = `Demo-verified CS2 Premier stats, Rated Trust, map veto advisor, and match history.`;
        ogImage = `${base}/api/og/player/${encodeURIComponent(id)}.png`;
        ogUrl = `${base}/player/${encodeURIComponent(id)}`;
    } else if (matchMatch) {
        const id = decodeURIComponent(matchMatch[1]);
        const roundNum = Number(query?.round);
        const validRound = Number.isInteger(roundNum) && roundNum >= 1 && roundNum <= 60 ? roundNum : null;
        ogTitle = validRound ? `Rated · Round ${validRound} 2D Replay` : `Rated · Verified CS2 Match`;
        ogDesc = validRound
            ? `Inspect Round ${validRound} in 2D tactical replay, momentum timeline, and demo-verified scoreboard.`
            : `Demo-verified CS2 match scoreboard, momentum timeline, 2D replay, and AI Demo Coach.`;
        ogImage = `${base}/api/og/match/${encodeURIComponent(id)}.png${validRound ? `?round=${validRound}` : ''}`;
        ogUrl = `${base}/match/${encodeURIComponent(id)}${validRound ? `?round=${validRound}` : ''}`;
    }

    if (!ogImage || !ogTitle || !ogDesc || !ogUrl) return html;

    const tags = [
        `<meta property="og:type" content="website" />`,
        `<meta property="og:site_name" content="Rated" />`,
        `<meta property="og:title" content="${escapeHtmlAttr(ogTitle)}" />`,
        `<meta property="og:description" content="${escapeHtmlAttr(ogDesc)}" />`,
        `<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`,
        `<meta property="og:image:width" content="1200" />`,
        `<meta property="og:image:height" content="630" />`,
        `<meta property="og:url" content="${escapeHtmlAttr(ogUrl)}" />`,
        `<meta name="twitter:card" content="summary_large_image" />`,
        `<meta name="twitter:title" content="${escapeHtmlAttr(ogTitle)}" />`,
        `<meta name="twitter:description" content="${escapeHtmlAttr(ogDesc)}" />`,
        `<meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`,
    ].join('\n    ');

    return html.includes('</head>') ? html.replace('</head>', `    ${tags}\n  </head>`) : html;
}

const GA_MEASUREMENT_ID_RE = /^(G|GTM)-[A-Z0-9]{4,20}$/i;
const CF_ANALYTICS_TOKEN_RE = /^[a-f0-9]{16,64}$/i;

export function injectAnalyticsTags(
    html: string,
    options: { gaMeasurementId?: string; cfAnalyticsToken?: string },
): string {
    const snippets: string[] = [];
    const gaId = options.gaMeasurementId?.trim();
    if (gaId && GA_MEASUREMENT_ID_RE.test(gaId)) {
        const scriptPath = /^GTM-/i.test(gaId) ? 'gtm.js' : 'gtag/js';
        snippets.push(
            `<meta name="rated-ga-id" content="${escapeHtmlAttr(gaId)}" />`,
            `<script async src="https://www.googletagmanager.com/${scriptPath}?id=${encodeURIComponent(gaId)}"></script>`,
        );
    }
    const cfToken = options.cfAnalyticsToken?.trim();
    if (cfToken && CF_ANALYTICS_TOKEN_RE.test(cfToken)) {
        snippets.push(
            `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${cfToken}"}'></script>`,
        );
    }
    if (snippets.length === 0) return html;
    return html.includes('<head>')
        ? html.replace('<head>', `<head>\n    ${snippets.join('\n    ')}`)
        : html.includes('</head>')
            ? html.replace('</head>', `    ${snippets.join('\n    ')}\n  </head>`)
            : html;
}
export function createServerStartup(app: Express, { production, PORT, supabase, initSteamBot, syncPlayers }: {
    production: boolean;
    PORT: number;
    supabase: DatabaseClient;
    initSteamBot: typeof import('../lib/demoDownloader').initSteamBot;
    syncPlayers?: () => Promise<void>;
}) {
    async function startServer() {
        configureApiFallback(app);
        if (!production) {
            const allowedHosts = ['.trycloudflare.com'];
            try {
                if (process.env.APP_URL) {
                    const host = new URL(process.env.APP_URL).hostname;
                    if (host && !allowedHosts.includes(host)) allowedHosts.push(host);
                }
            } catch {
                // Ignore malformed APP_URL
            }
            const vite = await createViteServer({
                server: {
                    middlewareMode: true,
                    allowedHosts,
                    fs: { deny: ['.env', '.env.*', '*.{crt,pem,db,log}', '**/.git/**', '**/.steam-bot-data/**', '**/temp-demos/**'] },
                    watch: {
                        ignored: (p: string) => p.includes('temp-demos')
                    }
                },
                appType: 'spa',
            });
            app.use(vite.middlewares);
        }
        else {
            app.use(express.static('dist', { index: false, dotfiles: 'deny' }));
            let cachedIndexHtml: string | null = null;
            const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;
            app.get('*', (req, res) => {
                try {
                    if (!cachedIndexHtml) {
                        cachedIndexHtml = fs.readFileSync(path.resolve('dist/index.html'), 'utf8');
                    }
                    let html = injectOpenGraphMeta(cachedIndexHtml, req.path, req.query as Record<string, any>, appUrl);
                    if (process.env.ENABLE_EXTERNAL_ANALYTICS === 'true') html = injectAnalyticsTags(html, {
                        gaMeasurementId: process.env.GA_MEASUREMENT_ID,
                        cfAnalyticsToken: process.env.CF_ANALYTICS_TOKEN,
                    });
                    res.type('html').send(html);
                } catch {
                    res.sendFile('dist/index.html', { root: '.' });
                }
            });
        }
        app.listen(PORT, process.env.BIND_HOST || (production ? '0.0.0.0' : '127.0.0.1'), async () => {
            console.log(`🚀 Server running on http://localhost:${PORT}`);
            // Initialize the bot once the HTTP server is ready.
            try {
                if (process.env.SKIP_BOT === 'true') {
                    console.log('[System] ⏩ SKIP_BOT=true: Steam Bot initialization and startup sync bypassed.');
                    return;
                }
                console.log('[System] 🤖 Initializing Steam Bot...');
                await initSteamBot();
                console.log('[System] ✅ Steam Bot ready and stabilized');
                // A restart must discover new matches, not only recover codes already known.
                const runSync = syncPlayers ?? (await import('../lib/cronJobs')).syncAllPlayers;
                await runSync();
                // --- AUTOMATED STARTUP SYNC ---
                try {
                    const { demoQueue, crawlQueue, downloadQueue, parseQueue } = await import('../lib/matchQueue');
                    console.log('[System] 🧹 Cleaning stale queue jobs (SAFETY MODE)...');
                    // Safe maintenance clean (completed/failed only)
                    await Promise.all([
                        demoQueue.clean(0, 0, 'completed'),
                        demoQueue.clean(0, 0, 'failed')
                    ]);
                    console.log('[System] 🚀 Worker Heartbeat: Processing engine online.');
                    // --- 1. DB RECOVERY: Reset any share codes that have been 'stuck' in processing ---
                    const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
                    const { error: resetErr } = await supabase
                        .from('user_share_codes')
                        .update({ processed: false })
                        .eq('processed', false) // Only those not finished
                        .lt('created_at', thirtyMinsAgo); // That are older than 30 mins
                    if (resetErr)
                        console.warn('[System] ⚠️ Stuck code reset failed:', resetErr.message);
                    // --- 2. QUEUE RECOVERY: Push anything not processed to the worker ---
                    const { data: pendingMatches } = await supabase
                        .from('user_share_codes')
                        .select('share_code, steam_id')
                        .eq('processed', false)
                        .limit(100);
                    if (pendingMatches && pendingMatches.length > 0) {
                        console.log(`[System] 🧹 RECOVERY: Re-queueing ${pendingMatches.length} pending matches for analysis...`);
                        const { queueMatchAnalysis } = await import('../lib/matchQueue');
                        for (const m of pendingMatches) {
                            await queueMatchAnalysis(m.share_code, m.steam_id);
                        }
                    }
                }
                catch (syncErr: any) {
                    console.warn('[System] ⚠️ Recovery sync failed:', syncErr.message);
                }
            }
            catch (err: any) {
                console.warn('[System] ⚠️ Steam Bot failed to initialize. Demos may be unavailable:', err.message);
            }
        });
    }
    return { startServer };
}
