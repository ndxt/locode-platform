import { App as AntdApp } from 'antd';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAdminPageModule } from '@shenbi/editor-plugin-admin';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { AdminApplicationView } from '../../../../../packages/editor-plugins/admin/src/components/AdminApplicationView';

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
  serviceRows?: Record<string, unknown>[] | undefined;
  createLocalDatabaseData?: unknown;
  tenantRole?: string | undefined;
}

function setupView(options: SetupViewOptions = {}) {
  const pageModule = getAdminPageModule('admin.myApplications');
  expect(pageModule).toBeDefined();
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
            rows: [
              {
                applicationId: 'app-1',
                appName: 'Demo App',
                projectManager: 'manager-1',
                projectManagerName: '平台管理员',
              },
            ],
            total: 1,
          },
        };
      case 'listServices':
        return { ok: true, data: { rows: serviceRows, total: serviceRows.length } };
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
      default:
        return { ok: true, data: {} };
    }
  });
  const pluginContext: PluginContext = { commands: { execute } };
  const runtimeContext = {
    tenantRole: options.tenantRole ?? 'tenantAdmin',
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

describe('AdminApplicationView local database actions', () => {
  beforeEach(() => {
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

    await user.click(screen.getByLabelText('创建应用本地数据库'));

    await waitFor(() => expect(getActionCalls(execute)).toContain('createLocalDatabase'));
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

  it('hides the right detail panel for non-admin tenant roles', async () => {
    setupView({ tenantRole: 'developer' });
    await screen.findAllByText('Demo App');

    expect(screen.queryByText('资源配置')).toBeNull();
    expect(screen.queryByText('字典配置')).toBeNull();
    expect(document.querySelector('.admin-detail-panel')).toBeNull();
  });

  it('keeps the right detail panel visible for tenant admin roles', async () => {
    setupView({ tenantRole: 'tenantAdmin' });
    await screen.findAllByText('Demo App');

    expect(screen.getByText('资源配置')).toBeInTheDocument();
    expect(screen.getByText('字典配置')).toBeInTheDocument();
    expect(document.querySelector('.admin-detail-panel')).not.toBeNull();
  });
});
