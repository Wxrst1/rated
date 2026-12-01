import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchPremierRating, resolveMatchTeam } from '../lib/matchDisplay';

test('the winning Cache player stays on the team with 13 rounds', () => {
  assert.equal(resolveMatchTeam({ teamGroup: 1, result: 'WIN' }, 8, 13), 1);
  assert.equal(resolveMatchTeam({ result: 'WIN' }, 8, 13), 1);
});

test('a missing team stays unknown when the result cannot identify it', () => {
  assert.equal(resolveMatchTeam({ result: 'TIE' }, 12, 12), null);
  assert.equal(resolveMatchTeam({}, 8, 13), null);
});

test('the match exposes only a recorded Premier rating', () => {
  assert.equal(matchPremierRating('premier', 14273), 14273);
  assert.equal(matchPremierRating('premier', null), null);
  assert.equal(matchPremierRating('competitive', 18), null);
});
