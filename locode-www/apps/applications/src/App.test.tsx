import '@testing-library/jest-dom/vitest';
import { act } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App, parseRuntimeRouteContext } from './App';
import type { GatewayExecutor, GatewayDownloader } from '@shenbi/engine';
import {
  APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY,
  DEFAULT_APPLICATION_LAYOUT_SETTINGS,
} from './runtime/application_pages/application-layout-settings';
import { setLocodeBootstrapAuth } from '../../locode-shell/src/locode/client';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const mocks = vi.hoisted(() => ({
  loadLocodeRuntimePageDraftDetail: vi.fn(),
  loadLocodeRuntimePageDetail: vi.fn(),
  loadLocodeRuntimeApplication: vi.fn(),
  createLocodeAuthorizedFetch: vi.fn(),
  createLocodeGatewayExecutor: vi.fn(),
  createLocodeGatewayDownloader: vi.fn(),
  locodeRequest: vi.fn(),
  runtimeFetch: vi.fn(),
  gatewayExecutor: vi.fn(),
  gatewayDownloader: vi.fn(),
  imMount: vi.fn(),
  imUnmount: vi.fn(),
  refreshSession: vi.fn(async () => false),
  authStatus: 'authenticated' as 'checking' | 'authenticated' | 'unauthenticated' | 'unavailable',
  authLdapDirectories: [] as Array<{ directoryId: string; directoryName: string }>,
  useLocodeAuth: vi.fn((_context: unknown, options?: { enabled?: boolean }) => ({
    state: {
      status: options?.enabled === false ? 'checking' : mocks.authStatus,
      ...(mocks.authStatus === 'authenticated'
        ? { user: { displayName: 'User', loginName: 'user', userCode: 'user', raw: {} } }
        : {}),
    },
    refreshSession: mocks.refreshSession,
    login: vi.fn(),
    logout: vi.fn(),
    loadCaptcha: vi.fn(async () => 'captcha-url'),
    loadLdapDirectories: vi.fn(),
    ldapDirectories: mocks.authLdapDirectories,
  })),
}));

vi.mock('./im/ApplicationIm', async () => {
  const React = await import('react');
  return {
    default: (props: { applicationId: string; topUnit: string; placement?: string }) => {
      React.useEffect(() => {
        mocks.imMount();
        return () => mocks.imUnmount();
      }, []);
      return (
        <div
          data-testid="application-im"
          data-application={props.applicationId}
          data-tenant={props.topUnit}
          data-placement={props.placement}
        />
      );
    },
  };
});

vi.mock('../../locode-shell/src/locode/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../locode-shell/src/locode/auth')>();
  return {
    ...actual,
    useLocodeAuth: mocks.useLocodeAuth,
  };
});

vi.mock('../../locode-shell/src/locode/runtime-api', () => ({
  loadLocodeRuntimePageDraftDetail: mocks.loadLocodeRuntimePageDraftDetail,
  loadLocodeRuntimePageDetail: mocks.loadLocodeRuntimePageDetail,
  loadLocodeRuntimeApplication: mocks.loadLocodeRuntimeApplication,
  createLocodeAuthorizedFetch: mocks.createLocodeAuthorizedFetch,
  createLocodeGatewayExecutor: mocks.createLocodeGatewayExecutor,
  createLocodeGatewayDownloader: mocks.createLocodeGatewayDownloader,
}));

vi.mock('../../locode-shell/src/locode/client', () => ({
  resolveLocodeApiPrefix: () => '/locode2/api',
  setLocodeBootstrapAuth: vi.fn(),
  LocodeApiClient: vi.fn(function LocodeApiClient() {
    return {
      request: mocks.locodeRequest,
    };
  }),
}));

vi.mock('./runtime/RuntimePageView', async () => {
  const React = await import('react');
  const { useNavigate } = await import('react-router-dom');
  return {
    RuntimePageView: (props: {
      schema: { name?: string };
      fetcher: typeof fetch;
      gatewayExecutor: GatewayExecutor;
      gatewayDownloader?: GatewayDownloader;
      applicationId?: string | undefined;
      fileLoader?: (fileId: string) => Promise<{ name?: string }>;
      params?: Record<string, unknown>;
      active?: boolean;
      routeResult?: unknown;
      routeResultVersion?: number;
      onBackResult?: (result: unknown) => void;
    }) => {
      const navigate = useNavigate();
      const [localValue, setLocalValue] = React.useState('');
      React.useEffect(() => {
        void props.fetcher('/api/runtime-check').catch(() => undefined);
        void props
          .gatewayExecutor('primary-query', {
            method: 'GET',
            path: '',
            query: {},
            params: {},
            body: undefined,
            headers: {},
            accessScope: 'page',
            accessScopeExplicit: false,
          })
          .catch(() => undefined);
        void props
          .gatewayDownloader?.('initial-export', {
            method: 'GET',
            path: '',
            query: {},
            params: {},
            body: undefined,
            headers: {},
            accessScope: 'operation',
            accessScopeExplicit: true,
          })
          .catch(() => undefined);
        if (props.schema.name === '包含子页面') {
          void props.fileLoader?.('child-page').catch(() => undefined);
        }
      }, [
        props.fetcher,
        props.fileLoader,
        props.gatewayDownloader,
        props.gatewayExecutor,
        props.schema.name,
      ]);
      return (
        <div
          data-application-id={props.applicationId ?? ''}
          data-params={JSON.stringify(props.params ?? {})}
          data-route-active={props.active === undefined ? '' : String(props.active)}
          data-route-result={JSON.stringify(props.routeResult ?? null)}
          data-route-result-version={props.routeResultVersion ?? ''}
          data-testid="runtime-page"
        >
          {props.schema.name}
          <input
            aria-label={`本地状态-${props.schema.name ?? '应用页面'}`}
            value={localValue}
            onChange={(event) => setLocalValue(event.currentTarget.value)}
          />
          <button
            type="button"
            onClick={() => {
              void props
                .gatewayExecutor('save-operation', {
                  method: 'POST',
                  path: '',
                  query: {},
                  params: {},
                  body: { input: localValue },
                  headers: {},
                  accessScope: 'operation',
                  accessScopeExplicit: true,
                })
                .catch(() => undefined);
            }}
          >
            测试保存操作
          </button>
          {props.schema.name === '移动列表页' ? (
            <button type="button" onClick={() => navigate('/app/app-from-page/page/page-2')}>
              打开第二页
            </button>
          ) : null}
          {props.schema.name === '第二个移动页面' ? (
            <button
              type="button"
              onClick={() => {
                props.onBackResult?.({
                  changed: true,
                  entity: 'user',
                  operation: 'update',
                  primaryKey: 'wang_xf',
                  patch: { userName: '王小芳' },
                });
                window.history.back();
              }}
            >
              保存并返回
            </button>
          ) : null}
        </div>
      );
    },
  };
});

vi.mock('@shenbi/editor-plugin-react-page/runtime', () => ({
  ReactPageRuntimeView: (props: {
    source: string;
    params?: Record<string, unknown> | undefined;
    modules?: Record<string, string> | undefined;
    entryFileName?: string | undefined;
    pageId?: string | undefined;
    appId?: string | undefined;
    fetcher?: typeof fetch | undefined;
  }) => (
    <div
      data-app-id={props.appId ?? ''}
      data-entry-file-name={props.entryFileName ?? ''}
      data-has-fetcher={props.fetcher ? 'true' : 'false'}
      data-modules={JSON.stringify(props.modules ?? {})}
      data-params={JSON.stringify(props.params ?? {})}
      data-page-id={props.pageId ?? ''}
      data-testid="react-page-runtime"
    >
      {props.source}
      <button
        type="button"
        onClick={() => {
          const init: RequestInit & { runtimeAccessScope: 'page' } = { runtimeAccessScope: 'page' };
          void props.fetcher?.('/api/react-runtime-check', init).catch(() => undefined);
        }}
      >
        执行 React 请求
      </button>
    </div>
  ),
}));

function renderApp() {
  return render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  );
}

function renderHashApp() {
  return render(
    <HashRouter>
      <App />
    </HashRouter>,
  );
}

function getActiveRuntimePage(): HTMLElement {
  const activeShell = document.querySelector('[data-runtime-mobile-cache-active="true"]');
  if (activeShell instanceof HTMLElement) {
    return within(activeShell).getByTestId('runtime-page');
  }

  const pages = screen.getAllByTestId('runtime-page');
  const activePage =
    pages.length === 1 ? pages[0] : pages.find((page) => !page.closest('[hidden]'));
  if (!activePage) {
    throw new Error('runtime page not found');
  }
  return activePage;
}

function getActiveRuntimeMain(): HTMLElement {
  const main = getActiveRuntimePage().closest('main');
  if (!(main instanceof HTMLElement)) {
    throw new Error('runtime page main not found');
  }
  return main;
}

function getRuntimeMainByText(text: string): HTMLElement {
  const page = screen
    .getAllByTestId('runtime-page')
    .find((item) => item.textContent?.includes(text));
  const main = page?.closest('main');
  if (!(main instanceof HTMLElement)) {
    throw new Error(`runtime page main not found for ${text}`);
  }
  return main;
}

function createPointerClientEvent(type: string, clientX: number): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clientX', { value: clientX });
  return event;
}

function createEmptyFileTree(applicationId: string) {
  return {
    version: 1,
    applicationId,
    updatedAt: '2026-07-10T00:00:00.000Z',
    nodes: [],
    tombstones: [],
  };
}

describe('applications App', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.authStatus = 'authenticated';
    mocks.authLdapDirectories = [];
    mocks.refreshSession.mockResolvedValue(false);
    document.title = 'Locode Applications Runtime';
    Object.defineProperty(window, 'ResizeObserver', {
      writable: true,
      value: ResizeObserverStub,
    });
    Object.defineProperty(globalThis, 'ResizeObserver', {
      writable: true,
      value: ResizeObserverStub,
    });
    const getComputedStyle = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element: Element) =>
      getComputedStyle(element),
    );
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    mocks.runtimeFetch.mockResolvedValue(new Response('{}', { status: 200 }));
    mocks.createLocodeAuthorizedFetch.mockReturnValue(mocks.runtimeFetch);
    mocks.gatewayExecutor.mockResolvedValue({ status: 200, data: {}, logs: [] });
    mocks.createLocodeGatewayExecutor.mockReturnValue(mocks.gatewayExecutor);
    mocks.gatewayDownloader.mockResolvedValue({ url: 'blob:gateway-download' });
    mocks.createLocodeGatewayDownloader.mockReturnValue(mocks.gatewayDownloader);
    mocks.locodeRequest.mockResolvedValue([
      {
        applicationId: 'app-from-page',
        moduleId: 'module-parent',
        moduleName: '父级菜单',
        moduleType: 'O',
        isInToolbar: 'T',
        preModuleId: 'app-from-page',
        children: [
          {
            applicationId: 'app-from-page',
            moduleId: 'module-page-1',
            moduleName: '运行菜单',
            moduleType: 'O',
            isInToolbar: 'T',
            preModuleId: 'module-parent',
            pageCode: 'page-1',
          },
          {
            applicationId: 'app-from-page',
            moduleId: 'module-common',
            moduleName: '通用模块',
            moduleType: 'C',
            isInToolbar: 'T',
            preModuleId: 'module-parent',
          },
          {
            applicationId: 'app-from-page',
            moduleId: 'module-denied',
            moduleName: '未授权菜单',
            moduleType: 'O',
            isInToolbar: 'F',
            preModuleId: 'module-parent',
            pageCode: 'denied-page',
          },
          {
            applicationId: 'app-from-page',
            moduleId: 'module-page-2',
            moduleName: '第二页',
            moduleType: 'O',
            isInToolbar: true,
            preModuleId: 'module-parent',
            pageCode: 'page-2',
          },
        ],
      },
    ]);
  });

  it('recognizes the canonical application swagger hash route', () => {
    expect(parseRuntimeRouteContext('', '/', '#/swagger/app-1')).toEqual({
      applicationId: 'app-1',
      swaggerRoute: true,
    });
  });

  it('recognizes an explicit draft preview without exposing it as a page route', () => {
    expect(
      parseRuntimeRouteContext('?__locodePreview=draft', '/app/app-1/page/react-page-1'),
    ).toEqual({
      applicationId: 'app-1',
      pageId: 'react-page-1',
      draftPreview: true,
    });
  });

  it('renders swagger with the user header and without application menus', async () => {
    window.history.replaceState(null, '', '/applications/#/swagger/app-from-page');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });
    mocks.locodeRequest.mockImplementation(async (path: string) => {
      if (path === '/app/workspace/app-from-page/snapshot') {
        return {
          applicationId: 'app-from-page',
          fileTree: createEmptyFileTree('app-from-page'),
        };
      }
      if (path === '/dde/meta/applications/app-from-page/doc') {
        return { application: { applicationId: 'app-from-page' }, modules: [] };
      }
      throw new Error(`unexpected request: ${path}`);
    });

    renderHashApp();

    expect(await screen.findByText('暂无可展示的接口文档')).toBeInTheDocument();
    expect(screen.queryByText(/文件树读取失败/)).not.toBeInTheDocument();
    expect(
      mocks.locodeRequest.mock.calls.some(
        ([path]) => path === '/app/workspace/app-from-page/snapshot',
      ),
    ).toBe(true);
    expect(screen.getByText('应用一 Swagger')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('应用一 - 接口文档'));
    expect(screen.getByText('User')).toBeInTheDocument();
    expect(document.querySelector('.admin-sider')).not.toBeInTheDocument();
    expect(screen.queryByText('父级菜单')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '打开应用外观设置' })).not.toBeInTheDocument();
    expect(
      mocks.locodeRequest.mock.calls.some(([path]) => path === '/app/runtime/app-from-page/menus'),
    ).toBe(false);
  });

  it('persists swagger hash auth and removes token and unit from the address bar', async () => {
    window.history.replaceState(
      null,
      '',
      '/applications/#/swagger/app-from-page?token=swagger-token&unit=swagger-unit',
    );
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'swagger-unit',
      raw: {},
    });
    mocks.locodeRequest.mockImplementation(async (path: string) => {
      if (path === '/app/workspace/app-from-page/snapshot') {
        return {
          applicationId: 'app-from-page',
          fileTree: createEmptyFileTree('app-from-page'),
        };
      }
      if (path === '/dde/meta/applications/app-from-page/doc') {
        return { application: { applicationId: 'app-from-page' }, modules: [] };
      }
      throw new Error(`unexpected request: ${path}`);
    });

    renderHashApp();

    expect(await screen.findByText('暂无可展示的接口文档')).toBeInTheDocument();
    expect(screen.queryByText(/文件树读取失败/)).not.toBeInTheDocument();
    expect(setLocodeBootstrapAuth).toHaveBeenCalledWith({
      accessToken: 'swagger-token',
      topUnit: 'swagger-unit',
      applicationId: 'app-from-page',
    });
    expect(window.location.hash).toBe('#/swagger/app-from-page');
  });

  it.each([
    { label: '普通查询页', direct: false, surface: 'pc' },
    { label: '直接访问页', direct: true, surface: 'pc' },
    { label: '移动缓存页', direct: false, surface: 'mobile' },
  ])('$label 的 Gateway 拒绝显示公共提示并卸载业务页面', async ({ direct, surface }) => {
    window.history.replaceState(
      null,
      '',
      `/applications/#${direct ? '/page/page-1' : '/app/app-from-page/page/page-1'}`,
    );
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      applicationId: 'app-from-page',
      topUnit: 'app-unit',
      surface,
      schema: { id: 'page-1', name: '空白证入库查询', surface, body: [] },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });
    const error = Object.assign(
      new Error('查询失败：no auth: 入库查询(P5r46zx8).7c97fab4; need role: ckry, SYSADMIN.'),
      { httpStatus: 403 },
    );
    mocks.gatewayExecutor.mockResolvedValue({
      status: 403,
      error,
      data: { error: error.message },
      logs: [],
    });
    renderHashApp();
    expect(await screen.findByTestId('runtime-access-feedback')).toHaveAttribute(
      'data-access-kind',
      'forbidden',
    );
    await waitFor(() => expect(screen.queryByTestId('runtime-page')).not.toBeInTheDocument());
    expect(document.body.textContent).not.toMatch(/no auth|need role|7c97fab4|SYSADMIN/);
    expect(screen.getByRole('button', { name: '返回上一页' })).toBeInTheDocument();
  });

  it('React 页的 HTTP 200 权限失败也使用相同公共提示', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/react-page-1');
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'react-page-1',
      applicationId: 'app-from-page',
      topUnit: 'app-unit',
      reactPageSource: 'React 业务表单',
      schema: { id: 'react-page-1', name: '业务管理工作台', body: [] },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });
    mocks.runtimeFetch.mockResolvedValue(
      new Response(
        JSON.stringify({ code: 403, message: 'no auth: internal-id; need role: SYSADMIN' }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      ),
    );
    renderHashApp();
    fireEvent.click(await screen.findByRole('button', { name: '执行 React 请求' }));
    expect(await screen.findByTestId('runtime-access-feedback')).toHaveAttribute(
      'data-access-kind',
      'forbidden',
    );
    expect(screen.queryByTestId('react-page-runtime')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/no auth|SYSADMIN|internal-id/);
  });

  it('保存操作无权限时保留页面及已填内容，之后仍可继续操作', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/page-1');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'unit',
      raw: {},
    });
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      applicationId: 'app-from-page',
      schema: { id: 'page-1', name: '可访问业务页面', body: [] },
      raw: {},
    });
    const error = Object.assign(new Error('no auth: save; need role: SYSADMIN'), {
      httpStatus: 403,
    });
    mocks.gatewayExecutor.mockImplementation(async (id: string) =>
      id === 'save-operation'
        ? { status: 403, error, data: { error: error.message }, logs: [] }
        : { status: 200, data: {}, logs: [] },
    );
    renderHashApp();
    const input = await screen.findByLabelText('本地状态-可访问业务页面');
    fireEvent.change(input, { target: { value: '保留的输入' } });
    fireEvent.click(screen.getByRole('button', { name: '测试保存操作' }));
    expect(
      await screen.findByText('当前账号暂无执行此操作的权限，请联系管理员。'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('runtime-page')).toBeInTheDocument();
    expect(input).toHaveValue('保留的输入');
    expect(screen.queryByTestId('runtime-access-feedback')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/no auth|need role|SYSADMIN/);
    mocks.gatewayExecutor.mockResolvedValue({ status: 200, data: {}, logs: [] });
    fireEvent.click(screen.getByRole('button', { name: '测试保存操作' }));
    await waitFor(() =>
      expect(
        mocks.gatewayExecutor.mock.calls.filter(([id]) => id === 'save-operation'),
      ).toHaveLength(2),
    );
    expect(input).toHaveValue('保留的输入');
  });

  it('应用预加载的权限错误保留实际状态并显示公共提示', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/page-1');
    mocks.loadLocodeRuntimeApplication.mockRejectedValueOnce(
      Object.assign(new Error('application detail refused'), { httpStatus: 403 }),
    );
    renderHashApp();
    expect(await screen.findByTestId('runtime-access-feedback')).toHaveAttribute(
      'data-access-kind',
      'forbidden',
    );
    expect(screen.queryByTestId('runtime-page')).not.toBeInTheDocument();
    expect(screen.queryByText('application detail refused')).not.toBeInTheDocument();
    expect(mocks.loadLocodeRuntimePageDetail).not.toHaveBeenCalled();
  });

  it('会话恢复后重读应用详情并解除上次预加载拒绝', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/page-1');
    mocks.loadLocodeRuntimeApplication
      .mockRejectedValueOnce(
        Object.assign(new Error('application session expired'), { httpStatus: 401 }),
      )
      .mockResolvedValue({
        applicationId: 'app-from-page',
        appName: '应用一',
        topUnit: 'app-unit',
        raw: {},
      });
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      applicationId: 'app-from-page',
      schema: { id: 'page-1', name: '恢复的业务页面', body: [] },
      raw: {},
    });
    mocks.refreshSession.mockResolvedValueOnce(true);
    renderHashApp();
    expect(await screen.findByTestId('runtime-access-feedback')).toHaveAttribute(
      'data-access-kind',
      'login',
    );
    act(() =>
      window.dispatchEvent(
        new CustomEvent('locode-auth-required', { detail: { requestKey: 'app-detail' } }),
      ),
    );
    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('恢复的业务页面');
    expect(screen.queryByTestId('runtime-access-feedback')).not.toBeInTheDocument();
    expect(mocks.loadLocodeRuntimeApplication).toHaveBeenCalledTimes(2);
    expect(mocks.refreshSession).toHaveBeenCalledOnce();
  });

  it('页面定义本身被拒绝时不展示原始服务器权限详情', async () => {
    window.history.replaceState(null, '', '/applications/?pageId=page-1');
    mocks.loadLocodeRuntimePageDetail.mockRejectedValue(
      Object.assign(new Error('no auth: page-1; need role: SYSADMIN'), { status: 403 }),
    );
    renderApp();
    expect(await screen.findByTestId('runtime-access-feedback')).toHaveAttribute(
      'data-access-kind',
      'forbidden',
    );
    expect(screen.queryByTestId('runtime-page')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/no auth|need role|SYSADMIN/);
  });

  it('loads and renders a page by pageId with the authorized runtime fetcher', async () => {
    window.history.replaceState(null, '', '/applications/?pageId=page-1');
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      pageName: '运行页面',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      schema: {
        id: 'page-1',
        name: '运行页面',
        body: [],
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      logoFileId: 'logo-file-1',
      topUnit: 'app-unit',
      raw: {},
    });

    renderApp();

    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('运行页面');
    expect(await screen.findByText('应用一')).toBeInTheDocument();
    expect(screen.getByAltText('标志')).toHaveAttribute(
      'src',
      '/locode2/api/file/download/preview/logo-file-1',
    );
    await waitFor(() => expect(screen.getAllByText('父级菜单').length).toBeGreaterThanOrEqual(1));
    await waitFor(() => expect(screen.getAllByText('运行菜单').length).toBeGreaterThanOrEqual(1));
    await waitFor(() => expect(document.title).toBe('应用一 - 运行菜单'));
    expect(screen.queryByLabelText('breadcrumb')).not.toBeInTheDocument();
    expect(screen.queryByText('通用模块')).not.toBeInTheDocument();
    expect(screen.queryByText('未授权菜单')).not.toBeInTheDocument();
    expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledWith(
      'page-1',
      undefined,
      expect.any(Object),
    );
    expect(mocks.loadLocodeRuntimeApplication).toHaveBeenCalledWith('app-from-page');
    expect(mocks.locodeRequest).toHaveBeenCalledWith('/app/runtime/app-from-page/menus');
    await waitFor(() => {
      expect(mocks.runtimeFetch).toHaveBeenCalledWith('/api/runtime-check');
    });
    expect(mocks.createLocodeGatewayExecutor).toHaveBeenCalledWith(undefined, {
      applicationId: 'app-from-page',
      kind: 'legacy',
    });
    expect(mocks.createLocodeGatewayDownloader).toHaveBeenCalledWith(undefined, {
      applicationId: 'app-from-page',
      kind: 'legacy',
    });
    expect(mocks.gatewayExecutor).toHaveBeenCalled();
  });

  it.each([
    { label: '普通页面', direct: false, surface: 'pc', react: false },
    { label: '独立页面', direct: true, surface: 'pc', react: false },
    { label: 'React 页面', direct: false, surface: 'pc', react: true },
    { label: '移动页面', direct: false, surface: 'mobile', react: false },
  ])(
    '$label 不展示反馈入口或请求反馈权限，并保留返回 Issue',
    async ({ direct, surface, react }) => {
      const path = direct ? '/page/page-1' : '/app/app-from-page/page/page-1';
      window.history.replaceState(
        null,
        '',
        `/applications/#${path}?sourceIssueNo=42&sourceIssueTaskId=task-42`,
      );
      mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
        pageId: 'page-1',
        pageName: '运行页面',
        applicationId: 'app-from-page',
        topUnit: 'page-unit',
        surface,
        ...(react
          ? { reactPageSource: 'export default function Page() { return <main>代码运行</main>; }' }
          : {}),
        schema: { id: 'page-1', name: '运行页面', surface, body: [] },
        raw: {},
      });
      mocks.loadLocodeRuntimeApplication.mockResolvedValue({
        applicationId: 'app-from-page',
        appName: '应用一',
        topUnit: 'app-unit',
        appSetUp: { im: { enabled: true, placement: 'header' } },
        raw: {},
      });
      const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
      renderHashApp();
      await screen.findByTestId(react ? 'react-page-runtime' : 'runtime-page');
      const usesApplicationShell = !direct;
      if (usesApplicationShell) {
        expect(await screen.findByTestId('application-im')).toHaveAttribute(
          'data-placement',
          'header',
        );
        fireEvent.click(screen.getByText('User'));
        await screen.findByText('主题设置');
      } else {
        expect(screen.queryByTestId('application-im')).not.toBeInTheDocument();
        expect(screen.queryByText('User')).not.toBeInTheDocument();
      }
      expect(screen.queryByText('反馈 Issue')).not.toBeInTheDocument();
      expect(
        mocks.locodeRequest.mock.calls.some(([path]) => path === '/pm/issues/capabilities'),
      ).toBe(false);
      fireEvent.click(screen.getByRole('button', { name: '返回 Issue #42' }));
      expect(openSpy).toHaveBeenCalledWith(
        expect.stringContaining('issueAction=view'),
        '_blank',
        'noopener',
      );
    },
  );

  it('loads and renders a published react-page definition through the TSX runtime view', async () => {
    window.history.replaceState(
      null,
      '',
      '/applications/#/app/app-from-page/page/react-page-1?recordId=selected-record&enabled=false&filter=%7B%22ids%22%3A%5B0%2C2%5D%7D',
    );
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'react-page-1',
      pageName: '代码大屏',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      reactPageSource: 'export default function Page() { return <main>代码运行</main>; }',
      schema: {
        id: 'react-page-1',
        name: '代码大屏',
        params: { recordId: 'default-record', mode: 'detail' },
        paramsSchema: {
          enabled: { kind: 'boolean' },
          filter: {
            kind: 'object',
            properties: { ids: { kind: 'array', items: { kind: 'number' } } },
          },
        },
        body: [],
        config: {
          type: 'react-page',
          source: 'export default function Page() { return <main>代码运行</main>; }',
        },
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    const runtime = await screen.findByTestId('react-page-runtime');
    expect(runtime).toHaveTextContent('代码运行');
    expect(JSON.parse(runtime.getAttribute('data-params')!)).toMatchObject({
      recordId: 'selected-record',
      mode: 'detail',
      enabled: false,
      filter: { ids: [0, 2] },
    });
    expect(runtime).toHaveAttribute('data-page-id', 'react-page-1');
    expect(runtime).toHaveAttribute('data-app-id', 'app-from-page');
    expect(runtime).toHaveAttribute('data-has-fetcher', 'true');
    expect(screen.queryByTestId('runtime-page')).not.toBeInTheDocument();
    expect(await screen.findByText('应用一')).toBeInTheDocument();
  });

  it('loads a React Page draft only when the editor preview marker is present', async () => {
    window.history.replaceState(
      null,
      '',
      '/applications/#/app/app-from-page/page/react-page-node?__locodePreview=draft',
    );
    mocks.loadLocodeRuntimePageDraftDetail.mockResolvedValue({
      pageId: 'react-page-draft',
      pageName: '代码草稿',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      reactPageSource: 'export default function Page() { return <main>草稿运行</main>; }',
      schema: {
        id: 'react-page-draft',
        name: '代码草稿',
        body: [],
        config: {
          type: 'react-page',
          source: 'export default function Page() { return <main>草稿运行</main>; }',
        },
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    expect(await screen.findByTestId('react-page-runtime')).toHaveTextContent('草稿运行');
    expect(mocks.loadLocodeRuntimePageDraftDetail).toHaveBeenCalledWith(
      'react-page-node',
      undefined,
      { applicationId: 'app-from-page' },
    );
    expect(mocks.loadLocodeRuntimePageDetail).not.toHaveBeenCalledWith(
      'react-page-node',
      undefined,
      { applicationId: 'app-from-page' },
    );

    fireEvent.click(await screen.findByText('父级菜单'));
    fireEvent.click(await screen.findByText('第二页'));
    await waitFor(() => {
      expect(window.location.hash).toBe('#/app/app-from-page/page/page-2?__locodePreview=draft');
    });
    await waitFor(() => {
      expect(mocks.loadLocodeRuntimePageDraftDetail).toHaveBeenCalledWith(
        'page-2',
        undefined,
        expect.any(Object),
      );
    });
  });

  it('keeps the preview marker out of page params and clears draft state when source mode changes', async () => {
    window.history.replaceState(
      null,
      '',
      '/applications/#/app/app-from-page/page/source-switch?__locodePreview=draft&recordId=7',
    );
    mocks.loadLocodeRuntimePageDraftDetail.mockResolvedValue({
      pageId: 'source-switch',
      pageName: '草稿版本',
      applicationId: 'app-from-page',
      schema: {
        id: 'source-switch',
        name: '草稿版本',
        body: [],
      },
      raw: {},
    });
    const publishedDetail = {
      pageId: 'source-switch',
      pageName: '正式版本',
      applicationId: 'app-from-page',
      schema: {
        id: 'source-switch',
        name: '正式版本',
        body: [],
      },
      raw: {},
    };
    let resolvePublished!: () => void;
    const publishedPromise = new Promise<typeof publishedDetail>((resolve) => {
      resolvePublished = () => resolve(publishedDetail);
    });
    mocks.loadLocodeRuntimePageDetail.mockReturnValue(publishedPromise);
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    const draftPage = await screen.findByTestId('runtime-page');
    expect(draftPage).toHaveTextContent('草稿版本');
    expect(draftPage).toHaveAttribute('data-params', JSON.stringify({ recordId: '7' }));

    act(() => {
      window.location.hash = '#/app/app-from-page/page/source-switch?recordId=7';
    });
    await waitFor(() => {
      expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledWith(
        'source-switch',
        undefined,
        expect.any(Object),
      );
    });
    expect(screen.queryByText('草稿版本')).not.toBeInTheDocument();

    await act(async () => {
      resolvePublished();
      await publishedPromise;
    });
    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('正式版本');
  });

  it('passes react-page project modules to the TSX runtime view', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/react-page-2');
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'react-page-2',
      pageName: '多文件代码页',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      reactPageSource:
        "import { title } from './title'; export default function Page() { return title; }",
      reactPageProject: {
        entryFileName: 'index.page.tsx',
        source: "import { title } from './title'; export default function Page() { return title; }",
        modules: {
          './title.tsx': "export const title = '模块页面';",
        },
      },
      schema: {
        id: 'react-page-2',
        name: '多文件代码页',
        body: [],
        config: {
          type: 'react-page',
          version: 2,
        },
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    const runtime = await screen.findByTestId('react-page-runtime');
    expect(runtime).toHaveAttribute('data-entry-file-name', 'index.page.tsx');
    expect(runtime).toHaveAttribute(
      'data-modules',
      JSON.stringify({ './title.tsx': "export const title = '模块页面';" }),
    );
  });

  it.each(['/applications/#/app/app-from-page/page/page-fixed', '/applications/page/page-fixed'])(
    'keeps the design viewport from imposing a runtime minimum width at %s',
    async (route) => {
      window.history.replaceState(null, '', route);
      mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
        pageId: 'page-fixed',
        pageName: '固定宽度页面',
        applicationId: 'app-from-page',
        topUnit: 'page-unit',
        schema: {
          id: 'page-fixed',
          name: '固定宽度页面',
          viewport: {
            mode: 'fixed',
            width: 1200,
            height: 800,
          },
          body: [],
        },
        raw: {},
      });
      mocks.loadLocodeRuntimeApplication.mockResolvedValue({
        applicationId: 'app-from-page',
        appName: '应用一',
        topUnit: 'app-unit',
        raw: {},
      });

      renderHashApp();

      const page = await screen.findByTestId('runtime-page');
      expect(page.closest('main')).toHaveClass('runtime-page-shell');
      expect(page.closest('main')?.style.minWidth).toBe('');
    },
  );

  it('renders direct /page routes without the PC application shell', async () => {
    window.history.replaceState(
      null,
      '',
      '/applications/page/mobile-page?unit=page-unit&token=token-1',
    );
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'mobile-page',
      pageName: '移动运行页',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      surface: 'mobile',
      schema: {
        id: 'mobile-page',
        name: '移动运行页',
        surface: 'mobile',
        body: [],
      },
      raw: {},
    });

    renderHashApp();

    const page = await screen.findByTestId('runtime-page');
    expect(page).toHaveTextContent('移动运行页');
    expect(page).toHaveAttribute('data-application-id', '');
    expect(screen.queryByText('User')).not.toBeInTheDocument();
    expect(screen.queryByText('父级菜单')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('breadcrumb')).not.toBeInTheDocument();
    expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledWith(
      'mobile-page',
      undefined,
      expect.any(Object),
    );
    expect(mocks.loadLocodeRuntimeApplication).not.toHaveBeenCalled();
    await waitFor(() => expect(document.title).toBe('移动运行页'));
    expect(setLocodeBootstrapAuth).toHaveBeenCalledWith({
      accessToken: 'token-1',
      topUnit: 'page-unit',
    });
    expect(window.location.href).toBe('http://localhost:3000/applications/page/mobile-page');
  });

  it.each([false, true])(
    'renders mobile pages inside the application shell (draft: %s)',
    async (draft) => {
      window.history.replaceState(
        null,
        '',
        `/applications/#/app/app-from-page/page/mobile-page?unit=page-unit${draft ? '&__locodePreview=draft' : ''}`,
      );
      const mobileDetail = {
        pageId: 'mobile-page',
        pageName: '移动运行页',
        applicationId: 'app-from-page',
        topUnit: 'page-unit',
        surface: 'mobile',
        schema: {
          id: 'mobile-page',
          name: '移动运行页',
          surface: 'mobile',
          body: [],
        },
        raw: {},
      };
      mocks.loadLocodeRuntimePageDetail.mockResolvedValue(mobileDetail);
      mocks.loadLocodeRuntimePageDraftDetail.mockResolvedValue(mobileDetail);
      mocks.loadLocodeRuntimeApplication.mockResolvedValue({
        applicationId: 'app-from-page',
        appName: '应用一',
        topUnit: 'app-unit',
        appSetUp: { im: { enabled: true, placement: 'header' } },
        raw: {},
      });

      renderHashApp();

      const page = await screen.findByTestId('runtime-page');
      expect(page).toHaveTextContent('移动运行页');
      expect(page).toHaveAttribute('data-application-id', 'app-from-page');
      expect(document.querySelector('.admin-sider')).toBeInTheDocument();
      expect(page.closest('.admin-layout')).toBeInTheDocument();
      expect(page.closest('.application-runtime-card')).toBeInTheDocument();
      expect(page.closest('.runtime-direct-page-shell')).not.toBeInTheDocument();
      expect(screen.getByText('User')).toBeInTheDocument();
      expect(await screen.findByText('父级菜单')).toBeInTheDocument();
      expect(await screen.findByTestId('application-im')).toHaveAttribute(
        'data-placement',
        'header',
      );
      expect(mocks.loadLocodeRuntimeApplication).toHaveBeenCalledWith('app-from-page');
    },
  );
  it('keeps the application shell mounted when switching between mobile and PC pages', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/mobile-page');
    const mobileDetail = {
      pageId: 'mobile-page',
      pageName: '移动运行页',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      surface: 'mobile' as const,
      schema: {
        id: 'mobile-page',
        name: '移动运行页',
        surface: 'mobile' as const,
        body: [],
      },
      raw: {},
    };
    const pcDetail = {
      pageId: 'pc-page',
      pageName: '电脑页面',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      schema: { id: 'pc-page', name: '电脑页面', body: [] },
      raw: {},
    };
    mocks.loadLocodeRuntimePageDetail.mockImplementation(async (pageId: string) =>
      pageId === 'pc-page' ? pcDetail : mobileDetail,
    );
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      appSetUp: { im: { enabled: true, placement: 'header' } },
      raw: {},
    });

    renderHashApp();
    expect(await screen.findByRole('heading', { name: '移动运行页' })).toBeInTheDocument();
    const applicationShell = document.querySelector('.admin-layout');
    expect(applicationShell).toBeInTheDocument();

    act(() => {
      window.location.hash = '#/app/app-from-page/page/pc-page';
    });
    expect(await screen.findByRole('heading', { name: '电脑页面' })).toBeInTheDocument();
    expect(document.querySelector('.admin-layout')).toBe(applicationShell);

    act(() => {
      window.location.hash = '#/app/app-from-page/page/mobile-page';
    });
    expect(await screen.findByRole('heading', { name: '移动运行页' })).toBeInTheDocument();
    expect(document.querySelector('.admin-layout')).toBe(applicationShell);
  });
  it('renders mobile draft previews from hash direct-page routes without the PC shell', async () => {
    window.history.replaceState(
      null,
      '',
      '/locode/v2/applications/#/page/mobile-page?applicationId=app-from-page&unit=page-unit&token=token-1&__locodePreview=draft&recordId=record-1',
    );
    mocks.loadLocodeRuntimePageDraftDetail.mockResolvedValue({
      pageId: 'mobile-page',
      pageName: '移动草稿页',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      surface: 'mobile',
      schema: {
        id: 'mobile-page',
        name: '移动草稿页',
        surface: 'mobile',
        body: [],
      },
      raw: {},
    });

    renderHashApp();

    const page = await screen.findByTestId('runtime-page');
    expect(page).toHaveTextContent('移动草稿页');
    expect(page).toHaveAttribute('data-application-id', '');
    expect(JSON.parse(page.getAttribute('data-params')!)).toEqual({ recordId: 'record-1' });
    expect(screen.queryByText('User')).not.toBeInTheDocument();
    expect(screen.queryByText('父级菜单')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('breadcrumb')).not.toBeInTheDocument();
    expect(mocks.loadLocodeRuntimePageDraftDetail).toHaveBeenCalledWith('mobile-page', undefined, {
      applicationId: 'app-from-page',
    });
    expect(mocks.loadLocodeRuntimePageDetail).not.toHaveBeenCalled();
    expect(mocks.loadLocodeRuntimeApplication).not.toHaveBeenCalled();
    expect(setLocodeBootstrapAuth).toHaveBeenCalledWith({
      accessToken: 'token-1',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
    });
    await waitFor(() => expect(document.title).toBe('移动草稿页'));
    expect(window.location.pathname).toBe('/locode/v2/applications/');
    expect(window.location.hash).toBe(
      '#/page/mobile-page?applicationId=app-from-page&__locodePreview=draft&recordId=record-1',
    );
  });

  it('provides a page file loader for nested Model components', async () => {
    window.history.replaceState(null, '', '/applications/?pageId=page-1');
    mocks.loadLocodeRuntimePageDetail.mockImplementation(async (pageId: string) => ({
      pageId,
      pageName: pageId === 'child-page' ? '子页面' : '包含子页面',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      schema: {
        id: pageId,
        name: pageId === 'child-page' ? '子页面' : '包含子页面',
        body: [],
      },
      raw: {},
    }));
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderApp();

    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('包含子页面');
    await waitFor(() => {
      expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledWith(
        'child-page',
        undefined,
        expect.any(Object),
      );
    });
  });

  it('loads and renders a page from the path runtime route', async () => {
    window.history.replaceState(
      null,
      '',
      '/applications/app/app-from-page/page/page-1?unit=page-unit&token=token-1',
    );
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      pageName: '运行页面',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      schema: {
        id: 'page-1',
        name: '运行页面',
        body: [],
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderApp();

    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('运行页面');
    expect(mocks.loadLocodeRuntimeApplication).toHaveBeenCalledWith('app-from-page');
    expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledWith(
      'page-1',
      undefined,
      expect.any(Object),
    );
    expect(mocks.useLocodeAuth).toHaveBeenCalledWith(
      expect.objectContaining({
        applicationId: 'app-from-page',
        bootstrapTopUnit: 'page-unit',
        bootstrapToken: 'token-1',
      }),
      expect.anything(),
    );
    expect(setLocodeBootstrapAuth).toHaveBeenCalledWith({
      accessToken: 'token-1',
      topUnit: 'page-unit',
      applicationId: 'app-from-page',
    });
    expect(window.location.href).not.toContain('token=');
    expect(window.location.href).not.toContain('unit=');
  });

  it('loads and renders a page from the hash runtime route', async () => {
    window.history.replaceState(
      null,
      '',
      '/locode2/applications/#/app/app-from-hash/page/page-from-hash?unit=hash-unit&token=hash-token',
    );
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-from-hash',
      pageName: 'Hash 运行页面',
      applicationId: 'app-from-hash',
      topUnit: 'hash-unit',
      schema: {
        id: 'page-from-hash',
        name: 'Hash 运行页面',
        body: [],
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-hash',
      appName: 'Hash 应用',
      topUnit: 'hash-unit',
      raw: {},
    });

    renderHashApp();

    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('Hash 运行页面');
    expect(document.querySelector('.admin-sider')).toHaveStyle({ width: '220px' });
    expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledWith(
      'page-from-hash',
      undefined,
      expect.any(Object),
    );
    expect(mocks.loadLocodeRuntimeApplication).toHaveBeenCalledWith('app-from-hash');
    expect(mocks.useLocodeAuth).toHaveBeenCalledWith(
      expect.objectContaining({
        applicationId: 'app-from-hash',
        bootstrapTopUnit: 'hash-unit',
        bootstrapToken: 'hash-token',
      }),
      expect.anything(),
    );
    expect(setLocodeBootstrapAuth).toHaveBeenCalledWith({
      accessToken: 'hash-token',
      topUnit: 'hash-unit',
      applicationId: 'app-from-hash',
    });
    expect(window.location.href).toBe(
      'http://localhost:3000/locode2/applications/#/app/app-from-hash/page/page-from-hash',
    );
  });

  it('restores, clamps, and persists the application menu width', async () => {
    window.localStorage.setItem('locode:applications:sider-width', '340');
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/page-1');
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      pageName: '运行页面',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      schema: {
        id: 'page-1',
        name: '运行页面',
        body: [],
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    await screen.findByTestId('runtime-page');
    const sider = document.querySelector('.admin-sider');
    expect(sider).toBeInstanceOf(HTMLElement);
    expect(sider).toHaveStyle({ width: '340px' });

    fireEvent(
      screen.getByRole('separator', { name: '调整菜单宽度' }),
      createPointerClientEvent('pointerdown', 340),
    );
    fireEvent(document, createPointerClientEvent('pointermove', 520));
    fireEvent(document, createPointerClientEvent('pointerup', 520));

    await waitFor(() => expect(sider).toHaveStyle({ width: '360px' }));
    expect(window.localStorage.getItem('locode:applications:sider-width')).toBe('360');
  });

  it('opens the applications style settings drawer from the user menu', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/page-1');
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      pageName: '运行页面',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      schema: {
        id: 'page-1',
        name: '运行页面',
        body: [],
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    await screen.findByTestId('runtime-page');
    fireEvent.click(screen.getByText('User'));
    fireEvent.click(await screen.findByText('主题设置'));

    expect(await screen.findByText('页面风格设置')).toBeInTheDocument();
    expect(document.querySelector('.application-settings-trigger')).toBeNull();
    expect(screen.getByText('主题色')).toBeInTheDocument();
    expect(screen.getByText('菜单背景色')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '使用石墨灰菜单背景' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '使用靛紫菜单背景' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '使用酒红菜单背景' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '使用墨黑菜单背景' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '使用深蓝菜单背景' })).not.toBeInTheDocument();
    expect(screen.getByText('导航模式')).toBeInTheDocument();
    expect(screen.getByText('流式')).toBeInTheDocument();
    expect(screen.getByText('固定')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重置设置' })).toBeInTheDocument();
    expect(screen.queryByText('Fluid')).not.toBeInTheDocument();
    expect(screen.queryByText('Fixed')).not.toBeInTheDocument();
  });

  it('persists the selected theme color and exposes it to the application shell', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/page-1');
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      pageName: '运行页面',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      schema: {
        id: 'page-1',
        name: '运行页面',
        body: [],
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    await screen.findByTestId('runtime-page');
    fireEvent.click(screen.getByText('User'));
    fireEvent.click(await screen.findByText('主题设置'));
    fireEvent.click(await screen.findByRole('button', { name: '使用薄暮主题色' }));

    expect(
      JSON.parse(window.localStorage.getItem('locode:applications:layout-settings') ?? '{}'),
    ).toMatchObject({ primaryColor: '#f5222d' });
    const layout = document.querySelector('.admin-layout');
    expect(layout).toBeInstanceOf(HTMLElement);
    expect((layout as HTMLElement).style.getPropertyValue('--applications-primary-color')).toBe(
      '#f5222d',
    );
  });

  it('persists the selected menu background and exposes it to the application shell', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/page-1');
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      pageName: '运行页面',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      schema: {
        id: 'page-1',
        name: '运行页面',
        body: [],
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    await screen.findByTestId('runtime-page');
    fireEvent.click(screen.getByText('User'));
    fireEvent.click(await screen.findByText('主题设置'));
    fireEvent.click(await screen.findByRole('button', { name: '使用酒红菜单背景' }));

    expect(
      JSON.parse(window.localStorage.getItem(APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY) ?? '{}'),
    ).toMatchObject({ menuBackground: '#7f1d1d' });
    const layout = document.querySelector('.admin-layout');
    expect(layout).toBeInstanceOf(HTMLElement);
    expect((layout as HTMLElement).style.getPropertyValue('--applications-menu-background')).toBe(
      '#7f1d1d',
    );
    expect(layout).toHaveClass('admin-layout-menu-dark');
  });

  it('switches to top navigation mode and disables the side navigation shell', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/page-1');
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      pageName: '运行页面',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      schema: {
        id: 'page-1',
        name: '运行页面',
        body: [],
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    await screen.findByTestId('runtime-page');
    expect(document.querySelector('.admin-sider')).toBeInTheDocument();

    fireEvent.click(screen.getByText('User'));
    fireEvent.click(await screen.findByText('主题设置'));
    fireEvent.click(await screen.findByText('顶部导航'));

    await waitFor(() => {
      expect(document.querySelector('.admin-sider')).not.toBeInTheDocument();
    });
    expect(document.querySelector('.admin-top-menu')).toBeInTheDocument();
    expect(screen.getByText('父级菜单')).toBeInTheDocument();
  });

  it('applies the selected menu background in top navigation mode', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/page-1');
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      pageName: '运行页面',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      schema: {
        id: 'page-1',
        name: '运行页面',
        body: [],
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    await screen.findByTestId('runtime-page');
    fireEvent.click(screen.getByText('User'));
    fireEvent.click(await screen.findByText('主题设置'));
    fireEvent.click(await screen.findByText('顶部导航'));
    fireEvent.click(screen.getByRole('button', { name: '使用亮白菜单背景' }));

    await waitFor(() => {
      expect(document.querySelector('.admin-sider')).not.toBeInTheDocument();
    });
    expect(document.querySelector('.admin-top-menu')).toBeInTheDocument();
    const layout = document.querySelector('.admin-layout');
    expect(layout).toBeInstanceOf(HTMLElement);
    expect((layout as HTMLElement).style.getPropertyValue('--applications-menu-background')).toBe(
      '#ffffff',
    );
    expect(layout).toHaveClass('admin-layout-menu-light');
  });

  it('updates content width and fixed layout classes from the settings drawer', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/page-1');
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      pageName: '运行页面',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      schema: {
        id: 'page-1',
        name: '运行页面',
        body: [],
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    await screen.findByTestId('runtime-page');
    const layout = document.querySelector('.admin-layout');
    expect(layout).toBeInstanceOf(HTMLElement);
    expect(layout).toHaveClass('admin-layout-content-fluid');
    expect(layout).toHaveClass('admin-layout-fixed-header');
    expect(layout).toHaveClass('admin-layout-fixed-sider');

    fireEvent.click(screen.getByText('User'));
    fireEvent.click(await screen.findByText('主题设置'));
    fireEvent.click(await screen.findByRole('button', { name: '使用固定内容宽度' }));
    fireEvent.click(screen.getByRole('switch', { name: '固定页头' }));
    fireEvent.click(screen.getByRole('switch', { name: '固定侧边栏' }));

    expect(layout).toHaveClass('admin-layout-content-fixed');
    expect(layout).not.toHaveClass('admin-layout-fixed-header');
    expect(layout).not.toHaveClass('admin-layout-fixed-sider');
  });

  it('resets drawer settings without clearing the stored sider width', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/page-1');
    window.localStorage.setItem('locode:applications:sider-width', '360');
    window.localStorage.setItem(
      APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        pageStyle: 'dark',
        primaryColor: '#13c2c2',
        navigationMode: 'top',
        menuBackground: '#0f766e',
        contentWidth: 'fixed',
        fixedHeader: false,
        fixedSidebar: false,
      }),
    );
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      pageName: '运行页面',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      schema: {
        id: 'page-1',
        name: '运行页面',
        body: [],
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    await screen.findByTestId('runtime-page');
    const layout = document.querySelector('.admin-layout');
    expect(layout).toBeInstanceOf(HTMLElement);
    expect(layout).toHaveClass('admin-layout-nav-top');
    expect((layout as HTMLElement).style.getPropertyValue('--applications-menu-background')).toBe(
      '#0f766e',
    );

    fireEvent.click(screen.getByText('User'));
    fireEvent.click(await screen.findByText('主题设置'));
    fireEvent.click(await screen.findByRole('button', { name: '重置设置' }));

    expect(
      JSON.parse(window.localStorage.getItem(APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY) ?? '{}'),
    ).toEqual(DEFAULT_APPLICATION_LAYOUT_SETTINGS);
    expect(window.localStorage.getItem('locode:applications:sider-width')).toBe('360');
    await waitFor(() => {
      expect(layout).toHaveClass('admin-layout-nav-side');
    });
    expect(layout).toHaveClass('admin-layout-content-fluid');
    expect(layout).toHaveClass('admin-layout-fixed-header');
    expect(layout).toHaveClass('admin-layout-fixed-sider');
    expect(layout).toHaveClass('admin-layout-menu-dark');
    expect((layout as HTMLElement).style.getPropertyValue('--applications-menu-background')).toBe(
      '#0f172a',
    );
    expect(document.querySelector('.admin-sider')).toBeInTheDocument();
  });

  it('prefers the standard route path and injects only business query params into the page', async () => {
    window.history.replaceState(
      null,
      '',
      '/applications/#/app/app-from-hash/page/detail-page?userCode=wang_xf&id=row-1&pageId=wrong-page&applicationId=wrong-app&unit=hash-unit&token=hash-token',
    );
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'detail-page',
      pageName: '详情页面',
      applicationId: 'app-from-hash',
      topUnit: 'hash-unit',
      schema: {
        id: 'detail-page',
        name: '详情页面',
        body: [],
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-hash',
      appName: 'Hash 应用',
      topUnit: 'hash-unit',
      raw: {},
    });

    renderHashApp();

    const page = await screen.findByTestId('runtime-page');
    expect(page).toHaveTextContent('详情页面');
    expect(page).toHaveAttribute('data-params', '{"userCode":"wang_xf","id":"row-1"}');
    expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledWith(
      'detail-page',
      undefined,
      expect.any(Object),
    );
    expect(mocks.loadLocodeRuntimePageDetail).not.toHaveBeenCalledWith(
      'wrong-page',
      undefined,
      expect.any(Object),
    );
    expect(mocks.loadLocodeRuntimeApplication).toHaveBeenCalledWith('app-from-hash');
    expect(mocks.loadLocodeRuntimeApplication).not.toHaveBeenCalledWith('wrong-app');
  });

  it('loads a hash runtime route even when the router pathname is the deployment root', async () => {
    window.history.replaceState(
      null,
      '',
      '/locode2/applications/#/app/app-from-browser-hash/page/page-from-browser-hash?unit=browser-hash-unit&token=browser-hash-token',
    );
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-from-browser-hash',
      pageName: 'Browser Hash 运行页面',
      applicationId: 'app-from-browser-hash',
      topUnit: 'browser-hash-unit',
      schema: {
        id: 'page-from-browser-hash',
        name: 'Browser Hash 运行页面',
        body: [],
      },
      raw: {},
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-browser-hash',
      appName: 'Browser Hash 应用',
      topUnit: 'browser-hash-unit',
      raw: {},
    });

    renderApp();

    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('Browser Hash 运行页面');
    expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledWith(
      'page-from-browser-hash',
      undefined,
      expect.any(Object),
    );
    expect(mocks.loadLocodeRuntimeApplication).toHaveBeenCalledWith('app-from-browser-hash');
    expect(mocks.useLocodeAuth).toHaveBeenCalledWith(
      expect.objectContaining({
        applicationId: 'app-from-browser-hash',
        bootstrapTopUnit: 'browser-hash-unit',
        bootstrapToken: 'browser-hash-token',
      }),
      expect.anything(),
    );
    expect(setLocodeBootstrapAuth).toHaveBeenCalledWith({
      accessToken: 'browser-hash-token',
      topUnit: 'browser-hash-unit',
      applicationId: 'app-from-browser-hash',
    });
    expect(window.location.href).toBe(
      'http://localhost:3000/locode2/applications/#/app/app-from-browser-hash/page/page-from-browser-hash',
    );
  });

  it('navigates between menu pages with history state without reloading the whole app', async () => {
    window.history.replaceState(
      null,
      '',
      '/applications/#/app/app-from-page/page/page-1?userCode=wang_xf',
    );
    mocks.loadLocodeRuntimePageDetail.mockImplementation(async (pageId: string) => ({
      pageId,
      pageName: pageId === 'page-2' ? '第二个运行页面' : '运行页面',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      schema: {
        id: pageId,
        name: pageId === 'page-2' ? '第二个运行页面' : '运行页面',
        body: [],
      },
      raw: {},
    }));
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('运行页面');
    await waitFor(() => expect(document.title).toBe('应用一 - 运行菜单'));
    fireEvent.click(await screen.findByText('第二页'));

    await waitFor(() => {
      expect(window.location.href).toBe(
        'http://localhost:3000/applications/#/app/app-from-page/page/page-2',
      );
    });
    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('第二个运行页面');
    await waitFor(() => expect(document.title).toBe('应用一 - 第二页'));
    expect(screen.getByTestId('runtime-page').closest('main')).not.toHaveAttribute(
      'data-runtime-mobile-transition',
    );
    expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledWith(
      'page-2',
      undefined,
      expect.any(Object),
    );
    expect(await screen.findByText('应用一')).toBeInTheDocument();
  });

  it.each([
    {
      navigation: 'LIST to DETAIL',
      previousPageId: 'page-1',
      nextPageId: 'page-2',
      previousParams: {},
      nextParams: { id: 'record-1' },
    },
    {
      navigation: 'DETAIL to REVIEW',
      previousPageId: 'page-2',
      nextPageId: 'review-page',
      previousParams: { id: 'record-1' },
      nextParams: {},
    },
    {
      navigation: 'same-page parameter update',
      previousPageId: 'page-2',
      nextPageId: 'page-2',
      previousParams: { id: 'record-1' },
      nextParams: { id: 'record-2' },
    },
  ])('does not remount the loaded runtime while awaiting $navigation', async (scenario) => {
    const route = (pageId: string, params: Record<string, string>) => {
      const search = new URLSearchParams(params).toString();
      return `/applications/#/app/app-from-page/page/${pageId}${search ? `?${search}` : ''}`;
    };
    const detail = (pageId: string, name: string) => ({
      pageId,
      pageName: name,
      applicationId: 'app-from-page',
      schema: { id: pageId, name, body: [] },
      raw: {},
    });
    const nextDetail = detail(scenario.nextPageId, 'Loaded destination');
    let resolveNext!: (value: typeof nextDetail) => void;
    const nextDefinition = new Promise<typeof nextDetail>((resolve) => {
      resolveNext = resolve;
    });
    mocks.loadLocodeRuntimePageDetail
      .mockResolvedValueOnce(detail(scenario.previousPageId, 'Loaded source'))
      .mockReturnValueOnce(nextDefinition);
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: 'Application',
      raw: {},
    });
    window.history.replaceState(null, '', route(scenario.previousPageId, scenario.previousParams));

    renderHashApp();

    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('Loaded source');
    expect(screen.getByTestId('runtime-page')).toHaveAttribute(
      'data-params',
      JSON.stringify(scenario.previousParams),
    );
    await waitFor(() => expect(mocks.gatewayExecutor).toHaveBeenCalledTimes(1));

    act(() => {
      window.location.hash = route(scenario.nextPageId, scenario.nextParams).split('#')[1]!;
    });
    await waitFor(() => expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledTimes(2));

    // A pending destination must not remount the source's request-producing runtime.
    expect(mocks.gatewayExecutor).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('runtime-page')).not.toBeInTheDocument();

    await act(async () => {
      resolveNext(nextDetail);
      await nextDefinition;
    });

    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('Loaded destination');
    expect(screen.getByTestId('runtime-page')).toHaveAttribute(
      'data-params',
      JSON.stringify(scenario.nextParams),
    );
    expect(mocks.gatewayExecutor).toHaveBeenCalledTimes(2);
  });

  it('adds a forward slide transition for mobile route page pushes', async () => {
    window.history.replaceState(
      null,
      '',
      '/applications/#/app/app-from-page/page/page-1?filter=%7B%22ids%22%3A%5B0%5D%7D',
    );
    mocks.loadLocodeRuntimePageDetail.mockImplementation(async (pageId: string) => ({
      pageId,
      pageName: pageId === 'page-2' ? '第二个移动页面' : '移动列表页',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      surface: 'mobile',
      schema: {
        id: pageId,
        name: pageId === 'page-2' ? '第二个移动页面' : '移动列表页',
        paramsSchema: {
          filter: {
            kind: 'object',
            properties: { ids: { kind: 'array', items: { kind: 'number' } } },
          },
        },
        surface: 'mobile',
        body: [],
      },
      raw: {},
    }));
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    await screen.findByTestId('runtime-page');
    expect(getActiveRuntimePage()).toHaveTextContent('移动列表页');
    expect(JSON.parse(getActiveRuntimePage().getAttribute('data-params')!)).toEqual({
      filter: { ids: [0] },
    });
    expect(getActiveRuntimeMain()).not.toHaveAttribute('data-runtime-mobile-transition');

    fireEvent.click(await screen.findByText('打开第二页'));

    await waitFor(() => {
      expect(getActiveRuntimePage()).toHaveTextContent('第二个移动页面');
    });
    expect(getActiveRuntimeMain()).toHaveAttribute(
      'data-runtime-mobile-transition',
      'enter:forward',
    );
    expect(getRuntimeMainByText('移动列表页')).not.toHaveAttribute(
      'data-runtime-mobile-transition',
    );
  });

  it('adds a back slide transition for mobile browser back navigation', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/page-1');
    mocks.loadLocodeRuntimePageDetail.mockImplementation(async (pageId: string) => ({
      pageId,
      pageName: pageId === 'page-2' ? '第二个移动页面' : '移动列表页',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      surface: 'mobile',
      schema: {
        id: pageId,
        name: pageId === 'page-2' ? '第二个移动页面' : '移动列表页',
        surface: 'mobile',
        body: [],
      },
      raw: {},
    }));
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    await screen.findByTestId('runtime-page');
    expect(getActiveRuntimePage()).toHaveTextContent('移动列表页');
    fireEvent.click(await screen.findByText('打开第二页'));

    await waitFor(() => {
      expect(getActiveRuntimePage()).toHaveTextContent('第二个移动页面');
    });

    await act(async () => {
      window.history.back();
    });

    await waitFor(() => {
      expect(getActiveRuntimePage()).toHaveTextContent('移动列表页');
    });
    expect(getActiveRuntimeMain()).not.toHaveAttribute('data-runtime-mobile-transition');
    expect(getRuntimeMainByText('第二个移动页面')).toHaveAttribute(
      'data-runtime-mobile-transition',
      'exit:back',
    );
  });

  it('keeps mobile route page state when returning from a pushed page', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/page-1');
    mocks.loadLocodeRuntimePageDetail.mockImplementation(async (pageId: string) => ({
      pageId,
      pageName: pageId === 'page-2' ? '第二个移动页面' : '移动列表页',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      surface: 'mobile',
      schema: {
        id: pageId,
        name: pageId === 'page-2' ? '第二个移动页面' : '移动列表页',
        surface: 'mobile',
        body: [],
      },
      raw: {},
    }));
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    await screen.findByTestId('runtime-page');
    fireEvent.change(within(getActiveRuntimePage()).getByLabelText('本地状态-移动列表页'), {
      target: { value: 'keep-list-state' },
    });

    fireEvent.click(await screen.findByText('打开第二页'));
    await waitFor(() => {
      expect(getActiveRuntimePage()).toHaveTextContent('第二个移动页面');
    });

    await act(async () => {
      window.history.back();
    });

    await waitFor(() => {
      expect(getActiveRuntimePage()).toHaveTextContent('移动列表页');
    });
    expect(within(getActiveRuntimePage()).getByLabelText('本地状态-移动列表页')).toHaveValue(
      'keep-list-state',
    );
  });

  it('delivers mobile navigate back result to the restored cached parent page', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-from-page/page/page-1');
    mocks.loadLocodeRuntimePageDetail.mockImplementation(async (pageId: string) => ({
      pageId,
      pageName: pageId === 'page-2' ? '第二个移动页面' : '移动列表页',
      applicationId: 'app-from-page',
      topUnit: 'page-unit',
      surface: 'mobile',
      schema: {
        id: pageId,
        name: pageId === 'page-2' ? '第二个移动页面' : '移动列表页',
        surface: 'mobile',
        body: [],
      },
      raw: {},
    }));
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-from-page',
      appName: '应用一',
      topUnit: 'app-unit',
      raw: {},
    });

    renderHashApp();

    await screen.findByTestId('runtime-page');
    fireEvent.change(within(getActiveRuntimePage()).getByLabelText('本地状态-移动列表页'), {
      target: { value: 'keep-before-refresh' },
    });

    fireEvent.click(await screen.findByText('打开第二页'));
    await waitFor(() => {
      expect(getActiveRuntimePage()).toHaveTextContent('第二个移动页面');
    });

    fireEvent.click(within(getActiveRuntimePage()).getByText('保存并返回'));

    await waitFor(() => {
      expect(getActiveRuntimePage()).toHaveTextContent('移动列表页');
    });
    expect(within(getActiveRuntimePage()).getByLabelText('本地状态-移动列表页')).toHaveValue(
      'keep-before-refresh',
    );
    expect(getActiveRuntimePage()).toHaveAttribute(
      'data-route-result',
      JSON.stringify({
        changed: true,
        entity: 'user',
        operation: 'update',
        primaryKey: 'wang_xf',
        patch: { userName: '王小芳' },
      }),
    );
    expect(getActiveRuntimePage()).toHaveAttribute('data-route-result-version', '1');
  });

  it('uses appSetUp.pageCode as the runtime entry when only applicationId is provided', async () => {
    window.history.replaceState(null, '', '/applications/?applicationId=app-1');
    const replaceState = vi.spyOn(window.history, 'replaceState');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-1',
      appName: '应用一',
      topUnit: 'app-unit',
      appSetUp: { pageCode: 'entry-page' },
      raw: {},
    });
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'entry-page',
      pageName: '入口页面',
      applicationId: 'app-1',
      schema: {
        id: 'entry-page',
        name: '入口页面',
        body: [],
      },
      raw: {},
    });

    renderApp();

    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('入口页面');
    expect(mocks.loadLocodeRuntimeApplication).toHaveBeenCalledWith('app-1');
    expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledWith(
      'entry-page',
      undefined,
      expect.any(Object),
    );
    await waitFor(() => {
      expect(
        replaceState.mock.calls.some((call) =>
          String(call[2]).includes('/app/app-1/page/entry-page'),
        ),
      ).toBe(true);
    });
  });

  it('keeps URL pageId as the entry when pageId and applicationId are both provided', async () => {
    window.history.replaceState(null, '', '/applications/?pageId=url-page&applicationId=app-1');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-1',
      appName: '应用一',
      appSetUp: { pageCode: 'app-entry-page' },
      raw: {},
    });
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'url-page',
      pageName: 'URL页面',
      applicationId: 'app-1',
      schema: {
        id: 'url-page',
        name: 'URL页面',
        body: [],
      },
      raw: {},
    });

    renderApp();

    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('URL页面');
    expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledWith(
      'url-page',
      undefined,
      expect.any(Object),
    );
    expect(mocks.loadLocodeRuntimePageDetail).not.toHaveBeenCalledWith(
      'app-entry-page',
      undefined,
      expect.any(Object),
    );
    const applicationCallOrder = mocks.loadLocodeRuntimeApplication.mock.invocationCallOrder[0];
    const pageCallOrder = mocks.loadLocodeRuntimePageDetail.mock.invocationCallOrder[0];
    expect(applicationCallOrder).toBeDefined();
    expect(pageCallOrder).toBeDefined();
    expect(applicationCallOrder!).toBeLessThan(pageCallOrder!);
  });

  it('uses the first menu page as the runtime entry when application has no configured pageCode', async () => {
    window.history.replaceState(null, '', '/applications/#/app/app-empty');
    const replaceState = vi.spyOn(window.history, 'replaceState');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-empty',
      appName: '空应用',
      appSetUp: {},
      raw: {},
    });
    mocks.locodeRequest.mockResolvedValue([
      {
        applicationId: 'app-empty',
        moduleId: 'module-denied',
        moduleName: '未授权入口',
        moduleType: 'O',
        isInToolbar: 'F',
        preModuleId: 'app-empty',
        pageCode: 'denied-page',
        orderInd: 0,
      },
      {
        applicationId: 'app-empty',
        moduleId: 'module-parent',
        moduleName: '父级菜单',
        moduleType: 'O',
        isInToolbar: 'T',
        preModuleId: 'app-empty',
        orderInd: 1,
        children: [
          {
            applicationId: 'app-empty',
            moduleId: 'module-child',
            moduleName: '首个子页面',
            moduleType: 'O',
            isInToolbar: 'T',
            preModuleId: 'module-parent',
            pageCode: 'first-child-page',
            orderInd: 1,
          },
        ],
      },
      {
        applicationId: 'app-empty',
        moduleId: 'module-sibling',
        moduleName: '平级页面',
        moduleType: 'O',
        isInToolbar: 'T',
        preModuleId: 'app-empty',
        pageCode: 'sibling-page',
        orderInd: 2,
      },
    ]);
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'first-child-page',
      pageName: '首个菜单页面',
      applicationId: 'app-empty',
      schema: {
        id: 'first-child-page',
        name: '首个菜单页面',
        body: [],
      },
      raw: {},
    });

    renderApp();

    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('首个菜单页面');
    expect(mocks.locodeRequest).toHaveBeenCalledWith('/app/runtime/app-empty/menus');
    expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledWith(
      'first-child-page',
      undefined,
      expect.any(Object),
    );
    expect(mocks.loadLocodeRuntimePageDetail).not.toHaveBeenCalledWith(
      'denied-page',
      undefined,
      expect.any(Object),
    );
    expect(mocks.loadLocodeRuntimePageDetail).not.toHaveBeenCalledWith(
      'sibling-page',
      undefined,
      expect.any(Object),
    );
    await waitFor(() => {
      expect(
        replaceState.mock.calls.some((call) =>
          String(call[2]).includes('/app/app-empty/page/first-child-page'),
        ),
      ).toBe(true);
    });
  });

  it('keeps auth disabled until public application detail preload finishes', async () => {
    window.history.replaceState(null, '', '/applications/?pageId=url-page&applicationId=app-1');
    let resolveApplication: (value: unknown) => void = () => undefined;
    mocks.loadLocodeRuntimeApplication.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveApplication = resolve;
      }),
    );
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'url-page',
      pageName: 'URL页面',
      applicationId: 'app-1',
      schema: {
        id: 'url-page',
        name: 'URL页面',
        body: [],
      },
      raw: {},
    });

    renderApp();

    expect(await screen.findByText('正在加载应用信息...')).toBeInTheDocument();
    expect(mocks.useLocodeAuth).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ enabled: false }),
    );
    expect(mocks.loadLocodeRuntimePageDetail).not.toHaveBeenCalled();

    resolveApplication({
      applicationId: 'app-1',
      appName: '应用一',
      appSetUp: { pageCode: 'app-entry-page' },
      raw: {},
    });

    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('URL页面');
    expect(mocks.useLocodeAuth).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ enabled: true }),
    );
  });

  it.each(['/applications/?pageId=page-1', '/documents/app-1'])(
    'offers session verification retry on %s without showing sign-in or loading protected content',
    async (path) => {
      mocks.authStatus = 'unavailable';
      window.history.replaceState(null, '', path);
      renderApp();
      expect(await screen.findByRole('alert')).toHaveTextContent('现有凭证已保留');
      expect(screen.queryByPlaceholderText('账号')).not.toBeInTheDocument();
      expect(mocks.loadLocodeRuntimePageDetail).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: '重新核验登录状态' }));
      await waitFor(() => expect(mocks.refreshSession).toHaveBeenCalledOnce());
    },
  );

  it('shows the configured application login when the backend requires authentication', async () => {
    mocks.authStatus = 'unauthenticated';
    window.history.replaceState(null, '', '/applications/?applicationId=app-login');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-login',
      appName: '考勤管理系统',
      appSetUp: { pageCode: 'entry-page' },
      raw: {},
    });

    renderApp();
    act(() => window.dispatchEvent(new CustomEvent('locode-auth-required')));

    expect(await screen.findByRole('heading', { name: '考勤管理系统' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('考勤管理系统'));
    expect(mocks.loadLocodeRuntimePageDetail).not.toHaveBeenCalled();
  });

  it('renders a public business route for a guest without opening a login page', async () => {
    mocks.authStatus = 'unauthenticated';
    window.history.replaceState(null, '', '/app/app-1/page/public-page');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-1',
      appName: '公开应用',
      appSetUp: {},
      raw: {},
    });
    renderApp();
    expect(await screen.findByTestId('runtime-page')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('账号')).not.toBeInTheDocument();
    expect(mocks.locodeRequest).toHaveBeenCalledWith('/app/runtime/app-1/menus');
  });

  it.each(['GET', 'POST'])(
    'coalesces authentication failures and resets completed %s requests',
    async (method) => {
      window.history.replaceState(null, '', '/app/app-1/page/page-1');
      mocks.loadLocodeRuntimeApplication.mockResolvedValue({
        applicationId: 'app-1',
        appName: '恢复应用',
        appSetUp: {},
        raw: {},
      });
      mocks.refreshSession.mockResolvedValue(true);
      renderApp();
      await screen.findByTestId('runtime-page');
      const requestKey = `${method}:/apis/locode/protected`;
      const fail = () =>
        window.dispatchEvent(new CustomEvent('locode-auth-required', { detail: { requestKey } }));
      await act(async () => {
        fail();
        fail();
      });
      expect(mocks.refreshSession).toHaveBeenCalledTimes(1);
      expect(screen.queryByPlaceholderText('账号')).not.toBeInTheDocument();
      await act(async () => {
        window.dispatchEvent(
          new CustomEvent('locode-request-succeeded', { detail: { requestKey } }),
        );
        fail();
      });
      expect(mocks.refreshSession).toHaveBeenCalledTimes(2);
      await act(async () => {
        fail();
      });
      expect(await screen.findByPlaceholderText('账号')).toBeInTheDocument();
      expect(mocks.refreshSession).toHaveBeenCalledTimes(2);
    },
  );

  it('shows permission errors without starting an authentication recovery', async () => {
    window.history.replaceState(null, '', '/app/app-1/page/private-page');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-1',
      appSetUp: {},
      raw: {},
    });
    mocks.loadLocodeRuntimePageDetail.mockRejectedValueOnce(
      Object.assign(new Error('permission denied'), { status: 403 }),
    );
    renderApp();
    expect(await screen.findByTestId('runtime-access-feedback')).toHaveAttribute(
      'data-access-kind',
      'forbidden',
    );
    expect(screen.queryByText('permission denied')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('账号')).not.toBeInTheDocument();
    expect(mocks.refreshSession).not.toHaveBeenCalled();
  });

  it('loads tenant login directories and renames the directory mode to enterprise login', async () => {
    mocks.authStatus = 'unauthenticated';
    mocks.authLdapDirectories = [{ directoryId: 'global-dir', directoryName: '全局目录' }];
    window.history.replaceState(null, '', '/applications/?applicationId=app-login');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-login',
      appName: '考勤管理系统',
      topUnit: 'tenant-a',
      appSetUp: { pageCode: 'entry-page' },
      raw: {},
    });
    mocks.locodeRequest.mockImplementation(async (path: string) => {
      if (path === '/sys/user-directory/list/tenant-a') {
        return [
          {
            directoryId: 'dir-enterprise',
            directoryName: '企业目录一',
            directoryType: 'LDAP',
            canLogin: true,
          },
        ];
      }
      return [];
    });

    renderApp();
    act(() => window.dispatchEvent(new CustomEvent('locode-auth-required')));

    expect(await screen.findByRole('radio', { name: '企业登录' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '普通账号' })).not.toBeChecked();
    expect(screen.queryByRole('radio', { name: '活动目录' })).not.toBeInTheDocument();
    expect(await screen.findByText('企业目录一')).toBeInTheDocument();
    expect(screen.queryByText('全局目录')).not.toBeInTheDocument();
    expect(mocks.locodeRequest).toHaveBeenCalledWith('/sys/user-directory/list/tenant-a', {
      query: { canLogin: 'true' },
    });
  });

  it('hides the directory login mode when the tenant has no login directories', async () => {
    mocks.authStatus = 'unauthenticated';
    window.history.replaceState(null, '', '/applications/?applicationId=app-login');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-login',
      appName: '考勤管理系统',
      topUnit: 'tenant-a',
      appSetUp: { pageCode: 'entry-page' },
      raw: {},
    });
    mocks.locodeRequest.mockImplementation(async (path: string) => {
      if (path === '/sys/user-directory/list/tenant-a') {
        return [];
      }
      return [];
    });

    renderApp();
    act(() => window.dispatchEvent(new CustomEvent('locode-auth-required')));

    expect(await screen.findByRole('heading', { name: '考勤管理系统' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: '普通账号' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: '活动目录' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: '企业登录' })).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('账号')).toBeInTheDocument();
    expect(mocks.locodeRequest).toHaveBeenCalledWith('/sys/user-directory/list/tenant-a', {
      query: { canLogin: 'true' },
    });
  });

  it('keeps the global directory login mode when the application has no topUnit', async () => {
    mocks.authStatus = 'unauthenticated';
    mocks.authLdapDirectories = [{ directoryId: 'global-dir', directoryName: '全局目录' }];
    window.history.replaceState(null, '', '/applications/?applicationId=app-login');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-login',
      appName: '考勤管理系统',
      appSetUp: { pageCode: 'entry-page' },
      raw: {},
    });

    renderApp();
    act(() => window.dispatchEvent(new CustomEvent('locode-auth-required')));

    expect(await screen.findByRole('radio', { name: '活动目录' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: '企业登录' })).not.toBeInTheDocument();
    expect(
      mocks.locodeRequest.mock.calls.some(([path]) =>
        String(path).includes('/sys/user-directory/list/'),
      ),
    ).toBe(false);
  });

  it('shows an error when applicationId entry has no configured pageCode', async () => {
    window.history.replaceState(null, '', '/applications/?applicationId=app-empty');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-empty',
      appName: '空应用',
      appSetUp: {},
      raw: {},
    });
    mocks.locodeRequest.mockResolvedValue([
      {
        applicationId: 'app-empty',
        moduleId: 'module-parent',
        moduleName: '父级菜单',
        moduleType: 'O',
        isInToolbar: 'T',
        preModuleId: 'app-empty',
        children: [],
      },
    ]);

    renderApp();

    expect(await screen.findByText('尚未配置业务入口，或没有可访问页面')).toBeInTheDocument();
    expect(mocks.loadLocodeRuntimePageDetail).not.toHaveBeenCalled();
  });

  it('shows the loading error when runtime page detail request fails', async () => {
    window.history.replaceState(null, '', '/applications/?pageId=broken-page&applicationId=app-1');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-1',
      appName: '应用一',
      logoFileId: 'logo-file-1',
      topUnit: 'app-unit',
      raw: {},
    });
    mocks.loadLocodeRuntimePageDetail.mockRejectedValue(new Error('页面定义接口异常'));

    renderApp();

    expect(await screen.findByText('页面加载失败')).toBeInTheDocument();
    expect(screen.getByText('页面定义接口异常')).toBeInTheDocument();
    expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledWith(
      'broken-page',
      undefined,
      expect.any(Object),
    );
  });

  it('shows a 404 result when neither applicationId nor pageId is provided', () => {
    window.history.replaceState(null, '', '/applications/');

    renderApp();

    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByText('乐扣低代码平台')).toBeInTheDocument();
    expect(screen.getByText('User')).toBeInTheDocument();
    expect(
      screen.getByText('未找到应用入口，请在地址中提供 applicationId 或 pageId'),
    ).toBeInTheDocument();
    expect(mocks.loadLocodeRuntimeApplication).not.toHaveBeenCalled();
    expect(mocks.loadLocodeRuntimePageDetail).not.toHaveBeenCalled();
  });

  it.each([
    [{ runtimePageError: 'definition' }, '页面不存在或尚未发布'],
    [{ status: 403 }, '暂时无法访问此页面'],
  ])(
    'distinguishes missing formal definitions and permission failures: %s',
    async (details, title) => {
      window.history.replaceState(
        null,
        '',
        '/applications/?pageId=unpublished&applicationId=app-1',
      );
      mocks.loadLocodeRuntimePageDetail.mockRejectedValue(Object.assign(new Error(title), details));
      renderApp();
      expect(await screen.findByText(title)).toBeInTheDocument();
      expect(mocks.loadLocodeRuntimePageDraftDetail).not.toHaveBeenCalled();
      expect(screen.queryByText('网站施工中')).not.toBeInTheDocument();
    },
  );
  it.each([
    [undefined, 'right-bottom'],
    [undefined, 'header'],
  ])(
    'mounts optional IM once across page navigation (%s, %s), and removes it on logout',
    async (surface, placement) => {
      window.history.replaceState(null, '', '/app/app-1/page/page-1');
      mocks.loadLocodeRuntimeApplication.mockResolvedValue({
        applicationId: 'app-1',
        topUnit: 'tenant',
        appSetUp: { im: { enabled: true, placement } },
        raw: {},
      });
      mocks.loadLocodeRuntimePageDetail.mockImplementation(async (pageId: string) => ({
        pageId,
        applicationId: 'app-1',
        topUnit: 'tenant',
        surface,
        schema: { version: '1.0.0', name: pageId, dataSource: {}, methods: {}, nodes: [] },
        raw: {},
      }));
      const view = renderApp();
      expect(await screen.findByTestId('application-im')).toHaveAttribute('data-tenant', 'tenant');
      expect(screen.getByTestId('application-im')).toHaveAttribute('data-placement', placement);
      expect(mocks.imMount).toHaveBeenCalledTimes(1);
      await act(async () => {
        window.history.pushState(null, '', '/app/app-1/page/page-2');
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      await waitFor(() =>
        expect(mocks.loadLocodeRuntimePageDetail).toHaveBeenCalledWith(
          'page-2',
          undefined,
          expect.anything(),
        ),
      );
      expect(mocks.imMount).toHaveBeenCalledTimes(1);
      expect(mocks.imUnmount).not.toHaveBeenCalled();
      mocks.authStatus = 'unauthenticated';
      view.rerender(
        <BrowserRouter>
          <App />
        </BrowserRouter>,
      );
      await waitFor(() => expect(screen.queryByTestId('application-im')).not.toBeInTheDocument());
      expect(mocks.imUnmount).toHaveBeenCalledTimes(1);
    },
  );

  it('mounts configured application IM for mobile pages inside application routes', async () => {
    window.history.replaceState(null, '', '/app/app-1/page/page-1');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-1',
      topUnit: 'tenant',
      appSetUp: { im: { enabled: true, placement: 'left-bottom' } },
      raw: {},
    });
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      applicationId: 'app-1',
      topUnit: 'tenant',
      surface: 'mobile',
      schema: {
        version: '1.0.0',
        name: '移动页面',
        surface: 'mobile',
        dataSource: {},
        methods: {},
        nodes: [],
      },
      raw: {},
    });
    renderApp();
    await screen.findByTestId('runtime-page');
    expect(await screen.findByTestId('application-im')).toHaveAttribute(
      'data-placement',
      'left-bottom',
    );
    expect(screen.getByText('User')).toBeInTheDocument();
    expect(mocks.imMount).toHaveBeenCalledTimes(1);
    expect(mocks.imUnmount).not.toHaveBeenCalled();
  });

  it.each([undefined, { im: { enabled: false } }, { im: { enabled: 'true' } }])(
    'leaves IM disabled for absent or invalid configuration: %s',
    async (appSetUp) => {
      window.history.replaceState(null, '', '/app/app-1/page/page-1');
      mocks.loadLocodeRuntimeApplication.mockResolvedValue({
        applicationId: 'app-1',
        topUnit: 'tenant',
        appSetUp,
        raw: {},
      });
      mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
        pageId: 'page-1',
        applicationId: 'app-1',
        schema: { version: '1.0.0', name: '测试页面', dataSource: {}, methods: {}, nodes: [] },
        raw: {},
      });
      renderApp();
      await screen.findByTestId('runtime-page');
      expect(screen.queryByTestId('application-im')).not.toBeInTheDocument();
      expect(mocks.imMount).not.toHaveBeenCalled();
    },
  );

  it('does not add IM to standalone pages even when their owning application enables it', async () => {
    window.history.replaceState(null, '', '/page/page-1');
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-1',
      topUnit: 'tenant',
      appSetUp: { im: { enabled: true } },
      raw: {},
    });
    mocks.loadLocodeRuntimePageDetail.mockResolvedValue({
      pageId: 'page-1',
      applicationId: 'app-1',
      schema: { version: '1.0.0', name: '独立页面', dataSource: {}, methods: {}, nodes: [] },
      raw: {},
    });
    renderApp();
    await screen.findByTestId('runtime-page');
    expect(screen.queryByTestId('application-im')).not.toBeInTheDocument();
    expect(mocks.imMount).not.toHaveBeenCalled();
  });

  it('removes the previous app IM while switching to an app where IM is disabled', async () => {
    window.history.replaceState(null, '', '/app/app-1/page/page-1');
    mocks.loadLocodeRuntimeApplication.mockImplementation(async (applicationId: string) => ({
      applicationId,
      topUnit: 'tenant',
      appSetUp: { im: { enabled: applicationId === 'app-1' } },
      raw: {},
    }));
    mocks.loadLocodeRuntimePageDetail.mockImplementation(async (pageId: string) => ({
      pageId,
      applicationId: pageId === 'page-1' ? 'app-1' : 'app-2',
      topUnit: 'tenant',
      schema: { version: '1.0.0', name: pageId, dataSource: {}, methods: {}, nodes: [] },
      raw: {},
    }));
    renderApp();
    await screen.findByTestId('application-im');
    await act(async () => {
      window.history.pushState(null, '', '/app/app-2/page/page-2');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await waitFor(() => expect(mocks.loadLocodeRuntimeApplication).toHaveBeenCalledWith('app-2'));
    await waitFor(() => expect(screen.queryByTestId('application-im')).not.toBeInTheDocument());
    expect(mocks.imMount).toHaveBeenCalledTimes(1);
    expect(mocks.imUnmount).toHaveBeenCalledTimes(1);
  });
});
