import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { routeSource } from './helpers/routeSource';

async function request(path: string, bindings: Record<string, unknown> = {}, params = {}) {
  let handler: Function;
  let status = 200;
  let body: any;
  let redirect: string;
  runInNewContext(ts.transpileModule(routeSource('get', path), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText, {
    app: { get: (_path: string, fn: Function) => { handler = fn; } },
    console: { log() {}, error() {}, warn() {} },
    ...bindings,
  });
  const res: any = {
    status(value: number) { status = value; return res; },
    json(value: unknown) { body = JSON.parse(JSON.stringify(value)); return res; },
    redirect(value: string) { status = 302; redirect = value; return res; },
  };
  await handler!({ params, query: {}, isAuthenticated: () => false }, res);
  return { status, body, redirect };
}

test('platform coverage counts indexed participants, not website accounts', async () => {
  const result = await request('/api/stats', {
    redis: null,
    demoQueue: { getWaitingCount: async () => 2, getActiveCount: async () => 1 },
    getCached: async (_key: string, load: Function) => load(),
    supabase: {
      rpc: async (name: string) => {
        assert.equal(name, 'platform_coverage');
        return { data: { playerCount: 120, matchCount: 8, mapCount: 3 }, error: null };
      },
      from() { assert.fail('Coverage must not count website accounts'); },
    },
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { playerCount: 120, matchCount: 8, mapCount: 3, activeSyncs: 3 });
  const unavailable = await request('/api/stats', { getCached: async () => { throw new Error('offline'); } });
  assert.equal(unavailable.status, 503);
  assert.deepEqual(unavailable.body, { error: 'Stats unavailable' });
});

test('anonymous feed returns cached public matches without a player lookup', async () => {
  const match = { id: 'match', map: 'de_cache', score_team1: 13, score_team2: 8 };
  const result = await request('/api/matches/feed', {
    getCached: async () => [match],
    supabase: { from() { assert.fail('Anonymous feed must not query player stats'); } },
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, [match]);
});

test('feed publishes recorded quality without exposing raw round telemetry', async () => {
  const metricQuality = { version: 1, adr: { status: 'consistent' }, kast: { status: 'partial' } };
  const result = await request('/api/matches/feed', {
    getCached: async (_key: string, load: Function) => load(),
    supabase: { from: () => ({ select: () => ({ order: () => ({ limit: async () => ({
      data: [{ id: 'match', round_history: { metricQuality, privatePayload: 'not public' } }], error: null,
    }) }) }) }) },
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, [{ id: 'match', metricQuality }]);
});

test('cached platform totals still read live queue counts without Redis', async () => {
  const result = await request('/api/stats', {
    redis: null,
    getCached: async () => ({ playerCount: 12, matchCount: 8, activeSyncs: 999 }),
    demoQueue: { getWaitingCount: async () => 3, getActiveCount: async () => 2 },
  });
  assert.deepEqual(result.body, { playerCount: 12, matchCount: 8, activeSyncs: 5 });
  const unavailable = await request('/api/stats', {
    getCached: async () => ({ playerCount: 12, matchCount: 8 }),
    demoQueue: { getWaitingCount: async () => { throw new Error('queue unavailable'); }, getActiveCount: async () => 0 },
  });
  assert.equal(unavailable.status, 503);
});

test('public profile aliases preserve encoded redirects', async () => {
  for (const [path, params] of [['/id/:vanity', { vanity: 'a/b ?' }], ['/profiles/:steamid', { steamid: 'a/b ?' }]] as const) {
    const result = await request(path, {}, params);
    assert.equal(result.status, 302);
    assert.equal(result.redirect, '/player/a%2Fb%20%3F');
  }
});

test('match detail and search preserve early validation without external requests', async () => {
  const result = await request('/api/matches/:matchId', {}, { matchId: 'undefined' });
  assert.equal(result.status, 400);
  assert.deepEqual(result.body, { error: 'Valid Match ID or Share Code is required' });
  const search = await request('/api/search/preview');
  assert.equal(search.status, 200);
  assert.equal(search.body, null);
});
