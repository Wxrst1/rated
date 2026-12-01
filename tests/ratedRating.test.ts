import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RATED_RATING_VERSION,
  buildMetricsCacheFingerprint,
  calculateRatedRating,
} from '../lib/ratedRating';

test('calculateRatedRating uses real KAST instead of hardcoded 50% and returns null when ADR or KAST is missing', () => {
  assert.equal(RATED_RATING_VERSION, 2);

  // Typical average CS2 match: 15K / 15D / 4A in 20 rounds, 75 ADR, 70% KAST -> ~1.04
  const avg = calculateRatedRating({ kills: 15, deaths: 15, assists: 4, rounds: 20, adr: 75, kast: 70 });
  assert.notEqual(avg, null);
  assert.ok(avg! > 1.0 && avg! < 1.1, `Expected ~1.04 for average stats, got ${avg}`);

  // Higher KAST strictly increases rating (proves KAST is no longer hardcoded to 50)
  const lowKast = calculateRatedRating({ kills: 15, deaths: 15, assists: 4, rounds: 20, adr: 75, kast: 50 });
  assert.ok(avg! > lowKast! + 0.14, `Expected 70% KAST (${avg}) to beat 50% KAST (${lowKast}) by ~0.146`);

  // Missing or partial ADR/KAST must return null, never fabricate a score
  assert.equal(calculateRatedRating({ kills: 15, deaths: 15, assists: 4, rounds: 20, adr: null, kast: 70 }), null);
  assert.equal(calculateRatedRating({ kills: 15, deaths: 15, assists: 4, rounds: 20, adr: 75, kast: null }), null);
  assert.equal(calculateRatedRating({ kills: 15, deaths: 15, assists: 4, rounds: 0, adr: 75, kast: 70 }), null);
  assert.equal(calculateRatedRating({ kills: 15, deaths: 15, assists: 4, rounds: 20, adr: 75, kast: 105 }), null);
});

test('buildMetricsCacheFingerprint changes whenever any metric value changes and is stable across key order', () => {
  const h1 = buildMetricsCacheFingerprint({ adr: 80, kast: 72, rating: 1.12 });
  const h2 = buildMetricsCacheFingerprint({ rating: 1.12, adr: 80, kast: 72 });
  const h3 = buildMetricsCacheFingerprint({ adr: 80, kast: 72, rating: 1.15 });
  assert.equal(h1, h2);
  assert.equal(h1.length, 16);
  assert.notEqual(h1, h3);
});
