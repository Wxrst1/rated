import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export function valveArchiveUrl(value: string) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port ||
    !/^replay\d+\.valve\.net$/.test(url.hostname) || !/^\/730\/\d+_\d+\.dem\.bz2$/.test(url.pathname) || url.search || url.hash) {
    throw new Error('Unexpected Valve replay archive URL');
  }
  return url;
}

/** Preserve original compressed bytes. Full decompression/identity checks are separate. */
export async function archiveReplay(source: string, destination: string, fetcher: typeof fetch = fetch) {
  const url = valveArchiveUrl(source);
  const signal = AbortSignal.timeout(240_000);
  const response = await fetcher(url, { redirect: 'error', signal });
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    return { status: response.status === 404 || response.status === 410 ? 'unavailable' as const : 'download-failed' as const,
      httpStatus: response.status, reason: `HTTP ${response.status}` };
  }
  const length = response.headers.get('content-length');
  const expected = length === null ? null : Number(length);
  if (expected !== null && (!Number.isSafeInteger(expected) || expected <= 0 || expected > 256 * 1024 * 1024)) {
    await response.body.cancel();
    throw new Error('Replay archive length invalid or exceeds 256 MiB');
  }
  let bytes = 0;
  let prefix = Buffer.alloc(0);
  const hash = createHash('sha256');
  const measure = new Transform({ transform(chunk: Buffer, _encoding, done) {
    bytes += chunk.length;
    if (bytes > 256 * 1024 * 1024) return done(new Error('Replay archive exceeds 256 MiB'));
    if (prefix.length < 4) prefix = Buffer.concat([prefix, chunk.subarray(0, 4 - prefix.length)]);
    hash.update(chunk);
    done(null, chunk);
  } });
  const partial = destination + '.partial';
  try {
    await pipeline(Readable.fromWeb(response.body as any), measure, createWriteStream(partial, { flags: 'wx', mode: 0o600 }), { signal });
    if (expected !== null && bytes !== expected) throw new Error('Replay archive length mismatch');
    if (!/^BZh[1-9]$/.test(prefix.toString('ascii'))) throw new Error('Replay response is not a bzip2 archive');
    await rename(partial, destination);
    return { status: 'archived' as const, httpStatus: 200, bytes, sha256: hash.digest('hex'),
      etag: response.headers.get('etag'), lastModified: response.headers.get('last-modified'),
      decompression: 'pending' as const };
  } finally {
    await rm(partial, { force: true });
  }
}
