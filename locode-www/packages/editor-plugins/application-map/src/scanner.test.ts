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
  it('scans recursive semantic blocks, interactions, cycles, navigation, APIs and unlinked files', async () => {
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
    expect(graph.nodes.filter((node) => node.kind === 'menu')).toHaveLength(3);
    expect(graph.nodes.filter((node) => node.kind === 'page')).toHaveLength(2);
    expect(
      graph.nodes.some((node) => node.kind === 'module' && node.title === '事项数据列表'),
    ).toBe(true);
    expect(
      graph.nodes.some((node) => node.kind === 'module' && node.title === '事项状态分布'),
    ).toBe(true);
    expect(
      graph.nodes.some((node) => node.kind === 'interaction' && node.interactionKind === 'modal'),
    ).toBe(true);
    expect(
      graph.nodes.some((node) => node.kind === 'interaction' && node.interactionKind === 'drawer'),
    ).toBe(true);
    expect(
      graph.nodes.some((node) => node.kind === 'interaction' && node.interactionKind === 'confirm'),
    ).toBe(true);
    const api = graph.nodes.find((node) => node.kind === 'api');
    expect(graph.nodes.filter((node) => node.kind === 'api')).toHaveLength(1);
    expect(api?.spec.api).toEqual({ method: 'POST', path: '/item/save' });
    expect(graph.edges.some((edge) => edge.relation === 'calls' && edge.target === api?.id)).toBe(
      true,
    );
    expect(graph.edges.some((edge) => edge.relation === 'navigates')).toBe(true);
    expect(graph.edges.filter((edge) => edge.relation === 'embeds')).toHaveLength(2);
    expect(graph.diagnostics.some((item) => item.code === 'MAP_DYNAMIC_NAVIGATION_REFERENCE')).toBe(
      true,
    );
    expect(graph.diagnostics.some((item) => item.code === 'MAP_DYNAMIC_API_REFERENCE')).toBe(true);
    expect(graph.unlinkedResources).toEqual([
      expect.objectContaining({ id: 'orphan', type: 'react-page' }),
    ]);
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
