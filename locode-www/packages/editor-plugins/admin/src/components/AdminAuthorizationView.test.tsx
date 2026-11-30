import React, { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminPageModule } from '../admin-page-modules';
import { AdminAuthorizationView } from './AdminAuthorizationView';
import { AdminDeptUserView } from './AdminDeptUserView';
import { AdminSystemUserView } from './AdminSystemUserView';

const feedback = vi.hoisted(() => ({ warning: vi.fn(), error: vi.fn(), success: vi.fn() }));
const form = vi.hoisted(() => ({
  setFieldsValue: vi.fn(),
  resetFields: vi.fn(),
  validateFields: vi.fn(),
}));

vi.mock('../i18n', () => ({ adminText: (key: string) => key, useAdminLocale: () => 'en-US' }));
vi.mock('@shenbi/i18n', () => ({ useLocaleFormErrors: vi.fn() }));
vi.mock('../admin-host', () => ({ invokeAdminHostAction: vi.fn() }));
vi.mock('@shenbi/editor-ui', () => ({
  ResizableSplitPane: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('../block/AdminUsersBlock', () => ({
  AdminUsersBlock: ({ onChange }: { onChange: (value: string) => void }) => (
    <button onClick={() => onChange('fixture-user')}>select fixture user</button>
  ),
}));
vi.mock('../block/AdminRolesBlock', () => ({
  AdminRolesBlock: ({ onChange }: { onChange: (value: string) => void }) => (
    <button onClick={() => onChange('fixture-role')}>select fixture role</button>
  ),
}));
vi.mock('../block/AdminDictsBlock', () => ({ AdminDictsBlock: () => null }));
vi.mock('../block/AdminUnitsBlock', () => ({ AdminUnitsBlock: () => null }));
vi.mock('../block/AdminTreeBlock', () => ({ AdminTreeBlock: () => null }));
vi.mock('../block/AdminPaginatedBlock', () => ({
  AdminPaginatedBlock: ({ children }: { children: (pagination: object) => ReactNode }) => (
    <>{children({})}</>
  ),
}));
vi.mock('antd', () => {
  const Input = ({ value, onChange, readOnly }: React.ComponentProps<'input'>) => (
    <input value={value} onChange={onChange} readOnly={readOnly || !onChange} />
  );
  const Wrapper = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  return {
    App: { useApp: () => ({ message: feedback }) },
    message: feedback,
    Button: ({
      children,
      onClick,
      disabled,
      icon,
    }: React.ComponentProps<'button'> & { icon?: ReactNode }) => (
      <button onClick={onClick} disabled={disabled}>
        {icon}
        {children}
      </button>
    ),
    Input: Object.assign(Input, { TextArea: Input, Password: Input }),
    InputNumber: Input,
    Checkbox: Wrapper,
    Radio: { Group: Wrapper },
    Switch: () => null,
    Empty: () => null,
    Tag: Wrapper,
    Modal: ({ open, children }: { open: boolean; children: ReactNode }) =>
      open ? <div>{children}</div> : null,
    Form: Object.assign(Wrapper, { Item: Wrapper, useForm: () => [form] }),
    Select: () => null,
    Tooltip: ({ title, children }: { title: string; children: ReactNode }) => (
      <span data-tooltip={title}>{children}</span>
    ),
    Popconfirm: ({ children }: { children: ReactNode }) => <>{children}</>,
    Spin: ({ children }: { children: ReactNode }) => <>{children}</>,
    Tree: () => null,
    DatePicker: { RangePicker: () => <input type="date" /> },
    Tabs: ({
      activeKey,
      items,
      tabBarExtraContent,
      onChange,
    }: {
      activeKey: string;
      items: Array<{ key: string; label?: ReactNode; children?: ReactNode }>;
      tabBarExtraContent: ReactNode;
      onChange?: (key: string) => void;
    }) => (
      <>
        {items.map((item) => (
          <button key={item.key} onClick={() => onChange?.(item.key)}>
            {item.label}
          </button>
        ))}
        {tabBarExtraContent}
        {items.find((item) => item.key === activeKey)?.children}
      </>
    ),
    Table: ({
      columns,
      dataSource,
    }: {
      columns: Array<{
        title: ReactNode;
        key?: string;
        dataIndex?: string;
        render?: (value: unknown, row: Record<string, unknown>) => ReactNode;
      }>;
      dataSource: Array<Record<string, unknown>>;
    }) => (
      <table>
        <thead>
          <tr>
            {columns.map((column, i) => (
              <th key={i}>{column.title}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dataSource.map((row) => (
            <tr key={String(row.key)}>
              {columns.map((column, i) => (
                <td key={i}>
                  {column.render
                    ? column.render(row[column.dataIndex ?? ''], row)
                    : String(row[column.dataIndex ?? ''] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    ),
  };
});

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  vi.mocked(invokeAdminHostAction).mockImplementation(async (_context, _module, action) => ({
    ok: true,
    data:
      action === 'list'
        ? [{ roleCode: 'fixture-role', roleName: 'Fixture role' }]
        : action === 'listUserOptions'
          ? [{ userCode: 'fixture-user', userName: 'Fixture user', loginName: 'fixture-login' }]
          : [],
  }));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it('adds a role member without validity dates or an audit timestamp in the request', async () => {
  const pluginContext = { id: 'role-membership-contract' } as PluginContext;
  const pageModule = getAdminPageModule('admin.application.authorization')!;
  expect(pageModule).toBeDefined();
  await act(async () =>
    root.render(
      <AdminAuthorizationView
        pageModule={pageModule}
        pluginContext={pluginContext}
        runtimeContext={{ topUnit: 'fixture-tenant' }}
      />,
    ),
  );
  expect(container.textContent).not.toContain('effectiveDate');
  await act(async () =>
    container.querySelector<HTMLButtonElement>('[data-tooltip="addRoleUser"] button')!.click(),
  );
  expect(container.querySelector('input[type="date"]')).toBeNull();
  const userButton = Array.from(container.querySelectorAll('button')).find(
    (button) => button.textContent === 'select fixture user',
  )!;
  await act(async () => userButton.click());
  await act(async () =>
    container.querySelector<HTMLButtonElement>('[data-tooltip="save"] button')!.click(),
  );
  expect(invokeAdminHostAction).toHaveBeenCalledWith(pluginContext, pageModule, 'addRoleUser', {
    record: {
      roleCode: 'fixture-role',
      roleName: 'Fixture role',
      userCode: 'fixture-user',
      userName: 'Fixture user',
      loginName: 'fixture-login',
      changeDesc: '',
    },
  });
  expect(feedback.warning).not.toHaveBeenCalled();
  expect(feedback.error).not.toHaveBeenCalled();
});

async function clickTooltip(title: string) {
  const button = container.querySelector<HTMLButtonElement>(`[data-tooltip="${title}"] button`);
  expect(button).not.toBeNull();
  expect(button!.disabled).toBe(false);
  await act(async () => button!.click());
}

for (const viewId of ['admin.system.user', 'admin.dept.user'] as const) {
  it(`${viewId} creates and edits role membership without forwarding date or audit fields`, async () => {
    const userCode = `fixture-user-${viewId}`;
    const user = { userCode, userName: 'Fixture user', loginName: 'fixture-login' };
    vi.mocked(invokeAdminHostAction).mockImplementation(
      async (_context, _module, action, params) => {
        if (action === 'detail') return { ok: true, data: user };
        if (action === 'list') {
          if (params?.scope === 'userRoles') {
            return {
              ok: true,
              data: [
                {
                  userRoleId: 'fixture-relation',
                  roleCode: 'fixture-role',
                  roleName: 'Fixture role',
                  changeDesc: 'Fixture note',
                  obtainDate: '2026-01-01',
                  secedeDate: '2026-12-31',
                  createTime: '2026-01-01 09:00:00',
                },
              ],
            };
          }
          if (params?.scope === 'userUnits') return { ok: true, data: [] };
          return {
            ok: true,
            data:
              viewId === 'admin.system.user'
                ? [user]
                : [{ unitCode: 'fixture-unit', unitName: 'Fixture unit', unitUsers: [user] }],
          };
        }
        return { ok: true, data: [] };
      },
    );
    const pluginContext = { id: `membership-contract-${viewId}` } as PluginContext;
    const pageModule = getAdminPageModule(viewId)!;
    expect(pageModule).toBeDefined();
    await act(async () =>
      root.render(
        viewId === 'admin.system.user' ? (
          <AdminSystemUserView
            pageModule={pageModule}
            pluginContext={pluginContext}
            runtimeContext={{ topUnit: 'fixture-tenant', tenantRole: 'tenantOwner' }}
          />
        ) : (
          <AdminDeptUserView pageModule={pageModule} pluginContext={pluginContext} />
        ),
      ),
    );
    const roleTab = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'userRoles',
    );
    expect(roleTab).toBeDefined();
    await act(async () => roleTab!.click());
    expect(container.textContent).not.toContain('validityPeriod');
    await clickTooltip('addUserRole');
    expect(container.querySelector('input[type="date"]')).toBeNull();
    const roleButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'select fixture role',
    );
    expect(roleButton).toBeDefined();
    await act(async () => roleButton!.click());
    await clickTooltip('saveRoleRelation');
    expect(invokeAdminHostAction).toHaveBeenCalledWith(pluginContext, pageModule, 'create', {
      scope: 'userRoles',
      record: { userCode, roleCode: 'fixture-role', changeDesc: '' },
    });
    await clickTooltip('editRoleRelation');
    expect(container.querySelector('input[type="date"]')).toBeNull();
    await clickTooltip('saveRoleRelation');
    expect(invokeAdminHostAction).toHaveBeenCalledWith(pluginContext, pageModule, 'update', {
      scope: 'userRoles',
      record: {
        userRoleId: 'fixture-relation',
        userCode,
        roleCode: 'fixture-role',
        changeDesc: 'Fixture note',
      },
    });
    expect(feedback.warning).not.toHaveBeenCalled();
    expect(feedback.error).not.toHaveBeenCalled();
  });
}
