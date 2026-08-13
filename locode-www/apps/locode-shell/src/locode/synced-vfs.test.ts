import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  FileContent,
  FileType,
  FSNodeMetadata,
  VirtualFileSystemAdapter,
} from '@shenbi/editor-core';
import type { PageSchema } from '@shenbi/schema';
import { __resetLocodeSyncedVfsCachesForTests, LocodeSyncedVfsAdapter } from './synced-vfs';
import type { LocodeDraftLink } from './draft-link-store';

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
    ensureLocodeInternalModules: (...args: Parameters<typeof actual.ensureLocodeInternalModules>) =>
      ensureLocodeInternalModulesMock(...args),
  };
});

vi.mock('./draft-link-store', () => ({
  configureLocodeDraftLinkScope: vi.fn(() => () => undefined),
  listLocodeDraftLinks: listLocodeDraftLinksMock,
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

function createReactPageNode(): FSNodeMetadata {
  return {
    id: 'react-page-1',
    name: 'React Page 1',
    type: 'file',
    fileType: 'react-page',
    parentId: null,
    path: '/React Page 1.page.tsx',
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

function createStatefulBaseVfs(initialNodes: FSNodeMetadata[] = []) {
  const nodes = new Map(initialNodes.map((node) => [node.id, { ...node }]));
  const contents = new Map<string, FileContent>();
  const extensionByFileType: Partial<Record<FileType, string>> = {
    page: '.page.json',
    mobile: '.mobile.json',
    api: '.api.json',
    flow: '.flow.json',
    db: '.db.json',
    dict: '.dict.json',
    menu: '.menu.json',
    md: '.md',
    'react-page': '.page.tsx',
    'react-page-module': '.tsx',
  };
  const buildPath = (node: FSNodeMetadata) => {
    const parentPath = node.parentId ? (nodes.get(node.parentId)?.path ?? '') : '';
    const extension =
      node.type === 'file' && node.fileType ? (extensionByFileType[node.fileType] ?? '') : '';
    return `${parentPath}/${node.name}${extension}`;
  };
  const vfs: VirtualFileSystemAdapter = {
    initialize: vi.fn(async () => undefined),
    listTree: vi.fn(async () => Array.from(nodes.values()).map((node) => ({ ...node }))),
    createFile: vi.fn(
      async (
        _projectId: string,
        parentId: string | null,
        name: string,
        fileType: FileType,
        content: FileContent,
        options?: { id?: string },
      ) => {
        const id = options?.id ?? `file-${nodes.size + 1}`;
        if (nodes.has(id)) {
          throw new Error(`duplicate id: ${id}`);
        }
        const node: FSNodeMetadata = {
          id,
          name,
          type: 'file',
          fileType,
          parentId,
          path: '',
          createdAt: 1,
          updatedAt: 1,
        };
        node.path = buildPath(node);
        if (Array.from(nodes.values()).some((item) => item.path === node.path)) {
          throw new Error(`duplicate path: ${node.path}`);
        }
        nodes.set(id, node);
        contents.set(id, content);
        return { ...node };
      },
    ),
    readFile: vi.fn(async (_projectId: string, fileId: string) => {
      const content = contents.get(fileId);
      if (content === undefined) {
        throw new Error(`missing content: ${fileId}`);
      }
      return content;
    }),
    writeFile: vi.fn(async (_projectId: string, fileId: string, content: FileContent) => {
      contents.set(fileId, content);
    }),
    deleteFile: vi.fn(async (_projectId: string, fileId: string) => {
      nodes.delete(fileId);
      contents.delete(fileId);
    }),
    createDirectory: vi.fn(
      async (
        _projectId: string,
        parentId: string | null,
        name: string,
        options?: { id?: string },
      ) => {
        const id = options?.id ?? `dir-${nodes.size + 1}`;
        if (nodes.has(id)) {
          throw new Error(`duplicate id: ${id}`);
        }
        const node: FSNodeMetadata = {
          id,
          name,
          type: 'directory',
          parentId,
          path: '',
          createdAt: 1,
          updatedAt: 1,
        };
        node.path = buildPath(node);
        nodes.set(id, node);
        return { ...node };
      },
    ),
    deleteDirectory: vi.fn(async (_projectId: string, dirId: string) => {
      nodes.delete(dirId);
    }),
    rename: vi.fn(async (_projectId: string, nodeId: string, newName: string) => {
      const node = nodes.get(nodeId);
      if (!node) {
        throw new Error(`missing node: ${nodeId}`);
      }
      const renamed = { ...node, name: newName, path: buildPath({ ...node, name: newName }) };
      if (
        Array.from(nodes.values()).some((item) => item.id !== nodeId && item.path === renamed.path)
      ) {
        throw new Error(`duplicate path: ${renamed.path}`);
      }
      nodes.set(nodeId, renamed);
      return { ...renamed };
    }),
    move: vi.fn(async (_projectId: string, nodeId: string, newParentId: string | null) => {
      const node = nodes.get(nodeId);
      if (!node) {
        throw new Error(`missing node: ${nodeId}`);
      }
      const moved = { ...node, parentId: newParentId };
      nodes.set(nodeId, moved);
      return { ...moved };
    }),
    getNode: vi.fn(async (_projectId: string, nodeId: string) => {
      const node = nodes.get(nodeId);
      return node ? { ...node } : undefined;
    }),
    getNodeByPath: vi.fn(async (_projectId: string, path: string) => {
      const node = Array.from(nodes.values()).find((item) => item.path === path);
      return node ? { ...node } : undefined;
    }),
  };
  return { vfs, nodes, contents };
}

const FILE_TREE_TABLE_DESIGN_PATH = '/app/module/tableDesign/app-1_files';

function getTableDesignPutFileTree(request: { mock: { calls: unknown[][] } }):
  | {
      nodes?: Array<Record<string, unknown>>;
      tombstones?: Array<Record<string, unknown>>;
      [key: string]: unknown;
    }
  | undefined {
  const call = request.mock.calls.find(([path, options]) => {
    const requestOptions = options as { method?: string } | undefined;
    return path === FILE_TREE_TABLE_DESIGN_PATH && requestOptions?.method === 'PUT';
  });
  const options = call?.[1] as
    | { body?: { locodeIde?: { fileTree?: Record<string, unknown> } } }
    | undefined;
  return options?.body?.locodeIde?.fileTree;
}

function getLastTableDesignPutFileTree(request: { mock: { calls: unknown[][] } }):
  | {
      nodes?: Array<Record<string, unknown>>;
      tombstones?: Array<Record<string, unknown>>;
      [key: string]: unknown;
    }
  | undefined {
  const calls = request.mock.calls.filter(([path, options]) => {
    const requestOptions = options as { method?: string } | undefined;
    return path === FILE_TREE_TABLE_DESIGN_PATH && requestOptions?.method === 'PUT';
  });
  const options = calls[calls.length - 1]?.[1] as
    | { body?: { locodeIde?: { fileTree?: Record<string, unknown> } } }
    | undefined;
  return options?.body?.locodeIde?.fileTree;
}

function getTableDesignPutBody(request: {
  mock: { calls: unknown[][] };
}): { locodeIde?: Record<string, unknown>; [key: string]: unknown } | undefined {
  const call = request.mock.calls.find(([path, options]) => {
    const requestOptions = options as { method?: string } | undefined;
    return path === FILE_TREE_TABLE_DESIGN_PATH && requestOptions?.method === 'PUT';
  });
  const options = call?.[1] as
    | { body?: { locodeIde?: Record<string, unknown>; [key: string]: unknown } }
    | undefined;
  return options?.body;
}

function createSharedFileTreeRequest(fileTree: Record<string, unknown>) {
  let tableDesign: Record<string, unknown> = { locodeIde: { fileTree } };
  return vi.fn(
    async (
      path: string,
      options?: {
        body?: Record<string, unknown>;
        method?: string;
        query?: Record<string, unknown>;
      },
    ) => {
      if (path === FILE_TREE_TABLE_DESIGN_PATH) {
        if (options?.method === 'PUT') {
          tableDesign = options.body ?? {};
        }
        return tableDesign;
      }
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleName: '内部文件模块（勿删）',
          moduleType: 'C',
          isInToolbar: 'F',
          moduleConfig: { locodeIde: { fileTree } },
        };
      }
      if (
        path === '/page/info/draft/module/app-1_files' ||
        path === '/dde/info/draft/module/app-1_files' ||
        path === '/flow/define/module/app-1_flow/map' ||
        path === '/page/info/recycle' ||
        path === '/dde/info/recycle' ||
        path === '/flow/define/recycle'
      ) {
        return { objList: [], pageDesc: { totalRows: 0 } };
      }
      return {};
    },
  );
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

  it('hydrates missing local folders and page/api/react-page files from the shared file tree manifest', async () => {
    const { vfs, nodes } = createStatefulBaseVfs();
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: 'dir-attendance',
          type: 'directory',
          name: '考勤',
          parentId: null,
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'local-page-1',
          type: 'file',
          fileType: 'page',
          name: '请假申请',
          parentId: 'dir-attendance',
          remoteId: 'remote-page-1',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'local-api-1',
          type: 'file',
          fileType: 'api',
          name: '请假查询',
          parentId: 'dir-attendance',
          remoteId: 'remote-api-1',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'local-react-page-1',
          type: 'file',
          fileType: 'react-page',
          name: '报销代码页',
          parentId: 'dir-attendance',
          remoteId: 'remote-react-page-1',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    };
    const reactPageSource = 'export default function Page() { return <main>报销单</main>; }';
    const request = vi.fn(async (path: string, options?: { body?: Record<string, unknown> }) => {
      void options;
      if (path === FILE_TREE_TABLE_DESIGN_PATH) {
        return { locodeIde: { fileTree } };
      }
      if (path === '/page/info/draft/module/app-1_files') {
        return {
          objList: [
            { pageId: 'remote-page-1', pageName: '请假申请' },
            {
              pageId: 'remote-react-page-1',
              pageName: '报销代码页',
              pageDefinition: {
                config: { type: 'react-page', version: 1, source: reactPageSource },
              },
            },
          ],
        };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { objList: [{ optApiId: 'remote-api-1', optName: '请假查询' }] };
      }
      if (path === '/flow/define/module/app-1_flow/map') {
        return { objList: [] };
      }
      if (path === '/page/info/draft/remote-page-1') {
        return {
          pageId: 'remote-page-1',
          pageName: '请假申请',
          pageDefinition: createPageSchema('请假申请'),
        };
      }
      if (path === '/page/info/draft/remote-react-page-1') {
        return {
          pageId: 'remote-react-page-1',
          pageName: '报销代码页',
          pageDefinition: {
            body: { id: 'root', component: 'Container', children: [] },
            config: { type: 'react-page', version: 1, source: reactPageSource },
          },
        };
      }
      if (path === '/dde/info/draft/remote-api-1') {
        return {
          optApiId: 'remote-api-1',
          optName: '请假查询',
          dataOptDescJson: { nodes: [], edges: [] },
        };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');

    expect(vfs.createDirectory).toHaveBeenCalledWith('app-1', null, '考勤', {
      id: 'dir-attendance',
    });
    expect(vfs.createFile).toHaveBeenCalledWith(
      'app-1',
      'dir-attendance',
      '请假申请',
      'page',
      expect.objectContaining({ name: '请假申请' }),
      { id: 'local-page-1' },
    );
    expect(vfs.createFile).toHaveBeenCalledWith(
      'app-1',
      'dir-attendance',
      '请假查询',
      'api',
      expect.objectContaining({ type: 'api-gateway' }),
      { id: 'local-api-1' },
    );
    expect(vfs.createFile).toHaveBeenCalledWith(
      'app-1',
      'dir-attendance',
      '报销代码页',
      'react-page',
      reactPageSource,
      { id: 'local-react-page-1' },
    );
    expect(nodes.has('dir-attendance')).toBe(true);
    expect(saveLocodeDraftLinkMock).toHaveBeenCalledWith(
      expect.objectContaining({
        fileId: 'local-page-1',
        remoteId: 'remote-page-1',
        syncStatus: 'synced',
      }),
    );
    expect(request.mock.calls.map(([path]) => path)).not.toContain('/app/module/app-1_files');
  });

  it('writes the shared manifest after local directory creation', async () => {
    const { vfs } = createStatefulBaseVfs();
    const request = vi.fn(async (path: string, options?: { body?: Record<string, unknown> }) => {
      void options;
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleName: '内部文件模块（勿删）',
          moduleType: 'C',
          isInToolbar: 'F',
          moduleConfig: { keepMe: true },
        };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.createDirectory('app-1', null, '考勤', { id: 'dir-attendance' });

    expect(request).toHaveBeenCalledWith(
      FILE_TREE_TABLE_DESIGN_PATH,
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          locodeIde: expect.objectContaining({
            fileTree: expect.objectContaining({
              applicationId: 'app-1',
              nodes: [
                expect.objectContaining({
                  id: 'dir-attendance',
                  type: 'directory',
                  name: '考勤',
                }),
              ],
            }),
          }),
        }),
      }),
    );
    expect(request.mock.calls.filter(([path]) => path === '/app/module')).toHaveLength(0);
    expect(request.mock.calls.filter(([path]) => path === '/app/module/app-1_files')).toHaveLength(
      1,
    );
  });

  it('preserves root and locodeIde siblings when writing the shared file tree tableDesign', async () => {
    const { vfs } = createStatefulBaseVfs();
    const rootMetadata = { owner: 'platform', schemaVersion: 3 };
    const locodeIdePreferences = { density: 'compact' };
    const testCenterStats = {
      version: 1,
      updatedAt: '2026-06-23T00:00:00.000Z',
      statsByTargetId: {
        'api-1': {
          targetFileType: 'api',
          total: 7,
          enabled: 6,
          passed: 6,
          failed: 0,
          skipped: 0,
          notRun: 1,
        },
      },
    };
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          return options?.method === 'PUT'
            ? (options.body ?? {})
            : {
                rootMetadata,
                locodeIde: {
                  fileTree: { version: 1, applicationId: 'app-1', nodes: [], tombstones: [] },
                  preferences: locodeIdePreferences,
                  testCenterStats,
                },
              };
        }
        if (path === '/app/module/app-1_files') {
          return {
            moduleId: 'app-1_files',
            applicationId: 'app-1',
            moduleName: '内部文件模块（勿删）',
            moduleType: 'C',
            isInToolbar: 'F',
          };
        }
        return {};
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.createDirectory('app-1', null, '考勤', { id: 'dir-attendance' });

    expect(getTableDesignPutBody(request)).toMatchObject({
      rootMetadata,
      locodeIde: {
        preferences: locodeIdePreferences,
        testCenterStats,
        fileTree: expect.objectContaining({
          nodes: [expect.objectContaining({ id: 'dir-attendance' })],
        }),
      },
    });
    expect(
      request.mock.calls.filter((call) => {
        const [path, options] = call as [string, { method?: string }?];
        return path === FILE_TREE_TABLE_DESIGN_PATH && options?.method !== 'PUT';
      }),
    ).toHaveLength(1);
  });

  it('does not PUT tableDesign when the fresh GET fails', async () => {
    const { vfs } = createStatefulBaseVfs();
    const tableDesignError = new Error('tableDesign unavailable');
    const request = vi.fn(async (path: string) => {
      if (path === FILE_TREE_TABLE_DESIGN_PATH) {
        throw tableDesignError;
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await expect(
      adapter.createDirectory('app-1', null, '考勤', { id: 'dir-attendance' }),
    ).rejects.toBe(tableDesignError);

    expect(
      request.mock.calls.filter((call) => {
        const [path, options] = call as [string, { method?: string }?];
        return path === FILE_TREE_TABLE_DESIGN_PATH && options?.method === 'PUT';
      }),
    ).toHaveLength(0);
  });

  it('skips shared manifest writes when only manifest timestamp would change', async () => {
    const directoryNode: FSNodeMetadata = {
      id: 'dir-attendance',
      name: '考勤',
      type: 'directory',
      parentId: null,
      path: '/考勤',
      createdAt: 1,
      updatedAt: 1,
    };
    const { vfs } = createStatefulBaseVfs([directoryNode]);
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: 'dir-attendance',
          type: 'directory',
          name: '考勤',
          parentId: null,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    };
    const request = vi.fn(async (path: string) => {
      if (path === FILE_TREE_TABLE_DESIGN_PATH) {
        return { locodeIde: { fileTree } };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.rename('app-1', 'dir-attendance', '考勤');

    expect(request.mock.calls.filter(([path]) => path === '/app/module')).toHaveLength(0);
    expect(
      request.mock.calls.filter((call) => {
        const [path, options] = call as [string, { method?: string }?];
        return path === FILE_TREE_TABLE_DESIGN_PATH && options?.method === 'PUT';
      }),
    ).toHaveLength(0);
    expect(request.mock.calls.filter(([path]) => path === '/app/module/app-1_files')).toHaveLength(
      0,
    );
  });

  it('pushes local synced shared files to the manifest without dropping remote-only nodes', async () => {
    const localNode: FSNodeMetadata = {
      ...createNode(),
      id: 'local-page',
      name: '本地页面',
      path: '/本地页面.page.json',
    };
    const unsyncedNode: FSNodeMetadata = {
      ...createNode(),
      id: 'local-draft-page',
      name: '本地草稿',
      path: '/本地草稿.page.json',
    };
    const localContent = createPageSchema('本地页面');
    const { vfs, contents } = createStatefulBaseVfs([localNode, unsyncedNode]);
    contents.set(localNode.id, localContent);
    contents.set(unsyncedNode.id, createPageSchema('本地草稿'));
    const existingFileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: 'remote-only-page',
          type: 'file',
          fileType: 'page',
          name: '其他浏览器页面',
          parentId: null,
          remoteId: 'remote-only-page',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    };
    loadLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) =>
      args[1] === localNode.id
        ? {
            projectId: 'app-1',
            fileId: localNode.id,
            fileType: 'page',
            remoteId: 'remote-local-page',
            syncStatus: 'synced',
            lastSyncedDigest: createDraftDigest(localNode, localContent),
            lastPublishedDigest: createDraftDigest(localNode, localContent),
          }
        : undefined,
    );
    const request = createSharedFileTreeRequest(existingFileTree);
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    const result = await adapter.syncSharedFileTree('app-1', 'pushLocal');

    expect(result).toEqual({
      localChanged: false,
      manifestChanged: true,
      changedFileIds: [],
      skippedFileIds: ['local-draft-page'],
    });
    expect(getTableDesignPutFileTree(request)?.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'remote-only-page',
          remoteId: 'remote-only-page',
        }),
        expect.objectContaining({
          id: 'local-page',
          remoteId: 'remote-local-page',
        }),
      ]),
    );
    expect(getTableDesignPutFileTree(request)?.nodes).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'local-draft-page' })]),
    );
  });

  it('inspects local and manifest shared file tree differences without writing the manifest', async () => {
    const localNode: FSNodeMetadata = {
      ...createNode(),
      id: 'local-page',
      name: '本地页面',
      path: '/本地页面.page.json',
    };
    const localDraftNode: FSNodeMetadata = {
      ...createNode(),
      id: 'local-draft-page',
      name: '本地草稿',
      path: '/本地草稿.page.json',
    };
    const renamedNode: FSNodeMetadata = {
      ...createNode(),
      id: 'same-page',
      name: '本地名称',
      path: '/本地名称.page.json',
    };
    const { vfs, contents } = createStatefulBaseVfs([localNode, localDraftNode, renamedNode]);
    contents.set(localNode.id, createPageSchema('本地页面'));
    contents.set(localDraftNode.id, createPageSchema('本地草稿'));
    contents.set(renamedNode.id, createPageSchema('本地名称'));
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-06-25T00:00:00.000Z',
      nodes: [
        {
          id: 'same-page',
          type: 'file',
          fileType: 'page',
          name: 'Manifest 名称',
          parentId: null,
          remoteId: 'remote-same-page',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'manifest-only-page',
          type: 'file',
          fileType: 'page',
          name: '远端页面',
          parentId: null,
          remoteId: 'remote-manifest-only-page',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [
        {
          id: 'deleted-page',
          fileType: 'page',
          remoteId: 'remote-deleted-page',
          deletedAt: '2026-06-24T00:00:00.000Z',
        },
      ],
    };
    loadLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      const fileId = args[1];
      if (fileId === localDraftNode.id) {
        return {
          projectId: 'app-1',
          fileId: localDraftNode.id,
          fileType: 'page',
          remoteId: 'remote-local-draft-page',
          syncStatus: 'pending',
        };
      }
      if (fileId === localNode.id || fileId === renamedNode.id) {
        return {
          projectId: 'app-1',
          fileId: fileId as string,
          fileType: 'page',
          remoteId: fileId === renamedNode.id ? 'remote-same-page' : 'remote-local-page',
          syncStatus: 'synced',
        };
      }
      return undefined;
    });
    const request = createSharedFileTreeRequest(fileTree);
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    const result = await adapter.inspectSharedFileTree('app-1');

    expect(result).toMatchObject({
      localNodeCount: 2,
      manifestNodeCount: 2,
      manifestUpdatedAt: '2026-06-25T00:00:00.000Z',
    });
    expect(result.localOnly).toEqual([
      expect.objectContaining({ id: 'local-page', name: '本地页面', reason: 'localOnly' }),
    ]);
    expect(result.manifestOnly).toEqual([
      expect.objectContaining({
        id: 'manifest-only-page',
        name: '远端页面',
        reason: 'manifestOnly',
      }),
    ]);
    expect(result.metadataDifferent).toEqual([
      expect.objectContaining({
        id: 'same-page',
        name: '本地名称',
        reason: 'metadataDifferent',
        detail: expect.stringContaining('名称: VFS 本地名称 / Manifest Manifest 名称'),
      }),
    ]);
    expect(result.skippedLocal).toEqual([
      expect.objectContaining({
        id: 'local-draft-page',
        name: '本地草稿',
        reason: 'skippedLocal',
        detail: '草稿状态: pending',
      }),
    ]);
    expect(result.tombstones).toEqual([
      expect.objectContaining({ id: 'deleted-page', reason: 'manifestTombstone' }),
    ]);
    expect(getTableDesignPutFileTree(request)).toBeUndefined();
  });

  it('pulls manifest directories into local VFS without writing timestamp-only manifest changes', async () => {
    const { vfs, nodes } = createStatefulBaseVfs();
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: 'remote-dir',
          type: 'directory',
          name: '远端目录',
          parentId: null,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    };
    const request = createSharedFileTreeRequest(fileTree);
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    const result = await adapter.syncSharedFileTree('app-1', 'pullManifest');

    expect(result).toEqual({
      localChanged: true,
      manifestChanged: false,
      changedFileIds: [],
      skippedFileIds: [],
    });
    expect(nodes.get('remote-dir')).toMatchObject({
      id: 'remote-dir',
      name: '远端目录',
      type: 'directory',
    });
    expect(getTableDesignPutFileTree(request)).toBeUndefined();
  });

  it('merges manifest and local shared file differences by pulling before pushing', async () => {
    const localNode: FSNodeMetadata = {
      ...createNode(),
      id: 'local-page',
      name: '本地页面',
      path: '/本地页面.page.json',
    };
    const localContent = createPageSchema('本地页面');
    const { vfs, contents, nodes } = createStatefulBaseVfs([localNode]);
    contents.set(localNode.id, localContent);
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: 'remote-dir',
          type: 'directory',
          name: '远端目录',
          parentId: null,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    };
    const localLink: LocodeDraftLink = {
      projectId: 'app-1',
      fileId: localNode.id,
      fileType: 'page',
      remoteId: 'remote-local-page',
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(localNode, localContent),
      lastPublishedDigest: createDraftDigest(localNode, localContent),
    };
    loadLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) =>
      args[1] === localNode.id ? localLink : undefined,
    );
    listLocodeDraftLinksMock.mockResolvedValue([localLink]);
    const request = createSharedFileTreeRequest(fileTree);
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    const result = await adapter.syncSharedFileTree('app-1', 'merge');

    expect(result).toEqual({
      localChanged: true,
      manifestChanged: true,
      changedFileIds: ['local-page'],
      skippedFileIds: [],
    });
    expect(nodes.has('remote-dir')).toBe(true);
    expect(getTableDesignPutFileTree(request)?.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'remote-dir',
          type: 'directory',
        }),
        expect.objectContaining({
          id: 'local-page',
          remoteId: 'remote-local-page',
        }),
      ]),
    );
  });

  it('keeps repeated shared file tree reads local-only regardless of elapsed time', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
      const { vfs } = createStatefulBaseVfs();
      const fileTree = {
        version: 1,
        applicationId: 'app-1',
        updatedAt: '2026-01-01T00:00:00.000Z',
        nodes: [],
        tombstones: [],
      };
      const request = vi.fn(async (path: string) => {
        if (path === '/app/module/app-1_files') {
          return {
            moduleId: 'app-1_files',
            applicationId: 'app-1',
            moduleName: '内部文件模块（勿删）',
            moduleType: 'C',
            isInToolbar: 'F',
            moduleConfig: { locodeIde: { fileTree } },
          };
        }
        return {};
      });
      const adapter = new LocodeSyncedVfsAdapter({
        applicationId: 'app-1',
        baseVfs: vfs,
        client: { request } as never,
      });

      await adapter.listTree('app-1');
      await adapter.listTree('app-1');

      expect(
        request.mock.calls.filter(([path]) => path === '/app/module/app-1_files'),
      ).toHaveLength(0);

      vi.setSystemTime(new Date('2026-01-01T00:00:01.001Z'));
      await adapter.listTree('app-1');

      expect(
        request.mock.calls.filter(([path]) => path === '/app/module/app-1_files'),
      ).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('dedupes shared file module reads across adapter instances', async () => {
    const { vfs } = createStatefulBaseVfs();
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [],
      tombstones: [],
    };
    let resolveFileModule: ((value: Record<string, unknown>) => void) | undefined;
    const fileModulePromise = new Promise<Record<string, unknown>>((resolve) => {
      resolveFileModule = resolve;
    });
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/app-1_files') {
        return await fileModulePromise;
      }
      return {};
    });
    const firstAdapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });
    const secondAdapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    const firstInitialize = firstAdapter.initialize('app-1');
    const secondInitialize = secondAdapter.initialize('app-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(request.mock.calls.filter(([path]) => path === '/app/module/app-1_files')).toHaveLength(
      1,
    );

    resolveFileModule?.({
      moduleId: 'app-1_files',
      applicationId: 'app-1',
      moduleName: '内部文件模块（勿删）',
      moduleType: 'C',
      isInToolbar: 'F',
      moduleConfig: { locodeIde: { fileTree } },
    });
    await Promise.all([firstInitialize, secondInitialize]);
    await secondAdapter.listTree('app-1');

    expect(request.mock.calls.filter(([path]) => path === '/app/module/app-1_files')).toHaveLength(
      1,
    );
  });

  it('keeps agent runtime files out of shared file tree sync', async () => {
    const agentRoot: FSNodeMetadata = {
      id: 'agent-root',
      name: '.agent-runtime',
      type: 'directory',
      parentId: null,
      path: '/.agent-runtime',
      createdAt: 1,
      updatedAt: 1,
    };
    const agentFile: FSNodeMetadata = {
      id: 'agent-session-1',
      name: 'session_1.md',
      type: 'file',
      fileType: 'db',
      parentId: 'agent-root',
      path: '/.agent-runtime/plans/session_1.md',
      createdAt: 1,
      updatedAt: 1,
    };
    const { vfs } = createStatefulBaseVfs([agentRoot, agentFile]);
    const request = vi.fn(async (path: string, options?: { body?: Record<string, unknown> }) => {
      void options;
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleName: '内部文件模块（勿删）',
          moduleType: 'C',
          isInToolbar: 'F',
          moduleConfig: {
            locodeIde: {
              fileTree: {
                version: 1,
                applicationId: 'app-1',
                updatedAt: '2026-01-01T00:00:00.000Z',
                nodes: [
                  {
                    id: 'agent-root',
                    type: 'directory',
                    name: '.agent-runtime',
                    parentId: null,
                    createdAt: 1,
                    updatedAt: 1,
                  },
                  {
                    id: 'agent-session-1',
                    type: 'file',
                    fileType: 'page',
                    name: 'session_1',
                    parentId: 'agent-root',
                    remoteId: 'agent-session-1',
                    remoteModuleId: 'app-1_files',
                    createdAt: 1,
                    updatedAt: 1,
                  },
                ],
                tombstones: [],
              },
            },
          },
        };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.createDirectory('app-1', null, '.agent-runtime', { id: 'agent-root-2' });
    await adapter.deleteFile('app-1', 'agent-session-1');

    expect(request).not.toHaveBeenCalled();

    await adapter.createDirectory('app-1', null, 'Visible', { id: 'visible-dir' });

    const fileTree = getTableDesignPutFileTree(request);

    expect(fileTree?.nodes).toEqual([expect.objectContaining({ id: 'visible-dir' })]);
    expect(fileTree?.nodes).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'agent-root' })]),
    );
    expect(fileTree?.nodes).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'agent-session-1' })]),
    );
  });

  it('falls back to the manifest remoteId for tombstones when the draft link is missing', async () => {
    const { vfs, nodes } = createStatefulBaseVfs([createNode()]);
    const request = createSharedFileTreeRequest({
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: 'page-1',
          type: 'file',
          fileType: 'page',
          name: 'Page 1',
          parentId: null,
          remoteId: 'remote-page-1',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.deleteFile('app-1', 'page-1');

    expect(nodes.has('page-1')).toBe(false);
    const written = getTableDesignPutFileTree(request);
    expect(written?.tombstones).toEqual([
      expect.objectContaining({ id: 'page-1', remoteId: 'remote-page-1', fileType: 'page' }),
    ]);
    expect(written?.nodes ?? []).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'page-1' })]),
    );
  });

  it('keeps the local delete and tombstone when the remote recycle request fails', async () => {
    const { vfs, nodes } = createStatefulBaseVfs([createNode()]);
    loadLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) =>
      args[1] === 'page-1'
        ? {
            projectId: 'app-1',
            fileId: 'page-1',
            fileType: 'page',
            remoteId: 'remote-page-1',
            syncStatus: 'synced',
          }
        : undefined,
    );
    const baseRequest = createSharedFileTreeRequest({
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: 'page-1',
          type: 'file',
          fileType: 'page',
          name: 'Page 1',
          parentId: null,
          remoteId: 'remote-page-1',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    });
    const request = vi.fn(
      async (
        path: string,
        options?: {
          body?: Record<string, unknown>;
          method?: string;
          query?: Record<string, unknown>;
        },
      ) => {
        if (path === '/page/info/recycle/remote-page-1') {
          throw new Error('404 Not Found');
        }
        return baseRequest(path, options);
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await expect(adapter.deleteFile('app-1', 'page-1')).resolves.toBeUndefined();
    expect(nodes.has('page-1')).toBe(false);

    const written = getTableDesignPutFileTree(request);
    expect(written?.tombstones).toEqual([
      expect.objectContaining({ id: 'page-1', remoteId: 'remote-page-1' }),
    ]);
  });

  it('queues tombstones locally when the manifest upload fails and replays them on the next sync', async () => {
    const memoryStorage = (() => {
      const store = new Map<string, string>();
      return {
        getItem: (key: string) => (store.has(key) ? (store.get(key) as string) : null),
        setItem: (key: string, value: string) => {
          store.set(key, String(value));
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
        clear: () => store.clear(),
        key: (index: number) => Array.from(store.keys())[index] ?? null,
        get length() {
          return store.size;
        },
      };
    })();
    vi.stubGlobal('localStorage', memoryStorage);
    try {
      const { vfs, nodes } = createStatefulBaseVfs([createNode()]);
      loadLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) =>
        args[1] === 'page-1'
          ? {
              projectId: 'app-1',
              fileId: 'page-1',
              fileType: 'page',
              remoteId: 'remote-page-1',
              syncStatus: 'synced',
            }
          : undefined,
      );
      const fileTree = {
        version: 1,
        applicationId: 'app-1',
        updatedAt: '2026-01-01T00:00:00.000Z',
        nodes: [
          {
            id: 'page-1',
            type: 'file',
            fileType: 'page',
            name: 'Page 1',
            parentId: null,
            remoteId: 'remote-page-1',
            remoteModuleId: 'app-1_files',
            createdAt: 1,
            updatedAt: 1,
          },
        ],
        tombstones: [],
      };
      let failNextManifestWrite = true;
      const request = vi.fn(
        async (
          path: string,
          options?: {
            body?: Record<string, unknown>;
            method?: string;
            query?: Record<string, unknown>;
          },
        ) => {
          if (path === FILE_TREE_TABLE_DESIGN_PATH) {
            if (options?.method === 'PUT') {
              if (failNextManifestWrite) {
                failNextManifestWrite = false;
                throw new Error('network down');
              }
              return options.body ?? {};
            }
            return { locodeIde: { fileTree } };
          }
          if (path === '/app/module/app-1_files') {
            return {
              moduleId: 'app-1_files',
              applicationId: 'app-1',
              moduleName: '内部文件模块（勿删）',
              moduleType: 'C',
              isInToolbar: 'F',
              moduleConfig: { locodeIde: { fileTree } },
            };
          }
          if (
            path === '/page/info/draft/module/app-1_files' ||
            path === '/dde/info/draft/module/app-1_files' ||
            path === '/flow/define/module/app-1_flow/map' ||
            path === '/page/info/recycle' ||
            path === '/dde/info/recycle' ||
            path === '/flow/define/recycle'
          ) {
            return { objList: [], pageDesc: { totalRows: 0 } };
          }
          return {};
        },
      );
      const adapter = new LocodeSyncedVfsAdapter({
        applicationId: 'app-1',
        baseVfs: vfs,
        client: { request } as never,
      });
      const pendingKey = 'locode:pending-shared-tombstones:app-1:app-1';

      await expect(adapter.deleteFile('app-1', 'page-1')).resolves.toBeUndefined();
      expect(nodes.has('page-1')).toBe(false);
      const pendingRaw = memoryStorage.getItem(pendingKey);
      expect(pendingRaw).not.toBeNull();
      expect(JSON.parse(pendingRaw as string)).toEqual([
        expect.objectContaining({ id: 'page-1', remoteId: 'remote-page-1' }),
      ]);

      await adapter.createDirectory('app-1', null, 'after-failure', { id: 'dir-after' });

      expect(memoryStorage.getItem(pendingKey)).toBeNull();
      const putCalls = request.mock.calls.filter(
        ([path, options]) =>
          path === FILE_TREE_TABLE_DESIGN_PATH &&
          (options as { method?: string } | undefined)?.method === 'PUT',
      );
      const lastPutOptions = putCalls.at(-1)?.[1] as
        | { body?: { locodeIde?: { fileTree?: { tombstones?: Array<Record<string, unknown>> } } } }
        | undefined;
      expect(lastPutOptions?.body?.locodeIde?.fileTree?.tombstones).toEqual([
        expect.objectContaining({ id: 'page-1', remoteId: 'remote-page-1' }),
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('writes the shared manifest after a page draft is synced', async () => {
    const { vfs } = createStatefulBaseVfs();
    const remoteUpdatedAt = Date.parse('2026-01-05T00:00:00.000Z');
    let storedLink: LocodeDraftLink | undefined;
    loadLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) =>
      args[1] === 'page-manifest-1' ? storedLink : undefined,
    );
    saveLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      storedLink = args[0] as LocodeDraftLink;
    });
    const request = vi.fn(async (path: string) => {
      if (path === '/page/info/draft') {
        return { pageId: 'page-manifest-1', lastUpdateTime: '2026-01-05T00:00:00.000Z' };
      }
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleName: '内部文件模块（勿删）',
          moduleType: 'C',
          isInToolbar: 'F',
          moduleConfig: {},
        };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.createFile('app-1', null, '共享页面', 'page', createPageSchema('共享页面'), {
      id: 'page-manifest-1',
    });

    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/module/app-1_files',
    );
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/page-manifest-1',
    );
    expect(getTableDesignPutFileTree(request)?.nodes).toEqual([
      expect.objectContaining({
        id: 'page-manifest-1',
        type: 'file',
        fileType: 'page',
        remoteId: 'page-manifest-1',
        remoteModuleId: 'app-1_files',
        lastUpdateTime: '2026-01-05T00:00:00.000Z',
        remoteUpdatedAt,
      }),
    ]);
    expect(saveLocodeDraftLinkMock).toHaveBeenCalledWith(
      expect.objectContaining({
        fileId: 'page-manifest-1',
        lastRemoteUpdateTime: '2026-01-05T00:00:00.000Z',
        lastRemoteUpdatedAt: remoteUpdatedAt,
      }),
    );
  });

  it('quarantines linked local files when the shared manifest is missing', async () => {
    const dirNode: FSNodeMetadata = {
      id: 'dir-local',
      name: '本地目录',
      type: 'directory',
      parentId: null,
      path: '/本地目录',
      createdAt: 1,
      updatedAt: 1,
    };
    const pageNode: FSNodeMetadata = {
      ...createNode(),
      id: 'local-linked-page',
      parentId: dirNode.id,
      path: '/本地目录/本地页面.page.json',
    };
    const { vfs, contents } = createStatefulBaseVfs([dirNode, pageNode]);
    contents.set(pageNode.id, createPageSchema('本地页面'));
    const localLink: LocodeDraftLink = {
      projectId: 'app-1',
      fileId: pageNode.id,
      fileType: 'page',
      remoteId: 'remote-linked-page',
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(pageNode, createPageSchema('本地页面')),
      lastPublishedDigest: createDraftDigest(pageNode, createPageSchema('本地页面')),
    };
    loadLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) =>
      args[1] === pageNode.id ? localLink : undefined,
    );
    listLocodeDraftLinksMock.mockResolvedValue([localLink]);
    let lastModuleConfig: unknown = {};
    const request = vi.fn(async (path: string, options?: { body?: Record<string, unknown> }) => {
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleName: '内部文件模块（勿删）',
          moduleType: 'C',
          isInToolbar: 'F',
          moduleConfig: lastModuleConfig,
        };
      }
      if (path === '/page/info/draft/module/app-1_files') {
        return {
          objList: [
            {
              pageId: 'remote-linked-page',
              pageName: '本地页面',
              lastUpdateTime: '2026-01-07T00:00:00.000Z',
            },
          ],
        };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/flow/define/module/app-1_flow/map') {
        return { objList: [] };
      }
      if (path === '/page/info/draft/remote-linked-page') {
        throw new Error('detail should not be fetched');
      }
      if (path === '/app/module') {
        lastModuleConfig = options?.body?.moduleConfig;
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');

    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/remote-linked-page',
    );
    expect(vfs.createFile).not.toHaveBeenCalled();
    expect(vfs.writeFile).not.toHaveBeenCalled();
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/module/app-1_files',
    );
    expect(getTableDesignPutFileTree(request)?.nodes).toEqual([]);
    expect(saveLocodeDraftLinksMock).toHaveBeenCalledWith([
      expect.objectContaining({
        fileId: 'local-linked-page',
        visibility: 'recovery',
        orphanReason: 'manifest_external',
      }),
    ]);
  });

  it('keeps an unlinked local file local when its id happens to match a remote draft', async () => {
    const pageNode: FSNodeMetadata = {
      ...createNode(),
      id: 'remote-page-match',
      name: '匹配页面',
      path: '/匹配页面.page.json',
    };
    const { vfs, contents } = createStatefulBaseVfs([pageNode]);
    contents.set(pageNode.id, createPageSchema('本地旧内容'));
    let lastModuleConfig: unknown = {};
    const request = vi.fn(async (path: string, options?: { body?: Record<string, unknown> }) => {
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleName: '内部文件模块（勿删）',
          moduleType: 'C',
          isInToolbar: 'F',
          moduleConfig: lastModuleConfig,
        };
      }
      if (path === '/page/info/draft/module/app-1_files') {
        return {
          objList: [
            {
              pageId: 'remote-page-match',
              pageName: '匹配页面',
              lastUpdateTime: '2026-01-08T00:00:00.000Z',
            },
          ],
        };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/flow/define/module/app-1_flow/map') {
        return { objList: [] };
      }
      if (path === '/page/info/draft/remote-page-match') {
        return {
          pageId: 'remote-page-match',
          pageName: '匹配页面',
          pageDefinition: createPageSchema('远端内容'),
          lastUpdateTime: '2026-01-08T00:00:00.000Z',
        };
      }
      if (path === '/app/module') {
        lastModuleConfig = options?.body?.moduleConfig;
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');

    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/remote-page-match',
    );
    expect(vfs.writeFile).not.toHaveBeenCalled();
    expect(saveLocodeDraftLinkMock).not.toHaveBeenCalled();
    expect(getTableDesignPutFileTree(request)?.nodes).toEqual([]);

    request.mockClear();
    const cacheExpiredAt = Date.now() + 1001;
    const dateNowSpy = vi.spyOn(Date, 'now').mockReturnValue(cacheExpiredAt);
    try {
      await adapter.listTree('app-1');
    } finally {
      dateNowSpy.mockRestore();
    }

    expect(request.mock.calls.map(([path]) => path)).not.toContain(FILE_TREE_TABLE_DESIGN_PATH);
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/remote-page-match',
    );
  });

  it('does not publish pure local files when bootstrapping a missing shared manifest', async () => {
    const dirNode: FSNodeMetadata = {
      id: 'dir-local-only',
      name: '本地目录',
      type: 'directory',
      parentId: null,
      path: '/本地目录',
      createdAt: 1,
      updatedAt: 1,
    };
    const pageNode: FSNodeMetadata = {
      ...createNode(),
      id: 'local-only-page',
      parentId: dirNode.id,
      path: '/本地目录/本地页面.page.json',
    };
    const { vfs, contents } = createStatefulBaseVfs([dirNode, pageNode]);
    contents.set(pageNode.id, createPageSchema('纯本地页面'));
    let lastModuleConfig: unknown = {};
    const request = vi.fn(async (path: string, options?: { body?: Record<string, unknown> }) => {
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleName: '内部文件模块（勿删）',
          moduleType: 'C',
          isInToolbar: 'F',
          moduleConfig: lastModuleConfig,
        };
      }
      if (path === '/page/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/flow/define/module/app-1_flow/map') {
        return { objList: [] };
      }
      if (path === '/app/module') {
        lastModuleConfig = options?.body?.moduleConfig;
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');

    expect(request.mock.calls.map(([path]) => path)).not.toContain('/page/info/draft');
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/local-only-page',
    );
    expect(saveLocodeDraftLinkMock).not.toHaveBeenCalled();
    expect(getTableDesignPutFileTree(request)?.nodes).toEqual([]);
    await expect(adapter.listTree('app-1')).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'dir-local-only' }),
        expect.objectContaining({ id: 'local-only-page' }),
      ]),
    );
  });

  it('skips detail hydration when the shared manifest updatedAt has not changed', async () => {
    const localNode = createNode();
    const { vfs, contents } = createStatefulBaseVfs([localNode]);
    contents.set(localNode.id, createPageSchema('Page 1'));
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: localNode.id,
          type: 'file',
          fileType: 'page',
          name: localNode.name,
          parentId: null,
          remoteId: 'remote-page-1',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    };
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleName: '内部文件模块（勿删）',
          moduleType: 'C',
          isInToolbar: 'F',
          moduleConfig: { locodeIde: { fileTree } },
        };
      }
      if (path === '/page/info/draft/remote-page-1') {
        return {
          pageId: 'remote-page-1',
          pageName: '远端内容',
          pageDefinition: createPageSchema('远端内容'),
        };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');
    request.mockClear();
    const cacheExpiredAt = Date.now() + 1001;
    const dateNowSpy = vi.spyOn(Date, 'now').mockReturnValue(cacheExpiredAt);
    try {
      await adapter.listTree('app-1');
    } finally {
      dateNowSpy.mockRestore();
    }

    expect(request.mock.calls.map(([path]) => path)).not.toContain(FILE_TREE_TABLE_DESIGN_PATH);
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/remote-page-1',
    );
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/module/app-1_files',
    );
  });

  it('hydrates only manifest-referenced files during initialization', async () => {
    const { vfs } = createStatefulBaseVfs();
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-02T00:00:00.000Z',
      nodes: [
        {
          id: 'remote-page-1',
          type: 'file',
          fileType: 'page',
          name: '新增页面',
          parentId: null,
          remoteId: 'remote-page-1',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    };
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleName: '内部文件模块（勿删）',
          moduleType: 'C',
          isInToolbar: 'F',
          moduleConfig: { locodeIde: { fileTree } },
        };
      }
      if (path === '/page/info/draft/remote-page-1') {
        return {
          pageId: 'remote-page-1',
          pageName: '新增页面',
          pageDefinition: createPageSchema('新增页面'),
        };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');

    expect(request.mock.calls.map(([path]) => path)).toContain('/page/info/draft/remote-page-1');
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/module/app-1_files',
    );
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/dde/info/draft/module/app-1_files',
    );
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/flow/define/module/app-1_flow/map',
    );
    expect(vfs.createFile).toHaveBeenCalledTimes(1);
  });

  it('skips manifest file detail hydration when local remoteUpdatedAt matches the draft list', async () => {
    const localNode = createNode();
    const localContent = createPageSchema('Page 1');
    const { vfs, contents } = createStatefulBaseVfs([localNode]);
    contents.set(localNode.id, localContent);
    const remoteUpdatedAt = Date.parse('2026-01-03T00:00:00.000Z');
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-03T01:00:00.000Z',
      nodes: [
        {
          id: localNode.id,
          type: 'file',
          fileType: 'page',
          name: localNode.name,
          parentId: null,
          remoteId: 'remote-page-1',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
          remoteUpdatedAt,
        },
      ],
      tombstones: [],
    };
    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: localNode.id,
      fileType: 'page',
      remoteId: 'remote-page-1',
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(localNode, localContent),
      lastPublishedDigest: createDraftDigest(localNode, localContent),
      lastRemoteUpdatedAt: remoteUpdatedAt,
    });
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleConfig: { locodeIde: { fileTree } },
        };
      }
      if (path === '/page/info/draft/module/app-1_files') {
        return {
          objList: [
            {
              pageId: 'remote-page-1',
              pageName: localNode.name,
              lastUpdateTime: '2026-01-03T00:00:00.000Z',
            },
          ],
        };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/flow/define/module/app-1_flow/map') {
        return { objList: [] };
      }
      if (path === '/page/info/draft/remote-page-1') {
        throw new Error('detail should not be fetched');
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.refreshRemoteFileTree('app-1');

    expect(request).toHaveBeenCalledWith(
      '/page/info/draft/module/app-1_files',
      expect.objectContaining({ query: { pageNo: 1, pageSize: 500 } }),
    );
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/remote-page-1',
    );
    expect(vfs.writeFile).not.toHaveBeenCalled();
  });

  it('uses manifest remoteUpdatedAt to skip detail hydration when the local link is older', async () => {
    const localNode = createNode();
    const localContent = createPageSchema('Page 1');
    const { vfs, contents } = createStatefulBaseVfs([localNode]);
    contents.set(localNode.id, localContent);
    const remoteUpdatedAt = Date.parse('2026-01-03T00:00:00.000Z');
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-03T01:00:00.000Z',
      nodes: [
        {
          id: localNode.id,
          type: 'file',
          fileType: 'page',
          name: localNode.name,
          parentId: null,
          remoteId: 'remote-page-1',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
          remoteUpdatedAt,
        },
      ],
      tombstones: [],
    };
    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: localNode.id,
      fileType: 'page',
      remoteId: 'remote-page-1',
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(localNode, localContent),
      lastPublishedDigest: createDraftDigest(localNode, localContent),
    });
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleConfig: { locodeIde: { fileTree } },
        };
      }
      if (path === '/page/info/draft/module/app-1_files') {
        return {
          code: 0,
          data: [
            {
              pageId: 'remote-page-1',
              pageName: localNode.name,
              lastUpdateTime: '2026-01-03T00:00:00.000Z',
            },
          ],
        };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/flow/define/module/app-1_flow/map') {
        return { objList: [] };
      }
      if (path === '/page/info/draft/remote-page-1') {
        throw new Error('detail should not be fetched');
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');

    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/remote-page-1',
    );
    expect(saveLocodeDraftLinkMock).toHaveBeenCalledWith(
      expect.objectContaining({
        fileId: localNode.id,
        lastRemoteUpdatedAt: remoteUpdatedAt,
      }),
    );
  });

  it('uses manifest lastUpdateTime to skip detail hydration and backfill the local link', async () => {
    const localNode = createNode();
    const localContent = createPageSchema('Page 1');
    const { vfs, contents } = createStatefulBaseVfs([localNode]);
    contents.set(localNode.id, localContent);
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-03T02:00:00.000Z',
      nodes: [
        {
          id: localNode.id,
          type: 'file',
          fileType: 'page',
          name: localNode.name,
          parentId: null,
          remoteId: 'remote-page-raw',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
          lastUpdateTime: '2026-01-03 10:00:00',
        },
      ],
      tombstones: [],
    };
    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: localNode.id,
      fileType: 'page',
      remoteId: 'remote-page-raw',
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(localNode, localContent),
      lastPublishedDigest: createDraftDigest(localNode, localContent),
    });
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleConfig: { locodeIde: { fileTree } },
        };
      }
      if (path === '/page/info/draft/module/app-1_files') {
        return {
          objList: [
            {
              pageId: 'remote-page-raw',
              pageName: localNode.name,
              lastUpdateTime: '2026-01-03 10:00:00',
            },
          ],
        };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/flow/define/module/app-1_flow/map') {
        return { objList: [] };
      }
      if (path === '/page/info/draft/remote-page-raw') {
        throw new Error('detail should not be fetched');
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');

    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/remote-page-raw',
    );
    expect(vfs.writeFile).not.toHaveBeenCalled();
    expect(saveLocodeDraftLinkMock).toHaveBeenCalledWith(
      expect.objectContaining({
        fileId: localNode.id,
        lastRemoteUpdateTime: '2026-01-03 10:00:00',
      }),
    );
  });

  it('hydrates only stale local content when the draft list lastUpdateTime is newer', async () => {
    const localNode = createNode();
    const localContent = createPageSchema('Page 1');
    const remoteContent = createPageSchema('远端新内容');
    const { vfs, contents } = createStatefulBaseVfs([localNode]);
    contents.set(localNode.id, localContent);
    const oldRemoteUpdatedAt = Date.parse('2026-01-03T00:00:00.000Z');
    const newRemoteUpdatedAt = Date.parse('2026-01-04T00:00:00.000Z');
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-04T01:00:00.000Z',
      nodes: [
        {
          id: localNode.id,
          type: 'file',
          fileType: 'page',
          name: localNode.name,
          parentId: null,
          remoteId: 'remote-page-1',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
          remoteUpdatedAt: oldRemoteUpdatedAt,
        },
      ],
      tombstones: [],
    };
    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: localNode.id,
      fileType: 'page',
      remoteId: 'remote-page-1',
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(localNode, localContent),
      lastPublishedDigest: createDraftDigest(localNode, localContent),
      lastRemoteUpdatedAt: oldRemoteUpdatedAt,
    });
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleConfig: { locodeIde: { fileTree } },
        };
      }
      if (path === '/page/info/draft/module/app-1_files') {
        return {
          objList: [
            {
              pageId: 'remote-page-1',
              pageName: localNode.name,
              lastUpdateTime: '2026-01-04T00:00:00.000Z',
            },
          ],
        };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/flow/define/module/app-1_flow/map') {
        return { objList: [] };
      }
      if (path === '/page/info/draft/remote-page-1') {
        return {
          pageId: 'remote-page-1',
          pageName: '远端新内容',
          pageDefinition: remoteContent,
          lastUpdateTime: '2026-01-04T00:00:00.000Z',
        };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.refreshRemoteFileTree('app-1');

    expect(request.mock.calls.map(([path]) => path)).toContain('/page/info/draft/remote-page-1');
    expect(vfs.writeFile).toHaveBeenCalledWith(
      'app-1',
      localNode.id,
      expect.objectContaining({ name: '远端新内容' }),
    );
    expect(saveLocodeDraftLinkMock).toHaveBeenCalledWith(
      expect.objectContaining({
        fileId: localNode.id,
        lastRemoteUpdatedAt: newRemoteUpdatedAt,
      }),
    );
  });

  it('keeps dirty local content when the draft list lastUpdateTime is newer', async () => {
    const localNode = createNode();
    const syncedContent = createPageSchema('Page 1');
    const dirtyContent = createPageSchema('本地未保存内容');
    const { vfs, contents } = createStatefulBaseVfs([localNode]);
    contents.set(localNode.id, dirtyContent);
    const oldRemoteUpdatedAt = Date.parse('2026-01-03T00:00:00.000Z');
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-04T01:00:00.000Z',
      nodes: [
        {
          id: localNode.id,
          type: 'file',
          fileType: 'page',
          name: localNode.name,
          parentId: null,
          remoteId: 'remote-page-1',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
          remoteUpdatedAt: oldRemoteUpdatedAt,
        },
      ],
      tombstones: [],
    };
    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: localNode.id,
      fileType: 'page',
      remoteId: 'remote-page-1',
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(localNode, syncedContent),
      lastPublishedDigest: createDraftDigest(localNode, syncedContent),
      lastRemoteUpdatedAt: oldRemoteUpdatedAt,
    });
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleConfig: { locodeIde: { fileTree } },
        };
      }
      if (path === '/page/info/draft/module/app-1_files') {
        return {
          objList: [
            {
              pageId: 'remote-page-1',
              pageName: localNode.name,
              lastUpdateTime: '2026-01-04T00:00:00.000Z',
            },
          ],
        };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/flow/define/module/app-1_flow/map') {
        return { objList: [] };
      }
      if (path === '/page/info/draft/remote-page-1') {
        throw new Error('dirty local content should not be overwritten');
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.listTree('app-1');

    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/remote-page-1',
    );
    expect(vfs.writeFile).not.toHaveBeenCalled();
    await expect(vfs.readFile('app-1', localNode.id)).resolves.toEqual(dirtyContent);
  });

  it('preserves manifest nodes that are not hydrated locally when writing local changes', async () => {
    const { vfs } = createStatefulBaseVfs();
    const existingFileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: 'other-user-page',
          type: 'file',
          fileType: 'page',
          name: '其他用户页面',
          parentId: null,
          remoteId: 'other-user-page',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    };
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleName: '内部文件模块（勿删）',
          moduleType: 'C',
          isInToolbar: 'F',
          moduleConfig: { locodeIde: { fileTree: existingFileTree } },
        };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.createDirectory('app-1', null, '本地新目录', { id: 'local-dir' });

    expect(getTableDesignPutFileTree(request)?.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'other-user-page',
          remoteId: 'other-user-page',
        }),
        expect.objectContaining({
          id: 'local-dir',
          type: 'directory',
          name: '本地新目录',
        }),
      ]),
    );
    const cleanupCall = request.mock.calls.find((call) => call[0] === '/app/module') as
      | [string, { body?: { moduleConfig?: { locodeIde?: { fileTree?: unknown } } } }]
      | undefined;
    const cleanupBody = cleanupCall?.[1] as
      | { body?: { moduleConfig?: { locodeIde?: { fileTree?: unknown } } } }
      | undefined;
    expect(cleanupBody?.body?.moduleConfig?.locodeIde?.fileTree).toBeUndefined();
  });

  it('tombstones manifest descendants when deleting a directory before local hydration', async () => {
    const { vfs } = createStatefulBaseVfs([
      {
        id: 'shared-dir',
        name: '共享目录',
        type: 'directory',
        parentId: null,
        path: '/共享目录',
        createdAt: 1,
        updatedAt: 1,
      },
    ]);
    const existingFileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: 'shared-dir',
          type: 'directory',
          name: '共享目录',
          parentId: null,
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'remote-child-page',
          type: 'file',
          fileType: 'page',
          name: '目录内页面',
          parentId: 'shared-dir',
          remoteId: 'remote-child-page',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    };
    let tableDesign: Record<string, unknown> = {};
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          if (options?.method === 'PUT') {
            tableDesign = options.body ?? {};
          }
          return tableDesign;
        }
        if (path === '/app/module/app-1_files') {
          return {
            moduleId: 'app-1_files',
            applicationId: 'app-1',
            moduleName: '内部文件模块（勿删）',
            moduleType: 'C',
            isInToolbar: 'F',
            moduleConfig: { locodeIde: { fileTree: existingFileTree } },
          };
        }
        return {};
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.deleteDirectory('app-1', 'shared-dir', true);

    expect(getTableDesignPutFileTree(request)).toEqual(
      expect.objectContaining({
        nodes: [],
        tombstones: expect.arrayContaining([
          expect.objectContaining({ id: 'shared-dir' }),
          expect.objectContaining({
            id: 'remote-child-page',
            remoteId: 'remote-child-page',
            fileType: 'page',
          }),
        ]),
      }),
    );
  });

  it('removes local nodes that are covered by remote manifest tombstones during hydration', async () => {
    const localNode = createNode();
    const { vfs, contents } = createStatefulBaseVfs([localNode]);
    contents.set(localNode.id, createPageSchema('本地旧页面'));
    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: localNode.id,
      fileType: 'page',
      remoteId: 'remote-page-1',
      syncStatus: 'synced',
    });
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [],
      tombstones: [
        {
          id: localNode.id,
          remoteId: 'remote-page-1',
          fileType: 'page',
          deletedAt: '2026-01-02T00:00:00.000Z',
        },
      ],
    };
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleName: '内部文件模块（勿删）',
          moduleType: 'C',
          isInToolbar: 'F',
          moduleConfig: { locodeIde: { fileTree } },
        };
      }
      if (path === '/page/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/flow/define/module/app-1_flow/map') {
        return { objList: [] };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');
    await expect(adapter.listTree('app-1')).resolves.toEqual([]);

    expect(vfs.deleteFile).toHaveBeenCalledWith('app-1', localNode.id);
    expect(removeLocodeDraftLinkMock).toHaveBeenCalledWith('app-1', localNode.id);
  });

  it('lists remote draft orphans as metadata without importing their content', async () => {
    const { vfs } = createStatefulBaseVfs();
    let lastModuleConfig: unknown = { locodeIde: { fileTree: undefined } };
    const request = vi.fn(async (path: string, options?: { body?: Record<string, unknown> }) => {
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleName: '内部文件模块（勿删）',
          moduleType: 'C',
          isInToolbar: 'F',
          moduleConfig: lastModuleConfig,
        };
      }
      if (path === '/page/info/draft/module/app-1_files') {
        return {
          objList: [
            {
              pageId: 'remote-page-orphan',
              pageName: '孤儿页面',
              lastUpdateTime: '2026-01-06T00:00:00.000Z',
            },
          ],
        };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/flow/define/module/app-1_flow/map') {
        return { objList: [] };
      }
      if (path === '/page/info/draft/remote-page-orphan') {
        return {
          pageId: 'remote-page-orphan',
          pageName: '孤儿页面',
          pageDefinition: createPageSchema('孤儿页面'),
          lastUpdateTime: '2026-01-06T00:00:00.000Z',
        };
      }
      if (path === '/app/module') {
        lastModuleConfig = options?.body?.moduleConfig;
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');
    const scan = await adapter.scanRemoteOrphans('app-1');

    expect(vfs.createFile).not.toHaveBeenCalled();
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/remote-page-orphan',
    );
    expect(scan).toMatchObject({
      status: 'complete',
      items: [
        expect.objectContaining({
          remoteId: 'remote-page-orphan',
          name: '孤儿页面',
          proposedPath: '/孤儿页面.page.json',
          hasLocalSnapshot: false,
        }),
      ],
    });
    expect(getTableDesignPutFileTree(request)?.nodes).toEqual([]);
    expect(saveLocodeDraftLinkMock).not.toHaveBeenCalledWith(
      expect.objectContaining({
        fileId: 'remote-page-orphan',
      }),
    );

    request.mockClear();
    const cacheExpiredAt = Date.now() + 1001;
    const dateNowSpy = vi.spyOn(Date, 'now').mockReturnValue(cacheExpiredAt);
    try {
      await adapter.listTree('app-1');
    } finally {
      dateNowSpy.mockRestore();
    }

    expect(request.mock.calls.map(([path]) => path)).not.toContain(FILE_TREE_TABLE_DESIGN_PATH);
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/module/app-1_files',
    );
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/remote-page-orphan',
    );
  });

  it('hides a half-committed linked file and exposes its local snapshot in recovery', async () => {
    const localNode: FSNodeMetadata = {
      ...createNode(),
      id: 'beeb78c3',
      name: '商品库存详情抽屉',
      path: '/商品库存详情抽屉.page.json',
    };
    const { vfs, contents } = createStatefulBaseVfs([localNode]);
    contents.set(localNode.id, createPageSchema('本地半提交内容'));
    let link: LocodeDraftLink = {
      projectId: 'app-1',
      fileId: localNode.id,
      fileType: 'page',
      remoteId: localNode.id,
      syncStatus: 'synced',
    };
    loadLocodeDraftLinkMock.mockImplementation(async () => link);
    listLocodeDraftLinksMock.mockImplementation(async () => [{ ...link }]);
    saveLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      link = { ...(args[0] as LocodeDraftLink) };
    });
    saveLocodeDraftLinksMock.mockImplementation(async (...args: unknown[]) => {
      const changedLink = (args[0] as LocodeDraftLink[]).find(
        (candidate) => candidate.fileId === localNode.id,
      );
      if (changedLink) {
        link = { ...changedLink };
      }
    });
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [],
      tombstones: [],
    };
    let tableDesign: Record<string, unknown> = { locodeIde: { fileTree } };
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          if (options?.method === 'PUT') tableDesign = options.body ?? {};
          return tableDesign;
        }
        if (path === '/page/info/draft/module/app-1_files') {
          return {
            objList: [{ pageId: localNode.id, pageName: localNode.name }],
            pageDesc: { totalRows: 1 },
          };
        }
        if (
          path === '/dde/info/draft/module/app-1_files' ||
          path === '/flow/define/module/app-1_flow/map' ||
          path === '/page/info/recycle' ||
          path === '/dde/info/recycle' ||
          path === '/flow/define/recycle'
        ) {
          return { objList: [], pageDesc: { totalRows: 0 } };
        }
        return {};
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');

    await expect(adapter.listTree('app-1')).resolves.toEqual([]);
    expect(link).toMatchObject({ visibility: 'recovery', orphanReason: 'manifest_external' });
    const scan = await adapter.scanRemoteOrphans('app-1');
    expect(scan.items).toEqual([
      expect.objectContaining({
        remoteId: localNode.id,
        hasLocalSnapshot: true,
        proposedPath: localNode.path,
      }),
    ]);
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      `/page/info/draft/${localNode.id}`,
    );
  });

  it('restores same-name remote orphans with stable unique paths and one detail request each', async () => {
    const { vfs, nodes } = createStatefulBaseVfs();
    const links = new Map<string, LocodeDraftLink>();
    loadLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) =>
      links.get(String(args[1])),
    );
    saveLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      const link = args[0] as LocodeDraftLink;
      links.set(link.fileId, { ...link });
    });
    removeLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      links.delete(String(args[1]));
    });
    let tableDesign: Record<string, unknown> = {
      locodeIde: {
        fileTree: {
          version: 1,
          applicationId: 'app-1',
          updatedAt: '2026-01-01T00:00:00.000Z',
          nodes: [],
          tombstones: [],
        },
      },
    };
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          if (options?.method === 'PUT') {
            tableDesign = options.body ?? {};
          }
          return tableDesign;
        }
        if (path === '/page/info/draft/module/app-1_files') {
          return {
            objList: [
              { pageId: 'beeb78c3', pageName: '商品库存详情抽屉' },
              { pageId: 'c2f6135f', pageName: '商品库存详情抽屉' },
            ],
            pageDesc: { totalRows: 2 },
          };
        }
        if (
          path === '/dde/info/draft/module/app-1_files' ||
          path === '/flow/define/module/app-1_flow/map'
        ) {
          return { objList: [], pageDesc: { totalRows: 0 } };
        }
        if (
          path === '/page/info/recycle' ||
          path === '/dde/info/recycle' ||
          path === '/flow/define/recycle'
        ) {
          return { objList: [], pageDesc: { totalRows: 0 } };
        }
        if (path === '/page/info/draft/beeb78c3') {
          return {
            pageId: 'beeb78c3',
            pageName: '商品库存详情抽屉',
            pageDefinition: createPageSchema('第一份抽屉'),
          };
        }
        if (path === '/page/info/draft/c2f6135f') {
          return {
            pageId: 'c2f6135f',
            pageName: '商品库存详情抽屉',
            pageDefinition: createPageSchema('第二份抽屉'),
          };
        }
        return {};
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');
    const scan = await adapter.scanRemoteOrphans('app-1');
    expect(scan.items.map((item) => item.proposedPath)).toEqual([
      '/商品库存详情抽屉.page.json',
      '/商品库存详情抽屉 (c2f6135f).page.json',
    ]);

    const restored = await adapter.restoreRemoteOrphans('app-1', ['beeb78c3', 'c2f6135f']);

    expect(restored).toEqual({
      succeededRemoteIds: ['beeb78c3', 'c2f6135f'],
      failures: [],
    });
    expect(
      Array.from(nodes.values())
        .map((node) => node.path)
        .sort(),
    ).toEqual(['/商品库存详情抽屉 (c2f6135f).page.json', '/商品库存详情抽屉.page.json']);
    expect(
      request.mock.calls.filter(([path]) => path === '/page/info/draft/beeb78c3'),
    ).toHaveLength(1);
    expect(
      request.mock.calls.filter(([path]) => path === '/page/info/draft/c2f6135f'),
    ).toHaveLength(1);
    expect(
      ((tableDesign.locodeIde as Record<string, unknown>).fileTree as { nodes: unknown[] }).nodes,
    ).toHaveLength(2);
  });

  it('keeps remote draft orphans outside an existing shared manifest', async () => {
    const { vfs } = createStatefulBaseVfs();
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-09T00:00:00.000Z',
      nodes: [
        {
          id: 'dir-shared',
          type: 'directory',
          name: '共享目录',
          parentId: null,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    };
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          return options?.method === 'PUT' ? (options.body ?? {}) : { locodeIde: { fileTree } };
        }
        if (path === '/app/module/app-1_files') {
          return {
            moduleId: 'app-1_files',
            applicationId: 'app-1',
            moduleName: '内部文件模块（勿删）',
            moduleType: 'C',
            isInToolbar: 'F',
            moduleConfig: { locodeIde: { fileTree } },
          };
        }
        if (path === '/page/info/draft/module/app-1_files') {
          return { objList: [] };
        }
        if (path === '/dde/info/draft/module/app-1_files') {
          return {
            objList: [
              {
                optApiId: 'remote-api-orphan',
                optName: '孤儿接口',
                lastUpdateTime: '2026-01-10T00:00:00.000Z',
              },
            ],
          };
        }
        if (path === '/flow/define/module/app-1_flow/map') {
          return { objList: [] };
        }
        if (
          path === '/page/info/recycle' ||
          path === '/dde/info/recycle' ||
          path === '/flow/define/recycle'
        ) {
          return { objList: [], pageDesc: { totalRows: 0 } };
        }
        if (path === '/dde/info/draft/remote-api-orphan') {
          return {
            optApiId: 'remote-api-orphan',
            optName: '孤儿接口',
            dataOptDescJson: createGatewaySchema('孤儿接口'),
            lastUpdateTime: '2026-01-10T00:00:00.000Z',
          };
        }
        return {};
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');
    const scan = await adapter.scanRemoteOrphans('app-1');
    const tree = await adapter.listTree('app-1');

    expect(tree).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'dir-shared', type: 'directory' })]),
    );
    expect(scan.items).toEqual([
      expect.objectContaining({
        remoteId: 'remote-api-orphan',
        fileType: 'api',
        name: '孤儿接口',
      }),
    ]);
    expect(request.mock.calls.map(([path]) => path)).toContain(
      '/dde/info/draft/module/app-1_files',
    );
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/dde/info/draft/remote-api-orphan',
    );
    expect(getTableDesignPutFileTree(request)).toBeUndefined();
  });

  it('marks a partial orphan scan and blocks destructive recycle', async () => {
    const { vfs } = createStatefulBaseVfs();
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [],
      tombstones: [],
    };
    const request = vi.fn(async (path: string) => {
      if (path === FILE_TREE_TABLE_DESIGN_PATH) {
        return { locodeIde: { fileTree } };
      }
      if (path === '/page/info/draft/module/app-1_files') {
        return {
          objList: [{ pageId: 'page-orphan', pageName: '孤儿页面' }],
          pageDesc: { totalRows: 1 },
        };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        throw new Error('api metadata unavailable');
      }
      if (
        path === '/flow/define/module/app-1_flow/map' ||
        path === '/page/info/recycle' ||
        path === '/dde/info/recycle' ||
        path === '/flow/define/recycle'
      ) {
        return { objList: [], pageDesc: { totalRows: 0 } };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    const scan = await adapter.scanRemoteOrphans('app-1');
    expect(scan.status).toBe('partial');
    expect(scan.items).toEqual([
      expect.objectContaining({ remoteId: 'page-orphan', name: '孤儿页面' }),
    ]);
    await expect(adapter.recycleRemoteOrphans('app-1', ['page-orphan'])).resolves.toEqual({
      succeededRemoteIds: [],
      failures: [
        expect.objectContaining({
          remoteId: 'page-orphan',
          code: 'REMOTE_ORPHAN_SCAN_INCOMPLETE',
        }),
      ],
    });
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/recycle/page-orphan',
    );
  });

  it('paginates orphan metadata beyond 500 rows without downloading draft details', async () => {
    const { vfs } = createStatefulBaseVfs();
    const pageRows = Array.from({ length: 501 }, (_, index) => ({
      pageId: `remote-page-${index + 1}`,
      pageName: `远端页面 ${index + 1}`,
    }));
    const request = vi.fn(
      async (
        path: string,
        options?: { query?: { pageNo?: number; pageSize?: number }; method?: string },
      ) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          return {
            locodeIde: {
              fileTree: {
                version: 1,
                applicationId: 'app-1',
                updatedAt: '2026-01-01T00:00:00.000Z',
                nodes: [],
                tombstones: [],
              },
            },
          };
        }
        if (path === '/page/info/draft/module/app-1_files') {
          const pageNo = options?.query?.pageNo ?? 1;
          return {
            objList:
              pageNo === 1
                ? pageRows.slice(0, 500)
                : [...pageRows.slice(499, 500), ...pageRows.slice(500)],
            pageDesc: { totalRows: pageRows.length },
          };
        }
        if (
          path === '/dde/info/draft/module/app-1_files' ||
          path === '/flow/define/module/app-1_flow/map' ||
          path === '/page/info/recycle' ||
          path === '/dde/info/recycle' ||
          path === '/flow/define/recycle'
        ) {
          return { objList: [], pageDesc: { totalRows: 0 } };
        }
        throw new Error(`Unexpected request: ${path}`);
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    const result = await adapter.scanRemoteOrphans('app-1');

    expect(result.status).toBe('complete');
    expect(result.items).toHaveLength(501);
    expect(
      request.mock.calls
        .filter(([path]) => path === '/page/info/draft/module/app-1_files')
        .map(([, options]) => options?.query),
    ).toEqual([
      { pageNo: 1, pageSize: 500 },
      { pageNo: 2, pageSize: 500 },
    ]);
    expect(
      request.mock.calls.some(([path]) => /^\/page\/info\/draft\/remote-page-/.test(path)),
    ).toBe(false);
  });

  it('preloads every manifest file before applying local changes and retries a failed initialization', async () => {
    const { vfs, nodes } = createStatefulBaseVfs();
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: 'remote-page-1',
          type: 'file',
          fileType: 'page',
          name: '页面一',
          parentId: null,
          remoteId: 'remote-page-1',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'remote-page-2',
          type: 'file',
          fileType: 'page',
          name: '页面二',
          parentId: null,
          remoteId: 'remote-page-2',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    };
    let failSecondDetail = true;
    const request = vi.fn(async (path: string) => {
      if (path === FILE_TREE_TABLE_DESIGN_PATH) {
        return { locodeIde: { fileTree } };
      }
      if (path === '/page/info/draft/remote-page-1') {
        return { pageId: 'remote-page-1', pageDefinition: createPageSchema('页面一') };
      }
      if (path === '/page/info/draft/remote-page-2') {
        if (failSecondDetail) {
          throw new Error('remote detail unavailable');
        }
        return { pageId: 'remote-page-2', pageDefinition: createPageSchema('页面二') };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await expect(adapter.initialize('app-1')).rejects.toThrow(
      '加载 Manifest 文件失败 (remote-page-2)',
    );
    expect(nodes.size).toBe(0);
    expect(vfs.createFile).not.toHaveBeenCalled();

    failSecondDetail = false;
    await expect(adapter.initialize('app-1')).resolves.toBeUndefined();
    expect(Array.from(nodes.keys()).sort()).toEqual(['remote-page-1', 'remote-page-2']);
  });

  it('rejects malformed and duplicate-path manifests before changing the local tree', async () => {
    const malformedVfs = createStatefulBaseVfs();
    const malformedRequest = vi.fn(async (path: string) => {
      if (path === FILE_TREE_TABLE_DESIGN_PATH) {
        return { locodeIde: { fileTree: '{"nodes":' } };
      }
      return {};
    });
    const malformedAdapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: malformedVfs.vfs,
      client: { request: malformedRequest } as never,
    });

    await expect(malformedAdapter.initialize('app-1')).rejects.toThrow(
      'Shared file tree manifest is not valid JSON',
    );
    expect(malformedVfs.nodes.size).toBe(0);

    __resetLocodeSyncedVfsCachesForTests();
    const duplicateVfs = createStatefulBaseVfs();
    const duplicateRequest = vi.fn(async (path: string) => {
      if (path === FILE_TREE_TABLE_DESIGN_PATH) {
        return {
          locodeIde: {
            fileTree: {
              version: 1,
              applicationId: 'app-1',
              updatedAt: '2026-01-01T00:00:00.000Z',
              nodes: [
                {
                  id: 'remote-page-1',
                  type: 'file',
                  fileType: 'page',
                  name: '重名页面',
                  parentId: null,
                  remoteId: 'remote-page-1',
                  createdAt: 1,
                  updatedAt: 1,
                },
                {
                  id: 'remote-page-2',
                  type: 'file',
                  fileType: 'page',
                  name: '重名页面',
                  parentId: null,
                  remoteId: 'remote-page-2',
                  createdAt: 1,
                  updatedAt: 1,
                },
              ],
              tombstones: [],
            },
          },
        };
      }
      return {};
    });
    const duplicateAdapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: duplicateVfs.vfs,
      client: { request: duplicateRequest } as never,
    });

    await expect(duplicateAdapter.initialize('app-1')).rejects.toThrow(
      'Shared file tree manifest contains duplicate path',
    );
    expect(duplicateVfs.nodes.size).toBe(0);
    expect(duplicateRequest.mock.calls.some(([path]) => /^\/page\/info\/draft\//.test(path))).toBe(
      false,
    );
  });

  it('does not append manifest tombstoned remote draft orphans', async () => {
    const { vfs } = createStatefulBaseVfs();
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-11T00:00:00.000Z',
      nodes: [],
      tombstones: [
        {
          id: 'remote-api-deleted',
          remoteId: 'remote-api-deleted',
          fileType: 'api',
          deletedAt: '2026-01-11T00:00:00.000Z',
        },
      ],
    };
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          return options?.method === 'PUT' ? (options.body ?? {}) : { locodeIde: { fileTree } };
        }
        if (path === '/app/module/app-1_files') {
          return {
            moduleId: 'app-1_files',
            applicationId: 'app-1',
            moduleName: '内部文件模块（勿删）',
            moduleType: 'C',
            isInToolbar: 'F',
            moduleConfig: { locodeIde: { fileTree } },
          };
        }
        if (path === '/page/info/draft/module/app-1_files') {
          return { objList: [] };
        }
        if (path === '/dde/info/draft/module/app-1_files') {
          return {
            objList: [
              {
                optApiId: 'remote-api-deleted',
                optName: '已删除接口',
                lastUpdateTime: '2026-01-11T00:00:00.000Z',
              },
            ],
          };
        }
        if (path === '/flow/define/module/app-1_flow/map') {
          return { objList: [] };
        }
        if (
          path === '/page/info/recycle' ||
          path === '/dde/info/recycle' ||
          path === '/flow/define/recycle'
        ) {
          return { objList: [], pageDesc: { totalRows: 0 } };
        }
        if (path === '/dde/info/draft/remote-api-deleted') {
          throw new Error('tombstoned orphan detail should not be fetched');
        }
        return {};
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    const scan = await adapter.scanRemoteOrphans('app-1');
    expect(scan.items).toEqual([]);
    await expect(adapter.listTree('app-1')).resolves.toEqual([]);

    expect(vfs.createFile).not.toHaveBeenCalled();
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/dde/info/draft/remote-api-deleted',
    );
    expect(getTableDesignPutFileTree(request)).toBeUndefined();
  });

  it('does not import recycled remote draft orphans during shared manifest bootstrap', async () => {
    const { vfs } = createStatefulBaseVfs();
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          return options?.method === 'PUT' ? (options.body ?? {}) : {};
        }
        if (path === '/app/module/app-1_files') {
          return {
            moduleId: 'app-1_files',
            applicationId: 'app-1',
            moduleName: '内部文件模块（勿删）',
            moduleType: 'C',
            isInToolbar: 'F',
            moduleConfig: {},
          };
        }
        if (path === '/page/info/draft/module/app-1_files') {
          return {
            objList: [
              {
                pageId: 'remote-page-deleted',
                pageName: '已删页面',
                lastUpdateTime: '2026-01-09T00:00:00.000Z',
              },
            ],
          };
        }
        if (path === '/dde/info/draft/module/app-1_files') {
          return { objList: [] };
        }
        if (path === '/flow/define/module/app-1_flow/map') {
          return { objList: [] };
        }
        if (path === '/page/info/recycle') {
          return {
            objList: [{ pageId: 'remote-page-deleted', pageName: '已删页面' }],
            pageDesc: { totalRows: 1 },
          };
        }
        if (path === '/dde/info/recycle' || path === '/flow/define/recycle') {
          return { objList: [], pageDesc: { totalRows: 0 } };
        }
        if (path === '/page/info/draft/remote-page-deleted') {
          throw new Error('recycled draft detail should not be fetched');
        }
        return {};
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');
    const scan = await adapter.scanRemoteOrphans('app-1');

    expect(vfs.createFile).not.toHaveBeenCalled();
    expect(scan.items).toEqual([]);
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/remote-page-deleted',
    );
    expect(getTableDesignPutFileTree(request)?.nodes).toEqual([]);
  });

  it('tombstones manifest files whose remote draft is already in recycle', async () => {
    const localNode = createNode();
    const { vfs, nodes, contents } = createStatefulBaseVfs([localNode]);
    contents.set(localNode.id, createPageSchema('Page 1'));
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: localNode.id,
          type: 'file',
          fileType: 'page',
          name: localNode.name,
          parentId: null,
          remoteId: 'remote-page-deleted',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    };
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          return options?.method === 'PUT' ? (options.body ?? {}) : { locodeIde: { fileTree } };
        }
        if (path === '/page/info/draft/module/app-1_files') {
          return {
            objList: [
              {
                pageId: 'remote-page-deleted',
                pageName: localNode.name,
                lastUpdateTime: '2026-01-09T00:00:00.000Z',
              },
            ],
          };
        }
        if (path === '/dde/info/draft/module/app-1_files') {
          return { objList: [] };
        }
        if (path === '/flow/define/module/app-1_flow/map') {
          return { objList: [] };
        }
        if (path === '/page/info/recycle') {
          return {
            objList: [{ pageId: 'remote-page-deleted', pageName: localNode.name }],
            pageDesc: { totalRows: 1 },
          };
        }
        if (path === '/dde/info/recycle' || path === '/flow/define/recycle') {
          return { objList: [], pageDesc: { totalRows: 0 } };
        }
        if (path === '/page/info/draft/remote-page-deleted') {
          throw new Error('recycled draft detail should not be fetched');
        }
        return {};
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.refreshRemoteFileTree('app-1');

    expect(vfs.deleteFile).toHaveBeenCalledWith('app-1', localNode.id);
    expect(nodes.has(localNode.id)).toBe(false);
    expect(removeLocodeDraftLinkMock).toHaveBeenCalledWith('app-1', localNode.id);
    expect(request.mock.calls.map(([path]) => path)).not.toContain(
      '/page/info/draft/remote-page-deleted',
    );
    expect(getTableDesignPutFileTree(request)?.nodes).toEqual([]);
    expect(getTableDesignPutFileTree(request)?.tombstones).toEqual([
      expect.objectContaining({
        id: localNode.id,
        remoteId: 'remote-page-deleted',
        fileType: 'page',
      }),
    ]);
  });

  it('does not overwrite an existing local file during manifest hydration', async () => {
    const localNode = createNode();
    const { vfs, contents } = createStatefulBaseVfs([localNode]);
    const localContent = createPageSchema('本地未保存内容');
    contents.set(localNode.id, localContent);
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: localNode.id,
          type: 'file',
          fileType: 'page',
          name: localNode.name,
          parentId: null,
          remoteId: 'remote-page-1',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    };
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/app-1_files') {
        return {
          moduleId: 'app-1_files',
          applicationId: 'app-1',
          moduleName: '内部文件模块（勿删）',
          moduleType: 'C',
          isInToolbar: 'F',
          moduleConfig: { locodeIde: { fileTree } },
        };
      }
      if (path === '/page/info/draft/module/app-1_files') {
        return { objList: [{ pageId: 'remote-page-1', pageName: localNode.name }] };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/flow/define/module/app-1_flow/map') {
        return { objList: [] };
      }
      if (path === '/page/info/draft/remote-page-1') {
        return {
          pageId: 'remote-page-1',
          pageName: '远端内容',
          pageDefinition: createPageSchema('远端内容'),
        };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');

    expect(vfs.createFile).not.toHaveBeenCalled();
    expect(vfs.writeFile).not.toHaveBeenCalled();
    await expect(vfs.readFile('app-1', localNode.id)).resolves.toEqual(localContent);
    expect(saveLocodeDraftLinkMock).toHaveBeenCalledWith(
      expect.objectContaining({
        fileId: localNode.id,
        remoteId: 'remote-page-1',
        syncStatus: 'synced',
      }),
    );
    expect(saveLocodeDraftLinkMock.mock.calls[0]?.[0]).not.toHaveProperty('lastPublishedDigest');
  });

  it('adds tombstones to the shared manifest after deleting a synced file', async () => {
    const pageNode = createNode();
    const { vfs, contents } = createStatefulBaseVfs([pageNode]);
    contents.set(pageNode.id, createPageSchema('Page 1'));
    const localLink: LocodeDraftLink = {
      projectId: 'app-1',
      fileId: pageNode.id,
      fileType: 'page',
      remoteId: 'remote-page-1',
      syncStatus: 'synced',
    };
    loadLocodeDraftLinkMock.mockResolvedValue(localLink);
    listLocodeDraftLinksMock.mockResolvedValue([localLink]);
    let tableDesign: Record<string, unknown> = {};
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          if (options?.method === 'PUT') {
            tableDesign = options.body ?? {};
          }
          return tableDesign;
        }
        if (path === '/app/module/app-1_files') {
          return {
            moduleId: 'app-1_files',
            applicationId: 'app-1',
            moduleName: '内部文件模块（勿删）',
            moduleType: 'C',
            isInToolbar: 'F',
            moduleConfig: {},
          };
        }
        return {};
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.deleteFile('app-1', pageNode.id);

    expect(request).toHaveBeenCalledWith('/page/info/recycle/remote-page-1', { method: 'POST' });
    expect(getTableDesignPutFileTree(request)?.tombstones).toEqual([
      expect.objectContaining({
        id: pageNode.id,
        remoteId: 'remote-page-1',
        fileType: 'page',
      }),
    ]);
  });

  it('deletes twelve synced files with one manifest write and at most four recycle requests in flight', async () => {
    const pageNodes: FSNodeMetadata[] = Array.from({ length: 12 }, (_, index) => ({
      id: `page-${index}`,
      name: `页面 ${index}`,
      type: 'file',
      fileType: 'page',
      parentId: null,
      path: `/页面 ${index}.page.json`,
      createdAt: index + 1,
      updatedAt: index + 1,
    }));
    const { vfs } = createStatefulBaseVfs(pageNodes);
    loadLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      const fileId = String(args[1]);
      return {
        projectId: 'app-1',
        fileId,
        fileType: 'page',
        remoteId: `remote-${fileId}`,
        syncStatus: 'synced',
      };
    });
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: pageNodes.map((node) => ({
        ...node,
        remoteId: `remote-${node.id}`,
        remoteModuleId: 'app-1_files',
      })),
      tombstones: [],
    };
    let tableDesign: Record<string, unknown> = { locodeIde: { fileTree } };
    let activeRecycleRequests = 0;
    let maxActiveRecycleRequests = 0;
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          if (options?.method === 'PUT') {
            tableDesign = options.body ?? {};
          }
          return tableDesign;
        }
        if (path.startsWith('/page/info/recycle/')) {
          activeRecycleRequests += 1;
          maxActiveRecycleRequests = Math.max(maxActiveRecycleRequests, activeRecycleRequests);
          await new Promise((resolve) => setTimeout(resolve, 0));
          activeRecycleRequests -= 1;
        }
        return {};
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    const result = await adapter.deleteNodes(
      'app-1',
      pageNodes.map((node) => node.id),
    );

    expect(result.failures).toEqual([]);
    expect(result.deletedNodeIds).toHaveLength(12);
    expect(
      request.mock.calls.filter(([path]) => String(path).startsWith('/page/info/recycle/')),
    ).toHaveLength(12);
    expect(maxActiveRecycleRequests).toBeLessThanOrEqual(4);
    expect(maxActiveRecycleRequests).toBeGreaterThan(1);
    expect(
      request.mock.calls.filter(
        ([path, options]) =>
          path === FILE_TREE_TABLE_DESIGN_PATH &&
          (options as { method?: string } | undefined)?.method === 'PUT',
      ),
    ).toHaveLength(1);
    expect(
      request.mock.calls.filter(
        ([path, options]) =>
          path === FILE_TREE_TABLE_DESIGN_PATH &&
          (options as { method?: string } | undefined)?.method !== 'PUT',
      ),
    ).toHaveLength(2);
    expect(getLastTableDesignPutFileTree(request)?.tombstones).toHaveLength(12);
  });

  it('repairs a stale manifest verification read without losing the full tombstone set', async () => {
    const pageNodes: FSNodeMetadata[] = ['page-a', 'page-b'].map((id, index) => ({
      id,
      name: id,
      type: 'file',
      fileType: 'page',
      parentId: null,
      path: `/${id}.page.json`,
      createdAt: index + 1,
      updatedAt: index + 1,
    }));
    const { vfs } = createStatefulBaseVfs(pageNodes);
    loadLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      const fileId = String(args[1]);
      return {
        projectId: 'app-1',
        fileId,
        fileType: 'page',
        remoteId: `remote-${fileId}`,
        syncStatus: 'synced',
      };
    });
    const originalTableDesign = {
      locodeIde: {
        fileTree: {
          version: 1,
          applicationId: 'app-1',
          updatedAt: '2026-01-01T00:00:00.000Z',
          nodes: pageNodes.map((node) => ({
            ...node,
            remoteId: `remote-${node.id}`,
            remoteModuleId: 'app-1_files',
          })),
          tombstones: [],
        },
      },
    };
    let tableDesign: Record<string, unknown> = originalTableDesign;
    let staleVerificationReads = 1;
    let putCount = 0;
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          if (options?.method === 'PUT') {
            putCount += 1;
            tableDesign = options.body ?? {};
            return tableDesign;
          }
          if (putCount > 0 && staleVerificationReads > 0) {
            staleVerificationReads -= 1;
            return originalTableDesign;
          }
          return tableDesign;
        }
        return {};
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await expect(
      adapter.deleteNodes(
        'app-1',
        pageNodes.map((node) => node.id),
      ),
    ).resolves.toEqual(expect.objectContaining({ failures: [] }));

    expect(putCount).toBe(2);
    expect(getLastTableDesignPutFileTree(request)?.tombstones).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'page-a', remoteId: 'remote-page-a' }),
        expect.objectContaining({ id: 'page-b', remoteId: 'remote-page-b' }),
      ]),
    );
  });

  it('serializes concurrent adapters and commits the union of their tombstones', async () => {
    const firstNode: FSNodeMetadata = {
      id: 'page-a',
      name: 'A',
      type: 'file',
      fileType: 'page',
      parentId: null,
      path: '/A.page.json',
      createdAt: 1,
      updatedAt: 1,
    };
    const secondNode: FSNodeMetadata = {
      ...firstNode,
      id: 'page-b',
      name: 'B',
      path: '/B.page.json',
    };
    const firstBase = createStatefulBaseVfs([firstNode]);
    const secondBase = createStatefulBaseVfs([secondNode]);
    loadLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      const fileId = String(args[1]);
      return {
        projectId: 'app-1',
        fileId,
        fileType: 'page',
        remoteId: `remote-${fileId}`,
        syncStatus: 'synced',
      };
    });
    let tableDesign: Record<string, unknown> = {
      locodeIde: {
        fileTree: {
          version: 1,
          applicationId: 'app-1',
          updatedAt: '2026-01-01T00:00:00.000Z',
          nodes: [firstNode, secondNode].map((node) => ({
            ...node,
            remoteId: `remote-${node.id}`,
            remoteModuleId: 'app-1_files',
          })),
          tombstones: [],
        },
      },
    };
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          if (options?.method === 'PUT') {
            tableDesign = options.body ?? {};
          }
          return tableDesign;
        }
        return {};
      },
    );
    const firstAdapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: firstBase.vfs,
      client: { request } as never,
    });
    const secondAdapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: secondBase.vfs,
      client: { request } as never,
    });

    await Promise.all([
      firstAdapter.deleteNodes('app-1', ['page-a']),
      secondAdapter.deleteNodes('app-1', ['page-b']),
    ]);

    expect(getLastTableDesignPutFileTree(request)?.tombstones).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'page-a' }),
        expect.objectContaining({ id: 'page-b' }),
      ]),
    );
  });

  it('keeps a directory and failed child visible while deleting successful siblings', async () => {
    const directory: FSNodeMetadata = {
      id: 'dir-1',
      name: '目录',
      type: 'directory',
      parentId: null,
      path: '/目录',
      createdAt: 1,
      updatedAt: 1,
    };
    const pageNodes: FSNodeMetadata[] = ['page-ok', 'page-fail'].map((id, index) => ({
      id,
      name: id,
      type: 'file',
      fileType: 'page',
      parentId: directory.id,
      path: `/目录/${id}.page.json`,
      createdAt: index + 2,
      updatedAt: index + 2,
    }));
    const { vfs, nodes } = createStatefulBaseVfs([directory, ...pageNodes]);
    loadLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      const fileId = String(args[1]);
      return {
        projectId: 'app-1',
        fileId,
        fileType: 'page',
        remoteId: `remote-${fileId}`,
        syncStatus: 'synced',
      };
    });
    let tableDesign: Record<string, unknown> = {
      locodeIde: {
        fileTree: {
          version: 1,
          applicationId: 'app-1',
          updatedAt: '2026-01-01T00:00:00.000Z',
          nodes: [
            directory,
            ...pageNodes.map((node) => ({
              ...node,
              remoteId: `remote-${node.id}`,
              remoteModuleId: 'app-1_files',
            })),
          ],
          tombstones: [],
        },
      },
    };
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === '/page/info/recycle/remote-page-fail') {
          throw new Error('remote recycle failed');
        }
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          if (options?.method === 'PUT') {
            tableDesign = options.body ?? {};
          }
          return tableDesign;
        }
        return {};
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    const result = await adapter.deleteNodes('app-1', [directory.id]);

    expect(result.deletedNodeIds).toContain('page-ok');
    expect(result.deletedNodeIds).not.toContain(directory.id);
    expect(result.failures).toEqual([
      expect.objectContaining({ nodeId: 'page-fail', message: 'remote recycle failed' }),
    ]);
    expect(nodes.has(directory.id)).toBe(true);
    expect(nodes.has('page-fail')).toBe(true);
    expect(nodes.has('page-ok')).toBe(false);
    expect(getLastTableDesignPutFileTree(request)?.tombstones).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'page-ok' })]),
    );
    expect(getLastTableDesignPutFileTree(request)?.tombstones).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'page-fail' })]),
    );
  });

  it('does not let an invalidated recycle request overwrite a newer cache value', async () => {
    let resolveOld!: (value: unknown) => void;
    let resolveNew!: (value: unknown) => void;
    const oldResponse = new Promise<unknown>((resolve) => {
      resolveOld = resolve;
    });
    const newResponse = new Promise<unknown>((resolve) => {
      resolveNew = resolve;
    });
    let requestCount = 0;
    const request = vi.fn(async (path: string) => {
      if (path === '/page/info/recycle') {
        requestCount += 1;
        return await (requestCount === 1 ? oldResponse : newResponse);
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: createBaseVfs(createNode()),
      client: { request } as never,
    });
    const internals = adapter as unknown as {
      fetchRecycleRows(path: string): Promise<Record<string, unknown>[]>;
      invalidateSharedRecycleRemoteIdsCache(): void;
    };

    const oldRequest = internals.fetchRecycleRows('/page/info/recycle');
    await Promise.resolve();
    internals.invalidateSharedRecycleRemoteIdsCache();
    const newRequest = internals.fetchRecycleRows('/page/info/recycle');
    resolveNew({ objList: [{ pageId: 'new-page' }], pageDesc: { totalRows: 1 } });
    await expect(newRequest).resolves.toEqual([expect.objectContaining({ pageId: 'new-page' })]);
    resolveOld({ objList: [{ pageId: 'old-page' }], pageDesc: { totalRows: 1 } });
    await expect(oldRequest).resolves.toEqual([expect.objectContaining({ pageId: 'old-page' })]);

    await expect(internals.fetchRecycleRows('/page/info/recycle')).resolves.toEqual([
      expect.objectContaining({ pageId: 'new-page' }),
    ]);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('removes a restored remote id from manifest tombstones before forced hydration', async () => {
    const { vfs, nodes } = createStatefulBaseVfs();
    let tableDesign: Record<string, unknown> = {
      locodeIde: {
        fileTree: {
          version: 1,
          applicationId: 'app-1',
          updatedAt: '2026-01-01T00:00:00.000Z',
          nodes: [],
          tombstones: [
            {
              id: 'old-local-page',
              remoteId: 'remote-restored-page',
              fileType: 'page',
              deletedAt: '2026-01-02T00:00:00.000Z',
            },
          ],
        },
      },
    };
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          if (options?.method === 'PUT') {
            tableDesign = options.body ?? {};
          }
          return tableDesign;
        }
        if (path === '/page/info/draft/module/app-1_files') {
          return {
            objList: [{ pageId: 'remote-restored-page', pageName: '恢复页面' }],
            pageDesc: { totalRows: 1 },
          };
        }
        if (path === '/page/info/draft/remote-restored-page') {
          return {
            pageId: 'remote-restored-page',
            pageName: '恢复页面',
            pageDefinition: createPageSchema('恢复页面'),
          };
        }
        if (
          path === '/dde/info/draft/module/app-1_files' ||
          path === '/flow/define/module/app-1_flow/map' ||
          path === '/page/info/recycle' ||
          path === '/dde/info/recycle' ||
          path === '/flow/define/recycle'
        ) {
          return { objList: [], pageDesc: { totalRows: 0 } };
        }
        return {};
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.restoreRecycleFiles('app-1', [{ id: 'remote-restored-page', fileType: 'page' }]);

    expect(request).toHaveBeenCalledWith('/page/info/recover/remote-restored-page', {
      method: 'POST',
    });
    expect(getLastTableDesignPutFileTree(request)?.tombstones).toEqual([]);
    expect(nodes.has('remote-restored-page')).toBe(true);
  });

  it('keeps local nodes when the manifest write fails', async () => {
    const pageNode = createNode();
    const { vfs, nodes } = createStatefulBaseVfs([pageNode]);
    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: pageNode.id,
      fileType: 'page',
      remoteId: 'remote-page-1',
      syncStatus: 'synced',
    });
    const request = vi.fn(async (path: string, options?: { method?: string }) => {
      if (path === FILE_TREE_TABLE_DESIGN_PATH && options?.method === 'PUT') {
        throw new Error('manifest write failed');
      }
      if (path === FILE_TREE_TABLE_DESIGN_PATH) {
        return {
          locodeIde: {
            fileTree: {
              version: 1,
              applicationId: 'app-1',
              updatedAt: '2026-01-01T00:00:00.000Z',
              nodes: [
                {
                  ...pageNode,
                  remoteId: 'remote-page-1',
                  remoteModuleId: 'app-1_files',
                },
              ],
              tombstones: [],
            },
          },
        };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await expect(adapter.deleteNodes('app-1', [pageNode.id])).rejects.toThrow(
      'manifest write failed',
    );
    expect(nodes.has(pageNode.id)).toBe(true);
    expect(vfs.deleteFile).not.toHaveBeenCalled();
  });

  it('invalidates hydration state after a local delete failure so tombstones can finish cleanup', async () => {
    const pageNode = createNode();
    const { vfs, nodes } = createStatefulBaseVfs([pageNode]);
    vi.mocked(vfs.deleteFile).mockRejectedValueOnce(new Error('local delete failed'));
    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: pageNode.id,
      fileType: 'page',
      remoteId: 'remote-page-1',
      syncStatus: 'synced',
    });
    let tableDesign: Record<string, unknown> = {
      locodeIde: {
        fileTree: {
          version: 1,
          applicationId: 'app-1',
          updatedAt: '2026-01-01T00:00:00.000Z',
          nodes: [
            {
              ...pageNode,
              remoteId: 'remote-page-1',
              remoteModuleId: 'app-1_files',
            },
          ],
          tombstones: [],
        },
      },
    };
    const request = vi.fn(
      async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
        if (path === FILE_TREE_TABLE_DESIGN_PATH) {
          if (options?.method === 'PUT') {
            tableDesign = options.body ?? {};
          }
          return tableDesign;
        }
        return {};
      },
    );
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    const result = await adapter.deleteNodes('app-1', [pageNode.id]);

    expect(result.deletedNodeIds).toEqual([]);
    expect(result.failures).toEqual([
      expect.objectContaining({ nodeId: pageNode.id, message: 'local delete failed' }),
    ]);
    expect(nodes.has(pageNode.id)).toBe(true);
    await adapter.initialize('app-1');
    await expect(adapter.listTree('app-1')).resolves.toEqual([]);
    expect(nodes.has(pageNode.id)).toBe(false);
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

  it('reuses recycle row requests across remote filtering and recycle listing', async () => {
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
    const fetchRecycleRemoteIds = (
      adapter as unknown as { fetchSharedRecycleRemoteIds: () => Promise<Set<string>> }
    ).fetchSharedRecycleRemoteIds.bind(adapter);

    const [files, remoteIds] = await Promise.all([
      adapter.listRecycleFiles('app-1'),
      fetchRecycleRemoteIds(),
    ]);
    await adapter.listRecycleFiles('app-1');

    expect(files).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'page-1', fileType: 'page' }),
        expect.objectContaining({ id: 'api-1', fileType: 'api' }),
        expect.objectContaining({ id: 'flow-1', fileType: 'flow' }),
      ]),
    );
    expect(Array.from(remoteIds).sort()).toEqual(['api-1', 'flow-1', 'page-1']);
    expect(request.mock.calls.filter(([path]) => path === '/page/info/recycle')).toHaveLength(1);
    expect(request.mock.calls.filter(([path]) => path === '/dde/info/recycle')).toHaveLength(1);
    expect(request.mock.calls.filter(([path]) => path === '/flow/define/recycle')).toHaveLength(1);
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

  it('passes a requested react-page id to local VFS and remote page draft config sync', async () => {
    const node = {
      ...createReactPageNode(),
      id: 'react-page-json-id',
      name: '报销代码页',
      path: '/报销代码页.page.tsx',
    };
    const baseVfs = createBaseVfs(node);
    const client = {
      request: vi.fn(async (path: string) => {
        void path;
        return { pageId: 'react-page-json-id' };
      }),
    };
    const source = 'export default function Page() { return <main>报销单</main>; }';

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.createFile('app-1', null, '报销代码页', 'react-page', source, {
      id: 'react-page-json-id',
    });

    expect(baseVfs.createFile).toHaveBeenCalledWith(
      'app-1',
      null,
      '报销代码页',
      'react-page',
      source,
      { id: 'react-page-json-id' },
    );
    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/page/info/draft',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          pageId: 'react-page-json-id',
          pageName: '报销代码页',
          pageDefinition: expect.objectContaining({
            config: {
              type: 'react-page',
              version: 1,
              entry: '报销代码页.page.tsx',
              source,
            },
          }),
        }),
      }),
    );
    expect(client.request.mock.calls.some(([path]) => String(path).includes('/publish/'))).toBe(
      false,
    );
    expect(saveLocodeDraftLinkMock).toHaveBeenCalledWith(
      expect.objectContaining({
        fileId: 'react-page-json-id',
        fileType: 'react-page',
        remoteId: 'react-page-json-id',
        lastSyncedDigest: createDraftDigest(node, {
          source,
          entry: '报销代码页.page.tsx',
          modules: {},
        }),
        lastPublishedDigest: createDraftDigest(node, {
          source,
          entry: '报销代码页.page.tsx',
          modules: {},
        }),
      }),
    );
  });

  it('packages sibling react-page modules into the remote react-page draft', async () => {
    const pageNode = {
      ...createNode(),
      id: 'react-page-project',
      fileType: 'react-page' as const,
      name: '源码复刻',
      path: '/react-pages/源码复刻.page.tsx',
    };
    const moduleNode = {
      ...createNode(),
      id: 'react-page-project-panel',
      fileType: 'react-page-module' as const,
      name: 'Panel',
      path: '/react-pages/components/Panel.tsx',
    };
    const source = `import { Panel } from './components/Panel';
export default function Page() {
  return <Panel />;
}`;
    const moduleSource = `export function Panel() {
  return <section>模块</section>;
}`;
    const baseVfs = createBaseVfs(pageNode);
    vi.mocked(baseVfs.listTree).mockResolvedValue([pageNode, moduleNode]);
    vi.mocked(baseVfs.readFile).mockImplementation(async (_projectId, fileId) => {
      if (fileId === moduleNode.id) {
        return moduleSource;
      }
      return source;
    });
    const client = {
      request: vi.fn(async () => ({ pageId: pageNode.id })),
    };
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.createFile('app-1', null, '源码复刻', 'react-page', source, {
      id: pageNode.id,
    });

    expect(client.request).toHaveBeenNthCalledWith(
      1,
      '/page/info/draft',
      expect.objectContaining({
        body: expect.objectContaining({
          pageDefinition: expect.objectContaining({
            config: expect.objectContaining({
              type: 'react-page',
              version: 2,
              entry: '源码复刻.page.tsx',
              source,
              modules: {
                './components/Panel.tsx': moduleSource,
              },
            }),
          }),
        }),
      }),
    );
  });

  it('hydrates remote react-page modules into visible owned module files', async () => {
    const source = `import Demo2 from './demo';
export default function Page() {
  return <Demo2 />;
}`;
    const moduleSource = `export default function Demo2() {
  return <section>Demo2</section>;
}`;
    const assetSource = `export const ASSETS = {};`;
    const fileTree = {
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-07-01T00:00:00.000Z',
      nodes: [
        {
          id: 'react-page-demo2',
          type: 'file',
          fileType: 'react-page',
          name: 'sc-datav Demo2 源码复制',
          parentId: null,
          remoteId: 'react-page-demo2',
          remoteModuleId: 'app-1_files',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      tombstones: [],
    };
    const { vfs, nodes, contents } = createStatefulBaseVfs();
    const request = vi.fn(async (path: string) => {
      if (path === FILE_TREE_TABLE_DESIGN_PATH) {
        return { locodeIde: { fileTree } };
      }
      if (path === '/page/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/dde/info/draft/module/app-1_files') {
        return { objList: [] };
      }
      if (path === '/flow/define/module/app-1_flow/map') {
        return { objList: [] };
      }
      if (path === '/page/info/draft/react-page-demo2') {
        return {
          pageId: 'react-page-demo2',
          pageName: 'sc-datav Demo2 源码复制',
          pageDefinition: {
            config: {
              type: 'react-page',
              version: 2,
              entry: 'sc-datav Demo2 源码复制.page.tsx',
              source,
              modules: {
                './demo.tsx': moduleSource,
                './assets.ts': assetSource,
              },
            },
          },
          lastUpdateTime: '2026-07-01T00:00:00.000Z',
        };
      }
      return {};
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.initialize('app-1');

    expect(contents.get('react-page-demo2')).toBe(source);
    expect(nodes.get('react-page-module-dir:react-page-demo2:root')).toEqual(
      expect.objectContaining({
        type: 'directory',
        name: 'sc-datav Demo2 源码复制.modules',
        parentId: null,
      }),
    );
    expect(contents.get('react-page-module:react-page-demo2:.%2Fdemo.tsx')).toBe(moduleSource);
    expect(contents.get('react-page-module:react-page-demo2:.%2Fassets.ts')).toBe(assetSource);
    expect(nodes.get('react-page-module:react-page-demo2:.%2Fdemo.tsx')).toEqual(
      expect.objectContaining({
        type: 'file',
        fileType: 'react-page-module',
        name: 'demo',
        parentId: 'react-page-module-dir:react-page-demo2:root',
      }),
    );
  });

  it('syncs the owning react-page draft when an owned module file is saved', async () => {
    const pageNode: FSNodeMetadata = {
      ...createNode(),
      id: 'react-page-demo2',
      type: 'file',
      fileType: 'react-page',
      name: 'sc-datav Demo2 源码复制',
      path: '/React Page 示例/sc-datav Demo2 源码复制.page.tsx',
    };
    const moduleRoot: FSNodeMetadata = {
      id: 'react-page-module-dir:react-page-demo2:root',
      name: 'sc-datav Demo2 源码复制.modules',
      type: 'directory',
      parentId: null,
      path: '/React Page 示例/sc-datav Demo2 源码复制.modules',
      createdAt: 1,
      updatedAt: 1,
    };
    const moduleNode: FSNodeMetadata = {
      ...createNode(),
      id: 'react-page-module:react-page-demo2:.%2Fdemo.tsx',
      name: 'demo',
      type: 'file',
      fileType: 'react-page-module',
      parentId: moduleRoot.id,
      path: '/React Page 示例/sc-datav Demo2 源码复制.modules/demo.tsx',
    };
    const source = `import Demo2 from './demo';
export default function Page() {
  return <Demo2 />;
}`;
    const nextModuleSource = `export default function Demo2() {
  return <section>新版 Demo2</section>;
}`;
    const { vfs, contents } = createStatefulBaseVfs([pageNode, moduleRoot, moduleNode]);
    contents.set(pageNode.id, source);
    contents.set(moduleNode.id, `export default function Demo2() { return null; }`);
    loadLocodeDraftLinkMock.mockImplementation(async (_projectId, fileId) => {
      if (fileId === pageNode.id) {
        return {
          projectId: 'app-1',
          fileId: pageNode.id,
          fileType: 'react-page',
          remoteId: pageNode.id,
          syncStatus: 'synced',
          lastSyncedDigest: 'old',
          lastPublishedDigest: 'old',
        };
      }
      return undefined;
    });
    const client = {
      request: vi.fn(async (path: string) => {
        if (path === '/page/info/draft') {
          return { pageId: pageNode.id };
        }
        return {};
      }),
    };
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: client as never,
    });

    await adapter.writeFile('app-1', moduleNode.id, nextModuleSource);

    expect(client.request).toHaveBeenCalledWith(
      '/page/info/draft',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          pageId: pageNode.id,
          pageDefinition: expect.objectContaining({
            config: expect.objectContaining({
              type: 'react-page',
              version: 2,
              source,
              modules: {
                './demo.tsx': nextModuleSource,
              },
            }),
          }),
        }),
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

    expect(client.request).toHaveBeenNthCalledWith(1, '/page/info/draft/remote-page-1');
    expect(client.request).toHaveBeenNthCalledWith(
      2,
      '/page/info/draft',
      expect.objectContaining({
        method: 'PUT',
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(3, '/page/info/publish/remote-page-1', {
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
    expect(client.request).toHaveBeenNthCalledWith(1, '/page/info/draft/remote-page-1');
    expect(client.request).toHaveBeenNthCalledWith(
      2,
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
    expect(client.request).toHaveBeenNthCalledWith(3, '/page/info/publish/remote-page-1', {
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

  it('preserves backend page tests when saving page content without a tests field', async () => {
    const node = createNode();
    const baseVfs = createBaseVfs(node);
    const content = createPageSchema('Page 1 updated');
    const backendTests = [{ caseId: 'case-page-1', name: '页面用例' }];
    const client = {
      request: vi.fn(async (path: string) => {
        if (path === '/page/info/draft/remote-page-1') {
          return { pageId: 'remote-page-1', dataStructure: { tests: backendTests } };
        }
        return { pageId: 'remote-page-1' };
      }),
    };

    loadLocodeDraftLinkMock.mockResolvedValue({
      projectId: 'app-1',
      fileId: 'page-1',
      fileType: 'page',
      remoteId: 'remote-page-1',
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(node, createPageSchema('Page 1')),
      lastPublishedDigest: createDraftDigest(node, createPageSchema('Page 1')),
    });

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.writeFile('app-1', 'page-1', content);

    expect(client.request).toHaveBeenNthCalledWith(
      2,
      '/page/info/draft',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          dataStructure: expect.objectContaining({
            tests: backendTests,
          }),
        }),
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

    expect(client.request).toHaveBeenNthCalledWith(1, '/page/info/draft/remote-mobile-1');
    expect(client.request).toHaveBeenNthCalledWith(
      2,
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
    expect(client.request).toHaveBeenNthCalledWith(3, '/page/info/publish/remote-mobile-1', {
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
    expect(client.request).toHaveBeenNthCalledWith(1, '/page/info/draft/remote-page-1');
    expect(client.request).toHaveBeenNthCalledWith(
      2,
      '/page/info/draft',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          pageId: 'remote-page-1',
          pageName: 'Page 1 renamed',
        }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(3, '/page/info/publish/remote-page-1', {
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
    expect(client.request).toHaveBeenNthCalledWith(1, '/page/info/draft/remote-mobile-1');
    expect(client.request).toHaveBeenNthCalledWith(
      2,
      '/page/info/draft',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          pageId: 'remote-mobile-1',
          pageName: 'Mobile 1 renamed',
        }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(3, '/page/info/publish/remote-mobile-1', {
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
    let tableDesign: Record<string, unknown> = {};
    const client = {
      request: vi.fn(
        async (path: string, options?: { body?: Record<string, unknown>; method?: string }) => {
          if (path === FILE_TREE_TABLE_DESIGN_PATH) {
            if (options?.method === 'PUT') {
              tableDesign = options.body ?? {};
            }
            return tableDesign;
          }
          return undefined;
        },
      ),
    };
    const localLink: LocodeDraftLink = {
      projectId: 'app-1',
      fileId: 'mobile-1',
      fileType: 'mobile',
      remoteId: 'remote-mobile-1',
      syncStatus: 'synced',
    };
    loadLocodeDraftLinkMock.mockResolvedValue(localLink);
    listLocodeDraftLinksMock.mockResolvedValue([localLink]);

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

  it('deletes db documents locally without syncing the shared file tree manifest', async () => {
    ensureLocodeInternalModulesMock.mockClear();
    const node = createDbNode();
    const baseVfs = createBaseVfs(node);
    const client = { request: vi.fn(async () => ({ ok: true })) };

    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await adapter.deleteFile('app-1', 'db-1');

    expect(baseVfs.deleteFile).toHaveBeenCalledWith('app-1', 'db-1');
    expect(removeLocodeDraftLinkMock).toHaveBeenCalledWith('app-1', 'db-1');
    expect(ensureLocodeInternalModulesMock).not.toHaveBeenCalled();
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

  it('decorates V1 draft links with persistent file tree sync states', async () => {
    const cleanNode = createNode();
    const pendingNode = { ...createMobileNode(), id: 'mobile-pending' };
    const baseVfs = createBaseVfs(cleanNode);
    baseVfs.listTree = vi.fn(async () => [cleanNode, pendingNode]);
    listLocodeDraftLinksMock.mockResolvedValue([
      {
        projectId: 'app-1',
        fileId: cleanNode.id,
        fileType: 'page',
        remoteId: 'remote-page-1',
        syncStatus: 'synced',
      },
      {
        projectId: 'app-1',
        fileId: pendingNode.id,
        fileType: 'mobile',
        remoteId: 'remote-mobile-1',
        syncStatus: 'pending',
      },
    ]);
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: { request: vi.fn(async () => ({ ok: true })) } as never,
    });

    await expect(adapter.listTree('app-1')).resolves.toEqual([
      { ...cleanNode, syncStatus: 'clean' },
      { ...pendingNode, syncStatus: 'pending' },
    ]);
  });

  it('keeps a V1 file pending after failure and retries the existing remote draft with PUT', async () => {
    const node = createNode();
    const previousContent = createPageSchema('Page 1');
    const nextContent = createPageSchema('Page 1 updated');
    const baseVfs = createBaseVfs(node);
    baseVfs.listTree = vi.fn(async () => [node]);
    let storedLink: LocodeDraftLink = {
      projectId: 'app-1',
      fileId: node.id,
      fileType: 'page',
      remoteId: 'remote-page-1',
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(node, previousContent),
      lastPublishedDigest: createDraftDigest(node, previousContent),
    };
    loadLocodeDraftLinkMock.mockImplementation(async () => storedLink);
    listLocodeDraftLinksMock.mockImplementation(async () => [storedLink]);
    saveLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      storedLink = args[0] as LocodeDraftLink;
    });
    let failNextPut = true;
    const client = {
      request: vi.fn(async (path: string, options?: { method?: string }) => {
        if (path === '/page/info/draft' && options?.method === 'PUT') {
          if (failNextPut) {
            failNextPut = false;
            throw new Error('remote write failed');
          }
          return { pageId: 'remote-page-1' };
        }
        return {};
      }),
    };
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs,
      client: client as never,
    });

    await expect(adapter.writeFile('app-1', node.id, nextContent)).rejects.toThrow(
      'remote write failed',
    );

    expect(baseVfs.writeFile).toHaveBeenCalledWith('app-1', node.id, nextContent);
    expect(storedLink).toMatchObject({
      fileId: node.id,
      remoteId: 'remote-page-1',
      syncStatus: 'pending',
      lastSyncedDigest: createDraftDigest(node, previousContent),
    });
    await expect(adapter.listTree('app-1')).resolves.toEqual([{ ...node, syncStatus: 'pending' }]);

    await expect(adapter.writeFile('app-1', node.id, nextContent)).resolves.toBeUndefined();

    const draftWrites = client.request.mock.calls.filter(
      ([path, options]) => path === '/page/info/draft' && options?.method === 'PUT',
    );
    const draftCreates = client.request.mock.calls.filter(
      ([path, options]) => path === '/page/info/draft' && options?.method === 'POST',
    );
    expect(draftWrites).toHaveLength(2);
    expect(draftCreates).toHaveLength(0);
    expect(storedLink).toMatchObject({
      fileId: node.id,
      remoteId: 'remote-page-1',
      remoteExists: true,
      syncStatus: 'synced',
      lastSyncedDigest: createDraftDigest(node, nextContent),
      lastPublishedDigest: createDraftDigest(node, nextContent),
    });
    await expect(adapter.listTree('app-1')).resolves.toEqual([{ ...node, syncStatus: 'clean' }]);
  });

  it('updates the V1 manifest when moving a pre-existing pending remote file', async () => {
    const now = Date.now();
    const sourceDir: FSNodeMetadata = {
      id: 'source-dir',
      name: '源目录',
      type: 'directory',
      parentId: null,
      path: '/源目录',
      createdAt: now,
      updatedAt: now,
    };
    const targetDir: FSNodeMetadata = {
      ...sourceDir,
      id: 'target-dir',
      name: '目标目录',
      path: '/目标目录',
    };
    const pageNode = { ...createNode(), parentId: sourceDir.id, path: '/源目录/Page 1.page.json' };
    const { vfs, contents } = createStatefulBaseVfs([sourceDir, targetDir, pageNode]);
    contents.set(pageNode.id, createPageSchema('Page 1 updated'));
    let storedLink: LocodeDraftLink = {
      projectId: 'app-1',
      fileId: pageNode.id,
      fileType: 'page',
      remoteId: 'remote-page-1',
      remoteExists: true,
      syncStatus: 'pending',
      lastSyncedDigest: createDraftDigest(pageNode, createPageSchema('Page 1')),
    };
    loadLocodeDraftLinkMock.mockImplementation(async () => storedLink);
    listLocodeDraftLinksMock.mockImplementation(async () => [storedLink]);
    saveLocodeDraftLinkMock.mockImplementation(async (...args: unknown[]) => {
      storedLink = args[0] as LocodeDraftLink;
    });
    const request = createSharedFileTreeRequest({
      version: 1,
      applicationId: 'app-1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: sourceDir.id,
          type: 'directory',
          name: sourceDir.name,
          parentId: null,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: pageNode.id,
          type: 'file',
          fileType: 'page',
          name: pageNode.name,
          parentId: sourceDir.id,
          remoteId: storedLink.remoteId,
          remoteModuleId: 'app-1_files',
          createdAt: pageNode.createdAt,
          updatedAt: pageNode.updatedAt,
        },
      ],
      tombstones: [],
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: 'app-1',
      baseVfs: vfs,
      client: { request } as never,
    });

    await adapter.move('app-1', pageNode.id, targetDir.id);

    const manifest = getLastTableDesignPutFileTree(request);
    expect(manifest?.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: pageNode.id, parentId: targetDir.id }),
      ]),
    );
    expect(storedLink).toMatchObject({
      remoteId: 'remote-page-1',
      remoteExists: true,
      syncStatus: 'pending',
    });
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
    expect(client.request).toHaveBeenNthCalledWith(1, '/dde/info/draft/remote-api-1');
    expect(client.request).toHaveBeenNthCalledWith(
      2,
      '/dde/info/draft',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          optApiId: 'remote-api-1',
          optName: 'API 1 renamed',
        }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(3, '/dde/info/publish/remote-api-1', {
      method: 'POST',
    });
  });

  it('syncs backend-ready gateway payloads including dataOptDescJson, schemaProps, and extProps', async () => {
    const node = createApiNode();
    const baseVfs = createBaseVfs(node);
    const client = {
      request: vi.fn(async (path: string) => {
        if (path === '/dde/info/draft/remote-api-1') {
          return {
            optApiId: 'remote-api-1',
            extProps: {
              customFlag: true,
              swagger: {
                openapi: '3.0.3',
                spec: {
                  openapi: '3.0.3',
                  info: { title: '旧文档', version: '1.0.0' },
                  paths: {},
                },
              },
            },
          };
        }
        return { optApiId: 'remote-api-1' };
      }),
    };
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

    expect(client.request).toHaveBeenNthCalledWith(1, '/dde/info/draft/remote-api-1');
    expect(client.request).toHaveBeenNthCalledWith(
      2,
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
            customFlag: true,
            swagger: expect.objectContaining({
              openapi: '3.0.3',
            }),
            params: {
              pageNo: 1,
            },
          }),
        }),
      }),
    );
    expect(client.request).toHaveBeenNthCalledWith(3, '/dde/info/publish/remote-api-1', {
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

  it('preserves backend gateway tests when saving api content without a tests field', async () => {
    const node = createApiNode();
    const baseVfs = createBaseVfs(node);
    const content = createGatewaySchema('API 1');
    const backendTests = [{ caseId: 'case-api-1', name: '接口用例' }];
    const client = {
      request: vi.fn(async (path: string) => {
        if (path === '/dde/info/draft/remote-api-1') {
          return {
            optApiId: 'remote-api-1',
            schemaProps: {
              gatewayEditorDocument: {
                type: 'api-gateway',
                tests: backendTests,
              },
            },
          };
        }
        return { optApiId: 'remote-api-1' };
      }),
    };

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
      2,
      '/dde/info/draft',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          schemaProps: expect.objectContaining({
            gatewayEditorDocument: expect.objectContaining({
              tests: backendTests,
            }),
          }),
        }),
      }),
    );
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
