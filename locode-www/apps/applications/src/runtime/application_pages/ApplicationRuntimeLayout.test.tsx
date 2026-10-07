import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApplicationHeader } from '../../builtin_pages/shared/ApplicationChrome';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('ApplicationHeader', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    window.localStorage.clear();
    const getComputedStyle = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => getComputedStyle(element));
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

  it('用户菜单按顺序显示修改密码、主题设置和退出登录', async () => {
    const onOpenAppearance = vi.fn();

    render(
      <ApplicationHeader
        user={{ displayName: '平台管理员', loginName: 'admin', raw: {} }}
        onLogout={vi.fn(async () => undefined)}
        onOpenAppearance={onOpenAppearance}
      />,
    );

    expect(screen.queryByText('问题反馈')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('平台管理员'));

    const appearanceItem = await screen.findByText('主题设置');
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      '修改密码',
      '主题设置',
      '退出登录',
    ]);
    expect(screen.queryByText('问题反馈')).not.toBeInTheDocument();
    expect(appearanceItem.closest('li')?.querySelector('.anticon-setting')).toBeInTheDocument();

    fireEvent.click(appearanceItem);
    expect(onOpenAppearance).toHaveBeenCalledOnce();
  });

  it('renders header actions before the user menu', () => {
    render(
      <ApplicationHeader
        user={{ displayName: 'User', loginName: 'user', raw: {} }}
        onLogout={vi.fn(async () => undefined)}
        actions={<button>聊天入口</button>}
      />,
    );
    const action = screen.getByRole('button', { name: '聊天入口' });
    expect(action.closest('.admin-header-right')?.firstElementChild).toBe(action);
    expect(screen.getByText('User')).toBeInTheDocument();
  });

  it('places optional problem feedback after theme settings', async () => {
    const onOpenFeedback = vi.fn();
    render(
      <ApplicationHeader
        user={{ displayName: '应用用户', loginName: 'member', raw: {} }}
        onLogout={vi.fn(async () => undefined)}
        onOpenAppearance={vi.fn()}
        onOpenFeedback={onOpenFeedback}
      />,
    );
    fireEvent.click(screen.getByText('应用用户'));
    await screen.findByText('问题反馈');
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      '修改密码',
      '主题设置',
      '问题反馈',
      '退出登录',
    ]);
    fireEvent.click(screen.getByText('问题反馈'));
    expect(onOpenFeedback).toHaveBeenCalledOnce();
  });
});
