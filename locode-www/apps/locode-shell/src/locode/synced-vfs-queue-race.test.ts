import { IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocodeApiClient, LocodeRequestOptions } from './client';
import { disposeLocodeDraftLinkStore } from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type { WorkspaceSyncCommitCommand } from './workspace-sync-protocol';

describe('workspace recovery enqueue races', () => {
  let adapter: LocodeSyncedVfsAdapter | undefined;

  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('navigator', { onLine: false });
  });

  afterEach(() => {
    adapter?.dispose();
    disposeLocodeDraftLinkStore();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('does not append recovered old content after a newer foreground save reaches the outbox', async () => {
    const projectId = 'recovery-enqueue-race';
    const fileId = 'api-node';
    const commits: WorkspaceSyncCommitCommand[] = [];
    const request = vi.fn(async (path: string, options?: LocodeRequestOptions) => {
      if (path.endsWith('/snapshot')) {
        return {
          generation: '0',
          projectRevision: '0',
          applicationId: projectId,
          mode: 'v2',
          revision: '1',
          minRetainedRevision: '1',
          fileTree: {
            version: 1,
            applicationId: projectId,
            nodes: [
              {
                id: fileId,
                remoteId: 'remote-api',
                name: '接口',
                type: 'file',
                fileType: 'api',
                parentId: null,
                sortOrder: 1000,
                createdAt: 1,
                updatedAt: 1,
                nodeRevision: '1',
                contentRevision: '1',
              },
            ],
            tombstones: [],
          },
          workspaceSync: {
            protocolVersion: 2,
            mode: 'v2',
            revision: '1',
            minRetainedRevision: '1',
          },
        };
      }
      if (path.endsWith('/changes'))
        return {
          generation: '0',
          projectRevision: '0',
          mode: 'v2',
          revision: '1',
          changes: [],
          resetRequired: false,
        };
      if (path.endsWith('/commit')) {
        const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
        commits.push(command);
        return {
          generation: '0',
          projectRevision: '0',
          status: 'committed',
          applicationId: projectId,
          operationId: command.operationId,
          transactionId: command.transactionId,
          revision: '2',
          nodes: command.operations.map((operation) => ({
            ...operation.node,
            nodeRevision: '2',
            contentRevision: '2',
          })),
          deletedNodeIds: [],
        };
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
    adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs,
      client: { request } as unknown as LocodeApiClient,
      scopeKey: projectId,
    });
    await adapter.initialize(projectId);
    await adapter.captureReadyProjectGeneration(projectId);
    await adapter.getSyncSummary(projectId);
    await baseVfs.writeRemoteFileAtomic(
      projectId,
      fileId,
      { marker: 'original' },
      (await baseVfs.getFileSyncState(projectId, fileId))!,
      '0',
    );
    // Simulate a process stopping after durable content persistence but before enqueueing.
    await baseVfs.writeFileAtomic(projectId, fileId, { marker: 'interrupted older save' });
    const persist = baseVfs.putOutboxRecordIfCurrent.bind(baseVfs);
    let releaseRecovery!: () => void;
    const recoveryGate = new Promise<void>((resolve) => {
      releaseRecovery = resolve;
    });
    let reachedEnqueue!: () => void;
    const enqueueReached = new Promise<void>((resolve) => {
      reachedEnqueue = resolve;
    });
    let first = true;
    vi.spyOn(baseVfs, 'putOutboxRecordIfCurrent').mockImplementation(async (...args) => {
      if (first) {
        first = false;
        reachedEnqueue();
        await recoveryGate;
      }
      return persist(...args);
    });

    const recovery = adapter.move(projectId, fileId, null, null);
    await enqueueReached;
    try {
      await adapter.writeFile(projectId, fileId, { marker: 'latest foreground save' });
    } finally {
      releaseRecovery();
    }
    await recovery;

    const records = await baseVfs.listOutboxRecords(projectId);
    expect(records).toHaveLength(1);
    const command = records[0]!.payload as WorkspaceSyncCommitCommand;
    expect(command.operations[0]?.draft?.dataOptDescJson).toEqual({
      marker: 'latest foreground save',
    });
    expect(records[0]?.localRevisions[fileId]).toBe(
      (await baseVfs.getFileSyncState(projectId, fileId))?.localRevision,
    );
    vi.stubGlobal('navigator', { onLine: true });
    await adapter.flushPendingChanges(projectId);
    expect(commits).toHaveLength(1);
    expect(await baseVfs.getFileSyncState(projectId, fileId)).toMatchObject({ status: 'clean' });
    expect(await baseVfs.readFile(projectId, fileId)).toEqual({ marker: 'latest foreground save' });
  });
});
