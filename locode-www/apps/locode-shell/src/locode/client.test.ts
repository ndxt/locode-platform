/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LocodeApiClient,
  LocodeApiError,
  getLocodeSyncErrorKind,
  getLocodeErrorDetails,
  clearLocodeAuthCache,
  clearLocodeAutoLoginCredential,
  createLocodeMcpAccessToken,
  getAccessToken,
  getLocodeAutoLoginCredential,
  getLocodeCache,
  resolveLocodeApiPrefix,
  resolveLocodeRequestTimeoutMs,
  setLocodeAutoLoginCredential,
  setAccessToken,
  setLocodeCache,
} from './client';

describe('resolveLocodeApiPrefix', () => {
  it('uses the development locode proxy prefix outside production', () => {
    expect(resolveLocodeApiPrefix(false)).toBe('/apis/locode');
  });

  it('uses the deployed locode gateway prefix in production', () => {
    expect(resolveLocodeApiPrefix(true)).toBe('/locode2/api');
  });

  it('lets VITE_LOCODE_API_PREFIX override the built-in defaults', () => {
    vi.stubEnv('VITE_LOCODE_API_PREFIX', '/api');
    expect(resolveLocodeApiPrefix(true)).toBe('/api');
    expect(resolveLocodeApiPrefix(false)).toBe('/api');
  });

  it('strips trailing slashes from the configured prefix', () => {
    vi.stubEnv('VITE_LOCODE_API_PREFIX', '/api/');
    expect(resolveLocodeApiPrefix(true)).toBe('/api');
  });

  it('ignores a blank configured prefix', () => {
    vi.stubEnv('VITE_LOCODE_API_PREFIX', '   ');
    expect(resolveLocodeApiPrefix(true)).toBe('/locode2/api');
    expect(resolveLocodeApiPrefix(false)).toBe('/apis/locode');
  });
});

describe('LocodeApiClient', () => {
  it('keeps a slow successful request alive beyond the previous 30 second limit', async () => {
    vi.useFakeTimers();
    vi.stubEnv('VITE_LOCODE_REQUEST_TIMEOUT_MS', '');
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
          setTimeout(
            () => resolve(new Response(JSON.stringify({ code: 0, data: ['sql'] }))),
            45_000,
          );
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const result = new LocodeApiClient().request('/res/table/publish/sql/test');
      const assertion = expect(result).resolves.toEqual(['sql']);
      await vi.advanceTimersByTimeAsync(45_000);
      await assertion;
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it.each([undefined, 500])(
    'aborts at the default or explicit deadline without retrying: %s',
    async (timeoutMs) => {
      vi.useFakeTimers();
      vi.stubEnv('VITE_LOCODE_REQUEST_TIMEOUT_MS', '');
      let signal: AbortSignal | undefined;
      const fetchMock = vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            signal = init.signal ?? undefined;
            signal?.addEventListener('abort', () => reject(signal?.reason), { once: true });
          }),
      );
      vi.stubGlobal('fetch', fetchMock);
      try {
        const result = new LocodeApiClient().request('/dde/job/test', {
          method: 'POST',
          timeoutMs,
        });
        const assertion = expect(result).rejects.toThrow();
        await vi.advanceTimersByTimeAsync((timeoutMs ?? 120_000) - 1);
        expect(signal?.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        await assertion;
        expect(fetchMock).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
      }
    },
  );

  it('accepts a configured deadline and falls back for invalid values', () => {
    expect(resolveLocodeRequestTimeoutMs('240000')).toBe(240_000);
    for (const value of ['', '0', '-1', 'bad', 'Infinity', '2147483648']) {
      expect(resolveLocodeRequestTimeoutMs(value)).toBe(120_000);
    }
  });

  it('keeps business validation codes separate from HTTP retry status and preserves the blocking file', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 611,
            message: '模块不存在，请选择有效业务模块',
            data: {
              object: { nodeId: 'blocked-api', docType: 'api', moduleId: 'business-module' },
            },
          }),
          { status: 200 },
        ),
      ),
    );
    const failure = await new LocodeApiClient()
      .request('/app/workspace/app/commit')
      .catch((error) => error);
    expect(failure).toMatchObject({
      httpStatus: 200,
      businessCode: 611,
      category: 'validation',
      retryable: false,
    });
    expect(getLocodeSyncErrorKind(failure)).toBe('permanent');
    expect(getLocodeErrorDetails(failure)).toMatchObject({
      nodeId: 'blocked-api',
      moduleId: 'business-module',
    });
  });

  it('distinguishes conflicts, authorization, transient transport errors and uncertain outcomes', () => {
    expect(getLocodeSyncErrorKind(new LocodeApiError('invalid module', 611))).toBe('permanent');
    expect(getLocodeSyncErrorKind(new LocodeApiError('conflict', 409))).toBe('conflict');
    expect(getLocodeSyncErrorKind(new LocodeApiError('login expired', 401))).toBe('auth');
    expect(getLocodeSyncErrorKind(new LocodeApiError('limited', 429))).toBe('retryable');
    expect(getLocodeSyncErrorKind(new LocodeApiError('unavailable', 503))).toBe('retryable');
    expect(getLocodeSyncErrorKind(new TypeError('Failed to fetch'))).toBe('unknown');
  });

  it('prefixes relative locode requests with the configured api prefix', () => {
    const client = new LocodeApiClient('/locode2/api');

    expect(client['resolvePath']('/sys/auth/currentUser')).toBe(
      '/locode2/api/sys/auth/currentUser',
    );
    expect(client['resolvePath']('sys/auth/currentUser')).toBe('/locode2/api/sys/auth/currentUser');
  });

  it('preserves explicit absolute locode paths', () => {
    const client = new LocodeApiClient('/locode2/api');

    expect(client['resolvePath']('/apis/locode/sys/auth/currentUser')).toBe(
      '/apis/locode/sys/auth/currentUser',
    );
    expect(client['resolvePath']('/locode2/api/sys/auth/currentUser')).toBe(
      '/locode2/api/sys/auth/currentUser',
    );
    expect(client['resolvePath']('https://example.com/apis/locode/sys/auth/currentUser')).toBe(
      'https://example.com/apis/locode/sys/auth/currentUser',
    );
  });

  it('does not double-prefix paths that already carry a custom prefix', () => {
    const client = new LocodeApiClient('/api');

    expect(client['resolvePath']('/api/sys/auth/currentUser')).toBe('/api/sys/auth/currentUser');
    expect(client['resolvePath']('/api')).toBe('/api');
    expect(client['resolvePath']('/sys/auth/currentUser')).toBe('/api/sys/auth/currentUser');
  });

  it('still prefixes paths that only share a textual prefix boundary', () => {
    // /apiary 不是 /api 的子路径，必须继续拼接，避免误判为已带前缀。
    const client = new LocodeApiClient('/api');

    expect(client['resolvePath']('/apiary/x')).toBe('/api/apiary/x');
  });

  it('unwraps successful backend envelope responses to data payloads', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 0,
            data: {
              objList: [{ userCode: 'u1' }],
              pageDesc: { pageNo: 1, pageSize: 20, totalRows: 1 },
            },
            message: 'OK',
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      ),
    );

    await expect(new LocodeApiClient('/apis/locode').request('/dde/run/list-api')).resolves.toEqual(
      {
        objList: [{ userCode: 'u1' }],
        pageDesc: { pageNo: 1, pageSize: 20, totalRows: 1 },
      },
    );
  });

  it('clears auth cache and emits auth-required when an http 401 response is returned', async () => {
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
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: 401, message: '未登录' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    const authRequired = vi.fn();
    window.addEventListener('locode-auth-required', authRequired);
    localStorage.setItem(
      'locode2_store',
      JSON.stringify({ accessToken: 'token-1', user: { userCode: 'u1' } }),
    );

    await expect(
      new LocodeApiClient('/apis/locode').request('/sys/auth/currentUser'),
    ).rejects.toMatchObject({ status: 401 });

    expect(getAccessToken()).toBeUndefined();
    expect(authRequired).toHaveBeenCalledTimes(1);
    window.removeEventListener('locode-auth-required', authRequired);
  });

  it('keeps auth cache and does not emit auth-required when unauthorizedMode is throw', async () => {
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
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: 401, message: '未登录' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    const authRequired = vi.fn();
    window.addEventListener('locode-auth-required', authRequired);
    localStorage.setItem(
      'locode2_store',
      JSON.stringify({ accessToken: 'token-1', user: { userCode: 'u1' } }),
    );

    await expect(
      new LocodeApiClient('/apis/locode').request('/sys/auth/currentUser', {
        unauthorizedMode: 'throw',
      }),
    ).rejects.toMatchObject({ status: 401 });

    expect(getAccessToken()).toBe('token-1');
    expect(authRequired).not.toHaveBeenCalled();
    window.removeEventListener('locode-auth-required', authRequired);
  });

  it('does not adopt x-auth-token from an error response', async () => {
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
    localStorage.setItem('locode2_store', JSON.stringify({ accessToken: 'token-good' }));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: 401, message: '未登录' }), {
          status: 401,
          headers: { 'x-auth-token': 'anon-session-id' },
        }),
      ),
    );

    await expect(
      new LocodeApiClient('/apis/locode').request('/sys/auth/currentUser', {
        unauthorizedMode: 'throw',
      }),
    ).rejects.toMatchObject({ status: 401 });

    expect(getAccessToken()).toBe('token-good');
  });

  it('adopts x-auth-token from a successful response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: 0, data: {} }), {
          status: 200,
          headers: { 'x-auth-token': 'token-rotated' },
        }),
      ),
    );

    await new LocodeApiClient('/apis/locode').request('/sys/auth/loginInfo');

    expect(getAccessToken()).toBe('token-rotated');
  });

  it.each([200, 401])(
    'keeps the new account when an old request returns HTTP %i',
    async (status) => {
      const storage = new Map<string, string>();
      vi.stubGlobal('localStorage', {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
      });
      const storeAccount = (code: string) =>
        localStorage.setItem(
          'locode2_store',
          JSON.stringify({ accessToken: code, user: { userCode: code } }),
        );
      storeAccount('first');
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          storeAccount('second');
          return Response.json(
            { code: status === 200 ? 0 : 401 },
            {
              status,
              headers: { 'x-auth-token': 'stale' },
            },
          );
        }),
      );
      try {
        const request = new LocodeApiClient().request('/sys/auth/currentUser');
        if (status === 401) await expect(request).rejects.toMatchObject({ status });
        else await request;
        expect(getAccessToken()).toBe('second');
        expect(getLocodeCache().user).toEqual({ userCode: 'second' });
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

  it('sends JSON body for DELETE requests when provided', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: 0, data: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await new LocodeApiClient('/apis/locode').request('/flow/engine/flowVariable', {
      method: 'DELETE',
      body: { flowInstId: 'inst-1', varName: 'v1' },
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('DELETE');
    expect(init.body).toBe(JSON.stringify({ flowInstId: 'inst-1', varName: 'v1' }));
    expect((init.headers as Headers).get('Content-Type')).toBe('application/json');
  });

  it('returns PAT response without storing PAT in the browser session cache', async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
      clear: () => storage.clear(),
    });
    localStorage.setItem('locode2_store', JSON.stringify({ accessToken: 'browser-session-token' }));
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 0,
          data: {
            tokenId: 'token-id',
            tokenName: 'Codex MCP',
            clientName: 'Codex',
            scopes: ['locode:mcp'],
            status: 'T',
            createdAt: '2026-07-28T00:00:00Z',
            expiresAt: '2026-10-26T00:00:00Z',
            token: 'loc_pat_token-id.secret',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await createLocodeMcpAccessToken(new LocodeApiClient('/apis/locode'), {
      tokenName: 'Codex MCP',
      clientName: 'Codex',
    });

    expect(response.token).toBe('loc_pat_token-id.secret');
    expect(getAccessToken()).toBe('browser-session-token');
    expect(JSON.parse(localStorage.getItem('locode2_store') ?? '{}').accessToken).toBe(
      'browser-session-token',
    );
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Headers).get('x-auth-token')).toBe('browser-session-token');
    expect((init.headers as Headers).has('Authorization')).toBe(false);
    expect(JSON.parse(String(init.body))).toEqual({
      tokenName: 'Codex MCP',
      clientName: 'Codex',
    });
    expect(String(init.body)).not.toContain('topUnit');
    expect(String(init.body)).not.toContain('applicationId');
  });

  it('creates object URLs with JSON body for POST file downloads', async () => {
    const createObjectURL = vi.fn(() => 'blob:gateway-export');
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('xlsx', {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      new LocodeApiClient('/apis/locode').createObjectUrl('/dde/run/export-api', {
        method: 'POST',
        query: { preview: '0' },
        body: { startDate: '2026-06-01', blankCertType: '1' },
      }),
    ).resolves.toBe('blob:gateway-export');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsedUrl = new URL(url);
    expect(parsedUrl.pathname).toBe('/apis/locode/dde/run/export-api');
    expect(parsedUrl.searchParams.get('preview')).toBe('0');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ startDate: '2026-06-01', blankCertType: '1' }));
    expect((init.headers as Headers).get('Content-Type')).toBe('application/json');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
  });

  it('treats non-zero response code as an error even when http status is 200', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 405,
            data: { originMessage: 'The api 用户删除 is disable.' },
            message: 'The api 用户删除 is disable.',
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      ),
    );

    await expect(
      new LocodeApiClient('/apis/locode').request('/dde/run/bc94f317'),
    ).rejects.toMatchObject({
      message: 'The api 用户删除 is disable.',
      status: 405,
    });
  });

  it('treats string response code other than 0 as an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: '405', message: '接口不可用' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    await expect(
      new LocodeApiClient('/apis/locode').request('/dde/run/bc94f317'),
    ).rejects.toMatchObject({
      message: '接口不可用',
      status: 405,
    });
  });
});

describe('locode bootstrap auth cache', () => {
  beforeEach(() => {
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
  });

  it('clears the transferred token on logout', () => {
    setAccessToken('token-1');
    expect(getAccessToken()).toBe('token-1');
    clearLocodeAuthCache();
    expect(getAccessToken()).toBeUndefined();
  });

  it('compacts stale oversized cache when bootstrap auth would exceed storage quota', () => {
    const storage = new Map<string, string>([
      [
        'locode2_store',
        JSON.stringify({
          currentApplication: {
            applicationId: 'app-1',
            appName: '应用一',
            topUnit: 'unit-1',
            largePayload: 'x'.repeat(1000),
          },
        }),
      ],
    ]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (key === 'locode2_store' && value.length > 240) {
          throw new Error('QuotaExceededError');
        }
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
      clear: () => {
        storage.clear();
      },
    });

    expect(() => {
      setAccessToken('token-1');
    }).not.toThrow();

    expect(getAccessToken()).toBe('token-1');
    expect(getLocodeCache().currentApplication).toBeUndefined();
  });
});

describe('locode auto login credential', () => {
  beforeEach(() => {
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
  });

  it('stores only the credential fields required by autoLogin', () => {
    setLocodeAutoLoginCredential({
      userCode: 'u1',
      accessToken: 'token-1',
    });

    expect(getLocodeAutoLoginCredential()).toEqual({
      userCode: 'u1',
      accessToken: 'token-1',
    });
  });

  it('keeps the credential when the global locode auth cache is reset', () => {
    setLocodeAutoLoginCredential({ userCode: 'u1', accessToken: 'token-1' });

    clearLocodeAuthCache();

    expect(getLocodeAutoLoginCredential()).toEqual({
      userCode: 'u1',
      accessToken: 'token-1',
    });
  });

  it('drops incomplete credentials and clears them explicitly', () => {
    setLocodeAutoLoginCredential({ userCode: '', accessToken: 'token-1' });
    expect(getLocodeAutoLoginCredential()).toBeUndefined();

    setLocodeAutoLoginCredential({ userCode: 'u1', accessToken: 'token-1' });
    expect(getLocodeAutoLoginCredential()).toMatchObject({ userCode: 'u1' });

    clearLocodeAutoLoginCredential();
    expect(getLocodeAutoLoginCredential()).toBeUndefined();
  });
});

describe('LocodeApiClient image session tokens', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const authRequired = vi.fn();

  beforeEach(() => {
    vi.unstubAllGlobals();
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
      clear: () => storage.clear(),
    });
    class ImageTestUrl extends URL {
      static createObjectURL = vi.fn(() => 'blob:captcha');
      static revokeObjectURL = vi.fn();
    }
    vi.stubGlobal('URL', ImageTestUrl);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    authRequired.mockClear();
    window.addEventListener('locode-auth-required', authRequired);
  });

  afterEach(() => {
    window.removeEventListener('locode-auth-required', authRequired);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function delayResponse(): (response: Response) => void {
    let resolveResponse!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveResponse = resolve;
      }),
    );
    return resolveResponse;
  }

  it('uses the captcha response session for the following login without changing autoLogin credentials', async () => {
    setLocodeAutoLoginCredential({ userCode: 'u1', accessToken: 'saved-login-token' });
    fetchMock
      .mockResolvedValueOnce(
        new Response('captcha', {
          headers: { 'Content-Type': 'image/jpeg', 'x-auth-token': 'captcha-session' },
        }),
      )
      .mockResolvedValueOnce(Response.json({ code: 0, data: {} }));
    const client = new LocodeApiClient('/apis/locode');

    await expect(client.createObjectUrl('/sys/auth/captcha?rand=1')).resolves.toBe('blob:captcha');
    expect(getAccessToken()).toBe('captcha-session');
    await client.request('/sys/auth/login', {
      method: 'POST',
      body: { username: 'tester', checkCode: '1234' },
    });

    const [captchaUrl, captchaInit] = fetchMock.mock.calls[0]!;
    const [loginUrl, loginInit] = fetchMock.mock.calls[1]!;
    expect(new URL(String(captchaUrl)).pathname).toBe('/apis/locode/sys/auth/captcha');
    expect(new URL(String(loginUrl)).pathname).toBe('/apis/locode/sys/auth/login');
    expect(captchaInit?.credentials).toBe('include');
    expect(loginInit?.credentials).toBe('include');
    expect((loginInit?.headers as Headers).get('x-auth-token')).toBe('captcha-session');
    expect(getLocodeAutoLoginCredential()).toEqual({
      userCode: 'u1',
      accessToken: 'saved-login-token',
    });
  });

  it('keeps the existing session when an image response has no token', async () => {
    setAccessToken('current-session');
    fetchMock.mockResolvedValueOnce(new Response('captcha'));

    await new LocodeApiClient().createObjectUrl('/sys/auth/captcha');

    expect(getAccessToken()).toBe('current-session');
    expect((fetchMock.mock.calls[0]![1]?.headers as Headers).get('x-auth-token')).toBe(
      'current-session',
    );
  });

  it.each([400, 401])('does not adopt an image token from HTTP %i', async (status) => {
    setAccessToken('current-session');
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { code: status, message: 'Image request failed' },
        { status, headers: { 'x-auth-token': 'failed-session' } },
      ),
    );

    await expect(
      new LocodeApiClient().createObjectUrl('/sys/auth/captcha', { unauthorizedMode: 'throw' }),
    ).rejects.toMatchObject({ status });

    expect(getAccessToken()).toBe('current-session');
    expect(authRequired).not.toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it.each([
    ['account', 200],
    ['account', 401],
    ['token', 200],
    ['token', 401],
  ] as const)('preserves a newer %s when an old image returns HTTP %i', async (change, status) => {
    setLocodeCache({ user: { userCode: 'u1' }, accessToken: 'first-session' });
    const resolveResponse = delayResponse();
    const request = new LocodeApiClient().createObjectUrl('/sys/auth/captcha');
    const nextUser = { userCode: change === 'account' ? 'u2' : 'u1' };
    setLocodeCache({ user: nextUser, accessToken: 'next-session' });
    resolveResponse(
      new Response(status === 200 ? 'captcha' : 'Unauthorized', {
        status,
        headers: { 'x-auth-token': 'stale-session' },
      }),
    );

    if (status === 401) await expect(request).rejects.toMatchObject({ status });
    else await expect(request).resolves.toBe('blob:captcha');

    expect(getAccessToken()).toBe('next-session');
    expect(getLocodeCache().user).toEqual(nextUser);
    expect(authRequired).not.toHaveBeenCalled();
  });

  it.each([200, 401])(
    'ignores an anonymous image after auth is cleared, HTTP %i',
    async (status) => {
      const resolveResponse = delayResponse();
      const request = new LocodeApiClient().createObjectUrl('/sys/auth/captcha');
      clearLocodeAuthCache();
      resolveResponse(
        new Response(status === 200 ? 'captcha' : 'Unauthorized', {
          status,
          headers: { 'x-auth-token': 'discarded-session' },
        }),
      );

      if (status === 401) await expect(request).rejects.toMatchObject({ status });
      else await expect(request).resolves.toBe('blob:captcha');

      expect(getAccessToken()).toBeUndefined();
      expect(authRequired).not.toHaveBeenCalled();
    },
  );

  it('does not adopt an image session when the body cannot be read', async () => {
    setAccessToken('current-session');
    const response = new Response('captcha', { headers: { 'x-auth-token': 'unread-session' } });
    vi.spyOn(response, 'blob').mockRejectedValue(new Error('Body stream failed'));
    fetchMock.mockResolvedValueOnce(response);

    await expect(new LocodeApiClient().createObjectUrl('/sys/auth/captcha')).rejects.toThrow(
      'Body stream failed',
    );

    expect(getAccessToken()).toBe('current-session');
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('does not adopt an image session if aborted while reading its body', async () => {
    setAccessToken('current-session');
    const controller = new AbortController();
    const response = new Response('captcha', { headers: { 'x-auth-token': 'aborted-session' } });
    let resolveBlob!: (blob: Blob) => void;
    const readBlob = vi.spyOn(response, 'blob').mockImplementation(
      () =>
        new Promise<Blob>((resolve) => {
          resolveBlob = resolve;
        }),
    );
    fetchMock.mockResolvedValueOnce(response);
    const request = new LocodeApiClient().createObjectUrl('/sys/auth/captcha', {
      signal: controller.signal,
    });
    await vi.waitFor(() => expect(readBlob).toHaveBeenCalled());
    controller.abort();
    resolveBlob(new Blob(['captcha']));
    await expect(request).rejects.toMatchObject({ name: 'AbortError' });

    expect(getAccessToken()).toBe('current-session');
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
