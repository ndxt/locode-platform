import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';
import { groupWorkspaceConflicts } from '../workspace-conflicts';
import type { WorkspaceOutboxRecord, WorkspaceRemoteMetadataEntry } from '../workspace-sync';

const projectId = 'conflict-observations';
beforeEach(() => {
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => vi.unstubAllGlobals());

function remote(revision = '1', id = 'api'): WorkspaceRemoteMetadataEntry {
  return {
    node: {
      id,
      name: 'Example',
      path: '/Example.api.json',
      type: 'file',
      fileType: 'api',
      parentId: null,
      createdAt: 1,
      updatedAt: 1,
    },
    state: {
      fileId: id,
      remoteId: 'remote-api',
      fileType: 'api',
      status: 'clean',
      localRevision: 1,
      remoteNodeRevision: revision,
      remoteContentRevision: revision,
      updatedAt: 1,
    },
  };
}

async function fixture() {
  const vfs = new IndexedDBFileSystemAdapter();
  await vfs.applyRemoteMetadataSnapshot(projectId, [remote()], [], {
    revision: '1',
    projectVersion: { generation: '1', projectRevision: '1' },
  });
  await vfs.writeRemoteFileAtomic(
    projectId,
    'api',
    { value: 'base' },
    (await vfs.getFileSyncState(projectId, 'api'))!,
    '1',
  );
  await vfs.writeFileAtomic(projectId, 'api', { value: 'local' });
  return vfs;
}

describe('file-level conflict evidence', () => {
  it.each(['replace', 'merge'] as const)(
    'deduplicates unrelated workspace advances during %s pulls',
    async (mode) => {
      const vfs = await fixture();
      for (let revision = 2; revision <= 6; revision++) {
        await vfs.applyRemoteMetadataSnapshot(projectId, [remote('2')], [], {
          mode,
          revision: String(revision),
          recordConflicts: true,
        });
      }
      const conflicts = await vfs.listWorkspaceConflicts(projectId);
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0]).toMatchObject({
        local: { value: 'local' },
        base: { value: 'base' },
        remoteContentRevision: '2',
        observation: { kind: 'version', localRevision: 2, baseContentRevision: '1' },
      });
      expect(await vfs.readFile(projectId, 'api')).toEqual({ value: 'local' });
      expect(await vfs.getWorkspaceMeta(projectId, 'workspace-sync:revision')).toBe('6');
    },
  );

  it('preserves new local and remote versions while grouping their display by file', async () => {
    const vfs = await fixture();
    await vfs.applyRemoteMetadataSnapshot(projectId, [remote('2')], [], {
      revision: '2',
      recordConflicts: true,
    });
    await vfs.writeFileAtomic(projectId, 'api', { value: 'new local edit' });
    await vfs.applyRemoteMetadataSnapshot(projectId, [remote('2')], [], {
      revision: '3',
      recordConflicts: true,
    });
    await vfs.applyRemoteMetadataSnapshot(projectId, [remote('4')], [], {
      revision: '4',
      recordConflicts: true,
    });
    const conflicts = await vfs.listWorkspaceConflicts(projectId);
    expect(conflicts).toHaveLength(3);
    expect(conflicts.map((item) => item.local)).toEqual(
      expect.arrayContaining([{ value: 'local' }, { value: 'new local edit' }]),
    );
    expect(groupWorkspaceConflicts(conflicts)).toEqual([
      expect.objectContaining({
        relatedConflictIds: expect.arrayContaining(conflicts.map((item) => item.id)),
      }),
    ]);
    expect(await vfs.listWorkspaceConflicts(projectId)).toHaveLength(3);
  });

  it('deduplicates path collisions without overwriting either identity', async () => {
    const vfs = await fixture();
    for (let revision = 2; revision <= 6; revision++) {
      await vfs.applyRemoteMetadataSnapshot(projectId, [remote('2', 'other-node')], [], {
        revision: String(revision),
        recordConflicts: true,
      });
    }
    expect(await vfs.listWorkspaceConflicts(projectId)).toEqual([
      expect.objectContaining({
        fileId: 'api',
        remoteFileId: 'other-node',
        local: { value: 'local' },
      }),
    ]);
    expect(await vfs.getFileSyncState(projectId, 'api')).toMatchObject({ status: 'conflict' });
    expect(await vfs.getNode(projectId, 'other-node')).toBeUndefined();
  });

  it('clears only its own confirmed observation even when unrelated workspace revisions advanced', async () => {
    const vfs = await fixture();
    const acknowledged: WorkspaceOutboxRecord = {
      id: 'own-write',
      projectId,
      transactionId: 'own-write',
      aggregateIds: ['api'],
      state: 'sending',
      attempts: 1,
      localRevisions: { api: 2 },
      nextAttemptAt: 0,
      createdAt: 1,
      updatedAt: 1,
      payload: {
        operations: [
          {
            kind: 'upsert',
            nodeId: 'api',
            expectedNodeRevision: '1',
            expectedContentRevision: '1',
          },
        ],
      },
    };
    await vfs.putOutboxRecord(projectId, acknowledged);
    await vfs.applyRemoteMetadataSnapshot(projectId, [remote('2')], [], {
      revision: '8',
      recordConflicts: true,
    });
    await vfs.writeFileAtomic(projectId, 'api', { value: 'newer unsent edit' });
    await vfs.applyRemoteMetadataSnapshot(projectId, [remote('3')], [], {
      revision: '9',
      recordConflicts: true,
    });
    await vfs.acknowledgeWorkspaceCommit(
      projectId,
      acknowledged,
      [{ fileId: 'api', nodeRevision: '2', contentRevision: '2' }],
      { api: { value: 'local' } },
      '2',
    );
    expect(await vfs.listWorkspaceConflicts(projectId)).toEqual([
      expect.objectContaining({
        remoteContentRevision: '3',
        local: { value: 'newer unsent edit' },
      }),
    ]);
    expect(await vfs.getFileSyncState(projectId, 'api')).toMatchObject({
      status: 'pending',
      localRevision: 3,
      remoteContentRevision: '2',
    });
    expect(await vfs.readFile(projectId, 'api')).toEqual({ value: 'newer unsent edit' });
  });

  it('groups historical duplicate records without discarding their recovery evidence', async () => {
    const vfs = await fixture();
    for (let revision = 2; revision <= 6; revision++) {
      await vfs.putWorkspaceConflict(projectId, {
        id: `metadata-version:${revision}:api`,
        projectId,
        fileId: 'api',
        operationId: `metadata:${revision}`,
        createdAt: revision,
        reason: 'conflict',
        local: { revision },
      });
    }
    const display = groupWorkspaceConflicts(await vfs.listWorkspaceConflictMetadata(projectId));
    expect(display).toHaveLength(1);
    expect(display[0]?.relatedConflictIds).toHaveLength(5);
    expect(await vfs.listWorkspaceConflicts(projectId)).toHaveLength(5);
  });

  it('returns remote identity and revisions atomically with the file content', async () => {
    const vfs = await fixture();
    expect(await vfs.readFileVersioned(projectId, 'api')).toMatchObject({
      node: {
        id: 'api',
        remoteId: 'remote-api',
        remoteNodeRevision: '1',
        remoteContentRevision: '1',
        syncStatus: 'pending',
      },
      localRevision: 2,
      content: { value: 'local' },
    });
  });
});
