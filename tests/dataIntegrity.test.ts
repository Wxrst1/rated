import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  finiteNonNegativeOrNull,
  finiteNumberOrNull,
  finitePercentOrNull,
  finitePositiveOrNull,
  firstFiniteNonNegative,
  firstFinitePositive,
  isEnemyKill,
  modeSafePremierRating,
  safeRatio,
  safeUnixSeconds,
  validCompetitiveRankOrNull,
  validPremierRatingOrNull,
} from '../lib/playerMetrics';
import { matchPremierRating } from '../lib/matchDisplay';
import { decorateProfileHistory } from '../server/profile/history';
import { loadProfileSummary } from '../server/profile/summary';
import { loadProfileEncounters } from '../server/profile/encounters';
import { registerLeaderboard } from '../server/routes/discovery';
import {
  computeMatchTrustScore,
  registerMatchDetails,
  sanitizeMatchPlayerName,
} from '../server/routes/matches';

test('Premier vs Competitive rank separation rejects 1-18 rank IDs and non-Premier modes', () => {
  for (const leaked of [0, 1, 10, 18, 100, -5, NaN, Infinity, -Infinity, null, undefined, '', 14273.5, true]) {
    assert.equal(validPremierRatingOrNull(leaked), null);
    assert.equal(modeSafePremierRating('premier', leaked), null);
    assert.equal(matchPremierRating('premier', leaked), null);
  }
  assert.equal(validPremierRatingOrNull(14273), 14273);
  assert.equal(modeSafePremierRating('premier', 14273), 14273);
  assert.equal(modeSafePremierRating('PREMIER', 14273), 14273);
  assert.equal(matchPremierRating('competitive', 14273), null);
  assert.equal(matchPremierRating('wingman', 14273), null);
  assert.equal(matchPremierRating(null, 14273), null);

  assert.equal(validCompetitiveRankOrNull(1), 1);
  assert.equal(validCompetitiveRankOrNull(18), 18);
  assert.equal(validCompetitiveRankOrNull(0), null);
  assert.equal(validCompetitiveRankOrNull(19), null);
  assert.equal(validCompetitiveRankOrNull(14273), null);
});

test('decorateProfileHistory never injects competitive per-map ranks into premierRating', () => {
  const dedupeMap = new Map<string, any>([
    ['comp-1', { id: 'comp-1', map: 'de_mirage', gameMode: 'competitive', premierRating: 12, time: 100 }],
    ['comp-2', { id: 'comp-2', map: 'de_inferno', gameMode: 'competitive', premierRating: null, time: 200 }],
    ['prem-1', { id: 'prem-1', map: 'de_ancient', gameMode: 'premier', premierRating: 15400, time: 300 }],
    ['prem-corrupt', { id: 'prem-corrupt', map: 'de_nuke', gameMode: 'premier', premierRating: 15, time: 250 }],
  ]);

  const steamData: any = {
    perMapRanks: [
      { map: 3, rank: 14 }, // de_mirage -> rank 14
      { map: 6, rank: 9 },  // de_inferno -> rank 9
    ],
  };

  const result = decorateProfileHistory(dedupeMap, steamData);
  const byId = new Map(result.map((m: any) => [m.id, m]));

  assert.equal(byId.get('comp-1').premierRating, null);
  assert.equal(byId.get('comp-1').competitiveRank, 14);
  assert.equal(byId.get('comp-2').premierRating, null);
  assert.equal(byId.get('comp-2').competitiveRank, 9);
  assert.equal(byId.get('prem-1').premierRating, 15400);
  assert.equal(byId.get('prem-corrupt').premierRating, null);
});

test('missing vs genuine zero metrics never coerce null/NaN/Infinity into fake 0', () => {
  assert.equal(finiteNumberOrNull(0), 0);
  assert.equal(finiteNumberOrNull(null), null);
  assert.equal(finiteNumberOrNull(undefined), null);
  assert.equal(finiteNumberOrNull(NaN), null);
  assert.equal(finiteNumberOrNull(Infinity), null);
  assert.equal(finiteNumberOrNull(-Infinity), null);
  assert.equal(finiteNumberOrNull(''), null);
  assert.equal(finiteNumberOrNull(false), null);

  assert.equal(finiteNonNegativeOrNull(0), 0);
  assert.equal(finiteNonNegativeOrNull(-1), null);
  assert.equal(finitePositiveOrNull(0), null);
  assert.equal(finitePositiveOrNull(320), 320);
  assert.equal(finitePercentOrNull(0), 0);
  assert.equal(finitePercentOrNull(100), 100);
  assert.equal(finitePercentOrNull(101), null);
  assert.equal(finitePercentOrNull(-0.1), null);

  // Genuine 0 must win over fallback values
  assert.equal(firstFiniteNonNegative(0, 1.5), 0);
  assert.equal(firstFiniteNonNegative(null, NaN, Infinity, 0), 0);
  assert.equal(firstFiniteNonNegative(null, undefined, NaN), null);
  assert.equal(firstFinitePositive(0, 420), 420);
  assert.equal(firstFinitePositive(0, null, NaN), null);

  assert.equal(safeRatio(0, 10), 0);
  assert.equal(safeRatio(10, 0), null);
  assert.equal(safeRatio(10, NaN), null);
  assert.equal(safeUnixSeconds('not-a-date'), 0);
  assert.equal(safeUnixSeconds('2026-11-10T12:00:00Z'), 1794312000);
});

test('loadProfileSummary preserves genuine zeros, avoids fake 1 total kill, and excludes unrated matches from map avgRating', async () => {
  const supabase: any = {
    from: () => ({
      select: () => ({
        eq: async () => ({ data: [{ kills: 0, wallbang_kills: 0, smoke_kills: 0 }] }),
      }),
    }),
  };

  // Case 1: genuine 0 DB stats must NOT fall back to external computedStats
  const zeroSummary = await loadProfileSummary(
    {
      internalizedMatches: [],
      dbProfile: { avg_kd: 0, avg_hs: 0, avg_adr: 0, avg_kast: 0, avg_rating: 0, avg_accuracy: 0, avg_ttd: 0, avg_reaction: 0 },
      steamData: {
        banCheckAvailable: false,
        isBanned: false,
        computedStats: { kd: 1.8, hs: 55, adr: '95.0', accuracy: 25, hltv: '1.3' },
      } as any,
      allMatches: [
        { map: 'de_mirage', result: 'WIN', rating: 1.4, source: 'INTERNAL' },
        { map: 'de_mirage', result: 'TBD', status: 'SYNCING', rating: 0, source: 'CRAWLER' },
        { map: 'de_mirage', result: 'LOSS', rating: null, source: 'INTERNAL' },
      ],
    },
    { supabase },
    '76561198000000001',
  );

  assert.equal(zeroSummary.finalStats.kd, 0);
  assert.equal(zeroSummary.finalStats.hs, 0);
  assert.equal(zeroSummary.finalStats.adr, 0);
  assert.equal(zeroSummary.finalStats.kast, 0);
  assert.equal(zeroSummary.finalStats.rating, 0);
  assert.equal(zeroSummary.finalStats.ttd, null);
  assert.equal(zeroSummary.finalStats.reaction, null);
  assert.equal(zeroSummary.aggregates.total_kills, 0);
  assert.equal(zeroSummary.aggregates.wallbang, 0);
  assert.equal(zeroSummary.aggregates.smoke, 0);
  // Only the 1 confirmed rated match (1.4) counts toward avgRating — not diluted by null or SYNCING!
  assert.equal(zeroSummary.mapStats[0].avgRating, 1.4);

  // Case 2: completely missing stats stay null, never fake 0
  const missingSummary = await loadProfileSummary(
    {
      internalizedMatches: [],
      dbProfile: null,
      steamData: { banCheckAvailable: false, isBanned: false } as any,
      allMatches: [],
    },
    { supabase },
    '76561198000000001',
  );

  assert.equal(missingSummary.finalStats.kd, null);
  assert.equal(missingSummary.finalStats.hs, null);
  assert.equal(missingSummary.finalStats.adr, null);
  assert.equal(missingSummary.finalStats.kast, null);
  assert.equal(missingSummary.finalStats.rating, null);
  assert.equal(missingSummary.winRate, null);
});

test('loadProfileEncounters blocks competitive rank leaks and Infinity ratings', async () => {
  const coRows = [
    { match_id: 'm-comp', steam_id: '76561198000000099', team_group: 0, rating: Infinity, premier_rating_after: 18 },
    { match_id: 'm-prem', steam_id: '76561198000000099', team_group: 0, rating: 1.25, premier_rating_after: 16500 },
    { match_id: 'm-prem-bad', steam_id: '76561198000000099', team_group: 0, rating: NaN, premier_rating_after: 12 },
  ];
  const matchesMap = new Map<string, any>([
    ['m-comp', { id: 'm-comp', game_mode: 'competitive', played_at: '2026-11-15T12:00:00Z' }],
    ['m-prem', { id: 'm-prem', game_mode: 'premier', played_at: null }],
    ['m-prem-bad', { id: 'm-prem-bad', game_mode: 'premier', played_at: '2026-11-20T12:00:00Z' }],
  ]);
  const supabase: any = {
    from: () => ({
      select: () => ({
        in: () => ({
          neq: async () => ({ data: coRows, error: null }),
        }),
      }),
    }),
  };

  const encounters = await loadProfileEncounters(
    {
      matchIds: ['m-comp', 'm-prem', 'm-prem-bad'],
      internalizedMatches: [{ id: 'm-prem', result: 'WIN' } as any],
      dbStatsRows: [
        { match_id: 'm-comp', team_group: 0 },
        { match_id: 'm-prem', team_group: 0 },
        { match_id: 'm-prem-bad', team_group: 0 },
      ] as any,
      matchSteamId: '76561198000000001',
      matchesMap,
    },
    {
      supabase,
      resolveSteamProfiles: async () => new Map([['76561198000000099', { name: 'Teammate', avatar: '', registered: false }]]),
    },
  );

  assert.equal(encounters.length, 1);
  assert.equal(encounters[0].premierRating, 16500);
  assert.equal(encounters[0].avgRating, 1.25);
});

test('leaderboard filters leaked competitive ranks from Premier mode and sanitizes non-finite stats', async () => {
  let handler: Function;
  const rows = [
    { steamId: '76561198000000001', name: 'LegitPremier', rating: 18500, kd: 1.35, adr: 88, hs_percent: 45 },
    { steamId: '76561198000000002', name: 'LeakedCompRank', rating: 16, kd: 1.1, adr: 70, hs_percent: 40 },
    { steamId: '76561198000000003', name: 'CorruptStats', rating: 12000, kd: Infinity, adr: NaN, hs_percent: 150 },
  ];
  const supabase: any = {
    rpc: async () => ({ data: rows, error: null }),
    from: () => ({
      select: () => ({
        in: () => ({
          eq: async () => ({ data: [] }),
        }),
      }),
    }),
  };
  registerLeaderboard({ get: (_p: string, fn: Function) => { handler = fn; } } as any, { supabase });

  let status = 200;
  let body: any;
  const res: any = {
    setHeader() {},
    status(code: number) { status = code; return res; },
    json(val: any) { body = val; return res; },
  };
  await handler!({ query: { mode: 'premier' } }, res);

  assert.equal(status, 200);
  assert.equal(body.length, 2);
  assert.equal(body[0].steamId, '76561198000000001');
  assert.equal(body[0].rating, 18500);
  assert.equal(body[1].steamId, '76561198000000003');
  assert.equal(body[1].kd, null);
  assert.equal(body[1].adr, null);
  assert.equal(body[1].hs_percent, null);
});

test('match details endpoint sanitizes non-finite metrics and blocks competitive rank IDs from Premier fields', async () => {
  let handler: Function;
  const matchId = '11111111-1111-4111-8111-111111111111';
  const matchRow = {
    id: matchId,
    match_id: '999',
    share_code: 'CSGO-Abcde-Fghij-Klmno-Pqrst-Uvwxy',
    map: 'de_mirage',
    played_at: '2026-11-10T12:00:00Z',
    score_team1: 13,
    score_team2: 10,
    game_mode: 'competitive',
    tick_rate: 64,
    round_history: {},
  };
  const statsRows = [
    {
      steam_id: '76561198000000001',
      team_group: 0,
      team_number: 2,
      result: 'WIN',
      kills: 20,
      deaths: 10,
      assists: 4,
      headshots: 0,
      hs_percent: 0,
      adr: NaN,
      kd: 2,
      kast: null,
      rating: 1.2,
      premier_rating_after: 15,
      premier_rating_before: 14,
      avg_time_to_damage: 0,
      avg_reaction_time: Infinity,
      avg_crosshair_dist: null,
      shots_fired: 0,
      accuracy: null,
    },
    {
      steam_id: '76561198000000002',
      team_group: 1,
      team_number: 3,
      result: 'LOSS',
      kills: 10,
      deaths: 20,
      assists: 2,
      headshots: 5,
      hs_percent: 50,
      adr: 65,
      kd: 0.5,
      kast: 60,
      rating: null,
      premier_rating_after: 12,
      premier_rating_before: 12,
      avg_time_to_damage: 450,
      avg_reaction_time: 260,
      avg_crosshair_dist: 6,
      shots_fired: 50,
      accuracy: 0,
    },
  ];

  const supabase: any = {
    from(table: string) {
      const q: any = {
        select() { return q; },
        eq() { return q; },
        in() { return q; },
        limit() { return q; },
        maybeSingle: async () => ({ data: table === 'matches' ? matchRow : null, error: null }),
        then(resolve: Function) {
          if (table === 'player_match_stats') return resolve({ data: statsRows, error: null });
          if (table === 'reputation_scores') return resolve({ data: [], error: null });
          return resolve({ data: [], error: null });
        },
      };
      return q;
    },
  };

  registerMatchDetails({ get: (_p: string, fn: Function) => { handler = fn; } } as any, {
    supabase,
    resolveSteamProfiles: async () => new Map([
      ['76561198000000001', { name: 'P1', avatar: null, registered: true }],
      ['76561198000000002', { name: 'P2', avatar: null, registered: false }],
    ]),
  });

  let status = 200;
  let body: any;
  const res: any = {
    status(code: number) { status = code; return res; },
    json(val: any) { body = val; return res; },
  };
  await handler!({ params: { matchId }, query: { fresh: '1' } }, res);

  assert.equal(status, 200);
  assert.equal(body.match.totalRounds, 23);
  const p1 = body.team1[0];
  const p2 = body.team2[0];
  assert.equal(p1.premierRatingAfter, null);
  assert.equal(p1.premierRatingBefore, null);
  assert.equal(p1.hsPercent, 0); // genuine 0 preserved
  assert.equal(p1.adr, null); // NaN -> null
  assert.equal(p1.kast, null);
  assert.equal(p1.avgTTD, null); // 0ms TTD -> null
  assert.equal(p1.avgReaction, null); // Infinity -> null
  assert.equal(p1.accuracy, null); // 0 shots_fired -> null
  assert.equal(p2.premierRatingAfter, null);
  assert.equal(p2.accuracy, 0); // genuine 0% accuracy on 50 shots preserved
  assert.equal(p2.rating, null);
});

test('BRAND.md kill definition counts enemy kills only and rejects team kills, suicides, and unknown sides', () => {
  assert.equal(isEnemyKill({ attackerSid: '76561198000000001', victimSid: '76561198000000002', attackerTeam: 2, victimTeam: 3 }), true);
  assert.equal(isEnemyKill({ attackerSid: '76561198000000001', victimSid: '76561198000000002', attackerTeam: 3, victimTeam: 2 }), true);
  // Team kill (same side)
  assert.equal(isEnemyKill({ attackerSid: '76561198000000001', victimSid: '76561198000000002', attackerTeam: 2, victimTeam: 2 }), false);
  assert.equal(isEnemyKill({ attackerSid: '76561198000000001', victimSid: '76561198000000002', attackerTeam: 3, victimTeam: 3 }), false);
  // Suicide
  assert.equal(isEnemyKill({ attackerSid: '76561198000000001', victimSid: '76561198000000001', attackerTeam: 2, victimTeam: 3 }), false);
  // World kill / missing attacker or victim
  assert.equal(isEnemyKill({ attackerSid: '0', victimSid: '76561198000000002', attackerTeam: 2, victimTeam: 3 }), false);
  assert.equal(isEnemyKill({ attackerSid: null, victimSid: '76561198000000002', attackerTeam: 2, victimTeam: 3 }), false);
  // Unknown or spectator sides must NEVER be assumed enemy kills
  assert.equal(isEnemyKill({ attackerSid: '76561198000000001', victimSid: '76561198000000002', attackerTeam: 0, victimTeam: 3 }), false);
  assert.equal(isEnemyKill({ attackerSid: '76561198000000001', victimSid: '76561198000000002', attackerTeam: 2, victimTeam: 0 }), false);
  assert.equal(isEnemyKill({ attackerSid: '76561198000000001', victimSid: '76561198000000002', attackerTeam: 1, victimTeam: 2 }), false);
});

test('match Trust Score consistency: < 10 matches without hard bans yields null, >= 10 or hard ban yields numeric tr', () => {
  // < 10 matches with no bans -> tr: null, trSample preserved
  const buildingClean = computeMatchTrustScore({
    careerCount: 1,
    registered: false,
    vacBanned: false,
    faceitBans: [],
    flags: [],
  });
  assert.deepEqual(buildingClean, { tr: null, trSample: 1 });

  // < 10 matches with single-match outlier ('Match Autoflag') and no hard account ban -> must NOT drop to 40
  const buildingOutlier = computeMatchTrustScore({
    careerCount: 4,
    registered: false,
    vacBanned: false,
    faceitBans: [],
    flags: [{ type: 'Match Autoflag', severity: 'high', description: 'Single-match anomaly' }],
  });
  assert.deepEqual(buildingOutlier, { tr: null, trSample: 4 });

  // < 10 matches with non-hard ban (Steam Game Ban or minor FACEIT ban) -> still tr: null
  const buildingSoftBan = computeMatchTrustScore({
    careerCount: 9,
    registered: true,
    vacBanned: false,
    faceitBans: [{ reason: 'Unsportsmanlike conduct' }],
    flags: [
      { type: 'Game Ban', severity: 'low', description: 'Game ban' },
      { type: 'FACEIT Ban (Unsportsmanlike conduct)', severity: 'medium', description: 'Conduct' },
    ],
  });
  assert.deepEqual(buildingSoftBan, { tr: null, trSample: 9 });

  // >= 10 matches clean -> valid numeric tr (5-100)
  const established = computeMatchTrustScore({
    careerCount: 10,
    registered: false,
    vacBanned: false,
    faceitBans: [],
    flags: [],
  });
  assert.equal(established.tr, 100);
  assert.equal(established.trSample, 10);

  // < 10 matches WITH VAC ban -> valid numeric tr (5-100) and ignores Match Autoflag double penalty
  const vacBanned = computeMatchTrustScore({
    careerCount: 1,
    registered: false,
    vacBanned: true,
    faceitBans: [],
    flags: [
      { type: 'VAC Ban', severity: 'high', description: 'Active VAC ban' },
      { type: 'Match Autoflag', severity: 'high', description: 'Single-match anomaly' },
    ],
  });
  assert.equal(typeof vacBanned.tr, 'number');
  assert.ok(vacBanned.tr! >= 5 && vacBanned.tr! <= 100);
  assert.equal(vacBanned.tr, 40);
  assert.equal(vacBanned.trSample, 1);

  // < 10 matches WITH severe FACEIT ban (Cheating/Evasion/Boosting) -> valid numeric tr
  const faceitCheater = computeMatchTrustScore({
    careerCount: 2,
    registered: true,
    vacBanned: false,
    faceitBans: [{ reason: 'Cheating' }],
    flags: [{ type: 'FACEIT Ban (Cheating)', severity: 'high', description: 'Severe FACEIT ban' }],
  });
  assert.equal(faceitCheater.tr, 45);
  assert.equal(faceitCheater.trSample, 2);

  // Invisible/blank Unicode player names fall back cleanly to Steam ID
  assert.equal(sanitizeMatchPlayerName('   \u2800\u3164\u200B\u034F\uFEFF  ', '76561198000000001'), '76561198000000001');
  assert.equal(sanitizeMatchPlayerName('', '76561198000000001'), '76561198000000001');
  assert.equal(sanitizeMatchPlayerName('  s1mple\u200B ', '76561198000000001'), 's1mple');
});

test('match details endpoint returns tr: null + trSample for < 10 matches, numeric tr for >= 10, and sanitizes blank names', async () => {
  let handler: Function;
  const matchId = '22222222-2222-4222-8222-222222222222';
  const matchRow = {
    id: matchId,
    match_id: '1000',
    share_code: 'CSGO-Bcdef-Ghijk-Lmnop-Qrstu-Vwxyz',
    map: 'de_inferno',
    played_at: '2026-11-12T12:00:00Z',
    score_team1: 13,
    score_team2: 7,
    game_mode: 'premier',
    tick_rate: 64,
    round_history: {},
  };
  const statsRows = [
    {
      steam_id: '76561198000000011',
      team_group: 0,
      team_number: 2,
      result: 'WIN',
      kills: 24,
      deaths: 10,
      assists: 3,
      headshots: 18,
      hs_percent: 75,
      adr: 105,
      kd: 2.4,
      kast: 80,
      rating: 1.5,
      premier_rating_after: 18000,
      premier_rating_before: 17700,
      avg_time_to_damage: 240, // triggers single-match Match Autoflag
      avg_reaction_time: 210,
      avg_crosshair_dist: 4.5,
      shots_fired: 100,
      accuracy: 28,
    },
    {
      steam_id: '76561198000000012',
      team_group: 1,
      team_number: 3,
      result: 'LOSS',
      kills: 15,
      deaths: 16,
      assists: 4,
      headshots: 7,
      hs_percent: 46,
      adr: 78,
      kd: 0.94,
      kast: 68,
      rating: 1.02,
      premier_rating_after: 17500,
      premier_rating_before: 17800,
      avg_time_to_damage: 460,
      avg_reaction_time: 260,
      avg_crosshair_dist: 6.5,
      shots_fired: 110,
      accuracy: 21,
    },
  ];
  const careerRows = [
    // Player 1 has only 2 career matches
    { steam_id: '76561198000000011', preaim_percent: 4.5, avg_time_to_damage: 240, hs_percent: 75, rating: 1.5 },
    { steam_id: '76561198000000011', preaim_percent: 6.0, avg_time_to_damage: 420, hs_percent: 50, rating: 1.1 },
    // Player 2 has 10 career matches
    ...Array.from({ length: 10 }, () => ({
      steam_id: '76561198000000012',
      preaim_percent: 7.2,
      avg_time_to_damage: 470,
      hs_percent: 45,
      rating: 1.05,
    })),
  ];

  let pmsCalls = 0;
  const supabase: any = {
    from(table: string) {
      const q: any = {
        select() { return q; },
        eq() { return q; },
        in() { return q; },
        limit() { return q; },
        maybeSingle: async () => ({ data: table === 'matches' ? matchRow : null, error: null }),
        then(resolve: Function) {
          if (table === 'player_match_stats') {
            pmsCalls++;
            return resolve({ data: pmsCalls === 1 ? statsRows : careerRows, error: null });
          }
          if (table === 'reputation_scores') return resolve({ data: [], error: null });
          return resolve({ data: [], error: null });
        },
      };
      return q;
    },
  };

  registerMatchDetails({ get: (_p: string, fn: Function) => { handler = fn; } } as any, {
    supabase,
    resolveSteamProfiles: async () => new Map([
      ['76561198000000011', { name: '\u2800\u3164\u200B', avatar: null, registered: false }],
      ['76561198000000012', { name: 'Veteran', avatar: null, registered: true }],
    ]),
  });

  let status = 200;
  let body: any;
  const res: any = {
    status(code: number) { status = code; return res; },
    json(val: any) { body = val; return res; },
  };
  await handler!({ params: { matchId }, query: { fresh: '1' } }, res);

  assert.equal(status, 200);
  const p1 = body.team1[0];
  const p2 = body.team2[0];
  assert.equal(p1.tr, null); // < 10 matches, even with Match Autoflag
  assert.equal(p1.trSample, 2);
  assert.ok(p1.flags.some((f: any) => f.type === 'Match Autoflag')); // flag remains observational
  assert.equal(p1.name, '76561198000000011'); // invisible name sanitized to Steam ID
  assert.equal(p2.tr, 100); // >= 10 matches -> valid numeric tr
  assert.equal(p2.trSample, 10);
  assert.equal(p2.name, 'Veteran');
});
