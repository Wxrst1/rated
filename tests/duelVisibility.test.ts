import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBlindWindows, buildSmokeWindows, segmentIntersectsBox, segmentIntersectsSphere } from '../lib/duelVisibility';
import { computeTickMetrics, type DuelAudit } from '../lib/tickParser';

test('only smoke between the observer and target intersects their sight line', () => {
  const from = { x: 0, y: 0, z: 64 };
  const target = { x: 600, y: 0, z: 64 };
  assert.equal(segmentIntersectsSphere(from, target, { x: 300, y: 0, z: 64 }, 144), true);
  assert.equal(segmentIntersectsSphere(from, target, { x: 800, y: 0, z: 64 }, 144), false);
  assert.equal(segmentIntersectsSphere(from, target, { x: 300, y: 180, z: 64 }, 144), false);
});

test('uses the recorded smoke expiry and handles entity ID reuse', () => {
  const smoke = { entityid: 7, x: 1, y: 2, z: 3 };
  const windows = buildSmokeWindows([{ ...smoke, tick: 100 }, { ...smoke, tick: 300 }], [{ entityid: 7, tick: 250 }, { entityid: 7, tick: 450 }], 64);
  assert.deepEqual(windows.map(window => window.endTick), [250, 450]);
});

test('map walls block only when they intersect the segment', () => {
  const from = { x: 0, y: 0, z: 64 };
  const to = { x: 600, y: 0, z: 64 };
  const wall = { min: { x: 300, y: -20, z: 0 }, max: { x: 320, y: 20, z: 128 } };
  assert.equal(segmentIntersectsBox(from, to, wall), true);
  assert.equal(segmentIntersectsBox(from, { ...to, x: 200 }, wall), false);
  assert.equal(segmentIntersectsBox({ ...from, z: 140 }, { ...to, z: 140 }, wall), false);
});

test('a flash overlapping exposure to damage excludes only the affected attacker', () => {
  const attacker = 'attacker';
  const target = 'target';
  const ticks = Array.from({ length: 20 }, (_, tick) => tick);
  const snapshot = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, isAlive: true, team: 2 };
  const playerTicks = new Map([
    [attacker, new Map(ticks.map(tick => [tick, { ...snapshot, yaw: tick < 5 ? 90 : 0 }]))],
    [target, new Map(ticks.map(tick => [tick, { ...snapshot, x: 500, team: 3 }]))],
  ]);
  const run = (player: string, flashTick: number, duration = 1, weapons = ['ak47', 'ak47']) => {
    const audit: DuelAudit[] = [];
    const players = computeTickMetrics(
      [{ tick: 15, attacker_steamid: attacker, user_steamid: target, weapon: weapons[0] }],
      [{ tick: 12, user_steamid: attacker, weapon: weapons[1] }],
      playerTicks, 1000 / 64, [], null,
      buildBlindWindows([{ tick: flashTick, user_steamid: player, blind_duration: duration }], 64),
      duel => audit.push(duel),
    );
    return { duel: audit[0], player: players.find(stats => stats.steamId === attacker) };
  };

  const flashed = run(attacker, 10);
  assert.equal(flashed.duel.status, 'flash-overlap');
  assert.deepEqual([flashed.duel.exposureTick, flashed.duel.shotTick, flashed.duel.damageTick], [5, 12, 15]);
  assert.equal(flashed.player, undefined);

  const flashAfterShot = run(attacker, 13);
  assert.equal(flashAfterShot.duel.status, 'flash-overlap');
  assert.equal(flashAfterShot.player?.avgTimeToFirstDamage, null);
  assert.notEqual(flashAfterShot.player?.avgCrosshairDistance, null);

  assert.equal(run(target, 10).duel.status, 'accepted');
  assert.equal(run(attacker, 4, 1 / 64).duel.status, 'accepted');
  assert.equal(run(attacker, 16).duel.status, 'accepted');
  for (const weapons of [['m4a1', 'weapon_m4a1_silencer'], ['hkp2000', 'weapon_usp_silencer'], ['mp7', 'weapon_mp5sd']]) {
    assert.equal(run(target, 10, 1, weapons).duel.shotTick, 12);
  }
  assert.equal(run(target, 10, 1, ['m4a1', 'weapon_ak47']).duel.shotTick, null);
});

test('preaim and review evidence count independent first-shot duels rather than spray bullets', () => {
  const ticks = Array.from({ length: 100 }, (_, tick) => tick);
  const pose = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, isAlive: true, team: 2 };
  const snapshots = new Map([
    ['a', new Map(ticks.map(tick => [tick, { ...pose, yaw: tick < 40 ? 90 : 0 }]))],
    ['b', new Map(ticks.map(tick => [tick, { ...pose, x: 500, team: 3 }]))],
  ]);
  const hurts = [55, 56, 57].map(tick => ({ tick, attacker_steamid: 'a', user_steamid: 'b', weapon: 'ak47' }));
  const fire = (tick: number) => ({ tick, user_steamid: 'a', weapon: 'ak47' });
  const run = (shots: number[]) => computeTickMetrics(hurts, shots.map(fire), snapshots, 1000 / 64, [], () => false, () => false).find(p => p.steamId === 'a')!;
  const independent = run([54, 51, 50, 52, 53]);
  assert.equal(independent.reviewEvidence?.duels.length, 1);
  assert.equal(independent.reviewEvidence?.duels[0].shotTick, 50);
  assert.equal(independent.reviewEvidence?.geometryVerified, true);
  assert.notEqual(independent.avgPreaimDegrees, null);
  const alreadySpraying = run([39, 50, 51, 52, 53]);
  assert.deepEqual(alreadySpraying.reviewEvidence?.duels, []);
  assert.equal(alreadySpraying.avgPreaimDegrees, null);
});
