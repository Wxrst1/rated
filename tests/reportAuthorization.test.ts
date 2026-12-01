import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerMatchReport, registerPlayerReport } from '../server/routes/reports';

const owner = '76561198000000001';
const other = '76561198000000002';

// Execute the real route registrations without starting Steam, workers or the server.
function route(path: string, resolved = owner, stats: unknown[] = []) {
  let handlers: Function[] = [];
  let reads = 0;
  let resolutions = 0;
  const cacheKeys: string[] = [];
  const dependencies = {
    getCached: async (key: string) => { cacheKeys.push(key); return { headline: 'Fixture report' }; },
    resolveSteamProfiles: async () => new Map([[owner, { name: 'Owner', avatar: null, registered: true }]]),
    getSteamPlayer: async () => { resolutions++; return { steamId: resolved }; },
    supabase: { from: (table: string) => {
      reads++;
      const data = table === 'matches' ? { id: 'match' } : table === 'player_match_stats' ? stats : [];
      const query: any = {};
      for (const method of ['select', 'eq', 'maybeSingle', 'order', 'limit']) query[method] = () => query;
      query.then = (resolve: Function) => resolve({ data });
      return query;
    } },
  };
  const app = { post: (_path: string, ...middleware: Function[]) => { handlers = middleware; } } as any;
  if (path === '/api/matches/:matchId/analyze') registerMatchReport(app, dependencies as any);
  else registerPlayerReport(app, dependencies as any);
  return {
    async call(user?: string, target: unknown = owner, legacySession = false) {
      let status = 200;
      let body: unknown;
      const req = {
        params: { matchId: 'match', idOrVanity: target }, body: { steamId: target },
        user: legacySession ? { _json: { steamid: user } } : { id: user },
        isAuthenticated: () => Boolean(user),
      };
      const res: any = {
        sendStatus(code: number) { status = code; return res; },
        status(code: number) { status = code; return res; },
        json(value: unknown) { body = value; return res; },
      };
      for (const handler of handlers) {
        let next = false;
        if (handler.length === 3 && handler.name === 'jsonParser') {
          // JSON is already parsed in this in-process request fixture.
          next = true;
        } else await handler(req, res, () => { next = true; });
        if (!next) break;
      }
      return { status, body, reads, resolutions, cacheKeys };
    },
  };
}

test('match analysis rejects guests, other owners and invalid targets before database access', async () => {
  for (const [user, target, expected] of [[undefined, owner, 401], [other, owner, 403], [owner, '', 400], [owner, null, 400]] as const) {
    const result = await route('/api/matches/:matchId/analyze').call(user, target);
    assert.equal(result.status, expected);
    assert.equal(result.reads, 0);
  }
});

test('match analysis never falls back to another participant when owner stats are missing', async () => {
  const result = await route('/api/matches/:matchId/analyze', owner, [{ steam_id: other }]).call(owner);
  assert.equal(result.status, 404);
  assert.equal(result.reads, 3);
});

test('player reports reject guests and other numeric owners before resolving or reading data', async () => {
  for (const [user, target, expected] of [[undefined, 'vanity', 401], [other, owner, 403]] as const) {
    const result = await route('/api/player/:idOrVanity/ai-report').call(user, target);
    assert.equal(result.status, expected);
    assert.equal(result.reads, 0);
    assert.equal(result.resolutions, 0);
  }
});

test('player report vanity targets must resolve to the owner', async () => {
  const denied = await route('/api/player/:idOrVanity/ai-report', other).call(owner, 'vanity');
  assert.equal(denied.status, 403);
  assert.equal(denied.reads, 0);
  assert.equal(denied.resolutions, 1);
  for (const [target, legacy] of [[owner, false], ['vanity', false], ['vanity', true]] as const) {
    const allowed = await route('/api/player/:idOrVanity/ai-report').call(owner, target, legacy);
    assert(allowed.reads > 0, 'Owner must reach report data access');
    assert.equal(allowed.status, 200);
    assert.equal((allowed.body as any).headline, 'Fixture report');
    assert.equal((allowed.body as any).dataQuality.status, 'insufficient-evidence');
  }
});

test('match report success keeps the selected owner and cache identity', async () => {
  const result = await route('/api/matches/:matchId/analyze', owner, [{ steam_id: owner, rating: 1.0, adr: 75 }]).call(owner);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { headline: 'Fixture report' });
  assert.equal(result.cacheKeys.length, 1);
  assert(result.cacheKeys[0].startsWith(`ai:match:v3:match:${owner}:`));
  const updated = await route('/api/matches/:matchId/analyze', owner, [{ steam_id: owner, rating: 1.15, adr: 75 }]).call(owner);
  assert.notEqual(updated.cacheKeys[0], result.cacheKeys[0], 'AI cache key must invalidate when metrics change');
});
