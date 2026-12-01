import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSessionStore } from '../server/session';

test('sessions survive Redis outages in the same store and destruction removes the fallback', async () => {
  const writes: unknown[][] = [];
  const redis = {
    status: 'connecting',
    get: async () => { throw new Error('offline'); },
    set: async (...args: unknown[]) => { writes.push(args); },
    del: async () => { throw new Error('offline'); },
  };
  const store = createSessionStore(redis as any)!;
  const data = { cookie: {}, passport: { user: { id: '76561198000000001' } } } as any;
  const save = () => new Promise<void>((resolve, reject) => store.set('id', data, error => error ? reject(error) : resolve()));
  const read = () => new Promise<any>((resolve, reject) => store.get('id', (error, value) => error ? reject(error) : resolve(value)));
  await save();
  assert.deepEqual(await read(), data);
  assert.equal(writes.length, 0);
  redis.status = 'ready';
  assert.deepEqual(await read(), data);
  await save();
  assert.deepEqual(writes, [['rated:session:id', JSON.stringify(data), 'EX', 86400]]);
  await new Promise<void>((resolve, reject) => store.destroy('id', error => error ? reject(error) : resolve()));
  assert.equal(await read(), null);
});

test('without Redis the session middleware retains its default store selection', () => {
  assert.equal(createSessionStore(null), undefined);
});
