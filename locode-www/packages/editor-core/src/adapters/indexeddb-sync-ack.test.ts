import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';
import type { WorkspaceConflictRecord, WorkspaceOutboxRecord } from '../workspace-sync';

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
  it.each(['native-sales', ''])(
    'projects confirmed native module %j without editing the document body',
    async (moduleId) => {
      const vfs = new IndexedDBFileSystemAdapter();
      const content = { 'x-ontology-group': 'sales', objects: [] };
      await vfs.createFile('ack', null, 'Group', 'ontology', content, { id: 'api' });
      await vfs.putFileSyncState('ack', {
        fileId: 'api',
        status: 'pending',
        localRevision: 1,
        updatedAt: 1,
      });
      const before = await vfs.getSnapshot('ack');
      await vfs.acknowledgeWorkspaceCommit(
        'ack',
        record('current', 1),
        [{ fileId: 'api', nodeRevision: '2', contentRevision: '2' }],
        {},
        '2',
        { modules: { api: moduleId } },
      );
      expect(await vfs.getNode('ack', 'api')).toMatchObject({ remoteModuleId: moduleId });
      expect((await vfs.getSnapshot('ack')).version).not.toBe(before.version);
      expect(await vfs.readFile('ack', 'api')).toEqual(content);
    },
  );
  it.each(['snapshot', 'changes'])(
    'clears %s observations of the acknowledged version regardless of record ID',
    async (source) => {
      const vfs = new IndexedDBFileSystemAdapter();
      await vfs.initialize('ack');
      const observed: WorkspaceConflictRecord = {
        id: 'metadata-version:stable-observation',
        projectId: 'ack',
        fileId: 'api',
        operationId: `${source}:19`,
        remoteNodeRevision: '2',
        remoteContentRevision: '2',
        reason: 'metadata arrived before commit acknowledgment',
        createdAt: 1,
      };
      const preserved: WorkspaceConflictRecord[] = [
        { ...observed, id: 'metadata-version:newer', remoteContentRevision: '3' },
        { ...observed, id: 'metadata-version:older', remoteContentRevision: '1' },
        {
          ...observed,
          id: 'metadata-version:unknown',
          remoteNodeRevision: undefined,
          remoteContentRevision: undefined,
        },
        { ...observed, id: 'metadata-version:other-file', fileId: 'other' },
        { ...observed, id: 'metadata-version:other-identity', remoteFileId: 'alias' },
        { ...observed, id: 'metadata-path:stable-observation' },
        { ...observed, id: 'conflict:write', operationId: 'actual-write' },
        { ...observed, id: 'metadata-version:has-body', local: { saved: 'evidence' } },
      ];
      await vfs.putFileSyncState('ack', {
        fileId: 'api',
        status: 'pending',
        localRevision: 3,
        updatedAt: 1,
      });
      const legacy = {
        ...observed,
        id: 'metadata-version:18:api',
        operationId: `${source}:18`,
        remoteNodeRevision: undefined,
        remoteContentRevision: undefined,
      };
      for (const conflict of [observed, legacy, ...preserved])
        await vfs.putWorkspaceConflict('ack', conflict);
      await vfs.acknowledgeWorkspaceCommit(
        'ack',
        record('confirmed', 2),
        [{ fileId: 'api', nodeRevision: '2', contentRevision: '2' }],
        {},
        '18',
      );
      expect((await vfs.listWorkspaceConflicts('ack')).map((item) => item.id).sort()).toEqual(
        preserved.map((item) => item.id).sort(),
      );
      expect(
        (await vfs.listWorkspaceConflictMetadata('ack')).map((item) => item.id).sort(),
      ).toEqual(preserved.map((item) => item.id).sort());
      expect(await vfs.getFileSyncState('ack', 'api')).toMatchObject({
        localRevision: 3,
        status: 'pending',
      });
    },
  );

  it.each([false, true])(
    'preserves evidence for a stale receipt (structured observation: %s)',
    async (structured) => {
      const vfs = new IndexedDBFileSystemAdapter();
      await vfs.initialize('ack');
      await vfs.putFileSyncState('ack', {
        fileId: 'api',
        status: 'pending',
        localRevision: 3,
        remoteContentRevision: '5',
        updatedAt: 1,
      });
      const conflict: WorkspaceConflictRecord = {
        id: 'metadata-version:2:api',
        projectId: 'ack',
        fileId: 'api',
        operationId: 'changes:2',
        reason: 'retained observation',
        createdAt: 1,
        ...(structured
          ? {
              id: 'metadata-version:file:structured',
              operationId: 'metadata:2',
              remoteNodeRevision: '2',
              remoteContentRevision: '2',
              observation: {
                kind: 'version' as const,
                localRevision: 2,
                baseNodeRevision: '1',
                baseContentRevision: '1',
                localPath: '/API.api.json',
                remotePath: '/API.api.json',
                remoteId: 'api',
              },
            }
          : {}),
      };
      await vfs.putWorkspaceConflict('ack', conflict);
      await vfs.acknowledgeWorkspaceCommit(
        'ack',
        record('late', 2),
        [{ fileId: 'api', nodeRevision: '2', contentRevision: '2' }],
        {},
        '2',
      );
      expect(await vfs.listWorkspaceConflicts('ack')).toEqual([conflict]);
    },
  );

  it('atomically rejects stale or duplicate outbox payloads and permits a newer local revision', async () => {
    const vfs = new IndexedDBFileSystemAdapter();
    await vfs.initialize('ack');
    await vfs.putFileSyncState('ack', {
      fileId: 'api',
      status: 'pending',
      pendingChange: 'content',
      localRevision: 3,
      updatedAt: 1,
    });
    expect(await vfs.putOutboxRecordIfCurrent('ack', record('stale', 2))).toBe(false);
    expect(await vfs.listOutboxRecords('ack')).toEqual([]);
    expect(await vfs.listOutboxMetadata('ack')).toEqual([]);
    expect(await vfs.putOutboxRecordIfCurrent('ack', record('current', 3))).toBe(true);
    expect(await vfs.putOutboxRecordIfCurrent('ack', record('duplicate', 3))).toBe(false);
    expect(await vfs.putOutboxRecordIfCurrent('ack', record('current', 3))).toBe(false);
    await vfs.putFileSyncState('ack', {
      fileId: 'api',
      status: 'pending',
      pendingChange: 'content',
      localRevision: 4,
      updatedAt: 2,
    });
    expect(await vfs.putOutboxRecordIfCurrent('ack', record('newer', 4))).toBe(true);
    expect((await vfs.listOutboxRecords('ack')).map((item) => item.id)).toEqual([
      'current',
      'newer',
    ]);
    expect((await vfs.listOutboxMetadata('ack')).map((item) => item.id)).toEqual([
      'current',
      'newer',
    ]);
  });

  it('allows only one concurrent enqueue of the same local revision', async () => {
    const first = new IndexedDBFileSystemAdapter();
    const second = new IndexedDBFileSystemAdapter();
    await first.initialize('ack');
    await second.initialize('ack');
    await first.putFileSyncState('ack', {
      fileId: 'api',
      status: 'pending',
      pendingChange: 'metadata',
      localRevision: 3,
      updatedAt: 1,
    });
    const results = await Promise.all([
      first.putOutboxRecordIfCurrent('ack', record('first', 3)),
      second.putOutboxRecordIfCurrent('ack', record('second', 3)),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await first.listOutboxRecords('ack')).toHaveLength(1);
    expect(await first.listOutboxMetadata('ack')).toHaveLength(1);
  });

  it('rejects an aggregate enqueue when any revision is stale without partially writing it', async () => {
    const vfs = new IndexedDBFileSystemAdapter();
    await vfs.initialize('ack');
    await vfs.putFileSyncState('ack', {
      fileId: 'api',
      status: 'pending',
      localRevision: 3,
      updatedAt: 1,
    });
    await vfs.putFileSyncState('ack', {
      fileId: 'page',
      status: 'pending',
      localRevision: 5,
      updatedAt: 1,
    });
    const aggregate = {
      ...record('aggregate', 3),
      aggregateIds: ['api', 'page'],
      localRevisions: { api: 3, page: 4 },
    };
    expect(await vfs.putOutboxRecordIfCurrent('ack', aggregate)).toBe(false);
    expect(await vfs.listOutboxRecords('ack')).toEqual([]);
    expect(await vfs.listOutboxMetadata('ack')).toEqual([]);
  });

  it.each(['conflict', 'recovery', 'clean', 'metadata-only'] as const)(
    'does not enqueue protected or already confirmed %s states',
    async (status) => {
      const vfs = new IndexedDBFileSystemAdapter();
      await vfs.initialize('ack');
      await vfs.putFileSyncState('ack', { fileId: 'api', status, localRevision: 3, updatedAt: 1 });
      expect(await vfs.putOutboxRecordIfCurrent('ack', record('protected', 3))).toBe(false);
      expect(await vfs.listOutboxRecords('ack')).toEqual([]);
    },
  );

  it.each(['metadata', 'content'] as const)(
    'clears acknowledged %s dirtiness without clearing concurrent edits',
    async (pendingChange) => {
      const vfs = new IndexedDBFileSystemAdapter();
      await vfs.initialize('ack');
      await vfs.putFileSyncState('ack', {
        fileId: 'api',
        status: 'pending',
        pendingChange,
        localRevision: 3,
        updatedAt: 1,
      });
      await vfs.acknowledgeWorkspaceCommit(
        'ack',
        record('older', 2),
        [{ fileId: 'api', nodeRevision: '2' }],
        {},
        '2',
      );
      expect(await vfs.getFileSyncState('ack', 'api')).toMatchObject({
        status: 'pending',
        pendingChange,
        localRevision: 3,
        remoteNodeRevision: '2',
      });
      await vfs.acknowledgeWorkspaceCommit(
        'ack',
        record('current', 3),
        [{ fileId: 'api', nodeRevision: '3' }],
        {},
        '3',
      );
      const confirmed = await vfs.getFileSyncState('ack', 'api');
      expect(confirmed).toMatchObject({
        status: 'clean',
        localRevision: 3,
        remoteNodeRevision: '3',
      });
      expect(confirmed?.pendingChange).toBeUndefined();
    },
  );

  it('clears same-content dirtiness only for the matching local revision', async () => {
    const vfs = new IndexedDBFileSystemAdapter();
    await vfs.initialize('ack');
    await vfs.putFileSyncState('ack', {
      fileId: 'api',
      status: 'pending',
      pendingChange: 'content',
      localRevision: 3,
      updatedAt: 1,
    });
    await vfs.setFileSyncStatusIfRevision('ack', 'api', 2, 'clean');
    expect(await vfs.getFileSyncState('ack', 'api')).toMatchObject({
      status: 'pending',
      pendingChange: 'content',
      localRevision: 3,
    });
    await vfs.setFileSyncStatusIfRevision('ack', 'api', 3, 'clean');
    const confirmed = await vfs.getFileSyncState('ack', 'api');
    expect(confirmed).toMatchObject({ status: 'clean', localRevision: 3 });
    expect(confirmed?.pendingChange).toBeUndefined();
  });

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

  it.each(['conflict', 'recovery'] as const)(
    'preserves %s guards set without changing the local revision',
    async (status) => {
      const vfs = new IndexedDBFileSystemAdapter();
      await vfs.initialize('ack');
      await vfs.putFileSyncState('ack', {
        fileId: 'api',
        status,
        pendingChange: 'content',
        localRevision: 3,
        updatedAt: 1,
      });
      for (const next of ['clean', 'syncing', 'error'] as const) {
        await vfs.setFileSyncStatusIfRevision('ack', 'api', 3, next);
        expect(await vfs.getFileSyncState('ack', 'api')).toMatchObject({
          status,
          pendingChange: 'content',
          localRevision: 3,
        });
      }
    },
  );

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
