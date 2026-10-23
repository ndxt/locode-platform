import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Form, type FormInstance } from 'antd';
import { changeLanguage } from '@shenbi/i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WorkspaceSettingsFields } from '../../../../packages/editor-plugins/app-settings/src/WorkspaceSettingsFields';

beforeEach(async () => {
  await changeLanguage('zh-CN');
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
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const menu = (name = '行政审批登记', id = 'menu-a') => ({
  moduleId: id,
  moduleType: 'O',
  pageCode: 'actual-page-id',
  moduleName: name,
});
function fixture(request: ReturnType<typeof vi.fn>, overrides = {}) {
  let form!: FormInstance;
  const context = { backend: { request } } as unknown as PluginContext;
  function Harness({ applicationId = 'test-app' }) {
    [form] = Form.useForm();
    return (
      <Form
        form={form}
        initialValues={{ workspace: { mode: 'tabs', restoreTabs: true, menuOverrides: overrides } }}
      >
        <WorkspaceSettingsFields context={context} applicationId={applicationId} />
      </Form>
    );
  }
  const view = render(<Harness />);
  return { view, Harness, form };
}
const expand = () => fireEvent.click(screen.getByRole('button', { name: /菜单打开策略/ }));

it('defaults to collapsed without requesting menus or losing saved overrides on section save', async () => {
  const request = vi.fn();
  const overrides = { 'menu-a': { open: 'new', refresh: true } };
  const { form } = fixture(request, overrides);
  expect(screen.getByRole('button', { name: /菜单打开策略/ })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect(screen.queryByRole('button', { name: /刷新菜单/ })).not.toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
  const values = await form.validateFields(['workspace']);
  expect(values.workspace.menuOverrides).toEqual(overrides);
});

it('loads on expansion and refreshes the menu list without resetting edited policies or folded values', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce([menu()])
    .mockResolvedValue([menu('更新后的菜单名称')]);
  const { form } = fixture(request);
  expand();
  await screen.findByRole('combobox', { name: '行政审批登记 打开方式' });
  expect(request).toHaveBeenCalledWith('/app/module/list/test-app', undefined);
  expect(screen.getByRole('columnheader', { name: '复用时刷新数据' })).toBeVisible();
  fireEvent.mouseDown(screen.getByRole('combobox', { name: '行政审批登记 打开方式' }));
  fireEvent.click(await screen.findByText('总是新开页签'));
  fireEvent.click(screen.getByRole('switch', { name: '行政审批登记 复用时刷新数据' }));
  fireEvent.click(screen.getByRole('button', { name: /刷新菜单/ }));
  await screen.findByRole('combobox', { name: '更新后的菜单名称 打开方式' });
  expect(form.getFieldValue(['workspace', 'menuOverrides', 'menu-a'])).toEqual({
    open: 'new',
    refresh: true,
  });
  expect(screen.getByRole('switch', { name: '更新后的菜单名称 复用时刷新数据' })).toBeChecked();
  expand();
  expect(screen.getByRole('button', { name: /菜单打开策略/ })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect((await form.validateFields(['workspace'])).workspace.menuOverrides['menu-a']).toEqual({
    open: 'new',
    refresh: true,
  });
});

it('retains the existing rows and policies on refresh failure and supports retrying in place', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce([menu()])
    .mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValueOnce([menu(), menu('新增菜单', 'menu-b')]);
  fixture(request, { 'menu-a': { open: 'current', refresh: true } });
  expand();
  await screen.findByRole('switch', { name: '行政审批登记 复用时刷新数据' });
  fireEvent.click(screen.getByRole('button', { name: /刷新菜单/ }));
  await screen.findByText(/菜单读取失败/);
  expect(screen.getByRole('switch', { name: '行政审批登记 复用时刷新数据' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: /刷新菜单/ }));
  await screen.findByRole('combobox', { name: '新增菜单 打开方式' });
  expect(screen.queryByText(/菜单读取失败/)).not.toBeInTheDocument();
});

it('ignores an old application request after switching to a different application', async () => {
  let finishOld!: (value: unknown) => void;
  const request = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve;
        }),
    )
    .mockResolvedValueOnce([menu('新应用菜单', 'menu-b')]);
  const { view, Harness } = fixture(request);
  expand();
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  view.rerender(<Harness applicationId="other-app" />);
  await screen.findByRole('combobox', { name: '新应用菜单 打开方式' });
  await act(async () => {
    finishOld([menu('旧应用菜单')]);
  });
  expect(screen.queryByText('旧应用菜单')).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: '新应用菜单 打开方式' })).toBeVisible();
});
