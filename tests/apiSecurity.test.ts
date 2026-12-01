import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { apiGuard, requireOwner } from '../lib/apiSecurity';

test('only a same-origin request from the owner can submit, within quota', async () => {
  const app = express();
  const owner = '76561198000000001';
  const origin = 'https://rated.example';
  let time = 0;
  let submissions = 0;
  app.use(apiGuard(origin, () => time), express.json());
  app.post('/submit', (req, _res, next) => {
    const user = req.get('x-test-user');
    Object.assign(req, { user: { id: user }, isAuthenticated: () => Boolean(user) });
    next();
  }, requireOwner(req => req.body.steamId), (_req, res) => {
    submissions++;
    res.sendStatus(204);
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    assert(address && typeof address !== 'string');
    const submit = async (user?: string, requestOrigin = origin) => {
      const response = await fetch(`http://127.0.0.1:${address.port}/submit`, {
        method: 'POST',
        headers: { origin: requestOrigin, 'Content-Type': 'application/json', ...(user ? { 'x-test-user': user } : {}) },
        body: JSON.stringify({ steamId: owner }),
      });
      await response.text();
      return response.status;
    };
    assert.equal(await submit(), 401);
    assert.equal(await submit('76561198000000002'), 403);
    assert.equal(await submit(owner, 'https://other.example'), 403);
    assert.equal(await submit(owner), 204);
    assert.equal(submissions, 1);
    for (let i = 0; i < 17; i++) assert.equal(await submit(owner), 204);
    assert.equal(await submit(owner), 429);
    time = 60_000;
    assert.equal(await submit(owner), 204);
  } finally {
    server.close();
  }
});
