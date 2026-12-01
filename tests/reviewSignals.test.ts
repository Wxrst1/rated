import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateReviewSignals, versionedPreaim, wilsonInterval, type ReviewEvidence, type ReviewMatch } from '../lib/reviewSignals';

const matches = (count = 10, duels = 10, rapid = true, preaim: number | null = null): ReviewMatch[] => Array.from({ length: count }, (_, match) => ({
  id: `match-${match}`, map: 'de_anubis', reviewEvidence: {
    version: 1, geometryVerified: true,
    duels: Array.from({ length: duels }, (_, i) => ({ exposureTick: 100 + i * 100,
      shotTick: 100 + i * 100 + (rapid ? 5 : 25), damageTick: 140 + i * 100,
      tickRate: 64, victim: 'opponent', weapon: 'ak47', preaimDegrees: preaim })),
  } satisfies ReviewEvidence,
}));

test('legacy averages and insufficient samples never trigger a flag', () => {
  assert.equal(evaluateReviewSignals(Array.from({ length: 100 }, (_, i) => ({ id: String(i), preaim: .01, reaction: 1 }))).duels, 0);
  assert.equal(evaluateReviewSignals(matches(9, 100)).status, 'insufficient-evidence');
  assert.equal(evaluateReviewSignals(matches(10, 9)).status, 'insufficient-evidence');
});
test('precise preaim alone and strong but slower first shots never flag', () => {
  const report = evaluateReviewSignals(matches(10, 30, false, .01));
  assert.equal(report.status, 'no-pattern-triggered');
  assert.deepEqual(report.flags, []);
});
test('a repeated rapid pattern raises a review flag with traceable match/tick evidence', () => {
  const report = evaluateReviewSignals(matches());
  assert.equal(report.status, 'review-needed');
  assert.equal(report.flags[0].code, 'rapid-first-shots');
  assert.equal(report.flags[0].count, 100);
  assert.equal(report.flags[0].matches, 10);
  assert.equal(report.flags[0].examples[0].matchId, 'match-0');
  assert.equal(report.flags[0].examples[0].shotTick, 105);
  assert.equal(report.calibration, 'experimental');
});
test('a precise supporting flag requires the repeated timing signal', () => {
  assert.equal(evaluateReviewSignals(matches(10, 20, true, .5)).flags.length, 2);
  assert.equal(evaluateReviewSignals(matches(10, 20, false, .5)).flags.length, 0);
});
test('one outlying match cannot flag a profile', () => {
  const sample = matches(10, 10, false);
  sample[0] = { ...matches(1, 100, true)[0], id: sample[0].id };
  assert.equal(evaluateReviewSignals(sample).flags.length, 0);
});
test('geometry, unique matches, unique shots and valid ticks are mandatory', () => {
  const noGeometry = matches().map(match => ({ ...match, reviewEvidence: { ...(match.reviewEvidence as ReviewEvidence), geometryVerified: false } }));
  assert.equal(evaluateReviewSignals(noGeometry).duels, 0);
  assert.equal(evaluateReviewSignals(Array(10).fill(matches(1)[0])).eligibleMatches, 1);
  const duplicates = matches().map(match => ({ ...match, reviewEvidence: { ...(match.reviewEvidence as ReviewEvidence), duels: Array(100).fill((match.reviewEvidence as ReviewEvidence).duels[0]) } }));
  assert.equal(evaluateReviewSignals(duplicates).duels, 0);
  const invalid = matches().map(match => ({ ...match, reviewEvidence: { ...(match.reviewEvidence as ReviewEvidence), duels: (match.reviewEvidence as ReviewEvidence).duels.map(duel => ({ ...duel, shotTick: -1 })) } }));
  assert.equal(evaluateReviewSignals(invalid).duels, 0);
});
test('frequency interval expresses sampling uncertainty, not a cheat probability', () => {
  const small = wilsonInterval(5, 10), large = wilsonInterval(50, 100);
  assert.ok(small[0] < .5 && small[1] > .5);
  assert.ok(large[1] - large[0] < small[1] - small[0]);
});

test('preaim aggregates exclude unavailable legacy evidence instead of mixing calculation methods', () => {
  assert.equal(versionedPreaim(2.7, undefined), null);
  assert.equal(versionedPreaim(2.7, { version: 1, geometryVerified: false }), null);
  assert.equal(versionedPreaim(0, { version: 1, geometryVerified: true }), 0);
  assert.equal(versionedPreaim(9.1, { version: 1, geometryVerified: true }), 9.1);
  assert.equal(versionedPreaim(NaN, { version: 1, geometryVerified: true }), null);
});
