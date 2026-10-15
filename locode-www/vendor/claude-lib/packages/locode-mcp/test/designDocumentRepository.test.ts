import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { IndexedDbStageRepository } from '../../locode-bridge/src/indexedDbStageRepository.js';
import { createStageRecord } from '../src/stageRepository.js';

function installLocks() {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const tails = new Map<string, Promise<unknown>>();
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      locks: {
        async request<T>(name: string, work: () => Promise<T>): Promise<T> {
          const previous = tails.get(name) ?? Promise.resolve();
          const result = previous.catch(() => {}).then(work);
          tails.set(name, result);
          return result;
        },
      },
    },
  });
  return () => {
    if (previous) Object.defineProperty(globalThis, 'navigator', previous);
    else Reflect.deleteProperty(globalThis, 'navigator');
  };
}

test('protected design stage and slot persistence fail closed rather than using memory fallback', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined });
  try {
    const repository = new IndexedDbStageRepository();
    await assert.rejects(repository.get('locode-design-slot-native-owner'), /IndexedDB/);
    await assert.rejects(repository.get('locode-design-stage-original'), /IndexedDB/);
    await assert.rejects(
      repository.put(
        createStageRecord({
          id: 'locode-design-slot-native-owner',
          kind: 'design-document-slot',
          applicationId: 'app',
          payload: { stageId: 'original' },
        }),
      ),
      /IndexedDB/,
    );
    await assert.rejects(
      repository.put(
        createStageRecord({
          id: 'locode-design-stage-original',
          kind: 'artifact',
          applicationId: 'app',
          payload: [],
        }),
      ),
      /IndexedDB/,
    );
    const ordinary = createStageRecord({
      id: 'ordinary-old-contract',
      kind: 'artifact',
      applicationId: 'app',
      payload: [],
    });
    await repository.put(ordinary);
    assert.deepEqual(await repository.get(ordinary.id), ordinary);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'indexedDB', previous);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
  }
});

test('protected creation refuses an absent browser-wide lock facility before entering IO', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  let entered = false;
  try {
    await assert.rejects(
      new IndexedDbStageRepository().withLease('locode-design-slot-owner', async () => {
        entered = true;
      }),
      /browser-wide locks/,
    );
    assert.equal(entered, false);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'navigator', previous);
    else Reflect.deleteProperty(globalThis, 'navigator');
  }
});

test('two repository instances share the same durable create-slot lease and retain original evidence after cleanup', async () => {
  const restore = installLocks();
  const key = `locode-design-slot-${crypto.randomUUID()}`;
  const stageId = `locode-design-stage-${crypto.randomUUID()}`;
  const left = new IndexedDbStageRepository();
  const right = new IndexedDbStageRepository();
  let writes = 0;
  try {
    const create = (repository: IndexedDbStageRepository) =>
      repository.withLease(key, async () => {
        const existing = await repository.get<{ stageId: string }>(key);
        if (existing) return existing.payload.stageId;
        await new Promise((resolve) => setTimeout(resolve, 10));
        const stage = createStageRecord({
          id: stageId,
          kind: 'artifact',
          applicationId: 'app',
          payload: [],
        });
        stage.preparedRequest = { expectedNoDesignDocuments: true };
        await repository.put(stage);
        await repository.put(
          createStageRecord({
            id: key,
            kind: 'design-document-slot',
            applicationId: 'app',
            payload: { stageId },
          }),
        );
        writes++;
        return stageId;
      });
    assert.deepEqual(await Promise.all([create(left), create(right)]), [stageId, stageId]);
    assert.equal(writes, 1);
    await left.cleanup(Date.now() + 10 * 24 * 60 * 60 * 1000);
    assert.equal((await right.get<{ stageId: string }>(key))?.payload.stageId, stageId);
    assert.equal((await right.get(stageId))?.preparedRequest?.expectedNoDesignDocuments, true);
  } finally {
    restore();
  }
});
