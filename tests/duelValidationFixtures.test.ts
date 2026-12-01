import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBlindWindows, buildSmokeWindows, segmentIntersectsBox } from '../lib/duelVisibility';
import { computeTickMetrics, type DuelAudit } from '../lib/tickParser';

const TICK_RATE = 64;
const MS_PER_TICK = 1000 / TICK_RATE;
const ATTACKER = '76561198000000101';
const VICTIM = '76561198000000202';

type Pose = { x: number; y: number; z: number; pitch: number; yaw: number; isAlive: boolean; team: number };
const basePose = (overrides: Partial<Pose> = {}): Pose => ({
  x: 0,
  y: 0,
  z: 0,
  pitch: 0,
  yaw: 0,
  isAlive: true,
  team: 2,
  ...overrides,
});

function buildTicks(
  length: number,
  attackerFn: (tick: number) => Pose,
  victimFn: (tick: number) => Pose,
) {
  const ticks = Array.from({ length }, (_, t) => t);
  return new Map<string, Map<number, Pose>>([
    [ATTACKER, new Map(ticks.map((t) => [t, attackerFn(t)]))],
    [VICTIM, new Map(ticks.map((t) => [t, victimFn(t)]))],
  ]);
}

test('duel fixture: wall occlusion clearing establishes exact exposure, reaction, TTD, and preaim angle', () => {
  // Wall stands at x=250..270, y=-50..50, z=0..128.
  // Victim strafes out from behind the wall (y=0) to open space (y=120) at tick 40.
  const wall = { min: { x: 250, y: -50, z: 0 }, max: { x: 270, y: 50, z: 128 } };
  const isBlockedByWall = (from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }) =>
    segmentIntersectsBox(from, to, wall);

  // Victim at x=500, y=120 from tick 40 onward -> true bearing from (0,0) is atan2(120, 500) = 13.4957°
  const trueYaw = (Math.atan2(120, 500) * 180) / Math.PI;
  // Attacker pre-aims 10° off until tick 53, then flicks onto target at tick 56 (shotTick=56, preTick=51)
  const playerTicks = buildTicks(
    90,
    (t) => basePose({ yaw: t < 54 ? trueYaw - 10 : trueYaw }),
    (t) => basePose({ x: 500, y: t < 40 ? 0 : 120, team: 3 }),
  );

  const audits: DuelAudit[] = [];
  const results = computeTickMetrics(
    [{ tick: 58, attacker_steamid: ATTACKER, user_steamid: VICTIM, weapon: 'ak47' }],
    [{ tick: 56, user_steamid: ATTACKER, weapon: 'ak47' }],
    playerTicks,
    MS_PER_TICK,
    [],
    isBlockedByWall,
    () => false,
    (d) => audits.push(d),
  );

  assert.equal(audits.length, 1);
  assert.equal(audits[0].status, 'accepted');
  assert.equal(audits[0].exposureTick, 40);
  assert.equal(audits[0].shotTick, 56);
  assert.equal(audits[0].damageTick, 58);
  assert.equal(Math.round(audits[0].reactionMs!), Math.round(16 * MS_PER_TICK)); // 250ms
  assert.equal(Math.round(audits[0].timeToDamageMs!), Math.round(18 * MS_PER_TICK)); // 281ms

  const stats = results.find((p) => p.steamId === ATTACKER)!;
  assert.equal(stats.reviewEvidence?.geometryVerified, true);
  assert.equal(stats.reviewEvidence?.duels.length, 1);
  // Preaim at tick 51 (80ms before shotTick 56) should be ~10°
  assert.ok(stats.avgPreaimDegrees != null && Math.abs(stats.avgPreaimDegrees - 10) < 0.6, `Expected ~10° preaim, got ${stats.avgPreaimDegrees}`);
});

test('duel fixture: smoke blocks sightline until expiry and sets exposureTick to first clear tick', () => {
  const smokes = buildSmokeWindows(
    [{ entityid: 42, tick: 10, x: 250, y: 0, z: 64 }],
    [{ entityid: 42, tick: 45 }],
    TICK_RATE,
  );
  const playerTicks = buildTicks(
    80,
    () => basePose({ yaw: 0 }),
    () => basePose({ x: 500, y: 0, team: 3 }),
  );

  // Hit during active smoke (tick 35) -> no-exposure
  const duringSmoke: DuelAudit[] = [];
  computeTickMetrics(
    [{ tick: 35, attacker_steamid: ATTACKER, user_steamid: VICTIM, weapon: 'm4a1' }],
    [{ tick: 34, user_steamid: ATTACKER, weapon: 'm4a1' }],
    playerTicks,
    MS_PER_TICK,
    smokes,
    () => false,
    () => false,
    (d) => duringSmoke.push(d),
  );
  assert.equal(duringSmoke[0].status, 'no-exposure');

  // Hit after smoke expires at tick 45 -> exposure starts at tick 45 (or 46 depending on exclusive end), accepted
  const afterSmoke: DuelAudit[] = [];
  computeTickMetrics(
    [{ tick: 62, attacker_steamid: ATTACKER, user_steamid: VICTIM, weapon: 'm4a1' }],
    [{ tick: 60, user_steamid: ATTACKER, weapon: 'm4a1' }],
    playerTicks,
    MS_PER_TICK,
    smokes,
    () => false,
    () => false,
    (d) => afterSmoke.push(d),
  );
  assert.equal(afterSmoke[0].status, 'accepted');
  assert.ok(afterSmoke[0].exposureTick! >= 45 && afterSmoke[0].exposureTick! <= 46);
  assert.equal(afterSmoke[0].shotTick, 60);
});

test('duel fixture: full-duration wallbang and unknown-onset exposures are rejected cleanly', () => {
  const wall = { min: { x: 250, y: -100, z: 0 }, max: { x: 270, y: 100, z: 128 } };
  const playerTicks = buildTicks(
    90,
    () => basePose({ yaw: 0 }),
    () => basePose({ x: 500, y: 0, team: 3 }),
  );

  // Full wallbang: sightline always blocked -> no-exposure
  const wallbang: DuelAudit[] = [];
  computeTickMetrics(
    [{ tick: 70, attacker_steamid: ATTACKER, user_steamid: VICTIM, weapon: 'awp' }],
    [{ tick: 70, user_steamid: ATTACKER, weapon: 'awp' }],
    playerTicks,
    MS_PER_TICK,
    [],
    (a, b) => segmentIntersectsBox(a, b, wall),
    () => false,
    (d) => wallbang.push(d),
  );
  assert.equal(wallbang[0].status, 'no-exposure');

  // Already visible from tick 0 (windowStart) with no prior unseen tick -> unknown-onset
  const unknownOnset: DuelAudit[] = [];
  computeTickMetrics(
    [{ tick: 20, attacker_steamid: ATTACKER, user_steamid: VICTIM, weapon: 'ak47' }],
    [{ tick: 18, user_steamid: ATTACKER, weapon: 'ak47' }],
    playerTicks,
    MS_PER_TICK,
    [],
    () => false,
    () => false,
    (d) => unknownOnset.push(d),
  );
  assert.equal(unknownOnset[0].status, 'unknown-onset');
});

test('duel fixture: attacker blind overlapping preaim lookback excludes preaim while preserving clean duels', () => {
  const playerTicks = buildTicks(
    90,
    (t) => basePose({ yaw: t < 35 ? 90 : 0 }),
    () => basePose({ x: 500, y: 0, team: 3 }),
  );
  // Flash ends at tick 34 (before exposure at 35) -> clean accepted duel
  const cleanAudits: DuelAudit[] = [];
  const cleanRes = computeTickMetrics(
    [{ tick: 52, attacker_steamid: ATTACKER, user_steamid: VICTIM, weapon: 'ak47' }],
    [{ tick: 50, user_steamid: ATTACKER, weapon: 'ak47' }],
    playerTicks,
    MS_PER_TICK,
    [],
    () => false,
    buildBlindWindows([{ tick: 10, user_steamid: ATTACKER, blind_duration: 24 / TICK_RATE }], TICK_RATE),
    (d) => cleanAudits.push(d),
  );
  assert.equal(cleanAudits[0].status, 'accepted');
  // Eye height (+64) vs target center (+55) at 500 units gives atan2(9, 500) ≈ 1.03°
  assert.ok(cleanRes[0].avgPreaimDegrees != null && Math.abs(cleanRes[0].avgPreaimDegrees - 1.0) <= 0.1);
});
