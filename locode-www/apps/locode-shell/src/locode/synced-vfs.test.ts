import type { FileContent, FSNodeMetadata, VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import { validateGateway, type PageSchema } from '@shenbi/schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocodeDraftLink } from './draft-link-store';
import { __resetLocodeSyncedVfsCachesForTests, LocodeSyncedVfsAdapter } from './synced-vfs';

const {
  ensureLocodeInternalModulesMock,
  listLocodeDraftLinksMock,
  loadLocodeDraftLinkMock,
  saveLocodeDraftLinkMock,
  saveLocodeDraftLinksMock,
  removeLocodeDraftLinkMock,
  removeLocodeDraftLinksMock,
} = vi.hoisted(() => ({
  ensureLocodeInternalModulesMock: vi.fn(async (...args: unknown[]) => {
    void args;
    return [];
  }),
  loadLocodeDraftLinkMock: vi.fn(
    async (...args: unknown[]): Promise<LocodeDraftLink | undefined> => {
      void args;
      return undefined;
    },
  ),
  listLocodeDraftLinksMock: vi.fn(async (): Promise<LocodeDraftLink[]> => []),
  saveLocodeDraftLinkMock: vi.fn(async (...args: unknown[]) => {
    void args;
    return undefined;
  }),
  saveLocodeDraftLinksMock: vi.fn(async (...args: unknown[]) => {
    void args;
    return undefined;
  }),
  removeLocodeDraftLinkMock: vi.fn(async (...args: unknown[]) => {
    void args;
    return undefined;
  }),
  removeLocodeDraftLinksMock: vi.fn(async (...args: unknown[]) => {
    void args;
    return undefined;
  }),
}));

vi.mock('./application', async () => {
  const actual = await vi.importActual<typeof import('./application')>('./application');
  return {
    ...actual,
    ensureLocodeInternalModules: (...args: unknown[]) => ensureLocodeInternalModulesMock(...args),
  };
});

vi.mock('./draft-link-store', () => ({
  configureLocodeDraftLinkScope: vi.fn(() => () => undefined),
  listLocodeDraftLinks: listLocodeDraftLinksMock,
  listLocodeDraftLinkMetadata: () => listLocodeDraftLinksMock(),
  loadLocodeDraftLink: loadLocodeDraftLinkMock,
  saveLocodeDraftLink: saveLocodeDraftLinkMock,
  saveLocodeDraftLinks: saveLocodeDraftLinksMock,
  removeLocodeDraftLink: removeLocodeDraftLinkMock,
  removeLocodeDraftLinks: removeLocodeDraftLinksMock,
}));

function createPageSchema(name: string): PageSchema {
  return {
    id: name,
    name,
    state: {
      loading: { default: false },
    },
    params: {
      id: '{{ route.id }}',
    },
    methods: {
      load: {
        params: [],
        body: [],
      },
    },
    lifecycle: {
      onMount: [],
    },
    computed: {
      total: {
        deps: ['state.list'],
        expr: '{{ state.list.length }}',
      },
    },
    body: [],
    dialogs: [],
  };
}

function createNode(): FSNodeMetadata {
  return {
    id: 'page-1',
    name: 'Page 1',
    type: 'file',
    fileType: 'page',
    parentId: null,
    path: '/Page 1.page.json',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function createApiNode(): FSNodeMetadata {
  return {
    id: 'api-1',
    name: 'API 1',
    type: 'file',
    fileType: 'api',
    parentId: null,
    path: '/API 1.api.json',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function createDbNode(): FSNodeMetadata {
  return {
    id: 'db-1',
    name: '测试MySQL',
    type: 'file',
    fileType: 'db',
    parentId: null,
    path: '/测试MySQL.db.json',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function createGatewaySchema(name: string): Record<string, unknown> {
  return {
    type: 'api-gateway',
    name,
    meta: {
      taskType: 'P',
      routeUrl: '/attendance/list',
      requestBodyType: 'obj',
      logLevel: 7,
      exitWhenError: true,
      optDesc: '考勤查询',
      apiTag: 'attendance',
      fakeData: '{"ok":true}',
    },
    nodes: [
      {
        id: 'start-1',
        kind: 'start',
        label: 'Start',
        position: { x: 0, y: 0 },
        config: {
          path: '/attendance/list',
          httpMethod: 'POST',
        },
      },
      {
        id: 'end-1',
        kind: 'end',
        label: 'End',
        position: { x: 240, y: 0 },
        config: {
          resultType: 'data',
          resultDataName: 'resultData',
        },
      },
    ],
    edges: [
      {
        id: 'edge-1',
        source: 'start-1',
        sourceHandle: 'request',
        target: 'end-1',
        targetHandle: 'result',
      },
    ],
    params: {
      pageNo: 1,
    },
  };
}

function createDatabaseDocument(name: string): FileContent {
  return {
    id: 'test-mysql',
    name,
    databaseType: 'mysql',
    nodes: [],
    edges: [],
    groups: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

function createBaseVfs(node: FSNodeMetadata): VirtualFileSystemAdapter {
  return Object.assign(new IndexedDBFileSystemAdapter(), {
    initialize: vi.fn(async () => undefined),
    listTree: vi.fn(async () => [node]),
    createFile: vi.fn(async () => node),
    readFile: vi.fn(async () => createPageSchema('Page 1')),
    writeFile: vi.fn(async () => undefined),
    deleteFile: vi.fn(async () => undefined),
    createDirectory: vi.fn(async () => node),
    deleteDirectory: vi.fn(async () => undefined),
    rename: vi.fn(async () => node),
    move: vi.fn(async () => node),
    getNode: vi.fn(async () => node),
    getNodeByPath: vi.fn(async () => node),
  });
}

describe('LocodeSyncedVfsAdapter', () => {
  beforeEach(() => {
    __resetLocodeSyncedVfsCachesForTests();
    ensureLocodeInternalModulesMock.mockClear();
    ensureLocodeInternalModulesMock.mockImplementation(async (...args: unknown[]) => {
      void args;
      return [];
    });
    loadLocodeDraftLinkMock.mockReset();
    loadLocodeDraftLinkMock.mockResolvedValue(undefined);
    listLocodeDraftLinksMock.mockReset();
    listLocodeDraftLinksMock.mockResolvedValue([]);
    saveLocodeDraftLinkMock.mockReset();
    saveLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      void args;
      return undefined;
    });
    saveLocodeDraftLinksMock.mockReset();
    saveLocodeDraftLinksMock.mockImplementation(async (...args: unknown[]) => {
      void args;
      return undefined;
    });
    removeLocodeDraftLinkMock.mockReset();
    removeLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      void args;
      return undefined;
    });
    removeLocodeDraftLinksMock.mockReset();
    removeLocodeDraftLinksMock.mockImplementation(async (...args: unknown[]) => {
      void args;
      return undefined;
    });
  });

  it('persists the same normalized API document locally and natively without modifying the caller', async () => {
    const node = createApiNode();
    const baseVfs = createBaseVfs(node) as IndexedDBFileSystemAdapter;
    vi.spyOn(baseVfs, 'getWorkspaceMeta').mockResolvedValue(undefined);
    vi.spyOn(baseVfs, 'getFileSyncState').mockResolvedValue(undefined);
    vi.spyOn(baseVfs, 'writeFileAtomic').mockResolvedValue(undefined as never);
    const request = vi.fn();
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app1',
      baseVfs,
      client: { request } as never,
    });
    vi.spyOn(
      adapter as unknown as { ensureWorkspaceSyncReady: () => Promise<void> },
      'ensureWorkspaceSyncReady',
    ).mockResolvedValue(undefined);
    const detail = 'x'.repeat(255) + '😀 full detailed content';
    const content = createGatewaySchema('API 1');
    delete (content.meta as Record<string, unknown>).routeUrl;
    delete ((content.nodes as Record<string, unknown>[])[0]!.config as Record<string, unknown>)
      .httpMethod;
    (content.meta as Record<string, unknown>).optDesc = detail;
    content.extProps = {
      requestBody: { description: detail },
      responses: [{ description: detail }],
    };
    const original = structuredClone(content);
    await adapter.writeFile('project', node.id, content);
    const persisted = vi.mocked(baseVfs.writeFile).mock.calls[0]![2] as Record<string, any>;
    expect(persisted.meta.optDesc).toBe('x'.repeat(255));
    expect(persisted.meta.routeUrl).toBe('/attendance/list');
    expect(persisted.nodes[0].config.httpMethod).toBe('POST');
    expect(
      validateGateway(persisted).some((issue) => issue.code === 'gateway.metaFieldRequired'),
    ).toBe(false);
    expect(persisted.extProps).toEqual(content.extProps);
    const operation = await (
      adapter as unknown as {
        buildWorkspaceUpsertOperation: (
          projectId: string,
          node: FSNodeMetadata,
          content: FileContent,
        ) => Promise<{ draft: Record<string, any> }>;
      }
    ).buildWorkspaceUpsertOperation('project', node, content);
    expect(operation.draft.optDesc).toBe(persisted.meta.optDesc);
    expect(operation.draft.schemaProps.gatewayEditorDocument.meta.optDesc).toBe(
      persisted.meta.optDesc,
    );
    expect(operation.draft.schemaProps.gatewayEditorDocument).toEqual(persisted);
    expect(operation.draft.extProps.requestBody).toEqual(
      (content.extProps as Record<string, unknown>).requestBody,
    );
    expect(content).toEqual(original);
    expect(request).not.toHaveBeenCalled();
  });

  it.each(['existing-common-identity', 'native-current-common'])(
    'new model defaults to the observed common identity %s',
    async (moduleId) => {
      const node = {
        ...createNode(),
        fileType: 'ontology' as const,
        path: '/.agent-runtime/model',
      };
      const baseVfs = createBaseVfs(node);
      const request = vi.fn(async (path: string) => {
        expect(path).toBe('/app/module/list/app1');
        return [
          { applicationId: 'other', moduleId: 'foreign-common', moduleType: 'C' },
          { applicationId: 'app1', moduleId, moduleType: 'C' },
        ];
      });
      const adapter = new LocodeSyncedVfsAdapter({
        applicationId: 'app1',
        baseVfs,
        client: { request } as never,
      });
      vi.spyOn(
        adapter as unknown as { ensureWorkspaceSyncReady: () => Promise<void> },
        'ensureWorkspaceSyncReady',
      ).mockResolvedValue(undefined);
      await adapter.createFile('project', null, 'Model', 'ontology', {});
      expect(request).toHaveBeenCalledOnce();
      expect(baseVfs.createFile).toHaveBeenCalledWith(
        'project',
        null,
        'Model',
        'ontology',
        expect.objectContaining({
          scope: expect.objectContaining({ applicationId: 'app1', moduleId }),
        }),
        expect.any(Object),
      );
    },
  );

  it('refuses an ambiguous common identity before creating a model', async () => {
    const baseVfs = createBaseVfs(createNode());
    const request = vi.fn(async () => [
      { applicationId: 'app1', moduleId: 'common-one', moduleType: 'C' },
      { applicationId: 'app1', moduleId: 'common-two', moduleType: 'C' },
    ]);
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app1',
      baseVfs,
      client: { request } as never,
    });
    vi.spyOn(
      adapter as unknown as { ensureWorkspaceSyncReady: () => Promise<void> },
      'ensureWorkspaceSyncReady',
    ).mockResolvedValue(undefined);
    await expect(adapter.createFile('project', null, 'Model', 'ontology', {})).rejects.toThrow(
      '无法确认当前应用唯一的通用模块',
    );
    expect(baseVfs.createFile).not.toHaveBeenCalled();
  });

  it.each([22, 32])(
    'preserves an unchanged %i-character stored model scope on save',
    async (length) => {
      const node = {
        ...createNode(),
        fileType: 'ontology' as const,
        path: '/.agent-runtime/model',
      };
      const baseVfs = createBaseVfs(node);
      vi.spyOn(baseVfs as IndexedDBFileSystemAdapter, 'getWorkspaceMeta').mockResolvedValue(
        undefined,
      );
      const request = vi.fn();
      const adapter = new LocodeSyncedVfsAdapter({
        applicationId: 'app1',
        baseVfs,
        client: { request } as never,
      });
      vi.spyOn(
        adapter as unknown as { ensureWorkspaceSyncReady: () => Promise<void> },
        'ensureWorkspaceSyncReady',
      ).mockResolvedValue(undefined);
      const content = { scope: { applicationId: 'app1', moduleId: 'M'.repeat(length) } };
      await adapter.writeFile('project', node.id, content);
      expect(baseVfs.writeFile).toHaveBeenCalledExactlyOnceWith('project', node.id, content);
      expect(request).not.toHaveBeenCalled();
    },
  );

  it('aggregates paginated page, api, and flow recycle files for the current app', async () => {
    const pageRows = Array.from({ length: 500 }, (_, index) => ({
      pageId: `page-${index}`,
      pageName: `Page ${index}`,
      lastUpdateTime: '2024-01-01T00:00:00.000Z',
    }));
    const request = vi.fn(async (path: string, options?: { query?: Record<string, unknown> }) => {
      if (path === '/page/info/recycle') {
        return options?.query?.pageNo === 1
          ? { objList: pageRows, pageDesc: { totalRows: 501 } }
          : {
              objList: [
                {
                  pageId: 'page-final',
                  pageName: 'Final Page',
                  moduleId: 'module-page',
                  createTime: '2024-01-01T00:00:00.000Z',
                  lastUpdateTime: '2024-02-01T00:00:00.000Z',
                },
              ],
              pageDesc: { totalRows: 501 },
            };
      }
      if (path === '/dde/info/recycle') {
        return {
          objList: [
            {
              optApiId: 'api-1',
              optName: 'Deleted API',
              lastUpdateTime: '2024-03-01T00:00:00.000Z',
            },
          ],
          pageDesc: { totalRows: 1 },
        };
      }
      if (path === '/flow/define/recycle') {
        return {
          objList: [
            {
              flowCode: 'flow-1',
              flowName: 'Deleted Flow',
              lastUpdateTime: '2024-04-01T00:00:00.000Z',
            },
          ],
          pageDesc: { totalRows: 1 },
        };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: createBaseVfs(createNode()),
      client: { request } as never,
    });

    const files = await adapter.listRecycleFiles('app-1');

    expect(files).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'page-final',
          name: 'Final Page',
          fileType: 'page',
          moduleId: 'module-page',
          path: '/回收站/Final Page.page.json',
        }),
        expect.objectContaining({
          id: 'api-1',
          name: 'Deleted API',
          fileType: 'api',
          path: '/回收站/Deleted API.api.json',
        }),
        expect.objectContaining({
          id: 'flow-1',
          name: 'Deleted Flow',
          fileType: 'flow',
          path: '/回收站/Deleted Flow.flow.json',
        }),
      ]),
    );
    expect(request).toHaveBeenCalledWith(
      '/page/info/recycle',
      expect.objectContaining({ query: expect.objectContaining({ applicationId: 'app-1' }) }),
    );
    expect(request).toHaveBeenCalledWith(
      '/page/info/recycle',
      expect.objectContaining({ query: expect.objectContaining({ pageNo: 2 }) }),
    );
  });

  it('maps recycled document rows back to file types, treating plan as md', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/app/document/recycle/app-1') {
        return {
          objList: [
            { docId: 'doc-plan', docName: '发布计划', docType: 'plan' },
            { docId: 'doc-req', docName: '需求说明书', docType: 'requirement' },
            { docId: 'doc-db', docName: '订单库', docType: 'tableDesign' },
            { docId: 'doc-onto', docName: '业务模型', docType: 'ontology' },
            { docId: 'doc-other', docName: '普通文档', docType: 'note' },
          ],
        };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: createBaseVfs(createNode()),
      client: { request } as never,
    });

    const files = await adapter.listRecycleFiles('app-1');

    expect(files).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'doc-plan',
          name: '发布计划',
          fileType: 'md',
          path: '/回收站/发布计划.md',
        }),
        expect.objectContaining({
          id: 'doc-req',
          name: '需求说明书',
          fileType: 'md',
          path: '/回收站/需求说明书.md',
        }),
        expect.objectContaining({
          id: 'doc-db',
          name: '订单库',
          fileType: 'db',
          path: '/回收站/订单库.db.json',
        }),
        expect.objectContaining({
          id: 'doc-onto',
          name: '业务模型',
          fileType: 'ontology',
          path: '/回收站/业务模型.ontology.json',
        }),
        expect.objectContaining({
          id: 'doc-other',
          name: '普通文档',
          fileType: 'document',
          path: '/回收站/普通文档.document.json',
        }),
      ]),
    );
  });

  it('clears the whole app recycle bin by listing all recycle files first', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/page/info/recycle') {
        return {
          objList: [{ pageId: 'page-1', pageName: 'Deleted Page' }],
          pageDesc: { totalRows: 1 },
        };
      }
      if (path === '/dde/info/recycle') {
        return {
          objList: [{ optApiId: 'api-1', optName: 'Deleted API' }],
          pageDesc: { totalRows: 1 },
        };
      }
      if (path === '/flow/define/recycle') {
        return {
          objList: [{ flowCode: 'flow-1', flowName: 'Deleted Flow' }],
          pageDesc: { totalRows: 1 },
        };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: createBaseVfs(createNode()),
      client: { request } as never,
    });

    vi.spyOn(adapter, 'captureProjectGeneration').mockReturnValue('9007199254740993');
    await adapter.clearRecycleBin('app-1');

    expect(request).toHaveBeenCalledWith('/page/info/clearRecycle', {
      method: 'POST',
      headers: { 'X-Project-Generation': '9007199254740993' },
      body: ['page-1'],
    });
    expect(request).toHaveBeenCalledWith('/dde/info/clearRecycle', {
      method: 'POST',
      headers: { 'X-Project-Generation': '9007199254740993' },
      body: ['api-1'],
    });
    expect(request).toHaveBeenCalledWith('/flow/define/clearRecycle', {
      method: 'POST',
      headers: { 'X-Project-Generation': '9007199254740993' },
      body: ['flow-1'],
    });
  });

  it('uses the db document name as the visible node name for editor tabs', async () => {
    const node = {
      ...createDbNode(),
      displayName: 'AI日志',
      name: '__db_resource__svc-1',
      path: '/__db_resource__svc-1.db.json',
    };
    const baseVfs = createBaseVfs(node);
    baseVfs.readFile = vi.fn(async () => createDatabaseDocument('AI日志'));
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: { request: vi.fn(async () => ({ ok: true })) } as never,
    });

    const result = await adapter.getNode('app-1', 'db-1');

    expect(baseVfs.readFile).not.toHaveBeenCalled();
    expect(result?.name).toBe('AI日志');
    expect(result?.path).toBe('/__db_resource__svc-1.db.json');
  });

  it('uses the generated DB AI context resourceName as the visible tab name', async () => {
    const node = {
      ...createDbNode(),
      displayName: 'AI测试数据库',
      id: '__db_resource__svc-1__context',
      name: '__db_resource__svc-1__context',
      path: '/__db_resource__svc-1__context.db.json',
    };
    const baseVfs = createBaseVfs(node);
    baseVfs.readFile = vi.fn(async () => ({
      type: 'database-er-ai-context',
      version: 1,
      resourceId: 'svc-1',
      resourceName: 'AI测试数据库',
      scannedAt: '2026-05-28T00:00:00.000Z',
      tables: [],
    }));
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: { request: vi.fn(async () => ({ ok: true })) } as never,
    });

    const result = await adapter.getNode('app-1', '__db_resource__svc-1__context');

    expect(baseVfs.readFile).not.toHaveBeenCalled();
    expect(result?.name).toBe('AI测试数据库');
    expect(result?.path).toBe('/__db_resource__svc-1__context.db.json');
  });

  it('executes remote gateway draft requests through backend /dde/runDraft endpoints', async () => {
    const node = createApiNode();
    const gatewayContent = createGatewaySchema('API 1');
    const baseVfs = createBaseVfs(node);
    baseVfs.readFile = vi.fn(async () => gatewayContent);
    const client = { request: vi.fn(async () => ({ code: 0 })) };

    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: 'api-1',
      fileType: 'api',
      remoteId: 'remote-api-1',
      syncStatus: 'synced',
      lastSyncedDigest: JSON.stringify(gatewayContent),
    });

    listLocodeDraftLinksMock.mockResolvedValue([
      {
        projectId: 'app-1',
        fileId: 'api-1',
        fileType: 'api',
        remoteId: 'remote-api-1',
        syncStatus: 'synced',
      },
    ]);

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    const result = await adapter.executeFile('app-1', 'api-1', {
      method: 'POST',
      path: '/attendance/list',
      query: { pageNo: 1 },
      body: { status: 'ok' },
    });

    expect(client.request).toHaveBeenCalledWith(
      '/dde/runDraft/remote-api-1',
      expect.objectContaining({
        method: 'POST',
        query: { pageNo: 1 },
        body: { status: 'ok' },
      }),
    );
    expect(result.status).toBe(200);
    expect(result.nativeExecution).toEqual({
      applicationId: 'app-1',
      fileId: 'remote-api-1',
      executor: 'gateway-draft',
      outcome: 'completed',
    });
  });

  it('retains a lost native response as unknown execution without treating the display status as proof', async () => {
    const node = createApiNode();
    const gatewayContent = createGatewaySchema('API 1');
    const baseVfs = createBaseVfs(node);
    baseVfs.readFile = vi.fn(async () => gatewayContent);
    const transportError = new Error('Response lost after possible delivery');
    const client = {
      request: vi.fn(async () => {
        throw transportError;
      }),
    };
    const link: LocodeDraftLink = {
      projectId: 'app-1',
      fileId: 'api-1',
      fileType: 'api',
      remoteId: 'remote-api-1',
      syncStatus: 'synced',
      lastSyncedDigest: JSON.stringify(gatewayContent),
    };
    loadLocodeDraftLinkMock.mockResolvedValue(link);
    listLocodeDraftLinksMock.mockResolvedValue([link]);
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });
    const result = await adapter.executeFile('app-1', 'api-1', {}, { mode: 'run', method: 'POST' });
    expect(client.request).toHaveBeenCalledTimes(1);
    expect(result.error).toBe(transportError);
    expect(result.nativeExecution).toEqual({
      applicationId: 'app-1',
      fileId: 'remote-api-1',
      executor: 'gateway-published',
      outcome: 'unknown',
    });
  });

  it('maps runTargetNodeId to backend debugId for remote gateway debug requests', async () => {
    const node = createApiNode();
    const gatewayContent = createGatewaySchema('API 1');
    const baseVfs = createBaseVfs(node);
    baseVfs.readFile = vi.fn(async () => gatewayContent);
    const client = { request: vi.fn(async () => ({ code: 0 })) };

    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: 'api-1',
      fileType: 'api',
      remoteId: 'remote-api-1',
      syncStatus: 'synced',
      lastSyncedDigest: JSON.stringify(gatewayContent),
    });

    listLocodeDraftLinksMock.mockResolvedValue([
      {
        projectId: 'app-1',
        fileId: 'api-1',
        fileType: 'api',
        remoteId: 'remote-api-1',
        syncStatus: 'synced',
      },
    ]);

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.executeFile(
      'app-1',
      'api-1',
      {
        query: { pageNo: 1 },
        body: { status: 'ok' },
      },
      { method: 'POST', runTargetNodeId: 'data2' },
    );

    expect(client.request).toHaveBeenCalledWith(
      '/dde/runDraft/remote-api-1',
      expect.objectContaining({
        method: 'POST',
        query: { pageNo: 1, debugId: 'data2' },
        body: { status: 'ok' },
      }),
    );
  });

  it('starts and controls remote gateway debug sessions through backend session endpoints', async () => {
    const node = createApiNode();
    const gatewayContent = createGatewaySchema('API 1');
    const baseVfs = createBaseVfs(node);
    baseVfs.readFile = vi.fn(async () => gatewayContent);
    const client = {
      request: vi.fn(async (path: string) => {
        if (path === '/dde/debug/start') {
          return { sessionId: 'debug-1', status: 'paused' };
        }
        if (path === '/dde/debug/debug-1/command') {
          return { sessionId: 'debug-1', status: 'paused', stepNo: 1 };
        }
        if (path === '/dde/debug/debug-1') {
          return { sessionId: 'debug-1', status: 'stopped' };
        }
        throw new Error(`Unexpected request: ${path}`);
      }),
    };

    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: 'api-1',
      fileType: 'api',
      remoteId: 'remote-api-1',
      syncStatus: 'synced',
      lastSyncedDigest: JSON.stringify(gatewayContent),
    });

    listLocodeDraftLinksMock.mockResolvedValue([
      {
        projectId: 'app-1',
        fileId: 'api-1',
        fileType: 'api',
        remoteId: 'remote-api-1',
        syncStatus: 'synced',
      },
    ]);

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await expect(
      adapter.startDebugSession(
        'app-1',
        'api-1',
        { query: { pageNo: 1 }, body: { status: 'ok' } },
        { method: 'POST', runTargetNodeId: 'data2', breakpoints: ['data2'] },
      ),
    ).resolves.toEqual({ sessionId: 'debug-1', status: 'paused' });
    await expect(
      adapter.sendDebugCommand('app-1', 'debug-1', { command: 'stepInto' }),
    ).resolves.toEqual({ sessionId: 'debug-1', status: 'paused', stepNo: 1 });
    await expect(adapter.stopDebugSession('app-1', 'debug-1')).resolves.toEqual({
      sessionId: 'debug-1',
      status: 'stopped',
    });

    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/dde/debug/start',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          optApiId: 'remote-api-1',
          method: 'POST',
          queryParams: { pageNo: 1 },
          body: { status: 'ok' },
          runTargetNodeId: 'data2',
          breakpoints: ['data2'],
        }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(
      2,
      '/dde/debug/debug-1/command',
      expect.objectContaining({
        method: 'POST',
        body: { command: 'stepInto' },
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(
      3,
      '/dde/debug/debug-1',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});
