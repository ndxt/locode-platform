import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import type { PageSchema } from '@shenbi/schema';
import { describe, expect, it, vi } from 'vitest';
import { createRuntimeConfirmAdapter } from './RuntimePageView';
import { RuntimePageView } from './RuntimePageView';

describe('createRuntimeConfirmAdapter', () => {
  it('routes confirm action configs to AntD App modal APIs', async () => {
    const warning = vi.fn();
    const confirm = vi.fn();
    const onOk = vi.fn();
    const container = document.createElement('div');
    const adapter = createRuntimeConfirmAdapter({ confirm, warning }, () => container);

    expect(adapter).toBeTypeOf('function');
    adapter?.({
      type: 'warning',
      title: '删除确认',
      content: '确认删除该记录？',
      onOk,
    });

    expect(warning).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '删除确认',
        content: '确认删除该记录？',
        onOk,
        getContainer: expect.any(Function),
      }),
    );
    expect(confirm).not.toHaveBeenCalled();
    expect(warning.mock.calls[0]?.[0].getContainer()).toBe(container);
  });

  it('falls back to modal.confirm when the specific modal type is unavailable', () => {
    const confirm = vi.fn();
    const adapter = createRuntimeConfirmAdapter({ confirm }, () => document.body);

    adapter?.({ type: 'error', title: '确认失败' });

    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '确认失败',
      }),
    );
  });
});

describe('RuntimePageView dialogs', () => {
  it('opens schema dialogs from runtime button events', async () => {
    const schema: PageSchema = {
      id: 'dialog-page',
      name: '弹窗测试页',
      body: {
        id: 'root',
        component: 'Container',
        children: [
          {
            id: 'open-dialog',
            component: 'Button',
            events: {
              onClick: [{ type: 'modal', id: 'record-form', open: true, payload: { id: 'new' } }],
            },
            children: '新增',
          },
        ],
      },
      dialogs: [
        {
          id: 'record-form',
          component: 'Modal',
          props: {
            title: '新增记录',
            open: false,
          },
          children: [
            {
              id: 'dialog-content',
              component: 'Typography.Text',
              children: '表单内容',
            },
          ],
        },
      ],
    };

    render(
      <BrowserRouter>
        <RuntimePageView
          schema={schema}
          fetcher={vi.fn() as unknown as typeof fetch}
          gatewayExecutor={vi.fn()}
        />
      </BrowserRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '新 增' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: '新 增' }));

    await waitFor(() => {
      expect(screen.getByText('表单内容')).toBeInTheDocument();
    });
  });
});
