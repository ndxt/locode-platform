import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createMockResolver } from '../../__mocks__/resolver';
import { createMockRuntime } from '../../__mocks__/runtime';
import { ShenbiContext } from '../node-renderer';
import { Model } from './model';

function renderModel(
  props: Record<string, unknown>,
  options: {
    mode?: 'design' | 'runtime';
    fileLoader?: ((fileId: string) => Promise<any>) | undefined;
  } = {},
) {
  const runtime = createMockRuntime();
  const resolver = createMockResolver();
  return render(
    createElement(
      ShenbiContext,
      {
        value: {
          runtime,
          resolver,
          mode: options.mode ?? 'design',
          ...(options.fileLoader ? { fileLoader: options.fileLoader } : {}),
        },
      },
      createElement(Model, props),
    ),
  );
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
});
