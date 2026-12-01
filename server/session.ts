import express, { type Express } from 'express';
import session from 'express-session';
import crypto from 'node:crypto';
import { Strategy as SteamStrategy } from 'passport-steam';
import type { ServerDependencies } from './types';
import { isAlphaAuthorized, isInviteGateEnabled } from './lib/alphaAccess';
export function createSessionStore(redis: ServerDependencies['redis']) {
    const memoryFallbackSessions = new Map<string, string>();
    const sessionStore = redis ? new class extends session.Store {
        get(id, callback) {
            if (!redis || redis.status !== 'ready') {
                const raw = memoryFallbackSessions.get(id);
                try {
                    return callback(null, raw ? JSON.parse(raw) : null);
                }
                catch {
                    return callback(null, null);
                }
            }
            redis.get(`rated:session:${id}`).then(raw => { try {
                callback(null, raw ? JSON.parse(raw) : null);
            }
            catch {
                callback(null, null);
            } }, () => {
                const raw = memoryFallbackSessions.get(id);
                try {
                    callback(null, raw ? JSON.parse(raw) : null);
                }
                catch {
                    callback(null, null);
                }
            });
        }
        set(id, data, callback) {
            const serialized = JSON.stringify(data);
            memoryFallbackSessions.set(id, serialized);
            if (memoryFallbackSessions.size > 5000) {
                const oldest = memoryFallbackSessions.keys().next().value;
                if (oldest) memoryFallbackSessions.delete(oldest);
            }
            if (!redis || redis.status !== 'ready') {
                return callback?.();
            }
            redis.set(`rated:session:${id}`, serialized, 'EX', 86400).then(() => callback?.(), () => callback?.());
        }
        destroy(id, callback) {
            memoryFallbackSessions.delete(id);
            if (!redis || redis.status !== 'ready') {
                return callback?.();
            }
            redis.del(`rated:session:${id}`).then(() => callback?.(), () => callback?.());
        }
    } : undefined;
    return sessionStore;
}
export function configureSession(app: Express, { redis, production, passport, STEAM_API_KEY, APP_URL, onUserRegister }: Pick<ServerDependencies, 'redis' | 'production' | 'passport' | 'STEAM_API_KEY'> & {
    APP_URL: string;
    onUserRegister: typeof import('../lib/auth').onUserRegister;
}) {
    const sessionStore = createSessionStore(redis);
    app.use(session({
        secret: process.env.SESSION_SECRET || crypto.randomUUID(),
        store: sessionStore,
        resave: false,
        saveUninitialized: false,
        cookie: { maxAge: 86400000, httpOnly: true, secure: production, sameSite: 'lax' }
    }));
    app.use(passport.initialize());
    app.use(passport.session());
    app.use(express.json({ limit: '32kb' }));
    passport.serializeUser((user, done) => {
        done(null, user);
    });
    passport.deserializeUser((obj: any, done) => {
        done(null, obj);
    });
    // Configure Steam Strategy
    passport.use(new SteamStrategy({
        returnURL: `${APP_URL}/api/auth/steam/return`,
        realm: APP_URL,
        apiKey: STEAM_API_KEY || '',
        passReqToCallback: true,
    } as any, async (req: any, identifier: string, profile: any, done: any) => {
        try {
            const steamId = profile?.id || profile?._json?.steamid;
            if (isInviteGateEnabled()) {
                let isAlreadyRegistered = false;
                if (steamId) {
                    const { default: supabase } = await import('../lib/supabase');
                    const { data: existing } = await supabase
                        .from('players')
                        .select('is_registered')
                        .eq('steam_id', String(steamId))
                        .maybeSingle();
                    isAlreadyRegistered = Boolean(existing?.is_registered);
                }
                const inviteCode = req?.session?.alphaInviteCode;
                if (!isAlphaAuthorized({ steamId: String(steamId || ''), inviteCode, isAlreadyRegistered })) {
                    return done(null, false, { message: 'invite_required' });
                }
                if (req?.session) {
                    delete req.session.alphaInviteCode;
                }
            }
            // Step 5: Claim ghost profile and sync user to DB
            const { user, claimStatus } = await onUserRegister(profile);
            if (claimStatus.claimed) {
                console.log(`Welcome! We found ${claimStatus.matchCount} matches already waiting for you.`);
            }
            return done(null, profile);
        }
        catch (err) {
            return done(err);
        }
    }));
}
