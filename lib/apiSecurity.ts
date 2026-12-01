import type { Request, RequestHandler } from 'express';

export const validSteamId = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{17}$/.test(value);
export const validShareCode = (value: unknown): value is string =>
  typeof value === 'string' && /^CSGO(?:-[A-Za-z0-9]{5}){5}$/.test(value);

export function requireOwner(target: (req: Request) => unknown): RequestHandler {
  return (req, res, next) => {
    const auth = req as Request & { isAuthenticated?: () => boolean; user?: unknown };
    if (!auth.isAuthenticated?.()) return res.sendStatus(401);
    const user = auth.user as { id?: string; _json?: { steamid?: string } };
    const steamId = target(req);
    if (!validSteamId(steamId)) return res.sendStatus(400);
    if (steamId !== (user.id || user._json?.steamid)) return res.sendStatus(403);
    next();
  };
}

export function apiGuard(origin: string, now = Date.now): RequestHandler {
  const buckets = new Map<string, { expires: number; count: number }>();
  let sweep = 0;
  return (req, res, next) => {
    const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (write && req.get('origin') !== origin) return res.sendStatus(403);
    const time = now();
    if (time >= sweep) {
      sweep = time + 60_000;
      for (const [key, bucket] of buckets) if (bucket.expires <= time) buckets.delete(key);
    }
    const key = `${write}:${req.ip}`;
    let bucket = buckets.get(key);
    if (!bucket || bucket.expires <= time) {
      if (!bucket && buckets.size >= 10_000) return res.sendStatus(429);
      bucket = { expires: time + 60_000, count: 0 };
      buckets.set(key, bucket);
    }
    if (++bucket.count > (write ? 20 : 120)) {
      res.set('Retry-After', String(Math.ceil((bucket.expires - time) / 1000)));
      return res.sendStatus(429);
    }
    next();
  };
}
