import { IndexedDBFileSystemAdapter, type WorkspaceOutboxRecord } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { disposeLocodeDraftLinkStore } from './draft-link-store';
import type { LocodeApiClient, LocodeRequestOptions } from './client';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type { WorkspaceSyncManifestNode } from './workspace-sync-protocol';

describe('targeted remote-copy reconciliation', () => {
  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('navigator', { onLine: true });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  afterEach(() => {
    disposeLocodeDraftLinkStore();
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('reconciles only committed targets and leaves unrelated failed work untouched', async () => {
    const projectId = 'targeted-reconcile';
    const targetId = 'b15-requirements';
    const unrelatedId = 'legacy-api';
    const source = '# B15 requirements\n\nREQ-001: preserve the source.\n';
    const unrelated = {
      id: unrelatedId,
      remoteId: unrelatedId,
      type: 'file',
      fileType: 'api',
      apiTaskType: 'G',
      name: 'Legacy API',
      parentId: null,
      sortOrder: 1,
      createdAt: 1,
      updatedAt: 1,
      nodeRevision: '1',
      contentRevision: '1',
    } satisfies WorkspaceSyncManifestNode;
    const target: WorkspaceSyncManifestNode = {
      id: targetId,
      remoteId: targetId,
      type: 'file',
      fileType: 'md',
      docType: 'requirement',
      name: 'B15 requirements',
      parentId: null,
      sortOrder: 2,
      createdAt: 2,
      updatedAt: 2,
      nodeRevision: '2',
      contentRevision: '2',
    };
    let revision = '1';
    const requests: Array<{ path: string; body?: unknown }> = [];
    const request = vi.fn(async (path: string, options?: LocodeRequestOptions) => {
      requests.push({ path, body: options?.body });
      if (path.endsWith('/snapshot')) {
        return {
          applicationId: projectId,
          mode: 'v2',
          generation: '7',
          projectRevision: '0',
          revision,
          minRetainedRevision: '1',
          fileTree: {
            version: 1,
            applicationId: projectId,
            nodes: revision === '1' ? [unrelated] : [unrelated, target],
            tombstones: [],
          },
        };
      }
      if (path.endsWith('/changes')) {
        return {
          applicationId: projectId,
          mode: 'v2',
          generation: '7',
          projectRevision: '0',
          revision,
          minRetainedRevision: '1',
          resetRequired: false,
          changes: [],
        };
      }
      if (path.endsWith('/contents:batch')) {
        const items = options?.body as Array<{ remoteId: string; fileType: string }>;
        if (items.some((item) => item.remoteId !== targetId || item.fileType !== 'md'))
          throw new Error('Unselected remote content must not be read.');
        return {
          applicationId: projectId,
          revision: '2',
          items: items.map((item) => ({
            ...item,
            status: 'ok',
            nodeId: targetId,
            nodeRevision: '2',
            contentRevision: '2',
            draft: {
              docId: targetId,
              applicationId: projectId,
              docType: 'requirement',
              docContent: source,
            },
          })),
        };
      }
      throw new Error(`Unexpected write or unrelated request: ${path}`);
    });
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs,
      client: { request } as unknown as LocodeApiClient,
      scopeKey: projectId,
    });
    try {
      await adapter.initialize(projectId);
      await adapter.getSyncSummary(projectId);
      await adapter.flushPendingChanges(projectId);
      vi.clearAllTimers();

      await baseVfs.createFile(projectId, null, 'B15 requirements', 'md', source, {
        id: targetId,
        docType: 'requirement',
      });
      await baseVfs.putFileSyncState(projectId, {
        fileId: targetId,
        fileType: 'md',
        remoteId: targetId,
        status: 'pending',
        localRevision: 1,
        updatedAt: 2,
      });
      const targetCommand = {
        operationId: 'target-create',
        transactionId: 'target-create-transaction',
        clientId: 'editor',
        baseRevision: '1',
        expectedGeneration: '7',
        operations: [
          {
            kind: 'upsert',
            nodeId: targetId,
            remoteId: targetId,
            fileType: 'md',
            node: target,
            draft: {
              docId: targetId,
              applicationId: projectId,
              docType: 'requirement',
              docName: 'B15 requirements',
              docContent: source,
            },
            publish: false,
          },
        ],
      };
      const targetRecord: WorkspaceOutboxRecord = {
        id: 'target-create',
        projectId,
        transactionId: 'target-create-transaction',
        aggregateIds: [targetId],
        state: 'pending',
        expectedGeneration: '7',
        payload: targetCommand,
        localRevisions: { [targetId]: 1 },
        attempts: 0,
        nextAttemptAt: 0,
        createdAt: 2,
        updatedAt: 2,
      };
      const unrelatedRecord: WorkspaceOutboxRecord = {
        ...targetRecord,
        id: 'unrelated-failed',
        transactionId: 'unrelated-failed-transaction',
        aggregateIds: [unrelatedId],
        state: 'failed',
        payload: { ...targetCommand, operationId: 'unrelated-failed' },
        localRevisions: { [unrelatedId]: 9 },
        attempts: 1,
        createdAt: 1,
        updatedAt: 3,
        lastError: 'Preserve unrelated failed draft',
      };
      await baseVfs.putOutboxRecord(projectId, targetRecord);
      await baseVfs.putOutboxRecord(projectId, unrelatedRecord);

      revision = '2';
      request.mockClear();
      const reconciled = await adapter.reconcileRemoteCopies(projectId, [targetId]);

      expect(reconciled).toContain(targetId);
      expect(request.mock.calls.some(([path]) => path.endsWith('/commit'))).toBe(false);
      expect(
        request.mock.calls
          .filter(([path]) => path.endsWith('/contents:batch'))
          .map(([, options]) => options?.body),
      ).toEqual([[{ remoteId: targetId, fileType: 'md', contentRevision: '2' }]]);
      expect(await baseVfs.getFileSyncState(projectId, targetId)).toMatchObject({
        status: 'clean',
        remoteContentRevision: '2',
      });
      expect(await baseVfs.listOutboxRecords(projectId)).toEqual([unrelatedRecord]);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      adapter.dispose();
      baseVfs.dispose();
    }
  });
});
