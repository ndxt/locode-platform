import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { i18n } from '@shenbi/i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ProjectResourcesView } from './ProjectResourcesView';

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('zh-CN');
});

function setup(initialRows: unknown[] = []) {
  let rows = initialRows;
  const execute = vi.fn(async (command: string) => {
    if (command === 'locode.admin.application.listServices') return rows;
    if (command === 'locode.admin.application.createLocalDatabase') {
      rows = [{ serviceId: 'app:H2', serviceName: '本地数据库', serviceUrl: 'jdbc:h2:file:/app' }];
      return 'app:H2';
    }
    return undefined;
  });
  const context = {
    backend: {
      applicationId: 'app',
      topUnit: 'tenant',
      captureProjectGeneration: () => '9007199254740993',
      request: vi.fn(),
    },
    commands: { execute },
    notifications: { error: vi.fn(), success: vi.fn() },
  } as unknown as PluginContext;
  return { execute, context };
}

describe('project resource configuration', () => {
  it('switches the shared resource columns without reloading or changing business data', async () => {
    await i18n.changeLanguage('zh-CN');
    const { context, execute } = setup([
      { serviceId: 'db', serviceName: '业务库', serviceType: 'D', serviceUrl: 'jdbc:mysql://db' },
    ]);
    const { container } = render(<ProjectResourcesView context={context} />);
    await screen.findByText('业务库');
    const table = container.querySelector('table');
    const calls = execute.mock.calls.length;
    await act(async () => {
      await i18n.changeLanguage('en-US');
    });
    expect(container.querySelector('table')).toBe(table);
    expect(screen.getAllByRole('columnheader', { name: 'Resource type' }).length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText('Database')).toBeTruthy();
    expect(screen.getByText('业务库')).toBeTruthy();
    expect(execute).toHaveBeenCalledTimes(calls);
    expect(context.backend?.request).not.toHaveBeenCalled();
    await act(async () => {
      await i18n.changeLanguage('zh-CN');
    });
    expect(screen.getAllByRole('columnheader', { name: '资源类型' }).length).toBeGreaterThan(0);
    expect(execute).toHaveBeenCalledTimes(calls);
  });

  it('updates a local loading error without issuing another host request', async () => {
    await i18n.changeLanguage('zh-CN');
    const { context, execute } = setup();
    context.backend = {};
    render(<ProjectResourcesView context={context} />);
    const error = await screen.findByRole('alert');
    expect(error.textContent).toContain('当前环境不支持后台接口请求或未打开项目。');
    await act(async () => {
      await i18n.changeLanguage('en-US');
    });
    expect(screen.getByRole('alert')).toBe(error);
    expect(error.textContent).toContain('Backend requests are unavailable or no project is open.');
    expect(execute).not.toHaveBeenCalled();
  });
  it('reuses system resource columns without the reference action', async () => {
    const { context } = setup([
      { serviceId: 'db', serviceName: '业务库', serviceType: 'D', serviceUrl: 'jdbc:mysql://db' },
    ]);
    render(<ProjectResourcesView context={context} />);
    await screen.findByText('业务库');
    for (const title of ['名称', 'URL', '资源类型', '关联时间', '分配人'])
      expect(screen.getAllByRole('columnheader', { name: title }).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText('引入资源')).toBeNull();
    expect(screen.queryByLabelText('引用资源')).toBeNull();
  });

  it('creates through the existing host command and refreshes workspace before hiding the action', async () => {
    const { context, execute } = setup();
    render(<ProjectResourcesView context={context} />);
    fireEvent.click(await screen.findByLabelText('添加本地文件数据库'));
    fireEvent.click(await screen.findByRole('button', { name: '确认创建' }));
    await waitFor(() => expect(execute).toHaveBeenCalledWith('fs.refreshTree', undefined));
    expect(execute).toHaveBeenCalledWith('locode.admin.application.createLocalDatabase', {
      applicationId: 'app',
      topUnit: 'tenant',
      expectedGeneration: '9007199254740993',
    });
    expect(screen.queryByLabelText('添加本地文件数据库')).toBeNull();
    expect(screen.queryByLabelText('解除资源关联')).toBeNull();
  });

  it('recognizes an existing local database after its name has been changed', async () => {
    const { context } = setup([{ serviceId: 'app:H2', serviceName: '重命名后的资源' }]);
    render(<ProjectResourcesView context={context} />);
    await screen.findByText('重命名后的资源');
    expect(screen.queryByLabelText('添加本地文件数据库')).toBeNull();
  });

  it('keeps creation unavailable if the resource list fails to load', async () => {
    const { context, execute } = setup();
    execute.mockRejectedValue(new Error('资源读取失败'));
    render(<ProjectResourcesView context={context} />);
    expect((await screen.findByRole('alert')).textContent).toContain('资源读取失败');
    expect(screen.queryByLabelText('添加本地文件数据库')).toBeNull();
  });
});
