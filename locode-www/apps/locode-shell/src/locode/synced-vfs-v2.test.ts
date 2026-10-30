import {
  IndexedDBFileSystemAdapter,
  registerWorkspaceProtection,
  assertWorkspaceWritable,
  resolveFileIdentity,
  workspaceArchivedAliasKey,
} from '@shenbi/editor-core';
import type { PluginFileSystemService, PluginPersistenceService } from '@shenbi/editor-plugin-api';
import {
  createEmptyDatabaseDocument,
  DatabaseEditSessions,
} from '@shenbi/editor-plugin-database-er';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocodeApiError, type LocodeApiClient, type LocodeRequestOptions } from './client';
import {
  disposeLocodeDraftLinkStore,
  loadLocodeDraftLink,
  saveLocodeDraftLink,
} from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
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

  it('retains native document module ownership through cached snapshots and incremental metadata without body reads', async () => {
    const projectId = 'ontology-native-module';
    let revision = '1';
    let moduleId = 'sales';
    const node = () => ({
      id: 'model',
      remoteId: 'native-model',
      remoteModuleId: moduleId,
      type: 'file',

      docType: 'ontology' as const,
      name: 'Group',
      parentId: null,
      createdAt: 1,
      updatedAt: 1,
      nodeRevision: revision,
      contentRevision: '1',
    });
    const request = vi.fn(async (path: string) => {
      if (path.endsWith('/snapshot'))
        return {
          applicationId: projectId,
          generation: '0',
          projectRevision: '0',
          mode: 'v2',
          revision,
          minRetainedRevision: '0',
          fileTree: { version: 1, applicationId: projectId, nodes: [node()] },
          workspaceSync: { protocolVersion: 2, mode: 'v2', revision, minRetainedRevision: '0' },
        };
      if (path.endsWith('/changes'))
        return {
          applicationId: projectId,
          generation: '0',
          projectRevision: '0',
          mode: 'v2',
          revision,
          minRetainedRevision: '0',
          resetRequired: false,
          changes: [
            {
              revision,
              operationId: 'native-metadata',
              transactionId: 'native-metadata',
              touchedNodeIds: ['model'],
              nodes: [node()],
              deletedNodeIds: [],
              operations: [],
            },
          ],
        };
      throw new Error(`Unexpected network read: ${path}`);
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs: new IndexedDBFileSystemAdapter({ scopeKey: projectId }),
      client: { request } as unknown as LocodeApiClient,
      scopeKey: projectId,
    });
    try {
      await adapter.initialize(projectId);
      await adapter.captureReadyProjectGeneration(projectId);
      await adapter.getSyncSummary(projectId);
      expect((await adapter.listTree(projectId))[0]).toMatchObject({
        remoteModuleId: 'sales',
        contentCached: false,
      });
      moduleId = 'support';
      revision = '2';
      await adapter.requestRemotePull(projectId);
      expect((await adapter.listTree(projectId))[0]).toMatchObject({
        remoteModuleId: 'support',
        contentCached: false,
      });
      expect(
        request.mock.calls.some(
          ([path]) => path.includes('contents:batch') || path.includes('/document/'),
        ),
      ).toBe(false);
    } finally {
      adapter.dispose();
    }
  });

  it.each([
    { cachedVersion: 2, resume: 'restart' },
    { cachedVersion: 3, resume: 'restart' },
    { cachedVersion: 2, resume: 'pull' },
    { cachedVersion: 3, resume: 'pull' },
  ] as const)(
    'refreshes unconfirmed module metadata at an unchanged revision ($cachedVersion, $resume)',
    async ({ cachedVersion, resume }) => {
      const projectId = `ontology-module-upgrade-${cachedVersion}-${resume}`;
      let enriched = false;
      const node = {
        id: 'model',
        remoteId: 'native-model',
        type: 'file',

        docType: 'ontology' as const,
        name: 'Group',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
        nodeRevision: '1',
        contentRevision: '1',
      };
      const request = vi.fn(async (path: string) => {
        if (path.endsWith('/snapshot'))
          return {
            applicationId: projectId,
            generation: '0',
            projectRevision: '0',
            mode: 'v2',
            revision: '1',
            minRetainedRevision: '0',
            fileTree: {
              version: 1,
              applicationId: projectId,
              nodes: [{ ...node, ...(enriched ? { remoteModuleId: '' } : {}) }],
            },
            workspaceSync: {
              protocolVersion: 2,
              mode: 'v2',
              revision: '1',
              minRetainedRevision: '0',
            },
          };
        if (path.includes('/changes'))
          return {
            applicationId: projectId,
            generation: '0',
            projectRevision: '0',
            mode: 'v2',
            revision: '1',
            resetRequired: false,
            changes: [],
          };
        throw new Error(`Unexpected body request: ${path}`);
      });
      const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
      const read = vi.spyOn(baseVfs, 'readFile');
      const create = () =>
        new LocodeSyncedVfsAdapter({
          applicationId: projectId,
          baseVfs,
          client: { request } as unknown as LocodeApiClient,
          scopeKey: projectId,
        });
      let adapter = create();
      try {
        await adapter.initialize(projectId);
        await adapter.captureReadyProjectGeneration(projectId);
        await adapter.getSyncSummary(projectId);
        expect(
          await baseVfs.getWorkspaceMeta(projectId, 'workspace-sync:api-metadata-version'),
        ).toBe(2);
        // Reproduce both an ordinary incomplete upgrade and a cache incorrectly
        // marked complete before the backend supplied native ownership.
        await baseVfs.putWorkspaceMeta(projectId, {
          key: 'workspace-sync:api-metadata-version',
          value: cachedVersion,
          updatedAt: 1,
        });
        enriched = true;
        request.mockClear();
        if (resume === 'restart') {
          adapter.dispose();
          adapter = create();
          await adapter.initialize(projectId);
          await adapter.captureReadyProjectGeneration(projectId);
          await adapter.getSyncSummary(projectId);
        } else await adapter.requestRemotePull(projectId);
        expect((await adapter.listTree(projectId))[0]).toMatchObject({
          remoteModuleId: '',
          contentCached: false,
        });
        expect(
          await baseVfs.getWorkspaceMeta(projectId, 'workspace-sync:api-metadata-version'),
        ).toBe(3);
        expect(request.mock.calls.filter(([path]) => path.endsWith('/snapshot'))).toHaveLength(1);
        expect(read).not.toHaveBeenCalled();

        const cachedTree = vi.spyOn(baseVfs, 'listTree');
        cachedTree.mockRejectedValueOnce(new Error('Cached inventory unavailable'));
        await expect(adapter.requestRemotePull(projectId)).rejects.toThrow(
          'Cached inventory unavailable',
        );
        cachedTree.mockRestore();
        adapter.dispose();
        request.mockClear();
        adapter = create();
        await adapter.initialize(projectId);
        await adapter.captureReadyProjectGeneration(projectId);
        await adapter.getSyncSummary(projectId);
        expect(request.mock.calls.some(([path]) => path.endsWith('/snapshot'))).toBe(false);
        expect((await adapter.listTree(projectId))[0]?.remoteModuleId).toBe('');
      } finally {
        adapter.dispose();
        baseVfs.dispose();
      }
    },
  );

  it('coordinates database table maintenance with inactive and in-flight editor protection without body reads', async () => {
    const projectId = 'database-protection';
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
    const request = vi.fn(async () => {
      throw new Error('No network allowed');
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs,
      client: { request } as unknown as LocodeApiClient,
      scopeKey: projectId,
    });
    const scope = adapter.databaseDesignProtectionScope(projectId);
    const reader = vi.spyOn(baseVfs, 'readFile');
    const protection = registerWorkspaceProtection(scope, () => ({
      'dbtable:["db-a","USERS"]': 'inactive unsaved buffer',
    }));
    try {
      await adapter.withDatabaseDesignProtection(
        projectId,
        [
          { resourceId: 'db-a', tableName: 'USERS' },
          { resourceId: 'db-b', tableName: 'USERS' },
        ],
        async (blocked) => {
          expect(blocked).toEqual({ '["db-a","USERS"]': 'inactive unsaved buffer' });
          expect(() => assertWorkspaceWritable(scope, 'dbtable:["db-b","USERS"]')).toThrow();
        },
      );
      expect(() => assertWorkspaceWritable(scope, 'dbtable:["db-b","USERS"]')).not.toThrow();
      expect(reader).not.toHaveBeenCalled();
      expect(request).not.toHaveBeenCalled();
    } finally {
      protection.dispose();
      adapter.dispose();
    }
  });

  it('database design operations ignore editor unsaved-session protection but keep other reasons', async () => {
    const projectId = 'database-protection-unsaved-session';
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
    const request = vi.fn(async () => {
      throw new Error('No network allowed');
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs,
      client: { request } as unknown as LocodeApiClient,
      scopeKey: projectId,
    });
    const scope = adapter.databaseDesignProtectionScope(projectId);
    const protection = registerWorkspaceProtection(scope, () => ({
      // 编辑器会话未保存类：发布读服务器已保存草稿、不碰本地会话，
      // 不得阻断——否则不可见的脏会话会让发布永远跳过且无解除入口。
      'dbtable:["db-a","USERS"]': '编辑会话有未保存修改，已跳过',
      'dbresource:db-b': '文件有未保存修改，已跳过',
      // 其他保护语义不变：仍然阻断。
      'dbtable:["db-a","ORDERS"]': '表结构正在保存，已跳过',
    }));
    try {
      await adapter.withDatabaseDesignProtection(
        projectId,
        [
          { resourceId: 'db-a', tableName: 'USERS' },
          { resourceId: 'db-b', tableName: 'USERS' },
          { resourceId: 'db-a', tableName: 'ORDERS' },
        ],
        async (blocked) => {
          expect(blocked).toEqual({ '["db-a","ORDERS"]': '表结构正在保存，已跳过' });
        },
      );
      expect(request).not.toHaveBeenCalled();
    } finally {
      protection.dispose();
      adapter.dispose();
    }
  });

  it('allows saved table operations in an unsaved cross-database design while protecting table buffers', async () => {
    const projectId = 'database-protection-unsaved-membership';
    const fileId = 'unsaved-design';
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
    await baseVfs.initialize(projectId);
    const savedContent = { resources: [{ resourceId: 'db-b' }], tables: [] };
    await baseVfs.createFile(projectId, null, fileId, 'tableDesign', savedContent, { id: fileId });
    const request = vi.fn(async () => {
      throw new Error('No network allowed');
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs,
      client: { request } as unknown as LocodeApiClient,
      scopeKey: projectId,
    });
    const scope = adapter.databaseDesignProtectionScope(projectId);
    const dirtyFiles = new Set([fileId]);
    const sessions = new DatabaseEditSessions(
      () => new Set([fileId]),
      (id) => dirtyFiles.add(id),
      (id) => dirtyFiles.has(id),
    );
    const disposeSessions = sessions.connect(() => () => {});
    const document = createEmptyDatabaseDocument('unsaved design');
    document.id = fileId;
    document.protectionScope = scope;
    document.resources = [
      { resourceId: 'db-b', resourceName: 'Original' },
      { resourceId: 'db-a', resourceName: 'New table database' },
    ];
    sessions.trackDesign(fileId, document);
    const buffer = sessions.acquire(fileId, 'db-a', 'NEW_TABLE', scope);
    const targets = [
      { resourceId: 'db-a', tableName: 'NEW_TABLE' },
      { resourceId: 'db-b', tableName: 'NEW_TABLE' },
    ];
    const read = vi.spyOn(baseVfs, 'readFile');
    const write = vi.spyOn(baseVfs, 'writeFile');
    const inspect = () =>
      adapter.withDatabaseDesignProtection(projectId, targets, async (blocked) => blocked);
    try {
      buffer.report('structure', { dirty: false, saving: false });
      expect(await inspect()).toEqual({});
      for (const [key, state] of [
        ['structure', { dirty: true, saving: false }],
        ['properties', { dirty: true, saving: false }],
        ['structure', { dirty: false, saving: true }],
      ] as const) {
        buffer.report(key, state);
        expect(await inspect()).toEqual({
          '["db-a","NEW_TABLE"]': '表编辑器有未保存或保存中的修改，已跳过',
        });
        buffer.report(key, { dirty: false, saving: false });
      }
      expect(await inspect()).toEqual({});
      expect(dirtyFiles.has(fileId)).toBe(true);
      expect(read).not.toHaveBeenCalled();
      expect(write).not.toHaveBeenCalled();
      expect(request).not.toHaveBeenCalled();
      await baseVfs.putFileSyncState(projectId, {
        fileId,
        docType: 'tableDesign' as const,
        status: 'local-only',
        localRevision: 1,
        updatedAt: Date.now(),
      });
      expect(await inspect()).toEqual({
        '["db-b","NEW_TABLE"]': '本地草稿尚未稳定同步，已跳过',
      });
      expect(await baseVfs.readFile(projectId, fileId)).toEqual(savedContent);
    } finally {
      disposeSessions();
      adapter.dispose();
      baseVfs.dispose();
    }
  });

  it('keeps conflicted and uncertain design sync protected during saved table operations', async () => {
    const projectId = 'database-protection-sync-conflict';
    const fileId = 'conflicted-design';
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
    await baseVfs.initialize(projectId);
    await baseVfs.createFile(
      projectId,
      null,
      fileId,
      'tableDesign',
      { resources: [{ resourceId: 'db-a' }], tables: [] },
      { id: fileId },
    );
    const request = vi.fn(async () => {
      throw new Error('No network allowed');
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs,
      client: { request } as unknown as LocodeApiClient,
      scopeKey: projectId,
    });
    const inspect = () =>
      adapter.withDatabaseDesignProtection(
        projectId,
        [{ resourceId: 'db-a', tableName: 'NEW_TABLE' }],
        async (blocked) => blocked,
      );
    const putState = (
      status: 'local-only' | 'pending' | 'syncing' | 'conflict' | 'error' | 'recovery' | 'clean',
    ) =>
      baseVfs.putFileSyncState(projectId, {
        fileId,
        docType: 'tableDesign' as const,
        status,
        localRevision: 1,
        updatedAt: Date.now(),
      });
    try {
      for (const status of [
        'local-only',
        'pending',
        'syncing',
        'conflict',
        'error',
        'recovery',
      ] as const) {
        await putState(status);
        expect(await inspect()).toEqual({
          '["db-a","NEW_TABLE"]': '本地草稿尚未稳定同步，已跳过',
        });
      }
      await putState('clean');
      for (const state of [
        'pending',
        'sending',
        'preparing',
        'retry',
        'conflict',
        'failed',
      ] as const) {
        await baseVfs.putOutboxRecord(projectId, {
          id: 'design-save',
          projectId,
          transactionId: 'design-save',
          aggregateIds: [fileId],
          state,
          payload: {},
          localRevisions: { [fileId]: 1 },
          attempts: 0,
          nextAttemptAt: 0,
          createdAt: 1,
          updatedAt: 1,
        });
        expect(await inspect()).toEqual({
          '["db-a","NEW_TABLE"]': '有待同步、冲突或结果未确认的操作，已跳过',
        });
      }
      await baseVfs.deleteOutboxRecord(projectId, 'design-save');
      await baseVfs.putWorkspaceConflict(projectId, {
        id: 'design-conflict',
        projectId,
        fileId,
        operationId: 'design-save',
        reason: 'Remote design changed',
        createdAt: 1,
      });
      expect(await inspect()).toEqual({
        '["db-a","NEW_TABLE"]': '文件存在同步冲突，已跳过',
      });
      expect(request).not.toHaveBeenCalled();
    } finally {
      adapter.dispose();
      baseVfs.dispose();
    }
  });

  it.each([0, 1, 2])(
    'backfills metadata version %i after backend upgrade without reading API bodies',
    async (oldVersion) => {
      const projectId = `api-metadata-upgrade-${oldVersion}`;
      const node = {
        id: 'local-api',
        remoteId: 'remote-api',
        type: 'file',
        docType: 'api',
        name: '接口',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
        nodeRevision: '1',
        contentRevision: '1',
      };
      let enriched = false;
      const request = vi.fn(async (path: string) => {
        if (path.endsWith('/snapshot'))
          return {
            generation: '0',
            projectRevision: '0',
            applicationId: projectId,
            mode: 'v2',
            revision: '1',
            minRetainedRevision: '1',
            workspaceSync: {
              protocolVersion: 2,
              mode: 'v2',
              revision: '1',
              minRetainedRevision: '1',
            },
            fileTree: {
              version: 1,
              applicationId: projectId,
              nodes: [{ ...node, ...(enriched ? { apiTaskType: 'G' } : {}) }],
            },
          };
        if (path.includes('/changes'))
          return {
            generation: '0',
            projectRevision: '0',
            mode: 'v2',
            revision: '1',
            changes: [],
            resetRequired: false,
          };
        throw new Error(`Unexpected body request: ${path}`);
      });
      const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
      const read = vi.spyOn(baseVfs, 'readFile');
      const create = () =>
        new LocodeSyncedVfsAdapter({
          applicationId: projectId,
          baseVfs,
          client: { request } as unknown as LocodeApiClient,
          scopeKey: projectId,
        });
      const legacy = create();
      await legacy.initialize(projectId);
      await legacy.captureReadyProjectGeneration(projectId);
      await legacy.getSyncSummary(projectId);
      await baseVfs.putWorkspaceMeta(projectId, {
        key: 'workspace-sync:api-metadata-version',
        value: oldVersion,
        updatedAt: 1,
      });
      legacy.dispose();
      enriched = true;
      request.mockClear();
      const upgraded = create();
      await upgraded.initialize(projectId);
      await upgraded.captureReadyProjectGeneration(projectId);
      await upgraded.getSyncSummary(projectId);
      expect(
        (await upgraded.listTree(projectId)).find((item) => item.id === node.id)?.apiTaskType,
      ).toBe('G');
      expect(request.mock.calls.filter(([path]) => path.endsWith('/snapshot'))).toHaveLength(1);
      expect(read).not.toHaveBeenCalled();
      upgraded.dispose();
      request.mockClear();
      const restarted = create();
      await restarted.initialize(projectId);
      await restarted.captureReadyProjectGeneration(projectId);
      await restarted.getSyncSummary(projectId);
      expect(request.mock.calls.some(([path]) => path.endsWith('/snapshot'))).toBe(false);
      expect(
        (await restarted.listTree(projectId)).find((item) => item.id === node.id)?.apiTaskType,
      ).toBe('G');
      restarted.dispose();
    },
  );

  it.each([false, true])(
    'handles missing API types in deltas (content changed: %s)',
    async (contentChanged) => {
      const projectId = `api-metadata-delta-${contentChanged}`;
      const original = {
        id: 'local-api',
        remoteId: 'remote-api',
        type: 'file',
        docType: 'api',
        name: '接口',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
        nodeRevision: '1',
        contentRevision: '1',
      };
      let updated = false;
      let delivered = false;
      const request = vi.fn(async (path: string) => {
        const revision = updated ? '2' : '1';
        if (path.endsWith('/snapshot'))
          return {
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
              nodes: [
                {
                  ...original,
                  nodeRevision: revision,
                  contentRevision: updated && contentChanged ? '2' : '1',
                  apiTaskType: updated && contentChanged ? 'P' : 'G',
                },
              ],
            },
          };
        if (path.includes('/changes')) {
          const changes =
            updated && !delivered
              ? [
                  {
                    revision: '2',
                    operationId: 'metadata',
                    touchedNodeIds: [original.id],
                    nodes: [
                      {
                        ...original,
                        name: '接口改名',
                        nodeRevision: '2',
                        contentRevision: contentChanged ? '2' : '1',
                      },
                    ],
                    deletedNodeIds: [],
                    operations: [],
                  },
                ]
              : [];
          delivered = updated;
          return {
            generation: '0',
            projectRevision: '0',
            mode: 'v2',
            revision,
            changes,
            resetRequired: false,
          };
        }
        throw new Error(`Unexpected body request: ${path}`);
      });
      const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
      const read = vi.spyOn(baseVfs, 'readFile');
      const adapter = new LocodeSyncedVfsAdapter({
        applicationId: projectId,
        baseVfs,
        client: { request } as unknown as LocodeApiClient,
        scopeKey: projectId,
      });
      await adapter.initialize(projectId);
      await adapter.captureReadyProjectGeneration(projectId);
      await adapter.getSyncSummary(projectId);
      updated = true;
      request.mockClear();
      await Promise.all([
        adapter.requestRemotePull(projectId),
        adapter.requestRemotePull(projectId),
      ]);
      expect(
        (await adapter.listTree(projectId)).find((item) => item.id === original.id)?.apiTaskType,
      ).toBe(contentChanged ? 'P' : 'G');
      expect(request.mock.calls.filter(([path]) => path.endsWith('/snapshot'))).toHaveLength(
        contentChanged ? 1 : 0,
      );
      await adapter.requestRemotePull(projectId);
      expect(request.mock.calls.filter(([path]) => path.endsWith('/snapshot'))).toHaveLength(
        contentChanged ? 1 : 0,
      );
      expect(read).not.toHaveBeenCalled();
      adapter.dispose();
    },
  );

  it('resolves unequal IDs from metadata without reading content and refreshes missing mappings once', async () => {
    const projectId = 'identity-test';
    const node = {
      id: 'node-page',
      remoteId: 'artifact-page',
      type: 'file',
      docType: 'page',
      name: 'Page',
      parentId: null,
      createdAt: 1,
      updatedAt: 1,
      nodeRevision: '1',
      contentRevision: '1',
    };
    const client = {
      request: vi.fn(async (path: string) => {
        if (path.endsWith('/snapshot'))
          return {
            generation: '0',
            projectRevision: '0',
            applicationId: projectId,
            mode: 'v2',
            revision: '1',
            minRetainedRevision: '1',
            fileTree: { version: 1, applicationId: projectId, nodes: [node] },
            workspaceSync: {
              protocolVersion: 2,
              mode: 'v2',
              revision: '1',
              minRetainedRevision: '1',
            },
          };
        if (path.includes('/changes'))
          return {
            generation: '0',
            projectRevision: '0',
            revision: '1',
            resetRequired: false,
            changes: [],
          };
        throw new Error(`Unexpected body request: ${path}`);
      }),
    } as unknown as LocodeApiClient;
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
    const readFile = vi.spyOn(baseVfs, 'readFile');
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs,
      client,
      scopeKey: projectId,
    });
    try {
      expect(baseVfs.capabilities.localRuntimeIdentity).toBe(true);
      expect(adapter.capabilities.localRuntimeIdentity).toBe(false);
      await adapter.initialize(projectId);
      await adapter.requestRemotePull(projectId);
      const pull = vi.spyOn(adapter, 'requestRemotePull');
      for (const id of ['node-page', 'artifact-page']) {
        await expect(
          adapter.resolveFileIdentity(projectId, {
            kind: 'legacy',
            id,
            docType: 'page',
            requireRemote: true,
          }),
        ).resolves.toEqual({
          nodeId: 'node-page',
          remoteId: 'artifact-page',
          runtimeId: 'artifact-page',
          docType: 'page',
        });
      }
      expect(pull).not.toHaveBeenCalled();
      expect(readFile).not.toHaveBeenCalled();
      await expect(
        adapter.resolveFileIdentity(projectId, {
          kind: 'node',
          id: 'missing',
          requireRemote: true,
        }),
      ).rejects.toThrow('尚未同步');
      expect(pull).toHaveBeenCalledTimes(1);
      expect(pull).toHaveBeenCalledWith(projectId, { fresh: true });
      adapter.dispose();
      await expect(
        adapter.resolveFileIdentity(projectId, { kind: 'node', id: 'node-page' }),
      ).rejects.toThrow('disposed');
    } finally {
      adapter.dispose();
    }
  });

  it.each([false, true])(
    'starts a fresh pull after an older request (failed=%s) while ordinary pulls coalesce',
    async (failOld) => {
      const projectId = 'remote-write-barrier';
      const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
      let holdOldPull = false;
      let changeCalls = 0;
      let finishOldPull!: (value: unknown) => void;
      let rejectOldPull!: (error: Error) => void;
      const oldResponse = new Promise((resolve, reject) => {
        finishOldPull = resolve;
        rejectOldPull = reject;
      });
      const client = {
        request: vi.fn(async (path: string) => {
          if (path.endsWith('/snapshot'))
            return {
              generation: '0',
              projectRevision: '0',
              applicationId: projectId,
              mode: 'v2',
              revision: '0',
              minRetainedRevision: '0',
              fileTree: { version: 1, applicationId: projectId, nodes: [] },
              workspaceSync: {
                protocolVersion: 2,
                mode: 'v2',
                revision: '0',
                minRetainedRevision: '0',
              },
            };
          if (path.includes('/changes')) {
            changeCalls += 1;
            if (holdOldPull && changeCalls === 1) return await oldResponse;
            return {
              generation: '0',
              projectRevision: '0',
              revision: '2',
              resetRequired: false,
              changes: [],
            };
          }
          if (path.endsWith('/contents')) return { items: [] };
          return [];
        }),
      } as unknown as LocodeApiClient;
      const adapter = new LocodeSyncedVfsAdapter({
        applicationId: projectId,
        client,
        baseVfs,
        scopeKey: projectId,
      });
      try {
        await adapter.initialize(projectId);
        holdOldPull = true;
        changeCalls = 0;
        const old = adapter.requestRemotePull(projectId);
        await vi.waitFor(() => expect(changeCalls).toBe(1));
        const joined = adapter.requestRemotePull(projectId);
        const fresh = adapter.requestRemotePull(projectId, { fresh: true });
        const freshJoined = adapter.requestRemotePull(projectId, { fresh: true });
        expect(changeCalls).toBe(1);
        const oldResult = old.catch(() => ({ revision: 'failed' }));
        const joinedResult = joined.catch(() => ({ revision: 'failed' }));
        if (failOld) rejectOldPull(new Error('old pull failed'));
        else
          finishOldPull({
            generation: '0',
            projectRevision: '0',
            revision: '1',
            resetRequired: false,
            changes: [],
          });
        expect((await oldResult).revision).toBe(failOld ? 'failed' : '1');
        expect((await joinedResult).revision).toBe(failOld ? 'failed' : '1');
        expect((await fresh).revision).toBe('2');
        expect((await freshJoined).revision).toBe('2');
        expect(changeCalls).toBe(2);
      } finally {
        adapter.dispose();
        baseVfs.dispose();
      }
    },
  );

  it('keeps hidden database AI snapshots readable through host identity resolution without sync operations', async () => {
    const projectId = 'local-ai-context';
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
    await baseVfs.initialize(projectId);
    const legacyId = '__db_resource__legacy__context';
    await baseVfs.createFile(
      projectId,
      null,
      legacyId,
      'tableDesign',
      { tables: ['legacy'] },
      { id: legacyId },
    );
    const commits: unknown[] = [];
    const client = {
      request: vi.fn(async (path: string, options?: LocodeRequestOptions) => {
        if (path.endsWith('/snapshot'))
          return {
            generation: '0',
            projectRevision: '0',
            applicationId: projectId,
            mode: 'v2',
            revision: '0',
            minRetainedRevision: '0',
            fileTree: { version: 1, applicationId: projectId, nodes: [] },
            workspaceSync: {
              protocolVersion: 2,
              mode: 'v2',
              revision: '0',
              minRetainedRevision: '0',
            },
          };
        if (path.includes('/changes'))
          return {
            generation: '0',
            projectRevision: '0',
            revision: '0',
            resetRequired: false,
            changes: [],
          };
        if (path.endsWith('/contents')) return { items: [] };
        if (path.endsWith('/commit')) commits.push(options?.body);
        return [];
      }),
    } as unknown as LocodeApiClient;
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      client,
      baseVfs,
      scopeKey: projectId,
    });
    try {
      await adapter.initialize(projectId);
      await adapter.captureReadyProjectGeneration(projectId);
      await adapter.getSyncSummary(projectId);
      expect(await baseVfs.listOutboxRecords(projectId)).toEqual([]);
      expect(await adapter.readFile(projectId, legacyId)).toEqual({ tables: ['legacy'] });
      const pull = vi.spyOn(adapter, 'requestRemotePull');
      for (const kind of ['node', 'legacy'] as const) {
        const identity = await resolveFileIdentity(adapter, projectId, {
          kind,
          id: legacyId,
          docType: 'tableDesign' as const,
        });
        expect(identity).toEqual({ nodeId: legacyId, docType: 'tableDesign' as const });
        expect(await adapter.readFile(projectId, identity.nodeId)).toEqual({ tables: ['legacy'] });
      }
      expect(pull).not.toHaveBeenCalled();
      await expect(
        adapter.resolveFileIdentity(projectId, { kind: 'node', id: legacyId, docType: 'page' }),
      ).rejects.toThrow('资源引用类型不匹配');
      for (const reference of [
        { kind: 'node' as const, id: legacyId, requireRemote: true },
        { kind: 'resource' as const, id: legacyId },
      ]) {
        await expect(adapter.resolveFileIdentity(projectId, reference)).rejects.toThrow('尚未同步');
      }
      for (const suffix of ['__context', '__table__orders']) {
        const id = `__db_resource__test${suffix}`;
        const node = await adapter.createFile(
          projectId,
          null,
          id,
          'tableDesign',
          { tables: [] },
          { id },
        );
        await adapter.writeFile(projectId, node.id, { tables: ['orders'] });
        const before = await adapter.readFileVersioned(projectId, node.id);
        await adapter.writeFileAtomic(
          projectId,
          node.id,
          { tables: ['orders', 'lines'] },
          { expectedLocalRevision: before.localRevision },
        );
        expect(await adapter.readFile(projectId, node.id)).toEqual({ tables: ['orders', 'lines'] });
        expect(await baseVfs.getFileSyncState(projectId, node.id)).toBeUndefined();
      }
      await adapter.flushPendingChanges(projectId);
      expect(commits).toEqual([]);
      expect(await adapter.listTree(projectId)).toEqual([]);

      // Use the same identity-before-read bridge as useWorkspaceHost. Direct
      // adapter.readFile alone misses the regression that removed valid bindings.
      const {
        openLocodeDatabaseResourceDraft,
        enqueueLocodeDatabaseDiffScan,
        readCachedLocodeDatabaseSchemaBundle,
      } = await import('./database-resource-host');
      const { listLocodeDatabaseDraftBindings } = await import('./database-draft-bindings');
      const {
        createDatabaseSchemaBundle,
        createEmptyDraftDatabaseSnapshot,
        createEmptyMetadataDatabaseSnapshot,
      } = await import('@shenbi/editor-plugin-database-er');
      const resource = { serviceId: 'hidden-host-resource', serviceName: 'Hidden DB' };
      const physical = {
        id: resource.serviceId,
        name: resource.serviceName,
        tables: [
          { id: 'physical-orders', tableName: 'ORDERS', columns: [], position: { x: 0, y: 0 } },
        ],
      };
      const scannedBundle = createDatabaseSchemaBundle({
        physical,
        draft: createEmptyDraftDatabaseSnapshot(physical),
        metadata: createEmptyMetadataDatabaseSnapshot(physical),
      });
      const saved = new Map<string, unknown>();
      const persistence: PluginPersistenceService = {
        getJSON: async <T>(namespace: string, key: string) =>
          saved.get(`${namespace}:${key}`) as T | undefined,
        setJSON: async (namespace, key, value) => {
          saved.set(`${namespace}:${key}`, value);
        },
        remove: async (namespace, key) => {
          saved.delete(`${namespace}:${key}`);
        },
      };
      const filesystem: PluginFileSystemService = {
        createFile: async (name, _type, content, _parentId, options) =>
          (
            await adapter.createFile(
              projectId,
              null,
              name,
              'tableDesign',
              content,
              options?.id ? { id: options.id } : undefined,
            )
          ).id,
        readFile: async (id) => {
          const identity = await resolveFileIdentity(adapter, projectId, { kind: 'legacy', id });
          return (await adapter.readFile(projectId, identity.nodeId)) as Record<string, unknown>;
        },
        writeFile: async (id, content) => {
          await adapter.writeFile(projectId, id, content);
        },
        deleteFile: vi.fn(async (id) => {
          await adapter.deleteFile(projectId, id);
        }),
        queryFileOptions: () => [],
      };
      const api = {
        listResources: vi.fn(async () => [resource]),
        readPhysicalSchema: vi.fn(async () => physical),
        scanSchemaBundle: vi.fn(async () => scannedBundle),
      } as unknown as import('./database-resources').LocodeDatabaseResourceApi;
      const context = { applicationId: projectId, filesystem, persistence };
      const opened = await openLocodeDatabaseResourceDraft(context, api, {
        resource,
        openTab: false,
      });
      expect(opened?.fileId).toBeTruthy();
      const initialBindings = await listLocodeDatabaseDraftBindings(persistence, projectId);
      await expect(
        enqueueLocodeDatabaseDiffScan(context, api, { fileId: opened!.fileId, force: true }),
      ).resolves.toMatchObject({ status: 'success' });
      expect(filesystem.deleteFile).not.toHaveBeenCalled();
      const bindings = await listLocodeDatabaseDraftBindings(persistence, projectId);
      expect(bindings[0]?.fileId).toBe(initialBindings[0]?.fileId);
      await expect(
        readCachedLocodeDatabaseSchemaBundle(context, api, { fileId: opened!.fileId }),
      ).resolves.toEqual(scannedBundle);
      await expect(filesystem.readFile(opened!.fileId)).resolves.toMatchObject({
        tables: [expect.objectContaining({ tableName: 'ORDERS' })],
      });
      expect(await adapter.listTree(projectId)).toEqual([]);
      expect(commits).toEqual([]);

      // An old remote ID on a metadata-only internal cache must never hydrate
      // another document when the local cache body has been lost.
      const missingId = '__db_resource__missing__context';
      await baseVfs.applyRemoteMetadataSnapshot(
        projectId,
        [
          {
            node: {
              id: missingId,
              type: 'file',
              docType: 'tableDesign' as const,
              name: missingId,
              path: `/${missingId}`,
              parentId: null,
              createdAt: 1,
              updatedAt: 1,
            },
            state: {
              fileId: missingId,
              docType: 'tableDesign' as const,
              remoteId: 'stale-remote-document',
              status: 'metadata-only',
              localRevision: 0,
              updatedAt: 1,
            },
          },
        ],
        [],
        { mode: 'merge' },
      );
      await expect(
        adapter.resolveFileIdentity(projectId, { kind: 'node', id: missingId }),
      ).resolves.toEqual({ nodeId: missingId, docType: 'tableDesign' as const });
      const requestCount = vi.mocked(client.request).mock.calls.length;
      await expect(adapter.readFile(projectId, missingId)).rejects.toThrow();
      await expect(adapter.readFileVersioned(projectId, missingId)).rejects.toThrow();
      await expect(adapter.readRemoteFile(projectId, missingId)).rejects.toThrow();
      expect(
        vi
          .mocked(client.request)
          .mock.calls.slice(requestCount)
          .some(([path]) => path.endsWith('/contents')),
      ).toBe(false);

      // Local-only naming does not bypass recovery or alias quarantine.
      for (const guard of ['recovery', 'alias', 'archived'] as const) {
        const id = `__db_resource__guard-${guard}__context`;
        await baseVfs.createFile(projectId, null, id, 'tableDesign', { tables: [] }, { id });
        if (guard === 'recovery') {
          await saveLocodeDraftLink(
            {
              projectId,
              fileId: id,
              docType: 'tableDesign' as const,
              remoteId: 'remote-guard',
              syncStatus: 'synced',
              visibility: 'recovery',
              orphanReason: 'manifest_external',
            },
            projectId,
          );
        } else if (guard === 'alias') {
          await baseVfs.putWorkspaceConflict(projectId, {
            id: `metadata-alias:canonical:${id}`,
            projectId,
            fileId: id,
            remoteFileId: 'canonical',
            operationId: 'snapshot:1',
            reason: 'alias',
            createdAt: 1,
          });
        } else {
          await baseVfs.putWorkspaceMeta(projectId, {
            key: workspaceArchivedAliasKey(id),
            value: { fileId: id, conflictId: `metadata-alias:canonical:${id}` },
            updatedAt: 1,
          });
        }
        pull.mockClear();
        await expect(
          adapter.resolveFileIdentity(projectId, { kind: 'legacy', id }),
        ).rejects.toThrow();
        expect(pull).not.toHaveBeenCalled();
      }
    } finally {
      adapter.dispose();
    }
  });

  it('restores documents, pages, APIs and flows with their workspace nodes in one commit', async () => {
    const applicationId = 'restore-app';
    const projectId = 'restore-project';
    const types = [
      'requirement',
      'page',
      'mobile',
      'react-page',
      'api',
      'flow',
      'ontology',
      'tableDesign',
    ] as const;
    const deleted = types.map((docType) => ({
      id: `node-${docType}`,
      remoteId: docType,
      type: 'file',
      docType,
      name: docType,
      parentId: 'removed-directory',
      deletedAt: '2026-01-01',
      deletedBy: 'author',
    }));
    let revision = '0';
    let nodes: Record<string, unknown>[] = [];
    let tombstones: Record<string, unknown>[] = deleted;
    const snapshot = () => ({
      generation: '0',
      projectRevision: '0',
      applicationId,
      mode: 'v2',
      revision,
      minRetainedRevision: '0',
      fileTree: { version: 1, applicationId, nodes, tombstones },
      workspaceSync: { protocolVersion: 2, mode: 'v2', revision, minRetainedRevision: '0' },
    });
    const commits: WorkspaceSyncCommitCommand[] = [];
    const client = {
      request: vi.fn(async (path: string, options?: LocodeRequestOptions) => {
        if (path.endsWith('/snapshot')) return snapshot();
        if (path.includes('/changes'))
          return {
            generation: '0',
            projectRevision: '0',
            revision,
            resetRequired: true,
            changes: [],
          };
        if (path.endsWith('/commit')) {
          const command = options?.body as WorkspaceSyncCommitCommand;
          commits.push(command);
          nodes = command.operations.map((op) => ({ ...op.node, nodeRevision: '1' }));
          tombstones = [];
          revision = '1';
          return {
            generation: '0',
            projectRevision: '0',
            status: 'committed',
            revision,
            fileTree: snapshot().fileTree,
          };
        }
        if (path.endsWith('/contents')) return { items: [] };
        throw new Error('Unexpected request: ' + path);
      }),
    } as unknown as LocodeApiClient;
    const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: 'restore-test' });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId,
      client,
      baseVfs,
      scopeKey: 'restore-test',
    });
    try {
      await adapter.initialize(projectId);
      await adapter.captureReadyProjectGeneration(projectId);
      await adapter.getSyncSummary(projectId);
      await baseVfs.putWorkspaceMeta(projectId, {
        key: 'workspace-reconciliation:unavailable',
        value: { 'node-tableDesign': '0' },
        updatedAt: 0,
      });
      await adapter.restoreRecycleFiles(
        projectId,
        types.map((docType) => ({
          id: docType,
          docType: docType === 'mobile' || docType === 'react-page' ? 'page' : docType,
        })),
      );
      expect(commits).toHaveLength(1);
      expect(commits[0]?.operations.map((op) => op.docType)).toEqual([...types]);
      expect(
        await baseVfs.getWorkspaceMeta(projectId, 'workspace-reconciliation:unavailable'),
      ).toEqual({});
      expect(commits[0]?.operations.map((op) => op.kind)).toEqual(types.map(() => 'restore'));
      expect(commits[0]?.operations.every((op) => op.node?.parentId === null)).toBe(true);
      expect(commits[0]?.operations.every((op) => !('deletedAt' in op.node!))).toBe(true);
      expect((await adapter.listTree(projectId)).map((node) => node.id).sort()).toEqual(
        types.map((type) => `node-${type}`).sort(),
      );
      expect(client.request).not.toHaveBeenCalledWith(
        expect.stringContaining('/recover/'),
        expect.anything(),
      );
    } finally {
      adapter.dispose();
    }
  });

  it('exposes persisted sync state so hosts can resolve backend document ids', async () => {
    const applicationId = 'sync-state-app';
    const projectId = 'sync-state-project';
    const client = {
      request: vi.fn(async (path: string) => {
        if (path.endsWith('/snapshot'))
          return {
            generation: '0',
            projectRevision: '0',
            applicationId,
            mode: 'v2',
            revision: '0',
            minRetainedRevision: '0',
            fileTree: {
              version: 1,
              applicationId,
              nodes: [
                {
                  id: 'local-db-node',
                  remoteId: 'tabledesign-doc-1',
                  type: 'file',

                  docType: 'tableDesign' as const,
                  name: '工作流测试',
                  parentId: null,
                  createdAt: 1,
                  updatedAt: 1,
                },
              ],
            },
            workspaceSync: {
              protocolVersion: 2,
              mode: 'v2',
              revision: '0',
              minRetainedRevision: '0',
            },
          };
        if (path.includes('/changes'))
          return {
            generation: '0',
            projectRevision: '0',
            revision: '0',
            resetRequired: false,
            changes: [],
          };
        if (path.endsWith('/contents')) return { items: [] };
        return [];
      }),
    } as unknown as LocodeApiClient;
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId,
      client,
      baseVfs: new IndexedDBFileSystemAdapter({ scopeKey: 'sync-state-test' }),
      scopeKey: 'sync-state-test',
    });
    try {
      await adapter.initialize(projectId);
      await adapter.captureReadyProjectGeneration(projectId);
      await adapter.getSyncSummary(projectId);
      const state = await adapter.getFileSyncState(projectId, 'local-db-node');
      expect(state?.remoteId).toBe('tabledesign-doc-1');
      expect(await adapter.getFileSyncState(projectId, 'missing-node')).toBeUndefined();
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
              moduleId: 'app-bootstrap-error-module-a',
              applicationId: 'app-bootstrap-error',
              moduleName: '业务模块 A',
            },
            {
              moduleId: 'app-bootstrap-error-module-b',
              applicationId: 'app-bootstrap-error',
              moduleName: '业务模块 B',
            },
            {
              moduleId: 'app-bootstrap-error-module-c',
              applicationId: 'app-bootstrap-error',
              moduleName: '业务模块 C',
            },
          ];
        }
        if (path === '/app/workspace/app-bootstrap-error/snapshot') {
          snapshotAttempts += 1;
          if (snapshotAttempts === 1) {
            throw new LocodeApiError('后台工作区暂时不可用', 503);
          }
          return {
            generation: '0',
            projectRevision: '0',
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
      workspaceSyncBootstrapRetryMs: 10,
    });

    await adapter.initialize('project-bootstrap-error');
    await adapter.captureReadyProjectGeneration('project-bootstrap-error').catch(() => undefined);
    const details = await adapter.getSyncDetails('project-bootstrap-error');

    expect(details.summary).toEqual(
      expect.objectContaining({
        mode: 'v2',
        lastError: '后台工作区暂时不可用',
      }),
    );
    await vi.waitFor(() => expect(snapshotAttempts).toBe(2));
    await adapter.captureReadyProjectGeneration('project-bootstrap-error');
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
              { moduleId: 'app-v2-module-a', applicationId: 'app-v2', moduleName: '业务模块 A' },
              { moduleId: 'app-v2-module-b', applicationId: 'app-v2', moduleName: '业务模块 B' },
              { moduleId: 'app-v2-module-c', applicationId: 'app-v2', moduleName: '业务模块 C' },
            ];
          }
          if (path === '/app/workspace/app-v2/snapshot') {
            return {
              generation: '0',
              projectRevision: '0',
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
                    docType: 'page',
                    name: '远端页面',
                    parentId: null,
                    remoteId: 'draft-remote',
                    remoteModuleId: 'app-v2-module-a',
                    createdAt: now,
                    updatedAt: now,
                    nodeRevision: '12',
                    contentRevision: '12',
                  },
                  ...Array.from({ length: count - 1 }, (_, index) => ({
                    id: `unopened-${index}`,
                    type: 'file',
                    docType: index % 2 ? 'api' : 'page',
                    ...(index % 2 ? { apiTaskType: 'T' } : {}),
                    name: `未打开文件-${index}`,
                    parentId: null,
                    remoteId: `draft-unopened-${index}`,
                    remoteModuleId: 'app-v2-module-a',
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
                  docType: 'page',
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
      });

      await adapter.initialize('project-v2');
      await adapter.captureReadyProjectGeneration('project-v2');
      await adapter.getSyncSummary('project-v2');

      const snapshot = await adapter.getSnapshot('project-v2');
      expect(snapshot.nodes).toHaveLength(count);
      if (count > 2) {
        expect(snapshot.nodes.find((node) => node.id === 'unopened-1')?.apiTaskType).toBe('T');
      }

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
              { moduleId: 'app-v2-module-a', applicationId: 'app-v2', moduleName: '业务模块 A' },
              { moduleId: 'app-v2-module-b', applicationId: 'app-v2', moduleName: '业务模块 B' },
              { moduleId: 'app-v2-module-c', applicationId: 'app-v2', moduleName: '业务模块 C' },
            ];
          }
          if (path === '/app/workspace/app-v2/changes') {
            return {
              generation: '0',
              projectRevision: '0',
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
      });

      await restarted.initialize('project-v2');
      await restarted.captureReadyProjectGeneration('project-v2');
      await restarted.getSyncSummary('project-v2');

      expect(restartCalls).toContain('/app/workspace/app-v2/changes');
      expect(restartCalls).not.toContain('/app/workspace/app-v2/snapshot');
      const restoredTree = await restarted.listTree('project-v2');
      expect(restoredTree).toHaveLength(count);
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
        docType: 'page',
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
    });

    await expect(adapter.listTree(projectId)).resolves.toEqual([]);
    await expect(adapter.getSnapshot(projectId)).resolves.toEqual(
      expect.objectContaining({ nodes: [] }),
    );
    await expect(
      adapter.searchWorkspace(projectId, {
        kind: 'text',
        query: 'RECOVERY_ONLY_MARKER',
      }),
    ).resolves.toEqual(expect.objectContaining({ matches: [] }));

    adapter.dispose();
  });

  it.each(['page', 'react-page', 'api'] as const)(
    'queues atomic %s writes and deduplicates synced drafts without a publication digest',
    async (docType) => {
      const projectId = 'project-atomic-write';
      const applicationId = 'app-atomic-write';
      const originalUpdatedAt = Date.now() - 60_000;
      const remoteNode = {
        id: 'page-write',
        type: 'file' as const,
        docType,
        name: '待修改页面',
        parentId: null,
        remoteId: 'draft-write',
        remoteModuleId: `${applicationId}-module-a`,
        createdAt: originalUpdatedAt,
        updatedAt: originalUpdatedAt,
        nodeRevision: '1',
        contentRevision: '1',
      };
      let committed: WorkspaceSyncCommitCommand | undefined;
      const preservedSchemaProps = {
        dde: { script: 'return `${opaque}`;\n' },
        extensionOwnedByAnotherFeature: { optional: null },
      };
      const client = {
        request: vi.fn(async (path: string, options?: LocodeRequestOptions) => {
          if (path === `/app/git/${applicationId}/object-current`) {
            return {
              kind: 'api',
              sourceId: remoteNode.remoteId,
              body: {
                optApiId: remoteNode.remoteId,
                applicationId,
                schemaProps: JSON.stringify(preservedSchemaProps),
              },
            };
          }
          if (path === '/page/info/draft/draft-write') {
            return {
              pageDefinition: { paramsSchema: { recordId: { kind: 'string', required: true } } },
              dataStructure: { params: { recordId: 'default-record' } },
            };
          }
          if (path === `/app/module/list/${applicationId}`) {
            return [
              { moduleId: `${applicationId}-module-a`, applicationId, moduleName: '业务模块 A' },
              { moduleId: `${applicationId}-module-b`, applicationId, moduleName: '业务模块 B' },
              { moduleId: `${applicationId}-module-c`, applicationId, moduleName: '业务模块 C' },
            ];
          }
          if (path === `/app/workspace/${applicationId}/snapshot`) {
            return {
              generation: '0',
              projectRevision: '0',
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
              generation: '0',
              projectRevision: '0',
              status: 'committed',
              applicationId,
              operationId: committed.operationId,
              transactionId: committed.transactionId,
              revision: '2',
              nodes: node ? [{ ...node, nodeRevision: '2', contentRevision: '2' }] : [],
              deletedNodeIds: [],
              ...(docType === 'api'
                ? {
                    artifacts: [
                      {
                        nodeId: remoteNode.id,
                        docType,
                        remoteId: remoteNode.remoteId,
                        moduleId: 'server-business-module',
                      },
                    ],
                  }
                : {}),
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
      });
      await adapter.initialize(projectId);
      await adapter.captureReadyProjectGeneration(projectId);
      await adapter.getSyncSummary(projectId);

      await adapter.writeFile(
        projectId,
        remoteNode.id,
        docType === 'react-page'
          ? 'export default function Page() { return null; }'
          : {
              id: remoteNode.id,
              name: remoteNode.name,
              body: [],
              marker: 'updated locally',
              ...(docType === 'api'
                ? {
                    type: 'api-gateway',
                    nodes: [
                      {
                        id: 'start',
                        kind: 'start',
                        label: 'Start',
                        position: { x: 0, y: 0 },
                        config: { path: '/', httpMethod: 'GET' },
                      },
                    ],
                    edges: [],
                    meta: { moduleId: `${applicationId}-module-a` },
                  }
                : {}),
            },
      );
      await adapter.flushPendingChanges(projectId);

      expect(committed?.operations).toHaveLength(1);
      if (docType === 'api') {
        expect(committed?.operations[0]?.draft?.schemaProps).toMatchObject({
          ...preservedSchemaProps,
          gatewayEditorDocument: { nodes: [{ id: 'start' }] },
        });
      }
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
      const draftLink = await loadLocodeDraftLink(projectId, remoteNode.id, 'atomic-write-test');
      expect(draftLink?.lastSyncedDigest).toBeTruthy();
      expect(draftLink?.lastPublishedDigest).toBeUndefined();
      const commitCount = vi
        .mocked(client.request)
        .mock.calls.filter(([path]) => path.endsWith('/commit')).length;
      await adapter.writeFile(
        projectId,
        remoteNode.id,
        await baseVfs.readFile(projectId, remoteNode.id),
      );
      await adapter.flushPendingChanges(projectId);
      expect(
        vi.mocked(client.request).mock.calls.filter(([path]) => path.endsWith('/commit')),
      ).toHaveLength(commitCount);
      if (docType === 'react-page') {
        expect(committed?.operations[0]?.draft).toMatchObject({
          pageDefinition: { paramsSchema: { recordId: { kind: 'string', required: true } } },
          dataStructure: { params: { recordId: 'default-record' } },
        });
        await expect(
          adapter.validateResourcePublication(projectId, remoteNode.id),
        ).resolves.toBeUndefined();
        await baseVfs.writeFile(projectId, remoteNode.id, 'export default function Broken( {');
        await expect(
          adapter.validateResourcePublication(projectId, remoteNode.id),
        ).rejects.toThrow();
      }
      if (docType === 'api') {
        const previousBody = (await baseVfs.readFile(projectId, remoteNode.id)) as Record<
          string,
          unknown
        >;
        expect(previousBody.meta).toMatchObject({ moduleId: `${applicationId}-module-a` });
        expect(committed?.operations[0]?.draft?.schemaProps).toHaveProperty(
          'gatewayEditorDocument',
          { ...previousBody, id: 'draft-write' },
        );
        await adapter.writeFileAtomic(
          projectId,
          remoteNode.id,
          { ...previousBody, marker: 'continued edit' },
          {
            expectedLocalRevision: (await adapter.readFileVersioned(projectId, remoteNode.id))
              .localRevision,
          },
        );
        await adapter.flushPendingChanges(projectId);
        expect(committed?.operations[0]?.draft?.moduleId).toBe('server-business-module');
        await adapter.writeFile(projectId, remoteNode.id, {
          ...previousBody,
          meta: { moduleId: 'selected-business-module' },
        });
        await adapter.flushPendingChanges(projectId);
        expect(committed?.operations[0]?.draft?.moduleId).toBe('selected-business-module');
        await expect(
          adapter.getResourcePublicationFileIds(projectId, remoteNode.id),
        ).resolves.toEqual([remoteNode.id]);
        await expect(
          adapter.validateResourcePublication(projectId, remoteNode.id),
        ).resolves.toBeUndefined();
        // API diagnostics are advisory; publication does not repeat the editor validation gate.
        await baseVfs.writeFile(projectId, remoteNode.id, {});
        await expect(
          adapter.validateResourcePublication(projectId, remoteNode.id),
        ).resolves.toBeUndefined();
        await baseVfs.writeFile(projectId, remoteNode.id, {
          type: 'api-gateway',
          nodes: [{ id: 'start' }],
          edges: [{ source: 'start', target: 'missing' }],
        });
        await expect(
          adapter.validateResourcePublication(projectId, remoteNode.id),
        ).resolves.toBeUndefined();
      }
      adapter.dispose();
    },
  );

  it('repairs a missing local content row before accepting a remote conflict', async () => {
    const projectId = 'project-missing-content-conflict';
    const applicationId = 'app-missing-content-conflict';
    const now = Date.now();
    const remoteNode = {
      id: 'page-missing-content',
      type: 'file' as const,
      docType: 'page' as const,
      name: '远端页面',
      parentId: null,
      remoteId: 'draft-missing-content',
      remoteModuleId: `${applicationId}-module-a`,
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
            { moduleId: `${applicationId}-module-a`, applicationId, moduleName: '业务模块 A' },
            { moduleId: `${applicationId}-module-b`, applicationId, moduleName: '业务模块 B' },
            { moduleId: `${applicationId}-module-c`, applicationId, moduleName: '业务模块 C' },
          ];
        }
        if (path === `/app/workspace/${applicationId}/snapshot`) {
          return {
            generation: '0',
            projectRevision: '0',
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
              nodeId: remoteNode.id,
              remoteId: item.remoteId,
              docType: 'page',
              status: 'ok',
              nodeRevision: remoteNode.nodeRevision,
              contentRevision: remoteNode.contentRevision,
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
    });

    await adapter.initialize(projectId);
    await adapter.captureReadyProjectGeneration(projectId);
    await adapter.getSyncSummary(projectId);
    await baseVfs.putFileSyncState(projectId, {
      fileId: remoteNode.id,
      docType: 'page',
      remoteId: remoteNode.remoteId,
      status: 'conflict',
      localRevision: 0,
      remoteNodeRevision: remoteNode.nodeRevision,
      remoteContentRevision: remoteNode.contentRevision,
      updatedAt: now,
    });
    // Older clients accumulated one observation for every unrelated workspace advance.
    for (let revision = 1; revision <= 5; revision++) {
      await baseVfs.putWorkspaceConflict(projectId, {
        id: `metadata-version:${revision}:page-missing-content`,
        projectId,
        fileId: remoteNode.id,
        operationId: `snapshot:${revision}`,
        reason: '远端文件与本地未同步修改冲突，已保留本地版本',
        createdAt: now + revision,
      });
    }

    const details = await adapter.getSyncDetails(projectId);
    expect(details.conflicts[0]?.relatedConflictIds).toHaveLength(5);
    expect(await baseVfs.listWorkspaceConflicts(projectId)).toHaveLength(5);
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
    expect(contentRequests.length).toBeGreaterThan(0);
    expect(new Set(contentRequests)).toEqual(new Set([remoteNode.remoteId]));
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

  it('preserves both versions in recovery history when accepting a remote path conflict', async () => {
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
      docType: 'page' as const,
      name: '同名页面',
      parentId: null,
      remoteId: 'remote-draft',
      remoteModuleId: `${applicationId}-module-a`,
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
            { moduleId: `${applicationId}-module-a`, applicationId, moduleName: '业务模块 A' },
            { moduleId: `${applicationId}-module-b`, applicationId, moduleName: '业务模块 B' },
            { moduleId: `${applicationId}-module-c`, applicationId, moduleName: '业务模块 C' },
          ];
        }
        if (path === `/app/workspace/${applicationId}/snapshot`) {
          return {
            generation: '0',
            projectRevision: '0',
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
        if (path.endsWith('/contents:batch'))
          return {
            applicationId,
            items: [
              {
                nodeId: remoteNode.id,
                remoteId: remoteNode.remoteId,
                docType: 'page',
                status: 'ok',
                nodeRevision: remoteNode.nodeRevision,
                contentRevision: remoteNode.contentRevision,
                draft: {
                  pageId: remoteNode.remoteId,
                  pageName: remoteNode.name,
                  pageDefinition: { body: [], marker: 'remote' },
                  dataStructure: {},
                },
              },
            ],
          };
        if (path === `/app/workspace/${applicationId}/commit`) {
          const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
          revision += 1;
          return {
            generation: '0',
            projectRevision: '0',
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
    });
    await adapter.initialize(projectId);
    await adapter.captureReadyProjectGeneration(projectId);
    await expect(adapter.getSyncSummary(projectId)).resolves.toEqual(
      expect.objectContaining({ conflicts: 1 }),
    );
    // Older clients used a workspace revision in each metadata conflict ID.
    // Their raw observations remain available until an explicit resolution succeeds.
    for (const oldRevision of ['100', '101', '102']) {
      await baseVfs.putWorkspaceConflict(projectId, {
        id: `metadata-path:${oldRevision}:remote-page`,
        projectId,
        fileId: 'local-page',
        remoteFileId: 'remote-page',
        operationId: `snapshot:${oldRevision}`,
        reason: 'legacy path conflict',
        createdAt: Number(oldRevision),
      });
    }
    const details = await adapter.getSyncDetails(projectId);
    // Count affected files once while preserving known and legacy version evidence.
    expect(details.summary.conflicts).toBe(1);
    expect(details.conflicts).toHaveLength(1);
    expect(details.conflicts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fileId: 'local-page',
          remoteFileId: 'remote-page',
        }),
      ]),
    );
    expect(details.conflicts[0]?.relatedConflictIds).toHaveLength(4);
    expect(details.conflicts.every((item) => item.reason.includes('同名页面'))).toBe(true);
    expect(await baseVfs.listWorkspaceConflicts(projectId)).toHaveLength(4);

    vi.mocked(client.request).mockRejectedValueOnce(new Error('snapshot unavailable'));
    await expect(
      adapter.resolveConflict(projectId, details.conflicts[0]!.id, 'accept-remote'),
    ).rejects.toThrow('snapshot unavailable');
    expect(await baseVfs.listWorkspaceConflicts(projectId)).toHaveLength(4);

    await adapter.resolveConflict(projectId, details.conflicts[0]!.id, 'accept-remote');
    await expect(adapter.flushPendingChanges(projectId)).resolves.toEqual(
      expect.objectContaining({ conflicts: 0 }),
    );

    const nodes = await adapter.listTree(projectId);
    expect(nodes).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'remote-page', name: '同名页面' })]),
    );
    expect(nodes.some((node) => node.id === 'local-page')).toBe(false);
    expect((await adapter.listSyncRecoveryBackups(projectId))[0]?.files).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fileId: 'local-page',
          local: expect.objectContaining({ marker: 'keep-me' }),
        }),
      ]),
    );
    await expect(adapter.getSyncDetails(projectId)).resolves.toEqual(
      expect.objectContaining({
        summary: expect.objectContaining({ conflicts: 0 }),
        conflicts: [],
      }),
    );
    adapter.dispose();
  });

  it('splits a large local batch delete into ordered server-safe commit batches', async () => {
    const projectId = 'project-large-delete';
    const applicationId = 'app-large-delete';
    const now = Date.now();
    const manifestNodes = Array.from({ length: 121 }, (_, index) => ({
      id: `page-${index}`,
      type: 'file' as const,
      docType: 'page' as const,
      name: `页面 ${index}`,
      parentId: null,
      remoteId: `draft-${index}`,
      remoteModuleId: `${applicationId}-module-a`,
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
              moduleId: `${applicationId}-module-a`,
              applicationId,
              moduleName: '业务模块 A',
            },
            {
              moduleId: `${applicationId}-module-b`,
              applicationId,
              moduleName: '业务模块 B',
            },
            {
              moduleId: `${applicationId}-module-c`,
              applicationId,
              moduleName: '业务模块 C',
            },
          ];
        }
        if (path === `/app/workspace/${applicationId}/snapshot`) {
          return {
            generation: '0',
            projectRevision: '0',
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
            generation: '0',
            projectRevision: '0',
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
    });
    await adapter.initialize(projectId);
    await adapter.captureReadyProjectGeneration(projectId);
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
    await expect(adapter.listTree(projectId)).resolves.toEqual([]);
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
      docType: 'page' as const,
      name: `搜索页面 ${String(index).padStart(3, '0')}`,
      parentId: null,
      remoteId: `search-draft-${index}`,
      remoteModuleId: `${applicationId}-module-a`,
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
            { moduleId: `${applicationId}-module-a`, applicationId, moduleName: '业务模块 A' },
            { moduleId: `${applicationId}-module-b`, applicationId, moduleName: '业务模块 B' },
            { moduleId: `${applicationId}-module-c`, applicationId, moduleName: '业务模块 C' },
          ];
        }
        if (path === `/app/workspace/${applicationId}/snapshot`) {
          return {
            generation: '0',
            projectRevision: '0',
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
          const items = (options?.body ?? []) as Array<{ remoteId: string; docType: 'page' }>;
          contentBatches.push(items.map((item) => item.remoteId));
          return {
            applicationId,
            items: items.map((item) => ({
              remoteId: item.remoteId,
              docType: item.docType,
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
    });
    await adapter.initialize(projectId);
    await adapter.captureReadyProjectGeneration(projectId);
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

    const workingOnly = await adapter.searchWorkspace(projectId, {
      kind: 'text',
      query: 'UNSAVED_SEARCH_MARKER',
      fileIds: ['search-page-249'],
      workingContents: { 'search-page-249': 'UNSAVED_SEARCH_MARKER' },
    });
    expect(workingOnly.matches.map((match) => match.fileId)).toEqual(['search-page-249']);
    expect(workingOnly.complete).toBe(true);
    expect(workingOnly.searchedFileCount).toBe(1);
    expect(contentBatches).toHaveLength(4);

    const emptyWorking = await adapter.searchWorkspace(projectId, {
      kind: 'text',
      query: 'COMMON_SEARCH_MARKER',
      fileIds: ['search-page-249'],
      workingContents: { 'search-page-249': '' },
    });
    expect(emptyWorking.matches).toEqual([]);
    expect(emptyWorking.complete).toBe(true);
    expect(contentBatches).toHaveLength(4);

    const scoped = await adapter.searchWorkspace(projectId, {
      kind: 'text',
      query: 'COMMON_SEARCH_MARKER',
      fileIds: ['search-page-248'],
    });
    expect(scoped.matches.map((match) => match.fileId)).toEqual(['search-page-248']);
    expect(scoped.complete).toBe(true);
    expect(contentBatches).toHaveLength(5);
    expect(contentBatches[4]).toEqual(['search-draft-248']);

    const aborted = new AbortController();
    aborted.abort(new DOMException('Search cancelled', 'AbortError'));
    await expect(
      adapter.searchWorkspace(projectId, { kind: 'text', query: 'COMMON' }, aborted.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(contentBatches).toHaveLength(5);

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
        docType: 'page' as const,
        name: `待删除页面 ${index + 1}`,
        parentId: null,
        remoteId: `delete-draft-${suffix}`,
        remoteModuleId: `${applicationId}-module-a`,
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
            { moduleId: `${applicationId}-module-a`, applicationId, moduleName: '业务模块 A' },
            { moduleId: `${applicationId}-module-b`, applicationId, moduleName: '业务模块 B' },
            { moduleId: `${applicationId}-module-c`, applicationId, moduleName: '业务模块 C' },
          ];
        }
        if (path === `/app/workspace/${applicationId}/snapshot`) {
          return {
            generation: '0',
            projectRevision: '0',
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
        if (path.endsWith('/contents:batch'))
          return {
            applicationId,
            items: nodesForRevision(snapshotRevision).map((node) => ({
              nodeId: node.id,
              remoteId: node.remoteId,
              docType: 'page',
              status: 'ok',
              nodeRevision: node.nodeRevision,
              contentRevision: node.contentRevision,
              draft: {
                pageId: node.remoteId,
                pageName: node.name,
                pageDefinition: { body: [] },
                dataStructure: {},
              },
            })),
          };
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
            generation: '0',
            projectRevision: '0',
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
    });
    await adapter.initialize(projectId);
    await adapter.captureReadyProjectGeneration(projectId);
    await adapter.getSyncSummary(projectId);
    await adapter.deleteNodes(
      projectId,
      nodesForRevision('1').map((node) => node.id),
    );
    await expect(adapter.flushPendingChanges(projectId)).rejects.toMatchObject({
      code: 'WORKSPACE_SYNC_INCOMPLETE',
      summary: { conflicts: 1 },
    });
    const conflicted = await adapter.getSyncDetails(projectId);

    expect(conflicted.conflicts).toHaveLength(1);
    await adapter.resolveConflict(projectId, conflicted.conflicts[0]!.id, 'keep-local');
    await adapter.flushPendingChanges(projectId);

    expect(commits).toHaveLength(2);
    expect(commits[1]).toEqual(
      expect.objectContaining({
        expectedGeneration: '0',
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
    await expect(adapter.listTree(projectId)).resolves.toEqual([]);
    const resolved = await adapter.getSyncDetails(projectId);
    expect(resolved.operations).toEqual([]);
    expect(resolved.conflicts).toEqual([]);

    adapter.dispose();
  });
  it.each([
    { docType: 'requirement' as const, original: '# Before', updated: '# After' },
    { docType: 'plan' as const, original: '# 计划', updated: '# 计划 v2' },
    {
      docType: 'tableDesign' as const,
      original: {
        type: 'database-er-module-table-design',
        version: 2,
        format: 'unified',
        resources: [{ resourceId: 'bound-db', resourceName: '关联数据库' }],
        resourceName: '关联数据库',
        graph: { id: 'design', name: '画布名称', tables: [], relations: [] },
        tables: [],
      },
      updated: {
        type: 'database-er-module-table-design',
        version: 2,
        format: 'unified',
        resources: [{ resourceId: 'bound-db', resourceName: '数据库新名称' }],
        resourceName: '数据库新名称',
        graph: { id: 'design', name: '画布新名称', tables: [], relations: [] },
        tables: [],
      },
    },
    {
      docType: 'ontology' as const,
      original: { entities: [], version: { number: 1 } },
      updated: { entities: ['order'], version: { number: 1 } },
    },
  ])(
    'loads, saves and recycles $docType through typed workspace operations',
    async ({ docType, original, updated }) => {
      const id = '0123456789abcdef0123456789abcdef';
      const node = {
        id,
        remoteId: id,
        type: 'file',

        docType,
        name: docType === 'tableDesign' ? '我的独立表结构.db.json' : 'Design',
        parentId: 'models-dir',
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
              generation: '0',
              projectRevision: '0',
              applicationId: 'app-doc',
              mode: 'v2',
              revision: '1',
              minRetainedRevision: '1',
              fileTree: {
                version: 1,
                applicationId: 'app-doc',
                updatedAt: '',
                nodes: [
                  {
                    id: 'models-dir',
                    type: 'directory',
                    name: '模型设计',
                    parentId: null,
                    createdAt: 1,
                    updatedAt: 1,
                  },
                  node,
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
          if (path.endsWith('/contents:batch'))
            return {
              applicationId: 'app-doc',
              items: [
                {
                  remoteId: id,
                  docType,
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
              generation: '0',
              projectRevision: '0',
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
        getTopUnit: () => 'tenant',
        client,
        baseVfs: new IndexedDBFileSystemAdapter({ scopeKey: `document-${docType}` }),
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
        if (docType === 'tableDesign') {
          expect((await adapter.getNode('project-doc', id))?.name).toBe(node.name);
          expect((await adapter.listTree('project-doc')).find((item) => item.id === id)?.name).toBe(
            node.name,
          );
          expect(saved.node?.name).toBe(node.name);
          expect(saved.draft?.docName).toBe(node.name);
          await adapter.rename('project-doc', id, '重命名表结构.db.json');
          await adapter.flushPendingChanges('project-doc');
          expect((await adapter.getNode('project-doc', id))?.name).toBe('重命名表结构.db.json');
          expect(commits.flatMap((command) => command.operations).at(-1)?.draft?.docName).toBe(
            '重命名表结构.db.json',
          );
        }
        if (docType === 'ontology') {
          const created = await adapter.createFile(
            'project-doc',
            'models-dir',
            '新模型',
            'ontology',
            { scope: { moduleId: 'other' } },
          );
          await adapter.flushPendingChanges('project-doc');
          const operation = commits
            .flatMap((command) => command.operations)
            .find((op) => op.nodeId === created.id)!;
          expect(created.id.length).toBeGreaterThan(0);
          expect(created.id.length).toBeLessThanOrEqual(32);
          expect(operation.node?.parentId).toBe('models-dir');
          expect(operation.node?.docType).toBe('ontology');
          const model = JSON.parse(operation.draft?.docContent as string);
          expect(model.$schema).toBe('locode.business-ontology/v1');
          expect(model.scope).toEqual({
            topUnit: 'tenant',
            applicationId: 'app-doc',
            moduleId: 'other',
          });
          expect(model.version.baseVersion).toBeUndefined();
        }

        await adapter.deleteFile('project-doc', id);
        await adapter.flushPendingChanges('project-doc');
        expect(commits.flatMap((command) => command.operations)).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ kind: 'delete', docType, remoteId: id }),
          ]),
        );
      } finally {
        adapter.dispose();
      }
    },
  );
});
