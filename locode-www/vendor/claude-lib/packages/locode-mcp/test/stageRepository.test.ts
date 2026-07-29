import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileStageRepository } from '../src/fileStageRepository.js';
import { createStageAuthContextHash, createStageRecord } from '../src/stageRepository.js';
import { sha256Hex } from '../src/sha256.js';

test('browser-safe SHA-256 implementation matches standard vectors', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(
    sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  assert.equal(
    sha256Hex('The quick brown fox jumps over the lazy dog'),
    'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592',
  );
});

test('stage auth context hashes isolate tokens and status scopes without persisting secrets', () => {
  const first = createStageAuthContextHash('app-1', 'secret-token', 'scope-a');
  const second = createStageAuthContextHash('app-1', 'other-token', 'scope-a');
  const third = createStageAuthContextHash('app-1', 'secret-token', 'scope-b');

  assert.notEqual(first, second);
  assert.notEqual(first, third);
  assert.equal(first.includes('secret-token'), false);
});

test('bearer stage ownership is domain-separated while session hashes stay compatible', () => {
  const legacySession = createStageAuthContextHash('app-1', 'secret-token', 'scope-a');
  const explicitSession = createStageAuthContextHash('app-1', 'secret-token', 'scope-a', 'session');
  const bearer = createStageAuthContextHash('app-1', 'secret-token', 'scope-a', 'bearer');

  assert.equal(explicitSession, legacySession);
  assert.notEqual(bearer, legacySession);
});

test('FileStageRepository persists stages across instances and serializes leases', async () => {
  const root = await mkdtemp(join(tmpdir(), 'locode-stage-repository-'));
  try {
    const first = new FileStageRepository(root);
    const record = createStageRecord({
      id: 'stage-1',
      kind: 'artifact',
      applicationId: 'app-1',
      payload: { value: 1 },
      stepIds: ['write'],
    });
    await first.put(record);

    const second = new FileStageRepository(root);
    assert.deepEqual(await second.get('stage-1'), record);
    const updatedRecord = {
      ...record,
      payload: { value: 2 },
      updatedAt: new Date(Date.parse(record.updatedAt) + 1_000).toISOString(),
    };
    await first.update(updatedRecord);
    assert.deepEqual(await second.get('stage-1'), updatedRecord);

    const order: string[] = [];
    let active = 0;
    let maxActive = 0;
    const enter = () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
    };
    const leave = () => {
      active -= 1;
    };
    await Promise.all([
      first.withLease('stage-1', async () => {
        enter();
        order.push('first:start');
        await new Promise((resolve) => setTimeout(resolve, 20));
        order.push('first:end');
        leave();
      }),
      second.withLease('stage-1', async () => {
        enter();
        order.push('second');
        leave();
      }),
    ]);
    assert.equal(maxActive, 1);
    assert.equal(order.includes('first:start'), true);
    assert.equal(order.includes('first:end'), true);
    assert.equal(order.includes('second'), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
