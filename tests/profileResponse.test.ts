import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { registerPlayerProfile } from '../server/routes/player';

const owner = '76561198000000001';
const other = '76561198000000002';
const code = 'CSGO-Abcde-Fghij-Klmno-Pqrst-Uvwxy';

test('public profile preserves the complete response across history and calculation extraction', async () => {
  const stats = ['m1', 'm2'].map((match_id, index) => ({
    match_id, steam_id: owner, team_group: index === 0 ? 1 : 0, result: index === 0 ? 'LOSS' : 'WIN',
    kills: 20, deaths: 10, assists: 4, adr: 90, kd: 2, rating: 1.2, kast: 75,
    hs_percent: 40, shots_fired: 100, accuracy: 20, premier_rating_after: 12000,
    avg_time_to_damage: 500, avg_reaction_time: 300, avg_crosshair_dist: 7,
  }));
  const matches = ['m1', 'm2', 'pending'].map((id, index) => ({ id,
    share_code: index === 2 ? code : `code-${id}`, map: index === 2 ? 'de_dust2' : 'de_cache',
    played_at: `2026-11-${10 + index}T12:00:00Z`, game_mode: 'premier',
    score_team1: index === 0 ? 8 : 13, score_team2: index === 0 ? 13 : 10,
    round_history: {},
  }));
  const player = { steam_id: owner, name: 'Saved fixture player', auth_code: 'private-fixture-code', level: 5 };
  const queries: string[] = [];
  const supabase = {
    rpc: async () => ({ data: [{ avg_kd: 2, avg_rating: 1.2, avg_adr: 90, avg_kast: 75, total_matches: 2 }] }),
    from(table: string) {
      let fields = '';
      let ids: string[];
      let opponents = false;
      let count = false;
      const query: any = {};
      query.select = (value: string, options?: { head?: boolean }) => { fields = value; count = Boolean(options?.head); return query; };
      query.in = (_field: string, values: string[]) => { ids = values; return query; };
      query.neq = () => { opponents = true; return query; };
      for (const method of ['update', 'insert', 'eq', 'order', 'limit', 'maybeSingle', 'single']) query[method] = () => query;
      query.then = (resolve: Function) => {
        queries.push(`${table}:${fields}`);
        let data: any = [];
        if (table === 'players') data = player;
        if (table === 'reputation_scores') data = { positive_votes: 0, total_votes: 0 };
        if (table === 'matches') data = matches.filter(match => !ids || ids.includes(match.id) || ids.includes(match.share_code));
        if (table === 'player_match_stats') data = opponents
          ? stats.map((row, index) => ({ ...row, steam_id: other, team_group: 1 }))
          : fields.includes('matches(map)') ? stats.map(row => ({ ...row, matches: { map: 'de_cache' } })) : stats;
        if (table === 'user_share_codes') data = [{ share_code: code, processed: true, fail_reason: 'Replay unavailable', created_at: '2026-11-12T12:00:00Z' }];
        return resolve({ data, count: count ? 2 : undefined, error: null });
      };
      return query;
    },
  };
  let handler: Function;
  let steamLookups = 0;
  registerPlayerProfile({ get: (_path: string, callback: Function) => { handler = callback; } } as any, {
    supabase, getSteamPlayer: async () => { steamLookups++; return { steamId: owner, name: 'Fixture player', avatar: 'avatar.png',
      steamLevel: 5, banCheckAvailable: true, isBanned: false, perMapRanks: [], premierRating: 12000,
      computedStats: { hs: 40, kd: 2, accuracy: 20, adr: '90.0', hltv: '1.2' } }; },
    fetchSteamMatches: async () => [],
    resolveSteamProfiles: async () => new Map([[other, { name: 'Fixture teammate', avatar: 'other.png', registered: true }]]),
  } as any);
  let status = 200;
  let body: any;
  const res: any = { status(code: number) { status = code; return res; }, json(value: any) { body = JSON.parse(JSON.stringify(value)); } };
  await handler!({ params: { idOrVanity: owner }, query: { view: 'stored' } }, res);
  assert.equal(status, 200);
  assert.equal(body.profile.personaname, 'Saved fixture player');
  assert.equal(body.matches.length, 2);
  assert.equal(steamLookups, 0);
  assert.ok(queries.some(query => query.startsWith('matches:')));
  assert.ok(queries.every(query => !query.includes('round_history')));
  assert.equal(JSON.stringify(body).includes('private-fixture-code'), false);
  queries.length = 0;
  await handler!({ params: { idOrVanity: owner } }, res);
  assert.equal(status, 200);
  assert.equal(body.matches.length, 3);
  assert.equal(body.user.stats.totalWins, 2);
  assert.equal(body.encounters[0].together, 1);
  assert.equal(body.encounters[0].against, 1);
  assert.equal(JSON.stringify(body).includes('private-fixture-code'), false);
  const fixture = new URL('./fixtures/profile-response.json', import.meta.url);
  if (process.env.UPDATE_PROFILE_FIXTURE === '1') writeFileSync(fixture, JSON.stringify({ body, queries }, null, 2) + '\n');
  assert.deepEqual({ body, queries }, JSON.parse(readFileSync(fixture, 'utf8')));
});
