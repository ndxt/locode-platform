import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import dayjs from 'dayjs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { getAdminPageModule } from '../../admin/src/admin-page-modules';
import type { AdminHostAction } from '../../admin/src/types';
import { AdminSystemLogView } from '../../admin/src/components/AdminSystemLogView';

vi.mock('@shenbi/editor-ui', () => ({
  ResizableSplitPane: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('../../admin/src/block/AdminUsersBlock', () => ({ AdminUsersBlock: () => null }));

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

const LOGS = [
  {
    logId: 'log-a',
    userName: 'Alice',
    optMethod: 'update-a',
    optTime: dayjs('2026-10-06 10:00:00').valueOf(),
    logLevel: '0',
  },
  {
    logId: 'log-b',
    userName: 'Bob',
    optMethod: 'update-b',
    optTime: '2026-10-06 11:00:00',
    logLevel: '1',
  },
];

describe('shared read-only system log view', () => {
  it('uses the supplied query adapter and hides batch deletion in application monitoring', async () => {
    const invoke = vi.fn(async (action: AdminHostAction) => ({
      ok: true,
      data: action === 'list' ? { rows: LOGS, total: 2 } : LOGS[0],
    }));
    render(
      <App>
        <AdminSystemLogView
          viewId="admin.system.log"
          pageModule={getAdminPageModule('admin.system.log')!}
          pluginContext={{}}
          readOnly
          invokeHostAction={invoke}
        />
      </App>,
    );
    await screen.findByText('update-a');
    expect(screen.getByText('2026-10-06 10:00:00')).toBeTruthy();
    expect(invoke).toHaveBeenCalledWith('list', {
      query: {},
      page: { pageNo: 1, pageSize: 20 },
    });
    expect(screen.queryByRole('button', { name: '批量删除日志' })).toBeNull();
    expect(screen.queryByText('删除')).toBeNull();
  });

  it('ignores stale details after selecting another log', async () => {
    let resolveFirst: (value: { ok: true; data: (typeof LOGS)[number] }) => void = () => {};
    const firstDetail = new Promise<{ ok: true; data: (typeof LOGS)[number] }>((resolve) => {
      resolveFirst = resolve;
    });
    const invoke = vi.fn(async (action: AdminHostAction, params?: Record<string, unknown>) => {
      if (action === 'list') return { ok: true, data: { rows: LOGS, total: 2 } };
      if (params?.logId === 'log-a') return firstDetail;
      return { ok: true, data: LOGS[1] };
    });
    const { container } = render(
      <App>
        <AdminSystemLogView
          viewId="admin.system.log"
          pageModule={getAdminPageModule('admin.system.log')!}
          pluginContext={{}}
          readOnly
          invokeHostAction={invoke}
        />
      </App>,
    );
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('detail', { logId: 'log-a' }));
    fireEvent.click(screen.getByText('update-b'));
    await waitFor(() =>
      expect(container.querySelector('.admin-detail-panel input')?.getAttribute('value')).toBe(
        'log-b',
      ),
    );
    await act(async () => {
      resolveFirst({ ok: true, data: LOGS[0]! });
      await firstDetail;
    });
    expect(container.querySelector('.admin-detail-panel input')?.getAttribute('value')).toBe(
      'log-b',
    );
  });

  it('reloads the original query after a different query fails and the user resets', async () => {
    const invoke = vi.fn(async (action: AdminHostAction, params?: Record<string, unknown>) => {
      if (action !== 'list') return { ok: true, data: LOGS[0] };
      const query = params?.query as Record<string, unknown>;
      return query.optMethod === 'B'
        ? { ok: false, reason: 'B查询失败' }
        : { ok: true, data: { rows: LOGS, total: 2 } };
    });
    render(
      <App>
        <AdminSystemLogView
          viewId="admin.system.log"
          pageModule={getAdminPageModule('admin.system.log')!}
          pluginContext={{}}
          readOnly
          invokeHostAction={invoke}
        />
      </App>,
    );
    await screen.findByText('update-a');
    fireEvent.change(screen.getByPlaceholderText('操作方法'), { target: { value: 'B' } });
    fireEvent.click(screen.getByRole('button', { name: '搜索' }));
    await screen.findByText('B查询失败');
    fireEvent.click(screen.getByRole('button', { name: '重置' }));
    await screen.findByText('update-a');
    expect(invoke.mock.calls.filter(([action]) => action === 'list')).toHaveLength(3);
  });

  it('does not let pending B replace the table after A is selected again', async () => {
    let resolveB: (value: unknown) => void = () => {};
    const pendingB = new Promise((resolve) => {
      resolveB = resolve;
    });
    const invoke = vi.fn(async (action: AdminHostAction, params?: Record<string, unknown>) => {
      if (action !== 'list') return { ok: true, data: LOGS[0] };
      const query = params?.query as Record<string, unknown>;
      return query.optMethod === 'B' ? pendingB : { ok: true, data: { rows: LOGS, total: 2 } };
    });
    render(
      <App>
        <AdminSystemLogView
          viewId="admin.system.log"
          pageModule={getAdminPageModule('admin.system.log')!}
          pluginContext={{}}
          readOnly
          invokeHostAction={invoke as never}
        />
      </App>,
    );
    await screen.findByText('update-a');
    fireEvent.change(screen.getByPlaceholderText('操作方法'), { target: { value: 'B' } });
    fireEvent.click(screen.getByRole('button', { name: '搜索' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        'list',
        expect.objectContaining({ query: { optMethod: 'B' } }),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: '重置' }));
    await waitFor(() =>
      expect(invoke.mock.calls.filter(([action]) => action === 'list')).toHaveLength(3),
    );
    await act(async () => {
      resolveB({
        ok: true,
        data: { rows: [{ ...LOGS[0], logId: 'stale-B', optMethod: 'stale-B' }], total: 1 },
      });
      await pendingB;
    });
    expect(screen.getByText('update-a')).toBeTruthy();
    expect(screen.queryByText('stale-B')).toBeNull();
  });
});
