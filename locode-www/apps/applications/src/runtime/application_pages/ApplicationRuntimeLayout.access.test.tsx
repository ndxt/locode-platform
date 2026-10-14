import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApplicationRuntimeLayout } from './ApplicationRuntimeLayout';

const mocks = vi.hoisted(() => ({ denied: true }));
vi.mock('./application-menu', async (original) => ({
  ...(await original<object>()),
  loadApplicationMenuModules: vi.fn(async () => []),
}));
vi.mock('./PlatformApplicationPage', async () => {
  const React = await import('react');
  return {
    PlatformApplicationPage: ({
      onAccessDenied,
    }: {
      onAccessDenied?: (denied: boolean) => void;
    }) => {
      React.useEffect(() => {
        onAccessDenied?.(mocks.denied);
      }, [onAccessDenied]);
      return mocks.denied ? <div role="alert">权限反馈</div> : <div>授权框架</div>;
    },
  };
});
vi.mock('../../im/ApplicationIm', () => ({ default: () => <div data-testid="runtime-im" /> }));

beforeEach(() => {
  mocks.denied = true;
  window.localStorage.clear();
});
afterEach(cleanup);

function renderLayout() {
  return render(
    <MemoryRouter>
      <ApplicationRuntimeLayout
        frameworkPage={{ source: 'platform', id: 'frame' }}
        roleRuntime={{ fetcher: vi.fn() as unknown as typeof fetch, gatewayExecutor: vi.fn() }}
        applicationId="app"
        topUnit="unit"
        imEnabled
        imPlacement="header"
        user={{ userCode: 'user', loginName: 'user', displayName: 'User', raw: {} }}
        onLogout={async () => undefined}
      >
        <div>业务内容</div>
      </ApplicationRuntimeLayout>
    </MemoryRouter>,
  );
}

it('does not report missing IM slots after a denied platform framework is removed', async () => {
  renderLayout();
  expect(await screen.findByText('权限反馈')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByTestId('runtime-im')).not.toBeInTheDocument());
  expect(screen.queryByText(/ApplicationImEntry/)).not.toBeInTheDocument();
  expect(screen.queryByText('业务内容')).not.toBeInTheDocument();
});

it('retains the configuration warning for an authorized framework missing its IM slot', async () => {
  mocks.denied = false;
  renderLayout();
  expect(await screen.findByText('授权框架')).toBeInTheDocument();
  expect(await screen.findByText(/ApplicationImEntry/)).toBeInTheDocument();
});
