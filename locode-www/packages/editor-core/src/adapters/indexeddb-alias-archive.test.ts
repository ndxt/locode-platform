import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBObjectStore, IDBRequest } from 'fake-indexeddb';
import {
  workspaceArchivedAliasKey,
  type WorkspaceArchivedAliasMarker,
  type WorkspaceConflictRecord,
  type WorkspaceMetadataAliasArchiveRequest,
  type WorkspaceOutboxRecord,
  type WorkspaceOutboxState,
} from '../workspace-sync';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';

const projectId = 'alias-archive';
const adapters: IndexedDBFileSystemAdapter[] = [];

function adapter(scopeKey?: string) {
  const created = new IndexedDBFileSystemAdapter(scopeKey ? { scopeKey } : {});
  adapters.push(created);
  return created;
}

function queued(state: WorkspaceOutboxState = 'pending'): WorkspaceOutboxRecord {
  return {
    id: 'op',
    projectId,
    transactionId: 'tx',
    aggregateIds: ['alias'],
    state,
    payload: { operations: [{ kind: 'upsert', nodeId: 'alias', draft: { text: 'preserve' } }] },
    localRevisions: { alias: 3 },
    attempts: 0,
    nextAttemptAt: 0,
    createdAt: 1,
    updatedAt: 1,
  };
}

async function fixture(scopeKey?: string) {
  const vfs = adapter(scopeKey);
  await vfs.applyRemoteMetadataSnapshot(
    projectId,
    ['alias', 'canonical'].map((id) => ({
      node: {
        id,
        type: 'file' as const,
        docType: 'requirement' as const,
        name: id,
        parentId: null,
        path: `/${id}.md`,
        createdAt: 1,
        updatedAt: 1,
      },
      state: {
        fileId: id,
        docType: 'requirement' as const,
        remoteId: 'remote',
        status: 'clean' as const,
        localRevision: id === 'alias' ? 3 : 0,
        remoteNodeRevision: id === 'alias' ? '2' : '9',
        remoteContentRevision: '1',
        updatedAt: 1,
      },
    })),
  );
  const state = (await vfs.getFileSyncState(projectId, 'alias'))!;
  await vfs.putFileSyncState(projectId, { ...state, status: 'conflict' });
  const conflict: WorkspaceConflictRecord = {
    id: 'metadata-alias:canonical:alias',
    projectId,
    fileId: 'alias',
    remoteFileId: 'canonical',
    operationId: 'reconciliation:canonical',
    reason: 'alias',
    createdAt: 1,
  };
  await vfs.putWorkspaceConflict(projectId, conflict);
  const request: WorkspaceMetadataAliasArchiveRequest = {
    conflictId: conflict.id,
    fileId: 'alias',
    remoteFileId: 'canonical',
    remoteId: 'remote',
    docType: 'requirement',
    expectedLocalRevision: 3,
    expectedCanonicalNodeRevision: '9',
  };
  return { vfs, request, conflict };
}

async function marker(vfs: IndexedDBFileSystemAdapter) {
  return vfs.getWorkspaceMeta<WorkspaceArchivedAliasMarker>(
    projectId,
    workspaceArchivedAliasKey('alias'),
  );
}

describe('atomic empty metadata alias archive', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('IDBRequest', IDBRequest);
  });
  afterEach(() => {
    for (const vfs of adapters.splice(0)) vfs.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('archives only the empty alias while retaining the legacy conflict guard and canonical state', async () => {
    const { vfs, request, conflict } = await fixture();
    const before = await vfs.getWorkspaceSnapshot(projectId);
    const canonicalState = await vfs.getFileSyncState(projectId, 'canonical');
    // Old alias revision 2 need not equal canonical revision 9.
    await vfs.archiveEmptyMetadataAlias(projectId, request);
    const archived = await marker(vfs);
    expect(archived).toEqual({
      conflictId: request.conflictId,
      fileId: 'alias',
      remoteFileId: 'canonical',
      remoteId: 'remote',
      docType: 'requirement',
      archivedAt: expect.any(Number),
    });
    expect(archived).not.toHaveProperty('expectedLocalRevision');
    expect(archived).not.toHaveProperty('expectedCanonicalNodeRevision');
    expect(
      (await vfs.getWorkspaceSnapshot(projectId)).nodes.map(({ id, path }) => ({ id, path })),
    ).toEqual(before.nodes.map(({ id, path }) => ({ id, path })));
    expect(await vfs.getFileSyncState(projectId, 'canonical')).toEqual(canonicalState);
    expect(await vfs.getFileSyncState(projectId, 'alias')).toMatchObject({
      status: 'recovery',
      localRevision: 3,
      remoteNodeRevision: '2',
      remoteId: 'remote',
    });
    expect(await vfs.getWorkspaceConflict(projectId, conflict.id)).toEqual(conflict);
    expect(await vfs.listWorkspaceConflictMetadata(projectId)).toEqual([conflict]);
    expect(await vfs.listOutboxRecords(projectId)).toEqual([]);
    await expect(vfs.readFile(projectId, 'alias')).rejects.toThrow('File content not found');
    await vfs.archiveEmptyMetadataAlias(projectId, request);
    expect(await marker(vfs)).toEqual(archived);
  });

  it.each([{}, { text: '' }, { text: 'local changes' }])(
    'does not treat persisted %j as a missing body',
    async (body) => {
      const { vfs, request } = await fixture();
      await vfs.writeFile(projectId, 'alias', body);
      await expect(vfs.archiveEmptyMetadataAlias(projectId, request)).rejects.toMatchObject({
        code: 'WORKSPACE_ALIAS_ARCHIVE_CONFLICT',
      });
      expect(await marker(vfs)).toBeUndefined();
      expect(await vfs.readFile(projectId, 'alias')).toEqual(body);
      expect((await vfs.getFileSyncState(projectId, 'alias'))?.status).toBe('conflict');
    },
  );

  it.each<WorkspaceOutboxState>(['preparing', 'pending', 'sending', 'retry', 'failed', 'conflict'])(
    'keeps every %s outbox operation untouched',
    async (state) => {
      const { vfs, request } = await fixture();
      const operation = queued(state);
      await vfs.putOutboxRecord(projectId, operation);
      await expect(vfs.archiveEmptyMetadataAlias(projectId, request)).rejects.toThrow('同步任务');
      expect(await marker(vfs)).toBeUndefined();
      expect(await vfs.listOutboxRecords(projectId)).toEqual([operation]);
    },
  );

  it.each(['payload', 'localRevision'])(
    'checks legacy outbox %s references even if aggregate ids omit the alias',
    async (reference) => {
      const { vfs, request } = await fixture();
      const operation = queued();
      operation.aggregateIds = [];
      if (reference === 'payload') operation.localRevisions = {};
      else operation.payload = {};
      await vfs.putOutboxRecord(projectId, operation);
      await expect(vfs.archiveEmptyMetadataAlias(projectId, request)).rejects.toThrow('同步任务');
      expect(await marker(vfs)).toBeUndefined();
    },
  );

  it.each(['fileId', 'remoteFileId'])(
    'rejects another conflict referencing the alias by %s',
    async (field) => {
      const { vfs, request, conflict } = await fixture();
      await vfs.putWorkspaceConflict(projectId, {
        ...conflict,
        id: 'other',
        fileId: 'other-file',
        remoteFileId: 'other-remote',
        [field]: 'alias',
      });
      await expect(vfs.archiveEmptyMetadataAlias(projectId, request)).rejects.toThrow('其他冲突');
      expect(await vfs.listWorkspaceConflicts(projectId)).toHaveLength(2);
      expect(await marker(vfs)).toBeUndefined();
    },
  );

  it('keeps conflict-local content available even if the primary content store is empty', async () => {
    const { vfs, request, conflict } = await fixture();
    await vfs.putWorkspaceConflict(projectId, { ...conflict, local: { text: 'recoverable' } });
    await expect(vfs.archiveEmptyMetadataAlias(projectId, request)).rejects.toThrow('仍有正文');
    expect(await marker(vfs)).toBeUndefined();
  });

  it.each(['identity', 'canonicalRevision', 'localRevision', 'conflictIdentity'])(
    'rejects a changed %s without persisting an archive marker',
    async (change) => {
      const { vfs, request, conflict } = await fixture();
      if (change === 'identity') {
        const state = (await vfs.getFileSyncState(projectId, 'canonical'))!;
        await vfs.putFileSyncState(projectId, { ...state, remoteId: 'other' });
      } else if (change === 'canonicalRevision') request.expectedCanonicalNodeRevision = '8';
      else if (change === 'localRevision') request.expectedLocalRevision = 2;
      else await vfs.putWorkspaceConflict(projectId, { ...conflict, remoteFileId: 'other' });
      await expect(vfs.archiveEmptyMetadataAlias(projectId, request)).rejects.toMatchObject({
        code: 'WORKSPACE_ALIAS_ARCHIVE_CONFLICT',
      });
      expect(await marker(vfs)).toBeUndefined();
      expect((await vfs.getFileSyncState(projectId, 'alias'))?.status).toBe('conflict');
    },
  );

  it('rolls back the marker if the recovery-state write fails', async () => {
    const { vfs, request, conflict } = await fixture();
    const put = IDBObjectStore.prototype.put;
    const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['put']>
    ) {
      if (this.name === 'fs_sync_state') throw new Error('failed recovery state');
      return put.apply(this, args);
    });
    await expect(vfs.archiveEmptyMetadataAlias(projectId, request)).rejects.toThrow(
      'failed recovery state',
    );
    failure.mockRestore();
    expect(await marker(vfs)).toBeUndefined();
    expect((await vfs.getFileSyncState(projectId, 'alias'))?.status).toBe('conflict');
    expect(await vfs.getWorkspaceConflict(projectId, conflict.id)).toEqual(conflict);
  });

  it('sees a second adapter body write committed before the archive transaction', async () => {
    const { vfs, request } = await fixture();
    const other = adapter();
    await other.getNode(projectId, 'alias');
    const body = { text: 'written by another tab' };
    const [write, archive] = await Promise.allSettled([
      other.writeFileAtomic(projectId, 'alias', body),
      vfs.archiveEmptyMetadataAlias(projectId, request),
    ]);
    expect(write.status).toBe('fulfilled');
    expect(archive.status).toBe('rejected');
    expect(await marker(vfs)).toBeUndefined();
    expect(await vfs.readFile(projectId, 'alias')).toEqual(body);
  });

  it('sees a second adapter operation committed before the archive transaction', async () => {
    const { vfs, request } = await fixture();
    const other = adapter();
    await other.getNode(projectId, 'alias');
    const [enqueue, archive] = await Promise.allSettled([
      other.putOutboxRecord(projectId, queued()),
      vfs.archiveEmptyMetadataAlias(projectId, request),
    ]);
    expect(enqueue.status).toBe('fulfilled');
    expect(archive.status).toBe('rejected');
    expect(await marker(vfs)).toBeUndefined();
    expect(await vfs.listOutboxRecords(projectId)).toEqual([queued()]);
  });

  it('retains late legacy writes and the raw send guard after archiving', async () => {
    const { vfs, request, conflict } = await fixture();
    await vfs.archiveEmptyMetadataAlias(projectId, request);
    const other = adapter();
    await other.writeFileAtomic(projectId, 'alias', { text: 'late legacy write' });
    await other.putOutboxRecord(projectId, queued());
    expect(await vfs.readFile(projectId, 'alias')).toEqual({ text: 'late legacy write' });
    expect(await vfs.getWorkspaceConflict(projectId, conflict.id)).toEqual(conflict);
    expect(await marker(vfs)).toBeDefined();
    await expect(
      vfs.archiveEmptyMetadataAlias(projectId, { ...request, expectedLocalRevision: undefined }),
    ).rejects.toThrow('仍有正文');
  });

  it('keeps scoped workspaces independent', async () => {
    const { vfs, request } = await fixture('tenant:first');
    await vfs.archiveEmptyMetadataAlias(projectId, request);
    const second = adapter('tenant:second');
    expect(await marker(second)).toBeUndefined();
    expect(await second.listWorkspaceConflicts(projectId)).toEqual([]);
  });
});
