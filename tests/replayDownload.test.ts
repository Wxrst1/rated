import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { downloadDemo } from '../lib/demoDownloader';

test('replay downloads resume interrupted bodies and reject mismatched ranges', async t => {
  const originalFetch = globalThis.fetch;
  const bytes = Buffer.from('PBDEMS2\0');

  for (const validRange of [true, false]) {
    await t.test(validRange ? 'resumes the same replay without losing bytes' : 'rejects a response starting at the wrong byte', async () => {
      let requests = 0;
      let firstChunk = true;
      const id = 'download-test-' + randomUUID();
      const output = 'temp-demos/' + id + '.dem';
      globalThis.fetch = async (_input, options) => {
        requests++;
        if (requests === 1) {
          return new Response(new ReadableStream({
            pull(controller) {
              if (firstChunk) {
                firstChunk = false;
                controller.enqueue(bytes.subarray(0, 4));
              } else controller.error(new TypeError('terminated'));
            },
          }), { headers: { 'Content-Length': '8', 'Accept-Ranges': 'bytes', ETag: '"replay-v1"' } });
        }
        assert.equal(new Headers(options?.headers).get('Range'), 'bytes=4-');
        assert.equal(new Headers(options?.headers).get('If-Range'), '"replay-v1"');
        return new Response(bytes.subarray(4), {
          status: 206,
          headers: { 'Content-Length': '4', 'Content-Range': validRange ? 'bytes 4-7/8' : 'bytes 0-3/8', ETag: '"replay-v1"' },
        });
      };
      try {
        const download = downloadDemo('http://replay1.valve.net/730/test.dem', id);
        if (validRange) {
          await download;
          assert.deepEqual(await readFile(output), bytes);
          assert.equal(requests, 2);
        } else {
          await assert.rejects(download, /range|resume/i);
          await assert.rejects(readFile(output), { code: 'ENOENT' });
        }
      } finally {
        globalThis.fetch = originalFetch;
        await rm(output, { force: true });
      }
    });
  }
});
