import assert from 'node:assert/strict';
import { test } from 'node:test';
import { profileAverage, profileMetricEntries, profileMetrics } from '../src/lib/profileSample';

test('profile statistics unlock at ten observations, independently for each metric', () => {
  const reaction = profileMetrics.find(metric => metric.label === 'Reaction time')!;
  const kast = profileMetrics.find(metric => metric.label === 'KAST')!;
  const matches = Array.from({ length: 10 }, (_, index) => ({
    source: 'INTERNAL',
    reaction: index < 9 ? 300 : null,
    kast: 0,
  }));
  const values = (metric: typeof reaction) => profileMetricEntries(matches, metric).map(entry => entry.value);

  assert.equal(values(reaction).length, 9);
  assert.equal(profileAverage(values(reaction)), null);
  assert.equal(profileAverage(values(kast)), 0);

  matches[9].reaction = 400;
  assert.equal(profileAverage(values(reaction)), 310);
});

test('only finite, recorded replay values contribute to the sample', () => {
  const kast = profileMetrics.find(metric => metric.label === 'KAST')!;
  const matches = [
    { source: 'INTERNAL', kast: null },
    { source: 'INTERNAL', kast: Infinity },
    { source: 'INTERNAL', kast: 101 },
    { source: 'STEAM', kast: 60 },
    { source: 'INTERNAL', kast: 0 },
  ];

  assert.deepEqual(profileMetricEntries(matches, kast).map(entry => entry.value), [0]);
  assert.equal(profileAverage([]), null);
});

test('head accuracy metric accepts valid percentages and excludes null or out-of-range values', () => {
  const headAcc = profileMetrics.find(metric => metric.label === 'Head accuracy')!;
  assert.ok(headAcc, 'Head accuracy metric should be registered');
  const matches = [
    { source: 'INTERNAL', headAccuracy: 14.9 },
    { source: 'INTERNAL', headAccuracy: null },
    { source: 'INTERNAL', headAccuracy: 105 },
    { source: 'INTERNAL', headAccuracy: 0 },
  ];
  assert.deepEqual(profileMetricEntries(matches, headAcc).map(e => e.value), [14.9, 0]);
});
