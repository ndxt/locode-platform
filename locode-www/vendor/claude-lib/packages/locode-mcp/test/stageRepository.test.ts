import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileStageRepository } from '../src/fileStageRepository.js';
import { createStageAuthContextHash, createStageRecord } from '../src/stageRepository.js';

test('stage auth context hashes isolate tokens and status scopes without persisting secrets', () => {
  const first = createStageAuthContextHash('app-1', 'secret-token', 'scope-a');
  const second = createStageAuthContextHash('app-1', 'other-token', 'scope-a');
  const third = createStageAuthContextHash('app-1', 'secret-token', 'scope-b');

  assert.notEqual(first, second);
  assert.notEqual(first, third);
  assert.equal(first.includes('secret-token'), false);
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
