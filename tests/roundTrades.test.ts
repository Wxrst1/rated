import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findTradeDeaths } from '../lib/roundTrades';

test('a trade credits only teammates recently killed by the opponent', () => {
  const deaths = new Map([
    ['teammate', { killer: 'opponent', tick: 100, team: 2 }],
    ['other-team', { killer: 'opponent', tick: 101, team: 3 }],
    ['out-of-window', { killer: 'opponent', tick: 25, team: 2 }],
    ['other-killer', { killer: 'someone-else', tick: 100, team: 2 }],
  ]);
  assert.deepEqual(findTradeDeaths(deaths, 'opponent', 2, 230, 192), ['teammate']);
});
