import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApplicationPageHostProvider } from '@shenbi/locode-runtime-components';
import { PlatformApplicationPage } from './PlatformApplicationPage';

const mocks = vi.hoisted(() => ({ load: vi.fn(), client: vi.fn(), params: vi.fn() }));
vi.mock('../../../../locode-shell/src/locode/runtime-api', () => ({
  loadLocodeRuntimePageDetail: mocks.load,
  loadLocodeRuntimePageDraftDetail: mocks.load,
}));
vi.mock('../../../../locode-shell/src/locode/client', () => ({
  LocodeApiClient: vi.fn(function (...args: unknown[]) {
    mocks.client(...args);
  }),
}));
vi.mock('../RuntimePageView', async () => {
  const React = await import('react');
  const { ApplicationOutlet } = await import('@shenbi/locode-runtime-components');
  return {
    RuntimePageView: ({
      schema,
      params,
      fetcher,
    }: {
      schema: { name?: string };
      params: unknown;
      fetcher: typeof fetch;
    }) => {
      const [value, setValue] = React.useState('');
      React.useEffect(() => {
        if (schema.name === 'framework-denied') {
          const init: RequestInit & { runtimeAccessScope: 'page' } = { runtimeAccessScope: 'page' };
          void fetcher('/api/frame', init).catch(() => undefined);
        }
      }, [schema.name, fetcher]);
      mocks.params(params);
      return (
        <div>
          <input
            aria-label="framework state"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          {schema.name?.startsWith('framework') ? <ApplicationOutlet /> : schema.name}
        </div>
      );
    },
  };
});

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.load.mockResolvedValue({
    applicationId: 'app',
    schema: { name: 'framework', body: { component: 'ApplicationOutlet' } },
    raw: {},
  });
});
const runtime = {
  applicationId: 'app',
  fetcher: vi.fn() as unknown as typeof fetch,
  gatewayExecutor: vi.fn(),
  pageId: 'frame',
};

it('shows only access feedback when denial intentionally removes a framework outlet', async () => {
  mocks.load.mockResolvedValue({
    applicationId: 'app',
    schema: { name: 'framework-denied', body: { component: 'ApplicationOutlet' } },
    raw: {},
  });
  render(
    <ApplicationPageHostProvider value={{ outlet: <div>business content</div> }}>
      <PlatformApplicationPage
        {...runtime}
        role="framework"
        fetcher={vi.fn(async () => new Response('no auth', { status: 403 }))}
      />
    </ApplicationPageHostProvider>,
  );
  expect(await screen.findByTestId('runtime-access-feedback')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByLabelText('framework state')).not.toBeInTheDocument());
  expect(screen.queryByText('business content')).not.toBeInTheDocument();
  expect(
    screen.queryByText('框架页面必须且只能挂载一个 ApplicationOutlet'),
  ).not.toBeInTheDocument();
});

it('offers the host login action when a platform definition reports a login failure', async () => {
  const onLogin = vi.fn();
  mocks.load.mockRejectedValue(new Error('请重新登录'));
  render(<PlatformApplicationPage {...runtime} role="framework" onLogin={onLogin} />);
  fireEvent.click(await screen.findByRole('button', { name: '重新登录' }));
  expect(onLogin).toHaveBeenCalledOnce();
  expect(screen.queryByLabelText('framework state')).not.toBeInTheDocument();
});

it('keeps a platform framework instance while its business outlet changes', async () => {
  const view = render(
    <ApplicationPageHostProvider value={{ outlet: <div>business A</div> }}>
      <PlatformApplicationPage {...runtime} role="framework" params={{ route: 'A' }} />
    </ApplicationPageHostProvider>,
  );
  expect(await screen.findByText('business A')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('framework state'), { target: { value: 'keep me' } });
  view.rerender(
    <ApplicationPageHostProvider value={{ outlet: <div>business B</div> }}>
      <PlatformApplicationPage {...runtime} role="framework" params={{ route: 'B' }} />
    </ApplicationPageHostProvider>,
  );
  expect(await screen.findByText('business B')).toBeInTheDocument();
  expect(screen.getByLabelText('framework state')).toHaveValue('keep me');
  expect(mocks.load).toHaveBeenCalledTimes(1);
  expect(mocks.load).toHaveBeenCalledWith('frame', expect.anything(), {
    applicationId: 'app',
    kind: 'resource',
  });
});

it('preserves authored and caller props while reserving authentication and application parameters', async () => {
  const onLogin = vi.fn();
  const onRefreshCaptcha = vi.fn(async () => 'captcha');
  mocks.load.mockResolvedValue({
    applicationId: 'app',
    schema: {
      name: 'login',
      params: { props: { authored: 'keep' } },
      body: { component: 'ApplicationLoginForm' },
    },
    raw: {},
  });
  render(
    <ApplicationPageHostProvider
      value={{
        configuration: { powerLimit: true, heartbeat: true },
        auth: { status: 'unauthenticated' },
        login: { submitting: false, onLogin, onRefreshCaptcha },
      }}
    >
      <PlatformApplicationPage
        {...runtime}
        role="login"
        params={{ props: { caller: 'keep', onLogin: 'bad' }, auth: 'bad', application: 'bad' }}
      />
    </ApplicationPageHostProvider>,
  );
  expect(await screen.findByText('login')).toBeInTheDocument();
  expect(mocks.params.mock.lastCall?.[0]).toMatchObject({
    props: { authored: 'keep', caller: 'keep', onLogin, onRefreshCaptcha },
    auth: { status: 'unauthenticated', submitting: false },
    application: { configuration: { powerLimit: true, heartbeat: true } },
  });
  expect(mocks.client).toHaveBeenCalledWith(undefined, 'throw');
});

it.each([0, 2])(
  'rejects a framework with %i declared outlets before executing its page',
  async (count) => {
    mocks.load.mockResolvedValue({
      applicationId: 'app',
      schema: {
        body: {
          component: 'Container',
          children: Array.from({ length: count }, () => ({ component: 'ApplicationOutlet' })),
        },
      },
      raw: {},
    });
    render(<PlatformApplicationPage {...runtime} role="framework" />);
    expect(
      await screen.findByText('框架页面必须且只能挂载一个 ApplicationOutlet'),
    ).toBeInTheDocument();
    expect(mocks.params).not.toHaveBeenCalled();
  },
);
