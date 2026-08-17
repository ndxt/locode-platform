/** @vitest-environment jsdom */
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { PermissionGrantMatrixView } from './PermissionGrantMatrixView';
import { usePermissionState } from '../permission-state';

vi.mock('../permission-state', () => ({
  usePermissionState: vi.fn(),
}));

vi.mock('./GrantRoleFilter', () => ({
  GrantRoleFilter: () => <div data-testid="grant-role-filter" />,
}));

vi.mock('./GrantMatrixTable', () => ({
  GrantMatrixTable: ({
    rows,
    onChange,
  }: {
    rows: Array<{ kind?: string }>;
    onChange: (grantMap: Map<string, Set<string>>) => void;
  }) => (
    <button
      type="button"
      onClick={() =>
        onChange(
          rows[0]?.kind === 'api-group'
            ? new Map([['api-1', new Set(['role-1'])]])
            : new Map([['menu-1', new Set(['role-1'])]]),
        )
      }
    >
      {rows[0]?.kind === 'api-group' ? 'apply-api-grant' : 'apply-menu-grant'}
    </button>
  ),
}));

const mockedUsePermissionState = vi.mocked(usePermissionState);

function findButton(label: string): HTMLButtonElement | null {
  return Array.from(document.querySelectorAll('button')).find(
    (element): element is HTMLButtonElement => element.textContent?.trim() === label,
  ) ?? null;
}

function findTab(label: string): HTMLElement | null {
  return Array.from(document.querySelectorAll('[role="tab"]')).find(
    (element): element is HTMLElement => element.textContent?.trim() === label,
  ) ?? null;
}

describe('PermissionGrantMatrixView', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.innerHTML = '';
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    globalThis.ResizeObserver = class ResizeObserver {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    } as typeof ResizeObserver;
    window.matchMedia =
      window.matchMedia ||
      ((query: string) =>
        ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as MediaQueryList);
  });

  it('removes reset/save actions and applies menu/api changes immediately', () => {
    const setMenuRoleGrants = vi.fn();
    const setApiGrants = vi.fn();
    mockedUsePermissionState.mockReturnValue({
      roles: [
        {
          id: 'role-1',
          name: '管理员',
          code: 'admin',
          kind: 'normal',
          status: 'enabled',
          description: '',
          remark: '',
          order: 1,
          userIds: [],
        },
      ],
      menus: [
        {
          id: 'menu-1',
          parentId: null,
          name: '菜单一',
          order: 1,
          status: 'enabled',
          route: '/menu-1',
          component: '',
          permission: 'menu:read',
          icon: '',
          visible: true,
          cache: true,
          external: false,
          externalUrl: '',
          openMode: 'internal',
          remark: '',
        },
      ],
      apiResources: [
        {
          id: 'api-1',
          group: '系统接口',
          name: '查询接口',
          method: 'GET',
          path: '/api-1',
          permission: 'api:read',
          description: '',
        },
      ],
      menuRoleGrants: [],
      apiGrants: [],
      users: [],
      apiResourcesLoaded: true,
      dataScopeOptions: [],
      dataScopes: [],
      setRoles: vi.fn(),
      setUsers: vi.fn(),
      setMenuRoleGrants,
      setApiGrants,
      setDataScopes: vi.fn(),
    });

    act(() => {
      root.render(<PermissionGrantMatrixView context={{} as PluginContext} />);
    });

    expect(findButton('重置')).toBeNull();
    expect(findButton('保存权限')).toBeNull();

    act(() => {
      findButton('apply-menu-grant')?.click();
    });
    expect(setMenuRoleGrants).toHaveBeenCalledWith([{ menuId: 'menu-1', roleIds: ['role-1'] }]);

    act(() => {
      findTab('接口权限')?.click();
    });
    act(() => {
      findButton('apply-api-grant')?.click();
    });
    expect(setApiGrants).toHaveBeenCalledWith([{ roleId: 'role-1', apiIds: ['api-1'] }]);

    act(() => {
      root.unmount();
    });
  });
});
