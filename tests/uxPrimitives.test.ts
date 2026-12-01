import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPointInSafeTriangle } from '../src/lib/useSafeTriangle';
import { createIdempotencyKey } from '../src/lib/apiCache';

test('Amazon safe triangle detects diagonal movement toward submenu and rejects moving away', () => {
  const origin = { x: 100, y: 50 };
  const c1 = { x: 50, y: 120 };
  const c2 = { x: 200, y: 120 };

  assert.equal(isPointInSafeTriangle({ x: 110, y: 90 }, origin, c1, c2), true);
  assert.equal(isPointInSafeTriangle({ x: 150, y: 110 }, origin, c1, c2), true);
  assert.equal(isPointInSafeTriangle({ x: 100, y: 10 }, origin, c1, c2), false);
  assert.equal(isPointInSafeTriangle({ x: 300, y: 90 }, origin, c1, c2), false);
});

test('createIdempotencyKey generates unique non-empty keys', () => {
  const k1 = createIdempotencyKey();
  const k2 = createIdempotencyKey();
  assert.ok(k1.length >= 12);
  assert.notEqual(k1, k2);
});
