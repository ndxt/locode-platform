/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReactPageRuntimeView } from './runtime';
import { createReactPageTemplate } from './react-page-template';
import { ApplicationPageHostProvider } from '@shenbi/locode-runtime-components';

const externalDepsMock = vi.hoisted(() => ({
  loadReactPageExternalDependency: vi.fn(),
  loadReactPageExternalModules: vi.fn(),
  readReactPageExternalConfig: vi.fn(() => ({})),
}));

vi.mock('./react-page-external-deps', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./react-page-external-deps')>();
  return {
    ...actual,
    loadReactPageExternalDependency: externalDepsMock.loadReactPageExternalDependency,
    loadReactPageExternalModules: externalDepsMock.loadReactPageExternalModules,
    readReactPageExternalConfig: externalDepsMock.readReactPageExternalConfig,
  };
});

beforeEach(() => {
  externalDepsMock.loadReactPageExternalDependency.mockReset();
  externalDepsMock.loadReactPageExternalModules.mockReset();
  externalDepsMock.readReactPageExternalConfig.mockReset();
  externalDepsMock.readReactPageExternalConfig.mockReturnValue({});
  localStorage.clear();
  vi.restoreAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('ReactPageRuntimeView', () => {
  it('passes optional workspace navigation, lifecycle and scoped UI into the actual TSX view', async () => {
    const navigate = vi.fn();
    const setTitle = vi.fn();
    const setDirty = vi.fn();
    const refreshTabs = vi.fn(async () => ({ accepted: 1, unsupported: 0, missing: false }));
    const unregister = vi.fn();
    const onRefresh = vi.fn(() => unregister);
    const componentLibrary = {
      Button: ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
        <button data-testid="scoped-button" onClick={onClick}>
          {children}
        </button>
      ),
    } as unknown as ComponentProps<typeof ReactPageRuntimeView>['componentLibrary'];
    render(
      <ReactPageRuntimeView
        source={`export default function Page({React, antd, locode}) {
        React.useEffect(() => {
          locode.workspace.setTitle('Contract A');
          locode.workspace.setDirty(true);
          return locode.workspace.onRefresh(() => locode.workspace.refreshTabs('opener'));
        }, [locode.workspace]);
        return <antd.Button onClick={() => locode.navigate({pageId: 'detail'})}>Open contract</antd.Button>;
      }`}
        workspace={{ instanceId: 'contract-a', setTitle, setDirty, refreshTabs, onRefresh }}
        navigate={navigate}
        componentLibrary={componentLibrary}
      />,
    );
    fireEvent.click(await screen.findByTestId('scoped-button'));
    expect(setTitle).toHaveBeenCalledWith('Contract A');
    expect(setDirty).toHaveBeenCalledWith(true);
    expect(onRefresh).toHaveBeenCalledWith(expect.any(Function));
    expect(onRefresh.mock.calls.length - unregister.mock.calls.length).toBe(1);
    expect(navigate).toHaveBeenCalledWith({ pageId: 'detail' });
  });
  it('shares the application host context with compiled application page imports', async () => {
    externalDepsMock.loadReactPageExternalModules.mockImplementation(async (specifiers, options) =>
      Object.fromEntries(specifiers.map((name: string) => [name, options.hostModules[name]])),
    );
    render(
      <ApplicationPageHostProvider
        value={{
          outlet: <div>Host business content</div>,
          configuration: { powerLimit: true, heartbeat: true },
        }}
      >
        <ReactPageRuntimeView
          source={`import { ApplicationOutlet, useApplicationPageHost } from '@shenbi/locode-runtime-components';
export default function Framework() {
  const host = useApplicationPageHost();
  return <main><p>{JSON.stringify(host.configuration)}</p><ApplicationOutlet /></main>;
}`}
        />
      </ApplicationPageHostProvider>,
    );
    expect(await screen.findByText('Host business content')).toBeTruthy();
    expect(screen.getByText('{"powerLimit":true,"heartbeat":true}')).toBeTruthy();
  });

  it('injects typed page parameters and updates them when navigation changes', async () => {
    const source = `export default function Page({ React, locode }) {
      return <main>{JSON.stringify(locode.params)}</main>;
    }`;
    const params = { recordId: 'record-1', enabled: false, count: 0, filter: { ids: [1, 2] } };
    const view = render(<ReactPageRuntimeView source={source} params={params} />);
    expect(await screen.findByText(JSON.stringify(params))).toBeTruthy();
    view.rerender(<ReactPageRuntimeView source={source} params={{ recordId: 'record-2' }} />);
    expect(await screen.findByText('{"recordId":"record-2"}')).toBeTruthy();
  });
  it('renders the default TSX template as a React component', async () => {
    render(
      <ReactPageRuntimeView
        source={createReactPageTemplate('Runtime Demo')}
        fileName="runtime-demo.page.tsx"
        pageId="runtime-demo"
        appId="app-1"
      />,
    );

    expect(await screen.findByText('Runtime Demo')).toBeTruthy();
    expect(screen.getByText(/Count:\s*0/)).toBeTruthy();
  });

  it('shows compiler diagnostics for invalid TSX source', async () => {
    render(
      <ReactPageRuntimeView
        source="export default function Page() { return <main>; }"
        fileName="broken.page.tsx"
      />,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/expected|JSX|compile/i).length).toBeGreaterThan(0);
    });
  });

  it('provides assetUrl and apiPrefix in the locode runtime context', async () => {
    render(
      <ReactPageRuntimeView
        source={`type ReactPageProps = {
  React: typeof import('react');
  antd: typeof import('antd');
  icons: typeof import('lucide-react');
  locode: {
    apiPrefix?: string;
    assetUrl: (fileId: string, mode?: 'preview' | 'download') => string;
  };
};

export default function Page({ React, locode }: ReactPageProps) {
  return (
    <main>
      <span>{locode.apiPrefix}</span>
      <img alt="asset" src={locode.assetUrl('asset 1')} />
      <a href={locode.assetUrl('asset 1', 'download')}>download</a>
    </main>
  );
}`}
        fileName="asset-url.page.tsx"
      />,
    );

    expect(await screen.findByText('/apis/locode')).toBeTruthy();
    expect(screen.getByAltText('asset').getAttribute('src')).toBe(
      '/apis/locode/file/download/preview/asset%201',
    );
    expect(screen.getByText('download').getAttribute('href')).toBe(
      '/apis/locode/file/download/file/asset%201',
    );
  });

  it('provides an authorized locode.request helper with query support', async () => {
    localStorage.setItem('locode2_store', JSON.stringify({ accessToken: 'token-1' }));
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(JSON.stringify({ code: 0, data: { name: '查询成功' } }), {
          headers: { 'x-auth-token': 'token-2' },
        }),
    );

    render(
      <ReactPageRuntimeView
        source={`type ReactPageProps = {
  React: typeof import('react');
  locode: {
    request: <T = unknown>(path: string, options?: {
      method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
      query?: Record<string, unknown>;
      body?: unknown;
      headers?: Record<string, string>;
    }) => Promise<T>;
  };
};

export default function Page({ React, locode }: ReactPageProps) {
  const [name, setName] = React.useState('loading');
  React.useEffect(() => {
    locode.request<{ name: string }>('/oil/demo/list', {
      query: { pageNo: 1, status: 'ready' },
      headers: { 'x-demo': 'yes' },
    }).then((data) => setName(data.name));
  }, [locode]);
  return <main>{name}</main>;
}`}
        fileName="request.page.tsx"
      />,
    );

    expect(await screen.findByText('查询成功')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalled();
    const [input, init] = fetchMock.mock.calls.at(-1) ?? [];
    const url = new URL(String(input));
    expect(url.pathname).toBe('/apis/locode/oil/demo/list');
    expect(url.searchParams.get('pageNo')).toBe('1');
    expect(url.searchParams.get('status')).toBe('ready');
    const headers = new Headers(init?.headers);
    expect(headers.get('x-auth-token')).toBe('token-1');
    expect(headers.get('x-demo')).toBe('yes');
    expect((init as RequestInit & { runtimeAccessScope?: string }).runtimeAccessScope).toBe(
      'operation',
    );
    expect(localStorage.getItem('locode2_store')).toContain('token-2');
  });

  it('dispatches auth-required when locode.request receives a 401 response', async () => {
    localStorage.setItem('locode2_store', JSON.stringify({ accessToken: 'expired-token' }));
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () => new Response(JSON.stringify({ message: '登录失效' }), { status: 401 }),
    );
    const authRequired = vi.fn();
    window.addEventListener('locode-auth-required', authRequired);

    render(
      <ReactPageRuntimeView
        source={`type ReactPageProps = {
  React: typeof import('react');
  locode: {
    request: <T = unknown>(path: string) => Promise<T>;
  };
};

export default function Page({ React, locode }: ReactPageProps) {
  const [status, setStatus] = React.useState('loading');
  React.useEffect(() => {
    locode.request('/oil/demo/list').catch(() => setStatus('failed'));
  }, [locode]);
  return <main>{status}</main>;
}`}
        fileName="request-401.page.tsx"
      />,
    );

    expect(await screen.findByText('failed')).toBeTruthy();
    await waitFor(() => {
      expect(authRequired).toHaveBeenCalled();
    });
    expect(localStorage.getItem('locode2_store')).not.toContain('expired-token');
    window.removeEventListener('locode-auth-required', authRequired);
  });

  it('provides a locode.gateway helper backed by /dde/run', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(
        async () => new Response(JSON.stringify({ code: 0, data: { total: 2 } })),
      );

    render(
      <ReactPageRuntimeView
        source={`type ReactPageProps = {
  React: typeof import('react');
  locode: {
    gateway: <T = unknown>(apiId: string, request?: {
      method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
      query?: Record<string, unknown>;
      body?: unknown;
    }) => Promise<T>;
  };
};

export default function Page({ React, locode }: ReactPageProps) {
  const [total, setTotal] = React.useState(0);
  React.useEffect(() => {
    locode.gateway<{ total: number }>('api-demo-1', {
      method: 'POST',
      query: { debug: true },
      body: { status: 'ready' },
    }).then((data) => setTotal(data.total));
  }, [locode]);
  return <main>total: {total}</main>;
}`}
        fileName="gateway.page.tsx"
      />,
    );

    expect(await screen.findByText('total: 2')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalled();
    const [input, init] = fetchMock.mock.calls.at(-1) ?? [];
    const url = new URL(String(input));
    expect(url.pathname).toBe('/apis/locode/dde/run/api-demo-1');
    expect(url.searchParams.get('debug')).toBe('true');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ status: 'ready' }));
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    expect((init as RequestInit & { runtimeAccessScope?: string }).runtimeAccessScope).toBe(
      'operation',
    );
  });

  it.each([
    { helper: 'request', scope: 'page' },
    { helper: 'gateway', scope: 'page' },
    { helper: 'gateway', scope: 'operation' },
  ])(
    'passes explicit $helper $scope feedback scope without adding it to API data',
    async ({ helper, scope }) => {
      const fetcher = vi.fn(
        async () =>
          new Response(JSON.stringify({ code: 0, data: {} }), {
            headers: { 'content-type': 'application/json' },
          }),
      );
      render(
        <ReactPageRuntimeView
          fetcher={fetcher}
          source={`export default function Page({ React, locode }) {
      const [status, setStatus] = React.useState('loading');
      React.useEffect(() => { locode.${helper}('demo', { accessScope: '${scope}', query: { choice: 1 } }).then(() => setStatus('done')); }, [locode]);
      return <main>{status}</main>;
    }`}
        />,
      );
      expect(await screen.findByText('done')).toBeTruthy();
      const [url, init] = fetcher.mock.calls[0] as unknown as [
        string,
        RequestInit & { runtimeAccessScope?: string },
      ];
      expect(init.runtimeAccessScope).toBe(scope);
      expect(new URL(url).searchParams.get('choice')).toBe('1');
      expect(new URL(url).searchParams.has('accessScope')).toBe(false);
      expect(new Headers(init.headers).has('accessScope')).toBe(false);
      expect(init.body).toBeUndefined();
    },
  );

  it('uses the draft Gateway for ordinary calls in a React page draft preview', async () => {
    const request = vi.fn().mockResolvedValue({ title: '会议详情' });
    render(
      <ReactPageRuntimeView
        draftPreview
        request={request}
        source={`export default function Page({ React, locode }) {
          const [title, setTitle] = React.useState('');
          React.useEffect(() => {
            locode.gateway('meeting', { query: { id: '42' }, accessScope: 'page' })
              .then((data) => setTitle(data.title));
          }, [locode]);
          return <main>{title}</main>;
        }`}
      />,
    );
    expect(await screen.findByText('会议详情')).toBeTruthy();
    expect(request).toHaveBeenCalledWith(
      '/dde/runDraft/meeting',
      expect.objectContaining({
        method: 'GET',
        query: { id: '42' },
        accessScope: 'page',
      }),
    );
  });

  it('keeps GET downloads operation-scoped even when the caller requests page scope', async () => {
    const createObjectUrl = URL.createObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:download');
    try {
      const fetcher = vi.fn(async () => new Response('download bytes'));
      render(
        <ReactPageRuntimeView
          draftPreview
          fetcher={fetcher}
          source={`export default function Page({ React, locode }) {
        const [status, setStatus] = React.useState('loading');
        React.useEffect(() => { locode.downloadGateway('demo', { method: 'GET', accessScope: 'page' }).then(() => setStatus('downloaded')); }, [locode]);
        return <main>{status}</main>;
      }`}
        />,
      );
      expect(await screen.findByText('downloaded')).toBeTruthy();
      const [url, init] = fetcher.mock.calls[0] as unknown as [
        string,
        RequestInit & { runtimeAccessScope?: string },
      ];
      expect(new URL(url).pathname).toBe('/apis/locode/dde/run/demo');
      expect(init.method).toBe('GET');
      expect(init.runtimeAccessScope).toBe('operation');
    } finally {
      URL.createObjectURL = createObjectUrl;
    }
  });

  it('renders top-level helper components that contain JSX', async () => {
    render(
      <ReactPageRuntimeView
        source={`function Panel() {
  return <section>Helper JSX rendered</section>;
}

export default function Page() {
  return <Panel />;
}`}
        fileName="helper-jsx.page.tsx"
      />,
    );

    expect(await screen.findByText('Helper JSX rendered')).toBeTruthy();
  });

  it('renders JSX imported from relative React Page modules', async () => {
    render(
      <ReactPageRuntimeView
        source={`import { Panel } from './components/Panel';

export default function Page() {
  return <Panel />;
}`}
        fileName="multi-file.page.tsx"
        modules={{
          './components/Panel.tsx': `export function Panel() {
  return <section>模块 JSX 已渲染</section>;
}`,
        }}
      />,
    );

    expect(await screen.findByText('模块 JSX 已渲染')).toBeTruthy();
  });

  it('shows an external dependency loading state', async () => {
    externalDepsMock.loadReactPageExternalModules.mockReturnValue(new Promise(() => undefined));

    render(
      <ReactPageRuntimeView
        source={`import dayjs from 'dayjs';

export default function Page() {
  return <main>{dayjs().format('YYYY')}</main>;
}`}
        fileName="external.page.tsx"
      />,
    );

    expect(await screen.findByText('正在加载 React Page 外部依赖...')).toBeTruthy();
  });
});
