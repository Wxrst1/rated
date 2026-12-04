import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DISCORD_EMBED_COLORS,
  buildDiscordMatchEmbed,
  buildSteamMatchDm,
  isValidDiscordWebhook,
  notifyMatchAnalyzed,
  resetNotifiedMatchesForTests,
} from '../lib/matchNotifications';
import type { ParsedMatch, ParsedPlayerStats } from '../lib/demoParser';

function makePlayer(overrides: Partial<ParsedPlayerStats>): ParsedPlayerStats {
  return {
    steamId: '76561198000000001',
    name: 'Wxrst',
    teamNumber: 2,
    result: 'WIN',
    kills: 24,
    deaths: 13,
    assists: 5,
    headshots: 11,
    hsPercent: 46,
    damage: 2100,
    adr: 98.4,
    kd: 1.85,
    plusMinus: 11,
    mvps: 4,
    kills3: 2,
    kills4: 0,
    kills5: 1,
    clutch1v1: 1,
    clutch1v2: 0,
    clutch1v3: 0,
    clutch1v4: 0,
    clutch1v5: 0,
    wallbangKills: 0,
    smokeKills: 0,
    shotsFired: 200,
    shotsHit: 60,
    accuracy: 30,
    kast: 80,
    rating: 1.48,
    group: 0,
    teamDamage: 0,
    toxicMessages: 0,
    utilityDamage: 120,
    enemiesFlashed: 4,
    flashDuration: 5.2,
    multiKills: { k3: 2, k4: 0, k5: 1 },
    clutches: { v1: 1, v2: 0, v3: 0, v4: 0, v5: 0 },
    weaponStats: {},
    hitStats: { head: 11, chest: 20, stomach: 10, leftArm: 2, rightArm: 2, leftLeg: 1, rightLeg: 1, neck: 0 },
    firstKills: 4,
    firstDeaths: 1,
    trades: 2,
    tradeDeaths: 1,
    ...overrides,
  };
}

const sampleMatch: ParsedMatch = {
  map: 'de_dust2',
  playedAt: new Date(),
  scoreTeam1: 13,
  scoreTeam2: 5,
  totalRounds: 18,
  players: [
    makePlayer({ steamId: '76561198000000001', name: 'Wxrst', rating: 1.48 }),
    makePlayer({ steamId: '76561198000000002', name: 'Opponent', result: 'LOSS', kills: 9, deaths: 15, rating: 0.72 }),
  ],
  roundHistory: [],
  killLog: [],
  clutches: [],
  gameMode: 'premier',
  durationSeconds: 1800,
  region: 'EU',
  tickRate: 64,
};

test('isValidDiscordWebhook strictly allows only official Discord webhook URLs', () => {
  assert.equal(isValidDiscordWebhook('https://discord.com/api/webhooks/123456789/AbCdEf_123-xyz'), true);
  assert.equal(isValidDiscordWebhook('https://evil.example.com/api/webhooks/123/abc'), false);
  assert.equal(isValidDiscordWebhook('http://127.0.0.1:3000/hook'), false);
  assert.equal(isValidDiscordWebhook(''), false);
});

test('buildSteamMatchDm formats dynamic highlight messages and direct match link with UTM', () => {
  const msg = buildSteamMatchDm({
    matchId: 'match-123',
    map: 'de_dust2',
    scoreTeam1: 13,
    scoreTeam2: 5,
    player: sampleMatch.players[0],
    appUrl: 'https://rated.example.com/',
  });
  assert.ok(msg.includes('Dust II'));
  assert.ok(msg.includes('ACE!') || msg.includes('1v3') || msg.includes('1.48'));
  assert.ok(
    msg.includes(
      'https://rated.example.com/match/match-123?player=76561198000000001&utm_source=steam-bot&utm_campaign=match_report',
    ),
  );

  // Fallback for quiet match with no rare highlights
  const quietMsg = buildSteamMatchDm({
    matchId: 'match-quiet',
    map: 'de_mirage',
    scoreTeam1: 13,
    scoreTeam2: 11,
    player: {
      ...sampleMatch.players[0],
      kills5: 0,
      kills4: 0,
      clutch1v1: 0,
      clutch1v2: 0,
      clutch1v3: 0,
      clutch1v4: 0,
      clutch1v5: 0,
      smokeKills: 0,
      wallbangKills: 0,
      weaponStats: {},
      rating: 1.05,
      assists: 2,
      tradeDeaths: 1,
      utilityDamage: 40,
      enemiesFlashed: 3,
      firstKills: 1,
      hsPercent: 40,
    },
    appUrl: 'https://rated.example.com',
  });
  assert.ok(quietMsg.includes('Mirage (13-11 · WIN)'));
  assert.ok(quietMsg.includes('https://rated.example.com/match/match-quiet?player=76561198000000001'));
});

test('notifyMatchAnalyzed posts Discord embed, DMs only registered friends, and deduplicates', async () => {
  resetNotifiedMatchesForTests();
  const dms: Array<[string, string]> = [];
  let webhookCalls = 0;

  const embed = buildDiscordMatchEmbed({
    matchId: 'match-456',
    parsed: sampleMatch,
    registeredSteamIds: new Set(['76561198000000001']),
    appUrl: 'https://rated.example.com',
  });
  assert.equal(embed.title, 'Dust II · 13–5 (PREMIER)');
  assert.ok(embed.description.includes('Wxrst'));
  assert.ok(embed.description.includes('ACE'));

  const res1 = await notifyMatchAnalyzed({
    dbMatchId: 'match-456',
    parsed: sampleMatch,
    registeredSteamIds: new Set(['76561198000000001']),
    appUrl: 'https://rated.example.com',
    webhookUrl: 'https://discord.com/api/webhooks/123456789/ValidToken_123',
    enableSteamDm: true,
    sendSteamDm: (sid, msg) => {
      dms.push([sid, msg]);
      return true;
    },
    fetchImpl: (async () => {
      webhookCalls++;
      return { ok: true, status: 204 } as Response;
    }) as typeof fetch,
  });

  assert.deepEqual(res1, { discordSent: true, discordWebhooksSent: 1, steamDmsSent: 1 });
  assert.equal(webhookCalls, 1);
  assert.equal(dms.length, 1);
  assert.equal(dms[0][0], '76561198000000001');

  // Second call for same matchId is deduplicated
  const res2 = await notifyMatchAnalyzed({
    dbMatchId: 'match-456',
    parsed: sampleMatch,
    registeredSteamIds: new Set(['76561198000000001']),
    webhookUrl: 'https://discord.com/api/webhooks/123456789/ValidToken_123',
    sendSteamDm: () => true,
  });
  assert.deepEqual(res2, { discordSent: false, discordWebhooksSent: 0, steamDmsSent: 0 });
});

test('notifyMatchAnalyzed routes per-player webhooks, deduplicates shared squad webhook, and respects steamDmEnabled=false', async () => {
  resetNotifiedMatchesForTests();
  const postedUrls: string[] = [];
  const dmTargets: string[] = [];

  const sharedWebhook = 'https://discord.com/api/webhooks/999999999/SharedSquadToken_1';
  const res = await notifyMatchAnalyzed({
    dbMatchId: 'match-per-player-1',
    parsed: sampleMatch,
    playerPreferences: [
      { steamId: '76561198000000001', discordWebhookUrl: sharedWebhook, steamDmEnabled: true },
      { steamId: '76561198000000002', discordWebhookUrl: sharedWebhook, steamDmEnabled: false },
    ],
    appUrl: 'https://rated.example.com',
    enableSteamDm: true,
    sendSteamDm: (sid) => {
      dmTargets.push(sid);
      return true;
    },
    fetchImpl: (async (url) => {
      postedUrls.push(String(url));
      return { ok: true, status: 204 } as Response;
    }) as typeof fetch,
  });

  assert.deepEqual(res, { discordSent: true, discordWebhooksSent: 1, steamDmsSent: 1 });
  assert.deepEqual(postedUrls, [sharedWebhook]);
  assert.deepEqual(dmTargets, ['76561198000000001']);
});

test('buildDiscordMatchEmbed builds iconic result-coded Rated Match Card with inline fields and viral CTA', () => {
  const squadMatch: ParsedMatch = {
    ...sampleMatch,
    players: [
      makePlayer({ steamId: '76561198000000001', name: 'Wxrst', teamNumber: 2, result: 'WIN', kills: 24, deaths: 13, assists: 5, adr: 98.4, hsPercent: 46, rating: 1.48 }),
      makePlayer({ steamId: '76561198000000003', name: 'Teammate1', teamNumber: 2, result: 'WIN', kills: 18, deaths: 14, assists: 4, adr: 81.2, hsPercent: 39, rating: 1.15 }),
      makePlayer({ steamId: '76561198000000004', name: 'Teammate2', teamNumber: 2, result: 'WIN', kills: 15, deaths: 15, assists: 3, adr: 72.0, hsPercent: 33, rating: 0.98 }),
      makePlayer({ steamId: '76561198000000002', name: 'Opponent', teamNumber: 3, result: 'LOSS', kills: 9, deaths: 15, assists: 2, adr: 55.0, hsPercent: 22, rating: 0.72 }),
    ],
  };

  const winEmbed = buildDiscordMatchEmbed({
    matchId: 'match-viral-1',
    parsed: squadMatch,
    registeredSteamIds: new Set(['76561198000000001']),
    appUrl: 'https://rated.example.com/',
  });

  assert.equal(winEmbed.color, DISCORD_EMBED_COLORS.WIN);
  assert.equal(winEmbed.author?.name, 'Rated · Verified Match');
  assert.equal(winEmbed.footer?.text, 'Played in this lobby? Claim your verified CS2 telemetry on Rated.');

  const serialized = JSON.stringify(winEmbed);
  assert.ok(!serialized.includes('Rated.gg'), 'Embed copy must never contain Rated.gg');

  const fieldByName = new Map(winEmbed.fields.map((f) => [f.name, f]));
  assert.equal(fieldByName.get('Score & Map')?.inline, true);
  assert.ok(fieldByName.get('Score & Map')?.value.includes('Dust II'));
  assert.ok(fieldByName.get('Score & Map')?.value.includes('13–5'));
  assert.ok(fieldByName.get('Score & Map')?.value.includes('WIN'));

  assert.equal(fieldByName.get('★ Match MVP')?.inline, true);
  assert.ok(fieldByName.get('★ Match MVP')?.value.includes('Wxrst'));
  assert.ok(fieldByName.get('★ Match MVP')?.value.includes('1.48'));

  const playerLine = fieldByName.get('Player Line');
  assert.equal(playerLine?.inline, true);
  assert.ok(playerLine?.value.includes('`24/13/5`'));
  assert.ok(playerLine?.value.includes('98 ADR'));
  assert.ok(playerLine?.value.includes('46% HS'));
  assert.ok(playerLine?.value.includes('**1.48** Rating'));

  const squadField = fieldByName.get('Squad');
  assert.equal(squadField?.inline, true);
  assert.equal(squadField?.value, '1 Rated · 2 teammates (4 in lobby)');

  const linksField = fieldByName.get('Match & 2D Replay');
  assert.equal(linksField?.inline, true);
  assert.ok(linksField?.value.includes('[Match Page](https://rated.example.com/match/match-viral-1)'));
  assert.ok(linksField?.value.includes('[2D Replay](https://rated.example.com/match/match-viral-1#replay)'));

  // LOSS color for losing tracked player
  const lossEmbed = buildDiscordMatchEmbed({
    matchId: 'match-viral-1',
    parsed: squadMatch,
    registeredSteamIds: new Set(['76561198000000002']),
    appUrl: 'https://rated.example.com',
  });
  assert.equal(lossEmbed.color, DISCORD_EMBED_COLORS.LOSS);

  // TIE / Neutral color for tied match or mixed opposing tracked players
  const tieMatch: ParsedMatch = {
    ...sampleMatch,
    scoreTeam1: 12,
    scoreTeam2: 12,
    players: [makePlayer({ steamId: '76561198000000001', name: 'Wxrst', result: 'TIE' })],
  };
  const tieEmbed = buildDiscordMatchEmbed({
    matchId: 'match-tie-1',
    parsed: tieMatch,
    registeredSteamIds: new Set(['76561198000000001']),
    appUrl: 'https://rated.example.com',
  });
  assert.equal(tieEmbed.color, DISCORD_EMBED_COLORS.TIE);

  const mixedEmbed = buildDiscordMatchEmbed({
    matchId: 'match-viral-1',
    parsed: squadMatch,
    registeredSteamIds: new Set(['76561198000000001', '76561198000000002']),
    appUrl: 'https://rated.example.com',
  });
  assert.equal(mixedEmbed.color, DISCORD_EMBED_COLORS.TIE);
});

test('buildDiscordMatchEmbed skips missing metrics cleanly without inventing zeros and handles empty players', () => {
  const partialPlayer = makePlayer({
    steamId: '76561198000000010',
    name: 'NoTelemetry',
    result: 'WIN',
    kills: 17,
    deaths: 12,
    assists: 3,
    adr: 0,
    hsPercent: Number.NaN,
    rating: 0,
    kills5: 0,
  });

  const partialMatch: ParsedMatch = {
    ...sampleMatch,
    players: [partialPlayer],
  };

  const embed = buildDiscordMatchEmbed({
    matchId: 'match-partial-1',
    parsed: partialMatch,
    registeredSteamIds: new Set(['76561198000000010']),
    appUrl: 'https://rated.example.com',
  });

  const fieldByName = new Map(embed.fields.map((f) => [f.name, f]));
  // Falls back to Top Fragger when no player has a positive rating
  const topFragger = fieldByName.get('★ Top Fragger');
  assert.ok(topFragger, 'Should show ★ Top Fragger when rating is unavailable');
  assert.ok(topFragger.value.includes('`17/12/3`'));
  assert.ok(!topFragger.value.includes('ADR'), 'Must not invent 0 ADR');
  assert.ok(!topFragger.value.includes('HS'), 'Must not invent 0% HS or NaN% HS');
  assert.ok(!topFragger.value.includes('Rating'), 'Must not invent 0.00 Rating');

  const playerLine = fieldByName.get('Player Line');
  assert.ok(playerLine?.value.includes('`17/12/3`'));
  assert.ok(!playerLine?.value.includes('0 ADR'));
  assert.ok(!playerLine?.value.includes('HS'));
  assert.ok(!playerLine?.value.includes('Rating'));

  // Empty players list produces a safe card without MVP or Player Line fields
  const emptyEmbed = buildDiscordMatchEmbed({
    matchId: 'match-empty-1',
    parsed: { ...sampleMatch, players: [] },
    registeredSteamIds: new Set(),
    appUrl: 'https://rated.example.com',
  });
  assert.equal(emptyEmbed.color, DISCORD_EMBED_COLORS.TIE);
  assert.ok(!emptyEmbed.fields.some((f) => f.name.includes('MVP') || f.name.includes('Top Fragger')));
  assert.ok(!emptyEmbed.fields.some((f) => f.name.includes('Player Line')));
  assert.ok(emptyEmbed.fields.some((f) => f.name === 'Match & 2D Replay'));
});
