import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmedRoundTotal, expectedResult, scoreboardIssues } from '../lib/scoreboardIntegrity';

test('results use stable groups, support ties, overtime and atypical endings', () => {
  assert.equal(expectedResult(8, 13, 1), 'WIN');
  assert.equal(expectedResult(8, 13, 0), 'LOSS');
  assert.equal(expectedResult(16, 12, 0), 'WIN');
  assert.equal(expectedResult(9, 9, 1), 'TIE');
  assert.equal(expectedResult(4, 2, 0), 'WIN');
  for (const group of [undefined, null, -1, 2, '1', NaN]) assert.throws(() => expectedResult(13, 8, group as number));
  assert.throws(() => expectedResult(NaN, 8, 0));
});

test('round repair requires complete non-overlapping audited rounds and score agreement', () => {
  const match = { score_team1: 1, score_team2: 1, quality: { version: 1, status: 'consistent', rounds: [{ startTick: 10, endTick: 20 }, { startTick: 30, endTick: 40 }] } };
  assert.equal(confirmedRoundTotal(match), 2);
  assert.equal(confirmedRoundTotal({ ...match, quality: { ...match.quality, status: 'partial' } }), null);
  assert.equal(confirmedRoundTotal({ ...match, score_team2: 2 }), null);
  match.quality.rounds[1].startTick = 20;
  assert.equal(confirmedRoundTotal(match), null);
});

test('stored consistency catches wrong results, K/D and impossible aces without requiring ten players', () => {
  const match = { score_team1: 8, score_team2: 13, rounds_played: 21 };
  const player = { steam_id: '76561199225914225', team_group: 1, result: 'WIN', kills: 4, deaths: 0, assists: 1, headshots: 2, kd: 4, plus_minus: 4, kills_3: 0, kills_4: 1, kills_5: 0 };
  assert.deepEqual(scoreboardIssues(match, [player]), []);
  const issues = scoreboardIssues(match, [{ ...player, result: 'LOSS', kd: 1, kills_5: 1 }]);
  assert.ok(issues.some(i => i.endsWith('result-mismatch')));
  assert.ok(issues.some(i => i.endsWith('kd-mismatch')));
  assert.ok(issues.some(i => i.endsWith('multikills-exceed-kills')));
});
