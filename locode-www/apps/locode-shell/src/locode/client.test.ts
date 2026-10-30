/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LocodeApiClient,
  LocodeApiError,
  getLocodeSyncErrorKind,
  getLocodeErrorDetails,
  clearLocodeAuthCache,
  clearLocodeAutoLoginCredential,
  clearLocodeBootstrapAuth,
  createLocodeMcpAccessToken,
  getAccessToken,
  getLocodeAutoLoginCredential,
  getLocodeCache,
  resolveLocodeApiPrefix,
  resolveLocodeRequestTimeoutMs,
  setLocodeAutoLoginCredential,
  setLocodeBootstrapAuth,
} from './client';

describe('resolveLocodeApiPrefix', () => {
  it('uses the development locode proxy prefix outside production', () => {
    expect(resolveLocodeApiPrefix(false)).toBe('/apis/locode');
  });

  it('uses the deployed locode gateway prefix in production', () => {
    expect(resolveLocodeApiPrefix(true)).toBe('/locode2/api');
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

  it('persists bootstrap token and metadata into locode2_store', () => {
    setLocodeBootstrapAuth({
      accessToken: 'token-1',
      topUnit: 'unit-1',
      applicationId: 'app-1',
    });

    expect(getAccessToken()).toBe('token-1');
    expect(getLocodeCache().bootstrapAuth).toEqual({
      topUnit: 'unit-1',
      applicationId: 'app-1',
    });
  });

  it('clears bootstrap metadata without dropping the validated access token by default', () => {
    setLocodeBootstrapAuth({
      accessToken: 'token-1',
      topUnit: 'unit-1',
      applicationId: 'app-1',
    });

    clearLocodeBootstrapAuth();

    expect(getAccessToken()).toBe('token-1');
    expect(getLocodeCache().bootstrapAuth).toBeUndefined();
  });

  it('clears token and bootstrap metadata together when requested', () => {
    setLocodeBootstrapAuth({
      accessToken: 'token-1',
      topUnit: 'unit-1',
      applicationId: 'app-1',
    });

    clearLocodeBootstrapAuth({ clearAccessToken: true });

    expect(getAccessToken()).toBeUndefined();
    expect(getLocodeCache().bootstrapAuth).toBeUndefined();
  });

  it('removes bootstrap auth from the global locode auth cache reset', () => {
    setLocodeBootstrapAuth({
      accessToken: 'token-1',
      topUnit: 'unit-1',
      applicationId: 'app-1',
    });

    clearLocodeAuthCache();

    expect(getAccessToken()).toBeUndefined();
    expect(getLocodeCache().bootstrapAuth).toBeUndefined();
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
      setLocodeBootstrapAuth({
        accessToken: 'token-1',
        topUnit: 'unit-1',
        applicationId: 'app-1',
      });
    }).not.toThrow();

    expect(getAccessToken()).toBe('token-1');
    expect(getLocodeCache().bootstrapAuth).toEqual({
      topUnit: 'unit-1',
      applicationId: 'app-1',
    });
    expect(getLocodeCache().currentApplication).toEqual({
      applicationId: 'app-1',
      appName: '应用一',
      topUnit: 'unit-1',
    });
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

  it('persists and reads back the credential with optional fields', () => {
    setLocodeAutoLoginCredential({
      userCode: 'u1',
      username: 'zhang',
      accessToken: 'token-1',
      loginSource: 'Win_Chrome',
      topUnit: 'unit-1',
    });

    expect(getLocodeAutoLoginCredential()).toEqual({
      userCode: 'u1',
      username: 'zhang',
      accessToken: 'token-1',
      loginSource: 'Win_Chrome',
      topUnit: 'unit-1',
    });
  });

  it('keeps the credential when the global locode auth cache is reset', () => {
    setLocodeAutoLoginCredential({ userCode: 'u1', username: 'zhang', accessToken: 'token-1' });

    clearLocodeAuthCache();

    expect(getLocodeAutoLoginCredential()).toEqual({
      userCode: 'u1',
      username: 'zhang',
      accessToken: 'token-1',
    });
  });

  it('drops incomplete credentials and clears them explicitly', () => {
    setLocodeAutoLoginCredential({ userCode: 'u1', username: '', accessToken: 'token-1' });
    expect(getLocodeAutoLoginCredential()).toBeUndefined();

    setLocodeAutoLoginCredential({ userCode: 'u1', username: 'zhang', accessToken: 'token-1' });
    expect(getLocodeAutoLoginCredential()).toMatchObject({ userCode: 'u1', username: 'zhang' });

    clearLocodeAutoLoginCredential();
    expect(getLocodeAutoLoginCredential()).toBeUndefined();
  });
});
