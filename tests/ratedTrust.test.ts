import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ratedTrust } from '../lib/ratedTrust';

test('Rated Trust needs real votes and gives a smaller sample less influence', () => {
  assert.equal(ratedTrust(0, 0).score, null);
  assert.equal(ratedTrust(2, 1).score, null);
  assert.deepEqual(ratedTrust(0, 1), { score: 43, total: 1, positive: 0 });
  assert.equal(ratedTrust(1, 1).score, 57);
  assert.equal(ratedTrust(15, 30).score, 50);
  assert.ok(ratedTrust(30, 30).score! > ratedTrust(1, 1).score!);
});
