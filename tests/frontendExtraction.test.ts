import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterEncounters, getRelativeTime, getStatColor, sanitizePlayerName } from '../src/lib/displayHelpers';

test('unvalidated rating stays neutral while recorded statistics retain semantic thresholds', () => {
  assert.equal(getStatColor(1.2, 'rating'), 'text-[var(--rg-text)]');
  assert.equal(getStatColor(1.0, 'rating'), 'text-[var(--rg-text)]');
  assert.equal(getStatColor(0.8, 'rating'), 'text-[var(--rg-text)]');
  assert.equal(getStatColor(90, 'adr'), 'text-success');
  assert.equal(getStatColor(60, 'adr'), 'text-danger');
  assert.equal(getStatColor(55, 'hs'), 'text-success');
  assert.equal(getStatColor(20, 'hs'), 'text-danger');
  assert.equal(getStatColor(80, 'kast'), 'text-success');
  assert.equal(getStatColor(50, 'kast'), 'text-danger');
});

test('sanitizePlayerName strips invisible Unicode fillers and falls back to Steam ID', () => {
  assert.equal(sanitizePlayerName('Wxrst', '76561199225914225'), 'Wxrst');
  assert.equal(sanitizePlayerName('\u2800\u3164\u200B  ', '76561199225914225'), '76561199225914225');
  assert.equal(sanitizePlayerName(null, '76561199225914225'), '76561199225914225');
});

test('filterEncounters matches by player name or Steam ID case-insensitively', () => {
  const list = [
    { name: 'Wxrst', steamId: '76561199225914225' },
    { name: 'if', steamId: '76561199834318197' },
  ];
  assert.equal(filterEncounters(list, '').length, 2);
  assert.deepEqual(filterEncounters(list, 'WXRST').map((e) => e.steamId), ['76561199225914225']);
  assert.deepEqual(filterEncounters(list, '834318197').map((e) => e.name), ['if']);
  assert.deepEqual(filterEncounters(list, 'nope'), []);
});

test('getRelativeTime formats minutes, hours, and days deterministically', () => {
  const now = Date.UTC(2026, 10, 21, 18, 0, 0);
  assert.equal(getRelativeTime(new Date(now - 15 * 60_000), now), '15m AGO');
  assert.equal(getRelativeTime(new Date(now - 3 * 3600_000), now), '3h AGO');
  assert.equal(getRelativeTime(new Date(now - 2 * 86400_000), now), '2d AGO');
});
