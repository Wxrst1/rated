import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { archiveReplay, valveArchiveUrl } from '../lib/replayArchive';

test('archive sources are restricted to original Valve replay files', () => {
  assert.equal(valveArchiveUrl('http://replay1.valve.net/730/00012_34.dem.bz2').hostname, 'replay1.valve.net');
  for (const url of ['http://127.0.0.1/730/12_34.dem.bz2', 'http://replay1.valve.net:8080/730/12_34.dem.bz2',
    'http://user:secret@replay1.valve.net/730/12_34.dem.bz2', 'http://replay1.valve.net/other',
    'http://replay1.valve.net/730/12_34.dem.bz2?token=anything']) assert.throws(() => valveArchiveUrl(url));
});

test('transport checks preserve original bytes and reject truncation or non-archive bodies', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rated-archive-'));
  const url = 'http://replay1.valve.net/730/12_34.dem.bz2';
  try {
    const target = join(root, 'replay.dem.bz2');
    const bytes = Buffer.from('BZh9test-fixture');
    const result = await archiveReplay(url, target, (async () => new Response(bytes, { headers: { 'content-length': String(bytes.length) } })) as typeof fetch);
    assert.equal(result.status, 'archived');
    assert.equal(result.decompression, 'pending', 'Transport success must not certify decompression');
    assert.match(result.sha256!, /^[a-f0-9]{64}$/);
    assert.deepEqual(await readFile(target), bytes);
    for (const [body, size] of [['BZh9short', '100'], ['<html>bad', '9']]) {
      await assert.rejects(archiveReplay(url, join(root, 'bad'), (async () => new Response(body, { headers: { 'content-length': size } })) as typeof fetch));
    }
    const missing = await archiveReplay(url, join(root, 'missing'), (async () => new Response('', { status: 404 })) as typeof fetch);
    assert.equal(missing.status, 'unavailable');
    assert.deepEqual(await readdir(root), ['replay.dem.bz2']);
  } finally {
    for (const file of await readdir(root)) await rm(join(root, file));
    await rmdir(root);
  }
});
