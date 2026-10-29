import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  workspaceArchivedAliasKey,
  type WorkspaceOutboxRecord,
  type WorkspaceRemoteMetadataEntry,
} from '../workspace-sync';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';

const adapters: IndexedDBFileSystemAdapter[] = [];
const projectId = 'alias-reactivation';
const canonical: WorkspaceRemoteMetadataEntry = {
  node: {
    id: 'alias',
    name: 'Canonical',
    type: 'file',
    docType: 'requirement',
    parentId: null,
    path: '/Canonical.md',
    createdAt: 1,
    updatedAt: 1,
  },
  state: {
    fileId: 'alias',
    docType: 'requirement',
    remoteId: 'resource',
    status: 'clean',
    localRevision: 0,
    remoteNodeRevision: '1',
    remoteContentRevision: '1',
    updatedAt: 1,
  },
};
const projectVersion = { generation: '0', projectRevision: '1' };
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
});
afterEach(() => {
  adapters.splice(0).forEach((adapter) => adapter.dispose());
  vi.unstubAllGlobals();
});

async function fixture() {
  const adapter = new IndexedDBFileSystemAdapter();
  adapters.push(adapter);
  await adapter.applyRemoteMetadataSnapshot(projectId, [], [], { revision: '1', projectVersion });
  for (const fileId of ['alias', 'still-archived'])
    await adapter.putWorkspaceMeta(projectId, {
      key: workspaceArchivedAliasKey(fileId),
      value: {
        fileId,
        remoteFileId: 'former-canonical',
        remoteId: 'resource',
        docType: 'requirement',
        archivedAt: 1,
      },
      updatedAt: 1,
    });
  return adapter;
}

function operation(fileId: string): WorkspaceOutboxRecord {
  return {
    id: 'job',
    projectId,
    transactionId: 'original',
    aggregateIds: [fileId],
    payload: { operations: [{ kind: 'upsert', nodeId: fileId }] },
    localRevisions: { [fileId]: 1 },
    expectedGeneration: '0',
    state: 'pending',
    attempts: 0,
    nextAttemptAt: 0,
    createdAt: 1,
    updatedAt: 1,
  };
}

it('releases only a newly authoritative empty canonical identity in a verified full snapshot', async () => {
  const adapter = await fixture();
  await adapter.putOutboxRecord(projectId, operation('unrelated'));
  await adapter.applyRemoteMetadataSnapshot(projectId, [canonical], [], {
    mode: 'replace',
    revision: '2',
    projectVersion,
  });
  expect(
    await adapter.getWorkspaceMeta(projectId, workspaceArchivedAliasKey('alias')),
  ).toBeUndefined();
  expect(
    await adapter.getWorkspaceMeta(projectId, workspaceArchivedAliasKey('still-archived')),
  ).toBeDefined();
  const state = (await adapter.getFileSyncState(projectId, 'alias'))!;
  await adapter.writeRemoteFileAtomic(projectId, 'alias', 'active canonical content', state, '0');
  expect(await adapter.readFile(projectId, 'alias')).toBe('active canonical content');
  expect(await adapter.listOutboxRecords(projectId)).toEqual([operation('unrelated')]);
});

it.each(['body', 'pending', 'queue', 'payload-only-queue', 'conflict'] as const)(
  'retains a real archived alias protected by %s',
  async (protection) => {
    const adapter = await fixture();
    if (protection === 'body')
      await adapter.createFile(projectId, null, 'Canonical', 'requirement', 'retained local body', {
        id: 'alias',
      });
    else
      await adapter.applyRemoteMetadataSnapshot(projectId, [canonical], [], {
        mode: 'merge',
        revision: '1',
        projectVersion,
      });
    if (protection === 'pending')
      await adapter.putFileSyncState(projectId, {
        ...(await adapter.getFileSyncState(projectId, 'alias'))!,
        status: 'pending',
        localRevision: 1,
      });
    if (protection === 'queue' || protection === 'payload-only-queue') {
      const queued = operation('alias');
      if (protection === 'payload-only-queue') {
        queued.aggregateIds = [];
        queued.localRevisions = {};
      }
      await adapter.putOutboxRecord(projectId, queued);
    }
    if (protection === 'conflict')
      await adapter.putWorkspaceConflict(projectId, {
        id: 'preserve',
        projectId,
        fileId: 'alias',
        operationId: 'old',
        reason: 'preserve local comparison',
        createdAt: 1,
      });
    const queued = await adapter.listOutboxRecords(projectId);
    const conflicts = await adapter.listWorkspaceConflicts(projectId);
    await adapter.applyRemoteMetadataSnapshot(projectId, [canonical], [], {
      mode: 'replace',
      revision: '2',
      projectVersion,
    });
    expect(
      await adapter.getWorkspaceMeta(projectId, workspaceArchivedAliasKey('alias')),
    ).toBeDefined();
    expect(await adapter.listOutboxRecords(projectId)).toEqual(queued);
    expect(await adapter.listWorkspaceConflicts(projectId)).toEqual(conflicts);
    if (protection === 'body')
      expect(await adapter.readFile(projectId, 'alias')).toBe('retained local body');
  },
);

it.each(['incremental', 'unverified-generation'] as const)(
  'does not retire an archived identity from an %s application',
  async (mode) => {
    const adapter = await fixture();
    await adapter.applyRemoteMetadataSnapshot(projectId, [canonical], [], {
      revision: '2',
      mode: mode === 'incremental' ? 'merge' : 'replace',
      ...(mode === 'incremental' ? { projectVersion } : {}),
    });
    expect(
      await adapter.getWorkspaceMeta(projectId, workspaceArchivedAliasKey('alias')),
    ).toBeDefined();
  },
);
