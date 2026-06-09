import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileContent, FSNodeMetadata, VirtualFileSystemAdapter } from '@shenbi/editor-core';
import type { PageSchema } from '@shenbi/schema';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type { LocodeDraftLink } from './draft-link-store';

const {
  ensureLocodeInternalModulesMock,
  loadLocodeDraftLinkMock,
  saveLocodeDraftLinkMock,
  removeLocodeDraftLinkMock,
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
  saveLocodeDraftLinkMock: vi.fn(async (...args: unknown[]) => {
    void args;
    return undefined;
  }),
  removeLocodeDraftLinkMock: vi.fn(async (...args: unknown[]) => {
    void args;
    return undefined;
  }),
}));

vi.mock('./application', async () => {
  const actual = await vi.importActual<typeof import('./application')>('./application');
  return {
    ...actual,
    ensureLocodeInternalModules: (...args: Parameters<typeof actual.ensureLocodeInternalModules>) =>
      ensureLocodeInternalModulesMock(...args),
  };
});

vi.mock('./draft-link-store', () => ({
  loadLocodeDraftLink: loadLocodeDraftLinkMock,
  saveLocodeDraftLink: saveLocodeDraftLinkMock,
  removeLocodeDraftLink: removeLocodeDraftLinkMock,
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

function createMobileNode(): FSNodeMetadata {
  return {
    id: 'mobile-1',
    name: 'Mobile 1',
    type: 'file',
    fileType: 'mobile',
    parentId: null,
    path: '/Mobile 1.mobile.json',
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

function createFlowNode(): FSNodeMetadata {
  return {
    id: 'flow-1',
    name: 'Flow 1',
    type: 'file',
    fileType: 'flow',
    parentId: null,
    path: '/Flow 1.flow.json',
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

function createFlowSchema(name: string): FileContent {
  return {
    id: 'flow-local-1',
    name,
    type: 'workflow-flow',
    attrs: {
      flowName: name,
      expireOpt: 'O',
      flowDesc: '',
    },
    nodes: [
      {
        id: 'start-1',
        type: 'start',
        x: 120,
        y: 120,
        properties: {
          nodeName: '开始',
        },
      },
      {
        id: 'end-1',
        type: 'end',
        x: 120,
        y: 420,
        properties: {
          nodeName: '结束',
        },
      },
    ],
    edges: [],
    variables: [],
    stages: [],
    roles: [],
    organizes: [],
  };
}

function createPublishableFlowSchema(name: string): FileContent {
  const schema = createFlowSchema(name) as Record<string, unknown>;
  return {
    ...schema,
    nodes: [
      ...((schema.nodes as unknown[]) ?? []).slice(0, 1),
      {
        id: 'task-1',
        type: 'commonly',
        x: 120,
        y: 270,
        properties: {
          nodeName: 'Task',
        },
      },
      ...((schema.nodes as unknown[]) ?? []).slice(1),
    ],
    edges: [
      {
        id: 'edge-start-task',
        startNodeId: 'start-1',
        endNodeId: 'task-1',
        properties: {},
      },
      {
        id: 'edge-task-end',
        startNodeId: 'task-1',
        endNodeId: 'end-1',
        properties: {},
      },
    ],
    stages: [{ stageCode: 'stage-1', stageName: 'Stage 1' }],
    roles: [{ roleCode: 'role-1', roleName: 'Role 1' }],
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

function createDraftDigest(node: FSNodeMetadata, content: FileContent): string {
  return JSON.stringify({
    fileType: node.fileType,
    name: node.name,
    content,
  });
}

function createBaseVfs(node: FSNodeMetadata): VirtualFileSystemAdapter {
  return {
    initialize: vi.fn(async () => undefined),
    listTree: vi.fn(async () => []),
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
  };
}

describe('LocodeSyncedVfsAdapter', () => {
  beforeEach(() => {
    ensureLocodeInternalModulesMock.mockClear();
    ensureLocodeInternalModulesMock.mockImplementation(async (...args: unknown[]) => {
      void args;
      return [];
    });
    loadLocodeDraftLinkMock.mockReset();
    loadLocodeDraftLinkMock.mockResolvedValue(undefined);
    saveLocodeDraftLinkMock.mockReset();
    saveLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      void args;
      return undefined;
    });
    removeLocodeDraftLinkMock.mockReset();
    removeLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      void args;
      return undefined;
    });
  });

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

  it('dispatches recycle restore and permanent delete operations by file type', async () => {
    const request = vi.fn(async () => ({}));
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: createBaseVfs(createNode()),
      client: { request } as never,
    });

    await adapter.restoreRecycleFiles('app-1', [
      { id: 'page-1', fileType: 'page' },
      { id: 'api-1', fileType: 'api' },
      { id: 'flow-1', fileType: 'flow' },
    ]);
    await adapter.deleteRecycleFiles('app-1', [
      { id: 'page-1', fileType: 'page' },
      { id: 'api-1', fileType: 'api' },
      { id: 'flow-1', fileType: 'flow' },
    ]);

    expect(request).toHaveBeenCalledWith('/page/info/recover/page-1', { method: 'POST' });
    expect(request).toHaveBeenCalledWith('/dde/info/recover/api-1', { method: 'POST' });
    expect(request).toHaveBeenCalledWith('/flow/define/recover/flow-1', { method: 'PUT' });
    expect(request).toHaveBeenCalledWith('/page/info/clearRecycle', {
      method: 'POST',
      body: ['page-1'],
    });
    expect(request).toHaveBeenCalledWith('/dde/info/clearRecycle', {
      method: 'POST',
      body: ['api-1'],
    });
    expect(request).toHaveBeenCalledWith('/flow/define/clearRecycle', {
      method: 'POST',
      body: ['flow-1'],
    });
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

    await adapter.clearRecycleBin('app-1');

    expect(request).toHaveBeenCalledWith('/page/info/clearRecycle', {
      method: 'POST',
      body: ['page-1'],
    });
    expect(request).toHaveBeenCalledWith('/dde/info/clearRecycle', {
      method: 'POST',
      body: ['api-1'],
    });
    expect(request).toHaveBeenCalledWith('/flow/define/clearRecycle', {
      method: 'POST',
      body: ['flow-1'],
    });
  });

  it('passes a requested page id to local VFS and remote draft sync', async () => {
    const node = {
      ...createNode(),
      id: 'page-json-id',
      path: '/指定页面.page.json',
    };
    const baseVfs = createBaseVfs(node);
    const client = { request: vi.fn(async () => ({ pageId: 'page-json-id' })) };
    const content = {
      ...createPageSchema('指定页面'),
      id: 'page-json-id',
    };

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.createFile('app-1', null, '指定页面', 'page', content, { id: 'page-json-id' });

    expect(baseVfs.createFile).toHaveBeenCalledWith('app-1', null, '指定页面', 'page', content, {
      id: 'page-json-id',
    });
    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/page/info/draft',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          pageId: 'page-json-id',
        }),
      }),
    );
    expect(saveLocodeDraftLinkMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fileId: 'page-json-id',
        remoteId: 'page-json-id',
      }),
    );
  });

  it('syncs mobile page creation through the page draft backend API', async () => {
    const node = {
      ...createMobileNode(),
      id: 'mobile-json-id',
      name: '移动页面',
      path: '/移动页面.mobile.json',
    };
    const baseVfs = createBaseVfs(node);
    const client = { request: vi.fn(async () => ({ pageId: 'mobile-json-id' })) };
    const content = {
      ...createPageSchema('移动页面'),
      id: 'mobile-json-id',
      viewport: {
        mode: 'content' as const,
        widthMode: 'fixed' as const,
        width: 375,
      },
    };

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.createFile('app-1', null, '移动页面', 'mobile', content, {
      id: 'mobile-json-id',
    });

    expect(baseVfs.createFile).toHaveBeenCalledWith('app-1', null, '移动页面', 'mobile', content, {
      id: 'mobile-json-id',
    });
    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/page/info/draft',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          pageId: 'mobile-json-id',
          pageName: '移动页面',
          pageDefinition: expect.objectContaining({
            surface: 'mobile',
            viewport: content.viewport,
          }),
        }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(2, '/page/info/publish/mobile-json-id', {
      method: 'POST',
    });
    expect(saveLocodeDraftLinkMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fileId: 'mobile-json-id',
        fileType: 'mobile',
        remoteId: 'mobile-json-id',
        lastPublishedDigest: createDraftDigest(node, content),
      }),
    );
  });

  it('passes a requested api id to local VFS and remote draft sync', async () => {
    const node = {
      ...createApiNode(),
      id: 'api-json-id',
      path: '/指定接口.api.json',
    };
    const baseVfs = createBaseVfs(node);
    const client = { request: vi.fn(async () => ({ optApiId: 'api-json-id' })) };
    const content = {
      ...createGatewaySchema('指定接口'),
      id: 'api-json-id',
    };

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.createFile('app-1', null, '指定接口', 'api', content, { id: 'api-json-id' });

    expect(baseVfs.createFile).toHaveBeenCalledWith('app-1', null, '指定接口', 'api', content, {
      id: 'api-json-id',
    });
    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/dde/info/draft',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          optApiId: 'api-json-id',
        }),
      }),
    );
    expect(saveLocodeDraftLinkMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fileId: 'api-json-id',
        remoteId: 'api-json-id',
      }),
    );
  });

  it('rejects new page sync when backend returns a different requested id', async () => {
    const node = {
      ...createNode(),
      id: 'page-json-id',
    };
    const baseVfs = createBaseVfs(node);
    const client = { request: vi.fn(async () => ({ pageId: 'backend-page-id' })) };
    const content = {
      ...createPageSchema('指定页面'),
      id: 'page-json-id',
    };

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await expect(
      adapter.createFile('app-1', null, '指定页面', 'page', content, { id: 'page-json-id' }),
    ).rejects.toThrow('后台返回的页面ID与请求不一致: page-json-id -> backend-page-id');
  });

  it('skips remote draft sync when saved content is unchanged from the last synced payload', async () => {
    const node = createNode();
    const baseVfs = createBaseVfs(node);
    const client = { request: vi.fn(async () => ({ pageId: 'remote-page-1' })) };
    const content = createPageSchema('Page 1');
    const draftDigest = createDraftDigest(node, content);

    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: 'page-1',
      fileType: 'page',
      remoteId: 'remote-page-1',
      syncStatus: 'synced',
      lastSyncedDigest: draftDigest,
      lastPublishedDigest: draftDigest,
    });

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.writeFile('app-1', 'page-1', content);

    expect(baseVfs.writeFile).toHaveBeenCalledWith('app-1', 'page-1', content);
    expect(ensureLocodeInternalModulesMock).not.toHaveBeenCalled();
    expect(client.request).not.toHaveBeenCalled();
  });

  it('skips mobile page remote draft sync when saved content is unchanged', async () => {
    const node = createMobileNode();
    const baseVfs = createBaseVfs(node);
    const client = { request: vi.fn(async () => ({ pageId: 'remote-mobile-1' })) };
    const content = createPageSchema('Mobile 1');
    const draftDigest = createDraftDigest(node, content);

    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: 'mobile-1',
      fileType: 'mobile',
      remoteId: 'remote-mobile-1',
      syncStatus: 'synced',
      lastSyncedDigest: draftDigest,
      lastPublishedDigest: draftDigest,
    });

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.writeFile('app-1', 'mobile-1', content);

    expect(baseVfs.writeFile).toHaveBeenCalledWith('app-1', 'mobile-1', content);
    expect(ensureLocodeInternalModulesMock).not.toHaveBeenCalled();
    expect(client.request).not.toHaveBeenCalled();
  });

  it('retries remote publish when the draft is synced but the current payload was not marked as published', async () => {
    const node = createNode();
    const baseVfs = createBaseVfs(node);
    const client = { request: vi.fn(async () => ({ pageId: 'remote-page-1' })) };
    const content = createPageSchema('Page 1');
    const draftDigest = createDraftDigest(node, content);

    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: 'page-1',
      fileType: 'page',
      remoteId: 'remote-page-1',
      syncStatus: 'synced',
      lastSyncedDigest: draftDigest,
    });

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.writeFile('app-1', 'page-1', content);

    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/page/info/draft',
      expect.objectContaining({
        method: 'PUT',
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(2, '/page/info/publish/remote-page-1', {
      method: 'POST',
    });
    expect(saveLocodeDraftLinkMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fileId: 'page-1',
        lastSyncedDigest: draftDigest,
        lastPublishedDigest: draftDigest,
      }),
    );
  });

  it('syncs remote draft when content changes after the last synced payload', async () => {
    const node = createNode();
    const baseVfs = createBaseVfs(node);
    const client = { request: vi.fn(async () => ({ pageId: 'remote-page-1' })) };
    const previousContent = createPageSchema('Page 1');
    const nextContent = createPageSchema('Page 1 updated');
    const nextDraftDigest = createDraftDigest(node, nextContent);

    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: 'page-1',
      fileType: 'page',
      remoteId: 'remote-page-1',
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(node, previousContent),
      lastPublishedDigest: createDraftDigest(node, previousContent),
    });

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.writeFile('app-1', 'page-1', nextContent);

    expect(ensureLocodeInternalModulesMock).toHaveBeenCalledTimes(1);
    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/page/info/draft',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          pageId: 'remote-page-1',
          pageDefinition: {
            computed: nextContent.computed,
            body: [],
            dialogs: [],
          },
          dataStructure: {
            state: nextContent.state,
            params: nextContent.params,
            methods: nextContent.methods,
            lifecycle: nextContent.lifecycle,
          },
        }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(2, '/page/info/publish/remote-page-1', {
      method: 'POST',
    });
    expect(saveLocodeDraftLinkMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fileId: 'page-1',
        syncStatus: 'synced',
        lastSyncedDigest: nextDraftDigest,
        lastPublishedDigest: nextDraftDigest,
      }),
    );
  });

  it('syncs mobile page changes through the page draft backend API', async () => {
    const node = createMobileNode();
    const baseVfs = createBaseVfs(node);
    const client = { request: vi.fn(async () => ({ pageId: 'remote-mobile-1' })) };
    const previousContent = createPageSchema('Mobile 1');
    const nextContent = {
      ...createPageSchema('Mobile 1 updated'),
      viewport: {
        mode: 'content' as const,
        widthMode: 'fixed' as const,
        width: 375,
      },
    };
    const nextDraftDigest = createDraftDigest(node, nextContent);

    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: 'mobile-1',
      fileType: 'mobile',
      remoteId: 'remote-mobile-1',
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(node, previousContent),
      lastPublishedDigest: createDraftDigest(node, previousContent),
    });

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.writeFile('app-1', 'mobile-1', nextContent);

    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/page/info/draft',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          pageId: 'remote-mobile-1',
          pageDefinition: expect.objectContaining({
            surface: 'mobile',
            viewport: nextContent.viewport,
            body: [],
            dialogs: [],
          }),
          dataStructure: expect.objectContaining({
            state: nextContent.state,
            params: nextContent.params,
            methods: nextContent.methods,
            lifecycle: nextContent.lifecycle,
          }),
        }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(2, '/page/info/publish/remote-mobile-1', {
      method: 'POST',
    });
    expect(saveLocodeDraftLinkMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fileId: 'mobile-1',
        fileType: 'mobile',
        syncStatus: 'synced',
        lastSyncedDigest: nextDraftDigest,
        lastPublishedDigest: nextDraftDigest,
      }),
    );
  });

  it('syncs page rename to the remote draft metadata', async () => {
    const originalNode = createNode();
    const renamedNode = {
      ...originalNode,
      name: 'Page 1 renamed',
      path: '/Page 1 renamed.page.json',
    };
    const baseVfs = createBaseVfs(originalNode);
    baseVfs.rename = vi.fn(async () => renamedNode);
    baseVfs.readFile = vi.fn(async () => createPageSchema('Page 1'));
    const client = { request: vi.fn(async () => ({ pageId: 'remote-page-1' })) };

    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: 'page-1',
      fileType: 'page',
      remoteId: 'remote-page-1',
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(originalNode, createPageSchema('Page 1')),
      lastPublishedDigest: createDraftDigest(originalNode, createPageSchema('Page 1')),
    });

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    const result = await adapter.rename('app-1', 'page-1', 'Page 1 renamed');

    expect(result).toEqual(renamedNode);
    expect(baseVfs.rename).toHaveBeenCalledWith('app-1', 'page-1', 'Page 1 renamed');
    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/page/info/draft',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          pageId: 'remote-page-1',
          pageName: 'Page 1 renamed',
        }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(2, '/page/info/publish/remote-page-1', {
      method: 'POST',
    });
  });

  it('syncs mobile page rename to the remote draft metadata', async () => {
    const originalNode = createMobileNode();
    const renamedNode = {
      ...originalNode,
      name: 'Mobile 1 renamed',
      path: '/Mobile 1 renamed.mobile.json',
    };
    const baseVfs = createBaseVfs(originalNode);
    baseVfs.rename = vi.fn(async () => renamedNode);
    baseVfs.readFile = vi.fn(async () => createPageSchema('Mobile 1'));
    const client = { request: vi.fn(async () => ({ pageId: 'remote-mobile-1' })) };

    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: 'mobile-1',
      fileType: 'mobile',
      remoteId: 'remote-mobile-1',
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(originalNode, createPageSchema('Mobile 1')),
      lastPublishedDigest: createDraftDigest(originalNode, createPageSchema('Mobile 1')),
    });

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    const result = await adapter.rename('app-1', 'mobile-1', 'Mobile 1 renamed');

    expect(result).toEqual(renamedNode);
    expect(baseVfs.rename).toHaveBeenCalledWith('app-1', 'mobile-1', 'Mobile 1 renamed');
    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/page/info/draft',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          pageId: 'remote-mobile-1',
          pageName: 'Mobile 1 renamed',
        }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(2, '/page/info/publish/remote-mobile-1', {
      method: 'POST',
    });
    expect(saveLocodeDraftLinkMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fileId: 'mobile-1',
        fileType: 'mobile',
        remoteId: 'remote-mobile-1',
      }),
    );
  });

  it('recycles synced mobile pages through the page backend API', async () => {
    const node = createMobileNode();
    const baseVfs = createBaseVfs(node);
    const client = { request: vi.fn(async () => undefined) };
    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: 'mobile-1',
      fileType: 'mobile',
      remoteId: 'remote-mobile-1',
      syncStatus: 'synced',
    });

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.deleteFile('app-1', 'mobile-1');

    expect(client.request).toHaveBeenCalledWith('/page/info/recycle/remote-mobile-1', {
      method: 'POST',
    });
    expect(baseVfs.deleteFile).toHaveBeenCalledWith('app-1', 'mobile-1');
    expect(removeLocodeDraftLinkMock).toHaveBeenCalledWith('app-1', 'mobile-1');
  });

  it('keeps db documents on the local VFS path without remote draft sync', async () => {
    ensureLocodeInternalModulesMock.mockClear();
    saveLocodeDraftLinkMock.mockClear();
    const node = createDbNode();
    const baseVfs = createBaseVfs(node);
    const client = { request: vi.fn(async () => ({ ok: true })) };
    const content = createDatabaseDocument('测试MySQL');

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.writeFile('app-1', 'db-1', content);

    expect(baseVfs.writeFile).toHaveBeenCalledWith('app-1', 'db-1', content);
    expect(ensureLocodeInternalModulesMock).not.toHaveBeenCalled();
    expect(saveLocodeDraftLinkMock).not.toHaveBeenCalled();
    expect(client.request).not.toHaveBeenCalled();
  });

  it('creates workflow drafts with the frontend file id as flowCode', async () => {
    const node = createFlowNode();
    const baseVfs = createBaseVfs(node);
    const client = {
      request: vi.fn(async () => undefined),
    };
    const content = createPublishableFlowSchema('Flow 1');

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.createFile('app-1', null, 'Flow 1', 'flow', content);

    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/flow/define/draft',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          flowCode: 'flow-1',
        }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(2, '/flow/define/publish/flow-1', {
      method: 'POST',
    });
    expect(saveLocodeDraftLinkMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fileId: 'flow-1',
        remoteId: 'flow-1',
        lastPublishedDigest: createDraftDigest(node, content),
      }),
    );
  });

  it('keeps newly-created empty workflow drafts local until a business node is added', async () => {
    const node = createFlowNode();
    const baseVfs = createBaseVfs(node);
    const client = {
      request: vi.fn(async () => undefined),
    };
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    const result = await adapter.createFile(
      'app-1',
      null,
      'Flow 1',
      'flow',
      createFlowSchema('Flow 1'),
    );

    expect(result).toEqual(node);
    expect(client.request).not.toHaveBeenCalled();
    expect(saveLocodeDraftLinkMock).not.toHaveBeenCalled();
  });

  it('blocks saving and publishing workflow drafts that only have start and end nodes', async () => {
    const node = createFlowNode();
    const baseVfs = createBaseVfs(node);
    const client = {
      request: vi.fn(async () => undefined),
    };
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await expect(adapter.writeFile('app-1', 'flow-1', createFlowSchema('Flow 1'))).rejects.toThrow(
      '画布中只有开始和结束节点',
    );

    expect(baseVfs.writeFile).not.toHaveBeenCalled();
    expect(client.request).not.toHaveBeenCalled();
  });

  it('keeps the frontend flowCode when backend omits a response id', async () => {
    const node = createFlowNode();
    const baseVfs = createBaseVfs(node);
    const client = {
      request: vi.fn(async () => undefined),
    };
    const content = createPublishableFlowSchema('Flow 1');

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.createFile('app-1', null, 'Flow 1', 'flow', content);

    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/flow/define/draft',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({ flowCode: 'flow-1' }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(2, '/flow/define/publish/flow-1', {
      method: 'POST',
    });
    expect(saveLocodeDraftLinkMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fileId: 'flow-1',
        remoteId: 'flow-1',
        syncStatus: 'synced',
        lastPublishedDigest: createDraftDigest(node, content),
      }),
    );
  });

  it('recovers workflow drafts from a stale local-id mapping when the remote draft is missing', async () => {
    const node = createFlowNode();
    const baseVfs = createBaseVfs(node);
    const staleLink: LocodeDraftLink = {
      projectId: 'app-1',
      fileId: 'flow-1',
      fileType: 'flow',
      remoteId: 'flow-1',
      syncStatus: 'synced',
      lastSyncedDigest: 'old',
    };
    loadLocodeDraftLinkMock.mockResolvedValue(staleLink);
    const client = {
      request: vi.fn(async (path: string, options?: { method?: string }) => {
        if (path === '/flow/define/draft' && options?.method === 'PUT') {
          throw new Error('流程不存在！');
        }
        return undefined;
      }),
    };
    const content = createPublishableFlowSchema('Flow 1');

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.writeFile('app-1', 'flow-1', content);

    expect(removeLocodeDraftLinkMock).toHaveBeenCalledWith('app-1', 'flow-1');
    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/flow/define/draft',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({ flowCode: 'flow-1' }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(
      2,
      '/flow/define/draft',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({ flowCode: 'flow-1' }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(3, '/flow/define/publish/flow-1', {
      method: 'POST',
    });
    expect(saveLocodeDraftLinkMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fileId: 'flow-1',
        remoteId: 'flow-1',
        lastPublishedDigest: createDraftDigest(node, content),
      }),
    );
  });

  it('uses the db document name as the visible node name for editor tabs', async () => {
    const node = {
      ...createDbNode(),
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

    expect(result?.name).toBe('AI日志');
    expect(result?.path).toBe('/__db_resource__svc-1.db.json');
  });

  it('uses the generated DB AI context resourceName as the visible tab name', async () => {
    const node = {
      ...createDbNode(),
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

    expect(result?.name).toBe('AI测试数据库');
    expect(result?.path).toBe('/__db_resource__svc-1__context.db.json');
  });

  it('hides internal db resource files when listing nodes for workspace restore', async () => {
    const node = {
      ...createDbNode(),
      id: 'db-restore-1',
      name: '__db_resource__svc-restore',
      path: '/__db_resource__svc-restore.db.json',
    };
    const baseVfs = createBaseVfs(node);
    baseVfs.listTree = vi.fn(async () => [node]);
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: { request: vi.fn(async () => ({ ok: true })) } as never,
    });

    const result = await adapter.listTree('app-1');

    expect(result).toEqual([]);
  });

  it('hides generated DB AI context files from the visible tree', async () => {
    const pageNode = createNode();
    const contextNode = {
      ...createDbNode(),
      id: 'db-context-1',
      name: '__db_resource__svc-restore__context',
      path: '/__db_resource__svc-restore__context.db.json',
    };
    const tableContextNode = {
      ...createDbNode(),
      id: 'db-table-context-1',
      name: '__db_resource__svc-restore__table__users_abc1234',
      path: '/__db_resource__svc-restore__table__users_abc1234.db.json',
    };
    const baseVfs = createBaseVfs(pageNode);
    baseVfs.listTree = vi.fn(async () => [pageNode, contextNode, tableContextNode]);
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: { request: vi.fn(async () => ({ ok: true })) } as never,
    });

    const result = await adapter.listTree('app-1');

    expect(result).toEqual([pageNode]);
  });

  it('syncs gateway rename to the remote draft metadata', async () => {
    const originalNode = createApiNode();
    const renamedNode = { ...originalNode, name: 'API 1 renamed', path: '/API 1 renamed.api.json' };
    const baseVfs = createBaseVfs(originalNode);
    baseVfs.rename = vi.fn(async () => renamedNode);
    baseVfs.readFile = vi.fn(async () => createGatewaySchema('API 1'));
    const client = { request: vi.fn(async () => ({ optApiId: 'remote-api-1' })) };

    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: 'api-1',
      fileType: 'api',
      remoteId: 'remote-api-1',
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(originalNode, createGatewaySchema('API 1')),
      lastPublishedDigest: createDraftDigest(originalNode, createGatewaySchema('API 1')),
    });

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    const result = await adapter.rename('app-1', 'api-1', 'API 1 renamed');

    expect(result).toEqual(renamedNode);
    expect(baseVfs.rename).toHaveBeenCalledWith('app-1', 'api-1', 'API 1 renamed');
    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/dde/info/draft',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          optApiId: 'remote-api-1',
          optName: 'API 1 renamed',
        }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(2, '/dde/info/publish/remote-api-1', {
      method: 'POST',
    });
  });

  it('syncs backend-ready gateway payloads including dataOptDescJson, schemaProps, and extProps', async () => {
    const node = createApiNode();
    const baseVfs = createBaseVfs(node);
    const client = { request: vi.fn(async () => ({ optApiId: 'remote-api-1' })) };
    const content = createGatewaySchema('API 1');
    const draftDigest = createDraftDigest(node, content);

    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: 'api-1',
      fileType: 'api',
      remoteId: 'remote-api-1',
      syncStatus: 'synced',
      lastSyncedDigest: JSON.stringify({}),
      lastPublishedDigest: JSON.stringify({}),
    });

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.writeFile('app-1', 'api-1', content);

    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/dde/info/draft',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          optApiId: 'remote-api-1',
          taskType: 'P',
          routeUrl: '/attendance/list',
          requestBodyType: 'obj',
          logLevel: 7,
          exitWhenError: true,
          apiTag: 'attendance',
          fakeData: '{"ok":true}',
          optDesc: '考勤查询',
          dataOptDescJson: expect.objectContaining({
            nodes: expect.arrayContaining([
              expect.objectContaining({ type: 'start' }),
              expect.objectContaining({
                type: 'results',
                callParams: expect.objectContaining({
                  resultType: 'data',
                  returnData: 'resultData',
                }),
              }),
            ]),
          }),
          schemaProps: expect.objectContaining({
            gatewayEditorDocument: expect.objectContaining({
              type: 'api-gateway',
              meta: expect.objectContaining({
                taskType: 'P',
              }),
            }),
          }),
          extProps: expect.objectContaining({
            params: {
              pageNo: 1,
            },
          }),
        }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(2, '/dde/info/publish/remote-api-1', {
      method: 'POST',
    });
    expect(saveLocodeDraftLinkMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fileId: 'api-1',
        lastSyncedDigest: draftDigest,
        lastPublishedDigest: draftDigest,
      }),
    );
  });

  it('executes remote gateway debug requests through backend /dde/debug endpoints', async () => {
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
      '/dde/debug/remote-api-1',
      expect.objectContaining({
        method: 'POST',
        query: { pageNo: 1 },
        body: { status: 'ok' },
      }),
    );
    expect(result.status).toBe(200);
  });
});
