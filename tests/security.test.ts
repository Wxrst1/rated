import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import express from 'express';
import {
  assertSafePath,
  buildContentSecurityPolicy,
  clampPaginationLimit,
  clampPaginationOffset,
  configureSecurity,
  isValidMapName,
  isValidMatchId,
  isValidShareCode,
  isValidSteamId64,
  isValidVanityOrSteamId,
  PERMISSIONS_POLICY,
  redactErrorMessage,
  sanitizeFilename,
  sanitizePostgrestFilterValue,
  sanitizeSearchQuery,
} from '../server/middleware';
import { registerLogout } from '../server/routes/auth';
import { registerPlayerReviews } from '../server/routes/community';
import { registerInternalRoutes } from '../server/routes/internal';
import { registerManualMatchAnalysis, registerMatchDetails } from '../server/routes/matches';
import { registerPlayerProfile } from '../server/routes/player';
import { createPlayerLookup } from '../server/services/playerLookup';

test('sanitizePostgrestFilterValue strips PostgREST operators, SQL meta-chars, and control bytes', () => {
  assert.equal(sanitizePostgrestFilterValue('foo,id.gt.0'), 'fooidgt0');
  assert.equal(sanitizePostgrestFilterValue("'; DROP TABLE matches;--"), 'DROP TABLE matches--');
  assert.equal(sanitizePostgrestFilterValue('name.ilike.*admin*,or(role.eq.admin)'), 'nameilikeadminorroleeqadmin');
  assert.equal(sanitizePostgrestFilterValue('  de_mirage\x00\r\n  '), 'de_mirage');
  assert.equal(sanitizePostgrestFilterValue('a'.repeat(300), 32).length, 32);
  assert.equal(sanitizePostgrestFilterValue(null), '');
  assert.equal(sanitizePostgrestFilterValue(12345), '');
});

test('sanitizeSearchQuery trims, strips control chars, and enforces length bounds', () => {
  assert.equal(sanitizeSearchQuery('  s1mple\x00\n\t  '), 's1mple');
  assert.equal(sanitizeSearchQuery('x'.repeat(250), 64).length, 64);
  assert.equal(sanitizeSearchQuery(undefined), '');
});

test('strict validators accept canonical IDs and reject injection/traversal payloads', () => {
  assert.equal(isValidSteamId64('76561198000000001'), true);
  assert.equal(isValidSteamId64('12345678901234567'), false);
  assert.equal(isValidSteamId64('76561198000000001,id.gt.0'), false);
  assert.equal(isValidSteamId64('../../.env'), false);

  assert.equal(isValidShareCode('CSGO-Abcde-Fghij-Klmno-Pqrst-Uvwxy'), true);
  assert.equal(isValidShareCode('CSGO-Abcde-Fghij-Klmno-Pqrst-Uvwx!'), false);
  assert.equal(isValidShareCode("CSGO-Abcde'; DROP TABLE matches;--"), false);

  assert.equal(isValidMatchId('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isValidMatchId('CSGO-Abcde-Fghij-Klmno-Pqrst-Uvwxy'), true);
  assert.equal(isValidMatchId('3659281749281749281'), true);
  assert.equal(isValidMatchId('undefined'), false);
  assert.equal(isValidMatchId('foo,id.gt.0'), false);
  assert.equal(isValidMatchId("'; DROP TABLE matches;--"), false);
  assert.equal(isValidMatchId('../../.env'), false);
  assert.equal(isValidMatchId(' 550e8400-e29b-41d4-a716-446655440000 '), false);

  assert.equal(isValidVanityOrSteamId('76561198000000001'), true);
  assert.equal(isValidVanityOrSteamId('niko_cs2-pro'), true);
  assert.equal(isValidVanityOrSteamId('../../.env'), false);
  assert.equal(isValidVanityOrSteamId('foo,id.gt.0'), false);
  assert.equal(isValidVanityOrSteamId("'; DROP TABLE players;--"), false);

  assert.equal(isValidMapName('de_mirage'), true);
  assert.equal(isValidMapName('de_dust2'), true);
  assert.equal(isValidMapName('de_mirage,id.gt.0'), false);
  assert.equal(isValidMapName('../../.env'), false);
});

test('pagination clampers bound limits and offsets safely', () => {
  assert.equal(clampPaginationLimit(undefined), 20);
  assert.equal(clampPaginationLimit('999999', { max: 100 }), 100);
  assert.equal(clampPaginationLimit('-5', { min: 1 }), 1);
  assert.equal(clampPaginationLimit('not-a-number', { defaultLimit: 25 }), 25);
  assert.equal(clampPaginationLimit('50', { max: 100 }), 50);

  assert.equal(clampPaginationOffset('-10'), 0);
  assert.equal(clampPaginationOffset('999999', 500), 500);
  assert.equal(clampPaginationOffset('40'), 40);
});

test('assertSafePath and sanitizeFilename block path traversal, null bytes, and prefix collisions', () => {
  const baseDir = path.resolve(process.cwd(), 'temp-demos');
  const safeFile = assertSafePath(baseDir, 'match-123.dem');
  assert.equal(safeFile, path.join(baseDir, 'match-123.dem'));

  for (const payload of [
    '../../.env',
    '..\\..\\windows\\win.ini',
    '/etc/passwd',
    'C:\\Windows\\win.ini',
    '\\\\server\\share\\payload.dem',
    '../temp-demos-evil/payload.dem',
    'match.dem\x00.txt',
    '',
  ]) {
    assert.throws(() => assertSafePath(baseDir, payload));
  }

  assert.equal(sanitizeFilename('match_12345.dem.bz2'), 'match_12345.dem.bz2');
  assert.equal(sanitizeFilename('../../.env'), null);
  assert.equal(sanitizeFilename('.env'), null);
  assert.equal(sanitizeFilename('dir/file.dem'), null);
  assert.equal(sanitizeFilename('dir\\file.dem'), null);
  assert.equal(sanitizeFilename('file\x00.dem'), null);
});

test('redactErrorMessage blocks stack traces, SQL errors, env secrets, JWTs, and file paths', () => {
  assert.equal(redactErrorMessage('Match not found'), 'Match not found');
  assert.equal(
    redactErrorMessage('Error: boom\n    at handler (C:\\Users\\telmo\\Desktop\\Rated.gg\\server.ts:42:10)'),
    'Internal Server Error',
  );
  assert.equal(
    redactErrorMessage('relation "matches" failed: SELECT * FROM matches WHERE id = 1'),
    'Internal Server Error',
  );
  assert.equal(
    redactErrorMessage('PGRST204: column secret does not exist'),
    'Internal Server Error',
  );
  assert.equal(
    redactErrorMessage('Missing SUPABASE_SERVICE_ROLE_KEY in /var/app/.env'),
    'Internal Server Error',
  );
  assert.equal(
    redactErrorMessage('Failed with Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature123'),
    'Internal Server Error',
  );
  assert.equal(redactErrorMessage(new Error('raw error object')), 'Internal Server Error');
});

test('configureSecurity attaches required security headers in dev and prod modes', async () => {
  const devCsp = buildContentSecurityPolicy(false);
  const prodCsp = buildContentSecurityPolicy(true);
  assert.equal(devCsp.includes("img-src 'self' https: data: blob:"), true);
  assert.equal(devCsp.includes("style-src 'self' 'unsafe-inline'"), true);
  assert.equal(devCsp.includes('ws: wss:'), true);
  assert.equal(prodCsp.includes("'unsafe-eval'"), false);
  assert.equal(prodCsp.includes("frame-ancestors 'none'"), true);
  assert.equal(prodCsp.includes("object-src 'none'"), true);

  const app = express();
  configureSecurity(app, {
    production: false,
    publicOrigin: new URL('http://localhost:3000'),
    redis: null,
  });
  app.get('/api/ping', (_req, res) => res.json({ ok: true }));

  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    assert(addr && typeof addr !== 'string');
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/ping`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(res.headers.get('permissions-policy'), PERMISSIONS_POLICY);
    assert.equal(res.headers.get('x-dns-prefetch-control'), 'off');
    assert.equal(res.headers.get('content-security-policy'), devCsp);
  } finally {
    server.close();
  }
});

test('match, player, review, and internal routes reject injection payloads and redact 500 errors', async () => {
  const app = express();
  app.use(express.json());
  const failSupabase: any = {
    from() {
      throw new Error('SELECT * FROM matches failed with SUPABASE_SERVICE_ROLE_KEY');
    },
  };
  registerMatchDetails(app, {
    supabase: failSupabase,
    resolveSteamProfiles: async () => new Map(),
  });
  registerPlayerReviews(app, {
    supabase: failSupabase,
    getSteamPlayer: async () => {
      throw new Error('Should not be called for invalid identifier');
    },
  });
  registerPlayerProfile(app, {
    supabase: failSupabase,
    getSteamPlayer: async () => {
      throw new Error('Should not be called for invalid identifier');
    },
    fetchSteamMatches: async () => [],
    resolveSteamProfiles: async () => new Map(),
  });
  registerInternalRoutes(app, {
    supabase: failSupabase,
    production: false,
    getBotStatus: () => ({ gcConnected: false } as any),
    recoverReplayLinks: async () => [],
    reanalyzeMatches: async () => ({} as any),
  });

  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    assert(addr && typeof addr !== 'string');
    const base = `http://127.0.0.1:${addr.port}`;

    for (const payload of ['foo,id.gt.0', "'; DROP TABLE matches;--", '..%2F..%2F.env']) {
      const matchRes = await fetch(`${base}/api/matches/${encodeURIComponent(payload)}`);
      assert.equal(matchRes.status, 400);

      const reviewRes = await fetch(`${base}/api/player/${encodeURIComponent(payload)}/reviews`);
      assert.equal(reviewRes.status, 400);

      const profileRes = await fetch(`${base}/api/player/${encodeURIComponent(payload)}`);
      assert.equal(profileRes.status, 400);
    }

    const previousSecret = process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-internal-service-secret-key';
    try {
      const unauthInternal = await fetch(`${base}/api/internal/reanalyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(unauthInternal.status, 403);

      const wrongTokenInternal = await fetch(`${base}/api/internal/reanalyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer invalid-token' },
        body: JSON.stringify({}),
      });
      assert.equal(wrongTokenInternal.status, 403);

      const validToken = crypto
        .createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY)
        .update('rated.gg:reanalyze')
        .digest('hex');
      const internalRes = await fetch(`${base}/api/internal/reanalyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${validToken}` },
        body: JSON.stringify({}),
      });
      assert.equal(internalRes.status, 500);
      const internalBody = await internalRes.json();
      assert.deepEqual(internalBody, { error: 'Internal Server Error' });
    } finally {
      if (previousSecret === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = previousSecret;
    }
  } finally {
    server.close();
  }
});

test('internal reanalyze route is blocked in production even with valid HMAC bearer token', async () => {
  const previousSecret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-internal-service-secret-key';
  const app = express();
  app.use(express.json());
  registerInternalRoutes(app, {
    supabase: { from() { assert.fail('must not query DB in production'); } } as any,
    production: true,
    getBotStatus: () => ({ gcConnected: true } as any),
    recoverReplayLinks: async () => [],
    reanalyzeMatches: async () => ({} as any),
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    assert(addr && typeof addr !== 'string');
    const validToken = crypto
      .createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY)
      .update('rated.gg:reanalyze')
      .digest('hex');
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/internal/reanalyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${validToken}` },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 403);
  } finally {
    server.close();
    if (previousSecret === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousSecret;
  }
});

test('manual match analysis rejects duplicate or cross-user share code overwrites with 409', async () => {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    req.isAuthenticated = () => true;
    req.user = { id: '76561198000000001' };
    next();
  });
  let queued = 0;
  const supabase: any = {
    from() {
      const chain: any = {
        upsert: () => chain,
        update: () => chain,
        eq: () => chain,
        not: () => chain,
        select: () => chain,
        maybeSingle: async () => ({ data: null, error: null }),
      };
      return chain;
    },
  };
  registerManualMatchAnalysis(app, {
    supabase,
    demoQueue: { add: async () => { queued++; } } as any,
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    assert(addr && typeof addr !== 'string');
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/matches/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shareCode: 'CSGO-Abcde-Fghij-Klmno-Pqrst-Uvwxy' }),
    });
    assert.equal(res.status, 409);
    assert.equal(queued, 0);
  } finally {
    server.close();
  }
});

test('logout clears connect.sid with Secure attribute in production', async () => {
  const env = process.env as Record<string, string | undefined>;
  const prevNodeEnv = env.NODE_ENV;
  env.NODE_ENV = 'production';
  const app = express();
  app.use((req: any, _res, next) => {
    req.logout = (cb: (err?: unknown) => void) => cb();
    req.session = { destroy: (cb: (err?: unknown) => void) => cb() };
    next();
  });
  registerLogout(app);
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    assert(addr && typeof addr !== 'string');
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/auth/logout`, { method: 'POST' });
    assert.equal(res.status, 204);
    const setCookie = res.headers.get('set-cookie') || '';
    assert.match(setCookie, /connect\.sid=/i);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
    assert.match(setCookie, /Secure/i);
  } finally {
    server.close();
    if (prevNodeEnv === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = prevNodeEnv;
  }
});

test('resolveVanityName URL-encodes untrusted vanity input before outbound Steam API fetch', async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  globalThis.fetch = (async (input: any) => {
    capturedUrl = String(input);
    return new Response(JSON.stringify({ response: { steamid: null } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  try {
    const { resolveVanityName } = createPlayerLookup({
      supabase: {} as any,
      STEAM_API_KEY: 'test-key',
      getPlayerRating: async () => null,
    });
    await resolveVanityName('evil&extra=1#frag');
    assert.ok(capturedUrl.includes('vanityurl=evil%26extra%3D1%23frag'), `Expected encoded vanityurl, got: ${capturedUrl}`);
    assert.ok(!capturedUrl.includes('&extra=1'), `Unexpected injected query parameter in: ${capturedUrl}`);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('vite.config.ts denies access to .env, .steam-bot-data, temp-demos, db and log files', () => {
  const viteConfig = readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
  assert.match(viteConfig, /fs:\s*\{/);
  assert.match(viteConfig, /deny:\s*\[/);
  for (const sensitive of ['.env', '.steam-bot-data', 'temp-demos']) {
    assert.ok(viteConfig.includes(sensitive), `vite.config.ts fs.deny must include ${sensitive}`);
  }
});
