/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLocodeAuth, type LocodeAuthState } from './auth';

let latestAuth:
  | (ReturnType<typeof useLocodeAuth> & {
      state: LocodeAuthState;
    })
  | undefined;

function AuthHarness({ enabled = true }: { enabled?: boolean }) {
  latestAuth = useLocodeAuth(null, { enabled });
  return null;
}

async function renderAuth(enabled = true) {
  latestAuth = undefined;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  await act(async () => {
    root.render(<AuthHarness enabled={enabled} />);
  });
  return {
    get auth() {
      if (!latestAuth) {
        throw new Error('auth hook is not ready');
      }
      return latestAuth;
    },
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
  };
}

async function waitForAssertion(assertion: () => void) {
  const startedAt = Date.now();
  let lastError: unknown;

  while (Date.now() - startedAt < 1000) {
    try {
      assertion();
      return;
    } catch (error) {
      lastError = error;
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
  }

  throw lastError;
}

describe('useLocodeAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:captcha'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('does not request loginInfo when currentUser returns 401', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/sys/auth/currentUser')) {
        return new Response(JSON.stringify({ code: 401, message: '未登录' }), { status: 401 });
      }
      if (url.includes('/sys/ldap/listCanLogin')) {
        return new Response(JSON.stringify({ code: 0, data: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const host = await renderAuth();

    await waitForAssertion(() => {
      expect(host.auth.state.status).toBe('unauthenticated');
    });
    expect(
      fetchMock.mock.calls.some((call) => String(call[0]).includes('/sys/auth/loginInfo')),
    ).toBe(false);

    await host.unmount();
  });

  it('deduplicates concurrent captcha requests', async () => {
    let resolveCaptcha: ((response: Response) => void) | undefined;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveCaptcha = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const host = await renderAuth(false);

    const firstRequest = host.auth.loadCaptcha();
    const secondRequest = host.auth.loadCaptcha();
    resolveCaptcha?.(new Response(new Blob(['captcha'])));

    await expect(Promise.all([firstRequest, secondRequest])).resolves.toEqual([
      'blob:captcha',
      'blob:captcha',
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await host.unmount();
  });
});
