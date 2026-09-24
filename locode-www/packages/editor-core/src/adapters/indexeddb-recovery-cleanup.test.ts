import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBObjectStore, IDBRequest } from 'fake-indexeddb';
import type { WorkspaceRecoveryTransaction } from '../workspace-sync';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';

const adapters: IndexedDBFileSystemAdapter[] = [];
beforeEach(() => {
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => {
  adapters.splice(0).forEach((adapter) => adapter.dispose());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function fixture() {
  const vfs = new IndexedDBFileSystemAdapter();
  adapters.push(vfs);
  const node = await vfs.createFile(
    'cleanup',
    null,
    '旧数据库',
    'db',
    { tables: [] },
    { id: 'db' },
  );
  const state = {
    fileId: 'db',
    remoteId: 'remote-db',
    status: 'pending' as const,
    localRevision: 2,
    updatedAt: 1,
  };
  await vfs.putFileSyncState('cleanup', state);
  await vfs.putWorkspaceMeta('cleanup', {
    key: 'workspace-sync:base:db',
    value: { tables: ['old'] },
    updatedAt: 1,
  });
  const request: WorkspaceRecoveryTransaction = {
    expectedLocalRevisions: { db: 2 },
    expectedOutbox: [],
    replacementOutbox: [],
    files: [{ fileId: 'db', remove: true }],
    removedAtRevision: '12',
    backup: {
      id: 'cleanup-backup',
      createdAt: 1,
      resolution: 'accept-deletion',
      files: [{ fileId: 'db', node, local: { tables: [] }, base: { tables: ['old'] } }],
    },
  };
  return { vfs, request, state };
}

it('commits the backup, removal, baseline cleanup and late-write guard together', async () => {
  const { vfs, request } = await fixture();
  await vfs.applyWorkspaceRecovery('cleanup', request);
  expect(await vfs.getNode('cleanup', 'db')).toBeUndefined();
  expect(await vfs.getFileSyncState('cleanup', 'db')).toBeUndefined();
  expect(await vfs.getWorkspaceMeta('cleanup', 'workspace-sync:base:db')).toBeUndefined();
  expect(await vfs.listSyncRecoveryBackups('cleanup')).toEqual([request.backup]);
  expect(await vfs.getWorkspaceMeta('cleanup', 'workspace-reconciliation:unavailable')).toEqual({
    db: '12',
  });
});

it('rejects a newly created child during directory identity reconciliation atomically', async () => {
  const { vfs, request } = await fixture();
  request.expectedNodes = await vfs.listTree('cleanup');
  await vfs.createDirectory('cleanup', null, 'new child');
  await expect(vfs.applyWorkspaceRecovery('cleanup', request)).rejects.toMatchObject({
    code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
  });
  expect(await vfs.getNode('cleanup', 'db')).toBeDefined();
  expect(await vfs.listSyncRecoveryBackups('cleanup')).toEqual([]);
});

it.each(['backup', 'guard'])(
  'rolls back every cleanup write if the %s write fails',
  async (stage) => {
    const { vfs, request, state } = await fixture();
    const put = IDBObjectStore.prototype.put;
    const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['put']>
    ) {
      const key = (args[0] as { key?: string })?.key;
      if (
        key ===
        (stage === 'backup'
          ? 'workspace-sync:recovery-backup:cleanup-backup'
          : 'workspace-reconciliation:unavailable')
      )
        throw new Error('cannot persist ' + stage);
      return put.apply(this, args);
    });
    await expect(vfs.applyWorkspaceRecovery('cleanup', request)).rejects.toThrow('cannot persist');
    failure.mockRestore();
    expect(await vfs.getNode('cleanup', 'db')).toBeDefined();
    expect(await vfs.readFile('cleanup', 'db')).toEqual({ tables: [] });
    expect(await vfs.getFileSyncState('cleanup', 'db')).toEqual(state);
    expect(await vfs.getWorkspaceMeta('cleanup', 'workspace-sync:base:db')).toEqual({
      tables: ['old'],
    });
    expect(await vfs.listSyncRecoveryBackups('cleanup')).toEqual([]);
    expect(
      await vfs.getWorkspaceMeta('cleanup', 'workspace-reconciliation:unavailable'),
    ).toBeUndefined();
  },
);
