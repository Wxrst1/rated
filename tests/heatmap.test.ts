import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildHeatmapEvents, MAP_CONFIGS, radarPoint, worldToMap } from '../src/lib/heatmap';

test('player events use their own position; match scope includes killers and victims', () => {
  const log = [{ killerSid: 'a', victimSid: 'b', kx: 100, ky: 200, vx: 300, vy: 400, round: 1 }];
  assert.deepEqual(buildHeatmapEvents(log, 'a').map(e => [e.type, e.x, e.y]), [['kill', 100, 200]]);
  assert.deepEqual(buildHeatmapEvents(log, 'b').map(e => [e.type, e.x, e.y]), [['death', 300, 400]]);
  assert.deepEqual(buildHeatmapEvents(log, null).map(e => [e.type, e.x, e.y]), [['kill', 100, 200], ['death', 300, 400]]);
});

test('missing shooter coordinates never use the victim location as a kill location', () => {
  const log = [{ killerSid: 'a', victimSid: 'b', kx: null, ky: null, vx: 300, vy: 400 }];
  assert.equal(buildHeatmapEvents(log, 'a').length, 0);
  assert.deepEqual(buildHeatmapEvents(log, null).map(e => e.type), ['death']);
});

test('world kills and suicides do not invent kills; recorded deaths remain visible', () => {
  const events = buildHeatmapEvents([
    { killerSid: '0', victimSid: 'a', kx: 0, ky: 0, vx: 10, vy: 20 },
    { killerSid: 'a', victimSid: 'a', kx: 10, ky: 20, vx: 10, vy: 20 },
  ], 'a');
  assert.deepEqual(events.map(e => e.type), ['death', 'death']);
});

test('legacy identity fields and zero-based rounds retain the correct player and round', () => {
  const events = buildHeatmapEvents([
    { killer_sid: 'a', victim_sid: 'b', kx: 1, ky: 2, vx: 3, vy: 4, round: 0 },
    { killer_sid: 'b', victim_sid: 'a', kx: 3, ky: 4, vx: 1, vy: 2, round: 1 },
  ], 'a', { a: 'Player A', b: 'Player B' });
  assert.deepEqual(events.map(e => [e.round, e.actorName, e.opponentName]), [[1, 'Player A', 'Player B'], [2, 'Player A', 'Player B']]);
});

test('radar positions preserve the coordinate system without clamping invalid events', () => {
  const c = MAP_CONFIGS.de_anubis;
  assert.deepEqual(worldToMap(c.pos_x, c.pos_y, c), { x: 0, y: 0 });
  assert.deepEqual(radarPoint(c.pos_x + 512 * c.scale, c.pos_y - 512 * c.scale, c), { x: 50, y: 50 });
  assert.equal(radarPoint(c.pos_x - 10, c.pos_y, c), null);
  assert.equal(radarPoint(c.pos_x, c.pos_y - 1025 * c.scale, c), null);
  assert.equal(radarPoint(null, null, c), null);
  assert.equal(radarPoint(NaN, Infinity, c), null);
  assert.equal(MAP_CONFIGS.de_unknown, undefined);
});

test('Anubis bomb-site world coordinates align with the overview loading-screen marker', () => {
  // Valve overview bombA marker is at 0.61, 0.22, near world position (465, 2152).
  const point = radarPoint(465, 2152, MAP_CONFIGS.de_anubis)!;
  assert.ok(Math.abs(point.x - 61) < .02);
  assert.ok(Math.abs(point.y - 22) < .02);
});
