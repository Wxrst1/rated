import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { registrationOrder, serverModules } from './helpers/registrationOrder';

test('routes, guards, body parsing, API fallback and SPA serving retain their registration order', () => {
  const fixture = new URL('./fixtures/server-registration-order.json', import.meta.url);
  assert.deepEqual(registrationOrder('server.ts', serverModules()), JSON.parse(readFileSync(fixture, 'utf8')));
});
