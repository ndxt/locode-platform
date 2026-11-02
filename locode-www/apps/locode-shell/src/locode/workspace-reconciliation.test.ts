import {
  IndexedDBFileSystemAdapter,
  workspaceArchivedAliasKey,
  type DocType,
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
  const receipts = new Map<string, WorkspaceReconciliationResult>();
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
        (node) => node.remoteId === candidate.remoteId && node.docType === candidate.docType,
      );
      const nodeId = existing?.id ?? `node-${identity}`;
      if (!existing)
        nodes.push({
          id: nodeId,
          remoteId: candidate.remoteId,
          type: 'file',
          docType: candidate.docType,
          name: candidate.proposedName,
          parentId: command.parentId,
          createdAt: 1,
          updatedAt: 1,
          nodeRevision: revision,
          contentRevision: revision,
        });
      return {
        identity,
        docType: candidate.docType,
        remoteId: candidate.remoteId,
        nodeId,
        status: existing ? ('existing' as const) : ('recovered' as const),
      };
    });
    return {
      applicationId: projectId,
      operationId: command.operationId,
      generation: '0',
      projectRevision: '0',
      revision,
      items,
    };
  };
  const request = vi.fn(async (path: string, options?: LocodeRequestOptions): Promise<unknown> => {
    if (path.includes('/operations/')) {
      const result = receipts.get(decodeURIComponent(path.split('/').pop()!));
      return result ? { status: 'committed', result } : { status: 'unknown' };
    }
    if (path.endsWith('/snapshot'))
      return {
        generation: '0',
        projectRevision: '0',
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
      return {
        applicationId: projectId,
        mode: 'v2',
        generation: '0',
        projectRevision: '0',
        revision,
        resetRequired: false,
        changes: [],
      };
    if (path.endsWith('/reconciliation') && options?.method === 'POST')
      return await post(structuredClone(options.body) as WorkspaceReconciliationCommand);
    if (path.endsWith('/reconciliation'))
      return {
        applicationId: projectId,
        generation: '0',
        projectRevision: '0',
        revision,
        parentId: options?.query?.parentId ?? null,
        directories: [],
        ...(options?.query?.scope ? { scope: options.query.scope } : {}),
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
    setRevision: (value: string) => {
      revision = value;
    },
    setReceipt: (id: string, result: WorkspaceReconciliationResult) => receipts.set(id, result),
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

function candidate(index: number, docType: DocType = 'page'): WorkspaceReconciliationItem {
  return {
    identity: `${docType}-${index}`,
    docType,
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
    expectedGeneration: '0',
    parentId: null,
    targets: items.map(({ identity, fingerprint }) => ({ identity, fingerprint })),
    idempotencyKey: crypto.randomUUID(),
  };
}

async function emptyAliasFixture() {
  const f = fixture();
  await f.start();
  await f.baseVfs.applyRemoteMetadataSnapshot(f.projectId, [
    {
      node: {
        id: 'old-local',
        name: '计划',
        type: 'file',
        docType: 'requirement',
        parentId: null,
        path: '/计划.md',
        createdAt: 1,
        updatedAt: 1,
      },
      state: {
        fileId: 'old-local',
        docType: 'requirement',
        remoteId: 'remote',
        status: 'clean',
        localRevision: 0,
        remoteNodeRevision: '1',
        updatedAt: 1,
      },
    },
  ]);
  await saveLocodeDraftLink(
    {
      projectId: f.projectId,
      fileId: 'old-local',
      docType: 'requirement',
      remoteId: 'remote',
      syncStatus: 'synced',
      visibility: 'recovery',
      orphanReason: 'manifest_external',
    },
    f.projectId,
  );
  const canonical: WorkspaceSyncManifestNode = {
    id: 'canonical',
    remoteId: 'remote',
    type: 'file',
    docType: 'requirement',
    name: '计划',
    parentId: null,
    createdAt: 1,
    updatedAt: 1,
    nodeRevision: '3',
  };
  f.setNodes([canonical]);
  await f.adapter.requestRemotePull(f.projectId, { fresh: true, fullSnapshot: true });
  const conflict = (await f.adapter.listConflicts(f.projectId))[0]!;
  expect(conflict).toMatchObject({ fileId: 'old-local', localContentMissing: true });
  f.request.mockClear();
  return { ...f, canonical, conflict };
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

  it('finishes cold bootstrap before scoped recovery takes the outbox lock', async () => {
    const f = fixture();
    // Initialize storage only: the adapter bootstrap has never been started.
    await f.baseVfs.initialize(f.projectId);
    const item = candidate(1, 'tableDesign');
    f.setCandidates([item]);
    const originalRecover = WorkspaceSyncOutbox.prototype.recover;
    let depth = 0;
    let attemptedNestedLock = false;
    vi.spyOn(WorkspaceSyncOutbox.prototype, 'recover').mockImplementation(async function <T>(
      this: WorkspaceSyncOutbox,
      task: () => Promise<T>,
      options: Parameters<WorkspaceSyncOutbox['recover']>[1] = {},
    ): Promise<T> {
      if (depth > 0) {
        attemptedNestedLock = true;
        // Fail deterministically rather than leaving the old non-reentrant lock deadlocked.
        throw new Error('bootstrap attempted to reacquire its held outbox lock');
      }
      depth++;
      try {
        return (await originalRecover.call(this, task, options)) as T;
      } finally {
        depth--;
      }
    });

    const result = await f.adapter.recoverRemoteFiles(f.projectId, {
      ...command([item]),
      scope: 'consistency',
    });

    expect(attemptedNestedLock).toBe(false);
    expect(result.refreshError).toBeUndefined();
    expect(result.items[0]?.status).toBe('recovered');
    const firstSnapshot = f.request.mock.calls.findIndex(([path]) => path.endsWith('/snapshot'));
    const firstRecoveryInspection = f.request.mock.calls.findIndex(([path]) =>
      path.endsWith('/reconciliation'),
    );
    expect(firstSnapshot).toBeGreaterThanOrEqual(0);
    expect(firstSnapshot).toBeLessThan(firstRecoveryInspection);
    expect(await f.adapter.listTree(f.projectId)).toEqual(
      expect.arrayContaining([expect.objectContaining({ remoteId: item.remoteId })]),
    );
  });

  it('consistency skips protected files and never flushes queued bodies', async () => {
    const f = fixture();
    await f.start();
    const first = {
      ...candidate(1, 'tableDesign'),
      nodeId: 'node-1',
      action: 'remove-stale' as const,
    };
    const second = {
      ...candidate(2, 'tableDesign'),
      nodeId: 'node-2',
      action: 'remove-stale' as const,
    };
    f.setCandidates([first, second]);
    const registration = f.adapter.registerReconciliationProtection(f.projectId, () => ({
      'node-1': '正在生成，已跳过',
    }));
    try {
      const preview = await f.adapter.inspectRemoteFileRecovery(f.projectId, {
        scope: 'consistency',
      });
      expect(preview.items[0]).toMatchObject({ status: 'blocked', reasonCode: 'protected' });
      const flush = vi.spyOn(f.adapter, 'flushPendingChanges');
      const result = await f.adapter.recoverRemoteFiles(f.projectId, {
        expectedGeneration: '0',
        scope: 'consistency',
        previewRevision: preview.revision,
        parentId: null,
        targets: [first, second].map(({ identity, fingerprint }) => ({ identity, fingerprint })),
        idempotencyKey: 'repair-safe',
      });
      expect(result.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ identity: first.identity, status: 'skipped' }),
        ]),
      );
      const posted = f.request.mock.calls.filter(([, options]) => options?.method === 'POST');
      expect(posted).toHaveLength(1);
      expect(
        (posted[0]![1]!.body as WorkspaceReconciliationCommand).items.map((item) => item.identity),
      ).toEqual([second.identity]);
      expect(flush).not.toHaveBeenCalled();
      expect(
        f.request.mock.calls.some(
          ([path]) => path.endsWith('/contents') || path.endsWith('/commit'),
        ),
      ).toBe(false);
    } finally {
      registration.dispose();
    }
  });

  it('rechecks protection after preview and stops uncertain replay without changing request identity', async () => {
    const f = fixture();
    await f.start();
    const item = {
      ...candidate(1, 'tableDesign'),
      nodeId: 'node-1',
      action: 'remove-stale' as const,
    };
    f.setCandidates([item]);
    let dirty = false;
    const source = f.adapter.registerReconciliationProtection(f.projectId, () =>
      dirty ? { 'node-1': '未保存' } : {},
    );
    try {
      const preview = await f.adapter.inspectRemoteFileRecovery(f.projectId, {
        scope: 'consistency',
      });
      const input = {
        ...command([item]),
        scope: 'consistency' as const,
        previewRevision: preview.revision,
      };
      f.setPost(async () => {
        throw new Error('response lost');
      });
      expect((await f.adapter.recoverRemoteFiles(f.projectId, input)).items[0]?.status).toBe(
        'unknown',
      );
      dirty = true;
      source.refresh();
      f.request.mockClear();
      expect((await f.adapter.recoverRemoteFiles(f.projectId, input)).items[0]?.status).toBe(
        'unknown',
      );
      expect(f.request.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(
        0,
      );
      f.setReceipt(`${input.idempotencyKey}:0`, {
        generation: '0',
        projectRevision: '0',
        applicationId: f.projectId,
        operationId: `${input.idempotencyKey}:0`,
        revision: '1',
        items: [
          {
            identity: item.identity,
            remoteId: item.remoteId,
            docType: item.docType,
            nodeId: 'node-1',
            action: 'remove-stale',
            status: 'recovered',
          },
        ],
      });
      expect((await f.adapter.recoverRemoteFiles(f.projectId, input)).items[0]?.status).toBe(
        'recovered',
      );
      expect(f.request.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(
        0,
      );
      await expect(f.adapter.writeFile(f.projectId, 'node-1', 'late save')).rejects.toThrow(
        '不能保存',
      );
    } finally {
      source.dispose();
    }
  });

  it('does not repair a file made dirty after a safe preview', async () => {
    const f = fixture();
    await f.start();
    const item = { ...candidate(1, 'tableDesign'), nodeId: 'node-1' };
    f.setCandidates([item]);
    const preview = await f.adapter.inspectRemoteFileRecovery(f.projectId, {
      scope: 'consistency',
    });
    const source = f.adapter.registerReconciliationProtection(f.projectId, () => ({
      'node-1': '后台标签正在生成',
    }));
    try {
      const result = await f.adapter.recoverRemoteFiles(f.projectId, {
        ...command([item]),
        scope: 'consistency',
        previewRevision: preview.revision,
      });
      expect(result.items).toEqual([
        { identity: item.identity, status: 'skipped', message: '后台标签正在生成' },
      ]);
      expect(f.request.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
    } finally {
      source.dispose();
    }
  });

  it('removes two stale database design nodes from the visible tree without sending bodies', async () => {
    const f = fixture();
    const nodes: WorkspaceSyncManifestNode[] = [1, 2, 3].map((index) => ({
      id: `db-node-${index}`,
      remoteId: `design-${index}`,
      type: 'file',

      docType: 'tableDesign',
      name: `设计${index}`,
      parentId: null,
      createdAt: 1,
      updatedAt: 1,
      nodeRevision: '0',
      contentRevision: '0',
    }));
    f.setNodes(nodes);
    await f.start();
    const candidates = [1, 2].map((index) => ({
      ...candidate(index, 'tableDesign'),
      nodeId: `db-node-${index}`,
      remoteId: `design-${index}`,
      action: 'remove-stale' as const,
    }));
    f.setCandidates(candidates);
    f.setPost(async (input) => {
      f.setRevision('1');
      f.setNodes([nodes[2]!]);
      f.setCandidates([]);
      return {
        generation: '0',
        projectRevision: '0',
        applicationId: f.projectId,
        operationId: input.operationId,
        revision: '1',
        items: candidates.map((item) => ({
          identity: item.identity,
          nodeId: item.nodeId,
          remoteId: item.remoteId,
          docType: item.docType,
          action: item.action,
          status: 'recovered',
        })),
      };
    });
    expect(await f.adapter.listTree(f.projectId)).toHaveLength(3);
    const result = await f.adapter.recoverRemoteFiles(f.projectId, {
      ...command(candidates),
      scope: 'consistency',
    });
    expect(result.items.map((item) => item.action)).toEqual(['remove-stale', 'remove-stale']);
    expect((await f.adapter.listTree(f.projectId)).map((node) => node.id)).toEqual(['db-node-3']);
    expect(
      (await f.adapter.inspectRemoteFileRecovery(f.projectId, { scope: 'consistency' })).items,
    ).toEqual([]);
    expect(f.request.mock.calls.some(([path]) => /contents|\/commit$|publish/.test(path))).toBe(
      false,
    );
    await expect(f.adapter.writeFile(f.projectId, 'db-node-1', { tables: [] })).rejects.toThrow(
      '不能保存',
    );
  });

  it('consistency keeps recycled registrations out of the local-missing category', async () => {
    const f = fixture();
    await f.start();
    f.setCandidates([{ ...candidate(1), status: 'registered', recycled: true, action: 'none' }]);
    const preview = await f.adapter.inspectRemoteFileRecovery(f.projectId, {
      scope: 'consistency',
    });
    expect(preview.items[0]!.status).toBe('registered');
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
    const item = candidate(1, 'tableDesign');
    f.setCandidates([item]);
    const { parentId: _omittedRoot, ...wireItem } = item;
    expect(_omittedRoot).toBeNull();
    f.request.mockImplementationOnce(async () => ({
      generation: '0',
      projectRevision: '0',
      applicationId: f.projectId,
      revision: '0',
      directories: [],
      items: [wireItem],
    }));
    const preview = await f.adapter.inspectRemoteFileRecovery(f.projectId);
    expect(preview.parentId).toBeNull();
    expect(preview.items[0]?.parentId).toBeNull();
    const result = await f.adapter.recoverRemoteFiles(f.projectId, {
      expectedGeneration: '0',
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

  it.each([undefined, 'consistency'] as const)(
    'recovers all supported types in batches of 100 with scope %s and one full snapshot',
    async (scope) => {
      const f = fixture();
      await f.start();
      const docTypes: DocType[] = [
        'page',
        'mobile',
        'react-page',
        'api',
        'flow',
        'tableDesign',
        'ontology',
        'requirement',
        'plan',
      ];
      const candidates = Array.from({ length: 205 }, (_, index) =>
        candidate(index, docTypes[index % docTypes.length]!),
      );
      f.setCandidates(candidates);
      const result = await f.adapter.recoverRemoteFiles(f.projectId, {
        ...command(candidates),
        ...(scope ? { scope } : {}),
      });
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
    },
  );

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
        docType: 'api',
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
    await f.baseVfs.createFile(f.projectId, null, '原名', 'requirement', body, { id: 'canonical' });
    await f.baseVfs.putFileSyncState(f.projectId, {
      fileId: 'canonical',
      docType: 'requirement',
      remoteId: 'remote',
      status: 'pending',
      localRevision: 7,
      updatedAt: 1,
    });
    await saveLocodeDraftLink(
      {
        projectId: f.projectId,
        fileId: 'canonical',
        docType: 'requirement',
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
        docType: 'requirement',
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
    await f.baseVfs.createFile(f.projectId, null, '计划', 'requirement', body, { id: 'old-local' });
    await f.baseVfs.putFileSyncState(f.projectId, {
      fileId: 'old-local',
      docType: 'requirement',
      remoteId: 'remote',
      status: 'pending',
      localRevision: 9,
      updatedAt: 1,
    });
    await saveLocodeDraftLink(
      {
        projectId: f.projectId,
        fileId: 'old-local',
        docType: 'requirement',
        remoteId: 'remote',
        syncStatus: 'pending',
        visibility: 'recovery',
        orphanReason: 'manifest_external',
      },
      f.projectId,
    );
    const outbox = {
      expectedGeneration: '0',
      id: 'pending-operation',
      projectId: f.projectId,
      transactionId: 'transaction',
      aggregateIds: ['old-local'],
      state: 'pending' as const,
      payload: { unchanged: true, expectedGeneration: '0' },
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
        docType: 'requirement',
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
    await expect(f.adapter.flushPendingChanges(f.projectId)).rejects.toMatchObject({
      code: 'WORKSPACE_SYNC_INCOMPLETE',
    });
    expect(await f.baseVfs.listOutboxRecords(f.projectId)).toEqual([outbox]);
    const conflict = (await f.adapter.listConflicts(f.projectId)).find((item) =>
      item.id.startsWith('metadata-alias:'),
    )!;
    expect(conflict.remoteFileId).toBe('canonical');
    await expect(
      f.adapter.resolveConflict(f.projectId, conflict.id, 'accept-remote'),
    ).rejects.toThrow();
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

  it('archives only an empty alias prompt, keeps the old-version guard and survives full refreshes', async () => {
    const f = await emptyAliasFixture();
    expect(f.conflict.reason).toContain('计划');
    expect(f.conflict.reason).toContain('没有正文');
    await f.adapter.resolveConflict(f.projectId, f.conflict.id, 'accept-remote');
    await f.adapter.resolveConflict(f.projectId, f.conflict.id, 'accept-remote');
    expect(
      await f.baseVfs.getWorkspaceMeta(f.projectId, workspaceArchivedAliasKey('old-local')),
    ).toMatchObject({ conflictId: f.conflict.id, remoteFileId: 'canonical' });
    expect(await f.baseVfs.getNode(f.projectId, 'old-local')).toBeDefined();
    expect(await f.baseVfs.listWorkspaceConflicts(f.projectId)).toHaveLength(1);
    expect(await f.baseVfs.listOutboxRecords(f.projectId)).toEqual([]);
    for (let count = 0; count < 2; count += 1) {
      await f.adapter.requestRemotePull(f.projectId, { fresh: true, fullSnapshot: true });
      expect((await f.adapter.getSyncDetails(f.projectId)).conflicts).toEqual([]);
      expect((await f.adapter.getSyncSummary(f.projectId)).conflicts).toBe(0);
      expect((await f.adapter.listTree(f.projectId)).map((node) => node.id)).toEqual(['canonical']);
    }
    expect(
      f.request.mock.calls.every(
        ([path, options]) => path.endsWith('/snapshot') && options?.method !== 'POST',
      ),
    ).toBe(true);
  });

  it.each(['body', 'pending', 'other-conflict', 'conflict-local'] as const)(
    'refuses alias archival with %s without removing local data',
    async (scenario) => {
      const f = await emptyAliasFixture();
      if (scenario === 'body') await f.baseVfs.writeFile(f.projectId, 'old-local', '本地修改');
      if (scenario === 'pending')
        await f.baseVfs.putOutboxRecord(f.projectId, {
          expectedGeneration: '0',
          id: 'pending',
          projectId: f.projectId,
          transactionId: 'tx',
          aggregateIds: ['old-local'],
          state: 'pending',
          payload: { unchanged: true, expectedGeneration: '0' },
          localRevisions: { 'old-local': 1 },
          attempts: 0,
          nextAttemptAt: 0,
          createdAt: 1,
          updatedAt: 1,
        });
      if (scenario === 'other-conflict')
        await f.baseVfs.putWorkspaceConflict(f.projectId, {
          id: 'other-conflict',
          projectId: f.projectId,
          fileId: 'old-local',
          operationId: 'other',
          reason: '另一个尚待处理的冲突',
          createdAt: 1,
        });
      if (scenario === 'conflict-local')
        await f.baseVfs.putWorkspaceConflict(f.projectId, {
          ...f.conflict,
          local: { content: '冲突记录中的唯一副本' },
        });
      await expect(
        f.adapter.resolveConflict(f.projectId, f.conflict.id, 'accept-remote'),
      ).rejects.toThrow();
      expect(
        await f.baseVfs.getWorkspaceMeta(f.projectId, workspaceArchivedAliasKey('old-local')),
      ).toBeUndefined();
      expect(
        (await f.adapter.listConflicts(f.projectId)).some((item) => item.id === f.conflict.id),
      ).toBe(true);
      if (scenario === 'body')
        expect(await f.baseVfs.readFile(f.projectId, 'old-local')).toBe('本地修改');
      if (scenario === 'pending')
        expect(await f.baseVfs.listOutboxRecords(f.projectId)).toHaveLength(1);
      if (scenario === 'conflict-local')
        expect((await f.baseVfs.listWorkspaceConflicts(f.projectId))[0]?.local).toEqual({
          content: '冲突记录中的唯一副本',
        });
    },
  );

  it.each(['missing', 'changed-identity', 'tombstone', 'duplicate-identity'] as const)(
    'requires a valid current canonical identity before archival: %s',
    async (scenario) => {
      const f = await emptyAliasFixture();
      if (scenario === 'missing') f.setNodes([]);
      if (scenario === 'changed-identity') f.setNodes([{ ...f.canonical, remoteId: 'other' }]);
      if (scenario === 'duplicate-identity')
        f.setNodes([f.canonical, { ...f.canonical, id: 'other' }]);
      if (scenario === 'tombstone')
        f.setTombstones([{ ...f.canonical, deletedAt: new Date().toISOString() }]);
      await expect(
        f.adapter.resolveConflict(f.projectId, f.conflict.id, 'accept-remote'),
      ).rejects.toThrow(/后台文件身份|重复的远端 id/);
      expect(
        await f.baseVfs.getWorkspaceMeta(f.projectId, workspaceArchivedAliasKey('old-local')),
      ).toBeUndefined();
    },
  );

  it('blocks archived IDs before reads fall back remotely or writes persist and keeps publication guarded', async () => {
    const f = await emptyAliasFixture();
    await f.adapter.resolveConflict(f.projectId, f.conflict.id, 'accept-remote');
    f.request.mockClear();
    for (const read of [
      () => f.adapter.readFile(f.projectId, 'old-local'),
      () => f.adapter.readFileVersioned(f.projectId, 'old-local'),
      () => f.adapter.readRemoteFile(f.projectId, 'old-local'),
      () => f.adapter.acceptRemoteFile(f.projectId, 'old-local'),
    ])
      await expect(read()).rejects.toThrow('本地文件内容已丢失');
    for (const write of [
      () => f.adapter.writeFile(f.projectId, 'old-local', '不能写入'),
      () => f.adapter.writeFileAtomic(f.projectId, 'old-local', '不能写入'),
      () => f.adapter.rename(f.projectId, 'old-local', '不应改名'),
      () => f.adapter.move(f.projectId, 'old-local', null),
      () => f.adapter.getResourcePublicationFileIds(f.projectId, 'old-local'),
      () => f.adapter.validateResourcePublication(f.projectId, 'old-local'),
    ])
      await expect(write()).rejects.toThrow('旧文件标识已归档');
    await expect(f.baseVfs.readFile(f.projectId, 'old-local')).rejects.toThrow();
    expect(await f.baseVfs.listOutboxRecords(f.projectId)).toEqual([]);
    expect(f.request).not.toHaveBeenCalled();
  });

  it('shows a late old-tab save again and retains the raw guard against automatic sending', async () => {
    const f = await emptyAliasFixture();
    await f.adapter.resolveConflict(f.projectId, f.conflict.id, 'accept-remote');
    await f.baseVfs.writeFile(f.projectId, 'old-local', '旧标签页晚到修改');
    const pending = {
      expectedGeneration: '0',
      id: 'late',
      projectId: f.projectId,
      transactionId: 'tx',
      aggregateIds: ['old-local'],
      state: 'pending' as const,
      payload: { unchanged: true, expectedGeneration: '0' },
      localRevisions: { 'old-local': 1 },
      attempts: 0,
      nextAttemptAt: 0,
      createdAt: 1,
      updatedAt: 1,
    };
    await f.baseVfs.putOutboxRecord(f.projectId, pending);
    f.request.mockClear();
    await expect(f.adapter.flushPendingChanges(f.projectId)).rejects.toMatchObject({
      code: 'WORKSPACE_SYNC_INCOMPLETE',
    });
    expect(await f.baseVfs.listOutboxRecords(f.projectId)).toEqual([pending]);
    expect((await f.adapter.getSyncDetails(f.projectId)).conflicts).toHaveLength(1);
    expect((await f.adapter.getSyncSummary(f.projectId)).conflicts).toBe(1);
    expect(await f.adapter.readFile(f.projectId, 'old-local')).toBe('旧标签页晚到修改');
    expect(f.request.mock.calls.some(([path]) => path.endsWith('/commit'))).toBe(false);
  });

  it('does not hide a late local copy stored only in the retained raw conflict', async () => {
    const f = await emptyAliasFixture();
    await f.adapter.resolveConflict(f.projectId, f.conflict.id, 'accept-remote');
    await f.baseVfs.putWorkspaceConflict(f.projectId, {
      ...f.conflict,
      local: { content: '旧客户端写入的冲突副本' },
    });
    expect((await f.adapter.getSyncDetails(f.projectId)).conflicts).toHaveLength(1);
    expect((await f.adapter.getSyncSummary(f.projectId)).conflicts).toBe(1);
    await expect(
      f.adapter.resolveConflict(f.projectId, f.conflict.id, 'accept-remote'),
    ).rejects.toThrow('仍有正文');
  });

  it('rejects a save queued while alias archival is checking the server before local persistence', async () => {
    const f = await emptyAliasFixture();
    const originalRequest = f.request.getMockImplementation()!;
    let releaseSnapshot!: () => void;
    let snapshotRequested = false;
    const gate = new Promise<void>((resolve) => {
      releaseSnapshot = resolve;
    });
    f.request.mockImplementation(async (path, options) => {
      if (path.endsWith('/snapshot')) {
        snapshotRequested = true;
        await gate;
      }
      return originalRequest(path, options);
    });
    const archive = f.adapter.resolveConflict(f.projectId, f.conflict.id, 'accept-remote');
    await vi.waitFor(() => expect(snapshotRequested).toBe(true));
    const save = f.adapter.writeFile(f.projectId, 'old-local', '尚未保存的编辑');
    const rejection = expect(save).rejects.toThrow('旧文件标识已归档');
    releaseSnapshot();
    await archive;
    await rejection;
    await expect(f.baseVfs.readFile(f.projectId, 'old-local')).rejects.toThrow();
    expect(await f.baseVfs.listOutboxRecords(f.projectId)).toEqual([]);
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
        'requirement',
        { text: '保留内容' },
        { id: 'hidden' },
      );
      await f.baseVfs.putFileSyncState(f.projectId, {
        fileId: 'hidden',
        docType: 'requirement',
        remoteId: 'remote',
        status: 'recovery',
        localRevision: 4,
        updatedAt: 1,
      });
      await saveLocodeDraftLink(
        {
          projectId: f.projectId,
          fileId: 'hidden',
          docType: 'requirement',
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
          docType: 'requirement',
          name: '保留隔离',
          parentId: null,
          createdAt: 1,
          updatedAt: 1,
        },
      ]);
      if (scenario === 'tombstone')
        f.setTombstones([
          {
            id: 'hidden',
            remoteId: 'remote',
            docType: 'requirement',
            deletedAt: new Date().toISOString(),
          },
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
        docType: 'page',
        name: '补齐文件',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
      },
    ]);
    const fresh = f.adapter.requestRemotePull(f.projectId, { fresh: true, fullSnapshot: true });
    finish({
      generation: '0',
      projectRevision: '0',
      mode: 'v2',
      revision: '0',
      resetRequired: false,
      changes: [],
    });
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
      generation: '0',
      projectRevision: '0',
      applicationId: f.projectId,
      operationId: sent.operationId,
      revision: '1',
      items: [
        {
          identity: 'page-1',
          docType: 'page',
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
      generation: '0',
      projectRevision: '0',
      applicationId: f.projectId,
      revision: '0',
      parentId: null,
      directories: [],
      items: [],
    });
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
