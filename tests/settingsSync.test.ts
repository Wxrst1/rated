import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { validShareCode } from '../lib/apiSecurity';
import { isValidSteamId64 } from '../server/middleware';
import { registerSaveSettings } from '../server/routes/settings';
import { routeSource } from './helpers/routeSource';

const STEAM_ID = '76561198000000001';
const VALID_AUTH_CODE = 'ABCD-EFGH-IJKL';
const VALID_MATCH_ID = 'CSGO-abcde-fghij-klmno-pqrst-uvwxy';

interface SettingsCallOptions {
  authenticated?: boolean;
  steamId?: string;
  body?: Record<string, unknown>;
  dbError?: unknown;
  queueMatchAnalysis?: (shareCode: string, steamId: string) => Promise<void>;
  queueUserSync?: (steamId: string, authCode: string, lastShareCode: string) => Promise<void>;
}

async function invokeSaveSettings(options: SettingsCallOptions = {}) {
  const {
    authenticated = true,
    steamId = STEAM_ID,
    body = {},
    dbError = null,
    queueMatchAnalysis = async () => {},
    queueUserSync = async () => {},
  } = options;

  let handler: Function | undefined;
  let status = 200;
  let responseBody: unknown;
  const dbUpdates: Array<{ table: string; payload: unknown; column: string; value: unknown }> = [];

  const supabase = {
    from: (table: string) => ({
      update: (payload: unknown) => ({
        eq: async (column: string, value: unknown) => {
          dbUpdates.push({ table, payload: JSON.parse(JSON.stringify(payload)), column, value });
          return { error: dbError };
        },
      }),
    }),
  };

  runInNewContext(
    ts.transpileModule(routeSource('post', '/api/user/settings'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText,
    {
      app: { post: (_path: string, fn: Function) => { handler = fn; } },
      console: { log() {}, error() {}, warn() {} },
      isValidSteamId64,
      validShareCode,
      supabase,
      queueUserSync,
      require: (id: string) => {
        if (id === '../../lib/matchQueue') return { queueMatchAnalysis };
        throw new Error(`Unexpected dynamic import: ${id}`);
      },
    }
  );

  assert.ok(handler, 'POST /api/user/settings handler must be registered');

  const req = {
    body,
    user: { id: steamId },
    isAuthenticated: () => authenticated,
  };
  const res: any = {
    sendStatus(code: number) { status = code; return res; },
    status(code: number) { status = code; return res; },
    json(value: unknown) { responseBody = JSON.parse(JSON.stringify(value)); return res; },
  };

  await handler(req, res);
  return { status, body: responseBody, dbUpdates };
}

test('saving authCode and matchId queues both initial match analysis and user sync', async () => {
  const matchCalls: Array<[string, string]> = [];
  const syncCalls: Array<[string, string, string]> = [];

  const result = await invokeSaveSettings({
    body: { authCode: VALID_AUTH_CODE, matchId: VALID_MATCH_ID },
    queueMatchAnalysis: async (shareCode, steamId) => { matchCalls.push([shareCode, steamId]); },
    queueUserSync: async (steamId, authCode, matchId) => { syncCalls.push([steamId, authCode, matchId]); },
  });

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { success: true });
  assert.equal(result.dbUpdates.length, 1);
  assert.deepEqual(result.dbUpdates[0], {
    table: 'players',
    payload: { auth_code: VALID_AUTH_CODE, latest_match_id: VALID_MATCH_ID, auth_code_valid: true },
    column: 'steam_id',
    value: STEAM_ID,
  });
  assert.deepEqual(matchCalls, [[VALID_MATCH_ID, STEAM_ID]]);
  assert.deepEqual(syncCalls, [[STEAM_ID, VALID_AUTH_CODE, VALID_MATCH_ID]]);
});

test('failure in initial match queueing does not block queueUserSync', async () => {
  const syncCalls: Array<[string, string, string]> = [];

  const result = await invokeSaveSettings({
    body: { authCode: VALID_AUTH_CODE, matchId: VALID_MATCH_ID },
    queueMatchAnalysis: async () => { throw new Error('metadata queue unavailable'); },
    queueUserSync: async (steamId, authCode, matchId) => { syncCalls.push([steamId, authCode, matchId]); },
  });

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { success: true });
  assert.deepEqual(syncCalls, [[STEAM_ID, VALID_AUTH_CODE, VALID_MATCH_ID]]);
});

test('failure in queueUserSync does not block initial match analysis or settings save', async () => {
  const matchCalls: Array<[string, string]> = [];

  const result = await invokeSaveSettings({
    body: { authCode: VALID_AUTH_CODE, matchId: VALID_MATCH_ID },
    queueMatchAnalysis: async (shareCode, steamId) => { matchCalls.push([shareCode, steamId]); },
    queueUserSync: async () => { throw new Error('crawl queue unavailable'); },
  });

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { success: true });
  assert.deepEqual(matchCalls, [[VALID_MATCH_ID, STEAM_ID]]);
});

test('saving matchId without authCode queues only match analysis', async () => {
  const matchCalls: Array<[string, string]> = [];
  const syncCalls: Array<[string, string, string]> = [];

  const result = await invokeSaveSettings({
    body: { authCode: '', matchId: VALID_MATCH_ID },
    queueMatchAnalysis: async (shareCode, steamId) => { matchCalls.push([shareCode, steamId]); },
    queueUserSync: async (steamId, authCode, matchId) => { syncCalls.push([steamId, authCode, matchId]); },
  });

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { success: true });
  assert.deepEqual(matchCalls, [[VALID_MATCH_ID, STEAM_ID]]);
  assert.deepEqual(syncCalls, []);
});

test('registerSaveSettings rejects unauthenticated requests and invalid inputs with 401/400', async () => {
  let handler: Function | undefined;
  let dbTouched = false;
  let syncTouched = false;

  const app = {
    post: (path: string, fn: Function) => { assert.equal(path, '/api/user/settings'); handler = fn; },
    delete: () => {},
  } as any;
  registerSaveSettings(app, {
    supabase: { from: () => { dbTouched = true; throw new Error('should not touch DB'); } } as any,
    queueUserSync: async () => { syncTouched = true; },
  });

  assert.ok(handler);

  const call = async (authenticated: boolean, steamId: string, body: Record<string, unknown>) => {
    let status = 200;
    const res: any = {
      sendStatus(code: number) { status = code; return res; },
      status(code: number) { status = code; return res; },
      json() { return res; },
    };
    await handler!({ isAuthenticated: () => authenticated, user: { id: steamId }, body }, res);
    return status;
  };

  assert.equal(await call(false, STEAM_ID, { authCode: VALID_AUTH_CODE, matchId: VALID_MATCH_ID }), 401);
  assert.equal(await call(true, 'invalid-steam-id', { authCode: VALID_AUTH_CODE, matchId: VALID_MATCH_ID }), 400);
  assert.equal(await call(true, STEAM_ID, { authCode: 'bad code with spaces!', matchId: VALID_MATCH_ID }), 400);
  assert.equal(await call(true, STEAM_ID, { authCode: 12345 as any, matchId: VALID_MATCH_ID }), 400);
  assert.equal(await call(true, STEAM_ID, { authCode: VALID_AUTH_CODE, matchId: 'not-a-share-code' }), 400);
  assert.equal(dbTouched, false);
  assert.equal(syncTouched, false);
});

test('DELETE /api/user/account requires auth and anonymizes player data + destroys session', async () => {
  let deleteHandler: Function | undefined;
  const updates: Array<{ table: string; payload: any; value: string }> = [];
  const deletes: Array<{ table: string; value: string }> = [];

  const app = {
    post: () => {},
    delete: (path: string, fn: Function) => { assert.equal(path, '/api/user/account'); deleteHandler = fn; },
  } as any;

  const supabase = {
    from: (table: string) => ({
      update: (payload: any) => ({
        eq: async (_col: string, value: string) => {
          updates.push({ table, payload, value });
          return { error: null };
        },
      }),
      delete: () => ({
        eq: async (_col: string, value: string) => {
          deletes.push({ table, value });
          return { error: null };
        },
      }),
    }),
  } as any;

  registerSaveSettings(app, { supabase, queueUserSync: async () => {} });
  assert.ok(deleteHandler);

  // Unauthenticated -> 401
  let unauthStatus = 200;
  await deleteHandler!(
    { isAuthenticated: () => false },
    { status(c: number) { unauthStatus = c; return this; }, json() { return this; } },
  );
  assert.equal(unauthStatus, 401);

  // Authenticated -> anonymize + clear session
  let authStatus = 200;
  let authBody: any;
  let clearedCookie = '';
  let sessionDestroyed = false;
  await deleteHandler!(
    {
      isAuthenticated: () => true,
      user: { id: STEAM_ID },
      logout: (cb: () => void) => cb(),
      session: { destroy: (cb: () => void) => { sessionDestroyed = true; cb(); } },
    },
    {
      status(c: number) { authStatus = c; return this; },
      clearCookie(name: string) { clearedCookie = name; return this; },
      json(body: any) { authBody = body; return this; },
    },
  );

  assert.equal(authStatus, 200);
  assert.deepEqual(authBody, { success: true });
  assert.equal(sessionDestroyed, true);
  assert.equal(clearedCookie, 'connect.sid');
  assert.equal(updates.length, 1);
  assert.equal(updates[0].table, 'players');
  assert.equal(updates[0].payload.is_registered, false);
  assert.equal(updates[0].payload.auth_code, null);
  assert.equal(updates[0].payload.name, 'Deleted Player');
  assert.deepEqual(deletes, [{ table: 'user_share_codes', value: STEAM_ID }]);
});
