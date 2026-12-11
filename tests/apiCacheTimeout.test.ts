import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchCachedJson, invalidateApiCache } from '../src/lib/apiCache';

test('a caller timeout preserves the shared request; a failed request allows retry', async () => {
  const originalFetch = globalThis.fetch;
  invalidateApiCache();
  let calls = 0;
  let finish!: (response: Response) => void;
  globalThis.fetch = ((_url: unknown, init?: RequestInit) => {
    calls++;
    assert.ok(init?.signal, 'shared network request must have its own deadline');
    return new Promise<Response>(resolve => { finish = resolve; });
  }) as typeof fetch;
  try {
    const controller = new AbortController();
    const first = fetchCachedJson('/timeout-regression', { signal: controller.signal });
    const second = fetchCachedJson('/timeout-regression');
    controller.abort();
    await assert.rejects(first, { name: 'AbortError' });
    finish(new Response(JSON.stringify({ ok: true })));
    assert.deepEqual(await second, { ok: true });
    assert.equal(calls, 1);

    globalThis.fetch = (async () => { throw new DOMException('Timed out', 'TimeoutError'); }) as typeof fetch;
    await assert.rejects(fetchCachedJson('/retry-regression'), { name: 'TimeoutError' });
    globalThis.fetch = (async () => new Response('{"recovered":true}')) as typeof fetch;
    assert.deepEqual(await fetchCachedJson('/retry-regression'), { recovered: true });
  } finally {
    globalThis.fetch = originalFetch;
    invalidateApiCache();
  }
});
