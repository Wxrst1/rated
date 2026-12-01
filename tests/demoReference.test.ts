import test from 'node:test';
import assert from 'node:assert/strict';
import { trainDemoReference } from '../lib/demoReference';
import { steamProfileShortcut } from '../src/lib/steamShortcut';
import { runInNewContext } from 'node:vm';

const evidence = (geometryVerified = true) => ({ version: 1, geometryVerified, duels: Array.from({ length: 5 }, (_, i) => ({ exposureTick: 100 + i * 100, shotTick: 110 + i * 100, damageTick: 112 + i * 100, tickRate: 64, preaimDegrees: 2, victim: 'opponent', weapon: 'ak47' })) });
test('demo references exclude unverified geometry and deduplicate match/player evidence', () => {
  const entry = { id: 'match', map: 'de_cache', evidenceByPlayer: { player: evidence(), invalid: evidence(false) } };
  const result = trainDemoReference([entry, entry], 'fixed');
  assert.deepEqual(result.coverage, { matches: 1, players: 1, duels: 5 });
  assert.equal(result.reactionMs.median, 156.25);
  assert.equal(result.preaimDegrees.median, 2);
  assert.equal(result.status, 'insufficient-evidence');
  assert.equal(result.independentlyValidated, false);
  assert.doesNotMatch(JSON.stringify(result), /"player"/);
});
test('an empty reference never invents a median or cheat probability', () => {
  const result = trainDemoReference([], 'fixed');
  assert.equal(result.reactionMs.median, null);
  assert.equal(result.preaimDegrees.median, null);
  assert.equal(result.calibration, 'unlabelled-experimental');
});
test('Steam shortcut only opens valid Steam profile pages on the configured site', () => {
  const code = steamProfileShortcut('https://rated.gg/path');
  assert.match(code, /steamcommunity/);
  assert.match(code, /noopener,noreferrer/);
  assert.match(code, /https:\/\/rated.gg/);
  assert.doesNotMatch(code, /document.cookie|localStorage/);
  assert.throws(() => steamProfileShortcut('javascript:alert(1)'));
  const opened: string[] = [], alerts: string[] = [];
  const execute = (hostname: string, pathname: string) => runInNewContext(code.slice('javascript:'.length), {
    location: { hostname, pathname }, alert: (text: string) => alerts.push(text),
    window: { open: (url: string) => opened.push(url) },
  });
  execute('steamcommunity.com', '/profiles/76561199225914225/');
  execute('steamcommunity.com', '/id/test-player/');
  execute('steamcommunity.com.evil.example', '/id/test/');
  execute('steamcommunity.com', '/market/');
  assert.deepEqual(opened, ['https://rated.gg/player/76561199225914225', 'https://rated.gg/player/test-player']);
  assert.equal(alerts.length, 2);
});
