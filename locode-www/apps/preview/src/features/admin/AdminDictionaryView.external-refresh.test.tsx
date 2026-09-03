import { App as AntdApp } from 'antd';
import { render, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getAdminPageModule } from '@shenbi/editor-plugin-admin';
import type { AdminHostAction } from '@shenbi/editor-plugin-admin';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { AdminDictionaryView } from '../../../../../packages/editor-plugins/admin/src/components/AdminDictionaryView';

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  globalThis.ResizeObserver = ResizeObserverMock;
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

describe('AdminDictionaryView external refresh', () => {
  it('refreshes the focused catalog list and detail exactly once per refresh key', async () => {
    const invokeHostAction = vi.fn(
      async (action: AdminHostAction, _params?: Record<string, unknown>) => {
        if (action === 'list') {
          return {
            ok: true as const,
            data: {
              rows: [
                {
                  catalogCode: 'ATT_APPLY_TYPE',
                  catalogName: '申请类别',
                  catalogType: 'L',
                  catalogStyle: 'D',
                },
                {
                  catalogCode: 'ATT_OVERTIME_CATEGORY',
                  catalogName: '加班类别',
                  catalogType: 'L',
                  catalogStyle: 'D',
                },
              ],
              total: 2,
            },
          };
        }
        if (action === 'detail') {
          return {
            ok: true as const,
            data: {
              catalogCode: 'ATT_APPLY_TYPE',
              catalogName: '申请类别',
              catalogType: 'L',
              catalogStyle: 'D',
              dataDictionaries: [{ dataCode: 'J', dataValue: '加班', dataOrder: 1 }],
            },
          };
        }
        return { ok: true as const, data: {} };
      },
    );
    const pageModule = getAdminPageModule('admin.resource.dictionary');
    expect(pageModule).toBeDefined();
    const pluginContext = {} as PluginContext;

    const view = render(
      <AntdApp>
        <AdminDictionaryView
          viewId="admin.resource.dictionary"
          pageModule={pageModule!}
          pluginContext={pluginContext}
          runtimeContext={{ tenantRole: 'tenantAdmin' }}
          refreshKey={1}
          focusCatalogCode="ATT_APPLY_TYPE"
          invokeHostAction={invokeHostAction}
        />
      </AntdApp>,
    );

    await waitFor(() => {
      expect(invokeHostAction.mock.calls.filter(([action]) => action === 'list')).toHaveLength(1);
      expect(invokeHostAction.mock.calls.filter(([action]) => action === 'detail')).toHaveLength(1);
    });
    expect(invokeHostAction).toHaveBeenCalledWith('list', expect.objectContaining({ query: {} }));
    expect(document.querySelectorAll('.admin-table-tree-block__indent')).toHaveLength(0);

    view.rerender(
      <AntdApp>
        <AdminDictionaryView
          viewId="admin.resource.dictionary"
          pageModule={pageModule!}
          pluginContext={pluginContext}
          runtimeContext={{ tenantRole: 'tenantAdmin' }}
          refreshKey={2}
          focusCatalogCode="ATT_OVERTIME_CATEGORY"
          invokeHostAction={invokeHostAction}
        />
      </AntdApp>,
    );

    await waitFor(() => {
      expect(invokeHostAction.mock.calls.filter(([action]) => action === 'list')).toHaveLength(2);
      expect(invokeHostAction.mock.calls.filter(([action]) => action === 'detail')).toHaveLength(2);
    });
    expect(
      invokeHostAction.mock.calls
        .filter(([action]) => action === 'detail')
        .map(([, params]) => (params as { rowId?: string }).rowId),
    ).toEqual(['ATT_APPLY_TYPE', 'ATT_APPLY_TYPE']);
  });

  it('renders tree dictionary details in depth-first order with visible indentation in both modes', async () => {
    const invokeHostAction = vi.fn(async (action: AdminHostAction) => {
      if (action === 'list') {
        return {
          ok: true as const,
          data: {
            rows: [
              {
                catalogCode: 'TREE_DICT',
                catalogName: '树形字典',
                catalogType: 'T',
                catalogStyle: 'D',
              },
            ],
            total: 1,
          },
        };
      }
      if (action === 'detail') {
        return {
          ok: true as const,
          data: {
            catalogCode: 'TREE_DICT',
            catalogName: '树形字典',
            catalogType: 'T',
            catalogStyle: 'D',
            dataDictionaries: [
              { dataCode: 'CHILD', dataValue: '子节点', parentCode: 'ROOT', dataOrder: 1 },
              {
                dataCode: 'GRANDCHILD',
                dataValue: '孙节点',
                parentCode: 'CHILD',
                dataOrder: 1,
              },
              { dataCode: 'ROOT', dataValue: '根节点', parentCode: '', dataOrder: 1 },
              { dataCode: 'SIBLING', dataValue: '同级节点', parentCode: 'ROOT', dataOrder: 2 },
              { dataCode: 'OTHER_ROOT', dataValue: '另一个根', parentCode: '', dataOrder: 2 },
            ],
          },
        };
      }
      return { ok: true as const, data: {} };
    });

    const pageModule = getAdminPageModule('admin.resource.dictionary');
    expect(pageModule).toBeDefined();

    const view = render(
      <AntdApp>
        <AdminDictionaryView
          viewId="admin.resource.dictionary"
          pageModule={pageModule!}
          pluginContext={{} as PluginContext}
          runtimeContext={{ tenantRole: 'orgAdmin' }}
          focusCatalogCode="TREE_DICT"
          invokeHostAction={invokeHostAction}
        />
      </AntdApp>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('根节点')).toHaveLength(1);
      expect(document.querySelectorAll('.admin-table-tree-block__row')).toHaveLength(5);
    });

    const rows = Array.from(document.querySelectorAll('.admin-table-tree-block__row'));
    expect(
      rows.map((row) => row.querySelector('.admin-table-tree-block__cell')?.textContent),
    ).toEqual(['根节点', '子节点', '孙节点', '同级节点', '另一个根']);
    expect(
      Array.from(document.querySelectorAll('.admin-table-tree-block__indent')).map((element) =>
        element.getAttribute('style'),
      ),
    ).toEqual([
      'padding-left: 0px;',
      'padding-left: 18px;',
      'padding-left: 36px;',
      'padding-left: 18px;',
      'padding-left: 0px;',
    ]);
    expect(document.querySelectorAll('.admin-table__drag-cell')).toHaveLength(0);

    view.rerender(
      <AntdApp>
        <AdminDictionaryView
          viewId="admin.resource.dictionary"
          pageModule={pageModule!}
          pluginContext={{} as PluginContext}
          runtimeContext={{ tenantRole: 'tenantAdmin' }}
          focusCatalogCode="TREE_DICT"
          invokeHostAction={invokeHostAction}
        />
      </AntdApp>,
    );

    await waitFor(() => {
      expect(
        document.querySelectorAll('.admin-table-tree-block__row .admin-table__drag-cell'),
      ).toHaveLength(5);
      expect(document.querySelectorAll('.admin-table-tree-block__indent')).toHaveLength(5);
    });
    expect(
      Array.from(document.querySelectorAll('.admin-table-tree-block__indent')).map((element) =>
        element.getAttribute('style'),
      ),
    ).toEqual([
      'padding-left: 0px;',
      'padding-left: 18px;',
      'padding-left: 36px;',
      'padding-left: 18px;',
      'padding-left: 0px;',
    ]);
  });
});
