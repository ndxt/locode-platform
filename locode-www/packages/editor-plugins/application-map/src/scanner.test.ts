import { describe, expect, it, vi } from 'vitest';
import { validateApplicationMapGraph } from '@shenbi/application-map';
import type { PluginContext, PluginFileSystemService } from '@shenbi/editor-plugin-api';
import { scanApplicationMap } from './scanner';

function createContext(files: Record<string, Record<string, unknown> | string>): PluginContext {
  const filesystem: PluginFileSystemService = {
    listTree: async () => [
      {
        id: 'business',
        name: '事项管理',
        type: 'directory',
        path: '/事项管理',
        children: [
          {
            id: 'p1',
            name: '事项列表',
            type: 'file',
            fileType: 'page',
            path: '/事项管理/事项列表.page.json',
          },
          {
            id: 'p2',
            name: '事项详情',
            type: 'file',
            fileType: 'page',
            path: '/事项管理/事项详情.page.json',
          },
          {
            id: 'api1',
            name: '事项保存',
            type: 'file',
            fileType: 'api',
            path: '/事项管理/事项保存.api.json',
          },
          {
            id: 'orphan',
            name: '未挂接页面',
            type: 'file',
            fileType: 'react-page',
            path: '/事项管理/未挂接页面.page.tsx',
          },
        ],
      },
    ],
    readFile: async (fileId) => files[fileId] ?? {},
    createFile: vi.fn(async () => 'created'),
    writeFile: vi.fn(async () => undefined),
    deleteFile: vi.fn(async () => undefined),
  };
  return {
    filesystem,
    backend: {
      applicationId: 'app1',
      request: vi.fn(async (path: string) => {
        if (path.includes('/app/module/list/')) {
          return {
            objList: [
              { moduleId: 'menu-root', moduleName: '事项管理' },
              {
                moduleId: 'menu-list',
                preModuleId: 'menu-root',
                moduleName: '事项列表',
                pageCode: 'p1',
              },
              {
                moduleId: 'menu-reuse',
                preModuleId: 'menu-root',
                moduleName: '待办事项',
                pageCode: 'p1',
              },
            ],
          };
        }
        return {};
      }),
    },
  };
}

describe('scanApplicationMap', () => {
  it('把考勤申请列表归纳为四个页面级功能点，并将弹窗与内部表单合成界面', async () => {
    const context = createContext({
      p1: {
        id: 'p1',
        name: '考勤申请列表',
        methods: {
          queryApplications: { actions: [{ type: 'callGateway', gatewayFileId: 'api1' }] },
        },
        lifecycle: { onMount: { type: 'callMethod', name: 'queryApplications' } },
        body: [
          {
            id: 'searchForm',
            component: 'Form',
            props: { title: '查询表单' },
            children: {
              id: 'queryButton',
              component: 'Button',
              props: { title: '查询' },
              events: { onClick: { type: 'callMethod', name: 'queryApplications' } },
            },
          },
          {
            id: 'applicationTable',
            component: 'Table',
            props: { title: '考勤申请列表' },
            events: { onChange: { type: 'callMethod', name: 'queryApplications' } },
            children: [
              {
                id: 'add',
                component: 'Button',
                props: { title: '新增申请' },
                events: { onClick: { type: 'modal', id: 'createDialog' } },
              },
              {
                id: 'detail',
                component: 'Button',
                props: { title: '查看申请详情' },
                events: { onClick: { type: 'drawer', id: 'detailDrawer' } },
              },
            ],
          },
        ],
        dialogs: [
          {
            id: 'createDialog',
            component: 'Modal',
            props: { title: '新增考勤申请' },
            children: { id: 'createForm', component: 'Form', props: { title: '申请表单' } },
            events: {
              onOk: { type: 'callGateway', gatewayFileId: 'api1' },
              onCancel: { type: 'setState', key: 'visible', value: false },
            },
          },
          {
            id: 'detailDrawer',
            component: 'Drawer',
            props: { title: '考勤申请详情' },
            children: { id: 'details', component: 'Descriptions', props: { title: '申请详情' } },
          },
        ],
      },
      p2: {},
      api1: {
        id: 'api1',
        name: '考勤申请查询',
        method: 'GET',
        routeUrl: '/attendance/applications',
      },
      orphan: '',
    });

    const graph = await scanApplicationMap(context, { applicationId: 'app1', layout: false });
    const page = graph.nodes.find(
      (node) => node.kind === 'surface' && node.binding?.refId === 'p1',
    );
    expect(page?.kind === 'surface' ? page.features.map((feature) => feature.title) : []).toEqual([
      '收集查询条件',
      '查询数据',
      '新增申请',
      '展示申请详情',
    ]);
    expect(graph.nodes.some((node) => ['module', 'api', 'interaction'].includes(node.kind))).toBe(
      false,
    );
    const modalEdge = graph.edges.find(
      (edge) =>
        edge.relation === 'opens' &&
        graph.nodes.some(
          (node) =>
            node.id === edge.target && node.kind === 'surface' && node.surfaceKind === 'modal',
        ),
    );
    const modal = graph.nodes.find((node) => node.id === modalEdge?.target);
    expect(modalEdge?.label).toBe('新增申请');
    expect(modal?.kind === 'surface' ? modal.observed?.components : []).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'form' })]),
    );
    expect(modal?.kind === 'surface' ? modal.features.map((feature) => feature.title) : []).toEqual(
      expect.arrayContaining(['填写申请', '新增考勤申请', '关闭界面']),
    );
    expect(modal?.kind === 'surface' ? modal.observed?.metadata?.inferredPageType : undefined).toBe(
      'form',
    );
    expect(graph.implementationResources).toHaveLength(1);
    expect(validateApplicationMapGraph(graph)).toMatchObject({ ok: true, issues: [] });
  });

  it('scans pages as surfaces, folds components into summaries, and records actions as feature points', async () => {
    const context = createContext({
      p1: {
        id: 'p1',
        name: '事项列表',
        body: {
          id: 'table1',
          component: 'Table',
          props: {
            title: '事项数据列表',
            columns: [
              { title: '事项名称', dataIndex: 'itemName' },
              { title: '状态', dataIndex: 'status' },
            ],
          },
          children: [
            {
              id: 'nested-detail',
              component: 'Model',
              props: { title: '嵌套详情', fileId: 'p2' },
            },
            {
              id: 'operate',
              component: 'Button',
              events: {
                onClick: {
                  type: 'confirm',
                  title: '确认保存',
                  onOk: [
                    { type: 'callGateway', gatewayFileId: 'api1' },
                    { type: 'navigate', to: { pageId: 'p2' } },
                  ],
                  onCancel: { type: 'navigate', to: '{{ dynamicPage }}' },
                },
                onEdit: { type: 'modal', id: 'editModal' },
                onOpen: { type: 'drawer', id: 'detailDrawer' },
                onDynamicApi: { type: 'callGateway', gatewayFileId: '{{state.gatewayFileId}}' },
              },
            },
            {
              id: 'status-chart',
              component: 'Chart.Pie',
              props: { title: '事项状态分布' },
            },
          ],
        },
        dialogs: [
          {
            id: 'editModal',
            component: 'Modal',
            props: { title: '编辑事项' },
            children: {
              id: 'editForm',
              component: 'Form',
              children: {
                component: 'Form.Item',
                props: { name: 'itemName', label: '事项名称', required: true },
              },
            },
          },
          {
            id: 'detailDrawer',
            component: 'Drawer',
            props: { title: '事项详情' },
            children: { id: 'desc', component: 'Descriptions', props: { title: '基本信息' } },
          },
        ],
      },
      p2: {
        id: 'p2',
        name: '事项详情',
        body: { id: 'back-reference', component: 'Model', props: { fileId: 'p1' } },
      },
      api1: { id: 'api1', name: '保存事项', method: 'POST', routeUrl: '/item/save' },
      orphan: 'export default function Orphan() { return null }',
    });

    const graph = await scanApplicationMap(context, {
      applicationId: 'app1',
      applicationName: '待办事项管理系统',
    });

    expect(graph.nodes.filter((node) => node.kind === 'application')).toHaveLength(1);
    expect(graph.nodes.filter((node) => node.kind === 'entry')).toHaveLength(1);
    const menuTrees = graph.nodes.filter((node) => node.kind === 'menu');
    expect(menuTrees).toHaveLength(1);
    expect(menuTrees[0]?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'menu-root', title: '事项管理' }),
        expect.objectContaining({ id: 'menu-list', parentItemId: 'menu-root' }),
        expect.objectContaining({ id: 'menu-reuse', parentItemId: 'menu-root' }),
      ]),
    );
    expect(
      graph.edges.filter((edge) => edge.source === menuTrees[0]?.id && edge.relation === 'routes'),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sourceMenuItemId: 'menu-list' }),
        expect.objectContaining({ sourceMenuItemId: 'menu-reuse' }),
      ]),
    );
    const surfaces = graph.nodes.filter((node) => node.kind === 'surface');
    expect(surfaces.filter((node) => node.surfaceKind === 'page')).toHaveLength(2);
    expect(surfaces.filter((node) => node.surfaceKind === 'modal')).toHaveLength(1);
    expect(surfaces.filter((node) => node.surfaceKind === 'drawer')).toHaveLength(1);
    expect(
      graph.nodes.every((node) => ['application', 'entry', 'menu', 'surface'].includes(node.kind)),
    ).toBe(true);
    const listSurface = surfaces.find((node) => node.binding?.refId === 'p1');
    expect(
      listSurface,
      JSON.stringify(
        surfaces.map((node) => ({
          title: node.title,
          binding: node.binding,
          observed: Boolean(node.observed),
        })),
      ),
    ).toBeDefined();
    expect(listSurface?.observed?.components).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'table', label: '事项数据列表' }),
        expect.objectContaining({ kind: 'chart', label: '事项状态分布' }),
        expect.objectContaining({ kind: 'embedded-page', label: '嵌套页面' }),
      ]),
    );
    expect(listSurface?.observed?.metadata?.inferredPageType).toBe('list');
    expect(
      listSurface?.features.some((feature) =>
        feature.observed?.evidence?.some((item) => item.role === 'api'),
      ),
    ).toBe(true);
    const api = graph.implementationResources[0];
    expect(graph.implementationResources).toHaveLength(1);
    expect(api?.contract).toEqual({ method: 'POST', path: '/item/save' });
    expect(graph.edges.some((edge) => edge.relation === 'navigates')).toBe(true);
    expect(graph.edges.filter((edge) => edge.relation === 'opens').length).toBeGreaterThanOrEqual(
      2,
    );
    expect(graph.edges.every((edge) => edge.presentation === undefined)).toBe(true);
    expect(graph.edges.filter((edge) => edge.sourceFeatureId)).not.toHaveLength(0);
    expect(graph.diagnostics.some((item) => item.code === 'MAP_DYNAMIC_NAVIGATION_REFERENCE')).toBe(
      true,
    );
    expect(graph.diagnostics.some((item) => item.code === 'MAP_DYNAMIC_API_REFERENCE')).toBe(true);
    expect(graph.unlinkedResources).toEqual([
      expect.objectContaining({ id: 'orphan', type: 'react-page' }),
    ]);
    expect(validateApplicationMapGraph(graph)).toMatchObject({ ok: true, issues: [] });
  });

  it('把弹框内嵌页面内容合入复合界面且不创建重复页面节点', async () => {
    const context = createContext({
      p1: {
        id: 'p1',
        name: '会议列表',
        body: {
          id: 'open-detail',
          component: 'Button',
          props: { title: '查看会议详情' },
          events: { onClick: { type: 'drawer', id: 'meeting-detail' } },
        },
        dialogs: [
          {
            id: 'meeting-detail',
            component: 'Drawer',
            props: { title: '会议详情' },
            children: {
              id: 'detail-model',
              component: 'Model',
              props: { fileId: 'p2' },
            },
          },
        ],
      },
      p2: {
        id: 'p2',
        name: '会议详情内页',
        body: {
          id: 'meeting-descriptions',
          component: 'Descriptions',
          props: { title: '会议基本信息' },
        },
      },
      api1: {},
      orphan: '',
    });

    const graph = await scanApplicationMap(context, { applicationId: 'app1', layout: false });
    const drawer = graph.nodes.find(
      (node) => node.kind === 'surface' && node.surfaceKind === 'drawer',
    );

    expect(drawer?.kind === 'surface' ? drawer.observed?.components : []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'embedded-page' }),
        expect.objectContaining({ kind: 'details', label: '会议基本信息' }),
      ]),
    );
    expect(
      graph.nodes.some(
        (node) =>
          node.kind === 'surface' && node.binding?.type === 'file' && node.binding.refId === 'p2',
      ),
    ).toBe(false);
    expect(validateApplicationMapGraph(graph)).toMatchObject({ ok: true, issues: [] });
  });

  it('records malformed page reads as diagnostics instead of aborting the scan', async () => {
    const context = createContext({ p1: '{broken', p2: {}, api1: {}, orphan: '' });
    const graph = await scanApplicationMap(context, { applicationId: 'app1' });
    expect(graph.diagnostics.some((item) => item.code === 'MAP_PAGE_READ_FAILED')).toBe(true);
    expect(graph.nodes.some((node) => node.binding?.refId === 'p1')).toBe(true);
    expect(validateApplicationMapGraph(graph)).toMatchObject({ ok: true, issues: [] });
  });

  it('can return the scanned graph without running synchronous Dagre layout', async () => {
    const context = createContext({ p1: {}, p2: {}, api1: {}, orphan: '' });
    const graph = await scanApplicationMap(context, {
      applicationId: 'app1',
      layout: false,
    });

    expect(graph.nodes.length).toBeGreaterThan(0);
    expect(graph.nodes.every((node) => node.position.x === 0 && node.position.y === 0)).toBe(true);
    expect(validateApplicationMapGraph(graph)).toMatchObject({ ok: true, issues: [] });
  });
});
