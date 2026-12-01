import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alternateCounterPaths, directControllerCounters } from '../lib/alternateScoreboardEvidence';

test('controller evidence keeps actual zero values but never invents missing counters', () => {
  const zero = Object.fromEntries(Object.values(alternateCounterPaths).map(path => [path, 0]));
  assert.deepEqual(directControllerCounters(zero), { kills: 0, deaths: 0, headshots: 0 });
  assert.equal(directControllerCounters({}), null);
  assert.equal(directControllerCounters({ ...zero, [alternateCounterPaths.kills]: null }), null);
  assert.equal(directControllerCounters({ ...zero, [alternateCounterPaths.kills]: '15' }), null);
  assert.equal(directControllerCounters({ ...zero, [alternateCounterPaths.deaths]: -1 }), null);
});
