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
    notifications: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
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

  it('pulls the new remote design directory once after creating the local database', async () => {
    const { context, execute } = setup();
    render(<ProjectResourcesView context={context} />);
    fireEvent.click(await screen.findByLabelText('添加本地文件数据库'));
    fireEvent.click(await screen.findByRole('button', { name: '确认创建' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('fs.syncSharedFileTree', { mode: 'pullManifest' }),
    );
    expect(
      execute.mock.calls.filter(([command]) => command === 'fs.syncSharedFileTree'),
    ).toHaveLength(1);
    expect(execute).not.toHaveBeenCalledWith('fs.refreshTree', undefined);
    expect(execute).toHaveBeenCalledWith('locode.admin.application.createLocalDatabase', {
      applicationId: 'app',
      topUnit: 'tenant',
      expectedGeneration: '9007199254740993',
    });
    expect(screen.queryByLabelText('添加本地文件数据库')).toBeNull();
    expect(screen.queryByLabelText('解除资源关联')).toBeNull();
  });

  it('keeps successful creation and lets Refresh retry a failed directory pull without recreating', async () => {
    const { context, execute } = setup();
    const original = execute.getMockImplementation()!;
    let pullAttempts = 0;
    execute.mockImplementation(async (command) => {
      if (command === 'fs.syncSharedFileTree' && ++pullAttempts === 1)
        throw new Error('directory unavailable');
      return original(command);
    });
    render(<ProjectResourcesView context={context} />);
    fireEvent.click(await screen.findByLabelText('添加本地文件数据库'));
    fireEvent.click(await screen.findByRole('button', { name: '确认创建' }));
    await waitFor(() =>
      expect(context.notifications?.warning).toHaveBeenCalledWith(
        expect.stringContaining('无需重复创建数据库'),
      ),
    );
    expect(context.notifications?.error).not.toHaveBeenCalled();
    expect(pullAttempts).toBe(1);
    expect(screen.queryByLabelText('添加本地文件数据库')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '刷新项目资源', exact: true }));
    await waitFor(() => expect(pullAttempts).toBe(2));
    expect(
      execute.mock.calls.filter(
        ([command]) => command === 'locode.admin.application.createLocalDatabase',
      ),
    ).toHaveLength(1);
    expect(execute.mock.calls.filter(([command]) => command === 'fs.syncSharedFileTree')).toEqual([
      ['fs.syncSharedFileTree', { mode: 'pullManifest' }],
      ['fs.syncSharedFileTree', { mode: 'pullManifest' }],
    ]);
  });

  it('does not pull or retry creation when the backend creation fails', async () => {
    const { context, execute } = setup();
    const original = execute.getMockImplementation()!;
    execute.mockImplementation(async (command) => {
      if (command === 'locode.admin.application.createLocalDatabase')
        throw new Error('binding incomplete');
      return original(command);
    });
    render(<ProjectResourcesView context={context} />);
    fireEvent.click(await screen.findByLabelText('添加本地文件数据库'));
    fireEvent.click(await screen.findByRole('button', { name: '确认创建' }));
    await waitFor(() =>
      expect(context.notifications?.error).toHaveBeenCalledWith('binding incomplete'),
    );
    expect(
      execute.mock.calls.filter(([command]) => command === 'fs.syncSharedFileTree'),
    ).toHaveLength(0);
    expect(
      execute.mock.calls.filter(
        ([command]) => command === 'locode.admin.application.createLocalDatabase',
      ),
    ).toHaveLength(1);
    expect(screen.getByLabelText('添加本地文件数据库')).toBeTruthy();
  });

  it('ignores a completed creation after leaving its project view', async () => {
    const { context, execute } = setup();
    const original = execute.getMockImplementation()!;
    let finishCreation!: () => void;
    execute.mockImplementation(async (command) => {
      if (command === 'locode.admin.application.createLocalDatabase')
        await new Promise<void>((resolve) => {
          finishCreation = resolve;
        });
      return original(command);
    });
    const view = render(<ProjectResourcesView context={context} />);
    fireEvent.click(await screen.findByLabelText('添加本地文件数据库'));
    fireEvent.click(await screen.findByRole('button', { name: '确认创建' }));
    await waitFor(() => expect(finishCreation).toBeDefined());
    view.unmount();
    await act(async () => finishCreation());
    expect(
      execute.mock.calls.filter(([command]) => command === 'fs.syncSharedFileTree'),
    ).toHaveLength(0);
    expect(context.notifications?.success).not.toHaveBeenCalled();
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
