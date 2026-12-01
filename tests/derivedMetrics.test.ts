import test from 'node:test';
import assert from 'node:assert/strict';
import { computeEffectiveDamage, isValidFriendlyAssist, normalizeHitGroup } from '../lib/derivedMetrics';

test('normalizeHitGroup handles both demoparser2 strings and cs2parser numbers without turning generic into head', () => {
  assert.equal(normalizeHitGroup('head'), 'head');
  assert.equal(normalizeHitGroup('chest'), 'chest');
  assert.equal(normalizeHitGroup('stomach'), 'stomach');
  assert.equal(normalizeHitGroup('left_arm'), 'leftArm');
  assert.equal(normalizeHitGroup('right_arm'), 'rightArm');
  assert.equal(normalizeHitGroup('left_leg'), 'leftLeg');
  assert.equal(normalizeHitGroup('right_leg'), 'rightLeg');
  assert.equal(normalizeHitGroup('neck'), 'neck');
  assert.equal(normalizeHitGroup(1), 'head');
  assert.equal(normalizeHitGroup(2), 'chest');
  assert.equal(normalizeHitGroup(3), 'stomach');
  assert.equal(normalizeHitGroup(8), 'neck');
  // Generic (HE/molotov/world) must NEVER become headshots
  assert.equal(normalizeHitGroup(0), null);
  assert.equal(normalizeHitGroup('0'), null);
  assert.equal(normalizeHitGroup('generic'), null);
  assert.equal(normalizeHitGroup('gear'), null);
  assert.equal(normalizeHitGroup(null), null);
  assert.equal(normalizeHitGroup(undefined), null);
});

test('isValidFriendlyAssist credits friendly assists on enemy kills and rejects opponent flash assists and team kills', () => {
  const [a, b, c] = ['76561198000000001', '76561198000000002', '76561198000000003'];
  // Valid friendly assist: a (T) kills c (CT), assisted by b (T)
  assert.equal(
    isValidFriendlyAssist({ attackerSid: a, victimSid: c, assisterSid: b, attackerTeam: 2, victimTeam: 3, assisterTeam: 2 }),
    true
  );
  // Opponent flash assist: a (T) kills c (CT), assisted by b (CT) flashing teammate c -> MUST BE FALSE
  assert.equal(
    isValidFriendlyAssist({ attackerSid: a, victimSid: c, assisterSid: b, attackerTeam: 2, victimTeam: 3, assisterTeam: 3 }),
    false
  );
  // Team kill assist: a (T) kills c (T) -> MUST BE FALSE
  assert.equal(
    isValidFriendlyAssist({ attackerSid: a, victimSid: c, assisterSid: b, attackerTeam: 2, victimTeam: 2, assisterTeam: 2 }),
    false
  );
  // Suicide or self-assist -> MUST BE FALSE
  assert.equal(
    isValidFriendlyAssist({ attackerSid: a, victimSid: a, assisterSid: b, attackerTeam: 2, victimTeam: 2, assisterTeam: 2 }),
    false
  );
  assert.equal(
    isValidFriendlyAssist({ attackerSid: a, victimSid: c, assisterSid: a, attackerTeam: 2, victimTeam: 3, assisterTeam: 2 }),
    false
  );
});

test('computeEffectiveDamage removes overkill for weapon and utility damage', () => {
  // Victim at 20 HP hit by 90 dmg HE grenade -> only 20 effective damage
  assert.deepEqual(computeEffectiveDamage(20, 90, 0), { effective: 20, nextHealth: 0 });
  // Victim at 100 HP hit by 112 dmg AK headshot -> 100 effective damage
  assert.deepEqual(computeEffectiveDamage(100, 112, 0), { effective: 100, nextHealth: 0 });
  // Normal non-lethal hit: 100 -> 73
  assert.deepEqual(computeEffectiveDamage(100, 27, 73), { effective: 27, nextHealth: 73 });
  // Follow-up hit: 73 -> 46
  assert.deepEqual(computeEffectiveDamage(73, 27, 46), { effective: 27, nextHealth: 46 });
});
