import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyDeath, killAccountingStatus, killCountEvidence, parseScoreboardDifference } from '../lib/scoreboardAudit';

test('death categories use event sides, distinguish special deaths and preserve unknown phases', () => {
  const base = { attacker_steamid: '1', user_steamid: '2', attacker_team_num: 2, user_team_num: 3, is_warmup_period: false };
  assert.equal(classifyDeath(base).kind, 'enemy-kill');
  assert.equal(classifyDeath({ ...base, user_team_num: 2 }).kind, 'team-kill');
  assert.equal(classifyDeath({ ...base, user_steamid: '1' }).kind, 'suicide');
  assert.equal(classifyDeath({ ...base, attacker_steamid: '0' }).kind, 'world');
  assert.equal(classifyDeath({ ...base, attacker_team_num: undefined }).kind, 'unclassified');
  assert.equal(classifyDeath({ ...base, is_warmup_period: undefined }).phase, 'unknown');
  assert.equal(classifyDeath({ ...base, is_warmup_period: true }).phase, 'warmup');
  assert.equal(classifyDeath({ ...base, attacker_team_num: 3, user_team_num: 2 }).kind, 'enemy-kill');
});

test('team-kill explanations need direct counters and retain control cases and contradictions', () => {
  assert.deepEqual(killCountEvidence(16, 15, 1, 15), {
    savedIncludesTeamKills: true, engineMatchesEnemyKills: true, savedMatchesEngine: false,
  });
  assert.equal(killCountEvidence(15, 15, 0, 15).savedIncludesTeamKills, true);
  assert.equal(killCountEvidence(15, 15, 1, 15).savedIncludesTeamKills, false);
  assert.equal(killCountEvidence(16, 15, 1, 16).engineMatchesEnemyKills, false);
  assert.equal(killCountEvidence(16, 15, 1, undefined).engineMatchesEnemyKills, null);
  assert.equal(killCountEvidence(null, 15, 1, 15).savedMatchesEngine, null);
});

test('already-correct team-kill controls are distinguished from inflated legacy counts', () => {
  assert.equal(killAccountingStatus(16, 15, 1, 15), 'includes-team-kills');
  assert.equal(killAccountingStatus(15, 15, 1, 15), 'already-excludes-team-kills');
  assert.equal(killAccountingStatus(15, 15, 0, 15), 'no-team-kills-control');
  assert.equal(killAccountingStatus(18, 15, 1, 15), 'unexplained-difference');
  assert.equal(killAccountingStatus(16, 15, 1, undefined), 'missing-evidence');
});

test('differences preserve exact Steam IDs and direction and reject malformed records', () => {
  const row = parseScoreboardDifference('76561198181520955: saved 16/15, replay 15/15');
  assert.equal(row.steamId, '76561198181520955');
  assert.equal(row.killDelta, -1);
  assert.equal(row.deathDelta, 0);
  assert.throws(() => parseScoreboardDifference('incomplete'));
});
