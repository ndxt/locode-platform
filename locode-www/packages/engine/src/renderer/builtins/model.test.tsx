import { createElement } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createMockResolver } from '../../__mocks__/resolver';
import { createMockRuntime } from '../../__mocks__/runtime';
import { ShenbiContext } from '../node-renderer';
import { Model } from './model';
import type { GatewayExecutor, NestedModuleInvoker } from '../../types/contracts';
import { createRuntimeAccessHandledError } from '../../runtime/access-error';
import type { RuntimeWorkspaceAdapter } from '@shenbi/schema';

function renderModel(
  props: Record<string, unknown>,
  options: {
    mode?: 'design' | 'runtime';
    assistantPage?: ReturnType<typeof createMockRuntime>['assistantPage'];
    modelFileChain?: string[];
    fileLoader?: ((fileId: string) => Promise<any>) | undefined;
    nestedModuleRegistry?: Map<string, any>;
    message?: Record<string, any>;
    router?: Record<string, any>;
    fetcher?: typeof fetch;
    components?: Record<string, any>;
    gatewayExecutor?: GatewayExecutor;
    workspace?: RuntimeWorkspaceAdapter;
  } = {},
) {
  const runtime = createMockRuntime();
  if (options.assistantPage) runtime.assistantPage = options.assistantPage;
  if (options.fetcher) runtime.fetcher = options.fetcher;
  if (options.workspace) runtime.workspace = options.workspace;
  const resolver = createMockResolver(options.components ?? {});
  return render(
    createElement(
      ShenbiContext,
      {
        value: {
          runtime,
          resolver,
          mode: options.mode ?? 'design',
          ...(options.modelFileChain ? { modelFileChain: options.modelFileChain } : {}),
          ...(options.fileLoader ? { fileLoader: options.fileLoader } : {}),
          ...(options.nestedModuleRegistry
            ? { nestedModuleRegistry: options.nestedModuleRegistry }
            : {}),
          ...(options.message ? { message: options.message } : {}),
          ...(options.router ? { router: options.router } : {}),
          ...(options.gatewayExecutor ? { gatewayExecutor: options.gatewayExecutor } : {}),
        },
      },
      createElement(Model, props),
    ),
  );
}

function createOverlayStub(name: string) {
  return function OverlayStub(props: Record<string, any>) {
    if (!props.open) {
      return null;
    }

    const { children, open, onCancel, onClose, onOk, getContainer, ...rest } = props;
    return createElement('div', { ...rest, 'data-overlay-stub': name }, children);
  };
}

describe('Model builtin', () => {
  it('skips child page loading for a Model resolved at runtime on a declared assistant report', () => {
    const fileLoader = vi.fn();
    const view = renderModel(
      { fileId: 'child' },
      {
        mode: 'runtime',
        fileLoader,
        assistantPage: { revision: 0, snapshot: vi.fn(), execute: vi.fn() },
      },
    );
    expect(fileLoader).not.toHaveBeenCalled();
    expect(view.container.firstChild).toBeNull();
  });
  it('contributes child dirty state to its tab without replacing the root title or refresh handler', async () => {
    const workspace: RuntimeWorkspaceAdapter = {
      instanceId: 'contract-a',
      refreshTabs: vi.fn(),
      registerRefresh: vi.fn(),
      setTitle: vi.fn(),
      setDirty: vi.fn(),
    };
    const view = renderModel(
      { fileId: 'child' },
      {
        mode: 'runtime',
        workspace,
        fileLoader: async () => ({
          id: 'child',
          body: [],
          state: { changed: { default: true } },
          workspace: { dirty: '{{ state.changed }}', title: 'Child title' },
          lifecycle: { onRefresh: [] },
        }),
      },
    );
    await waitFor(() => expect(workspace.setDirty).toHaveBeenCalledWith(expect.any(Object), true));
    expect(workspace.setTitle).not.toHaveBeenCalled();
    expect(workspace.registerRefresh).not.toHaveBeenCalled();
    const owner = vi.mocked(workspace.setDirty).mock.calls.find((call) => call[1])![0];
    view.unmount();
    expect(workspace.setDirty).toHaveBeenLastCalledWith(owner, false);
  });
  it.each([1, 2])('%i 层嵌套页面的动作与数据源继承宿主 HTTP 适配器', async (depth) => {
    const response = () =>
      new Response(JSON.stringify([]), {
        headers: { 'Content-Type': 'application/json' },
      });
    const rawFetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => response());
    const fetcher = vi.fn<typeof fetch>(async () => response());
    const nestedModuleRegistry = new Map<string, any>();
    const view = renderModel(
      { fileId: depth === 1 ? 'page.leaf' : 'page.middle', 'data-shenbi-node-id': 'outer' },
      {
        mode: 'runtime',
        fetcher,
        nestedModuleRegistry,
        components: { Model },
        fileLoader: async (fileId) =>
          fileId === 'page.middle'
            ? {
                id: fileId,
                body: { id: 'inner', component: 'Model', props: { fileId: 'page.leaf' } },
              }
            : {
                id: fileId,
                body: [],
                dataSources: {
                  flows: { auto: true, api: { method: 'GET', url: '/flow/options' } },
                },
                methods: {
                  refresh: { body: [{ type: 'fetch', method: 'GET', url: '/flow/selected' }] },
                },
              },
      },
    );
    try {
      const nodeId = depth === 1 ? 'outer' : 'inner';
      await waitFor(() => expect(nestedModuleRegistry.has(nodeId)).toBe(true));
      await act(async () => {
        await nestedModuleRegistry.get(nodeId).invokeMethod('refresh');
      });
      await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
      expect(fetcher.mock.calls.map((args) => args[0])).toEqual([
        '/flow/options',
        '/flow/selected',
      ]);
      expect(
        fetcher.mock.calls.map(
          ([, init]) => (init as { runtimeAccessScope?: string } | undefined)?.runtimeAccessScope,
        ),
      ).toEqual(['operation', 'operation']);
      expect(rawFetch).not.toHaveBeenCalled();
    } finally {
      view.unmount();
      rawFetch.mockRestore();
    }
  });

  it('loads a nested definition with explicit operation intent', async () => {
    const fileLoader = vi
      .fn()
      .mockResolvedValue({ id: 'page.child', body: { component: 'Child' } });
    renderModel(
      { fileId: 'page.child' },
      {
        mode: 'runtime',
        fileLoader,
        components: { Child: () => createElement('div', null, '已加载子页面') },
      },
    );
    await screen.findByText('已加载子页面');
    expect(fileLoader).toHaveBeenCalledExactlyOnceWith('page.child', { accessScope: 'operation' });
  });

  it('nested initialization and invoked methods stay explicit operations for a parent main API', async () => {
    const gatewayExecutor = vi.fn().mockResolvedValue({ status: 200, data: {}, logs: [] });
    const nestedModuleRegistry = new Map<string, NestedModuleInvoker>();
    renderModel(
      { fileId: 'page.child', 'data-shenbi-node-id': 'child' },
      {
        mode: 'runtime',
        gatewayExecutor,
        nestedModuleRegistry,
        fileLoader: async () => ({
          id: 'page.child',
          body: [],
          methods: { query: { body: [{ type: 'callGateway', gatewayFileId: 'main-list' }] } },
          lifecycle: { onMount: [{ type: 'callMethod', name: 'query' }] },
        }),
      },
    );
    await waitFor(() => expect(gatewayExecutor).toHaveBeenCalledTimes(1));
    await act(async () => nestedModuleRegistry.get('child')?.invokeMethod('query'));
    expect(
      gatewayExecutor.mock.calls.map(([id, request]) => [
        id,
        request.accessScope,
        request.accessScopeExplicit,
      ]),
    ).toEqual([
      ['main-list', 'operation', true],
      ['main-list', 'operation', true],
    ]);
  });

  it.each([false, true])(
    'cleans up handled definition denial with a friendly terminal state (crossRealm=%s)',
    async (crossRealm) => {
      const handled = createRuntimeAccessHandledError('forbidden', '无操作权限', 'operation');
      const error = crossRealm ? { ...handled, message: handled.message } : handled;
      const fileLoader = vi.fn().mockRejectedValue(error);
      renderModel({ fileId: 'page.denied' }, { mode: 'runtime', fileLoader });
      await waitFor(() => expect(screen.queryByTestId('shenbi-model-loading')).toBeNull());
      expect(fileLoader).toHaveBeenCalledExactlyOnceWith('page.denied', {
        accessScope: 'operation',
      });
      expect(screen.queryByText(/加载失败/)).toBeNull();
      expect(screen.getByText('无操作权限')).toBeTruthy();
    },
  );

  it('switching to a denied definition never displays the previous module or an endless skeleton', async () => {
    const error = createRuntimeAccessHandledError('forbidden', '无法使用新模块', 'operation');
    const fileLoader = vi
      .fn()
      .mockResolvedValueOnce({ id: 'page.allowed', body: { component: 'Child' } })
      .mockRejectedValueOnce(error);
    const context = {
      runtime: createMockRuntime(),
      resolver: createMockResolver({
        Child: () => createElement('input', { defaultValue: 'old module input' }),
      }),
      mode: 'runtime' as const,
      fileLoader,
    };
    const content = (fileId: string) =>
      createElement(ShenbiContext, { value: context }, createElement(Model, { fileId }));
    const view = render(content('page.allowed'));
    await screen.findByDisplayValue('old module input');
    view.rerender(content('page.denied'));
    await screen.findByText('无法使用新模块');
    expect(screen.queryByDisplayValue('old module input')).toBeNull();
    expect(screen.queryByTestId('shenbi-model-loading')).toBeNull();
    expect(screen.queryByText(/加载失败/)).toBeNull();
    expect(fileLoader).toHaveBeenCalledTimes(2);
  });

  it('keeps a legally loaded child form when its initialization operation is denied', async () => {
    const error = createRuntimeAccessHandledError('forbidden', '无操作权限', 'operation');
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const gatewayExecutor = vi.fn().mockRejectedValue(error);
    try {
      renderModel(
        { fileId: 'page.child' },
        {
          mode: 'runtime',
          gatewayExecutor,
          components: { Child: () => createElement('input', { defaultValue: 'child form value' }) },
          fileLoader: async () => ({
            id: 'page.child',
            body: { component: 'Child' },
            lifecycle: { onMount: [{ type: 'callGateway', gatewayFileId: 'child-options' }] },
          }),
        },
      );
      await screen.findByDisplayValue('child form value');
      await waitFor(() =>
        expect(errorLog).toHaveBeenCalledWith('[shenbi] onMount lifecycle failed', error),
      );
      expect(screen.getByDisplayValue('child form value')).toBeTruthy();
      expect(screen.queryByText(/加载失败/)).toBeNull();
      expect(gatewayExecutor).toHaveBeenCalledWith(
        'child-options',
        expect.objectContaining({ accessScope: 'operation', accessScopeExplicit: true }),
      );
    } finally {
      errorLog.mockRestore();
    }
  });

  it('设计态未选择页面时显示占位并保留节点标记', () => {
    renderModel({
      'data-shenbi-node-id': 'model-1',
      'data-shenbi-component-type': 'Model',
    });

    expect(screen.getByText('请选择页面模块')).toBeTruthy();
    expect(
      screen
        .getByTestId('shenbi-model-placeholder')
        .closest('[data-shenbi-node-id]')
        ?.getAttribute('data-shenbi-node-id'),
    ).toBe('model-1');
  });

  it('运行态未选择页面时不渲染占位', () => {
    renderModel({}, { mode: 'runtime' });

    expect(screen.queryByText('请选择页面模块')).toBeNull();
  });

  it('设计态页面内容为空时显示占位', async () => {
    renderModel(
      { fileId: 'page.empty' },
      {
        fileLoader: async () => ({
          id: 'page.empty',
          name: 'Empty',
          body: [],
        }),
      },
    );

    expect(await screen.findByText('页面模块暂无内容')).toBeTruthy();
  });

  it('加载引用页面时在 Model 占位区域显示局部加载态', () => {
    renderModel(
      { fileId: 'page.slow' },
      {
        mode: 'runtime',
        fileLoader: () => new Promise(() => {}),
      },
    );

    expect(screen.getByTestId('shenbi-model-loading').textContent).toContain('模块加载中...');
  });

  it('骨架加载与已加载的子页面互斥，并使用宿主 Skeleton', async () => {
    let finish!: (schema: any) => void;
    renderModel(
      { fileId: 'page.slow', loadingVariant: 'skeleton' },
      {
        mode: 'runtime',
        components: {
          Skeleton: () => createElement('div', { 'data-testid': 'host-skeleton' }),
          Child: () => createElement('div', null, '子页面内容'),
        },
        fileLoader: () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      },
    );
    expect(screen.getByTestId('host-skeleton')).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'loading' })).toBeNull();
    expect(screen.queryByText('子页面内容')).toBeNull();
    await act(async () => finish({ id: 'page.slow', body: { component: 'Child' } }));
    expect(await screen.findByText('子页面内容')).toBeTruthy();
    expect(screen.queryByTestId('shenbi-model-loading')).toBeNull();
  });

  it('无宿主 Skeleton 时仍提供骨架，加载失败时显示错误而非无限骨架', async () => {
    let fail!: (reason: Error) => void;
    renderModel(
      { fileId: 'page.fail', loadingVariant: 'skeleton' },
      {
        mode: 'runtime',
        fileLoader: () =>
          new Promise((_, reject) => {
            fail = reject;
          }),
      },
    );
    expect(screen.getByRole('status', { name: '模块加载中' }).children).toHaveLength(6);
    expect(screen.queryByRole('img', { name: 'loading' })).toBeNull();
    await act(async () => fail(new Error('页面读取失败')));
    expect(await screen.findByText('加载失败: 页面读取失败')).toBeTruthy();
    expect(screen.queryByTestId('shenbi-model-loading')).toBeNull();
  });

  it('运行态嵌套页面继承父级 message 适配器', async () => {
    const nestedModuleRegistry = new Map<string, any>();
    const error = vi.fn();
    renderModel(
      { fileId: 'page.child', 'data-shenbi-node-id': 'model-1' },
      {
        mode: 'runtime',
        nestedModuleRegistry,
        message: { error },
        fileLoader: async () => ({
          id: 'page.child',
          name: 'Child',
          body: [],
          methods: {
            submitFromDialog: {
              body: [{ type: 'message', level: 'error', content: '提交失败' }],
            },
          },
        }),
      },
    );

    await waitFor(() => expect(nestedModuleRegistry.has('model-1')).toBe(true));
    await nestedModuleRegistry.get('model-1').invokeMethod('submitFromDialog');

    expect(error).toHaveBeenCalledWith('提交失败');
  });

  it('运行态嵌套页面继承父级 router 适配器', async () => {
    const nestedModuleRegistry = new Map<string, any>();
    const push = vi.fn();
    renderModel(
      { fileId: 'page.child', 'data-shenbi-node-id': 'model-1' },
      {
        mode: 'runtime',
        nestedModuleRegistry,
        router: { push },
        fileLoader: async () => ({
          id: 'page.child',
          name: 'Child',
          body: [],
          methods: {
            openDetail: {
              body: [{ type: 'navigate', to: { pageId: 'detail01', query: { id: 7 } } }],
            },
          },
        }),
      },
    );

    await waitFor(() => expect(nestedModuleRegistry.has('model-1')).toBe(true));
    await nestedModuleRegistry.get('model-1').invokeMethod('openDetail');

    expect(push).toHaveBeenCalledWith({ pageId: 'detail01', query: { id: 7 } });
  });

  it('运行态子页面 emit 会映射到宿主 Model 自定义事件回调', async () => {
    const nestedModuleRegistry = new Map<string, any>();
    const onSave = vi.fn();
    renderModel(
      { fileId: 'page.child', 'data-shenbi-node-id': 'model-1', onSave },
      {
        mode: 'runtime',
        nestedModuleRegistry,
        fileLoader: async () => ({
          id: 'page.child',
          name: 'Child',
          body: [],
          methods: {
            submitFromDialog: {
              body: [{ type: 'emit', event: 'save', payload: '{{ { id: 7 } }}' }],
            },
          },
        }),
      },
    );

    await waitFor(() => expect(nestedModuleRegistry.has('model-1')).toBe(true));
    await nestedModuleRegistry.get('model-1').invokeMethod('submitFromDialog');

    expect(onSave).toHaveBeenCalledWith({ id: 7 });
  });

  it('运行态嵌套页面可以打开自身 dialogs 中的弹窗', async () => {
    const nestedModuleRegistry = new Map<string, any>();
    renderModel(
      { fileId: 'page.child', 'data-shenbi-node-id': 'model-1' },
      {
        mode: 'runtime',
        nestedModuleRegistry,
        components: {
          Modal: createOverlayStub('Modal'),
        },
        fileLoader: async () => ({
          id: 'page.child',
          name: 'Child',
          body: [],
          methods: {
            openChildDialog: {
              body: [{ type: 'modal', id: 'child-dialog', open: true }],
            },
          },
          dialogs: [
            {
              id: 'child-dialog',
              component: 'Modal',
              children: '子页面弹窗内容',
            },
          ],
        }),
      },
    );

    await waitFor(() => expect(nestedModuleRegistry.has('model-1')).toBe(true));
    expect(screen.queryByText('子页面弹窗内容')).toBeNull();

    await act(async () => {
      await nestedModuleRegistry.get('model-1').invokeMethod('openChildDialog');
    });

    expect(await screen.findByText('子页面弹窗内容')).toBeTruthy();
  });
});

describe('Model runtime isolation and reference limits', () => {
  it('does not execute design lifecycle and preserves host/default params', async () => {
    const mounted = vi.fn();
    const schema = {
      id: 'child',
      params: { title: 'Default' },
      body: { component: 'Text', props: { children: '{{params.title}}' } },
      lifecycle: {
        onMount: [{ type: 'emit', event: 'ready' }],
        onUnmount: [{ type: 'emit', event: 'ready' }],
      },
    };
    const view = renderModel(
      { fileId: 'child', params: { title: 'Override' }, onReady: mounted },
      {
        fileLoader: async () => schema,
        components: { Text: (props: any) => createElement('span', null, props.children) },
      },
    );
    await screen.findByText('Override');
    view.unmount();
    expect(mounted).not.toHaveBeenCalled();
    const live = renderModel(
      { fileId: 'child', onReady: mounted },
      { mode: 'runtime', fileLoader: async () => schema },
    );
    await waitFor(() => expect(mounted).toHaveBeenCalledTimes(1));
    live.unmount();
    await waitFor(() => expect(mounted).toHaveBeenCalledTimes(2));
  });

  it.each(['design', 'runtime'] as const)(
    'stops A → B → A in %s mode before loading A again',
    async (mode) => {
      const loader = vi.fn(async (id: string) => ({
        id,
        body: { component: 'Model', props: { fileId: id === 'A' ? 'B' : 'A' } },
      }));
      renderModel(
        { fileId: 'B' },
        { mode, modelFileChain: ['A'], fileLoader: loader, components: { Model } },
      );
      await screen.findByText('页面模块循环引用: A → B → A');
      expect(loader).toHaveBeenCalledTimes(1);
    },
  );

  it('blocks self references without fetching and caps depth at 32 nested pages', () => {
    const loader = vi.fn();
    const view = renderModel({ fileId: 'A' }, { modelFileChain: ['A'], fileLoader: loader });
    expect(screen.getByText('页面模块循环引用: A → A')).toBeTruthy();
    expect(loader).not.toHaveBeenCalled();
    view.unmount();
    renderModel(
      { fileId: 'next' },
      { modelFileChain: Array.from({ length: 33 }, (_, i) => `p${i}`), fileLoader: loader },
    );
    expect(screen.getByText('页面模块嵌套超过 32 层: next')).toBeTruthy();
    expect(loader).not.toHaveBeenCalled();
  });

  it('allows legal nesting and sibling reuse of the same page', async () => {
    const loader = vi.fn(async (id: string) => ({
      id,
      body:
        id === 'parent'
          ? [
              { component: 'Model', props: { fileId: 'leaf' } },
              { component: 'Model', props: { fileId: 'leaf' } },
            ]
          : { component: 'Text', props: { children: 'Leaf' } },
    }));
    renderModel(
      { fileId: 'parent' },
      {
        fileLoader: loader,
        components: { Model, Text: (props: any) => createElement('span', null, props.children) },
      },
    );
    await waitFor(() => expect(screen.getAllByText('Leaf')).toHaveLength(2));
    expect(loader).toHaveBeenCalledTimes(3);
  });
});

it('rejects an alias that resolves to a canonical ancestor before mounting its runtime', async () => {
  const fileLoader = vi.fn().mockResolvedValue({ id: 'canonical-parent', body: [] });
  renderModel({ fileId: 'node-alias' }, { modelFileChain: ['canonical-parent'], fileLoader });
  expect(await screen.findByText(/页面模块循环引用/)).toBeTruthy();
  expect(fileLoader).toHaveBeenCalledTimes(1);
});
