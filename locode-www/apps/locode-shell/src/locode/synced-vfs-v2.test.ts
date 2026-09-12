import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import { LocodeApiError, type LocodeApiClient, type LocodeRequestOptions } from './client';
import { disposeLocodeDraftLinkStore, saveLocodeDraftLink } from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import { UNCLASSIFIED_ROOT_ID } from './unclassified-files';
import type { WorkspaceSyncCommitCommand } from './workspace-sync-protocol';

describe('LocodeSyncedVfsAdapter workspace sync v2', () => {
  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
  });

  afterEach(() => {
    disposeLocodeDraftLinkStore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('saves unclassified content without registering a directory and preserves identity when moved', async () => {
    const projectId = 'unclassified-test';
    let revision = 1;
    let remoteEdit = false;
    let draft = {
      docId: 'doc-loose',
      docName: '说明',
      docType: 'requirement',
      docContent: '原文',
      applicationId: projectId,
    };
    const nodes: Array<Record<string, unknown>> = [];
    const commits: WorkspaceSyncCommitCommand[] = [];
    const snapshot = () => ({
      applicationId: projectId,
      mode: 'v2',
      revision: String(revision),
      minRetainedRevision: '1',
      fileTree: {
        version: 1,
        applicationId: projectId,
        updatedAt: new Date(0).toISOString(),
        nodes,
        tombstones: [],
      },
      workspaceSync: {
        protocolVersion: 2,
        mode: 'v2',
        revision: String(revision),
        minRetainedRevision: '1',
      },
    });
    const client = {
      request: vi.fn(async (path: string, options?: LocodeRequestOptions) => {
        if (path.endsWith('/snapshot')) return structuredClone(snapshot());
        if (path === `/app/document/list/${projectId}`) return [draft];
        if (path.endsWith('/contents:batch'))
          return { items: [{ remoteId: draft.docId, fileType: 'md', status: 'ok', draft }] };
        if (path.endsWith('/commit')) {
          const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
          commits.push(command);
          revision++;
          for (const op of command.operations) {
            if (op.draft) draft = { ...draft, ...op.draft };
            if (op.node && !op.unclassified) {
              const index = nodes.findIndex((node) => node.id === op.nodeId);
              if (index >= 0) nodes.splice(index, 1);
              nodes.push({
                ...op.node,
                nodeRevision: String(revision),
                contentRevision: String(revision),
              });
            }
          }
          return {
            status: 'committed',
            applicationId: projectId,
            operationId: command.operationId,
            transactionId: command.transactionId,
            revision: String(revision),
            fileTree: structuredClone(snapshot().fileTree),
            nodes: structuredClone(nodes),
            deletedNodeIds: [],
          };
        }
        if (path.endsWith('/changes'))
          return {
            ...snapshot(),
            resetRequired: false,
            changes: remoteEdit
              ? [
                  {
                    revision: String(revision),
                    operationId: 'remote-edit',
                    touchedNodeIds: [draft.docId],
                    nodes: [],
                    deletedNodeIds: [],
                    tombstones: [],
                    operations: [
                      {
                        kind: 'upsert',
                        nodeId: draft.docId,
                        remoteId: draft.docId,
                        fileType: 'md',
                        unclassified: true,
                      },
                    ],
                  },
                ]
              : [],
          };
        if (path.includes('/query') || path.includes('/recycle') || path.includes('/module/list'))
          return [];
        throw new Error(`unexpected request: ${path}`);
      }),
    } as unknown as LocodeApiClient;
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      client,
      workspaceSyncV2: true,
      baseVfs: new IndexedDBFileSystemAdapter({ scopeKey: projectId }),
      scopeKey: projectId,
    });
    try {
      await adapter.initialize(projectId);
      await adapter.getSyncSummary(projectId);
      expect(await adapter.listTree(projectId)).toContainEqual(
        expect.objectContaining({ id: draft.docId, parentId: UNCLASSIFIED_ROOT_ID }),
      );
      expect(
        vi.mocked(client.request).mock.calls.some(([path]) => path.endsWith('/contents:batch')),
      ).toBe(false);
      expect((await adapter.readFileVersioned(projectId, draft.docId)).content).toBe('原文');
      await adapter.writeFile(projectId, draft.docId, '修改');
      await adapter.flushPendingChanges(projectId);
      expect(commits.flatMap((command) => command.operations)).toContainEqual(
        expect.objectContaining({ kind: 'upsert', unclassified: true, nodeId: draft.docId }),
      );
      expect(nodes).toEqual([]);
      expect(draft.docContent).toBe('修改');
      expect(await adapter.readFile(projectId, draft.docId)).toBe('修改');
      draft.docContent = '远端修改';
      revision++;
      remoteEdit = true;
      await adapter.refreshRemoteFileTree(projectId);
      expect(await adapter.readFile(projectId, draft.docId)).toBe('远端修改');
      expect(nodes).toEqual([]);
      remoteEdit = false;
      await expect(adapter.rename(projectId, UNCLASSIFIED_ROOT_ID, '改名')).rejects.toThrow();
      const folder = await adapter.createDirectory(projectId, null, '文档');
      await adapter.move(projectId, draft.docId, folder.id);
      await adapter.flushPendingChanges(projectId);
      expect(nodes).toContainEqual(
        expect.objectContaining({ id: draft.docId, remoteId: draft.docId, parentId: folder.id }),
      );
      expect(nodes.some((node) => node.id === UNCLASSIFIED_ROOT_ID)).toBe(false);
    } finally {
      adapter.dispose();
    }
  });

  it('surfaces a paused V2 bootstrap failure in sync details while keeping local mode usable', async () => {
    let snapshotAttempts = 0;
    const client = {
      request: vi.fn(async (path: string) => {
        if (path === '/app/module/list/app-bootstrap-error') {
          return [
            {
              moduleId: 'app-bootstrap-error_files',
              applicationId: 'app-bootstrap-error',
              moduleName: '文件',
            },
            {
              moduleId: 'app-bootstrap-error_flow',
              applicationId: 'app-bootstrap-error',
              moduleName: '流程',
            },
            {
              moduleId: 'app-bootstrap-error_db',
              applicationId: 'app-bootstrap-error',
              moduleName: '数据资源',
            },
          ];
        }
        if (path === '/app/workspace/app-bootstrap-error/snapshot') {
          snapshotAttempts += 1;
          if (snapshotAttempts === 1) {
            throw new LocodeApiError('后台工作区暂时不可用', 503);
          }
          return {
            applicationId: 'app-bootstrap-error',
            mode: 'v2',
            revision: '1',
            minRetainedRevision: '1',
            fileTree: {
              version: 1,
              applicationId: 'app-bootstrap-error',
              updatedAt: new Date().toISOString(),
              nodes: [],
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
        throw new Error(`unexpected request: ${path}`);
      }),
    } as unknown as LocodeApiClient;
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-bootstrap-error',
      baseVfs: new IndexedDBFileSystemAdapter({ scopeKey: 'bootstrap-error-test' }),
      client,
      workspaceSyncV2: true,
      workspaceSyncBootstrapRetryMs: 10,
    });

    await adapter.initialize('project-bootstrap-error');
    const details = await adapter.getSyncDetails('project-bootstrap-error');

    expect(details.summary).toEqual(
      expect.objectContaining({
        mode: 'v2',
        lastError: '后台工作区暂时不可用',
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 25));
    const recovered = await adapter.getSyncDetails('project-bootstrap-error');
    expect(snapshotAttempts).toBe(2);
    expect(recovered.summary.lastError).toBeUndefined();
    adapter.dispose();
  });

  it.each([1, 100, 1000, 3000])(
    'loads only metadata for %i files and fetches only the opened file',
    async (count) => {
      const calls: Array<{ path: string; options?: LocodeRequestOptions }> = [];
      const now = Date.now();
      const client = {
        request: vi.fn(async (path: string, options?: LocodeRequestOptions) => {
          calls.push({ path, ...(options ? { options } : {}) });
          if (path === '/app/module/list/app-v2') {
            return [
              { moduleId: 'app-v2_files', applicationId: 'app-v2', moduleName: '文件' },
              { moduleId: 'app-v2_flow', applicationId: 'app-v2', moduleName: '流程' },
              { moduleId: 'app-v2_db', applicationId: 'app-v2', moduleName: '数据资源' },
            ];
          }
          if (path === '/app/workspace/app-v2/snapshot') {
            return {
              applicationId: 'app-v2',
              mode: 'v2',
              revision: '12',
              minRetainedRevision: '8',
              fileTree: {
                version: 1,
                applicationId: 'app-v2',
                updatedAt: new Date(now).toISOString(),
                nodes: [
                  {
                    id: 'page-remote',
                    type: 'file',
                    fileType: 'page',
                    name: '远端页面',
                    parentId: null,
                    remoteId: 'draft-remote',
                    remoteModuleId: 'app-v2_files',
                    createdAt: now,
                    updatedAt: now,
                    nodeRevision: '12',
                    contentRevision: '12',
                  },
                  ...Array.from({ length: count - 1 }, (_, index) => ({
                    id: `unopened-${index}`,
                    type: 'file',
                    fileType: index % 2 ? 'api' : 'page',
                    name: `未打开文件-${index}`,
                    parentId: null,
                    remoteId: `draft-unopened-${index}`,
                    remoteModuleId: 'app-v2_files',
                    createdAt: now,
                    updatedAt: now,
                    nodeRevision: '12',
                    contentRevision: '12',
                  })),
                ],
                tombstones: [],
              },
              workspaceSync: {
                protocolVersion: 2,
                mode: 'v2',
                revision: '12',
                minRetainedRevision: '8',
              },
            };
          }
          if (path === '/app/workspace/app-v2/contents:batch') {
            return {
              applicationId: 'app-v2',
              items: [
                {
                  remoteId: 'draft-remote',
                  fileType: 'page',
                  status: 'ok',
                  draft: {
                    pageId: 'draft-remote',
                    pageName: '远端页面',
                    pageDefinition: {
                      id: 'page-remote',
                      name: '远端页面',
                      body: [],
                    },
                    dataStructure: {},
                  },
                },
              ],
            };
          }
          throw new Error(`unexpected request: ${path}`);
        }),
      } as unknown as LocodeApiClient;
      const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: 'v2-test' });
      const adapter = new LocodeSyncedVfsAdapter({
        applicationId: 'app-v2',
        baseVfs,
        client,
        workspaceSyncV2: true,
      });

      await adapter.initialize('project-v2');
      await adapter.getSyncSummary('project-v2');

      const snapshot = await adapter.getSnapshot('project-v2');
      expect(snapshot.nodes.filter((node) => node.id !== UNCLASSIFIED_ROOT_ID)).toHaveLength(count);
      expect(snapshot.nodes).toContainEqual(
        expect.objectContaining({ id: UNCLASSIFIED_ROOT_ID, virtualKind: 'unclassified' }),
      );
      expect(snapshot.nodes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'page-remote',
            syncStatus: 'metadata-only',
            contentCached: false,
          }),
        ]),
      );
      expect(calls.some(({ path }) => /\/page\/info\/draft\/(?!query)/.test(path))).toBe(false);
      expect(calls.some(({ path }) => path.endsWith('/contents:batch'))).toBe(false);

      const [versionedRead, firstRead] = await Promise.all([
        adapter.readFileVersioned('project-v2', 'page-remote'),
        adapter.readFile('project-v2', 'page-remote'),
      ]);
      const secondRead = await adapter.readFile('project-v2', 'page-remote');
      expect(versionedRead.content).toEqual(firstRead);
      expect(firstRead).toEqual(expect.objectContaining({ id: 'draft-remote', name: '远端页面' }));
      expect(secondRead).toEqual(firstRead);
      expect(calls.filter(({ path }) => path.endsWith('/contents:batch'))).toHaveLength(1);
      expect(calls.some(({ path }) => /\/page\/info\/draft\/(?!query)/.test(path))).toBe(false);
      adapter.dispose();

      const restartCalls: string[] = [];
      const restartClient = {
        request: vi.fn(async (path: string) => {
          restartCalls.push(path);
          if (path === '/app/module/list/app-v2') {
            return [
              { moduleId: 'app-v2_files', applicationId: 'app-v2', moduleName: '文件' },
              { moduleId: 'app-v2_flow', applicationId: 'app-v2', moduleName: '流程' },
              { moduleId: 'app-v2_db', applicationId: 'app-v2', moduleName: '数据资源' },
            ];
          }
          if (path === '/app/workspace/app-v2/changes') {
            return {
              applicationId: 'app-v2',
              mode: 'v2',
              revision: '12',
              minRetainedRevision: '8',
              resetRequired: false,
              changes: [],
            };
          }
          throw new Error(`unexpected restart request: ${path}`);
        }),
      } as unknown as LocodeApiClient;
      const restarted = new LocodeSyncedVfsAdapter({
        applicationId: 'app-v2',
        baseVfs: new IndexedDBFileSystemAdapter({ scopeKey: 'v2-test' }),
        client: restartClient,
        workspaceSyncV2: true,
      });

      await restarted.initialize('project-v2');
      await restarted.getSyncSummary('project-v2');

      expect(restartCalls).toContain('/app/workspace/app-v2/changes');
      expect(restartCalls).not.toContain('/app/workspace/app-v2/snapshot');
      const restoredTree = await restarted.listTree('project-v2');
      expect(restoredTree.filter((node) => node.id !== UNCLASSIFIED_ROOT_ID)).toHaveLength(count);
      expect(restoredTree).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: 'page-remote' })]),
      );
      restarted.dispose();
    },
    20000,
  );

  it('excludes recovery files from snapshots and indexed search results used by agents', async () => {
    const scopeKey = 'tenant:recovery|user:agent';
    const projectId = 'project-recovery-visibility';
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey });
    const node = await baseVfs.createFile(
      projectId,
      null,
      '隔离页面',
      'page',
      { id: 'hidden-page', secretMarker: 'RECOVERY_ONLY_MARKER' },
      { id: 'hidden-page' },
    );
    await saveLocodeDraftLink(
      {
        projectId,
        fileId: node.id,
        fileType: 'page',
        remoteId: 'hidden-draft',
        syncStatus: 'synced',
        visibility: 'recovery',
      },
      scopeKey,
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs,
      client: { request: vi.fn() } as unknown as LocodeApiClient,
      scopeKey,
      workspaceSyncV2: true,
    });

    await expect(adapter.listTree(projectId)).resolves.toEqual([
      expect.objectContaining({ id: UNCLASSIFIED_ROOT_ID }),
    ]);
    await expect(adapter.getSnapshot(projectId)).resolves.toEqual(
      expect.objectContaining({ nodes: [expect.objectContaining({ id: UNCLASSIFIED_ROOT_ID })] }),
    );
    await expect(
      adapter.searchWorkspace(projectId, {
        kind: 'text',
        query: 'RECOVERY_ONLY_MARKER',
      }),
    ).resolves.toEqual(expect.objectContaining({ matches: [] }));

    adapter.dispose();
  });

  it('queues the metadata persisted by the atomic local write instead of stale pre-write metadata', async () => {
    const projectId = 'project-atomic-write';
    const applicationId = 'app-atomic-write';
    const originalUpdatedAt = Date.now() - 60_000;
    const remoteNode = {
      id: 'page-write',
      type: 'file' as const,
      fileType: 'page' as const,
      name: '待修改页面',
      parentId: null,
      remoteId: 'draft-write',
      remoteModuleId: `${applicationId}_files`,
      createdAt: originalUpdatedAt,
      updatedAt: originalUpdatedAt,
      nodeRevision: '1',
      contentRevision: '1',
    };
    let committed: WorkspaceSyncCommitCommand | undefined;
    const client = {
      request: vi.fn(async (path: string, options?: LocodeRequestOptions) => {
        if (path === `/app/module/list/${applicationId}`) {
          return [
            { moduleId: `${applicationId}_files`, applicationId, moduleName: '文件' },
            { moduleId: `${applicationId}_flow`, applicationId, moduleName: '流程' },
            { moduleId: `${applicationId}_db`, applicationId, moduleName: '数据资源' },
          ];
        }
        if (path === `/app/workspace/${applicationId}/snapshot`) {
          return {
            applicationId,
            mode: 'v2',
            revision: '1',
            minRetainedRevision: '1',
            fileTree: {
              version: 1,
              applicationId,
              updatedAt: new Date(originalUpdatedAt).toISOString(),
              nodes: [remoteNode],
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
        if (path === `/app/workspace/${applicationId}/commit`) {
          committed = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
          const node = committed.operations[0]?.node;
          return {
            status: 'committed',
            applicationId,
            operationId: committed.operationId,
            transactionId: committed.transactionId,
            revision: '2',
            nodes: node ? [{ ...node, nodeRevision: '2', contentRevision: '2' }] : [],
            deletedNodeIds: [],
          };
        }
        throw new Error(`unexpected request: ${path}`);
      }),
    } as unknown as LocodeApiClient;
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: 'atomic-write-test' });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId,
      baseVfs,
      client,
      scopeKey: 'atomic-write-test',
      workspaceSyncV2: true,
    });
    await adapter.initialize(projectId);
    await adapter.getSyncSummary(projectId);

    await adapter.writeFile(projectId, remoteNode.id, {
      id: remoteNode.id,
      name: remoteNode.name,
      body: [],
      marker: 'updated locally',
    });
    await adapter.flushPendingChanges(projectId);

    expect(committed?.operations).toHaveLength(1);
    expect(committed?.operations[0]).toEqual(
      expect.objectContaining({
        kind: 'upsert',
        node: expect.objectContaining({
          id: remoteNode.id,
          updatedAt: expect.any(Number),
        }),
      }),
    );
    expect(committed!.operations[0]!.node!.updatedAt).toBeGreaterThan(originalUpdatedAt);
    await expect(baseVfs.getNode(projectId, remoteNode.id)).resolves.toEqual(
      expect.objectContaining({
        updatedAt: committed!.operations[0]!.node!.updatedAt,
      }),
    );
    adapter.dispose();
  });

  it('repairs a missing local content row before accepting a remote conflict', async () => {
    const projectId = 'project-missing-content-conflict';
    const applicationId = 'app-missing-content-conflict';
    const now = Date.now();
    const remoteNode = {
      id: 'page-missing-content',
      type: 'file' as const,
      fileType: 'page' as const,
      name: '远端页面',
      parentId: null,
      remoteId: 'draft-missing-content',
      remoteModuleId: `${applicationId}_files`,
      createdAt: now,
      updatedAt: now,
      nodeRevision: '1',
      contentRevision: '1',
    };
    const contentRequests: string[] = [];
    const client = {
      request: vi.fn(async (path: string, options?: LocodeRequestOptions) => {
        if (path === `/app/module/list/${applicationId}`) {
          return [
            { moduleId: `${applicationId}_files`, applicationId, moduleName: '文件' },
            { moduleId: `${applicationId}_flow`, applicationId, moduleName: '流程' },
            { moduleId: `${applicationId}_db`, applicationId, moduleName: '数据资源' },
          ];
        }
        if (path === `/app/workspace/${applicationId}/snapshot`) {
          return {
            applicationId,
            mode: 'v2',
            revision: '1',
            minRetainedRevision: '1',
            fileTree: {
              version: 1,
              applicationId,
              updatedAt: new Date(now).toISOString(),
              nodes: [remoteNode],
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
        if (path === `/app/workspace/${applicationId}/contents:batch`) {
          const items = (options?.body ?? []) as Array<{ remoteId: string }>;
          contentRequests.push(...items.map((item) => item.remoteId));
          return {
            applicationId,
            items: items.map((item) => ({
              remoteId: item.remoteId,
              fileType: 'page',
              status: 'ok',
              draft: {
                pageId: item.remoteId,
                pageName: '远端页面',
                pageDefinition: {
                  id: item.remoteId,
                  name: '远端页面',
                  marker: 'remote-restored',
                  body: [],
                },
                dataStructure: {},
              },
            })),
          };
        }
        throw new Error(`unexpected request: ${path}`);
      }),
    } as unknown as LocodeApiClient;
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: 'missing-content-test' });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId,
      baseVfs,
      client,
      scopeKey: 'missing-content-test',
      workspaceSyncV2: true,
    });

    await adapter.initialize(projectId);
    await adapter.getSyncSummary(projectId);
    await baseVfs.putFileSyncState(projectId, {
      fileId: remoteNode.id,
      fileType: 'page',
      remoteId: remoteNode.remoteId,
      status: 'conflict',
      localRevision: 0,
      remoteNodeRevision: remoteNode.nodeRevision,
      remoteContentRevision: remoteNode.contentRevision,
      updatedAt: now,
    });
    await baseVfs.putWorkspaceConflict(projectId, {
      id: 'metadata-version:1:page-missing-content',
      projectId,
      fileId: remoteNode.id,
      operationId: 'snapshot:1',
      reason: '远端文件与本地未同步修改冲突，已保留本地版本',
      createdAt: now,
    });

    const details = await adapter.getSyncDetails(projectId);
    expect(details.conflicts).toEqual([
      expect.objectContaining({
        fileId: remoteNode.id,
        localContentMissing: true,
      }),
    ]);
    await expect(
      adapter.resolveConflict(projectId, details.conflicts[0]!.id, 'keep-local'),
    ).rejects.toMatchObject({ code: 'LOCAL_CONTENT_MISSING' });
    await expect(adapter.getSyncDetails(projectId)).resolves.toEqual(
      expect.objectContaining({ summary: expect.objectContaining({ conflicts: 1 }) }),
    );

    await adapter.resolveConflict(projectId, details.conflicts[0]!.id, 'accept-remote');
    expect(contentRequests).toEqual([remoteNode.remoteId]);
    await expect(baseVfs.readFile(projectId, remoteNode.id)).resolves.toEqual(
      expect.objectContaining({ marker: 'remote-restored' }),
    );
    await expect(adapter.getSyncDetails(projectId)).resolves.toEqual(
      expect.objectContaining({
        summary: expect.objectContaining({ conflicts: 0 }),
        conflicts: [],
      }),
    );

    adapter.dispose();
  });

  it('preserves a local file under a deterministic backup name when resolving a remote path conflict', async () => {
    const projectId = 'project-path-conflict';
    const applicationId = 'app-path-conflict';
    const now = Date.now();
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: 'path-conflict-test' });
    await baseVfs.createFile(
      projectId,
      null,
      '同名页面',
      'page',
      { id: 'local-page', name: '本地内容', body: [], marker: 'keep-me' },
      { id: 'local-page' },
    );
    const remoteNode = {
      id: 'remote-page',
      type: 'file' as const,
      fileType: 'page' as const,
      name: '同名页面',
      parentId: null,
      remoteId: 'remote-draft',
      remoteModuleId: `${applicationId}_files`,
      createdAt: now,
      updatedAt: now,
      nodeRevision: '1',
      contentRevision: '1',
    };
    let revision = 1;
    const client = {
      request: vi.fn(async (path: string, options?: LocodeRequestOptions) => {
        if (path === `/app/module/list/${applicationId}`) {
          return [
            { moduleId: `${applicationId}_files`, applicationId, moduleName: '文件' },
            { moduleId: `${applicationId}_flow`, applicationId, moduleName: '流程' },
            { moduleId: `${applicationId}_db`, applicationId, moduleName: '数据资源' },
          ];
        }
        if (path === `/app/workspace/${applicationId}/snapshot`) {
          return {
            applicationId,
            mode: 'v2',
            revision: String(revision),
            minRetainedRevision: '1',
            fileTree: {
              version: 1,
              applicationId,
              updatedAt: new Date(now).toISOString(),
              nodes: [remoteNode],
              tombstones: [],
            },
            workspaceSync: {
              protocolVersion: 2,
              mode: 'v2',
              revision: String(revision),
              minRetainedRevision: '1',
            },
          };
        }
        if (path === `/app/workspace/${applicationId}/commit`) {
          const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
          revision += 1;
          return {
            status: 'committed',
            applicationId,
            operationId: command.operationId,
            transactionId: command.transactionId,
            revision: String(revision),
            nodes: command.operations.flatMap((operation) =>
              operation.node
                ? [
                    {
                      ...operation.node,
                      nodeRevision: String(revision),
                      contentRevision: String(revision),
                    },
                  ]
                : [],
            ),
            deletedNodeIds: [],
          };
        }
        throw new Error(`unexpected request: ${path}`);
      }),
    } as unknown as LocodeApiClient;
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId,
      baseVfs,
      client,
      scopeKey: 'path-conflict-test',
      workspaceSyncV2: true,
    });
    await adapter.initialize(projectId);
    await expect(adapter.getSyncSummary(projectId)).resolves.toEqual(
      expect.objectContaining({ conflicts: 1 }),
    );
    const details = await adapter.getSyncDetails(projectId);
    expect(details.summary.conflicts).toBe(1);
    expect(details.conflicts).toEqual([
      expect.objectContaining({
        fileId: 'local-page',
        remoteFileId: 'remote-page',
      }),
    ]);

    await adapter.resolveConflict(projectId, details.conflicts[0]!.id, 'accept-remote');
    await expect(adapter.flushPendingChanges(projectId)).resolves.toEqual(
      expect.objectContaining({ conflicts: 0 }),
    );

    const nodes = await adapter.listTree(projectId);
    expect(nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'remote-page', name: '同名页面' }),
        expect.objectContaining({ id: 'local-page', name: '同名页面 (本地冲突)' }),
      ]),
    );
    await expect(adapter.readFile(projectId, 'local-page')).resolves.toEqual(
      expect.objectContaining({ marker: 'keep-me' }),
    );
    await expect(adapter.getSyncDetails(projectId)).resolves.toEqual(
      expect.objectContaining({
        summary: expect.objectContaining({ conflicts: 0 }),
        conflicts: [],
      }),
    );
    adapter.dispose();
  });

  it('commits an orphan restore inside the file-tree lock without re-entering the outbox lock', async () => {
    const projectId = 'project-orphan-restore';
    const applicationId = 'app-orphan-restore';
    let revision = 1;
    let serverFileTree: Record<string, unknown> = {
      version: 1,
      applicationId,
      updatedAt: new Date(0).toISOString(),
      nodes: [],
      tombstones: [],
    };
    const snapshot = () => ({
      applicationId,
      mode: 'v2',
      revision: String(revision),
      minRetainedRevision: '1',
      fileTree: structuredClone(serverFileTree),
      workspaceSync: {
        protocolVersion: 2,
        mode: 'v2',
        revision: String(revision),
        minRetainedRevision: '1',
      },
    });
    const commits: WorkspaceSyncCommitCommand[] = [];
    const client = {
      request: vi.fn(async (path: string, options?: LocodeRequestOptions) => {
        if (path === `/app/module/list/${applicationId}`) {
          return [
            { moduleId: `${applicationId}_files`, applicationId, moduleName: '文件' },
            { moduleId: `${applicationId}_flow`, applicationId, moduleName: '流程' },
            { moduleId: `${applicationId}_db`, applicationId, moduleName: '数据资源' },
          ];
        }
        if (path === `/app/workspace/${applicationId}/snapshot`) return snapshot();
        if (path === '/page/info/draft/query') {
          return {
            objList: [{ pageId: 'orphan-page', pageName: '孤儿页面' }],
            pageDesc: { totalRows: 1 },
          };
        }
        if (
          path === '/dde/info/draft/query' ||
          path === '/flow/define/draft/query' ||
          path === '/page/info/recycle' ||
          path === '/dde/info/recycle' ||
          path === '/flow/define/recycle' ||
          path.startsWith('/app/document/list/') ||
          path.startsWith('/app/document/recycle/')
        ) {
          return { objList: [], pageDesc: { totalRows: 0 } };
        }
        if (path === '/page/info/draft/orphan-page') {
          return {
            pageId: 'orphan-page',
            pageName: '孤儿页面',
            pageDefinition: { id: 'orphan-page', name: '孤儿页面', body: [] },
            dataStructure: {},
          };
        }
        if (path === `/app/workspace/${applicationId}/commit`) {
          const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
          commits.push(command);
          const manifest = command.operations[0]?.manifest;
          if (!manifest) throw new Error('replaceManifest payload missing');
          revision += 1;
          const rawNodes = Array.isArray(manifest.nodes) ? manifest.nodes : [];
          serverFileTree = {
            ...manifest,
            updatedAt: new Date().toISOString(),
            nodes: rawNodes.map((node) => ({
              ...(node as Record<string, unknown>),
              nodeRevision: String(revision),
              contentRevision: String(revision),
            })),
          };
          return {
            status: 'committed',
            applicationId,
            operationId: command.operationId,
            transactionId: command.transactionId,
            revision: String(revision),
            nodes: [],
            deletedNodeIds: [],
            fileTree: structuredClone(serverFileTree),
          };
        }
        throw new Error(`unexpected request: ${path}`);
      }),
    } as unknown as LocodeApiClient;
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId,
      baseVfs: new IndexedDBFileSystemAdapter({ scopeKey: 'orphan-restore-v2-test' }),
      client,
      scopeKey: 'orphan-restore-v2-test',
      workspaceSyncV2: true,
    });
    await adapter.initialize(projectId);
    await adapter.getSyncSummary(projectId);
    await adapter.scanRemoteOrphans(projectId);

    const restored = await Promise.race([
      adapter.restoreRemoteOrphans(projectId, ['orphan-page']),
      new Promise<never>((_resolve, reject) => {
        setTimeout(() => reject(new Error('orphan restore deadlocked')), 1_500);
      }),
    ]);

    expect(restored).toEqual({ succeededRemoteIds: ['orphan-page'], failures: [] });
    expect(commits).toHaveLength(1);
    expect(commits[0]).toEqual(
      expect.objectContaining({
        baseRevision: '1',
        operations: [expect.objectContaining({ kind: 'replaceManifest' })],
      }),
    );
    await expect(adapter.listTree(projectId)).resolves.toEqual([
      expect.objectContaining({ id: 'orphan-page', name: '孤儿页面' }),
      expect.objectContaining({ id: UNCLASSIFIED_ROOT_ID }),
    ]);
    adapter.dispose();
  });

  it('splits a large local batch delete into ordered server-safe commit batches', async () => {
    const projectId = 'project-large-delete';
    const applicationId = 'app-large-delete';
    const now = Date.now();
    const manifestNodes = Array.from({ length: 121 }, (_, index) => ({
      id: `page-${index}`,
      type: 'file' as const,
      fileType: 'page' as const,
      name: `页面 ${index}`,
      parentId: null,
      remoteId: `draft-${index}`,
      remoteModuleId: `${applicationId}_files`,
      createdAt: now,
      updatedAt: now,
      nodeRevision: '1',
      contentRevision: '1',
    }));
    const commits: WorkspaceSyncCommitCommand[] = [];
    let revision = 1;
    const client = {
      request: vi.fn(async (path: string, options?: LocodeRequestOptions) => {
        if (path === `/app/module/list/${applicationId}`) {
          return [
            {
              moduleId: `${applicationId}_files`,
              applicationId,
              moduleName: '文件',
            },
            {
              moduleId: `${applicationId}_flow`,
              applicationId,
              moduleName: '流程',
            },
            {
              moduleId: `${applicationId}_db`,
              applicationId,
              moduleName: '数据资源',
            },
          ];
        }
        if (path === `/app/workspace/${applicationId}/snapshot`) {
          return {
            applicationId,
            mode: 'v2',
            revision: '1',
            minRetainedRevision: '1',
            fileTree: {
              version: 1,
              applicationId,
              updatedAt: new Date(now).toISOString(),
              nodes: manifestNodes,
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
        if (path === `/app/workspace/${applicationId}/commit`) {
          const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
          commits.push(command);
          revision += 1;
          return {
            status: 'committed',
            applicationId,
            operationId: command.operationId,
            transactionId: command.transactionId,
            revision: String(revision),
            deletedNodeIds: command.operations.map((operation) => operation.nodeId),
          };
        }
        throw new Error(`unexpected request: ${path}`);
      }),
    } as unknown as LocodeApiClient;
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: 'large-delete-test' });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId,
      baseVfs,
      client,
      scopeKey: 'large-delete-test',
      workspaceSyncV2: true,
    });
    await adapter.initialize(projectId);
    await adapter.getSyncSummary(projectId);
    const workspaceNotifications: Array<{ recycleChanged?: boolean | undefined } | undefined> = [];
    const unsubscribe = adapter.subscribeWorkspace(projectId, (notification) => {
      workspaceNotifications.push(notification);
    });

    const result = await adapter.deleteNodes(
      projectId,
      manifestNodes.map((node) => node.id),
    );
    await adapter.flushPendingChanges(projectId);

    expect(result.failures).toEqual([]);
    expect(result.deletedNodeIds).toHaveLength(121);
    expect(result.recycleRefreshDeferred).toBe(true);
    expect(commits.map((command) => command.operations.length)).toEqual([50, 50, 21]);
    expect(commits.map((command) => command.baseRevision)).toEqual(['1', '2', '3']);
    expect(
      new Set(commits.flatMap((command) => command.operations.map((item) => item.nodeId))).size,
    ).toBe(121);
    await expect(adapter.listTree(projectId)).resolves.toEqual([
      expect.objectContaining({ id: UNCLASSIFIED_ROOT_ID }),
    ]);
    await expect(baseVfs.listOutboxRecords(projectId)).resolves.toEqual([]);
    expect(workspaceNotifications.some((notification) => notification?.recycleChanged)).toBe(true);

    unsubscribe();
    adapter.dispose();
  });

  it('stops lazy content indexing once the requested search page is satisfied', async () => {
    const projectId = 'project-search-short-circuit';
    const applicationId = 'app-search-short-circuit';
    const now = Date.now();
    const manifestNodes = Array.from({ length: 250 }, (_, index) => ({
      id: `search-page-${String(index).padStart(3, '0')}`,
      type: 'file' as const,
      fileType: 'page' as const,
      name: `搜索页面 ${String(index).padStart(3, '0')}`,
      parentId: null,
      remoteId: `search-draft-${index}`,
      remoteModuleId: `${applicationId}_files`,
      createdAt: now,
      updatedAt: now,
      nodeRevision: '1',
      contentRevision: '1',
    }));
    const contentBatches: string[][] = [];
    const client = {
      request: vi.fn(async (path: string, options?: LocodeRequestOptions) => {
        if (path === `/app/module/list/${applicationId}`) {
          return [
            { moduleId: `${applicationId}_files`, applicationId, moduleName: '文件' },
            { moduleId: `${applicationId}_flow`, applicationId, moduleName: '流程' },
            { moduleId: `${applicationId}_db`, applicationId, moduleName: '数据资源' },
          ];
        }
        if (path === `/app/workspace/${applicationId}/snapshot`) {
          return {
            applicationId,
            mode: 'v2',
            revision: '1',
            minRetainedRevision: '1',
            fileTree: {
              version: 1,
              applicationId,
              updatedAt: new Date(now).toISOString(),
              nodes: manifestNodes,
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
        if (path === `/app/workspace/${applicationId}/contents:batch`) {
          const items = (options?.body ?? []) as Array<{ remoteId: string; fileType: 'page' }>;
          contentBatches.push(items.map((item) => item.remoteId));
          return {
            applicationId,
            items: items.map((item) => ({
              remoteId: item.remoteId,
              fileType: item.fileType,
              status: 'ok',
              draft: {
                pageId: item.remoteId,
                pageName: item.remoteId,
                pageDefinition: {
                  id: item.remoteId,
                  name: item.remoteId,
                  marker: 'COMMON_SEARCH_MARKER',
                  body: [],
                },
                dataStructure: {},
              },
            })),
          };
        }
        throw new Error(`unexpected request: ${path}`);
      }),
    } as unknown as LocodeApiClient;
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId,
      baseVfs: new IndexedDBFileSystemAdapter({ scopeKey: 'search-short-circuit-test' }),
      client,
      scopeKey: 'search-short-circuit-test',
      workspaceSyncV2: true,
    });
    await adapter.initialize(projectId);
    await adapter.getSyncSummary(projectId);

    const result = await adapter.searchWorkspace(projectId, {
      kind: 'text',
      query: 'COMMON_SEARCH_MARKER',
      limit: 10,
    });

    expect(result.matches).toHaveLength(10);
    expect(result.complete).toBe(false);
    expect(result.nextCursor).toBe('10');
    expect(contentBatches).toHaveLength(4);
    expect(contentBatches.flat()).toHaveLength(200);
    expect(contentBatches.every((batch) => batch.length <= 50)).toBe(true);

    adapter.dispose();
  });

  it('rebases every operation in a conflicted batch delete when keeping the local deletion', async () => {
    const projectId = 'project-delete-conflict';
    const applicationId = 'app-delete-conflict';
    const now = Date.now();
    const nodesForRevision = (revision: string) =>
      ['first', 'second'].map((suffix, index) => ({
        id: `delete-${suffix}`,
        type: 'file' as const,
        fileType: 'page' as const,
        name: `待删除页面 ${index + 1}`,
        parentId: null,
        remoteId: `delete-draft-${suffix}`,
        remoteModuleId: `${applicationId}_files`,
        createdAt: now,
        updatedAt: now,
        nodeRevision: revision,
        contentRevision: revision,
      }));
    let snapshotRevision = '1';
    const commits: WorkspaceSyncCommitCommand[] = [];
    const client = {
      request: vi.fn(async (path: string, options?: LocodeRequestOptions) => {
        if (path === `/app/module/list/${applicationId}`) {
          return [
            { moduleId: `${applicationId}_files`, applicationId, moduleName: '文件' },
            { moduleId: `${applicationId}_flow`, applicationId, moduleName: '流程' },
            { moduleId: `${applicationId}_db`, applicationId, moduleName: '数据资源' },
          ];
        }
        if (path === `/app/workspace/${applicationId}/snapshot`) {
          return {
            applicationId,
            mode: 'v2',
            revision: snapshotRevision,
            minRetainedRevision: '1',
            fileTree: {
              version: 1,
              applicationId,
              updatedAt: new Date(now).toISOString(),
              nodes: nodesForRevision(snapshotRevision),
              tombstones: [],
            },
            workspaceSync: {
              protocolVersion: 2,
              mode: 'v2',
              revision: snapshotRevision,
              minRetainedRevision: '1',
            },
          };
        }
        if (path === `/app/workspace/${applicationId}/commit`) {
          const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
          commits.push(command);
          if (commits.length === 1) {
            snapshotRevision = '2';
            throw new LocodeApiError('远端版本冲突', 409, {
              message: '远端版本冲突',
              currentRevision: '2',
            });
          }
          return {
            status: 'committed',
            applicationId,
            operationId: command.operationId,
            transactionId: command.transactionId,
            revision: '3',
            deletedNodeIds: command.operations.map((operation) => operation.nodeId),
          };
        }
        throw new Error(`unexpected request: ${path}`);
      }),
    } as unknown as LocodeApiClient;
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId,
      baseVfs: new IndexedDBFileSystemAdapter({ scopeKey: 'delete-conflict-test' }),
      client,
      scopeKey: 'delete-conflict-test',
      workspaceSyncV2: true,
    });
    await adapter.initialize(projectId);
    await adapter.getSyncSummary(projectId);
    await adapter.deleteNodes(
      projectId,
      nodesForRevision('1').map((node) => node.id),
    );
    await adapter.flushPendingChanges(projectId);
    const conflicted = await adapter.getSyncDetails(projectId);

    expect(conflicted.conflicts).toHaveLength(1);
    await adapter.resolveConflict(projectId, conflicted.conflicts[0]!.id, 'keep-local');
    await adapter.flushPendingChanges(projectId);

    expect(commits).toHaveLength(2);
    expect(commits[1]).toEqual(
      expect.objectContaining({
        baseRevision: '2',
        operations: expect.arrayContaining([
          expect.objectContaining({
            kind: 'delete',
            nodeId: 'delete-first',
            expectedNodeRevision: '2',
            expectedContentRevision: '2',
          }),
          expect.objectContaining({
            kind: 'delete',
            nodeId: 'delete-second',
            expectedNodeRevision: '2',
            expectedContentRevision: '2',
          }),
        ]),
      }),
    );
    await expect(adapter.listTree(projectId)).resolves.toEqual([
      expect.objectContaining({ id: UNCLASSIFIED_ROOT_ID }),
    ]);
    const resolved = await adapter.getSyncDetails(projectId);
    expect(resolved.operations).toEqual([]);
    expect(resolved.conflicts).toEqual([]);

    adapter.dispose();
  });
  it.each([
    { fileType: 'md' as const, docType: 'requirement', original: '# Before', updated: '# After' },
    {
      fileType: 'db' as const,
      docType: 'tableDesign',
      original: { tables: [] },
      updated: { tables: [{ name: 'orders' }] },
    },
    {
      fileType: 'document' as const,
      docType: 'ontology',
      original: { entities: [] },
      updated: { entities: ['order'] },
    },
  ])(
    'loads, saves and recycles $docType through typed workspace operations',
    async ({ fileType, docType, original, updated }) => {
      const id = '0123456789abcdef0123456789abcdef';
      const node = {
        id,
        remoteId: id,
        type: 'file',
        fileType,
        docType,
        name: 'Design',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
        nodeRevision: '1',
        contentRevision: '1',
      };
      const commits: WorkspaceSyncCommitCommand[] = [];
      let revision = 1;
      const client = {
        request: vi.fn(async (path: string, options?: LocodeRequestOptions) => {
          if (path.endsWith('/snapshot'))
            return {
              applicationId: 'app-doc',
              mode: 'v2',
              revision: '1',
              minRetainedRevision: '1',
              fileTree: {
                version: 1,
                applicationId: 'app-doc',
                updatedAt: '',
                nodes: [node],
                tombstones: [],
              },
              workspaceSync: {
                protocolVersion: 2,
                mode: 'v2',
                revision: '1',
                minRetainedRevision: '1',
              },
            };
          if (path.endsWith('/contents:batch'))
            return {
              applicationId: 'app-doc',
              items: [
                {
                  remoteId: id,
                  fileType,
                  status: 'ok',
                  draft: {
                    docId: id,
                    applicationId: 'app-doc',
                    docType,
                    docContent: typeof original === 'string' ? original : JSON.stringify(original),
                  },
                },
              ],
            };
          if (path.endsWith('/commit')) {
            const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
            commits.push(command);
            revision += 1;
            return {
              status: 'committed',
              applicationId: 'app-doc',
              operationId: command.operationId,
              transactionId: command.transactionId,
              revision: String(revision),
              nodes: command.operations
                .filter((op) => op.kind !== 'delete')
                .map((op) => ({
                  ...op.node,
                  nodeRevision: String(revision),
                  contentRevision: String(revision),
                })),
              deletedNodeIds: command.operations
                .filter((op) => op.kind === 'delete')
                .map((op) => op.nodeId),
            };
          }
          throw new Error(`Unexpected request: ${path}`);
        }),
      } as unknown as LocodeApiClient;
      const adapter = new LocodeSyncedVfsAdapter({
        applicationId: 'app-doc',
        client,
        baseVfs: new IndexedDBFileSystemAdapter({ scopeKey: `document-${fileType}` }),
        workspaceSyncV2: true,
      });
      try {
        await adapter.initialize('project-doc');
        expect(await adapter.readFile('project-doc', id)).toEqual(original);
        await adapter.writeFile('project-doc', id, updated);
        await adapter.flushPendingChanges('project-doc');
        const saved = commits
          .flatMap((command) => command.operations)
          .find((op) => op.kind === 'upsert')!;
        expect(saved.node?.docType).toBe(docType);
        expect(saved.draft?.docContent).toBe(
          typeof updated === 'string' ? updated : JSON.stringify(updated),
        );
        expect(saved.publish).toBe(false);
        await adapter.deleteFile('project-doc', id);
        await adapter.flushPendingChanges('project-doc');
        expect(commits.flatMap((command) => command.operations)).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ kind: 'delete', fileType, remoteId: id }),
          ]),
        );
      } finally {
        adapter.dispose();
      }
    },
  );
});
