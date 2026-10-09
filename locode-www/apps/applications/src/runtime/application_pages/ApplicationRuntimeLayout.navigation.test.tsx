import '@testing-library/jest-dom/vitest';
import { useEffect } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApplicationRuntimeLayout } from './ApplicationRuntimeLayout';
import { createApplicationRuntimeRouterAdapter } from '../runtime-router';
import { buildRuntimeMenuNavigationState } from '../runtime-menu-context';

const mocks = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('./application-menu', async (original) => ({
  ...(await original<object>()),
  loadApplicationMenuModules: mocks.load,
}));
const app = 'P5r46zx8',
  province = 'd143277d',
  city = '632124b14990e4320603f4';
const pathname = (id: string) => `/app/${app}/page/${id}`;
const modules = [
  {
    moduleId: 'approval',
    moduleName: '行政审批',
    moduleType: 'O',
    preModuleId: app,
    pageCode: undefined,
  },
  {
    moduleId: 'registration',
    moduleName: '行政审批登记',
    moduleType: 'O',
    preModuleId: 'approval',
    pageCode: province,
  },
  {
    moduleId: 'query',
    moduleName: '审批查询',
    moduleType: 'O',
    preModuleId: 'approval',
    pageCode: 'query',
  },
];

function Runtime() {
  const location = useLocation(),
    navigate = useNavigate();
  const current = location.pathname.split('/').at(-1)!;
  useEffect(() => {
    if (current === province) {
      createApplicationRuntimeRouterAdapter({ location, navigate, applicationId: app }).replace?.({
        pageId: city,
        query: { djId: 'existing' },
        params: { djId: 'existing' },
      });
    }
  }, [current, location, navigate]);
  return (
    <ApplicationRuntimeLayout
      applicationId={app}
      applicationName="Business"
      currentPageId={current}
      onLogout={async () => undefined}
    >
      <div data-testid="business-page">{current}</div>
      <output data-testid="route">
        {JSON.stringify({
          pathname: location.pathname,
          search: location.search,
          state: location.state,
        })}
      </output>
    </ApplicationRuntimeLayout>
  );
}

describe('runtime redirect menu integration', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mocks.load.mockResolvedValue(modules);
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
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('keeps original menu selected and expanded when city redirect precedes menu loading', async () => {
    let resolve!: (value: unknown) => void;
    mocks.load.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    const { container } = render(
      <MemoryRouter initialEntries={[pathname(province) + '?__locodePreview=draft&djId=existing']}>
        <Runtime />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByTestId('business-page')).toHaveTextContent(city));
    resolve(modules);
    const selected = await screen.findByText('行政审批登记');
    await waitFor(() => expect(selected.closest('li')).toHaveClass('ant-menu-item-selected'));
    expect(container.querySelector('.ant-menu-submenu')).toHaveClass('ant-menu-submenu-open');
    const route = JSON.parse(screen.getByTestId('route').textContent!);
    expect(route.search).toBe('?__locodePreview=draft&djId=existing');
    expect(route.pathname).toBe(pathname(city));
  });
  it('restores selection on the same browser history entry and clears ownership on menu navigation', async () => {
    const state = buildRuntimeMenuNavigationState(
      { pathname: pathname(province) },
      pathname(city),
      app,
    );
    render(
      <MemoryRouter
        initialEntries={[{ pathname: pathname(city), state: JSON.parse(JSON.stringify(state)) }]}
      >
        <Runtime />
      </MemoryRouter>,
    );
    const selected = await screen.findByText('行政审批登记');
    await waitFor(() => expect(selected.closest('li')).toHaveClass('ant-menu-item-selected'));
    fireEvent.click(screen.getByText('审批查询'));
    await waitFor(() => expect(screen.getByTestId('business-page')).toHaveTextContent('query'));
    expect(screen.getByText('审批查询').closest('li')).toHaveClass('ant-menu-item-selected');
    expect(JSON.parse(screen.getByTestId('route').textContent!).state).toBeNull();
  });
});
