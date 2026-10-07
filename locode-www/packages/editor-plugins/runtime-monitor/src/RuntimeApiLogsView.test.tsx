import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { ReactNode } from 'react';
import { RuntimeApiLogsView } from './RuntimeApiLogsView';
import { FileApiLogsView } from './FileApiLogsView';
import { changeLanguage } from '@shenbi/i18n/core';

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
afterEach(async () => {
  cleanup();
  await changeLanguage('zh-CN');
});

const LOGS = ['a', 'b'].map((suffix) => ({
  logId: `log-${suffix}`,
  optApiId: `api-${suffix}`,
  applicationId: 'current-app',
  topUnit: 'current-tenant',
  runBeginTime: '2026-10-06 10:00:00',
  runDuringTime: 1000,
  errorPieces: suffix === 'b' ? 1 : 0,
  successPieces: suffix === 'a' ? 1 : 0,
}));

function contextFor(request: ReturnType<typeof vi.fn>): PluginContext {
  return { backend: { applicationId: 'current-app', topUnit: 'current-tenant', request } };
}

describe('application API log history', () => {
  it.each([undefined, 'api-a'])(
    'shows backend query failure without an empty result for API scope %s',
    async (fixedOptApiId) => {
      const request = vi.fn(async () => ({
        code: 601,
        message: '查询ES失败:Connection is closed',
        data: null,
      }));
      const { container } = render(
        <RuntimeApiLogsView
          context={contextFor(request)}
          {...(fixedOptApiId ? { fixedOptApiId } : {})}
        />,
      );
      await screen.findByText('查询ES失败:Connection is closed');
      expect(
        container.querySelector('.runtime-api-logs')?.classList.contains('runtime-api-logs--file'),
      ).toBe(Boolean(fixedOptApiId));
      expect(screen.queryByText('暂无接口日志')).toBeNull();
      expect(container.querySelector('.runtime-api-logs__pagination')).toBeNull();
      expect(request).toHaveBeenCalledTimes(1);
      expect(request).toHaveBeenCalledWith('/dde/log', {
        query: expect.objectContaining({
          applicationId: 'current-app',
          topUnit: 'current-tenant',
          ...(fixedOptApiId ? { optApiId: fixedOptApiId } : {}),
        }),
      });
    },
  );
  it('uses the same backend history in a file console and keeps its API filter after resets', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/dde/log') return { objList: LOGS, pageDesc: { totalRows: 1 } };
      if (path.endsWith('/details')) return [{ stepNo: 1, logInfo: '当前接口真实执行信息' }];
      return LOGS.find((record) => path.endsWith(record.logId));
    });
    const context = {
      file: { id: 'local-editor-file', type: 'api', name: 'Current API' },
      environment: {
        pluginContext: {
          ...contextFor(request),
          filesystem: {
            queryFileOptions: () => [
              { rawValue: 'local-editor-file', remoteId: 'api-a', label: 'Current API' },
            ],
          } as PluginContext['filesystem'],
        },
      },
    };
    render(<FileApiLogsView context={context} />);
    await screen.findByText('当前接口真实执行信息');
    expect(screen.getByLabelText('接口 ID')).toHaveProperty('value', 'api-a');
    expect(screen.getByLabelText('接口 ID')).toHaveProperty('readOnly', true);
    expect(screen.queryByTitle('api-b')).toBeNull();
    expect(screen.queryByText('超时')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '失败' }));
    await waitFor(() =>
      expect(request).toHaveBeenLastCalledWith('/dde/log/log-a/details', undefined),
    );
    expect(request).toHaveBeenCalledWith('/dde/log', {
      query: expect.objectContaining({ optApiId: 'api-a', errorPieces_gt: 0 }),
    });
    fireEvent.click(screen.getByRole('button', { name: /重\s*置/ }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/dde/log', {
        query: {
          topUnit: 'current-tenant',
          applicationId: 'current-app',
          optApiId: 'api-a',
          pageNo: 1,
          pageSize: 20,
          orderBy: 'runBeginTime desc',
        },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '刷新' }));
    await waitFor(() => {
      expect(request.mock.calls.filter(([path]) => path === '/dde/log').length).toBe(4);
    });
    for (const [path, options] of request.mock.calls as [
      string,
      { query?: Record<string, unknown> }?,
    ][]) {
      if (path === '/dde/log') expect(options?.query?.optApiId).toBe('api-a');
    }
  });

  it.each([
    {},
    { runtimeId: 'api-a', status: 'missing' },
    { runtimeId: 'api-a', remoteId: 'api-b' },
  ])(
    'does not query all API logs when a file has no confirmed backend API identity: %j',
    (identity) => {
      const request = vi.fn();
      render(
        <FileApiLogsView
          context={{
            file: { id: 'local-only-api', type: 'api' },
            environment: {
              pluginContext: {
                ...contextFor(request),
                filesystem: {
                  queryFileOptions: () => [
                    { rawValue: 'local-only-api', label: 'Unbound', ...identity },
                  ],
                } as PluginContext['filesystem'],
              },
            },
          }}
        />,
      );
      expect(screen.getByText('当前接口尚未绑定后台接口 ID，请完成同步后查看日志。')).toBeTruthy();
      expect(request).not.toHaveBeenCalled();
    },
  );
  it('shows records from multiple APIs and loads the chosen execution details', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/dde/log') return { objList: LOGS, pageDesc: { totalRows: 2 } };
      if (path.endsWith('/details')) return [{ stepNo: 1, logInfo: '真实执行信息' }];
      const log = LOGS.find((record) => path.endsWith(record.logId));
      return log;
    });
    const { container } = render(<RuntimeApiLogsView context={contextFor(request)} />);
    await screen.findByTitle('api-b');
    expect(request).toHaveBeenCalledWith('/dde/log', {
      query: {
        topUnit: 'current-tenant',
        applicationId: 'current-app',
        pageNo: 1,
        pageSize: 20,
        orderBy: 'runBeginTime desc',
      },
    });
    fireEvent.click(screen.getByTitle('api-b').closest('button')!);
    await waitFor(() => expect(request).toHaveBeenCalledWith('/dde/log/log-b/details', undefined));
    await screen.findByText('真实执行信息');
    expect(container.querySelector('.runtime-api-logs__info')?.textContent).toContain(
      '2026-10-06 10:00:00',
    );
    expect(screen.getByLabelText('接口 ID')).toHaveProperty('value', '');
  });

  it('keeps the selected execution when an older detail request finishes later', async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    const firstDetails = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    const request = vi.fn(async (path: string) => {
      if (path === '/dde/log') return { objList: LOGS, pageDesc: { totalRows: 2 } };
      if (path === '/dde/log/log-a/details') return firstDetails;
      if (path.endsWith('/details')) return [];
      return LOGS.find((log) => path.endsWith(log.logId));
    });
    const { container } = render(<RuntimeApiLogsView context={contextFor(request)} />);
    await waitFor(() => expect(request).toHaveBeenCalledWith('/dde/log/log-a/details', undefined));
    fireEvent.click(screen.getByTitle('api-b').closest('button')!);
    await waitFor(() =>
      expect(container.querySelector('.runtime-api-logs__info')?.textContent).toContain('log-b'),
    );
    await act(async () => {
      resolveFirst([{ logInfo: '过期详情' }]);
      await firstDetails;
    });
    expect(container.querySelector('.runtime-api-logs__info')?.textContent).toContain('log-b');
    expect(screen.queryByText('过期详情')).toBeNull();
  });

  it.each([undefined, 'api-a'])(
    'queries duration in milliseconds and preserves scope %s across status, refresh, and reset',
    async (fixedOptApiId) => {
      const request = vi.fn(async (path: string) => {
        if (path === '/dde/log') return { objList: [LOGS[0]], pageDesc: { totalRows: 1 } };
        return path.endsWith('/details') ? [] : LOGS[0];
      });
      render(
        <RuntimeApiLogsView
          context={contextFor(request)}
          {...(fixedOptApiId ? { fixedOptApiId } : {})}
        />,
      );
      await screen.findByText('总耗时');
      fireEvent.change(screen.getByLabelText('最小时长（毫秒）'), { target: { value: '0' } });
      fireEvent.change(screen.getByLabelText('最大时长（毫秒）'), { target: { value: '1000' } });
      fireEvent.click(screen.getByRole('button', { name: /查\s*询/ }));
      await waitFor(() =>
        expect(request).toHaveBeenCalledWith('/dde/log', {
          query: expect.objectContaining({ runDuringTime_ge: 0, runDuringTime_le: 1000 }),
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: '失败' }));
      await waitFor(() =>
        expect(request).toHaveBeenCalledWith('/dde/log', {
          query: expect.objectContaining({
            runDuringTime_ge: 0,
            runDuringTime_le: 1000,
            errorPieces_gt: 0,
          }),
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: '刷新' }));
      await waitFor(() =>
        expect(request.mock.calls.filter(([path]) => path === '/dde/log')).toHaveLength(4),
      );
      fireEvent.click(screen.getByRole('button', { name: /重\s*置/ }));
      await waitFor(() =>
        expect(request.mock.calls.filter(([path]) => path === '/dde/log')).toHaveLength(5),
      );
      const listCalls = request.mock.calls.filter(([path]) => path === '/dde/log') as unknown as [
        string,
        { query: Record<string, unknown> },
      ][];
      for (const [, { query }] of listCalls) {
        expect(query.optApiId).toBe(fixedOptApiId);
      }
      expect(listCalls[3][1].query).toMatchObject({
        runDuringTime_ge: 0,
        runDuringTime_le: 1000,
        errorPieces_gt: 0,
      });
      expect(listCalls[4][1].query).not.toHaveProperty('runDuringTime_ge');
      expect(listCalls[4][1].query).not.toHaveProperty('runDuringTime_le');
      expect(listCalls[4][1].query).not.toHaveProperty('errorPieces_gt');
      expect(screen.getByLabelText('最小时长（毫秒）')).toHaveProperty('value', '');
      expect(screen.getByLabelText('最大时长（毫秒）')).toHaveProperty('value', '');
    },
  );

  it.each([undefined, 'api-a'])(
    'shows a local duration order error for scope %s without requesting or discarding logs',
    async (fixedOptApiId) => {
      const request = vi.fn(async (path: string) => {
        if (path === '/dde/log') return { objList: [LOGS[0]], pageDesc: { totalRows: 1 } };
        return path.endsWith('/details') ? [] : LOGS[0];
      });
      render(
        <RuntimeApiLogsView
          context={contextFor(request)}
          {...(fixedOptApiId ? { fixedOptApiId } : {})}
        />,
      );
      await screen.findByText('总耗时');
      const calls = request.mock.calls.length;
      fireEvent.change(screen.getByLabelText('最小时长（毫秒）'), { target: { value: '20' } });
      fireEvent.change(screen.getByLabelText('最大时长（毫秒）'), { target: { value: '10' } });
      fireEvent.click(screen.getByRole('button', { name: /查\s*询/ }));
      expect(screen.getByText('执行时长下限不能大于上限。')).toBeTruthy();
      expect(request).toHaveBeenCalledTimes(calls);
      expect(screen.getByTitle('api-a')).toBeTruthy();
      await act(async () => {
        await changeLanguage('en-US');
      });
      expect(screen.getByText('Minimum duration cannot exceed maximum duration.')).toBeTruthy();
      expect(request).toHaveBeenCalledTimes(calls);
      await act(async () => {
        await changeLanguage('zh-CN');
      });
      fireEvent.change(screen.getByLabelText('最大时长（毫秒）'), { target: { value: '30' } });
      fireEvent.click(screen.getByRole('button', { name: /查\s*询/ }));
      await waitFor(() =>
        expect(request).toHaveBeenCalledWith('/dde/log', {
          query: expect.objectContaining({ runDuringTime_ge: 20, runDuringTime_le: 30 }),
        }),
      );
      expect(screen.queryByText('执行时长下限不能大于上限。')).toBeNull();
    },
  );

  it('preserves timestamp text and directly displays zero milliseconds from runDuringTime', async () => {
    const log = {
      ...LOGS[0],
      runBeginTime: '2026-10-06 10:00:00.359',
      runDuringTime: 0,
    };
    const request = vi.fn(async (path: string) => {
      if (path === '/dde/log') return { objList: [log], pageDesc: { totalRows: 1 } };
      return path.endsWith('/details') ? [] : log;
    });
    render(<RuntimeApiLogsView context={contextFor(request)} />);
    await screen.findByText('总耗时');
    expect(screen.getByText('总耗时').nextElementSibling?.textContent).toBe('0 ms');
    expect(screen.getByText('执行时间', { selector: 'dt' }).nextElementSibling?.textContent).toBe(
      '2026-10-06 10:00:00.359',
    );
    expect(screen.queryByText('结束时间')).toBeNull();
  });

  it('uses only runDuringTime for API duration and retains independent execution-step timing', async () => {
    const log = {
      ...LOGS[0],
      runDuringTime: undefined,
      runEndTime: '2026-10-06 10:00:01',
      durationMillis: 999,
    };
    const request = vi.fn(async (path: string) => {
      if (path === '/dde/log') return { objList: [log], pageDesc: { totalRows: 1 } };
      return path.endsWith('/details')
        ? [
            { optNodeId: 'first', durationMillis: 0 },
            {
              optNodeId: 'second',
              runBeginTime: '2026-10-06 10:00:00.000',
              runEndTime: '2026-10-06 10:00:00.020',
            },
          ]
        : log;
    });
    render(<RuntimeApiLogsView context={contextFor(request)} />);
    await screen.findByText('总耗时');
    expect(screen.getByText('总耗时').nextElementSibling?.textContent).toBe('-');
    expect(screen.queryByText('999 ms')).toBeNull();
    expect(screen.getByText('0 ms')).toBeTruthy();
    expect(screen.getByText('20 ms')).toBeTruthy();
  });
});

it('switches log chrome without refetching or changing the selected log, raw message, or draft filter', async () => {
  const request = vi.fn(async (path: string) => {
    if (path === '/dde/log') return { objList: LOGS, pageDesc: { totalRows: 2 } };
    if (path.endsWith('/details')) return [{ stepNo: 1, logInfo: '后台日志正文保持中文' }];
    return LOGS.find((log) => path.endsWith(log.logId));
  });
  render(<RuntimeApiLogsView context={contextFor(request)} />);
  await screen.findByText('后台日志正文保持中文');
  const input = screen.getByLabelText('接口 ID');
  fireEvent.change(input, { target: { value: '用户草稿接口' } });
  const calls = request.mock.calls.length;
  await act(async () => {
    await changeLanguage('en-US');
  });
  expect(screen.getByLabelText('API ID')).toBe(input);
  expect((input as HTMLInputElement).value).toBe('用户草稿接口');
  expect(screen.getByText('Execution history')).toBeTruthy();
  expect(screen.getByText('后台日志正文保持中文')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(calls);
});
