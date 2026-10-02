import { IndexedDBFileSystemAdapter, type WorkspaceConflictRecord } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { disposeLocodeDraftLinkStore } from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import { groupMetadataConflicts, stableMetadataConflict } from './workspace-sync-conflicts';
import type { WorkspaceSyncSnapshotResponse, WorkspaceSyncChange } from './workspace-sync-protocol';

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('IDBRequest', IDBRequest);
});
afterEach(() => {
  disposeLocodeDraftLinkStore();
  vi.unstubAllGlobals();
});

it.each([
  ['snapshot', 'path'],
  ['snapshot', 'version'],
  ['changes', 'path'],
  ['changes', 'version'],
] as const)(
  '%s does not multiply %s conflicts when only workspace revisions advance',
  async (mode, kind) => {
    const projectId = `conflict-regression-${mode}-${kind}`;
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
    await baseVfs.createFile(
      projectId,
      null,
      'Example',
      'page',
      { id: 'local', marker: 'keep' },
      { id: 'local' },
    );
    if (kind === 'version')
      await baseVfs.putFileSyncState(projectId, {
        fileId: 'local',
        fileType: 'page',
        status: 'pending',
        localRevision: 1,
        remoteNodeRevision: '0',
        remoteContentRevision: '0',
        updatedAt: 1,
      });
    const request = vi.fn(async () => {
      throw new Error('Unexpected remote IO');
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs,
      scopeKey: projectId,
      client: { request } as never,
    });
    const internal = adapter as unknown as {
      applyWorkspaceSyncSnapshot(
        projectId: string,
        snapshot: WorkspaceSyncSnapshotResponse,
      ): Promise<boolean>;
      applyWorkspaceSyncChanges(
        projectId: string,
        changes: WorkspaceSyncChange[],
        expectedRevision: string,
        revision: string,
      ): Promise<boolean>;
    };
    const node = {
      id: kind === 'path' ? 'remote' : 'local',
      remoteId: 'draft',
      type: 'file' as const,
      fileType: 'page' as const,
      name: 'Example',
      parentId: null,
      createdAt: 1,
      updatedAt: 1,
      nodeRevision: '1',
      contentRevision: '1',
    };
    try {
      for (let rev = 1; rev <= 5; rev++) {
        const revision = String(rev);
        if (mode === 'snapshot') {
          await internal.applyWorkspaceSyncSnapshot(projectId, {
            generation: '0',
            projectRevision: '0',
            applicationId: projectId,
            mode: 'v2',
            revision,
            minRetainedRevision: '1',
            workspaceSync: { protocolVersion: 2, mode: 'v2', revision, minRetainedRevision: '1' },
            fileTree: {
              version: 1,
              applicationId: projectId,
              updatedAt: new Date(1).toISOString(),
              nodes: [node],
              tombstones: [],
            },
          });
        } else {
          await internal.applyWorkspaceSyncChanges(
            projectId,
            [
              {
                revision,
                operationId: `op${rev}`,
                touchedNodeIds: [node.id],
                nodes: [node],
                operations: [],
              },
            ],
            String(rev - 1),
            revision,
          );
        }
      }
      expect(await baseVfs.listWorkspaceConflicts(projectId)).toHaveLength(1);
      expect(await baseVfs.readFile(projectId, 'local')).toEqual({ id: 'local', marker: 'keep' });
      expect(request).not.toHaveBeenCalled();
    } finally {
      adapter.dispose();
    }
  },
);

function conflict(
  id: string,
  overrides: Partial<WorkspaceConflictRecord> = {},
): WorkspaceConflictRecord {
  return {
    id,
    projectId: 'p',
    fileId: 'local',
    remoteFileId: 'remote',
    operationId: 'snapshot:1',
    reason: 'path conflict',
    createdAt: 1,
    ...overrides,
  };
}

it('groups legacy metadata observations without mutating or deleting the raw records', () => {
  const records = [1, 2, 3].map((rev) =>
    conflict(`metadata-path:${rev}:remote`, { operationId: `snapshot:${rev}`, createdAt: rev }),
  );
  const before = structuredClone(records);
  const groups = groupMetadataConflicts(records);
  expect(groups).toHaveLength(1);
  expect(groups[0]!.records).toHaveLength(3);
  expect(groups[0]!.conflict.id).toBe('metadata-path:3:remote');
  expect(records).toEqual(before);
});

it('retains different identities, known versions, operation conflicts and content snapshots', () => {
  const records = [
    conflict('metadata-path:1:a', { remoteContentRevision: '1' }),
    conflict('metadata-path:2:a', { remoteContentRevision: '2' }),
    conflict('metadata-path:3:b', { remoteFileId: 'other' }),
    conflict('metadata-version:3:local'),
    conflict('conflict:op1', { operationId: 'op1' }),
    conflict('conflict:op2', { operationId: 'op2' }),
    conflict('metadata-path:4:a', { local: { marker: 'unique recovery body' } }),
  ];
  expect(groupMetadataConflicts(records)).toHaveLength(records.length);
  expect(stableMetadataConflict(records[0]!).id).not.toEqual(
    stableMetadataConflict(records[1]!).id,
  );
});
