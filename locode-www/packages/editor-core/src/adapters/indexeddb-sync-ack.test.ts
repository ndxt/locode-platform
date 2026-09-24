import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';
import type { WorkspaceOutboxRecord } from '../workspace-sync';

beforeEach(() => {
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => vi.unstubAllGlobals());

function record(id: string, revision: number, attempts = 0): WorkspaceOutboxRecord {
  return {
    id,
    projectId: 'ack',
    transactionId: id,
    aggregateIds: ['api'],
    state: 'pending',
    attempts,
    localRevisions: { api: revision },
    nextAttemptAt: 0,
    createdAt: revision,
    updatedAt: revision,
    payload: {
      operations: [
        {
          kind: 'upsert',
          nodeId: 'api',
          fileType: 'api',
          expectedNodeRevision: '1',
          expectedContentRevision: '1',
          draft: { moduleId: 'app_files' },
        },
      ],
    },
  };
}

describe('atomic commit acknowledgments', () => {
  it('ignores sending or failure status from an older local revision', async () => {
    const vfs = new IndexedDBFileSystemAdapter();
    await vfs.initialize('ack');
    await vfs.putFileSyncState('ack', {
      fileId: 'api',
      status: 'pending',
      localRevision: 3,
      remoteContentRevision: '5',
      updatedAt: 1,
    });
    await vfs.setFileSyncStatusIfRevision('ack', 'api', 2, 'error', 'old failure');
    expect(await vfs.getFileSyncState('ack', 'api')).toMatchObject({
      status: 'pending',
      localRevision: 3,
      remoteContentRevision: '5',
    });
    await vfs.setFileSyncStatusIfRevision('ack', 'api', 3, 'syncing');
    expect(await vfs.getFileSyncState('ack', 'api')).toMatchObject({
      status: 'syncing',
      localRevision: 3,
      remoteContentRevision: '5',
    });
  });

  it('normalizes only unchanged module ownership and rebases unsent successors without changing attempted payloads', async () => {
    const vfs = new IndexedDBFileSystemAdapter();
    await vfs.createFile(
      'ack',
      null,
      'API',
      'api',
      { meta: { moduleId: 'app_files' }, nodes: [{ id: 'newer-edit' }] },
      { id: 'api' },
    );
    await vfs.putFileSyncState('ack', {
      fileId: 'api',
      status: 'pending',
      localRevision: 3,
      remoteNodeRevision: '1',
      remoteContentRevision: '1',
      updatedAt: 1,
    });
    await vfs.putOutboxRecord('ack', record('unsent', 3));
    const attempted = record('attempted', 2, 1);
    await vfs.putOutboxRecord('ack', attempted);
    await vfs.acknowledgeWorkspaceCommit(
      'ack',
      record('confirmed', 1),
      [{ fileId: 'api', nodeRevision: '2', contentRevision: '2' }],
      { api: { meta: { moduleId: 'app_common' } } },
      '2',
      { modules: { api: 'app_common' } },
    );
    expect(await vfs.readFile('ack', 'api')).toEqual({
      meta: { moduleId: 'app_files' },
      nodes: [{ id: 'newer-edit' }],
    });
    expect(await vfs.getWorkspaceMeta('ack', 'workspace-sync:module:api')).toEqual({
      from: 'app_files',
      to: 'app_common',
    });
    expect(await vfs.getFileSyncState('ack', 'api')).toMatchObject({
      localRevision: 3,
      status: 'pending',
      remoteContentRevision: '2',
    });
    const queued = await vfs.listOutboxRecords('ack');
    expect(queued.find((item) => item.id === 'unsent')?.payload).toMatchObject({
      operations: [{ expectedContentRevision: '2', draft: { moduleId: 'app_common' } }],
    });
    expect(queued.find((item) => item.id === 'attempted')).toEqual(attempted);
  });

  it('preserves a newer explicit module selection and does not regress the base after a late receipt', async () => {
    const vfs = new IndexedDBFileSystemAdapter();
    await vfs.createFile(
      'ack',
      null,
      'API',
      'api',
      { meta: { moduleId: 'chosen-business-module' } },
      { id: 'api' },
    );
    await vfs.putFileSyncState('ack', {
      fileId: 'api',
      status: 'pending',
      localRevision: 3,
      remoteNodeRevision: '5',
      remoteContentRevision: '5',
      updatedAt: 1,
    });
    await vfs.putWorkspaceMeta('ack', {
      key: 'workspace-sync:base:api',
      value: { marker: 'newer-base' },
      updatedAt: 1,
    });
    await vfs.acknowledgeWorkspaceCommit(
      'ack',
      record('late', 1),
      [{ fileId: 'api', nodeRevision: '2', contentRevision: '2' }],
      { api: { marker: 'old-base' } },
      '2',
      { modules: { api: 'app_common' } },
    );
    expect(await vfs.readFile('ack', 'api')).toEqual({
      meta: { moduleId: 'chosen-business-module' },
    });
    expect(await vfs.getFileSyncState('ack', 'api')).toMatchObject({
      localRevision: 3,
      status: 'pending',
      remoteContentRevision: '5',
    });
    expect(await vfs.getWorkspaceMeta('ack', 'workspace-sync:base:api')).toEqual({
      marker: 'newer-base',
    });
  });

  it('does not erase a newer restored state when an earlier deletion is acknowledged', async () => {
    const vfs = new IndexedDBFileSystemAdapter();
    await vfs.initialize('ack');
    await vfs.putFileSyncState('ack', {
      fileId: 'api',
      status: 'pending',
      localRevision: 3,
      updatedAt: 1,
    });
    await vfs.acknowledgeWorkspaceCommit('ack', record('delete', 2), [], {}, '2', {
      deletedFileIds: ['api'],
    });
    expect(await vfs.getFileSyncState('ack', 'api')).toMatchObject({
      localRevision: 3,
      status: 'pending',
    });
    await vfs.acknowledgeWorkspaceCommit('ack', record('delete-current', 3), [], {}, '3', {
      deletedFileIds: ['api'],
    });
    expect(await vfs.getFileSyncState('ack', 'api')).toBeUndefined();
  });
});
