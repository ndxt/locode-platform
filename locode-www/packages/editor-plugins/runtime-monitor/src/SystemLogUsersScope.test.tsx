import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { getAdminPageModule } from '../../admin/src/admin-page-modules';
import { AdminSystemLogView } from '../../admin/src/components/AdminSystemLogView';
import type { AdminHostAction, AdminHostInvokeResult } from '../../admin/src/types';

vi.mock('@shenbi/editor-ui', () => ({
  ResizableSplitPane: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation(() => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});

afterEach(cleanup);

describe('system log user options tenant scope', () => {
  it('reloads user options for the actual tenant when the shared page remounts in another tenant', async () => {
    const firstInvoke = userAdapter('alice-a', 'Tenant A User');
    const secondInvoke = userAdapter('bob-b', 'Tenant B User');
    const firstContext: PluginContext = {
      backend: { applicationId: 'app-a', topUnit: 'system-log-users-tenant-a' },
    };
    const secondContext: PluginContext = {
      backend: { applicationId: 'app-b', topUnit: 'system-log-users-tenant-b' },
    };
    const { rerender } = render(view(firstContext, firstInvoke));

    fireEvent.mouseDown(screen.getAllByRole('combobox')[0]!);
    await screen.findByText('Tenant A User（alice-a）');
    expect(firstInvoke).toHaveBeenCalledWith('listUserOptions', {
      page: { pageNo: 1, pageSize: -1 },
    });

    rerender(view(secondContext, secondInvoke));
    fireEvent.mouseDown(screen.getAllByRole('combobox')[0]!);
    await screen.findByText('Tenant B User（bob-b）');
    expect(secondInvoke).toHaveBeenCalledWith('listUserOptions', {
      page: { pageNo: 1, pageSize: -1 },
    });
    await waitFor(() => expect(screen.queryByText('Tenant A User（alice-a）')).toBeNull());
    expect(firstInvoke.mock.calls.filter(([action]) => action === 'listUserOptions')).toHaveLength(
      1,
    );
    expect(secondInvoke.mock.calls.filter(([action]) => action === 'listUserOptions')).toHaveLength(
      1,
    );
  });
});

function userAdapter(userCode: string, userName: string) {
  return vi.fn(
    async (action: AdminHostAction): Promise<AdminHostInvokeResult> => ({
      ok: true,
      data:
        action === 'listUserOptions'
          ? { rows: [{ userCode, userName }], total: 1 }
          : { rows: [], total: 0 },
    }),
  );
}

function view(context: PluginContext, invoke: ReturnType<typeof userAdapter>) {
  return (
    <App>
      <AdminSystemLogView
        key={`${context.backend?.topUnit}:${context.backend?.applicationId}`}
        viewId="admin.system.log"
        pageModule={getAdminPageModule('admin.system.log')!}
        pluginContext={context}
        readOnly
        invokeHostAction={invoke}
      />
    </App>
  );
}
