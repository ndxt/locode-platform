import { App as AntdApp } from 'antd';
import { render, waitFor } from '@testing-library/react';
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
});
