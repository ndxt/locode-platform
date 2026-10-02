/** @vitest-environment jsdom */
import { StrictMode, act } from 'react';
import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@shenbi/editor-ui', () => ({
  ResizableSplitPane: ({ left, right }: { left: ReactNode; right: ReactNode }) => (
    <div>
      {left}
      {right}
    </div>
  ),
}));

import { MenuManagementView, type BackendRequestOptions } from './MenuManagementView';
import { PermissionGrantMatrixView } from './grant/PermissionGrantMatrixView';
import { getPermissionStateSnapshot, permissionStateTestSupport } from './permission-state';

let currentRoot: Root | undefined;
let currentContainer: HTMLDivElement | undefined;

class ResizeObserverMock {
  observe() {}
  disconnect() {}
  unobserve() {}
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
});

afterEach(() => {
  if (currentRoot) {
    act(() => currentRoot?.unmount());
  }
  currentContainer?.remove();
  currentRoot = undefined;
  currentContainer = undefined;
  vi.restoreAllMocks();
});

async function flushEffects() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => window.setTimeout(resolve, 0));
  });
}

function createMenuManagementContext(
  request: (path: string, options?: BackendRequestOptions) => Promise<unknown>,
  notifications = {
    success: vi.fn(),
    warning: vi.fn(),
  },
): PluginContext {
  return {
    backend: {
      captureProjectGeneration: () => '9007199254740993',
      applicationId: 'app-1',
      topUnit: 'tenant-1',
      userCode: 'tester',
      request,
    },
    filesystem: {
      queryFileOptions: (type) =>
        type === 'page'
          ? [
              {
                label: '日志页面',
                rawValue: 'node-log',
                remoteId: 'page-log',
                filePath: '/log.page.json',
              },
            ]
          : [],
    },
    notifications,
  };
}

async function renderMenuManagementView(
  request: (path: string, options?: BackendRequestOptions) => Promise<unknown>,
) {
  const notifications = {
    success: vi.fn(),
    warning: vi.fn(),
  };
  const context = createMenuManagementContext(request, notifications);

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  currentRoot = root;
  currentContainer = container;

  await act(async () => {
    root.render(<MenuManagementView context={context} />);
  });
  await flushEffects();
  await flushEffects();
  return { container, notifications, root, context };
}

function clickElement(element: Element) {
  act(() => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

function setInputValue(input: HTMLInputElement, value: string) {
  act(() => {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    descriptor?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function pressKey(input: HTMLInputElement, key: string) {
  act(() => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
}

function findButtonByLabel(container: HTMLElement, label: string): HTMLButtonElement {
  const button = container.querySelector(`button[aria-label="${label}"]`);
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`Button not found: ${label}`);
  }
  return button;
}

function findPendingInput(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector('input[placeholder="输入业务名称，回车保存"]');
  if (!(input instanceof HTMLInputElement)) {
    throw new Error('Pending create input not found');
  }
  return input;
}

function findBackendCall(
  request: ReturnType<typeof vi.fn>,
  path: string,
  method?: string,
): [string, BackendRequestOptions | undefined] | undefined {
  return request.mock.calls.find(([callPath, options]) => {
    if (callPath !== path) {
      return false;
    }
    return method ? (options as BackendRequestOptions | undefined)?.method === method : true;
  }) as [string, BackendRequestOptions | undefined] | undefined;
}

function isPermissionStateBootstrapRequest(path: string): boolean {
  return (
    path === '/sys/power/topUnitRole/tenant-1' ||
    path === '/sys/user' ||
    path.startsWith('/sys/power/roleUser/') ||
    path.startsWith('/sys/power/rolePower/api/')
  );
}

describe('MenuManagementView pending menu create', () => {
  it('refreshes page choices behind a stable filesystem proxy and replaces an invalid binding with the artifact ID', async () => {
    const request = vi.fn(async (path: string, options?: BackendRequestOptions) => {
      if (path === '/app/module/list/app-1')
        return [
          { moduleId: 'first', moduleName: '业务甲', pageCode: 'old-node', isInToolbar: 'T' },
        ];
      if (path === '/app/module' && options?.method === 'PUT') return options.body;
      return [];
    });
    const { container, context, root } = await renderMenuManagementView(request);
    let available = false;
    context.filesystem!.queryFileOptions = (type) =>
      available && type === 'page'
        ? [
            {
              label: '新页面',
              rawValue: 'new-node',
              remoteId: 'new-artifact',
              filePath: '/订单/新页面.page.json',
            },
          ]
        : [];
    await act(async () => root.render(<MenuManagementView context={context} />));
    expect(container.textContent).toContain('绑定无效');
    available = true;
    await act(async () => {
      container
        .querySelector('#component')!
        .dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    await flushEffects();
    const choice = Array.from(document.querySelectorAll('.ant-select-item-option')).find((el) =>
      el.textContent?.includes('新页面'),
    );
    expect(choice?.textContent).toContain('/订单/新页面.page.json');
    clickElement(choice!);
    clickElement(findButtonByLabel(container, '保存'));
    await flushEffects();
    expect(findBackendCall(request, '/app/module', 'PUT')?.[1]?.body).toMatchObject({
      pageCode: 'new-artifact',
    });
  });
  it('reports page option errors and supports retry without changing the menu draft', async () => {
    const request = vi.fn(async (path: string) =>
      path === '/app/module/list/app-1'
        ? [{ moduleId: 'first', moduleName: '业务甲', isInToolbar: 'T' }]
        : [],
    );
    const { container, context, root } = await renderMenuManagementView(request);
    context.filesystem!.queryFileOptions = () => {
      throw new Error('目录未就绪');
    };
    await act(async () => root.render(<MenuManagementView context={context} />));
    expect(container.textContent).toContain('页面列表读取失败：目录未就绪');
    context.filesystem!.queryFileOptions = () => [];
    clickElement(
      Array.from(container.querySelectorAll('button')).find((el) =>
        el.textContent?.includes('刷新页面选项'),
      )!,
    );
    await flushEffects();
    await vi.waitFor(async () => {
      await flushEffects();
      expect(container.textContent).not.toContain('页面列表读取失败');
    });
    expect(container.querySelector<HTMLInputElement>('#name')!.value).toBe('业务甲');
  });
  it('reorders siblings immediately after saving order and keeps position after renaming', async () => {
    const request = vi.fn(async (path: string, options?: BackendRequestOptions) => {
      if (path === '/app/module/list/app-1')
        return [
          { moduleId: 'first', moduleName: '业务甲', orderInd: 1, isInToolbar: 'T' },
          { moduleId: 'second', moduleName: '业务乙', orderInd: 2, isInToolbar: 'T' },
          { moduleId: 'third', moduleName: '业务丙', orderInd: 3, isInToolbar: 'T' },
        ];
      if (path === '/app/module' && options?.method === 'PUT') return options.body;
      return [];
    });
    const { container } = await renderMenuManagementView(request);
    const names = () =>
      Array.from(container.querySelectorAll('.permission-menu-table__name'))
        .map((row) => row.textContent ?? '')
        .join('|');
    setInputValue(container.querySelector<HTMLInputElement>('input[id="order"]')!, '2.5');
    clickElement(findButtonByLabel(container, '保存'));
    await flushEffects();
    expect(findBackendCall(request, '/app/module', 'PUT')?.[1]?.body).toMatchObject({
      orderInd: 2.5,
    });
    expect(names().indexOf('业务乙')).toBeLessThan(names().indexOf('业务甲'));
    expect(names().indexOf('业务甲')).toBeLessThan(names().indexOf('业务丙'));
    setInputValue(container.querySelector<HTMLInputElement>('input[id="name"]')!, '业务甲改名');
    clickElement(findButtonByLabel(container, '保存'));
    await flushEffects();
    expect(names().indexOf('业务乙')).toBeLessThan(names().indexOf('业务甲改名'));
    expect(names().indexOf('业务甲改名')).toBeLessThan(names().indexOf('业务丙'));
  });

  it('shows non-menu businesses and preserves module type and backend fields when saving', async () => {
    const request = vi.fn(async (path: string, options?: BackendRequestOptions) => {
      if (path === '/app/module/list/app-1')
        return [
          {
            moduleId: 'business-common',
            applicationId: 'app-1',
            preModuleId: 'app-1',
            moduleName: '日志业务',
            moduleType: 'L',
            isInToolbar: 'F',
            pageCode: 'page-log',
          },
        ];
      if (path === '/app/module' && options?.method === 'PUT') return options.body;
      return [];
    });
    const { container } = await renderMenuManagementView(request);
    expect(container.textContent).toContain('日志业务');
    expect(request).toHaveBeenCalledWith('/app/module/list/app-1', undefined);
    const input = container.querySelector<HTMLInputElement>('input[id="name"]')!;
    setInputValue(input, '日志业务新名称');
    clickElement(findButtonByLabel(container, '保存'));
    await flushEffects();
    expect(findBackendCall(request, '/app/module', 'PUT')?.[1]?.body).toMatchObject({
      moduleId: 'business-common',
      moduleName: '日志业务新名称',
      moduleType: 'L',
      preModuleId: 'app-1',
      isInToolbar: 'F',
      pageCode: 'page-log',
    });
  });

  it('blocks a legacy node binding then saves the selected artifact ID exactly once', async () => {
    const request = vi.fn(async (path: string, options?: BackendRequestOptions) => {
      if (path === '/app/module/list/app-1')
        return [
          {
            moduleId: 'menu',
            applicationId: 'app-1',
            moduleName: '旧菜单',
            moduleType: 'O',
            pageCode: 'node-log',
            isInToolbar: 'T',
          },
        ];
      if (path === '/app/module' && options?.method === 'PUT') return options.body;
      return [];
    });
    const { container } = await renderMenuManagementView(request);
    expect(container.textContent).toContain('重新选择');
    clickElement(findButtonByLabel(container, '保存'));
    await flushEffects();
    expect(findBackendCall(request, '/app/module', 'PUT')).toBeUndefined();
    const select = container.querySelector('#component')!;
    act(() => {
      select.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    await flushEffects();
    const option = Array.from(document.querySelectorAll('.ant-select-item-option')).find(
      (el) =>
        el.textContent?.includes('日志页面') &&
        !el.classList.contains('ant-select-item-option-disabled'),
    );
    expect(option).toBeDefined();
    clickElement(option!);
    await flushEffects();
    clickElement(findButtonByLabel(container, '保存'));
    await flushEffects();
    const writes = request.mock.calls.filter(
      ([path, options]) => path === '/app/module' && options?.method === 'PUT',
    );
    expect(writes).toHaveLength(1);
    expect(writes[0]?.[1]?.body).toMatchObject({ pageCode: 'page-log' });
  });

  it('shows two newly saved menus in authorization management without reloading the application', async () => {
    const moduleRows: Record<string, unknown>[] = [];
    const request = vi.fn(async (path: string, options?: BackendRequestOptions) => {
      if (path === '/app/module/list/app-1') return [...moduleRows];
      if (path === '/app/module' && options?.method === 'POST') {
        const saved = {
          ...(options.body as Record<string, unknown>),
          moduleId: `saved-${moduleRows.length + 1}`,
        };
        moduleRows.push(saved);
        return saved;
      }
      return [];
    });
    await permissionStateTestSupport.reloadBackend(createMenuManagementContext(request));
    const { container, root, context } = await renderMenuManagementView(request);

    for (const name of ['新增业务一', '新增业务二']) {
      clickElement(findButtonByLabel(container, '新增业务'));
      await flushEffects();
      expect(getPermissionStateSnapshot().menus).toHaveLength(moduleRows.length);
      const input = findPendingInput(container);
      setInputValue(input, name);
      pressKey(input, 'Enter');
      await flushEffects();
    }

    await act(async () => {
      root.render(<PermissionGrantMatrixView context={context} />);
    });
    await flushEffects();

    expect(container.textContent).toContain('新增业务一');
    expect(container.textContent).toContain('新增业务二');
    expect(getPermissionStateSnapshot().menus.map((menu) => menu.id)).toEqual([
      'saved-1',
      'saved-2',
    ]);
  });

  it('applies MCP menu focus only after the matching refresh has loaded', async () => {
    let menuListRead = 0;
    const request = vi.fn(async (path: string, options?: BackendRequestOptions) => {
      if (path === '/app/module/list/app-1' && options?.query?.onlyMenu !== true) {
        menuListRead += 1;
        return [
          {
            moduleId: 'parent-menu',
            applicationId: 'app-1',
            preModuleId: 'app-1',
            moduleName: '父菜单',
            orderInd: 1,
            isInToolbar: 'T',
          },
          ...(menuListRead === 2
            ? [
                {
                  moduleId: 'created-menu',
                  applicationId: 'app-1',
                  preModuleId: 'parent-menu',
                  moduleName: 'MCP 新建业务',
                  orderInd: 1,
                  isInToolbar: 'T',
                },
              ]
            : []),
          {
            moduleId: 'other-menu',
            applicationId: 'app-1',
            preModuleId: 'app-1',
            moduleName: '其他菜单',
            orderInd: 2,
            isInToolbar: 'T',
          },
        ];
      }
      if (path === '/app/module/list/app-1') return [];
      if (path === '/sys/power/appRole/app-1') return [];
      if (path.startsWith('/sys/power/rolePower/api/')) return [];
      if (isPermissionStateBootstrapRequest(path)) return [];
      throw new Error(`Unexpected request: ${path}`);
    });
    const context = createMenuManagementContext(request);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    currentRoot = root;
    currentContainer = container;

    await act(async () => {
      root.render(<MenuManagementView context={context} refreshKey={1} />);
    });
    await flushEffects();
    await flushEffects();

    await act(async () => {
      root.render(
        <MenuManagementView
          context={context}
          refreshKey={2}
          focusMenuId="created-menu"
          fallbackFocusMenuId="parent-menu"
        />,
      );
    });
    await flushEffects();
    await flushEffects();

    expect(menuListRead).toBe(2);
    expect(container.querySelector<HTMLElement>('[data-menu-id="created-menu"]')).not.toBeNull();
    const selected = container.querySelector<HTMLElement>('.permission-menu-table__row--selected');
    expect(selected?.dataset.menuId).toBe('created-menu');
    expect(container.querySelector<HTMLElement>('[data-menu-id="parent-menu"]')).not.toBeNull();

    await act(async () => {
      root.render(
        <MenuManagementView
          context={context}
          refreshKey={3}
          focusMenuId="created-menu"
          fallbackFocusMenuId="parent-menu"
        />,
      );
    });
    await flushEffects();
    await flushEffects();

    const fallback = container.querySelector<HTMLElement>('.permission-menu-table__row--selected');
    expect(fallback?.dataset.menuId).toBe('parent-menu');
  });

  it('dedupes backend menu loading under StrictMode remounts', async () => {
    let resolveMenuList: ((value: unknown[]) => void) | undefined;
    const menuListPromise = new Promise<unknown[]>((resolve) => {
      resolveMenuList = resolve;
    });
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/list/app-1') {
        return await menuListPromise;
      }
      if (path === '/sys/power/appRole/app-1') {
        return [];
      }
      if (isPermissionStateBootstrapRequest(path)) {
        return [];
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    currentRoot = root;
    currentContainer = container;

    await act(async () => {
      root.render(
        <StrictMode>
          <MenuManagementView context={createMenuManagementContext(request)} />
        </StrictMode>,
      );
    });
    await flushEffects();

    const menuListCalls = request.mock.calls.filter(
      ([path, options]) =>
        path === '/app/module/list/app-1' &&
        (options as BackendRequestOptions | undefined)?.query?.onlyMenu !== true,
    );
    expect(menuListCalls).toHaveLength(1);

    resolveMenuList?.([]);
    await flushEffects();
  });

  it('does not query stale selected menu permissions while backend menus are loading', async () => {
    let resolveMenuList: ((value: unknown[]) => void) | undefined;
    const menuListPromise = new Promise<unknown[]>((resolve) => {
      resolveMenuList = resolve;
    });
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/list/app-1') {
        return await menuListPromise;
      }
      if (path === '/sys/power/appRole/app-1') {
        return [];
      }
      if (path.startsWith('/dde/info/draft/module/')) {
        return [];
      }
      if (isPermissionStateBootstrapRequest(path)) {
        return [];
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    currentRoot = root;
    currentContainer = container;

    await act(async () => {
      root.render(<MenuManagementView context={createMenuManagementContext(request)} />);
    });
    await flushEffects();
    await flushEffects();

    expect(request.mock.calls.some(([path]) => path === '/dde/info/draft/module/system-menu')).toBe(
      false,
    );

    resolveMenuList?.([]);
    await flushEffects();
  });

  it('does not reload backend menus when the plugin context object is recreated', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/list/app-1') {
        return [];
      }
      if (path === '/sys/power/appRole/app-1') {
        return [];
      }
      if (isPermissionStateBootstrapRequest(path)) {
        return [];
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const notifications = {
      success: vi.fn(),
      warning: vi.fn(),
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    currentRoot = root;
    currentContainer = container;

    await act(async () => {
      root.render(
        <MenuManagementView context={createMenuManagementContext(request, notifications)} />,
      );
    });
    await flushEffects();
    await flushEffects();

    await act(async () => {
      root.render(
        <MenuManagementView context={createMenuManagementContext(request, notifications)} />,
      );
    });
    await flushEffects();
    await flushEffects();

    const menuListCalls = request.mock.calls.filter(
      ([path, options]) =>
        path === '/app/module/list/app-1' &&
        (options as BackendRequestOptions | undefined)?.query?.onlyMenu !== true,
    );
    expect(menuListCalls).toHaveLength(1);
  });

  it('creates a root menu only after pressing Enter with the entered name', async () => {
    const request = vi.fn(async (path: string, options?: BackendRequestOptions) => {
      if (path === '/app/module/list/app-1') {
        return [];
      }
      if (path === '/sys/power/appRole/app-1') {
        return [];
      }
      if (path === '/app/module' && options?.method === 'POST') {
        return options.body;
      }
      if (path.startsWith('/dde/info/draft/module/')) {
        return [];
      }
      if (path === '/dde/info/draft' && options?.method === 'POST') {
        return {};
      }
      if (path.startsWith('/dde/info/publish/')) {
        return {};
      }
      if (isPermissionStateBootstrapRequest(path)) {
        return [];
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    const { container } = await renderMenuManagementView(request);

    clickElement(findButtonByLabel(container, '新增业务'));
    await flushEffects();
    expect(findBackendCall(request, '/app/module', 'POST')).toBeUndefined();

    const input = findPendingInput(container);
    expect(input.closest('.permission-menu-table__row')?.getAttribute('draggable')).toBe('false');
    setInputValue(input, '库存菜单');
    pressKey(input, 'Enter');
    await flushEffects();
    await flushEffects();

    const modulePost = findBackendCall(request, '/app/module', 'POST');
    expect(modulePost?.[1]?.body).toEqual(
      expect.objectContaining({
        moduleId: expect.not.stringContaining('permission-menu-'),
        moduleName: '库存菜单',
        preModuleId: 'app-1',
      }),
    );
    expect(findBackendCall(request, '/dde/info/draft', 'POST')).toBeUndefined();
    expect(
      request.mock.calls.some(
        ([path]) => typeof path === 'string' && path.startsWith('/dde/info/publish/'),
      ),
    ).toBe(false);
  });

  it('creates a child menu with the parent module id as preModuleId', async () => {
    const request = vi.fn(async (path: string, options?: BackendRequestOptions) => {
      if (path === '/app/module/list/app-1') {
        return [
          {
            moduleId: 'parent-menu',
            applicationId: 'app-1',
            preModuleId: 'app-1',
            moduleName: '父菜单',
            orderInd: 1,
            isInToolbar: 'T',
          },
        ];
      }
      if (path === '/sys/power/appRole/app-1') {
        return [];
      }
      if (path === '/sys/power/rolePower/api/parent-menushow') {
        return [];
      }
      if (isPermissionStateBootstrapRequest(path)) {
        return [];
      }
      if (path === '/app/module' && options?.method === 'POST') {
        return options.body;
      }
      if (path.startsWith('/dde/info/draft/module/')) {
        return [];
      }
      if (path === '/dde/info/draft' && options?.method === 'POST') {
        return {};
      }
      if (path.startsWith('/dde/info/publish/')) {
        return {};
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    const { container } = await renderMenuManagementView(request);

    clickElement(findButtonByLabel(container, '新增子业务'));
    await flushEffects();
    const input = findPendingInput(container);
    setInputValue(input, '子菜单');
    pressKey(input, 'Enter');
    await flushEffects();
    await flushEffects();

    const modulePost = findBackendCall(request, '/app/module', 'POST');
    expect(modulePost?.[1]?.body).toEqual(
      expect.objectContaining({
        moduleName: '子菜单',
        preModuleId: 'parent-menu',
      }),
    );
  });

  it('cancels the pending create row without backend writes', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/app/module/list/app-1') {
        return [];
      }
      if (path === '/sys/power/appRole/app-1') {
        return [];
      }
      if (isPermissionStateBootstrapRequest(path)) {
        return [];
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    const { container } = await renderMenuManagementView(request);

    clickElement(findButtonByLabel(container, '新增业务'));
    await flushEffects();
    const input = findPendingInput(container);
    setInputValue(input, '不会保存');
    pressKey(input, 'Escape');
    await flushEffects();

    expect(container.querySelector('input[placeholder="输入业务名称，回车保存"]')).toBeNull();
    expect(findBackendCall(request, '/app/module', 'POST')).toBeUndefined();
    expect(findBackendCall(request, '/dde/info/draft', 'POST')).toBeUndefined();
  });
});
