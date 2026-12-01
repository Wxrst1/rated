import test from 'node:test';
import assert from 'node:assert/strict';
import { metricMean, metricNumber, enemyKill } from '../lib/coachEvidence';
import { analyzePlayerProfile, buildPlayerScoutFallback, buildTacticalReport } from '../lib/aiCoach';

const sid = '76561199225914225', victim = '76561198000000001';
test('coaching averages preserve genuine zeroes and exclude absent or invalid values', () => {
  assert.equal(metricMean([0, 100, null, undefined, '', false, NaN]), 50);
  assert.equal(metricMean([null, undefined, '']), null);
  assert.equal(metricNumber('0'), 0);
  assert.equal(metricNumber(-1), null);
});
test('missing match metrics never create a zero rating or poor-performance verdict', () => {
  const report = buildTacticalReport({ map: 'de_cache', gameMode: 'premier', scoreTeam1: 13, scoreTeam2: 8, totalRounds: 21, rounds: [], killLog: [],
    player: { steamId: sid, name: 'Fixture', kills: 15, deaths: 14, assists: 5, adr: null, kast: null, rating: null, hsPercent: null, tradeDeaths: 9, trades: 1 } });
  assert.equal(report.ratingVerdict, 'Insufficient data');
  assert.match(report.summary, /ADR unavailable/);
  assert.doesNotMatch(JSON.stringify(report), /0 ADR|0% KAST|0\.00 rating|untraded deaths|Isolated engagements/);
});
test('key rounds exclude friendly kills, suicides and unknown sides; zero-based rounds stay distinct', () => {
  const kill = (round: number, team = 3) => ({round, killerSid: sid, victimSid: victim, killerTeam: 2, victimTeam: team});
  assert.equal(enemyKill(kill(0, 2)), false);
  assert.equal(enemyKill({...kill(0), victimSid:sid}), false);
  const report = buildTacticalReport({ map: 'de_cache', gameMode: 'premier', scoreTeam1: 13, scoreTeam2: 8, totalRounds: 21, rounds: [],
    killLog: [kill(0), kill(0,2), kill(1),kill(1)], player: { steamId: sid, name: 'Fixture', kills: 3, deaths: 1, assists: 0, adr: 50, kast: 70, rating: 1, hsPercent: 0 } });
  assert.deepEqual(report.keyRounds, [{round:2,note:'2 kills'}]);
});
const profile = { steamId: sid, playerName: 'Fixture', premierRating: 0, totalMatches: 12, analyzedMatches: 4, winRate: 50, kd: 1, adr: null, rating: null, kast: null, hsPercent: null, accuracy: null };
test('profile reports preserve missing metrics and call the frequent map most played', () => {
  const report=buildPlayerScoutFallback({...profile, topMaps:[{map:'de_cache',matches:4,winRate:25,avgRating:null}]});
  assert.match(report.summary,/ADR unavailable/);
  assert.match(report.strengths.join(' '), /Most played map/);
  assert.doesNotMatch(JSON.stringify(report),/Best comfort|0\.00 avg rating/);
});
test('profile interpretation requires ten analyzed matches even if more matches are indexed', async () => {
  const report=await analyzePlayerProfile(profile);
  assert.equal(report.source,'tactical-engine');
  assert.equal(report.playstyle,'Insufficient evidence');
  assert.match(report.strengths[0], /4\/10/);
});
