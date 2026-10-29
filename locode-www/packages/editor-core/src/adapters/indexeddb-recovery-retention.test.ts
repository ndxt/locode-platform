import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBObjectStore, IDBRequest } from 'fake-indexeddb';
import type { WorkspaceRecoveryTransaction, WorkspaceSyncRecoveryBackup } from '../workspace-sync';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';

const prefix = 'workspace-sync:recovery-backup:';
let vfs: IndexedDBFileSystemAdapter;

beforeEach(() => {
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('indexedDB', new IDBFactory());
  vfs = new IndexedDBFileSystemAdapter();
});

afterEach(() => {
  vfs.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function backup(
  id: string,
  createdAt: number,
  reason?: WorkspaceSyncRecoveryBackup['reason'],
): WorkspaceSyncRecoveryBackup {
  return { id, createdAt, reason, resolution: 'keep-local', files: [] };
}

function recovery(saved: WorkspaceSyncRecoveryBackup): WorkspaceRecoveryTransaction {
  return {
    expectedLocalRevisions: {},
    expectedOutbox: [],
    replacementOutbox: [],
    files: [],
    backup: saved,
  };
}

async function seed(projectId: string, saved: WorkspaceSyncRecoveryBackup) {
  await vfs.putWorkspaceMeta(projectId, {
    key: `${prefix}${saved.id}`,
    value: saved,
    updatedAt: saved.createdAt,
  });
}

it('retains the latest three across backup reasons atomically when a recovery is saved', async () => {
  for (const saved of [
    backup('newest', 50, 'generation-recovery'),
    backup('oldest', 10),
    backup('rejected', 30, 'rejected-replaced'),
  ])
    await seed('one', saved);

  const matching = backup('matching', 40, 'matching-remote');
  await vfs.applyWorkspaceRecovery('one', recovery(matching));
  expect(await vfs.getWorkspaceMeta('one', `${prefix}oldest`)).toBeUndefined();
  expect((await vfs.listSyncRecoveryBackups('one')).map((item) => item.id)).toEqual([
    'newest',
    'matching',
    'rejected',
  ]);

  // A delayed older backup does not displace a newer record, and replacing an ID is not a fourth copy.
  await vfs.applyWorkspaceRecovery('one', recovery(backup('delayed', 20)));
  expect(await vfs.getWorkspaceMeta('one', `${prefix}delayed`)).toBeUndefined();
  await vfs.applyWorkspaceRecovery('one', recovery({ ...matching, resolution: 'accept-remote' }));
  expect(await vfs.listSyncRecoveryBackups('one')).toHaveLength(3);
  expect(await vfs.getWorkspaceMeta('one', `${prefix}matching`)).toMatchObject({
    resolution: 'accept-remote',
  });
});

it('converges existing excess records on read, with a deterministic ID tie break', async () => {
  for (const id of ['e', 'c', 'a', 'd', 'b']) await seed('one', backup(id, 10));
  const other = backup('other-workspace', 1);
  await seed('two', other);
  await vfs.putWorkspaceMeta('one', { key: 'other-meta', value: 'keep', updatedAt: 1 });
  await vfs.createFile('one', null, '恢复副本', 'tableDesign', { tables: [] }, { id: 'copy' });

  expect((await vfs.listSyncRecoveryBackups('one')).map((item) => item.id)).toEqual([
    'a',
    'b',
    'c',
  ]);
  expect(await vfs.getWorkspaceMeta('one', `${prefix}d`)).toBeUndefined();
  expect(await vfs.getWorkspaceMeta('one', `${prefix}e`)).toBeUndefined();
  expect(await vfs.listSyncRecoveryBackups('two')).toEqual([other]);
  expect(await vfs.getWorkspaceMeta('one', 'other-meta')).toBe('keep');
  expect(await vfs.readFile('one', 'copy')).toEqual({ tables: [] });
});

it('rolls back retention if the recovery fails after scheduling old backup deletion', async () => {
  for (const [id, time] of [
    ['a', 1],
    ['b', 2],
    ['c', 3],
  ] as const)
    await seed('one', backup(id, time));
  const put = IDBObjectStore.prototype.put;
  const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    ...args: Parameters<IDBObjectStore['put']>
  ) {
    if ((args[0] as { key?: string }).key === 'workspace-reconciliation:unavailable')
      throw new Error('recovery write failed');
    return put.apply(this, args);
  });
  await expect(
    vfs.applyWorkspaceRecovery('one', { ...recovery(backup('d', 4)), removedAtRevision: '4' }),
  ).rejects.toThrow('recovery write failed');
  failure.mockRestore();
  expect((await vfs.listSyncRecoveryBackups('one')).map((item) => item.id)).toEqual([
    'c',
    'b',
    'a',
  ]);
  expect(await vfs.getWorkspaceMeta('one', `${prefix}d`)).toBeUndefined();
});

it('rolls back read-time cleanup if one deletion fails', async () => {
  for (const id of ['a', 'b', 'c', 'd', 'e']) await seed('one', backup(id, 1));
  const remove = IDBObjectStore.prototype.delete;
  const failure = vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(function (
    this: IDBObjectStore,
    ...args: Parameters<IDBObjectStore['delete']>
  ) {
    if (args[0] === `${prefix}e`) throw new Error('cleanup failed');
    return remove.apply(this, args);
  });
  await expect(vfs.listSyncRecoveryBackups('one')).rejects.toThrow('cleanup failed');
  failure.mockRestore();
  expect(await vfs.getWorkspaceMeta('one', `${prefix}d`)).toBeDefined();
  expect(await vfs.getWorkspaceMeta('one', `${prefix}e`)).toBeDefined();
  expect(await vfs.listSyncRecoveryBackups('one')).toHaveLength(3);
});
