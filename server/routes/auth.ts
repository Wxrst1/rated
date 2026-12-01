import type { Express } from 'express';
import type { ServerDependencies } from '../types';
import { ratedTrust } from '../../lib/ratedTrust';
import { isValidSteamId64 } from '../middleware';
import { isInviteGateEnabled } from '../lib/alphaAccess';
export function registerSteamLogin(app: Express, { passport, STEAM_API_KEY }: Pick<ServerDependencies, 'passport' | 'STEAM_API_KEY'>) {
    app.get('/api/auth/steam', (req: any, res, next) => {
        if (!STEAM_API_KEY) {
            console.error('[Steam login] STEAM_API_KEY is missing');
            return res.redirect('/auth/login?error=steam');
        }
        const runAuth = () => {
            passport.authenticate('steam', (err: any) => {
                if (err) {
                    console.error('[Steam login] Redirect failed:', err?.message || err);
                    return res.redirect('/auth/login?error=steam');
                }
            })(req, res, (err: any) => {
                if (err) {
                    console.error('[Steam login] Middleware error:', err?.message || err);
                    return res.redirect('/auth/login?error=steam');
                }
                next();
            });
        };
        const rawInvite = typeof req.query?.invite === 'string' ? req.query.invite.trim().slice(0, 64) : '';
        if (rawInvite && req.session) {
            req.session.alphaInviteCode = rawInvite;
            req.session.save(() => runAuth());
            return;
        }
        runAuth();
    });
}
export function registerSteamCallback(app: Express, { passport }: Pick<ServerDependencies, 'passport'>) {
    app.get('/api/auth/steam/return', (req, res, next) => {
        passport.authenticate('steam', (err: any, user: any, info: any) => {
            if (err) {
                console.error('[Steam login] Authentication failed:', err?.message || err?.code || err?.name || err);
                return res.redirect('/auth/login?error=steam');
            }
            if (!user) {
                if (info?.message === 'invite_required') {
                    return res.redirect('/auth/login?error=invite');
                }
                return res.redirect('/auth/login?error=steam');
            }
            (req as any).logIn(user, (loginErr: any) => {
                if (loginErr) {
                    console.error('[Steam login] Session could not be saved:', loginErr?.message || loginErr?.code || loginErr?.name);
                    return res.redirect('/auth/login?error=steam');
                }
                res.redirect('/dashboard');
            });
        })(req, res, next);
    });
}
export function registerCurrentUser(app: Express, { supabase }: Pick<ServerDependencies, 'supabase'>) {
    app.get('/api/auth/me', async (req: any, res) => {
        res.setHeader('Cache-Control', 'no-store');
        const authenticated = Boolean(req.isAuthenticated?.());
        let reputation = ratedTrust(0, 0);
        if (authenticated && req.user) {
            try {
                const steamId = req.user.id || req.user._json?.steamid;
                if (isValidSteamId64(steamId)) {
                    const { data } = await supabase.from('reputation_scores').select('positive_votes, total_votes').eq('user_id', steamId).maybeSingle();
                    if (data) {
                        reputation = ratedTrust(data.positive_votes, data.total_votes);
                    }
                }
            }
            catch (e: any) {
                console.warn('[Auth] /api/auth/me reputation lookup failed:', e?.message);
            }
        }
        res.json({
            authenticated,
            inviteRequired: isInviteGateEnabled(),
            reputation,
            user: req.user ? {
                ...req.user,
                steam_id: req.user.id || req.user._json?.steamid
            } : null
        });
    });
}
export function registerLogout(app: Express) {
    app.post('/api/auth/logout', (req: any, res) => {
        const cookieOptions = {
            httpOnly: true,
            sameSite: 'lax' as const,
            secure: process.env.NODE_ENV === 'production',
        };
        req.logout((error: any) => {
            if (error)
                return res.sendStatus(500);
            if (!req.session) {
                res.clearCookie('connect.sid', cookieOptions);
                return res.sendStatus(204);
            }
            req.session.destroy((destroyError: any) => {
                if (destroyError)
                    return res.sendStatus(500);
                res.clearCookie('connect.sid', cookieOptions);
                res.sendStatus(204);
            });
        });
    });
}
