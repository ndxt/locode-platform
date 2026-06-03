import { createElement } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createMockResolver } from '../../__mocks__/resolver';
import { createMockRuntime } from '../../__mocks__/runtime';
import { ShenbiContext } from '../node-renderer';
import { Model } from './model';

function renderModel(
  props: Record<string, unknown>,
  options: {
    mode?: 'design' | 'runtime';
    fileLoader?: ((fileId: string) => Promise<any>) | undefined;
    nestedModuleRegistry?: Map<string, any>;
    message?: Record<string, any>;
    router?: Record<string, any>;
    components?: Record<string, any>;
  } = {},
) {
  const runtime = createMockRuntime();
  const resolver = createMockResolver(options.components ?? {});
  return render(
    createElement(
      ShenbiContext,
      {
        value: {
          runtime,
          resolver,
          mode: options.mode ?? 'design',
          ...(options.fileLoader ? { fileLoader: options.fileLoader } : {}),
          ...(options.nestedModuleRegistry
            ? { nestedModuleRegistry: options.nestedModuleRegistry }
            : {}),
          ...(options.message ? { message: options.message } : {}),
          ...(options.router ? { router: options.router } : {}),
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
