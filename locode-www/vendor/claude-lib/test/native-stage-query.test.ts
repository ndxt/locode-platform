import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { IndexedDbStageRepository } from '../packages/locode-bridge/src/indexedDbStageRepository.js';
import {
  createStageRecord,
  MemoryStageRepository,
  uncertainWriteScope,
} from '../packages/locode-mcp/src/stageRepository.js';

const retained = () => {
  const stage = createStageRecord({
    id: 'actual-unknown',
    kind: 'artifact',
    applicationId: 'app',
    payload: [
      {
        fileId: 'native-file',
        input: { fileType: 'md', docType: 'plan', content: 'private source' },
      },
    ],
  });
  stage.state = 'failed';
  stage.workspaceCommitPending = true;
  stage.preparedRequest = {
    operationId: 'original-operation',
    operations: [
      {
        kind: 'upsert',
        nodeId: 'native-node',
        remoteId: 'native-file',
        node: { id: 'native-node', parentId: 'parent-node' },
        draft: { private: 'source' },
      },
    ],
  };
  return stage;
};

describe('generic native stage identity query', () => {
  it('indexes uncertainty by application and frozen identities, without reading completed payloads or changing records', async () => {
    const repo = new MemoryStageRepository();
    const old = retained();
    await repo.put(old);
    for (let n = 0; n < 827; n++) {
      const record = createStageRecord({
        id: 'completed-' + n,
        kind: 'artifact',
        applicationId: 'app',
        payload: { content: 'large completed source' },
      });
      record.state = 'completed';
      await repo.put(record);
    }
    const get = vi.spyOn(repo, 'get');
    expect(
      await repo.findUncertainWrites({ applicationId: 'app', fileIds: ['other-file'] }),
    ).toEqual([]);
    const scopes = await repo.findUncertainWrites({
      applicationId: 'app',
      nodeIds: ['parent-node'],
    });
    expect(scopes).toHaveLength(1);
    expect(scopes[0]).toEqual({
      stageId: old.id,
      kind: 'artifact',
      applicationId: 'app',
      authContextHash: old.authContextHash,
      fileIds: ['native-file'],
      nodeIds: ['native-node', 'parent-node'],
      paths: [],
    });
    expect(JSON.stringify(scopes)).not.toMatch(/private|original-operation|draft|source/);
    expect(get).not.toHaveBeenCalled();
    expect(await repo.get(old.id)).toEqual(old);
    expect(await repo.findUncertainWrites({ applicationId: 'another-app' })).toEqual([]);
    old.state = 'completed';
    expect(uncertainWriteScope(old)).toBeUndefined();
    await repo.update(old);
    expect(await repo.findUncertainWrites({ applicationId: 'app' })).toEqual([]);
  });

  it('upgrades only an IndexedDB index and queries unresolved state ranges without rewriting any v1 stage', async () => {
    const name = 'locode-agent-checkpoints';
    const original = retained();
    const records = [
      original,
      ...Array.from({ length: 827 }, (_, n) => {
        const record = createStageRecord({
          id: 'historic-' + n,
          applicationId: 'app',
          kind: 'artifact',
          payload: { large: 'unchanged' },
        });
        record.state = 'completed';
        return record;
      }),
    ];
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('stage-records', { keyPath: 'id' });
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('stage-records', 'readwrite');
      for (const record of records) transaction.objectStore('stage-records').put(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
    const storeReads = vi.spyOn(IDBObjectStore.prototype, 'getAll');
    const indexReads = vi.spyOn(IDBIndex.prototype, 'getAll');
    const repository = new IndexedDbStageRepository();
    expect(
      await repository.findUncertainWrites({ applicationId: 'app', fileIds: ['native-file'] }),
    ).toHaveLength(1);
    expect(storeReads).not.toHaveBeenCalled();
    expect(indexReads.mock.calls.map((args) => args[0])).toEqual(
      ['pending', 'running', 'failed', 'cancelled'].map((state) => ['app', state]),
    );
    for (const record of records) expect(await repository.get(record.id)).toEqual(record);
    expect(await repository.findUncertainWrites({ applicationId: 'other-app' })).toEqual([]);
    storeReads.mockRestore();
    indexReads.mockRestore();
  });
});
