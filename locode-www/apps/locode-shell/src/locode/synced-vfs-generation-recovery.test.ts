import { IndexedDBFileSystemAdapter, type WorkspaceOutboxRecord } from '@shenbi/editor-core';
import * as editorCore from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocodeApiError, type LocodeApiClient, type LocodeRequestOptions } from './client';
import {
  disposeLocodeDraftLinkStore,
  saveLocodeDraftLink,
  loadLocodeDraftLink,
} from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type { WorkspaceSyncCommitCommand } from './workspace-sync-protocol';

describe('project generation recovery', () => {
  const disposables: Array<{ dispose(): void }> = [];
  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('navigator', { onLine: true });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    disposables.splice(0).forEach((item) => item.dispose());
    disposeLocodeDraftLinkStore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function fixture(
    fixtureOptions: {
      ordinaryBlock?: boolean;
      allowFreshCommit?: boolean;
      stalledBootstrap?: boolean;
      sendingCommit?: boolean;
      preparingDelete?: boolean;
      fileType?: 'md' | 'db' | 'ontology' | 'api';
      docType?: string;
      ontologyRevisions?: Record<string, number>;
    } = {},
  ) {
    const projectId = 'generation-recovery';
    const base = new IndexedDBFileSystemAdapter();
    disposables.push(base);
    await base.initialize(projectId);
    const fileType = fixtureOptions.fileType ?? 'md';
    await base.createFile(projectId, null, 'Local source', fileType, 'unsynchronized source', {
      id: 'local-copy',
      docType: fixtureOptions.docType ?? 'requirement',
    });
    await base.putFileSyncState(projectId, {
      fileId: 'local-copy',
      fileType,
      status: fixtureOptions.sendingCommit ? 'pending' : 'recovery',
      localRevision: 3,
      updatedAt: 1,
    });
    await base.putWorkspaceMeta(projectId, {
      key: 'workspace-sync:revision',
      value: '4',
      updatedAt: 1,
    });
    const record = {
      id: 'original-job',
      operationId: 'original-job',
      transactionId: 'original-transaction',
      projectId,
      aggregateIds: ['local-copy'],
      localRevisions: { 'local-copy': 3 },
      state: 'pending',
      attempts: 0,
      createdAt: 1,
      updatedAt: 1,
      nextAttemptAt: 0,
      payload: { operationId: 'original-job', baseRevision: '4', operations: [] },
    } as unknown as WorkspaceOutboxRecord;
    if (fixtureOptions.sendingCommit || fixtureOptions.preparingDelete) {
      record.expectedGeneration = '1';
      Object.assign(record.payload as Record<string, unknown>, { expectedGeneration: '1' });
      await base.putWorkspaceMeta(projectId, {
        key: 'workspace-sync:generation',
        value: '1',
        updatedAt: 1,
      });
    }
    if (fixtureOptions.sendingCommit) {
      Object.assign(record.payload as Record<string, unknown>, {
        transactionId: record.transactionId,
        clientId: 'original-client',
        operations: [
          {
            kind: 'upsert',
            nodeId: 'local-copy',
            remoteId: 'local-copy',
            fileType: 'md',
            node: await base.getNode(projectId, 'local-copy'),
            draft: {
              docId: 'local-copy',
              applicationId: projectId,
              docType: 'requirement',
              docContent: 'unsynchronized source',
            },
            publish: false,
          },
        ],
      });
    }
    if (fixtureOptions.preparingDelete) {
      record.state = 'preparing';
      record.aggregateIds = ['deleted-file'];
      record.localRevisions = { 'deleted-file': 0 };
      Object.assign(record.payload as Record<string, unknown>, {
        operations: [{ kind: 'delete', nodeId: 'deleted-file' }],
      });
    }
    await base.putOutboxRecord(projectId, record);
    if (fixtureOptions.ordinaryBlock) {
      await base.deleteOutboxRecord(projectId, record.id);
      await base.putWorkspaceMeta(projectId, {
        key: 'workspace-sync:generation',
        value: '1',
        updatedAt: 1,
      });
    }
    await saveLocodeDraftLink({
      projectId,
      fileId: 'remote-node',
      fileType: 'md',
      remoteId: 'remote-document',
      syncStatus: 'pending',
      visibility: 'recovery',
      orphanReason: 'old-recovery',
    });
    let generation = '1';
    let bootstrapSignal: AbortSignal | undefined;
    let releaseBootstrap: (() => void) | undefined;
    let markBootstrapStarted!: () => void;
    const bootstrapStarted = new Promise<void>((resolve) => {
      markBootstrapStarted = resolve;
    });
    let markCommitStarted!: () => void;
    const commitStarted = new Promise<void>((resolve) => {
      markCommitStarted = resolve;
    });
    let markPreparingRead!: () => void;
    const preparingReadStarted = new Promise<void>((resolve) => {
      markPreparingRead = resolve;
    });
    let releasePreparingRead!: () => void;
    const preparingReadGate = new Promise<void>((resolve) => {
      releasePreparingRead = resolve;
    });
    let commitSignal: AbortSignal | undefined;
    const request = vi.fn(async (path: string, options?: LocodeRequestOptions) => {
      if (path.startsWith(`/app/ontology/draft/revisions/${projectId}/`))
        return fixtureOptions.ontologyRevisions ?? {};
      if (path.endsWith('/snapshot')) {
        if (fixtureOptions.preparingDelete && !bootstrapSignal) bootstrapSignal = options?.signal;
        const response = {
          applicationId: projectId,
          mode: 'v2',
          generation,
          projectRevision: '9',
          revision: '8',
          minRetainedRevision: '1',
          fileTree: {
            version: 1,
            applicationId: projectId,
            updatedAt: '2026-10-23T00:00:00Z',
            tombstones: [],
            nodes: [
              {
                id: 'remote-node',
                remoteId: 'remote-document',
                type: 'file',
                fileType: 'md',
                docType: 'requirement',
                name: 'Current remote',
                parentId: null,
                createdAt: 1,
                updatedAt: 1,
                nodeRevision: '8',
                contentRevision: '8',
              },
            ],
          },
          workspaceSync: {
            protocolVersion: 2,
            mode: 'v2',
            revision: '8',
            minRetainedRevision: '1',
          },
        };
        if (fixtureOptions.stalledBootstrap && !releaseBootstrap) {
          bootstrapSignal = options?.signal;
          // Deliberately ignore AbortSignal to model a stalled ordinary client request.
          return new Promise<unknown>((resolve) => {
            releaseBootstrap = () => resolve(response);
            markBootstrapStarted();
          });
        }
        return response;
      }
      if (path.endsWith('/changes'))
        return {
          applicationId: projectId,
          mode: 'v2',
          generation,
          projectRevision: '9',
          revision: '8',
          minRetainedRevision: '1',
          resetRequired: false,
          changes: [],
        };
      if (path.endsWith('/contents:batch'))
        return {
          applicationId: projectId,
          revision: '8',
          items: [
            {
              remoteId: 'remote-document',
              nodeId: 'remote-node',
              fileType: 'md',
              status: 'ok',
              nodeRevision: '8',
              contentRevision: '8',
              draft: {
                docId: 'remote-document',
                applicationId: projectId,
                docType: 'requirement',
                docContent: 'current remote source',
              },
            },
          ],
        };
      if (
        path.endsWith('/commit') &&
        fixtureOptions.sendingCommit &&
        (options!.body as WorkspaceSyncCommitCommand).operationId === record.id
      ) {
        commitSignal = options?.signal;
        return new Promise<never>((_resolve, reject) => {
          commitSignal!.addEventListener('abort', () => reject(commitSignal!.reason), {
            once: true,
          });
          markCommitStarted();
        });
      }
      if (path.endsWith('/commit') && fixtureOptions.allowFreshCommit) {
        const command = options!.body as WorkspaceSyncCommitCommand;
        for (const operation of command.operations) {
          if (
            ['md', 'db', 'ontology', 'document'].includes(operation.fileType ?? '') &&
            (typeof operation.draft?.docId !== 'string' ||
              !operation.draft.docId ||
              operation.draft.docId.length > 32 ||
              operation.draft.docId !== operation.draft.docId.trim())
          )
            throw new LocodeApiError('Invalid native document identity', 611);
        }
        return {
          applicationId: projectId,
          generation,
          projectRevision: '9',
          status: 'committed',
          operationId: command.operationId,
          transactionId: command.transactionId,
          revision: '9',
          nodes: command.operations.map((operation) => ({
            ...operation.node,
            nodeRevision: '9',
            contentRevision: '9',
          })),
          deletedNodeIds: [],
        };
      }
      throw new Error(`Unexpected request: ${path} ${options?.method ?? 'GET'}`);
    });
    if (fixtureOptions.preparingDelete) {
      const getNode = base.getNode.bind(base);
      let paused = false;
      vi.spyOn(base, 'getNode').mockImplementation(async (...args) => {
        if (args[1] === 'deleted-file' && !paused) {
          paused = true;
          markPreparingRead();
          await preparingReadGate;
        }
        return getNode(...args);
      });
    }
    const create = () => {
      const adapter = new LocodeSyncedVfsAdapter({
        applicationId: projectId,
        baseVfs: base,
        client: { request } as unknown as LocodeApiClient,
      });
      disposables.unshift(adapter);
      return adapter;
    };
    const adapter = create();
    await adapter.initialize(projectId);
    if (fixtureOptions.preparingDelete) await preparingReadStarted;
    else if (fixtureOptions.stalledBootstrap) await bootstrapStarted;
    else await adapter.captureReadyProjectGeneration(projectId).catch(() => undefined);
    if (fixtureOptions.sendingCommit) await commitStarted;
    return {
      projectId,
      base,
      adapter,
      create,
      request,
      record,
      bootstrapSignal: () => bootstrapSignal,
      releaseBootstrap: () => releaseBootstrap?.(),
      releasePreparingRead,
      commitSignal: () => commitSignal,
      changeGeneration: () => {
        generation = '2';
      },
    };
  }

  it('retains original jobs, stored and unsaved copies, then loads the remote baseline in a fresh editor', async () => {
    const f = await fixture();
    await expect(f.adapter.captureReadyProjectGeneration(f.projectId)).rejects.toThrow(
      '原项目代数',
    );
    const backup = await f.adapter.recoverWorkspace(f.projectId, {
      source: 'remote',
      localContents: { 'local-copy': 'new unsaved source' },
    });
    expect(backup.outbox).toEqual([f.record]);
    expect(backup.generation).toBeUndefined();
    expect(backup.files.find((file) => file.fileId === 'local-copy')).toMatchObject({
      local: 'unsynchronized source',
      working: 'new unsaved source',
      state: { status: 'recovery', localRevision: 3 },
    });
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
    expect(await f.base.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBe('1');
    expect(await f.base.getNode(f.projectId, 'local-copy')).toBeUndefined();
    expect(() => f.adapter.captureProjectGeneration(f.projectId)).toThrow();
    f.adapter.dispose();
    const reopened = f.create();
    expect(await reopened.captureReadyProjectGeneration(f.projectId)).toBe('1');
    expect((await reopened.listTree(f.projectId)).some((node) => node.id === 'remote-node')).toBe(
      true,
    );
    expect(await loadLocodeDraftLink(f.projectId, 'remote-node')).toMatchObject({
      syncStatus: 'synced',
      remoteId: 'remote-document',
    });
    expect((await loadLocodeDraftLink(f.projectId, 'remote-node'))?.visibility).not.toBe(
      'recovery',
    );
    expect(
      await f.base.getWorkspaceMeta(f.projectId, 'workspace-sync:generation-recovery-links'),
    ).toBeNull();
    expect(await reopened.readFile(f.projectId, 'remote-node')).toBe('current remote source');
    expect(backup.draftLinks).toContainEqual(
      expect.objectContaining({ visibility: 'recovery', fileId: 'remote-node' }),
    );
    expect((await reopened.listSyncRecoveryBackups(f.projectId))[0]).toEqual(backup);
    expect(f.request.mock.calls.some(([path]) => path.endsWith('/commit'))).toBe(false);
  });

  it('does not change the cache when the host detects a changed working copy', async () => {
    const f = await fixture();
    await expect(
      f.adapter.recoverWorkspace(f.projectId, {
        source: 'remote',
        beforeApply: () => {
          throw new Error('Working copy changed');
        },
      }),
    ).rejects.toThrow('Working copy changed');
    expect(await f.base.readFile(f.projectId, 'local-copy')).toBe('unsynchronized source');
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([f.record]);
    expect(await f.base.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBeUndefined();
    expect(await f.adapter.listSyncRecoveryBackups(f.projectId)).toEqual([]);
  });

  it('rejects recovery for another project before reading or replacing its cache', async () => {
    const f = await fixture();
    f.request.mockClear();
    await expect(
      f.adapter.recoverWorkspace('other-project', { source: 'remote' }),
    ).rejects.toThrow();
    expect(f.request).not.toHaveBeenCalled();
    expect(await f.base.readFile(f.projectId, 'local-copy')).toBe('unsynchronized source');
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([f.record]);
  });

  it('rejects a final local state race without replacing the cache or archiving stale evidence', async () => {
    const f = await fixture();
    const apply = f.base.applyWorkspaceRecovery.bind(f.base);
    vi.spyOn(f.base, 'applyWorkspaceRecovery').mockImplementationOnce(
      async (projectId, request) => {
        await f.base.putFileSyncState(projectId, {
          fileId: 'new-dirty-file',
          status: 'recovery',
          localRevision: 1,
          updatedAt: 2,
        });
        return apply(projectId, request);
      },
    );
    await expect(
      f.adapter.recoverWorkspace(f.projectId, { source: 'remote' }),
    ).rejects.toMatchObject({
      code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
    });
    expect(await f.base.readFile(f.projectId, 'local-copy')).toBe('unsynchronized source');
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([f.record]);
    expect(await f.base.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBeUndefined();
    expect(await f.base.getFileSyncState(f.projectId, 'new-dirty-file')).toMatchObject({
      localRevision: 1,
    });
    expect(await f.adapter.listSyncRecoveryBackups(f.projectId)).toEqual([]);
  });

  it.each(['local', 'remote'] as const)(
    'recovers from %s independently of a stalled ordinary bootstrap and ignores its late response',
    async (source) => {
      const f = await fixture({ stalledBootstrap: true });
      f.request.mockClear();
      const backup = await f.adapter.recoverWorkspace(f.projectId, {
        source,
        fileIds: ['local-copy'],
        localContents: { 'local-copy': '' },
      });
      expect(f.bootstrapSignal()?.aborted).toBe(true);
      expect(f.request.mock.calls.map(([path]) => path.split('/').at(-1))).toEqual(['snapshot']);
      expect(backup.outbox).toEqual([f.record]);
      expect(backup.files.find((file) => file.fileId === 'local-copy')).toMatchObject({
        local: 'unsynchronized source',
        working: '',
      });
      const beforeLateResponse = (await f.base.getWorkspaceSnapshot(f.projectId)).nodes;
      if (source === 'local') {
        const copy = beforeLateResponse.find((node) => node.id !== 'remote-node')!;
        expect(copy.id).not.toBe('local-copy');
        expect(await f.base.readFile(f.projectId, copy.id)).toBe('');
      } else expect(beforeLateResponse.map((node) => node.id)).toEqual(['remote-node']);
      f.releaseBootstrap();
      await f.adapter.getSyncSummary(f.projectId);
      expect((await f.base.getWorkspaceSnapshot(f.projectId)).nodes).toEqual(beforeLateResponse);
      expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
      expect(await f.base.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBe('1');
      expect(() => f.adapter.captureProjectGeneration(f.projectId)).toThrow();
    },
  );

  it('interrupts an active HTTP send and archives its exact sending record with the working copy', async () => {
    const f = await fixture({ sendingCommit: true });
    const sending = (await f.base.listOutboxRecords(f.projectId)).find(
      (record) => record.id === f.record.id,
    )!;
    expect(sending.state).toBe('sending');
    expect(f.commitSignal()?.aborted).toBe(false);
    const backup = await f.adapter.recoverWorkspace(f.projectId, {
      source: 'local',
      fileIds: ['local-copy'],
      localContents: { 'local-copy': 'working during send' },
    });
    expect(f.commitSignal()?.aborted).toBe(true);
    expect(backup.outbox).toEqual([sending]);
    expect(backup.files.find((file) => file.fileId === 'local-copy')).toMatchObject({
      local: 'unsynchronized source',
      working: 'working during send',
      state: { status: 'syncing' },
    });
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
    const copy = (await f.base.listTree(f.projectId)).find((node) => node.id !== 'remote-node')!;
    expect(await f.base.readFile(f.projectId, copy.id)).toBe('working during send');
    expect(f.request.mock.calls.filter(([path]) => path.endsWith('/commit'))).toHaveLength(1);
  });

  it('cancels a paused bootstrap preparing check before it can requeue an archived original job', async () => {
    const f = await fixture({ preparingDelete: true });
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([f.record]);
    const queued = vi.spyOn(f.base, 'putOutboxRecord');
    const signal = f.bootstrapSignal()!;
    const cancelled = new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => resolve(), { once: true });
    });
    const recovery = f.adapter.recoverWorkspace(f.projectId, {
      source: 'remote',
      localContents: { 'local-copy': 'working before bootstrap cancellation' },
    });
    try {
      await cancelled;
    } finally {
      f.releasePreparingRead();
    }
    const backup = await recovery;
    expect(signal.aborted).toBe(true);
    expect(backup.outbox).toEqual([f.record]);
    expect(backup.files.find((file) => file.fileId === 'local-copy')).toMatchObject({
      local: 'unsynchronized source',
      working: 'working before bootstrap cancellation',
    });
    expect(backup.files).toContainEqual({ fileId: 'deleted-file' });
    expect(
      queued.mock.calls.some(
        ([, record]) => record.id === f.record.id && record.state === 'pending',
      ),
    ).toBe(false);
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
    f.adapter.dispose();
    f.request.mockClear();
    const reopened = f.create();
    await reopened.captureReadyProjectGeneration(f.projectId);
    await reopened.flushPendingChanges(f.projectId);
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
    expect(f.request.mock.calls.some(([path]) => path.endsWith('/commit'))).toBe(false);
    expect(
      (await reopened.listSyncRecoveryBackups(f.projectId)).find((item) => item.id === backup.id),
    ).toEqual(backup);
  });

  it('restarts ordinary bootstrap after recovery fails without waiting for its cancelled old request', async () => {
    const f = await fixture({ stalledBootstrap: true });
    f.request.mockClear();
    f.request.mockRejectedValueOnce(new Error('recovery snapshot unavailable'));
    await expect(f.adapter.recoverWorkspace(f.projectId, { source: 'remote' })).rejects.toThrow(
      'recovery snapshot unavailable',
    );
    try {
      await vi.waitFor(
        () => {
          expect(f.request.mock.calls.filter(([path]) => path.endsWith('/snapshot'))).toHaveLength(
            2,
          );
        },
        { timeout: 100, interval: 5 },
      );
      expect(f.bootstrapSignal()?.aborted).toBe(true);
      expect(await f.base.readFile(f.projectId, 'local-copy')).toBe('unsynchronized source');
      expect(await f.base.listOutboxRecords(f.projectId)).toEqual([f.record]);
      expect(await f.adapter.listSyncRecoveryBackups(f.projectId)).toEqual([]);
    } finally {
      f.releaseBootstrap();
    }
  });

  it('resumes an interrupted send with its original identity after recovery fails in a ready workspace', async () => {
    const f = await fixture({ sendingCommit: true });
    // The bootstrap also schedules a flush; let that timer join the active send so it
    // cannot accidentally provide the retry that a failed recovery must arrange.
    await vi.advanceTimersByTimeAsync(0);
    const sending = (await f.base.listOutboxRecords(f.projectId)).find(
      (record) => record.id === f.record.id,
    )!;
    let releaseRetry!: () => void;
    const retryResponse = new Promise<void>((resolve) => {
      releaseRetry = resolve;
    });
    const request = f.request.getMockImplementation()!;
    f.request.mockRejectedValueOnce(new Error('recovery snapshot unavailable'));
    f.request.mockImplementation(async (path, options) => {
      if (path.endsWith('/commit')) {
        const command = options!.body as WorkspaceSyncCommitCommand;
        await retryResponse;
        return {
          applicationId: f.projectId,
          generation: '1',
          projectRevision: '9',
          status: 'committed',
          operationId: command.operationId,
          transactionId: command.transactionId,
          revision: '9',
          nodes: [],
          deletedNodeIds: [],
        };
      }
      return request(path, options);
    });

    await expect(f.adapter.recoverWorkspace(f.projectId, { source: 'remote' })).rejects.toThrow(
      'recovery snapshot unavailable',
    );
    expect(f.commitSignal()?.aborted).toBe(true);
    expect(await f.base.readFile(f.projectId, 'local-copy')).toBe('unsynchronized source');
    expect(await f.adapter.listSyncRecoveryBackups(f.projectId)).toEqual([]);

    try {
      await vi.waitFor(
        () => {
          const commands = f.request.mock.calls
            .filter(([path]) => path.endsWith('/commit'))
            .map(([, options]) => options!.body as WorkspaceSyncCommitCommand);
          expect(commands).toEqual([sending.payload, sending.payload]);
        },
        { timeout: 100, interval: 5 },
      );
      expect(await f.base.listOutboxRecords(f.projectId)).toMatchObject([
        {
          id: sending.id,
          transactionId: sending.transactionId,
          aggregateIds: sending.aggregateIds,
          localRevisions: sending.localRevisions,
          expectedGeneration: sending.expectedGeneration,
          payload: sending.payload,
          state: 'sending',
        },
      ]);
    } finally {
      releaseRetry();
    }
    await vi.waitFor(async () => expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]), {
      timeout: 100,
      interval: 5,
    });
    expect(await f.base.readFile(f.projectId, 'local-copy')).toBe('unsynchronized source');
  });

  it('retains a recovered fresh copy when the server changes generation before cold reopening', async () => {
    const f = await fixture({ allowFreshCommit: true });
    const backup = await f.adapter.recoverWorkspace(f.projectId, {
      source: 'local',
      fileIds: ['local-copy'],
      localContents: { 'local-copy': 'saved working copy' },
    });
    const copy = (await f.base.listTree(f.projectId)).find((node) => node.id !== 'remote-node')!;
    f.adapter.dispose();
    f.changeGeneration();
    f.request.mockClear();
    const reopened = f.create();
    await expect(reopened.captureReadyProjectGeneration(f.projectId)).rejects.toMatchObject({
      code: 'PROJECT_GENERATION_CHANGED',
    });
    expect(await f.base.readFile(f.projectId, copy.id)).toBe('saved working copy');
    expect(await f.base.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBe('1');
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
    expect(backup.outbox).toEqual([f.record]);
    expect(f.request.mock.calls.some(([path]) => path.endsWith('/commit'))).toBe(false);
  });

  it.each(['latest unsaved source', ''])(
    'rebuilds from the working local version with a fresh editable identity, including empty text: %s',
    async (working) => {
      const f = await fixture();
      const backup = await f.adapter.recoverWorkspace(f.projectId, {
        source: 'local',
        fileIds: ['local-copy'],
        localContents: { 'local-copy': working },
      });
      const nodes = (await f.base.getWorkspaceSnapshot(f.projectId)).nodes;
      const copy = nodes.find((node) => node.type === 'file' && node.id !== 'remote-node')!;
      expect(copy).toBeDefined();
      expect(copy.id).not.toBe('local-copy');
      expect(copy.remoteId).toBeUndefined();
      expect(await f.base.readFile(f.projectId, copy.id)).toBe(working);
      expect(await f.base.getFileSyncState(f.projectId, copy.id)).toMatchObject({
        status: 'local-only',
        localRevision: 1,
      });
      expect(await f.base.getNode(f.projectId, 'local-copy')).toBeUndefined();
      expect(await f.base.getFileSyncState(f.projectId, 'remote-node')).toMatchObject({
        status: 'metadata-only',
        remoteId: 'remote-document',
        remoteContentRevision: '8',
      });
      await expect(f.base.readFile(f.projectId, 'remote-node')).rejects.toMatchObject({
        code: 'FILE_CONTENT_MISSING',
      });
      expect(backup.resolution).toBe('keep-local');
      expect(backup.files.find((file) => file.fileId === 'local-copy')).toMatchObject({
        local: 'unsynchronized source',
        working,
      });
      expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
      expect(f.request.mock.calls.some(([path]) => path.endsWith('/commit'))).toBe(false);
      expect(() => f.adapter.captureProjectGeneration(f.projectId)).toThrow();
    },
  );

  it('allows an ordinary file recovery block to use the explicit rebuild path without a generation error', async () => {
    const f = await fixture({ ordinaryBlock: true });
    const summary = await f.adapter.getSyncSummary(f.projectId);
    expect(summary.blocked?.code).toBe('WORKSPACE_FILE_RECOVERY_REQUIRED');
    expect(f.adapter.captureProjectGeneration(f.projectId)).toBe('1');
    const backup = await f.adapter.recoverWorkspace(f.projectId, {
      source: 'local',
      fileIds: ['local-copy'],
    });
    expect(backup.generation).toBe('1');
    expect(backup.resolution).toBe('keep-local');
    const copy = (await f.base.listTree(f.projectId)).find((node) => node.id !== 'remote-node')!;
    expect(await f.base.readFile(f.projectId, copy.id)).toBe('unsynchronized source');
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
    expect(() => f.adapter.captureProjectGeneration(f.projectId)).toThrow();
    expect(f.request.mock.calls.some(([path]) => path.endsWith('/commit'))).toBe(false);
  });

  it.each([
    { fileType: 'md' as const, docType: 'requirement', working: '' },
    { fileType: 'md' as const, docType: 'plan', working: '# Recovered plan' },
    { fileType: 'db' as const, docType: 'tableDesign', working: { tables: [], relations: [] } },
    {
      fileType: 'ontology' as const,
      docType: 'ontology',
      working: {
        entities: [],
        version: {},
        scope: { applicationId: 'generation-recovery', moduleId: 'ontology-module' },
      },
    },
  ])(
    'reopens a $docType copy under the native identity capacity without replaying the archived job',
    async ({ fileType, docType, working }) => {
      const f = await fixture({ allowFreshCommit: true, fileType, docType });
      const backup = await f.adapter.recoverWorkspace(f.projectId, {
        source: 'local',
        fileIds: ['local-copy'],
        localContents: { 'local-copy': working },
      });
      const copy = (await f.base.listTree(f.projectId)).find((node) => node.id !== 'remote-node')!;
      f.adapter.dispose();
      f.request.mockClear();
      const reopened = f.create();
      await reopened.captureReadyProjectGeneration(f.projectId);
      await reopened.flushPendingChanges(f.projectId);
      const commits = f.request.mock.calls
        .filter(([path]) => path.endsWith('/commit'))
        .map(([, options]) => options!.body as WorkspaceSyncCommitCommand);
      expect(commits).toHaveLength(1);
      expect(commits[0]!.operationId).not.toBe(f.record.id);
      expect(commits[0]!.operations).toHaveLength(1);
      expect(commits[0]!.operations[0]).toMatchObject({
        kind: 'upsert',
        nodeId: copy.id,
        remoteId: copy.id,
        publish: false,
        draft: {
          docId: copy.id,
          docType,
          docContent: typeof working === 'string' ? working : JSON.stringify(working),
        },
      });
      expect(commits[0]!.operations[0]!.nodeId).not.toBe('local-copy');
      if (fileType === 'ontology')
        expect(commits[0]!.operations[0]!.draft?.moduleId).toBe('ontology-module');
      expect(backup.outbox).toEqual([f.record]);
      expect(await f.base.readFile(f.projectId, copy.id)).toEqual(working);
      expect(await f.base.getFileSyncState(f.projectId, copy.id)).toMatchObject({
        status: 'clean',
      });
      expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
    },
  );

  it('reopens an API recovery copy with one native-capacity artifact identity and a separate operation identity', async () => {
    const f = await fixture({ allowFreshCommit: true, fileType: 'api' });
    const working = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Original API',
      type: 'api-gateway',
      meta: { routeUrl: '/original', taskType: 'G', moduleId: 'common' },
      nodes: [
        { id: 'start', kind: 'start', position: { x: 0, y: 0 }, config: {} },
        { id: 'end', kind: 'end', position: { x: 200, y: 0 }, config: { resultType: 'state' } },
      ],
      edges: [
        {
          id: 'edge',
          source: 'start',
          sourceHandle: 'request',
          target: 'end',
          targetHandle: 'result',
        },
      ],
    };
    const original = structuredClone(working);
    const backup = await f.adapter.recoverWorkspace(f.projectId, {
      source: 'local',
      fileIds: ['local-copy'],
      localContents: { 'local-copy': working },
    });
    const copy = (await f.base.listTree(f.projectId)).find((node) => node.fileType === 'api')!;
    expect(copy.id.length).toBeGreaterThan(0);
    expect(copy.id.length).toBeLessThanOrEqual(32);
    expect(await f.base.readFile(f.projectId, copy.id)).toMatchObject({
      id: copy.id,
      name: copy.name,
      edges: original.edges,
    });
    f.adapter.dispose();
    f.request.mockClear();
    const reopened = f.create();
    await reopened.captureReadyProjectGeneration(f.projectId);
    await reopened.flushPendingChanges(f.projectId);
    const commits = f.request.mock.calls
      .filter(([path]) => path.endsWith('/commit'))
      .map(([, options]) => options!.body as WorkspaceSyncCommitCommand);
    expect(commits).toHaveLength(1);
    expect(commits[0]!.operationId).toMatch(/^[0-9a-f-]{36}$/);
    expect(commits[0]!.operationId).not.toBe(copy.id);
    expect(commits[0]!.operationId).not.toBe(f.record.id);
    expect(commits[0]!.operations).toHaveLength(1);
    expect(commits[0]!.operations[0]).toMatchObject({
      nodeId: copy.id,
      remoteId: copy.id,
      draft: {
        optApiId: copy.id,
        schemaProps: { gatewayEditorDocument: { id: copy.id, name: copy.name } },
      },
    });
    expect(backup.files.find((file) => file.fileId === 'local-copy')?.working).toEqual(original);
    expect(working).toEqual(original);
    expect(backup.outbox).toEqual([f.record]);
    expect(await f.base.getFileSyncState(f.projectId, copy.id)).toMatchObject({ status: 'clean' });
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
  });

  it('reopens a copied React bundle with its derived directories intact and synchronizes only its new owner', async () => {
    const f = await fixture({ allowFreshCommit: true });
    const ownerId = 'original-react-owner';
    const rootId = `react-page-module-dir:${ownerId}:root`;
    const moduleId = `react-page-module:${ownerId}:${encodeURIComponent('./Card.tsx')}`;
    await f.base.createFile(
      f.projectId,
      null,
      'OriginalReact',
      'react-page',
      'persisted owner source',
      { id: ownerId },
    );
    await f.base.putFileSyncState(f.projectId, {
      fileId: ownerId,
      fileType: 'react-page',
      status: 'recovery',
      localRevision: 3,
      updatedAt: 1,
    });
    await f.base.createDirectory(f.projectId, null, 'OriginalReact.modules', { id: rootId });
    await f.base.createFile(
      f.projectId,
      rootId,
      'Card',
      'react-page-module',
      'persisted module source',
      { id: moduleId },
    );
    const workingSource = 'import Card from "./Card"; export default Card;';
    const backup = await f.adapter.recoverWorkspace(f.projectId, {
      source: 'local',
      fileIds: [moduleId],
      localContents: { [ownerId]: workingSource, [moduleId]: '' },
    });
    const copiedNodes = await f.base.listTree(f.projectId);
    const copiedOwner = copiedNodes.find((node) => node.fileType === 'react-page')!;
    const copiedModule = copiedNodes.find((node) => node.fileType === 'react-page-module')!;
    const copiedDirectory = copiedNodes.find((node) => node.id === copiedModule.parentId)!;
    expect(copiedOwner.id).not.toBe(ownerId);
    expect(copiedModule.id).not.toBe(moduleId);
    expect(copiedDirectory).toBeDefined();
    expect(await f.base.getFileSyncState(f.projectId, copiedDirectory.id)).toBeUndefined();
    expect(await f.base.getFileSyncState(f.projectId, copiedModule.id)).toBeUndefined();
    expect(backup.files.find((file) => file.fileId === moduleId)).toMatchObject({
      local: 'persisted module source',
      working: '',
    });
    f.adapter.dispose();
    f.request.mockClear();
    const reopened = f.create();
    await reopened.captureReadyProjectGeneration(f.projectId);
    await reopened.flushPendingChanges(f.projectId);
    expect(await f.base.getNode(f.projectId, copiedDirectory.id)).toBeDefined();
    expect(await reopened.readFile(f.projectId, copiedOwner.id)).toBe(workingSource);
    expect(await reopened.readFile(f.projectId, copiedModule.id)).toBe('');
    const issues = (await reopened.getSyncDetails(f.projectId)).fileIssues ?? [];
    expect(
      issues.some((issue) =>
        [copiedDirectory.id, copiedOwner.id, copiedModule.id].includes(issue.fileId),
      ),
    ).toBe(false);
    const commits = f.request.mock.calls
      .filter(([path]) => path.endsWith('/commit'))
      .map(([, options]) => options!.body as WorkspaceSyncCommitCommand);
    expect(commits).toHaveLength(1);
    expect(commits[0]!.operations).toHaveLength(1);
    expect(commits[0]!.operations[0]).toMatchObject({
      kind: 'upsert',
      nodeId: copiedOwner.id,
      remoteId: copiedOwner.id,
      fileType: 'react-page',
      publish: false,
      draft: {
        pageId: copiedOwner.id,
        pageDefinition: { config: { source: workingSource, modules: { './Card.tsx': '' } } },
      },
    });
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
  });

  it('checks ontology uniqueness before a local workspace rebuild replaces the old cache', async () => {
    const f = await fixture({
      fileType: 'ontology',
      docType: 'ontology',
      ontologyRevisions: { '': 0 },
    });
    const before = (await f.base.getWorkspaceSnapshot(f.projectId)).nodes;
    const backupCount = (await f.base.listSyncRecoveryBackups(f.projectId)).length;
    await expect(
      f.adapter.recoverWorkspace(f.projectId, {
        source: 'local',
        fileIds: ['local-copy'],
        localContents: {
          'local-copy': {
            scope: { applicationId: f.projectId, moduleId: 'ontology-module' },
            version: {},
          },
        },
      }),
    ).rejects.toMatchObject({
      code: 'ONTOLOGY_RESTORE_SCOPE_OCCUPIED',
      applied: false,
      fileId: 'local-copy',
      moduleId: 'ontology-module',
      group: '',
    });
    expect((await f.base.getWorkspaceSnapshot(f.projectId)).nodes).toEqual(before);
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([f.record]);
    expect((await f.base.listSyncRecoveryBackups(f.projectId)).length).toBe(backupCount);
    expect(f.request.mock.calls.some(([path]) => path.endsWith('/commit'))).toBe(false);
  });

  it('refuses two selected ontology copies for the same unoccupied module and group before rebuilding', async () => {
    const f = await fixture({ fileType: 'ontology', docType: 'ontology' });
    const content = {
      scope: { applicationId: f.projectId, moduleId: 'ontology-module' },
      'x-ontology-group': 'sales',
      objects: [],
      version: {},
    };
    await f.base.createFile(f.projectId, null, 'Another model', 'ontology', content, {
      id: 'another-copy',
      docType: 'ontology',
    });
    const before = (await f.base.getWorkspaceSnapshot(f.projectId)).nodes;
    const backupCount = (await f.base.listSyncRecoveryBackups(f.projectId)).length;
    await expect(
      f.adapter.recoverWorkspace(f.projectId, {
        source: 'local',
        fileIds: ['local-copy', 'another-copy'],
        localContents: { 'local-copy': content, 'another-copy': content },
      }),
    ).rejects.toMatchObject({
      code: 'ONTOLOGY_RESTORE_SCOPE_OCCUPIED',
      applied: false,
      fileIds: ['local-copy', 'another-copy'],
      moduleId: 'ontology-module',
      group: 'sales',
    });
    expect((await f.base.getWorkspaceSnapshot(f.projectId)).nodes).toEqual(before);
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([f.record]);
    expect((await f.base.listSyncRecoveryBackups(f.projectId)).length).toBe(backupCount);
    expect(f.request.mock.calls.some(([path]) => path.endsWith('/commit'))).toBe(false);
  });

  it('marks an error after committed workspace replacement as applied and retains its original error code', async () => {
    const f = await fixture();
    const failure = Object.assign(new Error('Reading the stored backup failed'), {
      code: 'BACKUP_READ_FAILED',
    });
    const read = vi.spyOn(f.base, 'listSyncRecoveryBackups').mockRejectedValueOnce(failure);
    await expect(
      f.adapter.recoverWorkspace(f.projectId, {
        source: 'remote',
        localContents: { 'local-copy': 'preserved working text' },
      }),
    ).rejects.toMatchObject({
      code: 'BACKUP_READ_FAILED',
      applied: true,
      backupId: expect.any(String),
    });
    expect(await f.base.getNode(f.projectId, 'local-copy')).toBeUndefined();
    expect(await f.base.getNode(f.projectId, 'remote-node')).toBeDefined();
    read.mockRestore();
    expect(
      (await f.base.listSyncRecoveryBackups(f.projectId))[0]?.files.find(
        (file) => file.fileId === 'local-copy',
      )?.working,
    ).toBe('preserved working text');
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
  });

  it.each(['md', 'db', 'ontology'] as const)(
    'identifies an unarchived current %s session and leaves its original body and queue intact',
    async (fileType) => {
      const f = await fixture({ fileType });
      const registration = f.adapter.registerReconciliationProtection(f.projectId, () => ({
        'local-copy': editorCore.EDITOR_UNSAVED_SESSION_REASON,
      }));
      disposables.push(registration);
      const before = await f.base.getWorkspaceSnapshot(f.projectId);
      const backupCount = (await f.base.listSyncRecoveryBackups(f.projectId)).length;
      const error = await f.adapter
        .recoverWorkspace(f.projectId, { source: 'remote' })
        .catch((error) => error);
      expect(error).toMatchObject({
        code: 'WORKSPACE_RECOVERY_BLOCKED',
        applied: false,
        fileIds: ['local-copy'],
        blockers: [
          expect.objectContaining({
            fileId: 'local-copy',
            fileName: 'Local source',
            source: 'current',
          }),
        ],
      });
      expect(error.message).toContain('Local source');
      expect(error.message).toContain('归档');
      expect(error.message).toContain('导出');
      expect(error.message).toContain('尚未替换');
      expect((await f.base.getWorkspaceSnapshot(f.projectId)).nodes).toEqual(before.nodes);
      expect(await f.base.listOutboxRecords(f.projectId)).toEqual([f.record]);
      expect((await f.base.listSyncRecoveryBackups(f.projectId)).length).toBe(backupCount);
    },
  );

  it('still recovers an archived current dirty session', async () => {
    const f = await fixture();
    const registration = f.adapter.registerReconciliationProtection(f.projectId, () => ({
      'local-copy': editorCore.EDITOR_UNSAVED_SESSION_REASON,
    }));
    disposables.push(registration);
    const backup = await f.adapter.recoverWorkspace(f.projectId, {
      source: 'remote',
      localContents: { 'local-copy': 'current unsaved text' },
    });
    expect(backup.files.find((file) => file.fileId === 'local-copy')?.working).toBe(
      'current unsaved text',
    );
    expect(await f.base.getNode(f.projectId, 'local-copy')).toBeUndefined();
  });

  it('does not exempt another editing context just because this context archived the same file', async () => {
    const f = await fixture();
    vi.spyOn(editorCore, 'readWorkspaceProtection').mockResolvedValue({
      'local-copy': editorCore.EDITOR_UNSAVED_SESSION_REASON,
    });
    const error = await f.adapter
      .recoverWorkspace(f.projectId, {
        source: 'remote',
        localContents: { 'local-copy': 'current copy' },
      })
      .catch((error) => error);
    expect(error).toMatchObject({
      code: 'WORKSPACE_RECOVERY_BLOCKED',
      applied: false,
      blockers: [expect.objectContaining({ fileId: 'local-copy', source: 'other' })],
    });
    expect(error.message).toContain('其他编辑会话');
    expect(await f.base.readFile(f.projectId, 'local-copy')).toBe('unsynchronized source');
  });

  it('reports every blocking file and keeps an unknown editing source distinct from a file', async () => {
    const f = await fixture();
    vi.spyOn(editorCore, 'readWorkspaceProtection').mockResolvedValue({
      'local-copy': '正在保存',
      'unknown-file': '正在生成',
      '*': '无法确认编辑状态',
    });
    const error = await f.adapter
      .recoverWorkspace(f.projectId, { source: 'remote' })
      .catch((error) => error);
    expect(error.fileIds).toEqual(['local-copy', 'unknown-file', '*']);
    expect(error.message).toContain('Local source');
    expect(error.message).toContain('unknown-file');
    expect(error.message).toContain('无法确认其他编辑会话状态');
    expect(error.message).toContain('正在保存');
    expect(error.message).toContain('正在生成');
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([f.record]);
  });
});
