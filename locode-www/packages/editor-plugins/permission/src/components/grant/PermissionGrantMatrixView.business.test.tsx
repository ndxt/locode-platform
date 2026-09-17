/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { PermissionGrantMatrixView } from './PermissionGrantMatrixView';
import {
  usePermissionState,
  refreshPermissionApiResources,
  refreshRoleApiPowerGrant,
} from '../permission-state';

vi.mock('../permission-state', () => ({
  usePermissionState: vi.fn(),
  refreshPermissionApiResources: vi.fn(async () => {}),
  refreshRoleApiPowerGrant: vi.fn(async () => {}),
}));

let root: Root;
let container: HTMLDivElement;
beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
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
beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
});

const byLabel = (label: string) => container.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
const api = (id: string) => ({
  id,
  moduleId: 'business',
  name: id,
  group: '订单/查询',
  method: 'GET',
  path: `/${id}`,
  permission: id,
  description: '',
});

async function setup(loaded = true, visible = true, builtIns = false) {
  const state = {
    roles: [{ id: 'reader', name: '读者', code: 'reader', kind: 'normal' }],
    menus: [{ id: 'business', name: '业务一', parentId: null, visible }],
    apiResources: [api('existing-api'), api('new-api')],
    apiResourcesLoaded: loaded,
    apiGrants: [{ roleId: 'reader', apiIds: ['existing-api'], fingerprint: 'snapshot' }],
    menuRoleGrants: [{ menuId: 'business', roleIds: ['reader'] }],
    dataScopes: [
      { roleId: 'reader', apiId: 'existing-api', mode: 'scopes', scopeCodes: ['own-unit'] },
    ],
    setMenuRoleGrants: vi.fn(),
    setApiGrants: vi.fn(),
  };
  if (builtIns)
    state.roles.push(
      { id: 'anonymous', code: 'anonymous', name: '匿名角色', kind: 'anonymous' },
      { id: 'public', code: 'public', name: '公共角色', kind: 'public' },
    );
  vi.mocked(usePermissionState).mockReturnValue(state as any);
  const execute = vi.fn(async () => undefined);
  const context = {
    backend: { applicationId: 'app', request: vi.fn() },
    commands: { execute },
  } as unknown as PluginContext;
  await act(async () => root.render(<PermissionGrantMatrixView context={context} />));
  return { execute, state };
}

describe('business/API permission matrix', () => {
  it('leaves built-in role filters unchecked until explicitly selected', async () => {
    const { execute } = await setup(true, true, true);
    const filters = Array.from(container.querySelectorAll('.permission-grant-role-filter__item'));
    for (const name of ['匿名角色', '公共角色']) {
      const filter = filters.find((item) => item.textContent?.includes(name))!;
      expect(filter.querySelector<HTMLInputElement>('input')!.checked).toBe(false);
      expect(byLabel(`业务一 / ${name}`)).toBeNull();
    }
    const anonymous = filters.find((item) => item.textContent?.includes('匿名角色'))!;
    await act(async () => anonymous.querySelector<HTMLInputElement>('input')!.click());
    expect(byLabel('业务一 / 匿名角色')).not.toBeNull();
    expect(execute).not.toHaveBeenCalled();
  });
  it('blocks edits until both the directory inventory and role snapshot have refreshed', async () => {
    await setup();
    let finish!: () => void;
    vi.mocked(refreshRoleApiPowerGrant).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    await act(async () => byLabel('刷新权限').click());
    expect(refreshPermissionApiResources).toHaveBeenCalled();
    expect((byLabel('业务一 / 读者') as HTMLInputElement).disabled).toBe(true);
    await act(async () => finish());
    expect((byLabel('业务一 / 读者') as HTMLInputElement).disabled).toBe(false);
  });

  it('keeps business visibility and API selection separate, retaining existing data scopes on save', async () => {
    const { execute } = await setup(true, false);
    expect(container.textContent).toContain('业务一 (2)');
    expect((byLabel('业务一 / 读者') as HTMLInputElement).disabled).toBe(true);
    await act(async () => byLabel('业务一 / 读者').click());
    expect(execute).not.toHaveBeenCalled();
    expect(byLabel('new-api / 读者')).toBeNull();
    await act(async () => byLabel('展开业务一的接口').click());
    expect(execute).not.toHaveBeenCalled();
    expect((byLabel('new-api / 读者') as HTMLInputElement).disabled).toBe(false);
    await act(async () => byLabel('new-api / 读者').click());
    expect(execute).toHaveBeenCalledWith('permission.role.saveApiDataPermissions', {
      roleId: 'reader',
      menuIds: ['business'],
      apiIds: ['existing-api', 'new-api'],
      dataScopes: [
        { roleId: 'reader', apiId: 'existing-api', mode: 'scopes', scopeCodes: ['own-unit'] },
        { roleId: 'reader', apiId: 'new-api', mode: 'all', scopeCodes: [] },
      ],
    });
    await act(async () => byLabel('折叠业务一的接口').click());
    expect(byLabel('new-api / 读者')).toBeNull();
  });

  it('changes business grants without revoking APIs or their scope filters', async () => {
    const { execute } = await setup();
    await act(async () => byLabel('业务一 / 读者').click());
    expect(execute).toHaveBeenCalledWith('permission.role.saveApiDataPermissions', {
      roleId: 'reader',
      menuIds: [],
      apiIds: ['existing-api'],
      dataScopes: [
        { roleId: 'reader', apiId: 'existing-api', mode: 'scopes', scopeCodes: ['own-unit'] },
      ],
    });
  });

  it('uses the same API grants in the workspace directory view and collapses child directories', async () => {
    await setup();
    const tab = [...container.querySelectorAll<HTMLElement>('[role="tab"]')].find(
      (node) => node.textContent === '接口权限',
    )!;
    await act(async () => tab.click());
    expect((byLabel('existing-api / 读者') as HTMLInputElement).checked).toBe(true);
    await act(async () => byLabel('折叠订单的接口').click());
    expect(byLabel('existing-api / 读者')).toBeNull();
    expect(byLabel('折叠查询的接口')).toBeNull();
  });

  it('blocks grant edits while the complete API inventory is unavailable', async () => {
    const { execute } = await setup(false);
    expect((byLabel('业务一 / 读者') as HTMLInputElement).disabled).toBe(true);
    await act(async () => byLabel('业务一 / 读者').click());
    expect(execute).not.toHaveBeenCalled();
  });
});
