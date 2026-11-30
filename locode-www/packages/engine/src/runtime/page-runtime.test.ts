import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { usePageRuntime, type UsePageRuntimeOptions } from './page-runtime';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function createResponse(data: any, ok = true, status = 200) {
  return {
    ok,
    status,
    headers: {
      get: (name: string) => (name.toLowerCase() === 'content-type' ? 'application/json' : null),
    },
    json: async () => data,
    text: async () => JSON.stringify(data),
  } as Response;
}

function renderPageRuntimeHook(page: PageSchema, options: UsePageRuntimeOptions = {}) {
  let latest = null as ReturnType<typeof usePageRuntime> | null;

  function Harness(props: { schema: PageSchema; runtimeOptions: UsePageRuntimeOptions }) {
    latest = usePageRuntime(props.schema, props.runtimeOptions);
    return null;
  }

  const container = document.createElement('div');
  const root = createRoot(container);

  const render = async (schema: PageSchema, runtimeOptions: UsePageRuntimeOptions) => {
    await act(async () => {
      root.render(createElement(Harness, { schema, runtimeOptions }));
    });
  };

  return {
    async mount() {
      await render(page, options);
    },
    async rerender(nextPage: PageSchema, nextOptions: UsePageRuntimeOptions = options) {
      await render(nextPage, nextOptions);
    },
    getLatest() {
      if (!latest) {
        throw new Error('Hook 尚未初始化');
      }
      return latest;
    },
    async flush() {
      await act(async () => {
        await Promise.resolve();
      });
      await act(async () => {
        await Promise.resolve();
      });
    },
    async unmount() {
      await act(async () => {
        root.unmount();
      });
    },
  };
}

describe('runtime/page-runtime', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it('updates the application binding and computed dependencies when a host is reused', async () => {
    const page: PageSchema = {
      body: [],
      computed: {
        currentApp: { deps: ['app.applicationId'], expr: '{{ app.applicationId }}' },
      },
    };
    const harness = renderPageRuntimeHook(page, { applicationId: 'first' });
    await harness.mount();
    expect(harness.getLatest().computed.currentApp).toBe('first');
    await harness.rerender(page, { applicationId: 'second' });
    expect(harness.getLatest().computed.currentApp).toBe('second');
    await harness.unmount();
  });

  it('runs a controlled first query once and preserves native initialization on an ordinary mount', async () => {
    const native = vi.fn().mockResolvedValue({ status: 200, data: [], logs: [] });
    const authorized = vi.fn().mockResolvedValue({ status: 200, data: [], logs: [] });
    const page: PageSchema = {
      body: { component: 'Form', id: 'filters' },
      assistantActions: {
        search: {
          label: 'Search',
          effect: 'query',
          inputs: [],
          formRef: 'filters',
          method: 'read',
        },
      },
      methods: { read: { body: [{ type: 'callGateway', gatewayFileId: 'rows', method: 'GET' }] } },
      lifecycle: { onMount: [{ type: 'callMethod', name: 'read' }] },
    };
    const controlled = renderPageRuntimeHook(page, {
      assistantEntry: true,
      gatewayExecutor: native,
    });
    await controlled.mount();
    const runtime = controlled.getLatest();
    runtime.registerRef('filters', { getFieldsValue: () => ({}), setFieldsValue: () => {} });
    await act(async () => {
      const receipt = await runtime.assistantPage!.execute(
        { actionId: 'search', values: {}, requestId: 'first' },
        authorized,
      );
      expect(receipt.status).toBe('success');
    });
    expect(native).not.toHaveBeenCalled();
    expect(authorized).toHaveBeenCalledExactlyOnceWith(
      'rows',
      expect.objectContaining({ method: 'GET', accessScope: 'operation' }),
    );
    await controlled.unmount();
    await expect(
      runtime.assistantPage!.execute(
        { actionId: 'search', values: {}, requestId: 'stale' },
        authorized,
      ),
    ).rejects.toThrow();
    const ordinary = renderPageRuntimeHook(page, { gatewayExecutor: native });
    await ordinary.mount();
    await ordinary.flush();
    expect(native).toHaveBeenCalledExactlyOnceWith(
      'rows',
      expect.objectContaining({ method: 'GET', accessScope: 'page' }),
    );
    await ordinary.unmount();
  });

  it('root initialization, including expression method calls, is page scope; UI calls are operations', async () => {
    const gatewayExecutor = vi.fn().mockResolvedValue({ status: 200, data: {}, logs: [] });
    const page: PageSchema = {
      body: [],
      methods: { query: { body: [{ type: 'callGateway', gatewayFileId: 'main-list' }] } },
      lifecycle: {
        onLoad: [{ type: 'callMethod', name: 'query' }],
        onMount: [{ type: 'script', code: 'return ctx.query();' }],
        onUnmount: [{ type: 'callMethod', name: 'query' }],
      },
    };
    const harness = renderPageRuntimeHook(page, { gatewayExecutor });
    await harness.mount();
    await harness.flush();
    expect(gatewayExecutor.mock.calls.map(([, request]) => request.accessScope)).toEqual([
      'page',
      'page',
    ]);
    await act(async () =>
      harness.getLatest().executeActions([{ type: 'callMethod', name: 'query' }]),
    );
    expect(gatewayExecutor.mock.calls[2]?.[1].accessScope).toBe('operation');
    await harness.unmount();
    expect(gatewayExecutor.mock.calls[3]?.[1].accessScope).toBe('operation');
  });

  it.each(['page', 'operation'] as const)(
    'automatic datasource and callback inherit runtime %s scope',
    async (accessScope) => {
      const fetcher = vi.fn().mockResolvedValue(createResponse([]));
      const gatewayExecutor = vi.fn().mockResolvedValue({ status: 200, data: {}, logs: [] });
      const page: PageSchema = {
        body: [],
        dataSources: {
          main: {
            auto: true,
            api: { url: '/main' },
            onSuccess: [{ type: 'callGateway', gatewayFileId: 'summary' }],
          },
        },
      };
      const harness = renderPageRuntimeHook(page, { fetcher, gatewayExecutor, accessScope });
      await harness.mount();
      await harness.flush();
      expect(fetcher).toHaveBeenCalledWith(
        '/main',
        expect.objectContaining({ runtimeAccessScope: accessScope }),
      );
      expect(gatewayExecutor).toHaveBeenCalledWith(
        'summary',
        expect.objectContaining({ accessScope, accessScopeExplicit: false }),
      );
      await harness.unmount();
    },
  );

  it('observes actual lifecycle failures once, retains diagnostics and never retries', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const observer = vi.fn();
    const page: PageSchema = {
      body: { component: 'Container' },
      lifecycle: { onLoad: [{ type: 'throw', message: 'actual lifecycle failure' }] },
    };
    const harness = renderPageRuntimeHook(page, { onLifecycleError: observer });
    await harness.mount();
    await harness.flush();
    await harness.rerender(page);
    await harness.flush();
    expect(observer).toHaveBeenCalledTimes(1);
    expect(observer).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'actual lifecycle failure' }),
      'onLoad',
    );
    expect(errorLog).toHaveBeenCalledWith(
      '[shenbi] onLoad lifecycle failed',
      expect.objectContaining({ message: 'actual lifecycle failure' }),
    );
    await harness.unmount();
  });

  it('params 会合并 page.params 与 options.params，且 options 优先', async () => {
    const page: PageSchema = {
      body: { component: 'Container' },
      params: {
        fromPage: 'page',
        override: 'page',
      },
    };

    const harness = renderPageRuntimeHook(page, {
      params: {
        fromOption: 'option',
        override: 'option',
      },
    });

    await harness.mount();
    const first = harness.getLatest().getContext().params;
    expect(first).toEqual({
      fromPage: 'page',
      fromOption: 'option',
      override: 'option',
    });

    await harness.rerender(page, {
      params: {
        fromOption: 'option-2',
        override: 'option-2',
      },
    });
    const second = harness.getLatest().getContext().params;
    expect(second).toEqual({
      fromPage: 'page',
      fromOption: 'option-2',
      override: 'option-2',
    });

    await harness.unmount();
  });

  it('utils.dayjs 会暴露到表达式上下文', async () => {
    const page: PageSchema = {
      body: { component: 'Container' },
    };

    const harness = renderPageRuntimeHook(page);

    await harness.mount();
    const context = harness.getLatest().getContext();

    expect(context.utils.dayjs('2026-06-18').format('YYYY-MM-DD')).toBe('2026-06-18');

    await harness.unmount();
  });

  it('methods 会作为返回 Promise 的函数暴露到表达式上下文', async () => {
    const page: PageSchema = {
      body: { component: 'Container' },
      state: {
        loaded: { default: false },
        selected: { default: '' },
      },
      methods: {
        loadMore: {
          body: [{ type: 'setState', key: 'loaded', value: true }],
        },
        selectUser: {
          params: ['value'],
          body: [{ type: 'setState', key: 'selected', value: '{{params.value}}' }],
        },
      },
    };

    const harness = renderPageRuntimeHook(page);

    await harness.mount();
    const context = harness.getLatest().getContext();

    expect(typeof context.loadMore).toBe('function');
    let loadPromise: Promise<void> | undefined;
    await act(async () => {
      loadPromise = context.loadMore();
      expect(loadPromise).toBeInstanceOf(Promise);
      await loadPromise;
    });
    expect(harness.getLatest().state.loaded).toBe(true);

    await act(async () => {
      await harness.getLatest().getContext().selectUser('alice');
    });
    expect(harness.getLatest().state.selected).toBe('alice');

    await harness.unmount();
  });

  it('onLoad/onMount 仅首次加载执行一次，onUnmount 在卸载时执行一次', async () => {
    const info = vi.fn();
    const pageA: PageSchema = {
      id: 'a',
      body: { component: 'Container' },
      lifecycle: {
        onLoad: [{ type: 'message', level: 'info', content: 'load-a' }],
        onMount: [{ type: 'message', level: 'info', content: 'mount-a' }],
        onUnmount: [{ type: 'message', level: 'info', content: 'unmount-a' }],
      },
    };
    const pageB: PageSchema = {
      id: 'b',
      body: { component: 'Container' },
      lifecycle: {
        onLoad: [{ type: 'message', level: 'info', content: 'load-b' }],
        onMount: [{ type: 'message', level: 'info', content: 'mount-b' }],
        onUnmount: [{ type: 'message', level: 'info', content: 'unmount-b' }],
      },
    };

    const harness = renderPageRuntimeHook(pageA, {
      message: { info },
    });
    await harness.mount();
    await harness.flush();

    expect(info).toHaveBeenCalledWith('load-a');
    expect(info).toHaveBeenCalledWith('mount-a');
    expect(info).not.toHaveBeenCalledWith('load-b');
    expect(info).not.toHaveBeenCalledWith('mount-b');

    await harness.rerender(pageB, {
      message: { info },
    });
    await harness.flush();

    expect(info).not.toHaveBeenCalledWith('load-b');
    expect(info).not.toHaveBeenCalledWith('mount-b');

    await harness.unmount();
    await harness.flush();

    const unmountCalls = info.mock.calls.filter(([message]) =>
      String(message).startsWith('unmount'),
    );
    expect(unmountCalls).toHaveLength(1);
    expect(info).toHaveBeenCalledWith('unmount-a');
    expect(info).not.toHaveBeenCalledWith('unmount-b');
  });

  it('lifecycleMeta disabled 会跳过生命周期但旧 schema 默认启用', async () => {
    const info = vi.fn();
    const page: PageSchema = {
      id: 'lifecycle-meta',
      body: { component: 'Container' },
      lifecycle: {
        onLoad: [{ type: 'message', level: 'info', content: 'load' }],
        onMount: [{ type: 'message', level: 'info', content: 'mount' }],
        onUnmount: [{ type: 'message', level: 'info', content: 'unmount' }],
      },
      lifecycleMeta: {
        onLoad: { enabled: false },
        onUnmount: { enabled: false },
      },
    };

    const harness = renderPageRuntimeHook(page, {
      message: { info },
    });
    await harness.mount();
    await harness.flush();

    expect(info).not.toHaveBeenCalledWith('load');
    expect(info).toHaveBeenCalledWith('mount');

    await harness.unmount();
    await harness.flush();

    expect(info).not.toHaveBeenCalledWith('unmount');

    const legacyHarness = renderPageRuntimeHook(
      {
        id: 'legacy-lifecycle',
        body: { component: 'Container' },
        lifecycle: {
          onLoad: [{ type: 'message', level: 'info', content: 'legacy-load' }],
        },
      },
      {
        message: { info },
      },
    );
    await legacyHarness.mount();
    await legacyHarness.flush();

    expect(info).toHaveBeenCalledWith('legacy-load');
    await legacyHarness.unmount();
  });

  it('onShow 在缓存页恢复 active 时触发并接收返回结果', async () => {
    const page: PageSchema = {
      id: 'cached-page',
      body: { component: 'Container' },
      state: {
        shown: { default: 0 },
        lastName: { default: '' },
      },
      lifecycle: {
        onShow: [
          { type: 'setState', key: 'shown', value: '{{state.shown + 1}}' },
          { type: 'setState', key: 'lastName', value: '{{event.result.patch.userName}}' },
        ],
      },
    };
    const consumed = vi.fn();
    const harness = renderPageRuntimeHook(page, {
      active: true,
      onRouteResultConsumed: consumed,
    });

    await harness.mount();
    await harness.flush();
    expect(harness.getLatest().state.shown).toBe(0);

    await harness.rerender(page, {
      active: false,
      onRouteResultConsumed: consumed,
    });
    await harness.flush();
    expect(harness.getLatest().state.shown).toBe(0);

    await harness.rerender(page, {
      active: true,
      routeResult: { changed: true, patch: { userName: '王小芳' } },
      routeResultVersion: 1,
      onRouteResultConsumed: consumed,
    });
    await harness.flush();

    expect(harness.getLatest().state.shown).toBe(1);
    expect(harness.getLatest().state.lastName).toBe('王小芳');
    expect(consumed).toHaveBeenCalledWith(1);
    await harness.unmount();
  });

  it('onUnmount 中 callMethod 会使用首次挂载页面的方法定义', async () => {
    const info = vi.fn();
    const pageA: PageSchema = {
      id: 'a',
      body: { component: 'Container' },
      methods: {
        cleanup: {
          body: [{ type: 'message', level: 'info', content: 'cleanup-a' }],
        },
      },
      lifecycle: {
        onUnmount: [{ type: 'callMethod', name: 'cleanup' }],
      },
    };
    const pageB: PageSchema = {
      id: 'b',
      body: { component: 'Container' },
      methods: {
        cleanup: {
          body: [{ type: 'message', level: 'info', content: 'cleanup-b' }],
        },
      },
    };

    const harness = renderPageRuntimeHook(pageA, {
      message: { info },
    });
    await harness.mount();
    await harness.rerender(pageB, {
      message: { info },
    });

    await harness.unmount();
    await harness.flush();

    expect(info).toHaveBeenCalledWith('cleanup-a');
    expect(info).not.toHaveBeenCalledWith('cleanup-b');
  });

  it('datasource 会使用 runtime 注入的 params/computed 作为表达式上下文', async () => {
    const fetchMock = vi.fn().mockResolvedValue(createResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const page: PageSchema = {
      body: { component: 'Container' },
      state: {
        count: { default: 2 },
      },
      params: {
        keyword: 'from-page',
      },
      computed: {
        total: {
          deps: ['state.count'],
          expr: '{{state.count + 1}}',
        },
      },
      dataSources: {
        users: {
          auto: true,
          api: {
            method: 'GET',
            url: '/api/users',
            params: {
              q: '{{params.keyword}}',
              total: '{{computed.total}}',
            },
          },
        },
      },
    };

    const harness = renderPageRuntimeHook(page, {
      params: {
        keyword: 'from-option',
      },
    });
    await harness.mount();
    await harness.flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/api/users?q=from-option&total=3');

    await harness.unmount();
  });

  it('datasource 会使用 runtime 注入的 fetcher', async () => {
    const globalFetch = vi.fn().mockRejectedValue(new Error('global fetch should not be used'));
    const runtimeFetcher = vi.fn().mockResolvedValue(createResponse({ ok: true }));
    vi.stubGlobal('fetch', globalFetch);

    const page: PageSchema = {
      body: { component: 'Container' },
      dataSources: {
        users: {
          auto: true,
          api: {
            method: 'GET',
            url: '/api/users',
          },
        },
      },
    };

    const harness = renderPageRuntimeHook(page, {
      fetcher: runtimeFetcher,
    });
    await harness.mount();
    await harness.flush();

    expect(runtimeFetcher).toHaveBeenCalledTimes(1);
    expect(globalFetch).not.toHaveBeenCalled();
    expect(harness.getLatest().fetcher).toBe(runtimeFetcher);

    await harness.unmount();
  });

  it('datasource 在运行时可读取 registerRef 注入的 refs', async () => {
    const fetchMock = vi.fn().mockResolvedValue(createResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const page: PageSchema = {
      body: { component: 'Container' },
      state: {
        trigger: { default: 0 },
      },
      dataSources: {
        users: {
          auto: false,
          deps: ['state.trigger'],
          api: {
            method: 'GET',
            url: '/api/users',
            params: {
              formId: '{{refs.formRef.id}}',
            },
          },
        },
      },
    };

    const harness = renderPageRuntimeHook(page);
    await harness.mount();
    expect(fetchMock).toHaveBeenCalledTimes(0);

    await act(async () => {
      harness.getLatest().registerRef('formRef', { id: 'FORM-42' });
      harness.getLatest().dispatch({ type: 'SET', key: 'trigger', value: 1 });
    });
    await harness.flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/api/users?formId=FORM-42');

    await harness.unmount();
  });

  it('syncToUrl: 首次挂载会从 URL 恢复状态', async () => {
    window.history.replaceState(
      null,
      '',
      '/users?page=2&enabled=true&filters=%7B%22status%22%3A%22active%22%7D',
    );

    const page: PageSchema = {
      body: { component: 'Container' },
      state: {
        pagination: { default: { current: 1, pageSize: 10 } },
        enabled: { default: false },
        filters: { default: null },
      },
      syncToUrl: [
        { stateKey: 'pagination.current', queryKey: 'page', transform: 'number' },
        { stateKey: 'enabled', transform: 'boolean' },
        { stateKey: 'filters', transform: 'json' },
      ],
    };

    const harness = renderPageRuntimeHook(page);
    await harness.mount();
    await harness.flush();

    const runtime = harness.getLatest();
    expect(runtime.state.pagination.current).toBe(2);
    expect(runtime.state.enabled).toBe(true);
    expect(runtime.state.filters).toEqual({ status: 'active' });

    await harness.unmount();
  });

  it('syncToUrl: 状态变化会回写 URL，并在值为空时移除 query', async () => {
    window.history.replaceState(null, '', '/users?page=1&keep=1');

    const page: PageSchema = {
      body: { component: 'Container' },
      state: {
        pagination: { default: { current: 1 } },
      },
      syncToUrl: [{ stateKey: 'pagination.current', queryKey: 'page', transform: 'number' }],
    };

    const harness = renderPageRuntimeHook(page);
    await harness.mount();
    await harness.flush();

    await act(async () => {
      harness.getLatest().dispatch({ type: 'SET', key: 'pagination.current', value: 3 });
    });
    await harness.flush();
    expect(window.location.search).toContain('page=3');
    expect(window.location.search).toContain('keep=1');

    await act(async () => {
      harness.getLatest().dispatch({ type: 'SET', key: 'pagination.current', value: null });
    });
    await harness.flush();
    expect(window.location.search).toBe('?keep=1');

    await harness.unmount();
  });
});
