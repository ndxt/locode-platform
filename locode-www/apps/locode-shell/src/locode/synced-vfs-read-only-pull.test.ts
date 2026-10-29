import { IndexedDBFileSystemAdapter, type WorkspaceOutboxRecord } from '@shenbi/editor-core';
import * as bridge from '@local/claude-code-agent-locode-bridge';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocodeApiClient, LocodeRequestOptions } from './client';
import { disposeLocodeDraftLinkStore } from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type {
  WorkspaceSyncCommitCommand,
  WorkspaceSyncManifestNode,
} from './workspace-sync-protocol';

describe('read-only workspace pull', () => {
  const adapters: LocodeSyncedVfsAdapter[] = [];
  const stores: IndexedDBFileSystemAdapter[] = [];

  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('navigator', { onLine: true });
    // IndexedDB continues using its native event queue; only background sync timers are controlled.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  afterEach(() => {
    for (const adapter of adapters.splice(0)) adapter.dispose();
    for (const store of stores.splice(0)) store.dispose();
    disposeLocodeDraftLinkStore();
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    { queueState: 'pending' as const, fullSnapshot: false },
    { queueState: 'failed' as const, fullSnapshot: false },
    { queueState: 'pending' as const, fullSnapshot: true },
    { queueState: 'failed' as const, fullSnapshot: true },
  ])(
    'imports a clean Markdown target without replaying an old $queueState API (snapshot=$fullSnapshot)',
    async ({ queueState, fullSnapshot }) => {
      const projectId = `read-only-${queueState}-${fullSnapshot}`;
      const oldApiId = 'old-bad-api';
      const requirementId = '0123456789abcdef0123456789abcdef';
      const source = '# Reviewed requirements\n\nREQ-001: retain the supplied business rule.\n';
      const oldApiNode: WorkspaceSyncManifestNode = {
        id: oldApiId,
        remoteId: oldApiId,
        type: 'file',
        docType: 'api',
        apiTaskType: 'G',
        name: 'old-bad-api',
        parentId: null,
        sortOrder: 1000,
        createdAt: 1,
        updatedAt: 1,
        nodeRevision: '1',
        contentRevision: '1',
      };
      const requirementNode: WorkspaceSyncManifestNode = {
        id: requirementId,
        remoteId: requirementId,
        type: 'file',

        docType: 'requirement',
        name: 'Reviewed requirements',
        parentId: null,
        sortOrder: 2000,
        createdAt: 2,
        updatedAt: 2,
        nodeRevision: '2',
        contentRevision: '2',
      };
      let remoteRevision = '1';
      const request = vi.fn(async (path: string, options?: LocodeRequestOptions) => {
        if (path.endsWith('/snapshot')) {
          return {
            generation: '0',
            projectRevision: '0',
            applicationId: projectId,
            mode: 'v2',
            revision: remoteRevision,
            minRetainedRevision: '1',
            fileTree: {
              version: 1,
              applicationId: projectId,
              nodes: remoteRevision === '1' ? [oldApiNode] : [oldApiNode, requirementNode],
              tombstones: [],
            },
            workspaceSync: {
              protocolVersion: 2,
              mode: 'v2',
              revision: remoteRevision,
              minRetainedRevision: '1',
            },
          };
        }
        if (path.endsWith('/changes')) {
          return {
            generation: '0',
            projectRevision: '0',
            applicationId: projectId,
            mode: 'v2',
            revision: remoteRevision,
            minRetainedRevision: '1',
            resetRequired: false,
            changes:
              remoteRevision === '2' && options?.query?.sinceRevision === '1'
                ? [
                    {
                      revision: '2',
                      operationId: 'independent-requirement-save',
                      touchedNodeIds: [requirementId],
                      nodes: [requirementNode],
                      deletedNodeIds: [],
                      operations: [
                        { kind: 'upsert', nodeId: requirementId, docType: 'requirement' },
                      ],
                    },
                  ]
                : [],
          };
        }
        if (path.endsWith('/contents:batch')) {
          const items = options?.body as Array<{ remoteId: string; docType: string }>;
          // A read of the old API would hit this failure instead of receiving a usable codec fixture.
          if (
            items.some((item) => item.remoteId !== requirementId || item.docType !== 'requirement')
          ) {
            throw new Error('Unrelated API content must remain untouched');
          }
          return {
            applicationId: projectId,
            revision: '2',
            items: items.map((item) => ({
              ...item,
              status: 'ok',
              nodeId: requirementId,
              nodeRevision: '2',
              contentRevision: '2',
              draft: {
                docId: requirementId,
                applicationId: projectId,
                docType: 'requirement',
                docContent: source,
              },
            })),
          };
        }
        throw new Error(`Unexpected mutation or recovery request: ${path}`);
      });
      const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
      stores.push(baseVfs);
      const adapter = new LocodeSyncedVfsAdapter({
        applicationId: projectId,
        baseVfs,
        client: { request } as unknown as LocodeApiClient,
        scopeKey: projectId,
      });
      adapters.push(adapter);
      await adapter.initialize(projectId);
      await adapter.getSyncSummary(projectId);
      // Bootstrap is allowed to run its own empty outbox. Settle that activity before the test window.
      await adapter.flushPendingChanges(projectId);
      expect(request.mock.calls.some(([path]) => path.endsWith('/snapshot'))).toBe(true);
      vi.clearAllTimers();

      const oldApiContent = {
        id: oldApiId,
        name: 'Unreviewed legacy draft',
        type: 'api-gateway',
        nodes: [{ id: 'legacy-query', type: 'queryRequest', props: { unresolved: true } }],
        edges: [],
      };
      await baseVfs.writeRemoteFileAtomic(
        projectId,
        oldApiId,
        oldApiContent,
        (await baseVfs.getFileSyncState(projectId, oldApiId))!,
        '0',
      );
      await baseVfs.writeFileAtomic(projectId, oldApiId, oldApiContent);
      const oldApiState = {
        ...(await baseVfs.getFileSyncState(projectId, oldApiId))!,
        status: queueState === 'failed' ? ('error' as const) : ('pending' as const),
        lastError: 'Preserved unresolved legacy draft',
      };
      await baseVfs.putFileSyncState(projectId, oldApiState);
      const command: WorkspaceSyncCommitCommand = {
        operationId: 'original-legacy-operation',
        transactionId: 'original-legacy-transaction',
        clientId: 'original-editor',
        baseRevision: '1',
        expectedGeneration: '0',
        operations: [
          {
            kind: 'upsert',
            nodeId: oldApiId,
            remoteId: oldApiId,
            docType: 'api',
            expectedNodeRevision: '1',
            expectedContentRevision: '1',
            node: oldApiNode,
            draft: { optApiId: oldApiId, dataOptDescJson: oldApiContent },
            publish: false,
          },
        ],
      };
      const oldQueue: WorkspaceOutboxRecord = {
        id: command.operationId,
        projectId,
        transactionId: command.transactionId,
        aggregateIds: [oldApiId],
        state: queueState,
        expectedGeneration: '0',
        payload: command,
        localRevisions: { [oldApiId]: oldApiState.localRevision },
        attempts: queueState === 'failed' ? 1 : 0,
        nextAttemptAt: 0,
        createdAt: 1,
        updatedAt: 1,
        ...(queueState === 'failed'
          ? {
              lastError: 'Native validation rejected the original draft',
              blockedCode: 'INVALID_API',
            }
          : {}),
      };
      await baseVfs.putOutboxRecord(projectId, oldQueue);
      const oldContentBefore = await baseVfs.readFile(projectId, oldApiId);
      const oldStateBefore = await baseVfs.getFileSyncState(projectId, oldApiId);
      const queueBefore = await baseVfs.listOutboxRecords(projectId);
      request.mockClear();
      const readFile = vi.spyOn(baseVfs, 'readFile');
      const encodeApi = vi.spyOn(bridge, 'gatewayDocumentToDraftFields');
      const reconcile = vi.spyOn(adapter, 'reconcileRemoteCopies');
      remoteRevision = '2';

      const summary = await adapter.requestRemotePull(projectId, {
        fresh: true,
        fullSnapshot,
        readOnly: true,
      });
      expect(summary.revision).toBe('2');
      expect(await adapter.readFile(projectId, requirementId)).toBe(source);
      expect(await baseVfs.getFileSyncState(projectId, requirementId)).toMatchObject({
        status: 'clean',
        remoteContentRevision: '2',
      });
      expect(readFile.mock.calls.some(([, fileId]) => fileId === oldApiId)).toBe(false);
      expect(encodeApi).not.toHaveBeenCalled();
      expect(reconcile).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
      await vi.runOnlyPendingTimersAsync();
      const observedPaths = request.mock.calls.map(([path]) => path);
      expect(observedPaths).toEqual([
        `/app/workspace/${projectId}/${fullSnapshot ? 'snapshot' : 'changes'}`,
        `/app/workspace/${projectId}/contents:batch`,
      ]);
      expect(request.mock.calls[1]?.[1]?.body).toEqual([
        { remoteId: requirementId, docType: 'requirement', contentRevision: '2' },
      ]);
      expect(await baseVfs.getFileSyncState(projectId, oldApiId)).toEqual(oldStateBefore);
      expect(await baseVfs.listOutboxRecords(projectId)).toEqual(queueBefore);
      expect(await baseVfs.readFile(projectId, oldApiId)).toEqual(oldContentBefore);
    },
  );

  it.each([false, true])(
    'rejects a read-only pull before initialization without bootstrap or send (snapshot=%s)',
    async (fullSnapshot) => {
      const projectId = `uninitialized-read-only-${fullSnapshot}`;
      const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
      stores.push(baseVfs);
      const initialize = vi.spyOn(baseVfs, 'initialize');
      const request = vi.fn(async () => {
        throw new Error('A read-only request must not bootstrap native synchronization');
      });
      const adapter = new LocodeSyncedVfsAdapter({
        applicationId: projectId,
        baseVfs,
        client: { request } as unknown as LocodeApiClient,
        scopeKey: projectId,
      });
      adapters.push(adapter);

      await expect(
        adapter.requestRemotePull(projectId, { fresh: true, fullSnapshot, readOnly: true }),
      ).rejects.toMatchObject({ code: 'WORKSPACE_SYNC_NOT_READY' });
      await vi.runOnlyPendingTimersAsync();
      expect(initialize).not.toHaveBeenCalled();
      expect(request).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    },
  );
});
