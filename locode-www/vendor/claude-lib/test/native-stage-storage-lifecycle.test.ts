import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IndexedDbStageRepository } from '../packages/locode-bridge/src/indexedDbStageRepository.js';
import { createStageRecord } from '../packages/locode-mcp/src/stageRepository.js';

const name = 'locode-agent-checkpoints';
const store = 'stage-records';
afterEach(() => vi.unstubAllGlobals());
function record() {
  const original = createStageRecord({
    id: 'retained-original',
    kind: 'artifact',
    applicationId: 'app',
    payload: [{ fileId: 'native-original' }],
  });
  original.state = 'failed';
  original.workspaceCommitPending = true;
  original.preparedRequest = { operationId: 'native-operation', original: 'unchanged' };
  return original;
}

describe('native stage IndexedDB connection lifecycle', () => {
  it('reports an old v1 handle immediately, then reads unchanged records after that handle closes', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store, { keyPath: 'id' });
    const oldHandle = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const original = record();
    await new Promise<void>((resolve, reject) => {
      const transaction = oldHandle.transaction(store, 'readwrite');
      transaction.objectStore(store).put(original);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    // The active v1 producer has no versionchange handler. This models that real open tab.
    const repository = new IndexedDbStageRepository();
    await expect(repository.findUncertainWrites({ applicationId: 'app' })).rejects.toThrow(
      'another browser tab',
    );
    oldHandle.close();
    const scopes = await repository.findUncertainWrites({
      applicationId: 'app',
      fileIds: ['native-original'],
    });
    expect(scopes).toHaveLength(1);
    expect(await repository.get(original.id)).toEqual(original);
  });

  it('closes on versionchange and discards its closed handle before later local operations', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const repository = new IndexedDbStageRepository();
    const original = record();
    await repository.put(original);
    const deletion = indexedDB.deleteDatabase(name);
    await new Promise<void>((resolve, reject) => {
      deletion.onsuccess = () => resolve();
      deletion.onerror = () => reject(deletion.error);
      deletion.onblocked = () => reject(new Error('versionchange did not close the handle'));
    });
    await repository.put(original);
    expect(await repository.findUncertainWrites({ applicationId: 'app' })).toHaveLength(1);
    expect(await repository.get(original.id)).toEqual(original);
  });
});
