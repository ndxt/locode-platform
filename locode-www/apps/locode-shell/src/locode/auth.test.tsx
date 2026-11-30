/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocodeShellContext } from './context';
import { invokeLoginHostAction, useLocodeAuth, type LocodeAuthState } from './auth';
import {
  LOCODE_USER_PROFILE_UPDATED_EVENT,
  LOCODE_CACHE_KEY,
  getAccessToken,
  getLocodeAutoLoginCredential,
  getLocodeCache,
  setLocodeAutoLoginCredential,
  setLocodeCache,
} from './client';

let latestAuth:
  | (ReturnType<typeof useLocodeAuth> & {
      state: LocodeAuthState;
    })
  | undefined;

function AuthHarness({
  enabled = true,
  context,
}: {
  enabled?: boolean;
  context: LocodeShellContext | null;
}) {
  latestAuth = useLocodeAuth(context, { enabled, listenForAccountChange: true });
  return null;
}

async function renderAuth(enabled = true, context: LocodeShellContext | null = null) {
  latestAuth = undefined;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  await act(async () => {
    root.render(<AuthHarness enabled={enabled} context={context} />);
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
    // Node 22+ 的实验性 localStorage 全局会遮蔽 jsdom 的实现（无 --localstorage-file 时
    // 为 undefined），与 client.test.ts 一致改用 Map 桩保证测试可运行。
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
      clear: () => {
        storage.clear();
      },
    });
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

  it('preserves credentials on a transient verification failure and allows verification to resume', async () => {
    setLocodeCache({
      accessToken: 'preserved-token',
      user: { userCode: 'review-user', loginName: 'review-user' },
    });
    let offline = true;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/sys/auth/currentUser')) {
        if (offline) throw new TypeError('connection unavailable');
        return new Response(
          JSON.stringify({
            code: 0,
            data: { userCode: 'review-user', loginName: 'review-user', userName: 'Reviewer' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/sys/auth/loginInfo'))
        return new Response(
          JSON.stringify({ code: 0, data: { accessToken: 'preserved-token', topUnit: 'tenant' } }),
          { status: 200 },
        );
      return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const host = await renderAuth();
    await waitForAssertion(() => expect(host.auth.state.status).toBe('unavailable'));
    expect(getAccessToken()).toBe('preserved-token');
    expect(host.auth.state.error).toBe('connection unavailable');
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/sys/auth/autoLogin'))).toBe(
      false,
    );
    offline = false;
    await act(async () => {
      await host.auth.refreshSession();
    });
    await waitForAssertion(() => expect(host.auth.state.status).toBe('authenticated'));
    expect(getAccessToken()).toBe('preserved-token');
    await host.unmount();
  });

  it('revalidates another tab changing account but keeps the workspace on same-user renewal', async () => {
    let serverUser = 'U';
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const data = String(input).includes('/sys/auth/currentUser')
        ? { userCode: serverUser, loginName: serverUser }
        : {};
      return Response.json({ code: 0, data });
    });
    vi.stubGlobal('fetch', fetchMock);
    setLocodeCache({ user: { userCode: 'U' }, accessToken: 'first' });
    const host = await renderAuth();
    const changeInOtherTab = (userCode: string, accessToken: string) => {
      const oldValue = localStorage.getItem(LOCODE_CACHE_KEY);
      setLocodeCache({ user: { userCode }, accessToken });
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: LOCODE_CACHE_KEY,
          oldValue,
          newValue: localStorage.getItem(LOCODE_CACHE_KEY),
        }),
      );
    };
    try {
      expect(host.auth.state.user?.userCode).toBe('U');
      fetchMock.mockClear();
      await act(async () => changeInOtherTab('U', 'renewed'));
      expect(fetchMock).not.toHaveBeenCalled();
      serverUser = 'V';
      await act(async () => changeInOtherTab('V', 'next'));
      expect(host.auth.state.user?.userCode).toBe('V');
      expect(
        fetchMock.mock.calls.some(([url]) => String(url).includes('/sys/auth/currentUser')),
      ).toBe(true);
    } finally {
      await host.unmount();
    }
  });

  it('keeps an anonymous captcha session when another tab stores its token', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/sys/auth/currentUser')) {
        return Response.json({ code: 401 }, { status: 401 });
      }
      return Response.json({ code: 0, data: {} });
    });
    vi.stubGlobal('fetch', fetchMock);
    const host = await renderAuth();
    try {
      expect(host.auth.state.status).toBe('unauthenticated');
      fetchMock.mockClear();
      const oldValue = localStorage.getItem(LOCODE_CACHE_KEY);
      setLocodeCache({ accessToken: 'captcha-session' });
      await act(async () => {
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: LOCODE_CACHE_KEY,
            oldValue,
            newValue: localStorage.getItem(LOCODE_CACHE_KEY),
          }),
        );
      });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(getAccessToken()).toBe('captcha-session');
      expect(host.auth.state.status).toBe('unauthenticated');
    } finally {
      await host.unmount();
    }
  });

  it('preserves a captcha session when a new tab confirms the token is anonymous', async () => {
    setLocodeCache({ accessToken: 'captcha-session' });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/sys/auth/currentUser')) {
        return Response.json({ code: 401 }, { status: 401 });
      }
      return Response.json({ code: 0, data: {} });
    });
    vi.stubGlobal('fetch', fetchMock);
    const host = await renderAuth();
    try {
      expect(host.auth.state.status).toBe('unauthenticated');
      expect(getAccessToken()).toBe('captcha-session');
      expect(
        fetchMock.mock.calls.filter(([url]) => String(url).includes('/sys/auth/currentUser')),
      ).toHaveLength(1);
      expect(
        fetchMock.mock.calls.some(([url]) => String(url).includes('/sys/auth/autoLogin')),
      ).toBe(false);
    } finally {
      await host.unmount();
    }
  });

  it('does not request loginInfo when currentUser returns 401', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/sys/auth/currentUser')) {
        return new Response(JSON.stringify({ code: 401, message: '未登录' }), { status: 401 });
      }
      if (url.includes('/sys/user-directory/listCanLogin/LDAP')) {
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
    expect(
      fetchMock.mock.calls.some((call) => String(call[0]).includes('/sys/auth/autoLogin')),
    ).toBe(false);

    await host.unmount();
  });

  it('loads login directories from the unified LDAP discovery endpoint', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/sys/user-directory/listCanLogin/LDAP')) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: [
              {
                directoryId: 'ldap-enabled',
                directoryName: '企业 LDAP',
                directoryType: 'LDAP',
                canLogin: true,
                topUnit: 'tenant-1',
              },
              {
                directoryId: 'ldap-disabled',
                directoryName: '停用 LDAP',
                directoryType: 'LDAP',
                canLogin: false,
              },
              {
                directoryId: 'oidc-enabled',
                directoryName: '企业 OIDC',
                directoryType: 'OIDC',
                canLogin: true,
              },
            ],
          }),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const host = await renderAuth(false);

    let directories: Awaited<ReturnType<typeof host.auth.loadLdapDirectories>> = [];
    await act(async () => {
      directories = await host.auth.loadLdapDirectories();
    });

    expect(directories).toEqual([
      expect.objectContaining({
        directoryId: 'ldap-enabled',
        directoryName: '企业 LDAP',
        directoryType: 'LDAP',
        canLogin: true,
        topUnit: 'tenant-1',
      }),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/sys/user-directory/listCanLogin/LDAP');
    expect(String(fetchMock.mock.calls[0]?.[0])).not.toContain('/sys/ldap/listCanLogin');

    await host.unmount();
  });

  it('ignores global unauthorized events while authentication is disabled', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const host = await renderAuth(false);

    await act(async () => {
      window.dispatchEvent(new CustomEvent('locode-auth-required'));
    });

    expect(host.auth.state.status).toBe('checking');
    expect(fetchMock).not.toHaveBeenCalled();

    await host.unmount();
  });

  it('does not clear the active captcha after authentication is already unauthenticated', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/sys/auth/captcha')) {
        return new Response(new Blob(['captcha']), { status: 200 });
      }
      if (url.includes('/sys/user-directory/listCanLogin/LDAP')) {
        return new Response(JSON.stringify({ code: 0, data: [] }), { status: 200 });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const host = await renderAuth();

    await waitForAssertion(() => {
      expect(host.auth.state.status).toBe('unauthenticated');
    });
    await expect(host.auth.loadCaptcha()).resolves.toBe('blob:captcha');

    await act(async () => {
      window.dispatchEvent(new CustomEvent('locode-auth-required'));
    });

    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith('blob:captcha');

    await host.unmount();
  });

  it('restores the session from an access token written by the native shell', async () => {
    setLocodeCache({ accessToken: 'token-shell' });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/sys/auth/currentUser')) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: { userCode: 'u1', loginName: 'UserD', userName: 'UserD' },
          }),
          { status: 200, headers: { 'x-auth-token': 'token-shell' } },
        );
      }
      if (url.includes('/sys/auth/loginInfo')) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: { accessToken: 'token-shell', loginSource: 'mobile-shell' },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const host = await renderAuth(true, {
      source: 'locode',
      applicationId: 'opened-app',
      bootstrapTopUnit: 'opened-tenant',
    });

    await waitForAssertion(() => {
      expect(host.auth.state.status).toBe('authenticated');
    });
    expect(
      fetchMock.mock.calls.some(([input]) => String(input).includes('/sys/auth/currentUser')),
    ).toBe(true);

    expect(host.auth.state.loginInfo?.topUnit).toBeUndefined();
    expect(host.auth.state.loginInfo?.applicationId).toBeUndefined();
    await host.unmount();
  });

  it('persists user, loginInfo, and the loginInfo accessToken after refresh', async () => {
    // Pre-populate cached user so refreshSession knows there's a session to validate.
    // Without cached user or bootstrap token, currentUser would be skipped.
    setLocodeCache({
      user: {
        userCode: 'u1',
        loginName: 'zhang',
        raw: { userCode: 'u1', loginName: 'zhang' },
      },
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/sys/auth/currentUser')) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: { userCode: 'u1', loginName: 'zhang', userName: '张三' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/sys/auth/loginInfo')) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: {
              accessToken: 'token-new',
              loginSource: 'Win_Chrome',
              topUnit: 'Tudalei',
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const host = await renderAuth();

    await waitForAssertion(() => {
      expect(host.auth.state.status).toBe('authenticated');
    });
    expect(getAccessToken()).toBe('token-new');
    expect(getLocodeCache().user).toMatchObject({ userCode: 'u1', loginName: 'zhang' });
    const requestsBeforeProfileChange = fetchMock.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(LOCODE_USER_PROFILE_UPDATED_EVENT, {
          detail: { userCode: 'other-user', userName: '其他用户', avatarImage: 'wrong-avatar' },
        }),
      );
    });
    expect(host.auth.state.user?.userCode).toBe('u1');
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(LOCODE_USER_PROFILE_UPDATED_EVENT, {
          detail: {
            userCode: 'u1',
            loginName: 'zhang',
            userName: '张三',
            avatarImage: 'new-avatar',
          },
        }),
      );
    });
    expect(host.auth.state.user?.avatarUrl).toBe('new-avatar');
    expect(getLocodeCache().user).toMatchObject({ avatarUrl: 'new-avatar' });
    expect(host.auth.state.status).toBe('authenticated');
    expect(fetchMock.mock.calls.length).toBe(requestsBeforeProfileChange);
    expect(getLocodeCache().loginInfo).toMatchObject({
      accessToken: 'token-new',
      loginSource: 'Win_Chrome',
      topUnit: 'Tudalei',
    });

    await host.unmount();
  });

  it('does not autoLogin when loginInfo fails after currentUser succeeds', async () => {
    setLocodeCache({
      accessToken: 'token-old',
      user: {
        userCode: 'u1',
        loginName: 'zhang',
        raw: { userCode: 'u1', loginName: 'zhang' },
      },
      loginInfo: {
        accessToken: 'token-old',
        raw: { accessToken: 'token-old' },
      },
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/sys/auth/currentUser')) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: { userCode: 'u1', loginName: 'zhang', userName: '张三' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/sys/auth/loginInfo')) {
        return new Response(JSON.stringify({ code: 302, message: '未登录' }), { status: 200 });
      }
      if (url.includes('/sys/user-directory/listCanLogin/LDAP')) {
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
      fetchMock.mock.calls.some((call) => String(call[0]).includes('/sys/auth/autoLogin')),
    ).toBe(false);

    await host.unmount();
  });

  it('throws the expired-password error when currentUser reports password expiry after login', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/sys/auth/login')) {
        return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
      }
      if (url.includes('/sys/auth/currentUser')) {
        return new Response(
          JSON.stringify({
            code: 101,
            data: {
              originMessage: '密码已过期，请重新设置密码！',
            },
            message: '密码已过期，请重新设置密码！',
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const host = await renderAuth(false);

    await expect(
      host.auth.login({
        username: 'demo-user',
        password: 'old-password',
        checkCode: '1234',
        mode: 'password',
      }),
    ).rejects.toThrow('密码已过期');
    expect(
      fetchMock.mock.calls.some((call) => String(call[0]).includes('/sys/auth/loginInfo')),
    ).toBe(false);

    await host.unmount();
  });

  it('auto logs in after currentUser returns 401 and saves the refreshed accessToken', async () => {
    setLocodeCache({
      accessToken: 'token-old',
      user: {
        userCode: 'u1',
        loginName: 'zhang',
        raw: { userCode: 'u1', loginName: 'zhang' },
      },
      loginInfo: {
        accessToken: 'token-old',
        loginSource: 'Win_Chrome',
        topUnit: 'Tudalei',
        applicationId: 'app-1',
        raw: {
          accessToken: 'token-old',
          loginSource: 'Win_Chrome',
          topUnit: 'Tudalei',
          applicationId: 'app-1',
        },
      },
    });
    let currentUserCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/sys/auth/currentUser')) {
        currentUserCalls += 1;
        if (currentUserCalls === 1) {
          return new Response(JSON.stringify({ code: 401, message: '未登录' }), { status: 401 });
        }
        return new Response(
          JSON.stringify({
            code: 0,
            data: { userCode: 'u1', loginName: 'zhang', userName: '张三' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/sys/auth/autoLogin')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        expect(body).toEqual({
          userCode: 'u1',
          accessToken: 'token-old',
        });
        return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
      }
      if (url.includes('/sys/auth/loginInfo')) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: {
              accessToken: 'token-new',
              loginSource: 'Win_Chrome',
              topUnit: 'Tudalei',
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const host = await renderAuth();

    await waitForAssertion(() => {
      expect(host.auth.state.status).toBe('authenticated');
    });
    expect(currentUserCalls).toBe(2);
    expect(getAccessToken()).toBe('token-new');
    expect(
      fetchMock.mock.calls.some((call) => String(call[0]).includes('/sys/auth/autoLogin')),
    ).toBe(true);

    await host.unmount();
  });

  it('falls back to unauthenticated when autoLogin fails', async () => {
    setLocodeCache({
      accessToken: 'token-old',
      user: {
        userCode: 'u1',
        loginName: 'zhang',
        raw: { userCode: 'u1', loginName: 'zhang' },
      },
      loginInfo: {
        accessToken: 'token-old',
        loginSource: 'Win_Chrome',
        raw: { accessToken: 'token-old', loginSource: 'Win_Chrome' },
      },
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/sys/auth/currentUser')) {
        return new Response(JSON.stringify({ code: 401, message: '未登录' }), { status: 401 });
      }
      if (url.includes('/sys/auth/autoLogin')) {
        return new Response(JSON.stringify({ code: 101, message: '自动登录失败' }), {
          status: 200,
        });
      }
      if (url.includes('/sys/user-directory/listCanLogin/LDAP')) {
        return new Response(JSON.stringify({ code: 0, data: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const host = await renderAuth();

    await waitForAssertion(() => {
      expect(host.auth.state.status).toBe('unauthenticated');
    });
    expect(getAccessToken()).toBeUndefined();
    expect(
      fetchMock.mock.calls.some((call) => String(call[0]).includes('/sys/auth/loginInfo')),
    ).toBe(false);

    await host.unmount();
  });

  it('autoLogin uses the protected credential even when 401 responses rotate fresh session ids', async () => {
    // 复现线上失效场景：主缓存已被 401 清空、只剩被响应头污染的匿名 session id，
    // 且 currentUser 的 401 响应头又带一个新的匿名 session id。
    // 自动登录必须使用独立保存的原始凭证，而不是这两个被污染的值。
    setLocodeAutoLoginCredential({
      userCode: 'u1',
      accessToken: 'token-real',
    });
    setLocodeCache({ accessToken: 'anon-session-1' });
    let currentUserCalls = 0;
    let autoLoginBody: Record<string, unknown> | undefined;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/sys/auth/currentUser')) {
        currentUserCalls += 1;
        if (currentUserCalls === 1) {
          return new Response(JSON.stringify({ code: 401, message: '未登录' }), {
            status: 401,
            headers: { 'x-auth-token': 'anon-session-2' },
          });
        }
        return new Response(
          JSON.stringify({
            code: 0,
            data: { userCode: 'u1', loginName: 'zhang', userName: '张三' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/sys/auth/autoLogin')) {
        autoLoginBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
      }
      if (url.includes('/sys/auth/loginInfo')) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: {
              accessToken: 'token-new',
              loginSource: 'Win_Chrome',
              topUnit: 'Tudalei',
              applicationId: 'app-1',
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const host = await renderAuth();

    await waitForAssertion(() => {
      expect(host.auth.state.status).toBe('authenticated');
    });
    expect(currentUserCalls).toBe(2);
    expect(autoLoginBody).toEqual({
      userCode: 'u1',
      accessToken: 'token-real',
    });
    expect(getAccessToken()).toBe('token-new');
    // 凭证随恢复成功的会话轮换到新 token，保证下次自动登录仍可用
    expect(getLocodeAutoLoginCredential()).toEqual({
      userCode: 'u1',
      accessToken: 'token-new',
    });

    await host.unmount();
  });

  it('clears the protected autoLogin credential after logout', async () => {
    setLocodeAutoLoginCredential({
      userCode: 'u1',
      accessToken: 'token-real',
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/sys/auth/logout')) {
        return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
      }
      if (url.includes('/sys/user-directory/listCanLogin/LDAP')) {
        return new Response(JSON.stringify({ code: 0, data: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const host = await renderAuth(false);
    await act(async () => {
      await host.auth.logout();
    });

    expect(getLocodeAutoLoginCredential()).toBeUndefined();
    expect(host.auth.state.status).toBe('unauthenticated');

    await host.unmount();
  });

  it('maps email verification requests to the legacy sendVerifyCode payload', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const host = await renderAuth(false);

    await act(async () => {
      await host.auth.sendVerifyCode({
        verifyType: 'R',
        loginCode: 'shenbi@example.com',
        captchaCode: '7k2a',
      });
    });

    const [firstUrl, firstInit] = fetchMock.mock.calls[0] as unknown as [
      RequestInfo | URL,
      RequestInit,
    ];
    const body = JSON.parse(String(firstInit.body ?? '{}'));
    expect(String(firstUrl)).toContain('/sys/auth/sendVerifyCode');
    expect(body).toMatchObject({
      verifyType: 'R',
      captchaCode: '7k2a',
      verifyChannel: 'E',
      emailNo: 'shenbi@example.com',
    });

    await host.unmount();
  });

  it('submits register payloads with the phone-based legacy fields', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const host = await renderAuth(false);

    await act(async () => {
      await host.auth.register({
        userName: '张三',
        loginName: 'zhangsan',
        loginCode: '13800138000',
        verifyCode: '246810',
        password: 'Locode@123',
      });
    });

    const [firstUrl, firstInit] = fetchMock.mock.calls[0] as unknown as [
      RequestInfo | URL,
      RequestInit,
    ];
    const body = JSON.parse(String(firstInit.body ?? '{}'));
    expect(String(firstUrl)).toContain('/sys/person/register');
    expect(body).toMatchObject({
      userName: '张三',
      loginName: 'zhangsan',
      verifyCode: '246810',
      password: 'Locode@123',
      verifyChannel: 'P',
      phoneNumber: '13800138000',
    });

    await host.unmount();
  });

  it('submits resetPassword payloads with the expected legacy shape', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const host = await renderAuth(false);

    await act(async () => {
      await host.auth.resetPassword({
        loginCode: 'shenbi@example.com',
        verifyCode: '135790',
        newPassword: 'Locode@123',
      });
    });

    const [firstUrl, firstInit] = fetchMock.mock.calls[0] as unknown as [
      RequestInfo | URL,
      RequestInit,
    ];
    const body = JSON.parse(String(firstInit.body ?? '{}'));
    expect(String(firstUrl)).toContain('/sys/person/resetPassword');
    expect(body).toEqual({
      userCode: 'shenbi@example.com',
      verifyCode: '135790',
      newPassword: 'Locode@123',
      verifyChannel: 'E',
      emailNo: 'shenbi@example.com',
    });

    await host.unmount();
  });

  it('submits changePassword payloads with checkCode when provided', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      await invokeLoginHostAction('changePassword', {
        username: 'test',
        password: 'OldPass@123',
        newPassword: 'NewPass@123',
        checkCode: 'TPFZ',
      });
    });

    const [firstUrl, firstInit] = fetchMock.mock.calls[0] as unknown as [
      RequestInfo | URL,
      RequestInit,
    ];
    const body = JSON.parse(String(firstInit.body ?? '{}'));
    expect(String(firstUrl)).toContain('/sys/person/changePassword');
    expect(body).toMatchObject({
      password: 'OldPass@123',
      newPassword: 'NewPass@123',
      checkCode: 'TPFZ',
    });
    expect(body).not.toHaveProperty('username');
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

  it('continues the captcha session through login without cookies and releases the image', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const token = new Headers(init?.headers).get('x-auth-token');
      if (url.includes('/sys/auth/captcha')) {
        return new Response(new Blob(['captcha']), {
          status: 200,
          headers: { 'x-auth-token': 'captcha-session' },
        });
      }
      if (url.includes('/sys/auth/loginInfo')) {
        expect(token).toBe('token-new');
        return new Response(
          JSON.stringify({
            code: 0,
            data: { accessToken: 'token-new', topUnit: 'tenant-1' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/sys/auth/currentUser')) {
        expect(token).toBe('token-new');
        return new Response(
          JSON.stringify({
            code: 0,
            data: { userCode: 'u1', loginName: 'zhang', userName: '张三' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/sys/auth/login')) {
        expect(token).toBe('captcha-session');
        return new Response(JSON.stringify({ code: 0, data: {} }), {
          status: 200,
          headers: { 'x-auth-token': 'token-new' },
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const host = await renderAuth(false);

    await expect(host.auth.loadCaptcha()).resolves.toBe('blob:captcha');
    await act(async () => {
      await expect(
        host.auth.login({
          username: 'zhang',
          password: 'Locode@123',
          checkCode: '7k2a',
          mode: 'password',
        }),
      ).resolves.toBe(true);
    });

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:captcha');
    expect(host.auth.state.status).toBe('authenticated');
    expect(getAccessToken()).toBe('token-new');

    await host.unmount();
  });

  it('clears cached and stale captcha requests after logout', async () => {
    let captchaCallCount = 0;
    let resolveFirstCaptcha: ((response: Response) => void) | undefined;
    let resolveSecondCaptcha: ((response: Response) => void) | undefined;
    let objectUrlCallCount = 0;
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => `blob:captcha-${++objectUrlCallCount}`),
    });
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/sys/auth/logout')) {
        return Promise.resolve(
          new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 }),
        );
      }
      if (url.includes('/sys/auth/captcha')) {
        captchaCallCount += 1;
        return new Promise<Response>((resolve) => {
          if (captchaCallCount === 1) {
            resolveFirstCaptcha = resolve;
            return;
          }
          resolveSecondCaptcha = resolve;
        });
      }
      return Promise.resolve(new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    const host = await renderAuth(false);

    const firstRequest = host.auth.loadCaptcha();
    await act(async () => {
      await host.auth.logout();
    });
    const secondRequest = host.auth.loadCaptcha();

    resolveFirstCaptcha?.(
      new Response(new Blob(['captcha-1']), { headers: { 'x-auth-token': 'stale-session' } }),
    );
    await waitForAssertion(() => {
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:captcha-1');
    });
    expect(getAccessToken()).toBeUndefined();
    resolveSecondCaptcha?.(
      new Response(new Blob(['captcha-2']), { headers: { 'x-auth-token': 'current-session' } }),
    );

    await expect(firstRequest).resolves.toBe('blob:captcha-2');
    await expect(secondRequest).resolves.toBe('blob:captcha-2');
    expect(
      fetchMock.mock.calls.filter((call) => String(call[0]).includes('/sys/auth/captcha')),
    ).toHaveLength(2);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:captcha-1');
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith('blob:captcha-2');
    expect(getAccessToken()).toBe('current-session');

    await host.unmount();
  });
});
