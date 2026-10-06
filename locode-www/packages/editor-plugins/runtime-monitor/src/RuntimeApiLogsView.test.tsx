import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { ReactNode } from 'react';
import { RuntimeApiLogsView } from './RuntimeApiLogsView';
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
  runEndTime: '2026-10-06 10:00:01',
  errorPieces: suffix === 'b' ? 1 : 0,
  successPieces: suffix === 'a' ? 1 : 0,
}));

function contextFor(request: ReturnType<typeof vi.fn>): PluginContext {
  return { backend: { applicationId: 'current-app', topUnit: 'current-tenant', request } };
}

describe('application API log history', () => {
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
      query: { topUnit: 'current-tenant', applicationId: 'current-app', pageNo: 1, pageSize: 20 },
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

  it('preserves timestamp text and does not report zero duration for reversed backend times', async () => {
    const log = {
      ...LOGS[0],
      runBeginTime: '2026-10-06 10:00:00.359',
      runEndTime: '2026-10-06 10:00:00.046',
    };
    const request = vi.fn(async (path: string) => {
      if (path === '/dde/log') return { objList: [log], pageDesc: { totalRows: 1 } };
      return path.endsWith('/details') ? [] : log;
    });
    render(<RuntimeApiLogsView context={contextFor(request)} />);
    await screen.findByText('总耗时');
    expect(screen.getByText('总耗时').nextElementSibling?.textContent).toBe('-');
    expect(screen.getByText('执行时间', { selector: 'dt' }).nextElementSibling?.textContent).toBe(
      '2026-10-06 10:00:00.359',
    );
    expect(screen.getByText('结束时间').nextElementSibling?.textContent).toBe(
      '2026-10-06 10:00:00.046',
    );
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
