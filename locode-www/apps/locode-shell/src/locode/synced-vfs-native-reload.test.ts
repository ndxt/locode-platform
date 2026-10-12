import {
  IndexedDBFileSystemAdapter,
  registerWorkspaceProtection,
  type WorkspaceOutboxRecord,
} from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocodeApiError, type LocodeApiClient, type LocodeRequestOptions } from './client';
import {
  disposeLocodeDraftLinkStore,
  loadLocodeDraftLink,
  type LocodeDraftLink,
} from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type {
  WorkspaceSyncCommitCommand,
  WorkspaceSyncContentsResponse,
  WorkspaceSyncManifestNode,
  WorkspaceSyncSnapshotResponse,
} from './workspace-sync-protocol';

describe('single-file clean native reload', () => {
  const adapters: LocodeSyncedVfsAdapter[] = [];
  const stores: IndexedDBFileSystemAdapter[] = [];
  const protections: Array<{ dispose(): void }> = [];
  let fixtureSequence = 0;

  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('navigator', { onLine: true });
    // Keep IndexedDB's real task queue; suppress only background synchronization timers.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  afterEach(() => {
    for (const protection of protections.splice(0)) protection.dispose();
    for (const adapter of adapters.splice(0)) adapter.dispose();
    for (const store of stores.splice(0)) store.dispose();
    disposeLocodeDraftLinkStore();
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function fixture(
    options: { cached?: boolean; unrelatedQueue?: 'pending' | 'failed' } = {},
  ) {
    const projectId = `native-reload-${++fixtureSequence}`;
    // Exercise the real node/artifact identity distinction, rather than equal-ID fixtures.
    const targetId = 'target-node';
    const remoteId = 'native-target-api';
    const unrelatedId = 'unrelated-node';
    const targetNode: WorkspaceSyncManifestNode = {
      id: targetId,
      remoteId,
      type: 'file',
      fileType: 'api',
      apiTaskType: 'G',
      name: 'Target API',
      parentId: null,
      sortOrder: 1000,
      createdAt: 1,
      updatedAt: 1,
      nodeRevision: '1',
      contentRevision: '1',
    };
    const unrelatedNode: WorkspaceSyncManifestNode = {
      ...targetNode,
      id: unrelatedId,
      remoteId: 'unrelated-native-api',
      name: 'Unrelated API',
      sortOrder: 2000,
    };
    const cachedBody = {
      id: remoteId,
      name: 'Target API',
      type: 'api-gateway',
      nodes: [],
      edges: [],
      tests: [],
      retained: { owner: 'original', expression: '${input.id}' },
    };
    const tests = ['list', 'create'].map((operation) => ({
      caseId: `case-${operation}`,
      targetFileId: targetId,
      targetFileType: 'api',
      applicationId: projectId,
      name: operation === 'list' ? 'List' : 'Create',
      enabled: true,
      source: 'manual',
      tags: [],
      content: { kind: 'api-static', checks: ['graph'] },
      lastRun: { status: 'passed', duration: 1, logs: [], assertionResults: [], requestLogs: [] },
    }));
    const nativeBody = { ...cachedBody, tests };
    let testWindow = false;
    let snapshotCount = 0;
    const controls: {
      snapshot?: (value: WorkspaceSyncSnapshotResponse, ordinal: number) => void | Promise<void>;
      contents?: (value: WorkspaceSyncContentsResponse) => void | Promise<void>;
    } = {};
    const request = vi.fn(async (path: string, requestOptions?: LocodeRequestOptions) => {
      if (path.endsWith('/snapshot')) {
        const revision = testWindow ? '2' : '1';
        const value: WorkspaceSyncSnapshotResponse = {
          applicationId: projectId,
          generation: '0',
          projectRevision: '0',
          mode: 'v2',
          revision,
          minRetainedRevision: '1',
          fileTree: {
            version: 1,
            applicationId: projectId,
            updatedAt: '2026-10-13T00:00:00.000Z',
            nodes: [
              { ...targetNode, nodeRevision: revision, contentRevision: revision },
              { ...unrelatedNode },
            ],
            tombstones: [],
          },
          workspaceSync: { protocolVersion: 2, mode: 'v2', revision, minRetainedRevision: '1' },
        };
        if (testWindow) await controls.snapshot?.(value, ++snapshotCount);
        return value;
      }
      if (!testWindow && path.endsWith('/changes')) {
        return {
          applicationId: projectId,
          generation: '0',
          projectRevision: '0',
          mode: 'v2',
          revision: '1',
          minRetainedRevision: '1',
          resetRequired: false,
          changes: [],
        };
      }
      if (testWindow && path.endsWith('/contents:batch')) {
        expect(requestOptions?.method).toBe('POST');
        expect(requestOptions?.body).toEqual([{ remoteId, fileType: 'api', contentRevision: '2' }]);
        const value: WorkspaceSyncContentsResponse = {
          applicationId: projectId,
          revision: '2',
          items: [
            {
              remoteId,
              fileType: 'api',
              nodeId: targetId,
              nodeRevision: '2',
              contentRevision: '2',
              status: 'ok',
              draft: {
                optApiId: remoteId,
                applicationId: projectId,
                optName: 'Target API',
                moduleId: 'real-module',
                taskType: 'G',
                schemaProps: { gatewayEditorDocument: structuredClone(nativeBody) },
                dataOptDescJson: { nodes: [], edges: [] },
              },
            },
          ],
        };
        await controls.contents?.(value);
        return value;
      }
      throw new Error(`Unexpected mutation, unrelated read, or global recovery: ${path}`);
    });
    const base = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs: base,
      client: { request } as unknown as LocodeApiClient,
      scopeKey: projectId,
    });
    adapters.push(adapter);
    stores.push(base);
    await adapter.initialize(projectId);
    await adapter.getSyncSummary(projectId);
    // Settle bootstrap before introducing the preserved unrelated outbox and measuring reload.
    await adapter.flushPendingChanges(projectId);
    vi.clearAllTimers();
    if (options.cached !== false) {
      await base.writeRemoteFileAtomic(
        projectId,
        targetId,
        cachedBody,
        (await base.getFileSyncState(projectId, targetId))!,
      );
    }
    const unrelatedBody = { ...cachedBody, id: unrelatedNode.remoteId, marker: 'untouched' };
    await base.writeRemoteFileAtomic(
      projectId,
      unrelatedId,
      unrelatedBody,
      (await base.getFileSyncState(projectId, unrelatedId))!,
    );
    const makeQueue = async (
      fileId: string,
      state: WorkspaceOutboxRecord['state'],
    ): Promise<WorkspaceOutboxRecord> => {
      const node = fileId === targetId ? targetNode : unrelatedNode;
      const command: WorkspaceSyncCommitCommand = {
        operationId: `original-${fileId}-operation`,
        transactionId: `original-${fileId}-transaction`,
        clientId: 'original-client',
        baseRevision: '1',
        expectedGeneration: '0',
        operations: [
          {
            kind: 'upsert',
            nodeId: fileId,
            remoteId: node.remoteId,
            fileType: 'api',
            expectedNodeRevision: '1',
            expectedContentRevision: '1',
            node,
            draft: { optApiId: node.remoteId, applicationId: projectId, frozen: true },
            publish: false,
          },
        ],
      };
      return {
        id: command.operationId,
        projectId,
        transactionId: command.transactionId,
        aggregateIds: [fileId],
        state,
        expectedGeneration: '0',
        payload: command,
        localRevisions: {
          [fileId]: (await base.getFileSyncState(projectId, fileId))!.localRevision,
        },
        attempts: state === 'pending' ? 0 : 1,
        nextAttemptAt: 0,
        createdAt: 1,
        updatedAt: 1,
        ...(state === 'sending' ? { blockedCode: 'WORKSPACE_COMMIT_UNCERTAIN' } : {}),
        ...(state === 'failed' ? { lastError: 'Retain original rejection' } : {}),
      };
    };
    if (options.unrelatedQueue) {
      await base.writeFileAtomic(projectId, unrelatedId, unrelatedBody);
      if (options.unrelatedQueue === 'failed') {
        await base.putFileSyncState(projectId, {
          ...(await base.getFileSyncState(projectId, unrelatedId))!,
          status: 'error',
          lastError: 'Retain original rejection',
        });
      }
      await base.putOutboxRecord(projectId, await makeQueue(unrelatedId, options.unrelatedQueue));
    }
    const capture = async () => ({
      nodes: await base.listTree(projectId),
      states: await base.listFileSyncStates(projectId),
      targetBody: await base.readFile(projectId, targetId).catch(() => undefined),
      targetBase: await base.getWorkspaceMeta(projectId, `workspace-sync:base:${targetId}`),
      targetLink: await loadLocodeDraftLink(projectId, targetId, projectId),
      targetRepair: await base.getWorkspaceMeta(
        projectId,
        `workspace-sync:reload-link:${targetId}`,
      ),
      unrelatedBody: await base.readFile(projectId, unrelatedId),
      outbox: await base.listOutboxRecords(projectId),
      conflicts: await base.listWorkspaceConflicts(projectId),
      revision: await base.getWorkspaceMeta(projectId, 'workspace-sync:revision'),
      generation: await base.getWorkspaceMeta(projectId, 'workspace-sync:generation'),
    });
    const before = await capture();
    request.mockClear();
    testWindow = true;
    return {
      projectId,
      targetId,
      remoteId,
      unrelatedId,
      base,
      adapter,
      request,
      controls,
      nativeBody,
      tests,
      before,
      capture,
      makeQueue,
    };
  }

  it.each(['pending', 'failed'] as const)(
    'replaces cached zero cases with two native cases without touching unrelated %s work',
    async (unrelatedQueue) => {
      const f = await fixture({ unrelatedQueue });
      const returned = await f.adapter.reloadRemoteFile(f.projectId, f.targetId);
      expect(returned).toMatchObject(f.nativeBody);
      expect((returned as Record<string, unknown>).tests).toEqual(f.tests);
      expect(await f.base.readFile(f.projectId, f.targetId)).toEqual(returned);
      expect(
        await f.base.getWorkspaceMeta(f.projectId, `workspace-sync:base:${f.targetId}`),
      ).toEqual(returned);
      const state = await f.base.getFileSyncState(f.projectId, f.targetId);
      expect(state).toMatchObject({
        status: 'clean',
        remoteId: f.remoteId,
        remoteNodeRevision: '2',
        remoteContentRevision: '2',
        localRevision:
          f.before.states.find((item) => item.fileId === f.targetId)!.localRevision + 1,
      });
      // An editor holding the old zero-case body may no longer save over the new native body.
      await expect(
        f.base.writeFileAtomic(f.projectId, f.targetId, f.before.targetBody!, {
          expectedLocalRevision: f.before.states.find((item) => item.fileId === f.targetId)!
            .localRevision,
        }),
      ).rejects.toThrow();
      expect(await f.base.readFile(f.projectId, f.targetId)).toEqual(returned);
      const after = await f.capture();
      expect(after.outbox).toEqual(f.before.outbox);
      expect(after.conflicts).toEqual(f.before.conflicts);
      expect(after.unrelatedBody).toEqual(f.before.unrelatedBody);
      expect(after.nodes.find((item) => item.id === f.unrelatedId)).toEqual(
        f.before.nodes.find((item) => item.id === f.unrelatedId),
      );
      expect(after.states.find((item) => item.fileId === f.unrelatedId)).toEqual(
        f.before.states.find((item) => item.fileId === f.unrelatedId),
      );
      expect(after.revision).toEqual(f.before.revision);
      expect(after.generation).toEqual(f.before.generation);
      expect(f.request.mock.calls.map(([path]) => path)).toEqual([
        `/app/workspace/${f.projectId}/snapshot`,
        `/app/workspace/${f.projectId}/contents:batch`,
        `/app/workspace/${f.projectId}/snapshot`,
      ]);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('loads an uncached metadata-only target and installs the same body and CAS base', async () => {
    const f = await fixture({ cached: false });
    expect(f.before.targetBody).toBeUndefined();
    expect(f.before.states.find((state) => state.fileId === f.targetId)?.status).toBe(
      'metadata-only',
    );
    const returned = await f.adapter.reloadRemoteFile(f.projectId, f.targetId);
    expect(returned).toMatchObject(f.nativeBody);
    expect(await f.base.readFile(f.projectId, f.targetId)).toEqual(returned);
    expect(await f.base.getWorkspaceMeta(f.projectId, `workspace-sync:base:${f.targetId}`)).toEqual(
      returned,
    );
    expect(await f.base.getFileSyncState(f.projectId, f.targetId)).toMatchObject({
      status: 'clean',
      remoteContentRevision: '2',
      remoteNodeRevision: '2',
      localRevision: 1,
    });
  });

  it('retains the atomically adopted body and repair marker on link failure, then retries only that file', async () => {
    const f = await fixture({ unrelatedQueue: 'failed' });
    const internal = f.adapter as unknown as {
      saveDraftLink(link: LocodeDraftLink): Promise<void>;
    };
    const saveLink = vi
      .spyOn(internal, 'saveDraftLink')
      .mockRejectedValueOnce(new Error('IndexedDB draft-link store failed'));
    const repairKey = `workspace-sync:reload-link:${f.targetId}`;

    await expect(f.adapter.reloadRemoteFile(f.projectId, f.targetId)).rejects.toMatchObject({
      code: 'WORKSPACE_RELOAD_LINK_UPDATE_FAILED',
      bodyReloaded: true,
      fileId: f.targetId,
    });
    const adopted = await f.base.readFile(f.projectId, f.targetId);
    const adoptedState = (await f.base.getFileSyncState(f.projectId, f.targetId))!;
    expect(adopted).toMatchObject(f.nativeBody);
    expect(await f.base.getWorkspaceMeta(f.projectId, `workspace-sync:base:${f.targetId}`)).toEqual(
      adopted,
    );
    expect(adoptedState).toMatchObject({
      status: 'clean',
      remoteNodeRevision: '2',
      remoteContentRevision: '2',
      localRevision:
        f.before.states.find((state) => state.fileId === f.targetId)!.localRevision + 1,
    });
    expect(await loadLocodeDraftLink(f.projectId, f.targetId, f.projectId)).toEqual(
      f.before.targetLink,
    );
    const repair = await f.base.getWorkspaceMeta<{ status: string; link: LocodeDraftLink }>(
      f.projectId,
      repairKey,
    );
    expect(repair).toMatchObject({
      status: 'pending',
      link: {
        projectId: f.projectId,
        fileId: f.targetId,
        fileType: 'api',
        remoteId: f.remoteId,
        syncStatus: 'synced',
        lastSyncedDigest: adoptedState.lastSyncedDigest,
      },
    });
    expect(saveLink).toHaveBeenCalledTimes(1);
    const pendingRepairState = await f.capture();
    await expect(f.adapter.writeFile(f.projectId, f.targetId, adopted)).rejects.toMatchObject({
      code: 'WORKSPACE_RELOAD_LINK_UPDATE_FAILED',
    });
    expect(await f.capture()).toEqual(pendingRepairState);
    saveLink.mockRestore();

    const retried = await f.adapter.reloadRemoteFile(f.projectId, f.targetId);
    expect(retried).toEqual(adopted);
    expect(await f.base.readFile(f.projectId, f.targetId)).toEqual(retried);
    expect(await f.base.getWorkspaceMeta(f.projectId, `workspace-sync:base:${f.targetId}`)).toEqual(
      retried,
    );
    expect(await f.base.getFileSyncState(f.projectId, f.targetId)).toMatchObject({
      status: 'clean',
      remoteNodeRevision: '2',
      remoteContentRevision: '2',
      localRevision: adoptedState.localRevision + 1,
    });
    expect(await f.base.getWorkspaceMeta(f.projectId, repairKey)).toBeNull();
    expect(await loadLocodeDraftLink(f.projectId, f.targetId, f.projectId)).toMatchObject({
      projectId: f.projectId,
      fileId: f.targetId,
      remoteId: f.remoteId,
      syncStatus: 'synced',
      lastSyncedDigest: adoptedState.lastSyncedDigest,
    });
    const after = await f.capture();
    expect(after.unrelatedBody).toEqual(f.before.unrelatedBody);
    expect(after.states.find((state) => state.fileId === f.unrelatedId)).toEqual(
      f.before.states.find((state) => state.fileId === f.unrelatedId),
    );
    expect(after.nodes.find((node) => node.id === f.unrelatedId)).toEqual(
      f.before.nodes.find((node) => node.id === f.unrelatedId),
    );
    expect(after.outbox).toEqual(f.before.outbox);
    expect(after.conflicts).toEqual(f.before.conflicts);
    expect(after.revision).toEqual(f.before.revision);
    expect(after.generation).toEqual(f.before.generation);
    const oneRead = [
      `/app/workspace/${f.projectId}/snapshot`,
      `/app/workspace/${f.projectId}/contents:batch`,
      `/app/workspace/${f.projectId}/snapshot`,
    ];
    expect(f.request.mock.calls.map(([path]) => path)).toEqual([...oneRead, ...oneRead]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['pending', 'syncing', 'conflict', 'recovery'] as const)(
    'preserves a protected target in %s state without a native request',
    async (status) => {
      const f = await fixture();
      await f.base.putFileSyncState(f.projectId, {
        ...(await f.base.getFileSyncState(f.projectId, f.targetId))!,
        status,
      });
      const expected = await f.capture();
      await expect(f.adapter.reloadRemoteFile(f.projectId, f.targetId)).rejects.toThrow();
      expect(await f.capture()).toEqual(expected);
      expect(f.request).not.toHaveBeenCalled();
    },
  );

  it.each(['pending', 'sending'] as const)(
    'retains a clean target with an original %s operation, including an uncertain receipt',
    async (state) => {
      const f = await fixture();
      await f.base.putOutboxRecord(f.projectId, await f.makeQueue(f.targetId, state));
      const expected = await f.capture();
      await expect(f.adapter.reloadRemoteFile(f.projectId, f.targetId)).rejects.toThrow();
      expect(await f.capture()).toEqual(expected);
      expect(f.request).not.toHaveBeenCalled();
    },
  );

  it('rejects an unresolved target conflict even when its cached state is clean', async () => {
    const f = await fixture();
    await f.base.putWorkspaceConflict(f.projectId, {
      id: 'original-conflict',
      projectId: f.projectId,
      fileId: f.targetId,
      operationId: 'original-operation',
      reason: 'Original conflict',
      createdAt: 1,
      local: f.before.targetBody,
      remote: { marker: 'original-remote-observation' },
    });
    const expected = await f.capture();
    await expect(f.adapter.reloadRemoteFile(f.projectId, f.targetId)).rejects.toThrow();
    expect(await f.capture()).toEqual(expected);
    expect(f.request).not.toHaveBeenCalled();
  });

  it.each(['target', 'unknown'] as const)(
    'honors %s editor protection without reading or replacing its body',
    async (kind) => {
      const f = await fixture();
      protections.push(
        registerWorkspaceProtection(f.adapter.databaseDesignProtectionScope(f.projectId), () => ({
          [kind === 'target' ? f.targetId : '*']: 'Unsaved or unconfirmed editing session',
        })),
      );
      await expect(f.adapter.reloadRemoteFile(f.projectId, f.targetId)).rejects.toThrow();
      expect(await f.capture()).toEqual(f.before);
      expect(f.request).not.toHaveBeenCalled();
    },
  );

  it('rejects a delayed native response after a local write without partial baseline adoption', async () => {
    const f = await fixture();
    let expected: Awaited<ReturnType<typeof f.capture>> | undefined;
    f.controls.contents = async () => {
      await f.base.writeFileAtomic(f.projectId, f.targetId, {
        ...f.nativeBody,
        tests: [{ ...f.tests[0], caseId: 'new-local-case', name: 'Local editing wins' }],
        marker: 'typing-wins',
      });
      expected = await f.capture();
    };
    await expect(f.adapter.reloadRemoteFile(f.projectId, f.targetId)).rejects.toMatchObject({
      code: 'WORKSPACE_RELOAD_LOCAL_CHANGED',
    });
    expect(expected).toBeDefined();
    expect(await f.capture()).toEqual(expected);
  });

  it('aborts every local write when the host guard changes after native loading', async () => {
    const f = await fixture();
    let nativeLoaded = false;
    f.controls.contents = () => {
      nativeLoaded = true;
    };
    await expect(
      f.adapter.reloadRemoteFile(f.projectId, f.targetId, {
        beforeApply: () => {
          if (nativeLoaded) throw new Error('Session changed during native read');
        },
      }),
    ).rejects.toThrow('Session changed during native read');
    expect(await f.capture()).toEqual(f.before);
  });

  it.each([
    'response-app',
    'native-app',
    'native-id',
    'node-id',
    'remote-id',
    'file-type',
    'missing-node-revision',
    'missing-content-revision',
    'not-found',
    'version-changed',
  ] as const)('rejects %s content evidence and keeps the complete local cache', async (fault) => {
    const f = await fixture();
    f.controls.contents = (response) => {
      const item = response.items[0]!;
      switch (fault) {
        case 'response-app':
          response.applicationId = 'foreign-app';
          break;
        case 'native-app':
          item.draft!.applicationId = 'foreign-app';
          break;
        case 'native-id':
          item.draft!.optApiId = 'foreign-api';
          break;
        case 'node-id':
          item.nodeId = 'foreign-node';
          break;
        case 'remote-id':
          item.remoteId = 'foreign-api';
          break;
        case 'file-type':
          item.fileType = 'page';
          break;
        case 'missing-node-revision':
          delete item.nodeRevision;
          break;
        case 'missing-content-revision':
          delete item.contentRevision;
          break;
        case 'not-found':
          item.status = 'not_found';
          delete item.draft;
          break;
        case 'version-changed':
          item.status = 'version_changed';
          delete item.draft;
          break;
      }
    };
    await expect(f.adapter.reloadRemoteFile(f.projectId, f.targetId)).rejects.toThrow();
    expect(await f.capture()).toEqual(f.before);
    expect(f.request.mock.calls.map(([path]) => path)).toEqual([
      `/app/workspace/${f.projectId}/snapshot`,
      `/app/workspace/${f.projectId}/contents:batch`,
    ]);
  });

  it.each([403, 500])(
    'keeps cached cases on native HTTP %s without fallback or retry',
    async (status) => {
      const f = await fixture();
      f.controls.contents = () => {
        throw new LocodeApiError('Native read rejected', status);
      };
      await expect(f.adapter.reloadRemoteFile(f.projectId, f.targetId)).rejects.toMatchObject({
        httpStatus: status,
      });
      expect(await f.capture()).toEqual(f.before);
      expect(f.request).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each(['name', 'parent', 'sort', 'doc-type'] as const)(
    'requires workspace refresh for changed native %s metadata without adopting other files',
    async (fault) => {
      const f = await fixture();
      f.controls.snapshot = (snapshot) => {
        const target = snapshot.fileTree.nodes[0]!;
        if (fault === 'name') target.name = 'Renamed elsewhere';
        if (fault === 'parent') target.parentId = 'different-folder';
        if (fault === 'sort') target.sortOrder = 7000;
        if (fault === 'doc-type') target.docType = 'different-document-type';
      };
      await expect(f.adapter.reloadRemoteFile(f.projectId, f.targetId)).rejects.toThrow();
      expect(await f.capture()).toEqual(f.before);
      expect(f.request).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['generation', 'body-revision', 'metadata'] as const)(
    'rejects a native %s race discovered by the second snapshot',
    async (fault) => {
      const f = await fixture();
      f.controls.snapshot = (snapshot, ordinal) => {
        if (ordinal !== 2) return;
        if (fault === 'generation') snapshot.generation = '1';
        if (fault === 'body-revision') snapshot.fileTree.nodes[0]!.contentRevision = '3';
        if (fault === 'metadata') snapshot.fileTree.nodes[0]!.name = 'Renamed while loading';
      };
      await expect(f.adapter.reloadRemoteFile(f.projectId, f.targetId)).rejects.toThrow();
      expect(await f.capture()).toEqual(f.before);
      expect(f.request).toHaveBeenCalledTimes(3);
    },
  );

  it('rejects a durable generation race inside the local atomic adoption', async () => {
    const f = await fixture();
    let expected: Awaited<ReturnType<typeof f.capture>> | undefined;
    f.controls.snapshot = async (_snapshot, ordinal) => {
      if (ordinal !== 2) return;
      await f.base.putWorkspaceMeta(f.projectId, {
        key: 'workspace-sync:generation',
        value: '1',
        updatedAt: 1,
      });
      expected = await f.capture();
    };
    await expect(f.adapter.reloadRemoteFile(f.projectId, f.targetId)).rejects.toMatchObject({
      code: 'WORKSPACE_RELOAD_LOCAL_CHANGED',
    });
    expect(expected).toBeDefined();
    expect(await f.capture()).toEqual(expected);
  });

  it.each(['uncertain-operation', 'conflict'] as const)(
    'rejects a late %s inside atomic adoption despite the initial clean preflight',
    async (kind) => {
      const f = await fixture();
      let expected: Awaited<ReturnType<typeof f.capture>> | undefined;
      f.controls.snapshot = async (_snapshot, ordinal) => {
        if (ordinal !== 2) return;
        if (kind === 'uncertain-operation') {
          await f.base.putOutboxRecord(f.projectId, await f.makeQueue(f.targetId, 'sending'));
        } else {
          await f.base.putWorkspaceConflict(f.projectId, {
            id: 'late-target-conflict',
            projectId: f.projectId,
            fileId: f.targetId,
            operationId: 'late-operation',
            reason: 'Keep the late native observation',
            createdAt: 1,
            local: f.before.targetBody,
            remote: { marker: 'late-remote-observation' },
          });
        }
        expected = await f.capture();
      };
      await expect(f.adapter.reloadRemoteFile(f.projectId, f.targetId)).rejects.toMatchObject({
        code: 'WORKSPACE_RELOAD_LOCAL_CHANGED',
      });
      expect(expected).toBeDefined();
      expect(await f.capture()).toEqual(expected);
    },
  );
});
