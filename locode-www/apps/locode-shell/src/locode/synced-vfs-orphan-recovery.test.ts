import { IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocodeApiError, type LocodeApiClient, type LocodeRequestOptions } from './client';
import { disposeLocodeDraftLinkStore, saveLocodeDraftLink } from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type {
  WorkspaceSyncCommitCommand,
  WorkspaceSyncManifestNode,
} from './workspace-sync-protocol';

const adapters: LocodeSyncedVfsAdapter[] = [];

beforeEach(() => {
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('indexedDB', new IDBFactory());
  // Only explicit retry/flush should send writes in these interrupted-save fixtures.
  vi.stubGlobal('navigator', { onLine: false });
});

afterEach(() => {
  adapters.splice(0).forEach((adapter) => adapter.dispose());
  disposeLocodeDraftLinkStore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function fixture(count = 1, fileType: 'page' | 'db' | 'md' = 'page', docType?: string) {
  const projectId = `orphan-recovery-${Math.random()}`;
  const fileIds = Array.from({ length: count }, (_, index) => `page-${index + 1}`);
  const remoteNodes = new Map<string, WorkspaceSyncManifestNode>(
    fileIds.map((id) => [
      id,
      {
        id,
        remoteId: `remote-${id}`,
        type: 'file',
        fileType,
        ...(docType ? { docType } : {}),
        name: id,
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
        nodeRevision: '1',
        contentRevision: '1',
      },
    ]),
  );
  const bodies = new Map(fileIds.map((id) => [id, { id, name: id, body: [], marker: 'remote' }]));
  const commits: WorkspaceSyncCommitCommand[] = [];
  const receipts = new Map<string, unknown>();
  let revision = 1;
  let loseReply = false;
  const request = vi.fn(async (path: string, options?: LocodeRequestOptions) => {
    if (path.endsWith('/snapshot'))
      return {
        generation: '0',
        projectRevision: '0',
        applicationId: projectId,
        mode: 'v2',
        revision: String(revision),
        minRetainedRevision: '1',
        workspaceSync: {
          protocolVersion: 2,
          mode: 'v2',
          revision: String(revision),
          minRetainedRevision: '1',
        },
        fileTree: {
          version: 1,
          applicationId: projectId,
          nodes: [...remoteNodes.values()],
          tombstones: [],
        },
      };
    if (path.includes('/changes'))
      return {
        generation: '0',
        projectRevision: '0',
        mode: 'v2',
        revision: String(revision),
        changes: [],
        resetRequired: false,
      };
    if (path.endsWith('/contents:batch')) {
      const requested = options?.body as Array<{ remoteId: string }>;
      return {
        applicationId: projectId,
        revision: String(revision),
        items: requested.map(({ remoteId }) => {
          const node = [...remoteNodes.values()].find((node) => node.remoteId === remoteId)!;
          return {
            remoteId,
            nodeId: node.id,
            fileType: 'page',
            status: 'ok',
            nodeRevision: node.nodeRevision,
            contentRevision: node.contentRevision,
            draft: {
              pageId: remoteId,
              pageName: node.name,
              pageDefinition: bodies.get(node.id),
              dataStructure: {},
            },
          };
        }),
      };
    }
    if (path.includes('/operations/')) {
      const receipt = receipts.get(path.split('/').at(-1)!);
      return receipt ? { status: 'committed', result: receipt } : { status: 'unknown' };
    }
    if (path.endsWith('/commit')) {
      const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
      commits.push(command);
      if (receipts.has(command.operationId)) return receipts.get(command.operationId);
      for (const operation of command.operations) {
        const before = remoteNodes.get(operation.nodeId);
        if (
          operation.expectedNodeRevision !== before?.nodeRevision ||
          operation.expectedContentRevision !== before?.contentRevision
        )
          throw new LocodeApiError('Stale version', 409);
      }
      revision++;
      const nodes = command.operations.map((operation) => {
        const before = remoteNodes.get(operation.nodeId);
        const node = {
          ...before,
          ...operation.node,
          nodeRevision: String(revision),
          contentRevision: operation.kind === 'upsert' ? String(revision) : before?.contentRevision,
        } as WorkspaceSyncManifestNode;
        remoteNodes.set(node.id, node);
        if (operation.draft?.pageDefinition)
          bodies.set(node.id, operation.draft.pageDefinition as ReturnType<typeof bodies.get> & {});
        return node;
      });
      const result = {
        generation: '0',
        projectRevision: '0',
        status: 'committed',
        applicationId: projectId,
        operationId: command.operationId,
        transactionId: command.transactionId,
        revision: String(revision),
        nodes,
        deletedNodeIds: [],
      };
      receipts.set(command.operationId, result);
      if (loseReply) {
        loseReply = false;
        throw new TypeError('Response lost after the server committed');
      }
      return result;
    }
    throw new Error(`Unexpected request: ${path}`);
  });
  const base = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
  const restart = async () => {
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      scopeKey: projectId,
      baseVfs: base,
      client: { request } as unknown as LocodeApiClient,
    });
    adapters.push(adapter);
    await adapter.initialize(projectId);
    await adapter.captureReadyProjectGeneration(projectId);
    await adapter.getSyncSummary(projectId);
    return adapter;
  };
  const adapter = await restart();
  const markPendingWithoutBody = async (fileId: string, metadata = false) => {
    const state = (await base.getFileSyncState(projectId, fileId))!;
    expect((await base.getNode(projectId, fileId))?.contentCached).toBe(false);
    await base.putFileSyncState(projectId, {
      ...state,
      status: 'pending',
      pendingChange: metadata ? 'metadata' : 'content',
      updatedAt: Date.now(),
    });
  };
  return {
    projectId,
    fileIds,
    base,
    adapter,
    restart,
    request,
    commits,
    bodies,
    remoteNodes,
    removeRemote: (id: string) => {
      remoteNodes.delete(id);
      revision++;
    },
    markPendingWithoutBody,
    loseNextReply: () => {
      loseReply = true;
    },
  };
}

describe('orphaned pending workspace files', () => {
  it('clears deleted database residues atomically and stays clear after restart without uploading', async () => {
    const f = await fixture(2, 'db');
    for (const fileId of f.fileIds) {
      await f.markPendingWithoutBody(fileId);
      await saveLocodeDraftLink(
        {
          projectId: f.projectId,
          fileId,
          fileType: 'db',
          remoteId: `remote-${fileId}`,
          remoteExists: true,
          syncStatus: 'pending',
          visibility: 'recovery',
          orphanReason: 'manifest_external',
        },
        f.projectId,
      );
      f.removeRemote(fileId);
    }
    for (const fileId of f.fileIds) {
      expect(await f.adapter.getNode(f.projectId, fileId)).toBeUndefined();
      expect(await f.adapter.inspectSyncRecovery(f.projectId, fileId)).toMatchObject({
        deletion: { allowed: true },
        fileNames: { [fileId]: fileId },
      });
      await f.adapter.resolveFileConflict(f.projectId, fileId, 'accept-deletion');
      expect(await f.base.getNode(f.projectId, fileId)).toBeUndefined();
      expect(await f.base.getFileSyncState(f.projectId, fileId)).toBeUndefined();
      await expect(f.adapter.writeFile(f.projectId, fileId, { stale: true })).rejects.toThrow(
        '已不存在',
      );
    }
    const backups = await f.adapter.listSyncRecoveryBackups(f.projectId);
    expect(backups).toHaveLength(2);
    expect(
      backups.every(
        (item) =>
          item.resolution === 'accept-deletion' &&
          item.files.every(
            (file) => !!file.node && file.local === undefined && file.remote === undefined,
          ),
      ),
    ).toBe(true);
    f.adapter.dispose();
    const restarted = await f.restart();
    expect(await restarted.getSyncDetails(f.projectId)).toMatchObject({
      summary: { recoveryRequired: 0, conflicts: 0, pending: 0 },
      fileIssues: [],
      operations: [],
    });
    expect((await restarted.inspectSharedFileTree(f.projectId)).skippedLocal).toEqual([]);
    expect(await restarted.listSyncRecoveryBackups(f.projectId)).toEqual(backups);
    expect(f.commits).toEqual([]);
  });

  it('rejects cleanup of an existing file or another node with the same remote identity', async () => {
    const f = await fixture();
    const id = f.fileIds[0]!;
    await f.markPendingWithoutBody(id);
    await expect(f.adapter.resolveFileConflict(f.projectId, id, 'accept-deletion')).rejects.toThrow(
      '仍在远端',
    );
    const original = f.remoteNodes.get(id)!;
    f.removeRemote(id);
    f.remoteNodes.set('canonical', { ...original, id: 'canonical' });
    await expect(f.adapter.resolveFileConflict(f.projectId, id, 'accept-deletion')).rejects.toThrow(
      '有效目录',
    );
    expect(await f.adapter.listSyncRecoveryBackups(f.projectId)).toEqual([]);
    expect(await f.base.getNode(f.projectId, id)).toBeDefined();
  });

  it('backs up local contents and bases and removes only the confirmed old tasks and conflicts', async () => {
    const f = await fixture(2);
    const [id, untouched] = f.fileIds as [string, string];
    const original = await f.adapter.readFile(f.projectId, id);
    await f.adapter.writeFile(f.projectId, id, { ...(original as object), marker: 'local' });
    await f.markPendingWithoutBody(untouched);
    await f.base.putWorkspaceConflict(f.projectId, {
      id: 'stale',
      projectId: f.projectId,
      fileId: id,
      operationId: 'old',
      reason: 'removed remotely',
      createdAt: 1,
    });
    f.removeRemote(id);
    await f.adapter.resolveFileConflict(f.projectId, id, 'accept-deletion');
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
    expect(await f.base.listWorkspaceConflicts(f.projectId)).toEqual([]);
    expect((await f.adapter.listSyncRecoveryBackups(f.projectId))[0]?.files[0]).toMatchObject({
      fileId: id,
      local: { marker: 'local' },
      base: { marker: 'remote' },
    });
    expect(await f.base.getWorkspaceMeta(f.projectId, `workspace-sync:base:${id}`)).toBeUndefined();
    expect(await f.base.getFileSyncState(f.projectId, untouched)).toMatchObject({
      status: 'pending',
    });
    expect(f.commits).toEqual([]);
  });

  it('keeps records when backup persistence fails or local edits change during cleanup', async () => {
    const f = await fixture();
    const id = f.fileIds[0]!;
    await f.markPendingWithoutBody(id);
    f.removeRemote(id);
    const apply = f.base.applyWorkspaceRecovery.bind(f.base);
    const failBackup = vi
      .spyOn(f.base, 'applyWorkspaceRecovery')
      .mockRejectedValueOnce(new Error('backup failed'));
    await expect(f.adapter.resolveFileConflict(f.projectId, id, 'accept-deletion')).rejects.toThrow(
      'backup failed',
    );
    expect(await f.base.getNode(f.projectId, id)).toBeDefined();
    failBackup.mockImplementationOnce(async (projectId, request) => {
      await f.base.writeFileAtomic(projectId, id, { newEdit: true });
      await apply(projectId, request);
    });
    await expect(
      f.adapter.resolveFileConflict(f.projectId, id, 'accept-deletion'),
    ).rejects.toMatchObject({ code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED' });
    expect(await f.base.readFile(f.projectId, id)).toEqual({ newEdit: true });
    expect(await f.adapter.listSyncRecoveryBackups(f.projectId)).toEqual([]);
    expect(
      await f.base.getWorkspaceMeta(f.projectId, 'workspace-reconciliation:unavailable'),
    ).toBeUndefined();
  });

  it('never replays uncertain requests as a side effect of cleanup', async () => {
    const f = await fixture();
    const id = f.fileIds[0]!;
    await f.adapter.readFile(f.projectId, id);
    await f.adapter.writeFile(f.projectId, id, { marker: 'uncertain' });
    const job = (await f.base.listOutboxRecords(f.projectId))[0]!;
    await f.base.putOutboxRecord(f.projectId, { ...job, state: 'retry', attempts: 1 });
    f.removeRemote(id);
    await expect(f.adapter.resolveFileConflict(f.projectId, id, 'accept-deletion')).rejects.toThrow(
      '结果尚未确认',
    );
    expect(f.commits).toEqual([]);
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([
      { ...job, state: 'retry', attempts: 1 },
    ]);
    expect(await f.adapter.listSyncRecoveryBackups(f.projectId)).toEqual([]);
  });

  it('rechecks remote deletion after building the backup before removing local records', async () => {
    const f = await fixture();
    const id = f.fileIds[0]!;
    const node = f.remoteNodes.get(id)!;
    await f.markPendingWithoutBody(id);
    f.removeRemote(id);
    const getMeta = f.base.getWorkspaceMeta.bind(f.base);
    vi.spyOn(f.base, 'getWorkspaceMeta').mockImplementation(async (projectId, key) => {
      const value = await getMeta(projectId, key);
      if (key === `workspace-sync:base:${id}`) f.remoteNodes.set(id, node);
      return value;
    });
    await expect(
      f.adapter.resolveFileConflict(f.projectId, id, 'accept-deletion'),
    ).rejects.toMatchObject({ code: 'WORKSPACE_RECOVERY_REMOTE_CHANGED' });
    expect(await f.base.getNode(f.projectId, id)).toBeDefined();
    expect(await f.adapter.listSyncRecoveryBackups(f.projectId)).toEqual([]);
  });

  it('recovers a new directory after its durable metadata was saved but enqueue failed', async () => {
    const f = await fixture();
    const enqueue = vi
      .spyOn(f.base, 'putOutboxRecordIfCurrent')
      .mockRejectedValueOnce(new Error('interrupted enqueue'));
    await expect(
      f.adapter.createDirectory(f.projectId, null, '新建目录', { id: 'new-directory' }),
    ).rejects.toThrow('interrupted enqueue');
    enqueue.mockRestore();
    expect(await f.base.getFileSyncState(f.projectId, 'new-directory')).toMatchObject({
      status: 'local-only',
      pendingChange: 'metadata',
      localRevision: 1,
    });
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
    vi.stubGlobal('navigator', { onLine: true });
    expect(await f.adapter.retryWorkspaceSync(f.projectId)).toMatchObject({
      recoveryRequired: 0,
      pending: 0,
    });
    expect(f.commits).toHaveLength(1);
    expect(f.commits[0]?.operations).toEqual([
      expect.objectContaining({
        kind: 'metadata',
        nodeId: 'new-directory',
      }),
    ]);
    expect(f.commits[0]?.operations[0]?.expectedNodeRevision).toBeUndefined();
    expect(await f.base.getFileSyncState(f.projectId, 'new-directory')).toMatchObject({
      status: 'clean',
    });
  });

  it('recovers a copied page under its new identity without inheriting the source remote revision', async () => {
    const f = await fixture();
    const sourceId = f.fileIds[0]!;
    await f.adapter.readFile(f.projectId, sourceId);
    const enqueue = vi
      .spyOn(f.base, 'putOutboxRecordIfCurrent')
      .mockRejectedValueOnce(new Error('interrupted copy enqueue'));
    await expect(
      f.adapter.copy(f.projectId, sourceId, null, { newName: '独立副本' }),
    ).rejects.toThrow('interrupted copy enqueue');
    enqueue.mockRestore();
    const copy = (await f.base.listTree(f.projectId)).find((node) => node.name === '独立副本')!;
    expect(copy.id).not.toBe(sourceId);
    expect(await f.base.getFileSyncState(f.projectId, copy.id)).toMatchObject({
      status: 'local-only',
      pendingChange: 'content',
      remoteId: copy.id,
    });
    vi.stubGlobal('navigator', { onLine: true });
    expect(await f.adapter.retryWorkspaceSync(f.projectId)).toMatchObject({
      recoveryRequired: 0,
      pending: 0,
    });
    expect(f.commits).toHaveLength(1);
    expect(f.commits[0]?.operations).toEqual([
      expect.objectContaining({
        kind: 'upsert',
        nodeId: copy.id,
        remoteId: copy.id,
      }),
    ]);
    expect(f.commits[0]?.operations[0]?.expectedNodeRevision).toBeUndefined();
    expect(f.commits[0]?.operations[0]?.expectedContentRevision).toBeUndefined();
    expect(await f.base.readFile(f.projectId, sourceId)).toMatchObject({ marker: 'remote' });
    expect(await f.base.getFileSyncState(f.projectId, sourceId)).toMatchObject({
      status: 'clean',
      remoteId: `remote-${sourceId}`,
      remoteContentRevision: '1',
    });
    expect(await f.base.getFileSyncState(f.projectId, copy.id)).toMatchObject({ status: 'clean' });
  });

  it('does not classify a protected local draft as manifest-only merely because comparison skips it', async () => {
    const f = await fixture(2);
    await f.markPendingWithoutBody(f.fileIds[0]!);
    // The other remote node truly has no local metadata.
    await f.base.deleteFile(f.projectId, f.fileIds[1]!);
    const inspection = await f.adapter.inspectSharedFileTree(f.projectId);
    expect(inspection.skippedLocal).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: f.fileIds[0] })]),
    );
    expect(inspection.manifestOnly.map((node) => node.id)).toEqual([f.fileIds[1]]);
    expect(inspection.localNodeCount).toBe(1);
  });

  it.each([
    ['requirement', 'plan'],
    [undefined, 'plan'],
    ['plan', undefined],
  ])(
    'reports docType-only differences (%s → %s) without changing local data',
    async (local, remote) => {
      const f = await fixture(1, 'md', local);
      const id = f.fileIds[0]!;
      const localBefore = await f.base.getNode(f.projectId, id);
      expect(localBefore?.docType).toBe(local ?? 'requirement');
      f.remoteNodes.set(id, { ...f.remoteNodes.get(id)!, docType: remote });
      const stateBefore = await f.base.getFileSyncState(f.projectId, id);
      f.request.mockClear();

      const inspection = await f.adapter.inspectSharedFileTree(f.projectId);

      expect(inspection.metadataDifferent).toEqual([
        expect.objectContaining({
          id,
          reason: 'metadataDifferent',
          detail: `文档类型: VFS ${local ?? 'requirement'} / Manifest ${remote ?? 'requirement'}`,
        }),
      ]);
      expect(inspection.localOnly).toEqual([]);
      expect(inspection.manifestOnly).toEqual([]);
      expect(await f.base.getNode(f.projectId, id)).toEqual(localBefore);
      expect(await f.base.getFileSyncState(f.projectId, id)).toEqual(stateBefore);
      expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
      expect(f.commits).toEqual([]);
      expect(f.request.mock.calls.every(([path]) => path.endsWith('/snapshot'))).toBe(true);
    },
  );

  it.each(['plan', 'requirement', undefined])(
    'does not report matching docType %s',
    async (docType) => {
      const f = await fixture(1, 'md', docType);
      expect((await f.adapter.inspectSharedFileTree(f.projectId)).metadataDifferent).toEqual([]);
    },
  );

  it('continues to skip a protected document whose remote docType differs', async () => {
    const f = await fixture(1, 'md', 'requirement');
    const id = f.fileIds[0]!;
    await f.markPendingWithoutBody(id);
    f.remoteNodes.set(id, { ...f.remoteNodes.get(id)!, docType: 'plan' });
    const inspection = await f.adapter.inspectSharedFileTree(f.projectId);
    expect(inspection.metadataDifferent).toEqual([]);
    expect(inspection.skippedLocal).toEqual([expect.objectContaining({ id })]);
    expect((await f.base.getNode(f.projectId, id))?.docType).toBe('requirement');
    expect((await f.base.getFileSyncState(f.projectId, id))?.status).toBe('pending');
    expect(f.commits).toEqual([]);
  });

  it('reports every pending file that has no durable command or local body', async () => {
    const f = await fixture(10);
    for (const fileId of f.fileIds) await f.markPendingWithoutBody(fileId);
    f.request.mockClear();

    const details = await f.adapter.getSyncDetails(f.projectId);
    expect(details).toMatchObject({
      summary: { recoveryRequired: 10 },
      operations: [],
      fileIssues: expect.arrayContaining(
        f.fileIds.map((fileId) =>
          expect.objectContaining({
            fileId,
            code: expect.stringMatching(/\S/),
            message: expect.stringMatching(/\S/),
            localContentAvailable: false,
            remoteIdentityKnown: true,
          }),
        ),
      ),
    });
    expect(details.fileIssues).toHaveLength(10);
    expect(await f.adapter.getSyncSummary(f.projectId)).toMatchObject({ recoveryRequired: 10 });
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
    expect(f.request).not.toHaveBeenCalled();
  });

  it.each(['retryWorkspaceSync', 'flushPendingChanges'] as const)(
    '%s rejects unresolved orphan files instead of reporting an empty successful flush',
    async (method) => {
      const f = await fixture(10);
      for (const fileId of f.fileIds) await f.markPendingWithoutBody(fileId);
      vi.stubGlobal('navigator', { onLine: true });

      await expect(f.adapter[method](f.projectId)).rejects.toMatchObject({
        code: 'WORKSPACE_SYNC_INCOMPLETE',
        summary: { recoveryRequired: 10 },
      });
      expect(f.commits).toEqual([]);
      expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
      for (const fileId of f.fileIds)
        expect(await f.base.getFileSyncState(f.projectId, fileId)).toMatchObject({
          status: 'pending',
        });
    },
  );

  it('does not upload a clean file just because its independent DraftLink mirror is stale', async () => {
    const f = await fixture();
    const fileId = f.fileIds[0]!;
    await f.adapter.readFile(f.projectId, fileId);
    await saveLocodeDraftLink(
      {
        projectId: f.projectId,
        fileId,
        fileType: 'page',
        remoteId: `remote-${fileId}`,
        remoteExists: true,
        syncStatus: 'pending',
      },
      f.projectId,
    );
    vi.stubGlobal('navigator', { onLine: true });
    const summary = await f.adapter.retryWorkspaceSync(f.projectId);

    expect(summary).toMatchObject({ pending: 0, recoveryRequired: 0 });
    expect(await f.base.getFileSyncState(f.projectId, fileId)).toMatchObject({ status: 'clean' });
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
    expect(f.commits).toEqual([]);
  });

  it('requeues an interrupted metadata change without reading or uploading a body', async () => {
    const f = await fixture(2);
    const fileId = f.fileIds[0]!;
    // Persist a real reorder, then stop before the adapter can enqueue its intent.
    await f.base.move(f.projectId, fileId, null, f.fileIds[1]!, { trackSync: true });
    f.request.mockClear();
    vi.stubGlobal('navigator', { onLine: true });

    const summary = await f.adapter.retryWorkspaceSync(f.projectId);

    expect(summary).toMatchObject({ pending: 0, recoveryRequired: 0 });
    expect(f.commits).toHaveLength(1);
    expect(f.commits[0]?.operations).toEqual([
      expect.objectContaining({ kind: 'metadata', nodeId: fileId }),
    ]);
    expect(f.commits[0]?.operations[0]?.draft).toBeUndefined();
    expect(f.request.mock.calls.some(([path]) => path.endsWith('/contents:batch'))).toBe(false);
    expect((await f.base.getNode(f.projectId, fileId))?.contentCached).toBe(false);
    expect(await f.base.getFileSyncState(f.projectId, fileId)).toMatchObject({ status: 'clean' });
  });

  it('does not enqueue stale recovered content after a concurrent foreground save', async () => {
    const f = await fixture();
    const fileId = f.fileIds[0]!;
    await f.adapter.readFile(f.projectId, fileId);
    const original = f.bodies.get(fileId)!;
    await f.base.writeFileAtomic(f.projectId, fileId, { ...original, marker: 'interrupted' });
    const persist = f.base.putOutboxRecordIfCurrent.bind(f.base);
    let releaseRecovery!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseRecovery = resolve;
    });
    let onEnqueue!: () => void;
    const reachedEnqueue = new Promise<void>((resolve) => {
      onEnqueue = resolve;
    });
    let first = true;
    vi.spyOn(f.base, 'putOutboxRecordIfCurrent').mockImplementation(async (...args) => {
      if (first) {
        first = false;
        onEnqueue();
        await gate;
      }
      return persist(...args);
    });

    const retry = f.adapter.retryWorkspaceSync(f.projectId).catch((error: unknown) => error);
    try {
      await reachedEnqueue;
      await f.adapter.writeFile(f.projectId, fileId, { ...original, marker: 'latest' });
    } finally {
      releaseRecovery();
    }
    await retry;
    const records = await f.base.listOutboxRecords(f.projectId);
    expect(records).toHaveLength(1);
    const command = records[0]!.payload as WorkspaceSyncCommitCommand;
    expect(command.operations[0]?.draft?.pageDefinition).toMatchObject({ marker: 'latest' });
    expect(records[0]?.localRevisions[fileId]).toBe(
      (await f.base.getFileSyncState(f.projectId, fileId))?.localRevision,
    );
    vi.stubGlobal('navigator', { onLine: true });
    await f.adapter.flushPendingChanges(f.projectId);
    expect(f.commits).toHaveLength(1);
    expect(f.bodies.get(fileId)).toMatchObject({ marker: 'latest' });
  });

  it('accepts the remote version of a missing local body and preserves recovery evidence after restart', async () => {
    const f = await fixture();
    const fileId = f.fileIds[0]!;
    await f.markPendingWithoutBody(fileId);
    await f.adapter.resolveFileConflict(f.projectId, fileId, 'accept-remote');

    expect(await f.base.readFile(f.projectId, fileId)).toMatchObject({ marker: 'remote' });
    const backups = await f.adapter.listSyncRecoveryBackups(f.projectId);
    expect(backups).toHaveLength(1);
    expect(backups[0]).toMatchObject({
      resolution: 'accept-remote',
      files: [
        expect.objectContaining({ fileId, remote: expect.objectContaining({ marker: 'remote' }) }),
      ],
    });
    expect(backups[0]?.files[0]?.local).toBeUndefined();
    expect(await f.base.getFileSyncState(f.projectId, fileId)).toMatchObject({ status: 'clean' });
    f.adapter.dispose();
    const refreshed = await f.restart();
    expect(await refreshed.getSyncDetails(f.projectId)).toMatchObject({
      summary: { pending: 0, conflicts: 0, recoveryRequired: 0 },
      operations: [],
      fileIssues: [],
    });
    expect(await refreshed.listSyncRecoveryBackups(f.projectId)).toEqual(backups);
    expect(await refreshed.readFile(f.projectId, fileId)).toMatchObject({ marker: 'remote' });
    expect(f.commits).toEqual([]);
  });

  it('retries an unconfirmed commit with its original ID and payload instead of creating a recovered write', async () => {
    const f = await fixture();
    const fileId = f.fileIds[0]!;
    await f.adapter.readFile(f.projectId, fileId);
    const original = f.bodies.get(fileId)!;
    await f.adapter.writeFile(f.projectId, fileId, { ...original, marker: 'submitted' });
    f.loseNextReply();
    vi.stubGlobal('navigator', { onLine: true });
    await f.adapter.flushPendingChanges(f.projectId).catch(() => undefined);
    const uncertain = (await f.base.listOutboxRecords(f.projectId))[0]!;
    expect(uncertain).toMatchObject({ state: 'retry', attempts: 1 });
    vi.stubGlobal('navigator', { onLine: false });
    // A newer durable edit has not yet acquired its own outbox record.
    await f.base.writeFileAtomic(f.projectId, fileId, { ...original, marker: 'newer local' });
    await f.adapter.retryWorkspaceSync(f.projectId).catch(() => undefined);
    const beforeConfirmation = await f.base.listOutboxRecords(f.projectId);
    expect(beforeConfirmation).toHaveLength(1);
    expect(beforeConfirmation[0]).toMatchObject({
      id: uncertain.id,
      payload: uncertain.payload,
      attempts: 1,
    });
    expect(await f.base.readFile(f.projectId, fileId)).toMatchObject({ marker: 'newer local' });
    vi.stubGlobal('navigator', { onLine: true });
    await f.adapter.retryWorkspaceSync(f.projectId).catch(() => undefined);
    for (const replay of f.commits.filter((command) => command.operationId === uncertain.id))
      expect(replay).toEqual(f.commits[0]);
    // A successor may be sent after confirmation, but must use that confirmed base.
    for (const successor of f.commits.filter((command) => command.operationId !== uncertain.id))
      expect(successor.operations[0]).toMatchObject({
        expectedContentRevision: '2',
        draft: { pageDefinition: { marker: 'newer local' } },
      });
    expect(await f.base.readFile(f.projectId, fileId)).toMatchObject({ marker: 'newer local' });
  });
});
