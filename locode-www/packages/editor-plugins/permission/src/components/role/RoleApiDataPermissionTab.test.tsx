/** @vitest-environment jsdom */
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoleApiDataPermissionTab } from './RoleApiDataPermissionTab';
import { i18n } from '@shenbi/i18n';
import { refreshPermissionRoleEditor } from '../permission-state';

vi.mock('../permission-state', () => ({
  refreshPermissionRoleEditor: vi.fn(async () => {}),
  refreshDataScopeOptions: vi.fn(async () => {}),
}));
vi.mock('../datascope/DataScopeEditForm', () => ({ DataScopeEditForm: () => null }));

let root: Root;
let container: HTMLDivElement;
beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});
beforeEach(() => {
  vi.mocked(refreshPermissionRoleEditor).mockResolvedValue(undefined);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
  void i18n.changeLanguage('zh-CN');
});

function props(): ComponentProps<typeof RoleApiDataPermissionTab> {
  return {
    context: { backend: { applicationId: 'app', topUnit: 'tenant', request: vi.fn() } },
    role: {
      id: 'reader',
      code: 'reader',
      name: '读者',
      kind: 'normal',
      status: 'enabled',
      description: '',
      remark: '',
      order: 1,
      userIds: [],
      memberGrants: [],
    },
    menus: [],
    menuRoleGrants: [],
    apiResourcesLoaded: true,
    apiResources: [
      {
        id: 'api-1',
        name: '查询',
        group: '',
        method: 'GET',
        path: '/query',
        permission: '',
        description: '',
      },
    ],
    apiGrants: [{ roleId: 'reader', apiIds: ['api-1'], fingerprint: 'old' }],
    dataScopes: [{ roleId: 'reader', apiId: 'api-1', mode: 'all', scopeCodes: [] }],
    dataScopeOptions: [],
    onSave: vi.fn(async () => {}),
  };
}
const saveButton = () =>
  [...container.querySelectorAll('button')].find((button) =>
    button.textContent?.includes('保存功能与接口权限'),
  )!;
const refreshButton = () =>
  container.querySelector<HTMLButtonElement>('button[aria-label="刷新权限"]')!;

describe('role permission editor freshness', () => {
  it('changes chrome while preserving API search, grants, and the backend snapshot', async () => {
    await i18n.changeLanguage('zh-CN');
    const values = props();
    await act(async () => root.render(<RoleApiDataPermissionTab {...values} />));
    const input = container.querySelector<HTMLInputElement>(
      'input[placeholder="搜索接口、路径、方法或权限标识"]',
    )!;
    expect(input).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '查');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const refreshCalls = vi.mocked(refreshPermissionRoleEditor).mock.calls.length;
    await act(async () => {
      await i18n.changeLanguage('en-US');
    });
    expect(
      container.querySelector(
        'input[placeholder="Search APIs, paths, methods or permission identifiers"]',
      ),
    ).toBe(input);
    expect(input.value).toBe('查');
    expect(container.textContent).toContain('1 APIs selected');
    expect(container.textContent).toContain('查询');
    expect(refreshPermissionRoleEditor).toHaveBeenCalledTimes(refreshCalls);
    expect(values.onSave).not.toHaveBeenCalled();
    expect(values.context.backend?.request).not.toHaveBeenCalled();
    await act(async () => {
      await i18n.changeLanguage('zh-CN');
    });
    expect(input.value).toBe('查');
    expect(container.textContent).toContain('已选1 个 API');
  });
  it('waits for a fresh role snapshot on entry and reloads when reentering the tab', async () => {
    let finish!: () => void;
    vi.mocked(refreshPermissionRoleEditor).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const values = props();
    await act(async () => root.render(<RoleApiDataPermissionTab {...values} />));
    expect(saveButton().disabled).toBe(true);
    await act(async () => finish());
    expect(saveButton().disabled).toBe(false);
    await act(async () => root.render(<RoleApiDataPermissionTab {...values} active={false} />));
    await act(async () => root.render(<RoleApiDataPermissionTab {...values} active />));
    expect(refreshPermissionRoleEditor).toHaveBeenCalledTimes(2);
  });

  it('blocks repeated saves and edits while the first submission is pending', async () => {
    let finish!: () => void;
    const values = props();
    const onSave = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    await act(async () => root.render(<RoleApiDataPermissionTab {...values} onSave={onSave} />));
    await act(async () => {
      saveButton().click();
      saveButton().click();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveButton().disabled).toBe(true);
    expect(refreshButton().disabled).toBe(true);
    expect(
      [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')].every(
        (input) => input.disabled,
      ),
    ).toBe(true);
    await act(async () => finish());
    expect(saveButton().disabled).toBe(false);
  });

  it('offers a retry and prevents saving with a stale snapshot after refresh fails', async () => {
    vi.mocked(refreshPermissionRoleEditor).mockRejectedValueOnce(new Error('权限读取失败'));
    await act(async () => root.render(<RoleApiDataPermissionTab {...props()} />));
    expect(container.textContent).toContain('权限读取失败');
    expect(saveButton().disabled).toBe(true);
    await act(async () => refreshButton().click());
    expect(saveButton().disabled).toBe(false);
  });
});
