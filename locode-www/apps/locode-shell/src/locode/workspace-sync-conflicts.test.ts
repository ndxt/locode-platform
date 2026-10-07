import { IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { disposeLocodeDraftLinkStore } from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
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
