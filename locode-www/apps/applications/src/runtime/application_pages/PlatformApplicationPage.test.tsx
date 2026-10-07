import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
    RuntimePageView: ({ schema, params }: { schema: { name?: string }; params: unknown }) => {
      const [value, setValue] = React.useState('');
      mocks.params(params);
      return (
        <div>
          <input
            aria-label="framework state"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          {schema.name === 'framework' ? <ApplicationOutlet /> : schema.name}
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
