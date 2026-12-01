import assert from 'node:assert/strict';
import { test } from 'node:test';
import { replayMatchesSaved, verifiedReplayReservation } from '../lib/reprocessIdentity';

const saved = { map: 'de_anubis', score_team1: 13, score_team2: 8 };
const roster = [
  { steam_id: 'a', team_group: 0, kills: 20, deaths: 12 },
  { steam_id: 'b', team_group: 1, kills: 12, deaths: 20 },
];
const parsed = {
  map: 'de_anubis', scoreTeam1: 13, scoreTeam2: 8,
  players: roster.map(row => ({ steamId: row.steam_id, group: row.team_group, kills: row.kills, deaths: row.deaths })),
} as Parameters<typeof replayMatchesSaved>[0];

test('cached replay identity must agree on map, score, roster, stats and team orientation', () => {
  assert.equal(replayMatchesSaved(parsed, saved, roster), true);
  assert.equal(replayMatchesSaved({ ...parsed, scoreTeam1: 8, scoreTeam2: 13, players: parsed.players.map(p => ({ ...p, group: 1 - p.group })) }, saved, roster), true);
  assert.equal(replayMatchesSaved({ ...parsed, map: 'de_mirage' }, saved, roster), false);
  assert.equal(replayMatchesSaved({ ...parsed, scoreTeam1: 8, scoreTeam2: 13 }, saved, roster), false);
  assert.equal(replayMatchesSaved({ ...parsed, players: parsed.players.map(p => ({ ...p, kills: p.kills + 1 })) }, saved, roster), false);
  assert.equal(replayMatchesSaved({ ...parsed, players: [parsed.players[0], parsed.players[0]] }, saved, roster), false);
});

test('only a downloaded Valve replay with its exact reservation identity may tolerate scoreboard stat drift', () => {
  const outcome = '3849648606961205281';
  const url = 'http://replay196.valve.net/730/003849648606961205281_1007062029.dem.bz2';
  assert.equal(verifiedReplayReservation(url, outcome), true);
  assert.equal(verifiedReplayReservation(url, Number(outcome)), false);
  assert.equal(verifiedReplayReservation('http://replay196.valve.net/730/000_1.dem.bz2', '0'), false);
  assert.equal(verifiedReplayReservation(url, '3849648606961205282'), false);
  assert.equal(verifiedReplayReservation(url.replace('valve.net', 'valve.net.evil.example'), outcome), false);
  const drift = { ...parsed, players: parsed.players.map(p => ({ ...p, kills: p.kills + 1 })) };
  assert.equal(replayMatchesSaved(drift, { ...saved, outcome_id: outcome }, roster), false);
  assert.equal(replayMatchesSaved(drift, { ...saved, outcome_id: outcome }, roster, url), true);
  assert.equal(replayMatchesSaved({ ...drift, scoreTeam1: 12 }, { ...saved, outcome_id: outcome }, roster, url), false);
  assert.equal(replayMatchesSaved({ ...drift, players: [drift.players[0], drift.players[0]] }, { ...saved, outcome_id: outcome }, roster, url), false);
});
