import type { Express } from 'express';
import type { ServerDependencies } from '../types';
import express from 'express';
import { validShareCode } from '../../lib/apiSecurity';
import { isValidSteamId64 } from '../middleware';
export function registerClearWaiting(app: Express, { supabase }: Pick<ServerDependencies, 'supabase'>) {
    app.post('/api/user/clear-waiting', async (req: any, res) => {
        if (!req.isAuthenticated())
            return res.status(401).json({ error: 'Unauthorized' });
        const steamId = req.user.id || req.user._json?.steamid;
        if (!isValidSteamId64(steamId))
            return res.status(400).json({ error: 'Invalid Steam ID' });
        await supabase.from('players').update({ waiting_matches: 0 }).eq('steam_id', steamId);
        res.json({ success: true });
    });
}
export function registerReadSettings(app: Express, { supabase }: Pick<ServerDependencies, 'supabase'>) {
    app.get('/api/user/settings', async (req: any, res) => {
        if (!req.isAuthenticated())
            return res.status(401).json({ error: 'Unauthorized' });
        const steamId = req.user.id || req.user._json?.steamid;
        if (!isValidSteamId64(steamId))
            return res.status(400).json({ error: "Missing identity identifier" });
        console.log(`[DB] Fetching settings for ${steamId}...`);
        console.time(`SettingsLoad-${steamId}`);
        try {
            const { data: player, error: dbError } = await supabase
                .from('players').select('auth_code, latest_match_id, discord_webhook_url, steam_dm_enabled').eq('steam_id', steamId).maybeSingle();
            console.timeEnd(`SettingsLoad-${steamId}`);
            if (dbError) {
                console.error("❌ DB Error during Settings Load:", dbError);
                return res.status(500).json({ error: "Database communication failure" });
            }
            res.json(player || { auth_code: '', latest_match_id: '', discord_webhook_url: '', steam_dm_enabled: true });
        }
        catch (error: any) {
            console.timeEnd(`SettingsLoad-${steamId}`);
            console.error("❌ CRITICAL Settings GET Fault:", error);
            res.status(500).json({ error: "Server infrastructure fault" });
        }
    });
}
export function registerSaveSettings(app: Express, { supabase, queueUserSync }: Pick<ServerDependencies, 'supabase' | 'queueUserSync'>) {
    app.post('/api/user/settings', async (req: any, res) => {
        if (!req.isAuthenticated())
            return res.status(401).json({ error: 'Unauthorized' });
        const steamId = req.user.id || req.user._json?.steamid;
        if (!isValidSteamId64(steamId))
            return res.status(400).json({ error: 'Invalid Steam ID' });
        const { authCode, matchId, discordWebhookUrl, steamDmEnabled, testDiscordWebhook } = req.body;
        const webhookPattern = /^https:\/\/(?:(?:ptb|canary)\.)?(?:discord|discordapp)\.com\/api(?:\/v\d+)?\/webhooks\/\d+\/[A-Za-z0-9_.-]+\/?(?:\?thread_id=\d+)?$/;
        if (discordWebhookUrl !== undefined && discordWebhookUrl !== null && discordWebhookUrl !== '') {
            if (typeof discordWebhookUrl !== 'string' || !webhookPattern.test(discordWebhookUrl.trim())) {
                return res.status(400).json({ error: 'Invalid Discord webhook URL' });
            }
        }
        if (steamDmEnabled !== undefined && typeof steamDmEnabled !== 'boolean') {
            return res.status(400).json({ error: 'Invalid Steam DM preference' });
        }
        if (testDiscordWebhook === true) {
            const targetUrl = typeof discordWebhookUrl === 'string' ? discordWebhookUrl.trim() : '';
            if (!webhookPattern.test(targetUrl)) {
                return res.status(400).json({ error: 'Valid Discord webhook URL required for test' });
            }
            try {
                const resp = await fetch(targetUrl, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'User-Agent': 'Rated/1.0',
                    },
                    body: JSON.stringify({
                        embeds: [{
                            title: 'Rated · Discord Webhook Connected',
                            description: 'Your personal match feed is active. Only matches you play in will be posted to this channel.',
                            color: 0xc5f82a,
                            footer: { text: 'Rated · Demo-verified CS2 telemetry' },
                            timestamp: new Date().toISOString(),
                        }],
                    }),
                    signal: AbortSignal.timeout(8000),
                });
                if (!resp.ok) {
                    const errText = await resp.text().catch(() => '');
                    console.warn(`[Discord Webhook Test] HTTP ${resp.status}:`, errText.slice(0, 200));
                    return res.status(502).json({ error: `Discord returned HTTP ${resp.status}` });
                }
                return res.json({ success: true, tested: true });
            }
            catch (err: any) {
                console.error('Discord webhook test failed:', err?.message || err);
                return res.status(502).json({ error: 'Could not reach Discord webhook' });
            }
        }
        if ((authCode != null && (typeof authCode !== 'string' || !/^[A-Za-z0-9-]{0,64}$/.test(authCode))) ||
            (matchId && !validShareCode(matchId)))
            return res.sendStatus(400);
        try {
            // Reset auth_code_valid to true when user provides a new auth code
            const updatePayload: any = {};
            if (authCode !== undefined) {
                updatePayload.auth_code = authCode;
                if (authCode && authCode.trim() !== '')
                    updatePayload.auth_code_valid = true;
            }
            if (matchId !== undefined) {
                updatePayload.latest_match_id = matchId;
            }
            if (discordWebhookUrl !== undefined) {
                updatePayload.discord_webhook_url = typeof discordWebhookUrl === 'string' && discordWebhookUrl.trim() ? discordWebhookUrl.trim() : null;
            }
            if (steamDmEnabled !== undefined) {
                updatePayload.steam_dm_enabled = steamDmEnabled;
            }
            if (Object.keys(updatePayload).length === 0) {
                return res.json({ success: true });
            }
            // 1. Update Database
            const { error } = await supabase
                .from('players')
                .update(updatePayload)
                .eq('steam_id', steamId);
            if (error) {
                console.error("DB Update Error (Settings):", error);
                throw error;
            }
            if (matchId && authCode) {
                try {
                    const { queueMatchAnalysis } = await import('../../lib/matchQueue');
                    await queueMatchAnalysis(matchId, steamId);
                }
                catch (queueError: any) {
                    console.error("Initial Match Queue Error (Settings):", queueError);
                }
                try {
                    await queueUserSync(steamId, authCode, matchId);
                }
                catch (syncError: any) {
                    console.error("User Sync Queue Error (Settings):", syncError);
                }
            }
            else if (matchId) {
                const { queueMatchAnalysis } = await import('../../lib/matchQueue');
                await queueMatchAnalysis(matchId, steamId);
            }
            res.json({ success: true });
        }
        catch (error: any) {
            console.error("Settings POST Error:", error);
            res.status(500).json({ error: "Internal Server Error" });
        }
    });

    app.delete('/api/user/account', async (req: any, res) => {
        if (!req.isAuthenticated?.())
            return res.status(401).json({ error: 'Unauthorized' });
        const steamId = req.user?.id || req.user?._json?.steamid;
        if (!isValidSteamId64(steamId))
            return res.status(400).json({ error: 'Invalid Steam ID' });
        try {
            const { error: playerErr } = await supabase
                .from('players')
                .update({
                    auth_code: null,
                    auth_code_valid: false,
                    latest_match_id: null,
                    is_registered: false,
                    waiting_matches: 0,
                    avatar: null,
                    name: 'Deleted Player',
                    discord_webhook_url: null,
                    steam_dm_enabled: false,
                })
                .eq('steam_id', steamId);
            if (playerErr) throw playerErr;

            try {
                await supabase.from('user_share_codes').delete().eq('steam_id', steamId);
            }
            catch (codesErr: any) {
                console.warn('[Account Delete] user_share_codes cleanup skipped:', codesErr?.message);
            }

            const finalize = () => {
                res.clearCookie('connect.sid', {
                    httpOnly: true,
                    sameSite: 'lax',
                    secure: process.env.NODE_ENV === 'production',
                });
                res.json({ success: true });
            };

            if (typeof req.logout === 'function') {
                req.logout(() => {
                    if (req.session && typeof req.session.destroy === 'function') {
                        req.session.destroy(() => finalize());
                    }
                    else {
                        finalize();
                    }
                });
            }
            else {
                finalize();
            }
        }
        catch (error: any) {
            console.error('[Account Delete] Error:', error?.message || error);
            res.status(500).json({ error: 'Internal Server Error' });
        }
    });
}
export function registerMatchAuth(app: Express, { supabase, queueUserSync }: Pick<ServerDependencies, 'supabase' | 'queueUserSync'>) {
    app.post('/api/player/:steamId/auth', express.json(), async (req: any, res) => {
        const { steamId } = req.params;
        const { authCode } = req.body;
        if (!req.isAuthenticated())
            return res.status(401).json({ error: 'Unauthorized' });
        if (!isValidSteamId64(steamId))
            return res.status(400).json({ error: 'Invalid Steam ID' });
        const loggedInSteamId = req.user.id || req.user._json?.steamid;
        if (loggedInSteamId !== steamId) {
            return res.status(403).json({ error: 'You can only update your own Auth Code' });
        }
        if (typeof authCode !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(authCode))
            return res.status(400).json({ error: "Auth Code required" });
        try {
            const { error } = await supabase
                .from('players')
                .update({ auth_code: authCode, auth_code_valid: true })
                .eq('steam_id', steamId);
            if (error)
                throw error;
            // Trigger a crawl of the matches with the new auth code
            console.log(`[Auth] 🔑 Triggering sync for ${steamId} with new Auth Code`);
            queueUserSync(steamId, authCode, ""); // Force a deep sync
            res.json({ success: true });
        }
        catch (error: any) {
            console.error("❌ Auth update error:", error.message);
            res.status(500).json({ error: "Internal Server Error" });
        }
    });
}
