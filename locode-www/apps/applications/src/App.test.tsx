import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';

const mocks = vi.hoisted(() => ({
  loadLocodeRuntimePage: vi.fn(),
  loadLocodeRuntimeApplication: vi.fn(),
  createLocodeAuthorizedFetch: vi.fn(),
  createLocodeGatewayExecutor: vi.fn(),
  runtimeFetch: vi.fn(),
  gatewayExecutor: vi.fn(),
}));

vi.mock('../../locode-shell/src/locode/auth', () => ({
  useLocodeAuth: () => ({
    state: {
      status: 'authenticated',
      user: { displayName: 'User', loginName: 'user', raw: {} },
    },
    login: vi.fn(),
  }),
}));

vi.mock('../../locode-shell/src/locode/runtime-api', () => ({
  loadLocodeRuntimePage: mocks.loadLocodeRuntimePage,
  loadLocodeRuntimeApplication: mocks.loadLocodeRuntimeApplication,
  createLocodeAuthorizedFetch: mocks.createLocodeAuthorizedFetch,
  createLocodeGatewayExecutor: mocks.createLocodeGatewayExecutor,
}));

vi.mock('./runtime/RuntimePageView', async () => {
  const React = await import('react');
  return {
    RuntimePageView: (props: {
      schema: { name?: string };
      fetcher: typeof fetch;
      gatewayExecutor: () => Promise<unknown>;
    }) => {
      React.useEffect(() => {
        void props.fetcher('/api/runtime-check');
        void props.gatewayExecutor();
      }, [props.fetcher, props.gatewayExecutor]);
      return <div data-testid="runtime-page">{props.schema.name}</div>;
    },
  };
});

describe('applications App', () => {
  it('loads and renders a page by pageId with the authorized runtime fetcher', async () => {
    window.history.replaceState(null, '', '/applications/?pageId=page-1&applicationId=app-1');
    mocks.runtimeFetch.mockResolvedValue(new Response('{}', { status: 200 }));
    mocks.createLocodeAuthorizedFetch.mockReturnValue(mocks.runtimeFetch);
    mocks.gatewayExecutor.mockResolvedValue({ status: 200, data: {}, logs: [] });
    mocks.createLocodeGatewayExecutor.mockReturnValue(mocks.gatewayExecutor);
    mocks.loadLocodeRuntimePage.mockResolvedValue({
      id: 'page-1',
      name: '运行页面',
      body: [],
    });
    mocks.loadLocodeRuntimeApplication.mockResolvedValue({
      applicationId: 'app-1',
      appName: '应用一',
      raw: {},
    });

    render(<App />);

    expect(await screen.findByTestId('runtime-page')).toHaveTextContent('运行页面');
    expect(mocks.loadLocodeRuntimePage).toHaveBeenCalledWith('page-1');
    expect(mocks.loadLocodeRuntimeApplication).toHaveBeenCalledWith('app-1');
    await waitFor(() => {
      expect(mocks.runtimeFetch).toHaveBeenCalledWith('/api/runtime-check');
    });
    expect(mocks.createLocodeGatewayExecutor).toHaveBeenCalled();
    expect(mocks.gatewayExecutor).toHaveBeenCalled();
  });
});
