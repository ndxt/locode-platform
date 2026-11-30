import '@testing-library/jest-dom/vitest';
import { useEffect } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApplicationMenu, ApplicationPageHostProvider } from '@shenbi/locode-runtime-components';
import { DefaultFramework } from './index';
import type { BuiltinFrameworkProps } from '../types';
import { DEFAULT_APPLICATION_LAYOUT_SETTINGS } from '../../../runtime/application_pages/application-layout-settings';

function frameworkProps(): BuiltinFrameworkProps {
  return {
    layoutClassName: 'admin-layout',
    layoutStyle: {},
    showIm: false,
    imPlacement: 'right-bottom',
    isTopNavigation: true,
    collapsed: false,
    logoFileId: undefined,
    sideMenuTheme: 'dark',
    setCollapsed: vi.fn(),
    handleResizeKeyDown: vi.fn(),
    handleResizeStart: vi.fn(),
    applicationName: 'Example application',
    siderWidth: 220,
    menuLoading: false,
    menuItems: [{ key: 'page-orders', label: 'Orders' }],
    openKeys: [],
    currentPageId: 'orders',
    menuPageId: 'orders',
    handleRuntimeMenuClick: vi.fn(),
    setOpenKeys: vi.fn(),
    setImHeaderContainer: vi.fn(),
    topMenuTheme: 'dark',
    settings: DEFAULT_APPLICATION_LAYOUT_SETTINGS,
    user: undefined,
    onLogout: vi.fn(async () => undefined),
    onLogin: vi.fn(),
    setAppearanceOpen: vi.fn(),
    feedbackAvailable: false,
    setFeedbackSession: vi.fn(),
    feedbackScope: 'application',
    children: null,
    configuration: { powerLimit: true, heartbeat: true },
  };
}

describe('DefaultFramework', () => {
  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn((media: string) => ({
        matches: false,
        media,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps one business instance while the host updates its route parameters', () => {
    const mounted = vi.fn();
    const unmounted = vi.fn();
    function Business({ page }: { page: string }) {
      useEffect(() => {
        mounted();
        return unmounted;
      }, []);
      return <div>Business {page}</div>;
    }
    const props = frameworkProps();
    const view = (page: string) => (
      <ApplicationPageHostProvider value={{ outlet: <Business page={page} /> }}>
        <DefaultFramework {...props} />
      </ApplicationPageHostProvider>
    );
    const result = render(view('orders'));
    expect(screen.getAllByText('Business orders')).toHaveLength(1);
    expect(mounted).toHaveBeenCalledOnce();
    result.rerender(view('invoices'));
    expect(screen.getAllByText('Business invoices')).toHaveLength(1);
    expect(mounted).toHaveBeenCalledOnce();
    expect(unmounted).not.toHaveBeenCalled();
    expect(result.container.querySelectorAll('[data-application-outlet]')).toHaveLength(1);
  });

  it('lets a guest request login and select a business page through host callbacks', () => {
    const props = frameworkProps();
    render(
      <ApplicationPageHostProvider value={{ outlet: <div>Public content</div> }}>
        <DefaultFramework {...props} />
      </ApplicationPageHostProvider>,
    );
    expect(screen.getByText('Public content')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /登\s*录/ }));
    expect(props.onLogin).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText('Orders'));
    expect(props.handleRuntimeMenuClick).toHaveBeenCalledWith('page-orders');
  });
  it('keeps the registration item selected and its directory open while rendering the city page', () => {
    const props = frameworkProps();
    props.isTopNavigation = false;
    props.currentPageId = 'city-page';
    props.menuPageId = 'province-page';
    props.openKeys = ['module-approval'];
    props.menuItems = [
      {
        key: 'module-approval',
        label: '行政审批',
        children: [{ key: 'page-province-page', label: '行政审批登记' }],
      },
    ];
    const { container } = render(
      <ApplicationPageHostProvider
        value={{ currentPageId: 'city-page', outlet: <div>City form</div> }}
      >
        <DefaultFramework {...props} />
      </ApplicationPageHostProvider>,
    );
    expect(screen.getByText('City form')).toBeInTheDocument();
    expect(screen.getByText('行政审批登记').closest('li')).toHaveClass('ant-menu-item-selected');
    expect(container.querySelector('.ant-menu-submenu')).toHaveClass('ant-menu-submenu-open');
  });

  it('custom framework menu shares selection and open keys while preserving actual currentPageId', () => {
    const onNavigate = vi.fn();
    const { container } = render(
      <ApplicationPageHostProvider
        value={{
          currentPageId: 'city-page',
          menuPageId: 'province-page',
          menuOpenKeys: ['module-approval'],
          onNavigate,
          menuItems: [
            {
              key: 'module-approval',
              label: '行政审批',
              children: [{ key: 'page-province-page', label: '行政审批登记' }],
            },
          ],
        }}
      >
        <ApplicationMenu />
      </ApplicationPageHostProvider>,
    );
    expect(screen.getByText('行政审批登记').closest('li')).toHaveClass('ant-menu-item-selected');
    expect(container.querySelector('.ant-menu-submenu')).toHaveClass('ant-menu-submenu-open');
    fireEvent.click(screen.getByText('行政审批登记'));
    expect(onNavigate).toHaveBeenCalledWith('province-page');
  });
});
