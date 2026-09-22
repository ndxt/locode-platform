import {
  IndexedDBFileSystemAdapter,
  type FileType,
  type RemoteFileRecoveryRequest,
} from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { i18n } from '@shenbi/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocodeApiError, type LocodeApiClient, type LocodeRequestOptions } from './client';
import {
  disposeLocodeDraftLinkStore,
  loadLocodeDraftLink,
  saveLocodeDraftLink,
} from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import { WorkspaceSyncOutbox } from './workspace-sync-outbox';
import type {
  WorkspaceReconciliationCommand,
  WorkspaceReconciliationItem,
  WorkspaceReconciliationResult,
  WorkspaceSyncManifestNode,
} from './workspace-sync-protocol';

const adapters = new Set<LocodeSyncedVfsAdapter>();

function fixture() {
  const projectId = crypto.randomUUID();
  let revision = '0';
  let nodes: WorkspaceSyncManifestNode[] = [];
  let tombstones: Array<Record<string, unknown>> = [];
  let candidates: WorkspaceReconciliationItem[] = [];
  let post = async (
    command: WorkspaceReconciliationCommand,
  ): Promise<WorkspaceReconciliationResult> => {
    revision = String(Number(revision) + 1);
    const items = command.items.map(({ identity }) => {
      const candidate = candidates.find((item) => item.identity === identity)!;
      const existing = nodes.find(
        (node) => node.remoteId === candidate.remoteId && node.fileType === candidate.fileType,
      );
      const nodeId = existing?.id ?? `node-${identity}`;
      if (!existing)
        nodes.push({
          id: nodeId,
          remoteId: candidate.remoteId,
          type: 'file',
          fileType: candidate.fileType,
          ...(candidate.fileType === 'document' ? { docType: 'custom-document' } : {}),
          name: candidate.proposedName,
          parentId: command.parentId,
          createdAt: 1,
          updatedAt: 1,
          nodeRevision: revision,
          contentRevision: revision,
        });
      return {
        identity,
        fileType: candidate.fileType,
        remoteId: candidate.remoteId,
        nodeId,
        status: existing ? ('existing' as const) : ('recovered' as const),
      };
    });
    return { applicationId: projectId, operationId: command.operationId, revision, items };
  };
  const request = vi.fn(async (path: string, options?: LocodeRequestOptions): Promise<unknown> => {
    if (path.endsWith('/snapshot'))
      return {
        applicationId: projectId,
        mode: 'v2',
        revision,
        minRetainedRevision: '0',
        fileTree: {
          version: 1,
          applicationId: projectId,
          nodes: structuredClone(nodes),
          tombstones,
        },
        workspaceSync: { protocolVersion: 2, mode: 'v2', revision, minRetainedRevision: '0' },
      };
    if (path.endsWith('/changes'))
      return { applicationId: projectId, mode: 'v2', revision, resetRequired: false, changes: [] };
    if (path.endsWith('/reconciliation') && options?.method === 'POST')
      return await post(structuredClone(options.body) as WorkspaceReconciliationCommand);
    if (path.endsWith('/reconciliation'))
      return {
        applicationId: projectId,
        revision,
        parentId: options?.query?.parentId ?? null,
        directories: [],
        items: candidates,
      };
    throw new Error(`Unexpected request: ${path}`);
  });
  const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
  const adapter = new LocodeSyncedVfsAdapter({
    applicationId: projectId,
    baseVfs,
    client: { request } as unknown as LocodeApiClient,
    scopeKey: projectId,
  });
  adapters.add(adapter);
  return {
    projectId,
    baseVfs,
    adapter,
    request,
    setCandidates: (items: WorkspaceReconciliationItem[]) => {
      candidates = items;
    },
    setNodes: (items: WorkspaceSyncManifestNode[]) => {
      nodes = items;
    },
    setTombstones: (items: Array<Record<string, unknown>>) => {
      tombstones = items;
    },
    getPost: () => post,
    setPost: (handler: typeof post) => {
      post = handler;
    },
    start: async () => {
      await adapter.initialize(projectId);
      await adapter.getSyncSummary(projectId);
      await adapter.flushPendingChanges(projectId);
      await new Promise((resolve) => setTimeout(resolve, 0));
      await adapter.flushPendingChanges(projectId);
      request.mockClear();
    },
  };
}

function candidate(index: number, fileType: FileType = 'page'): WorkspaceReconciliationItem {
  return {
    identity: `${fileType}-${index}`,
    fileType,
    remoteId: `remote-${index}`,
    name: `文件${index}`,
    proposedName: `文件${index}`,
    parentId: null,
    status: 'missing',
    fingerprint: `fingerprint-${index}`,
  };
}

function command(items: WorkspaceReconciliationItem[]): RemoteFileRecoveryRequest {
  return {
    previewRevision: '0',
    parentId: null,
    targets: items.map(({ identity, fingerprint }) => ({ identity, fingerprint })),
    idempotencyKey: crypto.randomUUID(),
  };
}

describe('workspace directory reconciliation', () => {
  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(async () => {
    for (const adapter of adapters) adapter.dispose();
    adapters.clear();
    await new Promise((resolve) => setTimeout(resolve, 0));
    disposeLocodeDraftLinkStore();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('classifies registered but locally hidden/missing nodes without loading any body', async () => {
    const f = fixture();
    await f.start();
    const visible = await f.baseVfs.createFile(
      f.projectId,
      null,
      '可见',
      'page',
      {},
      { id: 'visible' },
    );
    f.setCandidates([
      { ...candidate(1), status: 'registered', nodeId: visible.id },
      { ...candidate(2), status: 'registered', nodeId: 'absent' },
      { ...candidate(3), status: 'blocked', reason: '已删除' },
      candidate(4),
    ]);
    const read = vi.spyOn(f.baseVfs, 'readFile');
    const preview = await f.adapter.inspectRemoteFileRecovery(f.projectId);
    expect(preview.items.map((item) => item.status)).toEqual([
      'registered',
      'local-missing',
      'blocked',
      'missing',
    ]);
    expect(read).not.toHaveBeenCalled();
    expect(f.request.mock.calls.map(([path]) => path)).toEqual([
      `/app/workspace/${f.projectId}/reconciliation`,
    ]);
    f.adapter.dispose();
  });

  it('uses the current shared UI language for each inspection and recovery request', async () => {
    const f = fixture();
    await f.start();
    const previousLanguage = i18n.language;
    try {
      for (const [index, language] of ['en-US', 'zh-CN'].entries()) {
        await i18n.changeLanguage(language);
        const item = candidate(index);
        f.setCandidates([item]);
        const preview = await f.adapter.inspectRemoteFileRecovery(f.projectId);
        expect(f.request.mock.calls.at(-1)?.[1]?.headers).toMatchObject({
          'Accept-Language': language,
        });
        const result = await f.adapter.recoverRemoteFiles(f.projectId, {
          ...command([item]),
          previewRevision: preview.revision,
        });
        expect(result.items[0]?.status).toBe('recovered');
        expect(
          f.request.mock.calls.filter(([, options]) => options?.method === 'POST').at(-1)?.[1]
            ?.headers,
        ).toMatchObject({ 'Accept-Language': language });
      }
    } finally {
      await i18n.changeLanguage(previousLanguage);
    }
  });

  it('normalizes omitted FastJSON root parentId fields before creating a recovery command', async () => {
    const f = fixture();
    await f.start();
    const item = candidate(1, 'db');
    f.setCandidates([item]);
    const { parentId: _omittedRoot, ...wireItem } = item;
    expect(_omittedRoot).toBeNull();
    f.request.mockImplementationOnce(async () => ({
      applicationId: f.projectId,
      revision: '0',
      directories: [],
      items: [wireItem],
    }));
    const preview = await f.adapter.inspectRemoteFileRecovery(f.projectId);
    expect(preview.parentId).toBeNull();
    expect(preview.items[0]?.parentId).toBeNull();
    const result = await f.adapter.recoverRemoteFiles(f.projectId, {
      previewRevision: preview.revision,
      parentId: preview.parentId,
      targets: preview.items.map(({ identity, fingerprint }) => ({ identity, fingerprint })),
      idempotencyKey: crypto.randomUUID(),
    });
    expect(result.items[0]?.status).toBe('recovered');
    expect(
      f.request.mock.calls.find(([, options]) => options?.method === 'POST')?.[1]?.body,
    ).toMatchObject({ parentId: null });
  });

  it('recovers all supported types in sequential batches of 100 and then loads one full metadata snapshot', async () => {
    const f = fixture();
    await f.start();
    const fileTypes: FileType[] = [
      'page',
      'mobile',
      'react-page',
      'api',
      'flow',
      'db',
      'ontology',
      'md',
      'document',
    ];
    const candidates = Array.from({ length: 205 }, (_, index) =>
      candidate(index, fileTypes[index % fileTypes.length]!),
    );
    f.setCandidates(candidates);
    const result = await f.adapter.recoverRemoteFiles(f.projectId, command(candidates));
    const posts = f.request.mock.calls
      .filter(([path, options]) => path.endsWith('/reconciliation') && options?.method === 'POST')
      .map(([, options]) => options!.body as WorkspaceReconciliationCommand);
    expect(posts.map((post) => post.items.length)).toEqual([100, 100, 5]);
    expect(posts.map((post) => post.baseRevision)).toEqual(['0', '1', '2']);
    expect(result.items).toHaveLength(205);
    expect(result.items.every((item) => item.status === 'recovered')).toBe(true);
    expect(await f.adapter.listTree(f.projectId)).toHaveLength(205);
    expect(f.request.mock.calls.filter(([path]) => path.endsWith('/snapshot'))).toHaveLength(1);
    expect(f.request.mock.calls.some(([path]) => /contents|\/commit$|\/draft\//.test(path))).toBe(
      false,
    );
    expect(await f.baseVfs.listOutboxRecords(f.projectId)).toEqual([]);
    f.adapter.dispose();
  });

  it('replays the exact durable command after an uncertain timeout and rejects changed retry targets', async () => {
    const f = fixture();
    await f.start();
    const candidates = [candidate(1)];
    f.setCandidates(candidates);
    const apply = f.getPost();
    let receipt: WorkspaceReconciliationResult | undefined;
    f.setPost(async (input) => {
      if (!receipt) {
        receipt = await apply(input);
        throw new Error('请求超时');
      }
      return { ...receipt, idempotentReplay: true };
    });
    const input = command(candidates);
    const first = await f.adapter.recoverRemoteFiles(f.projectId, input);
    expect(first.items[0]?.status).toBe('unknown');
    f.adapter.dispose();
    const restarted = new LocodeSyncedVfsAdapter({
      applicationId: f.projectId,
      baseVfs: f.baseVfs,
      client: { request: f.request } as unknown as LocodeApiClient,
      scopeKey: f.projectId,
    });
    adapters.add(restarted);
    const retry = await restarted.recoverRemoteFiles(f.projectId, input);
    expect(retry.items[0]?.status).toBe('recovered');
    const posts = f.request.mock.calls.filter(([, options]) => options?.method === 'POST');
    expect(posts[0]?.[1]?.body).toEqual(posts[1]?.[1]?.body);
    expect(await restarted.listTree(f.projectId)).toHaveLength(1);
    await expect(
      restarted.recoverRemoteFiles(f.projectId, { ...input, parentId: 'changed' }),
    ).rejects.toThrow('原来的目录');
    expect(await f.baseVfs.listOutboxRecords(f.projectId)).toEqual([]);
    f.adapter.dispose();
  });

  it('keeps confirmed earlier batches when a later batch conflicts and does not submit later items', async () => {
    const f = fixture();
    await f.start();
    const candidates = Array.from({ length: 201 }, (_, index) => candidate(index));
    f.setCandidates(candidates);
    const apply = f.getPost();
    let calls = 0;
    f.setPost(async (input) => {
      calls += 1;
      if (calls === 2) throw new LocodeApiError('目录已变化，请重新检查', 409);
      return apply(input);
    });
    const result = await f.adapter.recoverRemoteFiles(f.projectId, command(candidates));
    expect(result.items.filter((item) => item.status === 'recovered')).toHaveLength(100);
    expect(result.items.filter((item) => item.status === 'failed')).toHaveLength(100);
    expect(result.items.filter((item) => item.status === 'skipped')).toHaveLength(1);
    expect(calls).toBe(2);
    f.adapter.dispose();
  });

  it('reports local refresh failure separately from confirmed remote recovery', async () => {
    const f = fixture();
    await f.start();
    const candidates = [candidate(1)];
    f.setCandidates(candidates);
    vi.spyOn(f.adapter, 'requestRemotePull').mockRejectedValueOnce(new Error('离线'));
    const result = await f.adapter.recoverRemoteFiles(f.projectId, command(candidates));
    expect(result.items[0]?.status).toBe('recovered');
    expect(result.refreshError).toContain('本地目录刷新失败');
    f.adapter.dispose();
  });

  it('repairs same-revision missing metadata using a full snapshot instead of empty changes', async () => {
    const f = fixture();
    await f.start();
    f.setNodes([
      {
        id: 'canonical',
        remoteId: 'remote',
        type: 'file',
        fileType: 'api',
        apiTaskType: 'P',
        name: '接口',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
      },
    ]);
    await f.adapter.requestRemotePull(f.projectId);
    expect(await f.adapter.listTree(f.projectId)).toEqual([]);
    f.request.mockClear();
    await f.adapter.requestRemotePull(f.projectId, { fresh: true, fullSnapshot: true });
    expect(await f.adapter.listTree(f.projectId)).toEqual([
      expect.objectContaining({ id: 'canonical', apiTaskType: 'P', contentCached: false }),
    ]);
    expect(f.request.mock.calls.map(([path]) => path)).toEqual([
      `/app/workspace/${f.projectId}/snapshot`,
    ]);
    f.adapter.dispose();
  });

  it('unhides only manifest_external registration and preserves pending local content', async () => {
    const f = fixture();
    await f.start();
    const body = { id: 'canonical', text: '本地未同步内容' };
    await f.baseVfs.createFile(f.projectId, null, '原名', 'md', body, { id: 'canonical' });
    await f.baseVfs.putFileSyncState(f.projectId, {
      fileId: 'canonical',
      fileType: 'md',
      remoteId: 'remote',
      status: 'pending',
      localRevision: 7,
      updatedAt: 1,
    });
    await saveLocodeDraftLink(
      {
        projectId: f.projectId,
        fileId: 'canonical',
        fileType: 'md',
        remoteId: 'remote',
        syncStatus: 'pending',
        visibility: 'recovery',
        orphanReason: 'manifest_external',
      },
      f.projectId,
    );
    f.setNodes([
      {
        id: 'canonical',
        remoteId: 'remote',
        type: 'file',
        fileType: 'md',
        name: '原名',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
      },
    ]);
    await f.adapter.requestRemotePull(f.projectId, { fresh: true, fullSnapshot: true });
    expect((await f.adapter.listTree(f.projectId)).map((node) => node.id)).toEqual(['canonical']);
    expect(await f.baseVfs.readFile(f.projectId, 'canonical')).toEqual(body);
    expect(await f.baseVfs.getFileSyncState(f.projectId, 'canonical')).toMatchObject({
      status: 'pending',
      localRevision: 7,
    });
    expect((await loadLocodeDraftLink(f.projectId, 'canonical', f.projectId))?.visibility).not.toBe(
      'recovery',
    );
    f.adapter.dispose();
  });

  it('makes a canonical alias visible while keeping the old body and outbox untouched and forbids implicit overwrite', async () => {
    const f = fixture();
    await f.start();
    const body = { id: 'old-local', text: '不可覆盖的本地副本' };
    await f.baseVfs.createFile(f.projectId, null, '计划', 'md', body, { id: 'old-local' });
    await f.baseVfs.putFileSyncState(f.projectId, {
      fileId: 'old-local',
      fileType: 'md',
      remoteId: 'remote',
      status: 'pending',
      localRevision: 9,
      updatedAt: 1,
    });
    await saveLocodeDraftLink(
      {
        projectId: f.projectId,
        fileId: 'old-local',
        fileType: 'md',
        remoteId: 'remote',
        syncStatus: 'pending',
        visibility: 'recovery',
        orphanReason: 'manifest_external',
      },
      f.projectId,
    );
    const outbox = {
      id: 'pending-operation',
      projectId: f.projectId,
      transactionId: 'transaction',
      aggregateIds: ['old-local'],
      state: 'pending' as const,
      payload: { unchanged: true },
      localRevisions: { 'old-local': 9 },
      attempts: 2,
      nextAttemptAt: 0,
      createdAt: 1,
      updatedAt: 1,
    };
    await f.baseVfs.putOutboxRecord(f.projectId, outbox);
    f.setNodes([
      {
        id: 'canonical',
        remoteId: 'remote',
        type: 'file',
        fileType: 'md',
        name: '计划',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
      },
    ]);
    await f.adapter.requestRemotePull(f.projectId, { fresh: true, fullSnapshot: true });
    expect((await f.adapter.listTree(f.projectId)).map((node) => node.id)).toEqual(['canonical']);
    expect(await f.adapter.readFile(f.projectId, 'old-local')).toEqual(body);
    expect(await f.baseVfs.getNode(f.projectId, 'old-local')).toMatchObject({
      name: '计划 (本地副本-old-local)',
    });
    expect(await f.baseVfs.listOutboxRecords(f.projectId)).toEqual([outbox]);
    await f.adapter.flushPendingChanges(f.projectId);
    expect(await f.baseVfs.listOutboxRecords(f.projectId)).toEqual([outbox]);
    const conflict = (await f.adapter.listConflicts(f.projectId)).find((item) =>
      item.id.startsWith('metadata-alias:'),
    )!;
    expect(conflict.remoteFileId).toBe('canonical');
    await expect(
      f.adapter.resolveConflict(f.projectId, conflict.id, 'accept-remote'),
    ).rejects.toThrow('不能直接覆盖');
    expect(await f.baseVfs.readFile(f.projectId, 'old-local')).toEqual(body);
    expect(f.request.mock.calls.some(([path]) => path.endsWith('/commit'))).toBe(false);
    await f.baseVfs.deleteFile(f.projectId, 'old-local');
    f.request.mockClear();
    await expect(f.adapter.readFile(f.projectId, 'old-local')).rejects.toThrow(
      '本地文件内容已丢失',
    );
    expect(f.request).not.toHaveBeenCalled();
    f.adapter.dispose();
  });

  it.each(['other-recovery-reason', 'tombstone'])(
    'does not expose %s files during a full refresh',
    async (scenario) => {
      const f = fixture();
      await f.start();
      await f.baseVfs.createFile(
        f.projectId,
        null,
        '保留隔离',
        'md',
        { text: '保留内容' },
        { id: 'hidden' },
      );
      await f.baseVfs.putFileSyncState(f.projectId, {
        fileId: 'hidden',
        fileType: 'md',
        remoteId: 'remote',
        status: 'recovery',
        localRevision: 4,
        updatedAt: 1,
      });
      await saveLocodeDraftLink(
        {
          projectId: f.projectId,
          fileId: 'hidden',
          fileType: 'md',
          remoteId: 'remote',
          syncStatus: 'synced',
          visibility: 'recovery',
          orphanReason: scenario === 'tombstone' ? 'manifest_external' : 'another_recovery_reason',
        },
        f.projectId,
      );
      f.setNodes([
        {
          id: 'hidden',
          remoteId: 'remote',
          type: 'file',
          fileType: 'md',
          name: '保留隔离',
          parentId: null,
          createdAt: 1,
          updatedAt: 1,
        },
      ]);
      if (scenario === 'tombstone')
        f.setTombstones([
          { id: 'hidden', remoteId: 'remote', fileType: 'md', deletedAt: new Date().toISOString() },
        ]);
      await f.adapter.requestRemotePull(f.projectId, { fresh: true, fullSnapshot: true });
      expect(await f.adapter.listTree(f.projectId)).toEqual([]);
      expect(await f.baseVfs.readFile(f.projectId, 'hidden')).toEqual({ text: '保留内容' });
    },
  );

  it('retains full-snapshot intent when waiting for an older incremental pull', async () => {
    const f = fixture();
    await f.start();
    const original = f.request.getMockImplementation()!;
    let finish!: (value: unknown) => void;
    f.request.mockImplementation(async (path, options) =>
      path.endsWith('/changes')
        ? await new Promise((resolve) => {
            finish = resolve;
          })
        : await original(path, options),
    );
    const old = f.adapter.requestRemotePull(f.projectId);
    await vi.waitFor(() => expect(finish).toBeDefined());
    f.setNodes([
      {
        id: 'late-node',
        remoteId: 'late-remote',
        type: 'file',
        fileType: 'page',
        name: '补齐文件',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
      },
    ]);
    const fresh = f.adapter.requestRemotePull(f.projectId, { fresh: true, fullSnapshot: true });
    finish({ mode: 'v2', revision: '0', resetRequired: false, changes: [] });
    await Promise.all([old, fresh]);
    expect((await f.adapter.listTree(f.projectId)).map((node) => node.id)).toEqual(['late-node']);
    expect(f.request.mock.calls.filter(([path]) => path.endsWith('/snapshot'))).toHaveLength(1);
  });

  it('does not start background body synchronization during an explicit full metadata refresh', async () => {
    const f = fixture();
    await f.start();
    const flush = vi.spyOn(WorkspaceSyncOutbox.prototype, 'flush');
    await f.adapter.requestRemotePull(f.projectId, { fresh: true, fullSnapshot: true });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(flush).not.toHaveBeenCalled();
  });

  it('does not apply a delayed recovery response after the adapter is disposed', async () => {
    const f = fixture();
    await f.start();
    let finish!: (value: WorkspaceReconciliationResult) => void;
    let sent!: WorkspaceReconciliationCommand;
    f.setPost(async (input) => {
      sent = input;
      return await new Promise((resolve) => {
        finish = resolve;
      });
    });
    const input = command([candidate(1)]);
    const pending = f.adapter.recoverRemoteFiles(f.projectId, input);
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(finish).toBeDefined());
    f.adapter.dispose();
    finish({
      applicationId: f.projectId,
      operationId: sent.operationId,
      revision: '1',
      items: [
        {
          identity: 'page-1',
          fileType: 'page',
          remoteId: 'remote-1',
          nodeId: 'canonical',
          status: 'recovered',
        },
      ],
    });
    await rejected;
    expect(f.request.mock.calls.some(([path]) => path.endsWith('/snapshot'))).toBe(false);
  });

  it('ignores a delayed inspection after disposal', async () => {
    const f = fixture();
    await f.start();
    let finish!: (value: unknown) => void;
    f.request.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = f.adapter.inspectRemoteFileRecovery(f.projectId);
    f.adapter.dispose();
    finish({
      applicationId: f.projectId,
      revision: '0',
      parentId: null,
      directories: [],
      items: [],
    });
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
