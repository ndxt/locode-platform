import { describe, expect, it, vi } from 'vitest';
import { createRuntimeConfirmAdapter } from './RuntimePageView';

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
