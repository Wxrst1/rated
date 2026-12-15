import path from 'node:path';
import type { Express } from 'express';
import { apiGuard } from '../lib/apiSecurity';
import type { ServerDependencies } from './types';

const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000;
const idempotencyStore = new Map<string, { status: number; body: unknown; expiresAt: number }>();

const STEAM_ID64_RE = /^7656119\d{10}$/;
const SHARE_CODE_RE = /^CSGO(?:-[A-Za-z0-9]{5}){5}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_MATCH_ID_RE = /^\d{1,24}$/;
const VANITY_RE = /^[A-Za-z0-9_-]{2,64}$/;
const MAP_NAME_RE = /^[a-z]{2,3}_[a-z0-9_]{1,32}$/i;
const SAFE_FILENAME_RE = /^[A-Za-z0-9._-]{1,128}$/;

export const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()';

export function buildContentSecurityPolicy(production: boolean): string {
    const analyticsOrigins = process.env.ENABLE_EXTERNAL_ANALYTICS === 'true'
        ? ' https://www.googletagmanager.com https://static.cloudflareinsights.com'
        : '';
    const scriptSrc = production
        ? `script-src 'self'${analyticsOrigins}`
        : `script-src 'self' 'unsafe-inline' 'unsafe-eval'${analyticsOrigins}`;
    const connectSrc = production
        ? "connect-src 'self' https:"
        : "connect-src 'self' ws: wss: http: https:";
    return [
        "default-src 'self'",
        scriptSrc,
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' https: data: blob:",
        connectSrc,
        "object-src 'none'",
        "base-uri 'self'",
        "frame-ancestors 'none'",
        "form-action 'self' https://steamcommunity.com",
    ].join('; ');
}

export function isValidSteamId64(value: unknown): value is string {
    return typeof value === 'string' && STEAM_ID64_RE.test(value);
}

export function isValidShareCode(value: unknown): value is string {
    return typeof value === 'string' && SHARE_CODE_RE.test(value);
}

export function isValidMatchId(value: unknown): value is string {
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (!trimmed || trimmed !== value) return false;
    return UUID_RE.test(trimmed) || SHARE_CODE_RE.test(trimmed) || NUMERIC_MATCH_ID_RE.test(trimmed);
}

export function isValidVanityOrSteamId(value: unknown): value is string {
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (!trimmed || trimmed !== value) return false;
    return STEAM_ID64_RE.test(trimmed) || VANITY_RE.test(trimmed);
}

export function isValidMapName(value: unknown): value is string {
    return typeof value === 'string' && MAP_NAME_RE.test(value);
}

/**
 * Strips PostgREST filter operators, SQL meta-characters, and ASCII control chars
 * from untrusted values before they can reach `.or(...)`, `.filter(...)`, or `.ilike(...)`.
 */
export function sanitizePostgrestFilterValue(input: unknown, maxLength = 128): string {
    if (typeof input !== 'string') return '';
    return input
        .replace(/[\x00-\x1f\x7f]/g, '')
        .replace(/[,.()*%\\;'"`]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, Math.max(1, maxLength));
}

export function sanitizeSearchQuery(input: unknown, maxLength = 100): string {
    if (typeof input !== 'string') return '';
    return input
        .replace(/[\x00-\x1f\x7f]/g, '')
        .trim()
        .slice(0, Math.max(1, maxLength));
}

export function clampPaginationLimit(
    value: unknown,
    options: { defaultLimit?: number; min?: number; max?: number } = {},
): number {
    const defaultLimit = options.defaultLimit ?? 20;
    const min = options.min ?? 1;
    const max = options.max ?? 100;
    const parsed = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
    if (!Number.isFinite(parsed)) return defaultLimit;
    return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

export function clampPaginationOffset(value: unknown, max = 10_000): number {
    const parsed = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.min(max, Math.trunc(parsed));
}

/**
 * Resolves `targetPath` relative to `baseDir` and throws if it escapes `baseDir`
 * via `..`, absolute paths, drive jumps, null bytes, or sibling-prefix tricks.
 */
export function assertSafePath(baseDir: string, targetPath: string): string {
    if (typeof targetPath !== 'string' || !targetPath || targetPath.includes('\0')) {
        throw new Error('Invalid file path');
    }
    if (path.posix.isAbsolute(targetPath) || path.win32.isAbsolute(targetPath)) {
        throw new Error('Absolute file path blocked');
    }
    const root = path.resolve(baseDir);
    // Treat both separator styles as paths on every deployment platform.
    const resolved = path.resolve(root, targetPath.replace(/\\/g, '/'));
    if (resolved !== root && !resolved.startsWith(root + path.sep)) {
        throw new Error('Path traversal attempt blocked');
    }
    return resolved;
}

export function sanitizeFilename(filename: unknown, maxLength = 128): string | null {
    if (typeof filename !== 'string') return null;
    const trimmed = filename.trim();
    if (
        !trimmed ||
        trimmed.length > maxLength ||
        trimmed.includes('\0') ||
        trimmed.includes('..') ||
        trimmed.includes('/') ||
        trimmed.includes('\\') ||
        trimmed.startsWith('.') ||
        !SAFE_FILENAME_RE.test(trimmed)
    ) {
        return null;
    }
    return trimmed;
}

const SENSITIVE_ERROR_PATTERNS = [
    /\bat\s+\S+\s+\([^)]+\)/i,
    /(?:^|\s)(?:[A-Za-z]:\\|\/(?:Users|home|var|etc|opt|srv|app|tmp)\/)\S+/,
    /\b(?:SUPABASE|STEAM_API_KEY|SESSION_SECRET|FACEIT_API_KEY|GEMINI_API_KEY|REDIS_URL|DATABASE_URL)\b/i,
    /\b(?:SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|UNION)\b.*\b(?:FROM|INTO|TABLE|WHERE)\b/i,
    /\b(?:PG|PGRST)\d{3,5}\b/i,
    /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/i,
    /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
];

/**
 * Ensures client-facing error messages never leak stack traces, SQL/PostgREST details,
 * `.env` secrets/tokens, or internal filesystem paths.
 */
export function redactErrorMessage(error: unknown, fallback = 'Internal Server Error'): string {
    if (typeof error !== 'string') return fallback;
    const singleLine = error.replace(/[\r\n]+/g, ' ').trim();
    if (!singleLine || singleLine.length > 200) return fallback;
    for (const pattern of SENSITIVE_ERROR_PATTERNS) {
        if (pattern.test(singleLine)) return fallback;
    }
    return singleLine;
}

export function configureSecurity(app: Express, { production, publicOrigin }: Pick<ServerDependencies, 'production' | 'redis'> & {
    publicOrigin: URL;
}) {
    if (production && (publicOrigin.protocol !== 'https:' || (process.env.SESSION_SECRET?.length ?? 0) < 32)) {
        throw new Error('Production requires HTTPS APP_URL and SESSION_SECRET (32+ characters)');
    }
    if (process.env.TRUST_PROXY === 'loopback') {
        app.set('trust proxy', 'loopback');
    } else if (publicOrigin.protocol === 'https:') {
        app.set('trust proxy', 1);
    }
    const csp = buildContentSecurityPolicy(production);
    app.use((req, res, next) => {
        res.set({
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'DENY',
            'Referrer-Policy': 'strict-origin-when-cross-origin',
            'Permissions-Policy': PERMISSIONS_POLICY,
            'X-DNS-Prefetch-Control': 'off',
            'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
            'Content-Security-Policy': csp,
        });
        if (production) {
            res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
            let pathname: string;
            try {
                pathname = decodeURIComponent(req.path);
            } catch {
                return res.sendStatus(400);
            }
            if (/\.map$/i.test(pathname) || pathname.split(/[\\/]/).some(part => part.startsWith('.'))) {
                return res.sendStatus(404);
            }
        }
        next();
    });
    app.use('/api', apiGuard(publicOrigin.origin));
}
export function configureIdempotency(app: Express) {
    // Run after Passport so anonymous requests cannot replay authenticated responses.
    app.use((req, res, next) => {
        // #19 Idempotency-Key deduplication for mutating API requests
        if ((req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') && req.path.startsWith('/api/')) {
            const session = req as typeof req & { isAuthenticated?: () => boolean; sessionID?: string };
            const rawKey = req.get('Idempotency-Key')?.trim();
            if (session.isAuthenticated?.() && session.sessionID && rawKey && rawKey.length <= 128 && !/[\x00-\x1f\x7f]/.test(rawKey)) {
                const clientScope = session.sessionID;
                const compositeKey = `${clientScope}:${req.method}:${req.path}:${rawKey}`;
                const hit = idempotencyStore.get(compositeKey);
                if (hit && hit.expiresAt > Date.now()) {
                    res.set('X-Idempotent-Replayed', 'true');
                    res.status(hit.status).json(hit.body);
                    return;
                }
                const origJson = res.json.bind(res);
                res.json = ((body: unknown) => {
                    if (res.statusCode >= 200 && res.statusCode < 500) {
                        idempotencyStore.set(compositeKey, {
                            status: res.statusCode,
                            body,
                            expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
                        });
                        if (idempotencyStore.size > 200) {
                            const oldest = idempotencyStore.keys().next().value;
                            if (oldest) idempotencyStore.delete(oldest);
                        }
                    }
                    return origJson(body);
                }) as typeof res.json;
            }
        }
        next();
    });
}

export function configureRequestLogging(app: Express) {
    app.use((req, res, next) => {
        const start = Date.now();
        res.on('finish', () => {
            const duration = Date.now() - start;
            console.log(`[${new Date().toISOString()}] ${req.method} ${req.path} ${res.statusCode} - ${duration}ms`);
        });
        next();
    });
}
export function configureApiFallback(app: Express) {
    app.use('/api', (_req, res) => res.sendStatus(404));
    app.use('/api', (error: {
        status?: number;
    }, _req, res, _next) => {
        const status = error.status === 400 || error.status === 413 ? error.status : 500;
        res.sendStatus(status);
    });
}
