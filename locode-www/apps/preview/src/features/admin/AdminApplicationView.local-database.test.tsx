import { App as AntdApp } from 'antd';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAdminPageModule } from '@shenbi/editor-plugin-admin';
import { adminText } from '@shenbi/editor-plugin-admin/i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { AdminApplicationView } from '../../../../../packages/editor-plugins/admin/src/components/AdminApplicationView';
import { changeLanguage } from '@shenbi/i18n';

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function getActionCalls(execute: ReturnType<typeof vi.fn>): string[] {
  return execute.mock.calls
    .map(([, payload]) =>
      payload && typeof payload === 'object' && 'action' in payload
        ? String((payload as { action?: unknown }).action ?? '')
        : '',
    )
    .filter(Boolean);
}

interface SetupViewOptions {
  applicationRows?: Record<string, unknown>[] | undefined;
  serviceRows?: Record<string, unknown>[] | undefined;
  createLocalDatabaseData?: unknown;
  previewUrl?: string;
  tenantRole?: string | undefined;
  isSystemAdmin?: boolean | undefined;
}

function setupView(options: SetupViewOptions = {}) {
  const pageModule = getAdminPageModule('admin.myApplications');
  expect(pageModule).toBeDefined();
  const applicationRows = options.applicationRows ?? [
    {
      applicationId: 'app-1',
      appName: 'Demo App',
      projectManager: 'manager-1',
      projectManagerName: '平台管理员',
    },
  ];
  const serviceRows = options.serviceRows ?? [];
  const createLocalDatabaseData = options.createLocalDatabaseData ?? null;
  const execute = vi.fn(async (commandId: string, payload: unknown) => {
    expect(commandId).toBe('admin.invoke');
    const action =
      payload && typeof payload === 'object' && 'action' in payload
        ? String((payload as { action?: unknown }).action ?? '')
        : '';
    switch (action) {
      case 'list':
        return {
          ok: true,
          data: {
            rows: applicationRows,
            total: applicationRows.length,
          },
        };
      case 'preview':
        return { ok: true, data: { url: options.previewUrl } };
      case 'listServices':
        return { ok: true, data: { rows: serviceRows, total: serviceRows.length } };
      case 'resourceState':
        return {
          ok: true,
          data: {
            applicationId: (payload as { params: { applicationId: string } }).params.applicationId,
            generation: '9007199254740993',
            projectRevision: '2',
          },
        };
      case 'listDictionaries':
        return { ok: true, data: { rows: [], total: 0 } };
      case 'detail':
        return { ok: true, data: { userCode: 'manager-1' } };
      case 'listUserOptions':
        return {
          ok: true,
          data: {
            rows: [{ userCode: 'manager-1', userName: '平台管理员', loginName: 'admin' }],
          },
        };
      case 'create':
        return { ok: true, reason: '新建应用成功', data: { applicationId: 'new-app' } };
      case 'createLocalDatabase':
        return {
          ok: true,
          reason: '应用本地数据库创建成功',
          data: createLocalDatabaseData,
        };
      case 'deletePreview':
        return {
          ok: true,
          data: {
            moduleCount: 2,
            pageCount: 3,
            apiCount: 4,
            flowCount: 1,
          },
        };
      case 'delete':
        return { ok: true, reason: '应用已删除' };
      default:
        return { ok: true, data: {} };
    }
  });
  const pluginContext: PluginContext = { commands: { execute } };
  const runtimeContext = {
    tenantRole: options.isSystemAdmin ? options.tenantRole : (options.tenantRole ?? 'tenantAdmin'),
    isSystemAdmin: options.isSystemAdmin ?? false,
  };

  const view = render(
    <AntdApp>
      <AdminApplicationView
        viewId="admin.myApplications"
        pageModule={pageModule!}
        pluginContext={pluginContext}
        runtimeContext={runtimeContext}
      />
    </AntdApp>,
  );
  return { ...view, execute };
}

async function openCreateModal(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByLabelText('新建应用'));
  expect((await screen.findAllByText('新建应用')).length).toBeGreaterThan(0);
}

async function fillCreateForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByRole('textbox', { name: '应用名称' }), '新应用');
  await user.click(screen.getByRole('combobox', { name: '项目经理' }));
  const managerOptions = await screen.findAllByText('平台管理员（admin）');
  await user.click(managerOptions[managerOptions.length - 1]!);
}

describe('AdminApplicationView', () => {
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
    vi.stubGlobal('getComputedStyle', () => ({
      getPropertyValue: () => '',
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('selects rows by application name and opens the published app from the operations column', async () => {
    const application = { applicationId: 'expenses', appName: 'Expenses', topUnit: 'finance' };
    const previewUrl = 'http://192.168.133.23:8890/applications/expenses';
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    try {
      const { execute } = setupView({
        applicationRows: [{ applicationId: 'directory', appName: 'Directory' }, application],
        tenantRole: 'tenantMember',
        previewUrl,
      });

      const name = await screen.findByRole('cell', { name: application.appName });
      const row = name.closest('tr')!;
      expect(row).not.toHaveClass('admin-table__row--selected');
      expect(within(name).queryByRole('link')).not.toBeInTheDocument();
      expect(within(name).queryByRole('button')).not.toBeInTheDocument();
      execute.mockClear();
      fireEvent.click(name);
      expect(row).toHaveClass('admin-table__row--selected');
      expect(execute).not.toHaveBeenCalled();
      expect(open).not.toHaveBeenCalled();

      const actions = within(within(row).getAllByRole('cell').at(-1)!);
      expect(actions.getAllByRole('button')).toHaveLength(2);
      expect(actions.getByRole('button', { name: adminText('openIde') })).toBeInTheDocument();
      fireEvent.click(actions.getByRole('button', { name: adminText('enterApplication') }));
      expect(execute).toHaveBeenCalledExactlyOnceWith(
        'admin.invoke',
        expect.objectContaining({
          action: 'preview',
          params: expect.objectContaining({ applicationId: 'expenses', topUnit: 'finance' }),
        }),
      );
      await waitFor(() => expect(open).toHaveBeenCalledExactlyOnceWith(previewUrl, '_blank'));
    } finally {
      open.mockRestore();
    }
  });

  it('updates shared admin UI without resetting search or draft fields or issuing host commands', async () => {
    await changeLanguage('zh-CN');
    const user = userEvent.setup();
    const { execute } = setupView({
      applicationRows: [
        { applicationId: 'app-1', appName: '业务名称保持中文', projectManager: 'manager-1' },
      ],
      serviceRows: [
        { resourceId: 'db-1', serviceId: 'db-1', serviceName: '业务资源名称', serviceType: 'D' },
      ],
    });
    await screen.findAllByText('业务名称保持中文');
    const search = screen.getByPlaceholderText('请输入应用名称');
    fireEvent.change(search, { target: { value: '未提交搜索 keep' } });
    await openCreateModal(user);
    const draft = screen.getByRole('textbox', { name: '应用名称' });
    fireEvent.change(draft, { target: { value: '未提交草稿 keep' } });
    await screen.findAllByText('数据库');
    const calls = execute.mock.calls.length;
    try {
      await act(() => changeLanguage('en-US'));
      expect(screen.getByPlaceholderText('Enter application name')).toBe(search);
      expect(search).toHaveValue('未提交搜索 keep');
      expect(screen.getByRole('textbox', { name: 'Application name' })).toBe(draft);
      expect(draft).toHaveValue('未提交草稿 keep');
      expect(screen.getAllByText('Database').length).toBeGreaterThan(0);
      expect(screen.getAllByText('业务名称保持中文').length).toBeGreaterThan(0);
      expect(execute).toHaveBeenCalledTimes(calls);
      await act(() => changeLanguage('zh-CN'));
      expect(screen.getByPlaceholderText('请输入应用名称')).toBe(search);
      expect(screen.getByRole('textbox', { name: '应用名称' })).toBe(draft);
      expect(draft).toHaveValue('未提交草稿 keep');
      expect(execute).toHaveBeenCalledTimes(calls);
    } finally {
      await act(() => changeLanguage('zh-CN'));
    }
  });

  it('does not create a local database when the create checkbox stays unchecked', async () => {
    const user = userEvent.setup();
    const { execute } = setupView();
    await screen.findAllByText('Demo App');

    await openCreateModal(user);
    const checkbox = screen.getByRole('checkbox', { name: '同时创建应用本地数据库' });
    expect(checkbox).not.toBeChecked();
    await fillCreateForm(user);
    await user.click(screen.getByRole('button', { name: 'OK' }));

    await waitFor(() => expect(getActionCalls(execute)).toContain('create'));
    expect(getActionCalls(execute)).not.toContain('createLocalDatabase');
    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'create',
        params: expect.objectContaining({
          record: expect.objectContaining({
            appSetUp: {
              loginPage: { source: 'builtin', id: 'login-default' },
              frameworkPage: { source: 'builtin', id: 'framework-default' },
            },
          }),
        }),
      }),
    );
  });

  it('rejects a manually supplied application ID over16 characters before creating', async () => {
    const user = userEvent.setup();
    const { execute } = setupView();
    await screen.findAllByText('Demo App');
    await openCreateModal(user);
    await fillCreateForm(user);
    const input = await screen.findByLabelText(/^指定应用 ID/);
    expect(input).toHaveAttribute('maxLength', '16');
    fireEvent.change(input, { target: { value: 'A'.repeat(17) } });
    await user.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
    expect(getActionCalls(execute)).not.toContain('create');
    fireEvent.change(input, { target: { value: 'A'.repeat(16) } });
    await user.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(getActionCalls(execute)).toContain('create'));
    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'create',
        params: expect.objectContaining({
          record: expect.objectContaining({ applicationId: 'A'.repeat(16) }),
        }),
      }),
    );
  });

  it('creates a local database after creating an application when the checkbox is checked', async () => {
    const user = userEvent.setup();
    const { execute } = setupView();
    await screen.findAllByText('Demo App');

    await openCreateModal(user);
    await user.click(screen.getByRole('checkbox', { name: '同时创建应用本地数据库' }));
    await fillCreateForm(user);
    await user.click(screen.getByRole('button', { name: 'OK' }));

    await waitFor(() => expect(getActionCalls(execute)).toContain('createLocalDatabase'));
  });

  it('creates a local database from the resource configuration toolbar', async () => {
    const user = userEvent.setup();
    const { execute } = setupView();
    await screen.findAllByText('Demo App');
    const initialResourceLoads = getActionCalls(execute).filter(
      (action) => action === 'listServices',
    ).length;

    await waitFor(() => expect(screen.getByLabelText('创建应用本地数据库')).toBeEnabled());
    await user.click(screen.getByLabelText('创建应用本地数据库'));
    expect(getActionCalls(execute)).not.toContain('createLocalDatabase');
    await user.click(await screen.findByRole('button', { name: /取\s*消/ }));
    expect(getActionCalls(execute)).not.toContain('createLocalDatabase');
    await waitFor(() => expect(screen.getByLabelText('创建应用本地数据库')).toBeEnabled());
    await user.click(screen.getByLabelText('创建应用本地数据库'));
    await user.click(await screen.findByRole('button', { name: '确认创建' }));

    await waitFor(() => expect(getActionCalls(execute)).toContain('createLocalDatabase'));
    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'createLocalDatabase',
        params: {
          applicationId: 'app-1',
          expectedGeneration: '9007199254740993',
        },
      }),
    );
    await waitFor(() =>
      expect(getActionCalls(execute).filter((action) => action === 'listServices').length).toBe(
        initialResourceLoads + 1,
      ),
    );
  });

  it('keeps resource header action buttons grouped on the right', async () => {
    setupView();
    await screen.findAllByText('Demo App');

    const resourceHeader = screen.getByText('资源配置').closest('.app-resource-section__header');
    const actionGroup = resourceHeader?.querySelector('.app-resource-section__actions');

    expect(actionGroup).toContainElement(screen.getByLabelText('创建应用本地数据库'));
    expect(actionGroup).toContainElement(screen.getByLabelText('引入资源'));
  });

  it('starts with a 500px right detail pane and a wider application name column', async () => {
    setupView();
    await screen.findAllByText('Demo App');

    const splitPane = document.querySelector<HTMLElement>('.resizable-split-pane');
    expect(splitPane).not.toBeNull();
    expect(splitPane).toHaveClass('resizable-split-pane--right-sized');
    expect(splitPane?.style.getPropertyValue('--resizable-split-right-width')).toBe('500px');

    const nameHeader = screen.getByRole('columnheader', { name: '应用名称' });
    const headerCells = Array.from(nameHeader.parentElement?.children ?? []);
    const nameColumnIndex = headerCells.indexOf(nameHeader);
    const nameColumn = nameHeader
      .closest('table')
      ?.querySelectorAll<HTMLElement>('colgroup col')
      .item(nameColumnIndex);
    expect(nameColumn?.style.width).toBe('260px');
  });

  it('sorts the visible application rows by name in ascending Chinese order', async () => {
    setupView({
      applicationRows: [
        { applicationId: 'app-3', appName: '合同管理系统' },
        { applicationId: 'app-2', appName: '待办事项系统' },
        { applicationId: 'app-1', appName: '报销管理系统' },
      ],
    });
    await screen.findAllByText('报销管理系统');

    const visibleNames = Array.from(
      document.querySelectorAll<HTMLElement>(
        '.admin-catalog-list .ant-table-tbody > tr.ant-table-row',
      ),
    ).map((row) => row.querySelector<HTMLElement>('td:nth-child(3)')?.textContent?.trim() ?? '');

    expect(visibleNames).toEqual(['报销管理系统', '待办事项系统', '合同管理系统']);
  });

  it('does not show the unlink action for an H2 local file database row', async () => {
    setupView({
      serviceRows: [
        {
          applicationId: 'app-1',
          resourceId: 'h2-local',
          serviceId: 'h2-local',
          serviceName: 'test【内置文件数据库】',
          serviceUrl: 'jdbc:h2:file:C:\\Users\\zhang\\data\\test',
          serviceType: 'D',
        },
      ],
    });
    await screen.findAllByText('Demo App');
    const row = (await screen.findByText('test【内置文件数据库】')).closest('tr');

    expect(row).not.toBeNull();
    expect(within(row!).queryByRole('button')).not.toBeInTheDocument();
  });

  it('keeps the unlink action for a regular database row', async () => {
    setupView({
      serviceRows: [
        {
          applicationId: 'app-1',
          resourceId: 'regular-db',
          serviceId: 'regular-db',
          serviceName: '普通数据库',
          serviceUrl: 'jdbc:postgresql://192.168.1.10:5432/test',
          serviceType: 'D',
        },
      ],
    });
    await screen.findAllByText('Demo App');
    const row = (await screen.findByText('普通数据库')).closest('tr');

    expect(row).not.toBeNull();
    expect(within(row!).getByLabelText('解除资源关联')).toBeInTheDocument();
  });

  it.each(['tenantMember', 'orgAdmin'])(
    'only loads the application list without resource initialization for %s',
    async (tenantRole) => {
      const { execute } = setupView({ tenantRole });
      await screen.findAllByText('Demo App');

      expect(screen.queryByText('资源配置')).toBeNull();
      expect(screen.queryByText('字典配置')).toBeNull();
      expect(document.querySelector('.admin-detail-panel')).toBeNull();
      expect(getActionCalls(execute)).toEqual(['list']);
    },
  );

  it.each(['tenantOwner', 'tenantAdmin', 'resourceAdmin'])(
    'loads the resource editing baseline for %s',
    async (tenantRole) => {
      const { execute } = setupView({ tenantRole });
      await screen.findAllByText('Demo App');

      expect(screen.getByText('资源配置')).toBeInTheDocument();
      expect(screen.getByText('字典配置')).toBeInTheDocument();
      expect(document.querySelector('.admin-detail-panel')).not.toBeNull();
      expect(execute).toHaveBeenCalledWith(
        'admin.invoke',
        expect.objectContaining({
          action: 'resourceState',
          params: { applicationId: 'app-1' },
        }),
      );
    },
  );

  it('不向资源管理员显示应用删除入口', async () => {
    setupView({ tenantRole: 'resourceAdmin' });
    await screen.findAllByText('Demo App');

    expect(document.querySelector('.admin-detail-panel')).not.toBeNull();
    expect(screen.queryByRole('button', { name: '删除应用' })).toBeNull();
  });

  it('系统管理员在目标租户中仍可以看到删除入口', async () => {
    setupView({ tenantRole: undefined, isSystemAdmin: true });
    await screen.findAllByText('Demo App');

    expect(document.querySelector('.admin-detail-panel')).not.toBeNull();
    expect(screen.getByRole('button', { name: '删除应用' })).toBeInTheDocument();
  });

  it('要求应用 ID、名称和风险确认全部匹配后才能删除', async () => {
    const user = userEvent.setup();
    const { execute } = setupView({ tenantRole: 'tenantOwner' });
    await screen.findAllByText('Demo App');

    await user.click(screen.getByRole('button', { name: '删除应用' }));
    const confirmButton = await screen.findByRole('button', { name: '确认删除应用' });
    expect(confirmButton).toBeDisabled();
    expect(await screen.findByText('页面 3')).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: /\u8f93入应用 ID/ }), 'app-1');
    await user.type(screen.getByRole('textbox', { name: /\u8f93入应用名称/ }), 'Demo App');
    expect(confirmButton).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: '我已核对上述影响，确认删除该应用' }));
    expect(confirmButton).toBeEnabled();

    await user.click(confirmButton);
    await waitFor(() => expect(getActionCalls(execute)).toContain('delete'));
    expect(execute).toHaveBeenCalledWith(
      'admin.invoke',
      expect.objectContaining({
        action: 'delete',
        params: {
          applicationId: 'app-1',
          confirmApplicationId: 'app-1',
          confirmAppName: 'Demo App',
        },
      }),
    );
  });
});
