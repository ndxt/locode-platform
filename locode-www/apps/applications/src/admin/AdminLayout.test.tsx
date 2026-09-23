import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminHeader, AdminLayout } from './AdminLayout';
import { LocodeApiClient } from '../../../locode-shell/src/locode/client';
import { APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY } from './application-layout-settings';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('AdminHeader', () => {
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
      <AdminHeader
        user={{ displayName: '平台管理员', loginName: 'admin', raw: {} }}
        onLogout={vi.fn(async () => undefined)}
        onOpenAppearance={onOpenAppearance}
      />,
    );

    expect(screen.queryByText('反馈 Issue')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('平台管理员'));

    const appearanceItem = await screen.findByText('主题设置');
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      '修改密码',
      '主题设置',
      '退出登录',
    ]);
    expect(screen.queryByText('反馈 Issue')).not.toBeInTheDocument();
    expect(appearanceItem.closest('li')?.querySelector('.anticon-setting')).toBeInTheDocument();

    fireEvent.click(appearanceItem);
    expect(onOpenAppearance).toHaveBeenCalledOnce();
  });

  it('renders header actions before the user menu', () => {
    render(
      <AdminHeader
        user={{ displayName: 'User', loginName: 'user', raw: {} }}
        onLogout={vi.fn(async () => undefined)}
        actions={<button>聊天入口</button>}
      />,
    );
    const action = screen.getByRole('button', { name: '聊天入口' });
    expect(action.closest('.admin-header-right')?.firstElementChild).toBe(action);
    expect(screen.getByText('User')).toBeInTheDocument();
  });

  it.each(['side', 'top'])(
    '管理首页在 %s 导航下通过用户菜单打开主题，关闭后刷新保留配置',
    async (navigationMode) => {
      vi.spyOn(LocodeApiClient.prototype, 'request').mockResolvedValue([]);
      window.localStorage.setItem(
        APPLICATION_LAYOUT_SETTINGS_STORAGE_KEY,
        JSON.stringify({ navigationMode }),
      );
      const home = () => (
        <MemoryRouter>
          <AdminLayout
            user={{ displayName: '平台管理员', loginName: 'admin', raw: {} }}
            onLogout={vi.fn(async () => undefined)}
          />
        </MemoryRouter>
      );
      const view = render(home());
      fireEvent.click(screen.getByText('平台管理员'));
      fireEvent.click(await screen.findByText('主题设置'));
      const drawer = await screen.findByRole('dialog');
      fireEvent.click(within(drawer).getByRole('button', { name: '使用薄暮主题色' }));
      expect(
        (document.querySelector('.admin-layout') as HTMLElement).style.getPropertyValue(
          '--applications-primary-color',
        ),
      ).toBe('#f5222d');
      expect(document.querySelector('.application-settings-trigger')).toBeNull();
      fireEvent.click(within(drawer).getByRole('button', { name: /close|关闭/i }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      view.unmount();
      render(home());
      expect(
        (document.querySelector('.admin-layout') as HTMLElement).style.getPropertyValue(
          '--applications-primary-color',
        ),
      ).toBe('#f5222d');
      fireEvent.click(screen.getByText('平台管理员'));
      fireEvent.click(await screen.findByText('主题设置'));
      expect(await screen.findByRole('button', { name: '使用薄暮主题色' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    },
  );
});
