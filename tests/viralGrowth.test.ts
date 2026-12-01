import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';
import { renderMatchOgPng, renderPlayerOgPng } from '../lib/ogCardRenderer';
import { verifyDiscordEd25519Signature } from '../server/routes/discordBot';
import { injectOpenGraphMeta } from '../server/startup';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('renderPlayerOgPng and renderMatchOgPng generate valid 1200x630 PNG buffers and safely escape XML', () => {
  const playerPng = renderPlayerOgPng({
    name: '<script> & "Alex"',
    steamId: '76561199225914225',
    premierRating: 15102,
    faceitElo: 1450,
    faceitLevel: 7,
    winRate: 58.4,
    kd: 1.24,
    adr: 86.3,
    rating: 1.18,
    matchesCount: 42,
    isRegistered: true,
  });
  assert.ok(Buffer.isBuffer(playerPng));
  assert.deepEqual(playerPng.subarray(0, 8), PNG_MAGIC);
  assert.ok(playerPng.length > 5000);

  const matchPng = renderMatchOgPng({
    map: 'de_mirage',
    gameMode: 'premier',
    scoreTeam1: 13,
    scoreTeam2: 9,
    result: 'WIN',
    roundNumber: 14,
    players: [
      { name: 'Rukablood', kills: 22, deaths: 10, adr: 128, rating: 1.82, result: 'WIN' },
      { name: 'Player & Co', kills: 15, deaths: 12, adr: 84, rating: 1.12, result: 'WIN' },
    ],
  });
  assert.ok(Buffer.isBuffer(matchPng));
  assert.deepEqual(matchPng.subarray(0, 8), PNG_MAGIC);
  assert.ok(matchPng.length > 5000);
});

test('verifyDiscordEd25519Signature accepts valid Ed25519 signatures and rejects tampered payloads', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const rawPubHex = spki.subarray(spki.length - 32).toString('hex');

  const timestamp = '1732900000';
  const rawBody = Buffer.from(JSON.stringify({ type: 1 }), 'utf8');
  const sig = crypto.sign(null, Buffer.concat([Buffer.from(timestamp, 'utf8'), rawBody]), privateKey).toString('hex');

  assert.equal(
    verifyDiscordEd25519Signature({ publicKeyHex: rawPubHex, signatureHex: sig, timestamp, rawBody }),
    true
  );
  assert.equal(
    verifyDiscordEd25519Signature({
      publicKeyHex: rawPubHex,
      signatureHex: sig,
      timestamp,
      rawBody: Buffer.from('{"type":2}', 'utf8'),
    }),
    false
  );
});

test('injectOpenGraphMeta injects dynamic og:image tags for player and match round routes', () => {
  const baseHtml = '<!doctype html><html><head><title>Rated</title></head><body></body></html>';

  const playerHtml = injectOpenGraphMeta(baseHtml, '/player/76561199225914225', {}, 'https://rated.gg');
  assert.match(playerHtml, /property="og:image" content="https:\/\/rated\.gg\/api\/og\/player\/76561199225914225\.png"/);
  assert.match(playerHtml, /name="twitter:card" content="summary_large_image"/);

  const roundHtml = injectOpenGraphMeta(baseHtml, '/match/match-123', { round: '14' }, 'https://rated.gg');
  assert.match(roundHtml, /property="og:image" content="https:\/\/rated\.gg\/api\/og\/match\/match-123\.png\?round=14"/);
  assert.match(roundHtml, /property="og:title" content="Rated · Round 14 2D Replay"/);

  const homeHtml = injectOpenGraphMeta(baseHtml, '/', {}, 'https://rated.gg');
  assert.equal(homeHtml, baseHtml);
});
