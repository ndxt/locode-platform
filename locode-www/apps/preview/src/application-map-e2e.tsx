import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  cloneApplicationMapValue,
  createEmptyApplicationMapState,
  type ApplicationMapEdge,
  type ApplicationMapNode,
  type ApplicationMapState,
} from '../../../packages/application-map/src';
import type {
  PluginBackendRequestOptions,
  PluginContext,
  PluginFSTreeNode,
  WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import { ApplicationMapInspector } from '../../../packages/editor-plugins/application-map/src/ApplicationMapInspector';
import { ApplicationMapSidePanel } from '../../../packages/editor-plugins/application-map/src/ApplicationMapSidePanel';
import { ApplicationMapWorkspace } from '../../../packages/editor-plugins/application-map/src/ApplicationMapWorkspace';
import { APPLICATION_MAP_WORKBENCH_VIEW_ID } from '../../../packages/editor-plugins/application-map/src/constants';
import '../../../packages/editor-plugins/application-map/src/styles.css';
import '../../../packages/editor-ui/src/styles/editor-ui.css';
import './application-map-e2e.css';

const APPLICATION_ID = 'application-map-e2e';
const STORAGE_KEY = 'shenbi:e2e:application-map-server';
const performanceFixtureParameters = new URLSearchParams(window.location.search);
const performanceNodeCount = Math.max(
  0,
  Number.parseInt(performanceFixtureParameters.get('nodes') ?? '0', 10) || 0,
);
const performanceEdgeCount = Math.max(
  0,
  Number.parseInt(performanceFixtureParameters.get('edges') ?? '0', 10) || 0,
);
const isPerformanceFixture = performanceNodeCount > 0;

const FILE_TREE: PluginFSTreeNode[] = [
  {
    id: 'business',
    name: '业务页面',
    type: 'directory',
    path: '/业务页面',
    children: [
      {
        id: 'page-meeting-list',
        name: '会议列表',
        type: 'file',
        fileType: 'page',
        path: '/业务页面/会议列表.page.json',
      },
      {
        id: 'page-meeting-detail',
        name: '会议详情',
        type: 'file',
        fileType: 'page',
        path: '/业务页面/会议详情.page.json',
      },
      {
        id: 'page-bad-json',
        name: '损坏页面',
        type: 'file',
        fileType: 'page',
        path: '/业务页面/损坏页面.page.json',
      },
      {
        id: 'page-unlinked',
        name: '未挂接报表',
        type: 'file',
        fileType: 'page',
        path: '/业务页面/未挂接报表.page.json',
      },
      {
        id: 'page-react',
        name: 'React 专题页',
        type: 'file',
        fileType: 'react-page',
        path: '/业务页面/React专题页.page.tsx',
      },
      {
        id: 'api-meeting-save',
        name: '保存会议',
        type: 'file',
        fileType: 'api',
        path: '/业务页面/保存会议.api.json',
      },
    ],
  },
];

const FILE_CONTENTS: Record<string, Record<string, unknown> | string> = {
  'page-meeting-list': {
    id: 'page-meeting-list',
    name: '会议列表',
    body: {
      id: 'meeting-root',
      component: 'Container',
      children: [
        {
          id: 'meeting-table',
          component: 'Table',
          props: {
            title: '会议数据列表',
            columns: [
              { title: '会议主题', dataIndex: 'subject' },
              { title: '开始时间', dataIndex: 'startTime' },
              { title: '状态', dataIndex: 'status' },
            ],
          },
          events: {
            onRowDoubleClick: { type: 'modal', id: 'meeting-editor' },
          },
        },
        {
          id: 'open-drawer',
          component: 'Button',
          props: { text: '查看详情' },
          events: { onClick: { type: 'drawer', id: 'meeting-drawer' } },
        },
        {
          id: 'detail-model',
          component: 'Model',
          props: { title: '会议详情嵌套页', fileId: 'page-meeting-detail' },
        },
      ],
    },
    dialogs: [
      {
        id: 'meeting-editor',
        component: 'Modal',
        props: { title: '编辑会议' },
        children: {
          id: 'meeting-form',
          component: 'Form',
          props: { title: '会议表单' },
          children: [
            {
              id: 'subject-item',
              component: 'Form.Item',
              props: { name: 'subject', label: '会议主题', required: true },
            },
            {
              id: 'start-time-item',
              component: 'Form.Item',
              props: { name: 'startTime', label: '开始时间', required: true },
            },
          ],
        },
        events: {
          onOk: {
            type: 'confirm',
            title: '确认保存会议',
            content: '保存后将通知参会人',
            onOk: { type: 'callGateway', gatewayFileId: 'api-meeting-save' },
          },
        },
      },
      {
        id: 'meeting-drawer',
        component: 'Drawer',
        props: { title: '会议详情抽屉' },
        children: {
          id: 'meeting-descriptions',
          component: 'Descriptions',
          props: { title: '会议详情信息' },
        },
      },
    ],
    methods: {
      openDetail: { type: 'navigate', to: 'page-meeting-detail' },
      dynamicNavigation: { type: 'navigate', to: '{{ state.targetPage }}' },
    },
  },
  'page-meeting-detail': {
    id: 'page-meeting-detail',
    name: '会议详情',
    body: {
      id: 'detail-root',
      component: 'Container',
      children: [
        {
          id: 'detail-descriptions',
          component: 'Descriptions',
          props: { title: '会议详情信息' },
        },
        {
          id: 'list-model',
          component: 'Model',
          props: { title: '返回会议列表', fileId: 'page-meeting-list' },
        },
      ],
    },
  },
  'page-bad-json': '{ invalid-json',
  'page-unlinked': {
    id: 'page-unlinked',
    name: '未挂接报表',
    body: { id: 'chart', component: 'Chart', props: { title: '会议统计' } },
  },
  'page-react': 'export default function TopicPage() { return <main>Topic</main>; }',
  'api-meeting-save': {
    id: 'api-meeting-save',
    name: '保存会议接口',
    httpMethod: 'POST',
    routeUrl: '/meeting/save',
  },
};

const MENU_TREE = [
  { moduleId: 'menu-meeting', moduleName: '会议管理' },
  {
    moduleId: 'menu-meeting-list',
    preModuleId: 'menu-meeting',
    moduleName: '会议列表',
    pageCode: 'page-meeting-list',
  },
  {
    moduleId: 'menu-meeting-shortcut',
    preModuleId: 'menu-meeting',
    moduleName: '会议快捷入口',
    pageCode: 'page-meeting-list',
  },
  {
    moduleId: 'menu-meeting-detail',
    preModuleId: 'menu-meeting',
    moduleName: '会议详情',
    pageCode: 'page-meeting-detail',
  },
  {
    moduleId: 'menu-bad-page',
    preModuleId: 'menu-meeting',
    moduleName: '损坏页面入口',
    pageCode: 'page-bad-json',
  },
];

function createServerState(): ApplicationMapState {
  if (isPerformanceFixture) {
    return createPerformanceServerState(performanceNodeCount, performanceEdgeCount);
  }
  return createEmptyApplicationMapState(APPLICATION_ID, '会议管理 · 应用地图');
}

function readServerState(): ApplicationMapState {
  // Performance runs must never hydrate a graph left by the functional E2E
  // fixture. Besides making the requested node/edge counts inaccurate, a
  // persisted small graph could make the large-graph assertions pass without
  // exercising the intended workload.
  if (isPerformanceFixture) {
    return createPerformanceServerState(performanceNodeCount, performanceEdgeCount);
  }
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return createServerState();
  try {
    return JSON.parse(raw) as ApplicationMapState;
  } catch {
    return createServerState();
  }
}

let serverState = readServerState();

function persistServerState(): void {
  // A 30k/60k graph intentionally exceeds common localStorage quotas. The
  // performance fixture keeps its mock server in memory for the current page.
  if (isPerformanceFixture) return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(serverState));
}

function createPerformanceServerState(nodeCount: number, edgeCount: number): ApplicationMapState {
  const state = createEmptyApplicationMapState(
    APPLICATION_ID,
    `性能基准 · ${nodeCount.toLocaleString()} 节点 / ${edgeCount.toLocaleString()} 连线`,
  );
  const columns = Math.max(1, Math.ceil(Math.sqrt(nodeCount)));
  const nodes: ApplicationMapNode[] = Array.from({ length: nodeCount }, (_, index) => ({
    id: `perf-node-${index}`,
    kind: 'surface',
    surfaceKind: 'page',
    title: `性能节点 ${index}`,
    descriptionMarkdown: '',
    position: {
      // Keep perf-node-0 clear of the React Flow chrome so the benchmark can
      // always drive a real, visible node without fitting the complete graph.
      x: 80 + (index % columns) * 360,
      y: 80 + Math.floor(index / columns) * 180,
    },
    features:
      index === 0
        ? [
            {
              id: 'perf-feature-0',
              title: '查询数据',
              descriptionMarkdown: '点击查询后调用性能测试接口，并由当前页面展示结果。',
              origin: 'scan',
              observed: {
                fingerprint: 'perf-feature-0',
                scannedAt: '2026-09-02T00:00:00.000Z',
                evidence: [
                  {
                    id: 'perf-evidence-api-0',
                    role: 'api',
                    sourceKey: 'api:perf-api-0',
                    refId: 'perf-api-0',
                    label: '性能测试接口',
                  },
                ],
              },
              syncStatus: 'in-sync',
            },
          ]
        : [],
    syncStatus: 'in-sync',
  }));
  const edges: ApplicationMapEdge[] = Array.from({ length: edgeCount }, (_, index) => {
    // Deliberately make the first visible node a maximum-fan-out hub. The
    // browser benchmark therefore covers both the drag hot path and pointer-up
    // index adoption at the requested 20k/60k cable scale.
    const targetIndex = (index % Math.max(1, nodeCount - 1)) + (nodeCount > 1 ? 1 : 0);
    return {
      id: `perf-edge-${index}`,
      source: 'perf-node-0',
      target: `perf-node-${targetIndex}`,
      sourceFeatureId: 'perf-feature-0',
      relation: 'navigates',
      origin: 'scan',
      syncStatus: 'in-sync',
    };
  });
  state.draft = {
    ...state.draft,
    name: `性能基准 · ${nodeCount.toLocaleString()} 节点 / ${edgeCount.toLocaleString()} 连线`,
    nodes,
    edges,
    implementationResources: [
      {
        id: 'perf-api-0',
        kind: 'api',
        title: '性能测试接口',
        binding: {
          type: 'file',
          refId: 'perf-api-0',
          sourceKey: 'file:perf-api-0',
          fileId: 'perf-api-0',
        },
        contract: { method: 'GET', path: '/performance/items' },
        syncStatus: 'in-sync',
      },
    ],
  };
  return state;
}

function conflictError(): Error & { status: number } {
  const error = new Error('APPLICATION_MAP_REVISION_CONFLICT') as Error & { status: number };
  error.status = 409;
  return error;
}

async function backendRequest<T>(
  path: string,
  options: PluginBackendRequestOptions = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  if (path === `/app/module/list/${APPLICATION_ID}`) {
    return cloneApplicationMapValue(MENU_TREE) as T;
  }
  if (path === `/app/module/applicationMap/${APPLICATION_ID}` && method === 'GET') {
    return cloneApplicationMapValue(serverState) as T;
  }
  if (path === `/app/module/applicationMap/${APPLICATION_ID}` && method === 'PUT') {
    const request = options.body as {
      expectedRevision?: number;
      draft?: ApplicationMapState['draft'];
    };
    if (request.expectedRevision !== serverState.revision || !request.draft) {
      throw conflictError();
    }
    serverState = {
      ...serverState,
      revision: serverState.revision + 1,
      draft: cloneApplicationMapValue(request.draft),
      updatedAt: new Date().toISOString(),
      updatedBy: 'e2e-user',
    };
    persistServerState();
    return cloneApplicationMapValue(serverState) as T;
  }
  if (path === `/app/module/applicationMap/${APPLICATION_ID}/baseline` && method === 'POST') {
    const request = options.body as { expectedRevision?: number };
    if (request.expectedRevision !== serverState.revision) throw conflictError();
    serverState = {
      ...serverState,
      revision: serverState.revision + 1,
      baseline: {
        version: (serverState.baseline?.version ?? 0) + 1,
        confirmedAt: new Date().toISOString(),
        confirmedBy: 'e2e-user',
        graph: cloneApplicationMapValue(serverState.draft),
      },
      updatedAt: new Date().toISOString(),
      updatedBy: 'e2e-user',
    };
    persistServerState();
    return cloneApplicationMapValue(serverState) as T;
  }
  throw new Error(`未模拟的后端请求：${method} ${path}`);
}

function createRemoteNode(index: number): ApplicationMapNode {
  return {
    id: `mcp-remote-page-${index}`,
    kind: 'surface',
    surfaceKind: 'page',
    title: `MCP 远程页面 ${index}`,
    descriptionMarkdown: '由 MCP stage/commit 提交的远程规划页面。',
    position: { x: 720, y: 120 + index * 80 },
    features: [],
    syncStatus: 'planned',
  };
}

function simulateMcpUpdate(): void {
  const index =
    serverState.draft.nodes.filter((node) => node.id.startsWith('mcp-remote-page-')).length + 1;
  serverState = {
    ...serverState,
    revision: serverState.revision + 1,
    draft: {
      ...cloneApplicationMapValue(serverState.draft),
      nodes: [...cloneApplicationMapValue(serverState.draft.nodes), createRemoteNode(index)],
    },
    updatedAt: new Date().toISOString(),
    updatedBy: 'locode-mcp',
  };
  persistServerState();
  window.dispatchEvent(
    new CustomEvent('application-map-updated', {
      detail: { applicationId: APPLICATION_ID, revision: serverState.revision },
    }),
  );
}

const pluginContext: PluginContext = {
  backend: {
    applicationId: APPLICATION_ID,
    topUnit: 'e2e-unit',
    userCode: 'e2e-user',
    request: backendRequest,
  },
  filesystem: {
    listTree: async () => cloneApplicationMapValue(FILE_TREE),
    readFile: async (fileId) => {
      const content = FILE_CONTENTS[fileId];
      if (content === undefined) throw new Error(`文件不存在：${fileId}`);
      return cloneApplicationMapValue(content);
    },
    createFile: async () => {
      throw new Error('E2E 文件系统为只读');
    },
    writeFile: async () => {
      throw new Error('E2E 文件系统为只读');
    },
    deleteFile: async () => {
      throw new Error('E2E 文件系统为只读');
    },
  },
  commands: {
    execute: async (commandId) => ({ commandId, opened: true }),
  },
  dialogs: {
    confirm: async () => true,
    prompt: async (_message, defaultValue) => defaultValue ?? null,
  },
  notifications: {
    info: (message) =>
      window.dispatchEvent(new CustomEvent('e2e-notification', { detail: message })),
    success: (message) =>
      window.dispatchEvent(new CustomEvent('e2e-notification', { detail: message })),
    warning: (message) =>
      window.dispatchEvent(new CustomEvent('e2e-notification', { detail: message })),
    error: (message) =>
      window.dispatchEvent(new CustomEvent('e2e-notification', { detail: message })),
  },
};

const workbenchTab: WorkbenchViewRenderContext = {
  fileId: 'application-map-e2e-view',
  fileName: '应用网站地图',
  viewId: APPLICATION_MAP_WORKBENCH_VIEW_ID,
  requestInspectorTab: () => undefined,
  onCanvasRuntimeReady: () => undefined,
};

function ApplicationMapE2E() {
  const [notification, setNotification] = useState('浏览器验收夹具已就绪');
  const context = useMemo(() => pluginContext, []);

  useEffect(() => {
    const listener = (event: Event) => {
      setNotification(String((event as CustomEvent<unknown>).detail ?? ''));
    };
    window.addEventListener('e2e-notification', listener);
    return () => window.removeEventListener('e2e-notification', listener);
  }, []);

  return (
    <div
      className="application-map-e2e theme-light"
      data-performance-edge-count={
        isPerformanceFixture ? serverState.draft.edges.length : undefined
      }
      data-performance-node-count={
        isPerformanceFixture ? serverState.draft.nodes.length : undefined
      }
    >
      <header className="application-map-e2e__controls">
        <h1>应用网站地图浏览器验收</h1>
        <span role="status">{notification}</span>
        <button type="button" onClick={simulateMcpUpdate}>
          模拟 MCP 远程更新
        </button>
      </header>
      <div className="application-map-e2e__body">
        <aside className="application-map-e2e__sidebar">
          <ApplicationMapSidePanel />
        </aside>
        <main className="application-map-e2e__workspace">
          <ApplicationMapWorkspace
            pluginContext={context}
            tab={workbenchTab}
            applicationName="会议管理"
          />
        </main>
        <aside className="application-map-e2e__inspector">
          <ApplicationMapInspector />
        </aside>
      </div>
    </div>
  );
}

const container = document.getElementById('root');
if (!container) throw new Error('Root element not found');
const fixture = <ApplicationMapE2E />;
// Vite serves E2E in development mode, where StrictMode intentionally mounts
// effects twice. Preserve that guard for functional coverage, but do not turn
// one 30k/60k performance load into two runtime/index builds.
createRoot(container).render(isPerformanceFixture ? fixture : <StrictMode>{fixture}</StrictMode>);
