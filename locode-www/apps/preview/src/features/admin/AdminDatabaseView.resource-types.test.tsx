import { App as AntdApp } from 'antd';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { getAdminPageModule } from '../../../../../packages/editor-plugins/admin/src/admin-page-modules';
import { AdminDatabaseView } from '../../../../../packages/editor-plugins/admin/src/components/AdminDatabaseView';
import type {
  AdminDatabaseViewProps,
  AdminHostInvokeRequest,
  AdminHostInvokeResult,
} from '../../../../../packages/editor-plugins/admin/src/types';

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function resource(serviceId: string, serviceName: string, serviceType: string) {
  return {
    serviceId,
    serviceName,
    serviceType,
    serviceUrl:
      serviceType === 'D' ? `jdbc:mysql://localhost/${serviceId}` : 'https://example.test',
    serviceDesc: `${serviceName}说明`,
  };
}

function tableResult(serviceId: string, tableName: string): AdminHostInvokeResult {
  return {
    ok: true,
    data: {
      rows: [{ serviceId, tableId: `${serviceId}-table`, tableName, publishStatus: 'N' }],
      total: 1,
    },
  };
}

function deferredResult() {
  let resolve!: (result: AdminHostInvokeResult) => void;
  const promise = new Promise<AdminHostInvokeResult>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function setupView(
  initialResources: ReturnType<typeof resource>[],
  loadTables: (serviceId: string) => AdminHostInvokeResult | Promise<AdminHostInvokeResult> = (
    serviceId,
  ) => tableResult(serviceId, 'current_table'),
  options: {
    updateResponse?: 'resource' | 'empty';
    selectionMode?: boolean;
    onSelectionChange?: AdminDatabaseViewProps['onSelectionChange'];
  } = {},
) {
  let resources = initialResources;
  const execute = vi.fn(async (commandId: string, payload?: unknown) => {
    const request = payload as AdminHostInvokeRequest;
    expect(commandId).toBe('admin.invoke');
    if (request.viewId !== 'admin.resource.database') {
      return { ok: true, data: { rows: [], total: 0 } };
    }
    const record = request.params?.record as Record<string, unknown> | undefined;
    if (request.action === 'list') {
      if (request.params?.scope === 'tables') {
        return await loadTables(String(record?.serviceId));
      }
      return { ok: true, data: { rows: resources, total: resources.length } };
    }
    if (request.action === 'detail') {
      return { ok: true, data: resources.find((row) => row.serviceId === record?.serviceId) };
    }
    if (request.action === 'update') {
      resources = resources.map((row) =>
        row.serviceId === record?.serviceId ? { ...row, ...record } : row,
      );
      return { ok: true, data: options.updateResponse === 'empty' ? {} : record };
    }
    return { ok: true, data: {} };
  });
  const pluginContext: PluginContext = { commands: { execute } };
  const pageModule = getAdminPageModule('admin.resource.database');
  expect(pageModule).toBeDefined();
  const view = render(
    <AntdApp>
      <AdminDatabaseView
        viewId="admin.resource.database"
        pageModule={pageModule!}
        pluginContext={pluginContext}
        runtimeContext={{ tenantRole: 'tenantAdmin' }}
        selectionMode={options.selectionMode}
        onSelectionChange={options.onSelectionChange}
      />
    </AntdApp>,
  );
  const tableRequests = () =>
    execute.mock.calls
      .map(([, payload]) => payload as AdminHostInvokeRequest)
      .filter(
        (request) =>
          request.viewId === 'admin.resource.database' &&
          request.action === 'list' &&
          request.params?.scope === 'tables',
      );
  return { ...view, execute, tableRequests };
}

function getResourceRow(name: string) {
  return screen.getByRole('row', { name: new RegExp(name) });
}

describe('AdminDatabaseView resource metadata', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(['H', 'F', 'M', 'R', 'E', 'K', 'L', 'I'])(
    'keeps %s resources editable without querying or displaying table metadata',
    async (serviceType) => {
      const { tableRequests } = setupView([resource('service-1', '业务服务', serviceType)]);
      await screen.findByRole('row', { name: /业务服务/ });

      expect(within(getResourceRow('业务服务')).getAllByRole('button').length).toBeGreaterThan(0);
      expect(screen.queryByPlaceholderText('按表名或中文名搜索')).not.toBeInTheDocument();
      expect(screen.queryByRole('columnheader', { name: '表名' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '撤销变更' })).not.toBeInTheDocument();
      expect(tableRequests()).toHaveLength(0);
    },
  );

  it('queries and displays table metadata for a relational database', async () => {
    const { tableRequests } = setupView([resource('database-1', '业务数据库', 'D')]);
    expect(await screen.findByText('current_table')).toBeInTheDocument();

    expect(screen.getByPlaceholderText('按表名或中文名搜索')).toBeEnabled();
    expect(screen.getByRole('columnheader', { name: '表名' })).toBeInTheDocument();
    expect(tableRequests()).toHaveLength(1);
    expect(tableRequests()[0]?.params).toEqual(
      expect.objectContaining({
        record: { serviceId: 'database-1', databaseId: 'database-1' },
      }),
    );
  });

  it('only selects resources without loading metadata when used as a resource picker', async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn();
    const { tableRequests } = setupView(
      [
        resource('database-1', '首个数据库', 'D'),
        resource('database-2', '另一个数据库', 'D'),
        resource('rest-service', '接口服务', 'H'),
      ],
      (serviceId) => tableResult(serviceId, 'current_table'),
      { selectionMode: true, onSelectionChange },
    );
    await screen.findByRole('row', { name: /首个数据库/ });
    for (const name of ['首个数据库', '另一个数据库', '接口服务']) {
      await user.click(getResourceRow(name));
      expect(screen.queryByPlaceholderText('按表名或中文名搜索')).not.toBeInTheDocument();
      expect(screen.queryByRole('columnheader', { name: '表名' })).not.toBeInTheDocument();
      expect(tableRequests()).toHaveLength(0);
    }

    await user.click(within(getResourceRow('另一个数据库')).getByRole('checkbox'));
    expect(onSelectionChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ serviceId: 'database-2', serviceType: 'D' }),
    ]);
    await user.click(within(getResourceRow('接口服务')).getByRole('checkbox'));
    expect(onSelectionChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ serviceId: 'rest-service', serviceType: 'H' }),
    ]);
    expect(tableRequests()).toHaveLength(0);
  });

  it.each(['before', 'after'] as const)(
    'clears old database tables and ignores an old response arriving %s the new response',
    async (responseOrder) => {
      const user = userEvent.setup();
      const oldRequest = deferredResult();
      const newRequest = deferredResult();
      let oldDatabaseLoads = 0;
      const { tableRequests } = setupView(
        [
          resource('database-1', '旧数据库', 'D'),
          resource('rest-service', '接口服务', 'H'),
          resource('database-2', '新数据库', 'D'),
        ],
        (serviceId) => {
          if (serviceId === 'database-1') {
            oldDatabaseLoads += 1;
            return oldDatabaseLoads === 1
              ? tableResult(serviceId, 'old_table')
              : oldRequest.promise;
          }
          return newRequest.promise;
        },
      );
      await screen.findByText('old_table');
      await user.type(screen.getByPlaceholderText('按表名或中文名搜索'), 'old{Enter}');
      await waitFor(() => expect(tableRequests()).toHaveLength(2));
      await user.click(getResourceRow('接口服务'));

      expect(screen.queryByPlaceholderText('按表名或中文名搜索')).not.toBeInTheDocument();
      expect(screen.queryByText('old_table')).not.toBeInTheDocument();
      expect(tableRequests()).toHaveLength(2);

      await user.click(getResourceRow('新数据库'));
      await waitFor(() => expect(tableRequests()).toHaveLength(3));
      expect(screen.queryByText('old_table')).not.toBeInTheDocument();
      expect(screen.getByPlaceholderText('按表名或中文名搜索')).toHaveValue('');
      expect(tableRequests()[2]?.params?.record).toEqual({
        serviceId: 'database-2',
        databaseId: 'database-2',
      });

      if (responseOrder === 'before') {
        await act(async () => oldRequest.resolve(tableResult('database-1', 'stale_table')));
        expect(screen.queryByText('stale_table')).not.toBeInTheDocument();
      }
      await act(async () => newRequest.resolve(tableResult('database-2', 'new_table')));
      await screen.findByText('new_table');
      if (responseOrder === 'after') {
        await act(async () => oldRequest.resolve(tableResult('database-1', 'stale_table')));
      }
      expect(screen.getByText('new_table')).toBeInTheDocument();
      expect(screen.queryByText('stale_table')).not.toBeInTheDocument();
      expect(screen.queryByText('old_table')).not.toBeInTheDocument();
    },
  );

  it('saves edits to a Restful service without issuing metadata requests', async () => {
    const user = userEvent.setup();
    const { execute, tableRequests } = setupView([resource('rest-service', '接口服务', 'H')]);
    await screen.findByRole('row', { name: /接口服务/ });
    await user.click(within(getResourceRow('接口服务')).getAllByRole('button')[0]!);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('编辑资源库')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: '连接测试' })).not.toBeInTheDocument();
    const nameInput = within(dialog).getByRole('textbox', { name: '名称' });
    expect(nameInput).toHaveValue('接口服务');
    await user.clear(nameInput);
    await user.type(nameInput, '修改后的接口服务');
    await user.click(within(dialog).getByRole('button', { name: /确\s*定/ }));

    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        'admin.invoke',
        expect.objectContaining({
          action: 'update',
          params: {
            record: expect.objectContaining({
              serviceId: 'rest-service',
              serviceName: '修改后的接口服务',
              serviceType: 'H',
              serviceUrl: 'https://example.test',
            }),
          },
        }),
      ),
    );
    await screen.findByRole('row', { name: /修改后的接口服务/ });
    expect(screen.queryByPlaceholderText('按表名或中文名搜索')).not.toBeInTheDocument();
    expect(tableRequests()).toHaveLength(0);
  });

  it.each([
    ['D', 'H', 'Restful服务'],
    ['H', 'D', '关系型数据库'],
  ] as const)(
    'updates metadata after saving %s as %s with a generic success response',
    async (initialType, savedType, optionLabel) => {
      const user = userEvent.setup();
      const { execute, tableRequests } = setupView(
        [resource('service-1', '可切换类型的资源', initialType)],
        (serviceId) => tableResult(serviceId, 'current_table'),
        { updateResponse: 'empty' },
      );
      await screen.findByRole('row', { name: /可切换类型的资源/ });
      if (initialType === 'D') {
        await screen.findByText('current_table');
      }
      const previousTableRequests = tableRequests().length;
      await user.click(within(getResourceRow('可切换类型的资源')).getAllByRole('button')[0]!);
      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('combobox', { name: '类型' }));
      const options = await screen.findAllByText(optionLabel);
      await user.click(options[options.length - 1]!);
      if (savedType === 'D') {
        expect(within(dialog).getByRole('button', { name: '连接测试' })).toBeEnabled();
      } else {
        expect(within(dialog).queryByRole('button', { name: '连接测试' })).not.toBeInTheDocument();
      }
      await user.click(within(dialog).getByRole('button', { name: /确\s*定/ }));
      await waitFor(() =>
        expect(execute).toHaveBeenCalledWith(
          'admin.invoke',
          expect.objectContaining({
            action: 'update',
            params: { record: expect.objectContaining({ serviceType: savedType }) },
          }),
        ),
      );
      if (savedType === 'D') {
        await screen.findByText('current_table');
        expect(screen.getByPlaceholderText('按表名或中文名搜索')).toBeEnabled();
        expect(tableRequests()).toHaveLength(previousTableRequests + 1);
        await user.type(screen.getByPlaceholderText('按表名或中文名搜索'), 'order{Enter}');
        await waitFor(() => expect(tableRequests()).toHaveLength(previousTableRequests + 2));
        expect(tableRequests()[tableRequests().length - 1]?.params).toEqual(
          expect.objectContaining({
            record: { serviceId: 'service-1', databaseId: 'service-1' },
            query: expect.objectContaining({ likeTableNameOrLabel: 'order' }),
          }),
        );
      } else {
        await waitFor(() =>
          expect(screen.queryByPlaceholderText('按表名或中文名搜索')).not.toBeInTheDocument(),
        );
        expect(screen.queryByText('current_table')).not.toBeInTheDocument();
        expect(tableRequests()).toHaveLength(previousTableRequests);
      }
    },
  );
});
