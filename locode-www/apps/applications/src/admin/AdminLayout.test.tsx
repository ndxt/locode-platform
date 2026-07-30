import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminHeader } from './AdminLayout';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('AdminHeader', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn((query: string) => ({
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
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  });

  it('在用户下拉菜单中使用 Bug 图标展示 Issue 反馈入口', async () => {
    const onIssueFeedback = vi.fn();

    render(
      <AdminHeader
        user={{ displayName: '平台管理员', loginName: 'admin', raw: {} }}
        onLogout={vi.fn(async () => undefined)}
        onIssueFeedback={onIssueFeedback}
      />,
    );

    expect(screen.queryByText('反馈 Issue')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('平台管理员'));

    const feedbackItem = await screen.findByText('反馈 Issue');
    expect(feedbackItem.closest('li')?.querySelector('.anticon-bug')).toBeInTheDocument();

    fireEvent.click(feedbackItem);
    expect(onIssueFeedback).toHaveBeenCalledOnce();
  });
});
