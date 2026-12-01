import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReviewReport } from '../lib/reviewSignals';
import { evaluatePlayerFlags } from '../src/lib/playerFlags';

function makeReviewReport(overrides: Partial<ReviewReport> = {}): ReviewReport {
  return {
    version: 1,
    calibration: 'experimental',
    status: 'no-pattern-triggered',
    eligibleMatches: 12,
    duels: 140,
    excludedMatches: 0,
    requiredMatches: 10,
    requiredDuels: 100,
    flags: [],
    ...overrides,
  };
}

test('verified member with sufficient sample and 0 flags scores 100 with +2 account bonus', () => {
  const result = evaluatePlayerFlags({
    accountStatus: 'NO_BAN_REPORTED',
    vacBanned: false,
    gameBans: 0,
    economyBan: 'none',
    steamLevel: 24,
    isRegistered: true,
    statisticalSample: 15,
    analyzedMatches: 15,
    reviewReport: makeReviewReport(),
    averages: { wallbangPct: 3.2, smokePct: 4.1 },
    avgTeamDamage: 8,
  });

  assert.equal(result.hardFlags.length, 0);
  assert.equal(result.softFlags.length, 0);
  assert.equal(result.allFlags.length, 0);
  assert.equal(result.conductFlags.length, 0);
  assert.equal(result.conductStatus, 'good');
  assert.equal(result.accountFlagsScore, 100);
  assert.equal(result.anomaliesScore, 100);
  assert.equal(result.statisticalTrust, 100);
  assert.equal(result.accountBonus, 2);
  assert.equal(result.trustScore, 100);
  assert.equal(result.tiles.steamBans, 0);
  assert.equal(result.tiles.demoFlags, 0);
  assert.equal(result.tiles.hardCount, 0);
  assert.equal(result.tiles.softCount, 0);
  assert.equal(result.tiles.visibility, 'Member');
  assert.equal(result.categories.length, 4);
  const integrityCategories = result.categories.filter((cat) => cat.id !== 'behavior');
  assert.ok(integrityCategories.every((cat) => cat.status === 'no-impact' && cat.statusLabel === 'No Impact'));
  const conductCategory = result.categories.find((cat) => cat.id === 'behavior');
  assert.equal(conductCategory?.title, 'Lobby Conduct');
  assert.equal(conductCategory?.status, 'conduct-good');
  assert.equal(conductCategory?.statusLabel, 'Good Standing');
});

test('VAC or game ban produces VAC_OR_GAME_BAN hard flag and drops account & trust scores', () => {
  const result = evaluatePlayerFlags({
    accountStatus: 'BAN_RECORDED',
    vacBanned: true,
    gameBans: 1,
    isRegistered: true,
    statisticalSample: 12,
    analyzedMatches: 12,
    reviewReport: makeReviewReport(),
  });

  assert.equal(result.hardFlags.length, 1);
  assert.equal(result.hardFlags[0].code, 'VAC_OR_GAME_BAN');
  assert.equal(result.hardFlags[0].severity, 'hard');
  assert.equal(result.accountFlagsScore, 45);
  assert.equal(result.accountBonus, 0);
  assert.ok(result.trustScore !== null && result.trustScore < 85);
  assert.equal(result.tiles.steamBans, 2);
  const accountCat = result.categories.find((c) => c.id === 'account');
  assert.equal(accountCat?.status, 'hard-flag');
  assert.equal(accountCat?.statusLabel, 'Hard Flag');
});

test('multi-timing outlier (2 review flags) produces MULTI_TIMING_OUTLIER hard flag', () => {
  const report = makeReviewReport({
    status: 'review-needed',
    flags: [
      {
        code: 'rapid-first-shots',
        label: 'Repeated short onset-to-shot intervals',
        explanation: 'Test',
        count: 40,
        sample: 120,
        rate: 40 / 120,
        interval: [0.25, 0.42],
        matches: 8,
        examples: [],
      },
      {
        code: 'rapid-precise-preaim',
        label: 'Short intervals with precise pre-shot alignment',
        explanation: 'Test',
        count: 25,
        sample: 110,
        rate: 25 / 110,
        interval: [0.15, 0.31],
        matches: 6,
        examples: [],
      },
    ],
  });

  const result = evaluatePlayerFlags({
    accountStatus: 'NO_BAN_REPORTED',
    statisticalSample: 12,
    analyzedMatches: 12,
    reviewReport: report,
  });

  assert.ok(result.hardFlags.some((f) => f.code === 'MULTI_TIMING_OUTLIER'));
  assert.equal(result.softFlags.filter((f) => f.category === 'aim').length, 0);
  assert.equal(result.anomaliesScore, 60);
  assert.equal(result.statisticalTrust, 60);
  assert.equal(result.tiles.demoFlags, 2);
  const aimCat = result.categories.find((c) => c.id === 'aim');
  assert.equal(aimCat?.status, 'hard-flag');
});

test('soft flags trigger for low Steam level, wallbang outlier, and small sample', () => {
  const fullSample = evaluatePlayerFlags({
    accountStatus: 'NO_BAN_REPORTED',
    steamLevel: 3,
    statisticalSample: 14,
    analyzedMatches: 14,
    reviewReport: makeReviewReport(),
    averages: { wallbangPct: 12.5, smokePct: 14.0 },
    behavioralAnomalies: ['Repeated early disconnects'],
  });

  const codes = fullSample.softFlags.map((f) => f.code);
  assert.ok(codes.includes('LOW_STEAM_LEVEL'));
  assert.ok(codes.includes('WALLBANG_OUTLIER'));
  assert.ok(codes.includes('SMOKE_KILL_OUTLIER'));
  assert.ok(!codes.includes('BEHAVIORAL_WARNING'));
  assert.equal(fullSample.hardFlags.length, 0);
  assert.equal(fullSample.accountFlagsScore, 88);
  assert.equal(fullSample.anomaliesScore, 70);
  assert.equal(fullSample.statisticalTrust, 70);

  const smallSample = evaluatePlayerFlags({
    accountStatus: 'NO_BAN_REPORTED',
    statisticalSample: 4,
    analyzedMatches: 4,
    averages: { wallbangPct: 25, smokePct: 30 },
  });

  assert.ok(smallSample.softFlags.some((f) => f.code === 'SMALL_SAMPLE'));
  assert.ok(!smallSample.softFlags.some((f) => f.code === 'WALLBANG_OUTLIER'));
  assert.equal(smallSample.anomaliesScore, 100);
  assert.equal(smallSample.statisticalTrust, null);
  assert.equal(smallSample.trustScore, null);
  const patternsCat = smallSample.categories.find((c) => c.id === 'patterns');
  assert.equal(patternsCat?.status, 'pending');
  assert.equal(patternsCat?.statusLabel, 'Building sample');
});

test('high team damage is tracked in conductFlags and never creates a fair-play hard flag or lowers trust', () => {
  const result = evaluatePlayerFlags({
    accountStatus: 'NO_BAN_REPORTED',
    vacBanned: false,
    gameBans: 0,
    steamLevel: 20,
    isRegistered: true,
    statisticalSample: 15,
    analyzedMatches: 15,
    reviewReport: makeReviewReport(),
    avgTeamDamage: 65,
  });

  assert.equal(result.hardFlags.length, 0);
  assert.equal(result.softFlags.length, 0);
  assert.equal(result.anomaliesScore, 100);
  assert.equal(result.statisticalTrust, 100);
  assert.equal(result.trustScore, 100);
  assert.equal(result.conductStatus, 'toxic');
  assert.ok(result.conductFlags.some((f) => f.code === 'HIGH_TEAM_DAMAGE' && f.severity === 'toxic'));
  const conductCat = result.categories.find((c) => c.id === 'behavior');
  assert.equal(conductCat?.title, 'Lobby Conduct');
  assert.equal(conductCat?.status, 'conduct-toxic');
  assert.equal(conductCat?.statusLabel, 'Toxic Behavior');
});

test('moderate team damage produces conduct caution without lowering trustScore', () => {
  const result = evaluatePlayerFlags({
    accountStatus: 'NO_BAN_REPORTED',
    vacBanned: false,
    gameBans: 0,
    steamLevel: 18,
    statisticalSample: 15,
    analyzedMatches: 15,
    reviewReport: makeReviewReport(),
    avgTeamDamage: 28,
  });

  assert.equal(result.hardFlags.length, 0);
  assert.equal(result.softFlags.length, 0);
  assert.equal(result.anomaliesScore, 100);
  assert.equal(result.statisticalTrust, 100);
  assert.equal(result.trustScore, 100);
  assert.equal(result.conductStatus, 'caution');
  assert.ok(result.conductFlags.some((f) => f.code === 'TEAM_DAMAGE_CAUTION' && f.severity === 'caution'));
  const conductCat = result.categories.find((c) => c.id === 'behavior');
  assert.equal(conductCat?.status, 'conduct-caution');
  assert.equal(conductCat?.statusLabel, 'Team Damage / Caution');
});

test('toxic comms reports or flagged chat messages route exclusively into conductFlags', () => {
  const result = evaluatePlayerFlags({
    accountStatus: 'NO_BAN_REPORTED',
    statisticalSample: 15,
    analyzedMatches: 15,
    reviewReport: makeReviewReport(),
    behavioralAnomalies: ['TOXIC_COMMUNICATION_REPORTS'],
    toxicMessagesTotal: 4,
  });

  assert.equal(result.hardFlags.length, 0);
  assert.equal(result.softFlags.length, 0);
  assert.equal(result.anomaliesScore, 100);
  assert.equal(result.trustScore, 100);
  assert.equal(result.conductStatus, 'caution');
  assert.ok(result.conductFlags.some((f) => f.code === 'TOXIC_COMMS' && f.severity === 'caution'));
});

test('impossible >300 HP/match warmup-contaminated team damage is ignored', () => {
  const result = evaluatePlayerFlags({
    accountStatus: 'NO_BAN_REPORTED',
    statisticalSample: 72,
    analyzedMatches: 72,
    reviewReport: makeReviewReport(),
    avgTeamDamage: 1028.125,
  });

  assert.equal(result.hardFlags.length, 0);
  assert.equal(result.softFlags.length, 0);
  assert.equal(result.conductFlags.length, 0);
  assert.equal(result.conductStatus, 'good');
});

test('scores stay clamped within 0..100 under stacked hard and soft flags', () => {
  const result = evaluatePlayerFlags({
    accountStatus: 'BAN_RECORDED',
    vacBanned: true,
    gameBans: 2,
    economyBan: 'probation',
    steamLevel: 1,
    statisticalSample: 20,
    analyzedMatches: 20,
    avgTeamDamage: 80,
    behavioralAnomalies: ['Repeated team damage'],
    averages: { wallbangPct: 18, smokePct: 22 },
    reviewReport: makeReviewReport({
      status: 'review-needed',
      flags: [
        {
          code: 'rapid-first-shots',
          label: 'Rapid',
          explanation: 'Test',
          count: 50,
          sample: 100,
          rate: 0.5,
          interval: [0.4, 0.6],
          matches: 10,
          examples: [],
        },
        {
          code: 'rapid-precise-preaim',
          label: 'Preaim',
          explanation: 'Test',
          count: 40,
          sample: 100,
          rate: 0.4,
          interval: [0.3, 0.5],
          matches: 10,
          examples: [],
        },
      ],
    }),
  });

  assert.equal(result.hardFlags.length, 3);
  assert.ok(!result.hardFlags.some((f) => f.code === 'SEVERE_TEAM_DAMAGE'));
  assert.ok(!result.softFlags.some((f) => f.code === 'BEHAVIORAL_WARNING'));
  assert.equal(result.conductStatus, 'toxic');
  assert.ok(result.conductFlags.some((f) => f.code === 'HIGH_TEAM_DAMAGE'));
  assert.ok(result.accountFlagsScore >= 0 && result.accountFlagsScore <= 100);
  assert.ok(result.anomaliesScore >= 0 && result.anomaliesScore <= 100);
  assert.ok(result.statisticalTrust !== null && result.statisticalTrust >= 0 && result.statisticalTrust <= 100);
  assert.ok(result.trustScore !== null && result.trustScore >= 0 && result.trustScore <= 100);
});
