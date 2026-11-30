/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAccessToken, LocodeApiClient, setLocodeCache } from './client';
import { createLocodeAuthorizedFetch } from './runtime-api';

afterEach(() => vi.unstubAllGlobals());

describe('runtime authentication signals', () => {
  it('only rotates or clears credentials for the login that sent the request', async () => {
    const required = vi.fn();
    const succeeded = vi.fn();
    window.addEventListener('locode-auth-required', required);
    window.addEventListener('locode-request-succeeded', succeeded);
    try {
      for (const response of [
        new Response('', { headers: { 'x-auth-token': 'late-A' } }),
        new Response('', { status: 401 }),
        Response.json({ code: 401 }, { headers: { 'x-auth-token': 'anonymous' } }),
      ]) {
        setLocodeCache({ user: { userCode: 'A' }, accessToken: 'A-login' });
        let finish!: (value: Response) => void;
        const transport: typeof fetch = (_, init) => {
          expect(new Headers(init?.headers).get('x-auth-token')).toBe('A-login');
          return new Promise((resolve) => {
            finish = resolve;
          });
        };
        const pending = createLocodeAuthorizedFetch(transport)('/api/agent/sessions');
        setLocodeCache({ user: { userCode: 'B' }, accessToken: 'B-login' });
        finish(response);
        await pending;
        expect(getAccessToken()).toBe('B-login');
      }
      expect(required).not.toHaveBeenCalled();
      expect(succeeded).not.toHaveBeenCalled();
      await createLocodeAuthorizedFetch(
        async () => new Response('', { headers: { 'x-auth-token': 'B-renewed' } }),
      )('/api/agent/sessions');
      expect(getAccessToken()).toBe('B-renewed');
      expect(succeeded).toHaveBeenCalledOnce();
    } finally {
      window.removeEventListener('locode-auth-required', required);
      window.removeEventListener('locode-request-succeeded', succeeded);
      localStorage.clear();
    }
  });

  it('emits wrapped unauthenticated responses but never permission denied or silent probes', async () => {
    const required = vi.fn();
    window.addEventListener('locode-auth-required', required);
    const wrapped = (code: number) =>
      new Response(JSON.stringify({ code, message: 'denied' }), {
        headers: { 'Content-Type': 'application/json' },
      });
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(wrapped(401))
      .mockResolvedValueOnce(wrapped(403))
      .mockResolvedValueOnce(new Response('', { status: 401 }));
    try {
      const run = createLocodeAuthorizedFetch(fetcher);
      await run('/protected');
      await run('/denied');
      await createLocodeAuthorizedFetch(fetcher, { unauthorizedMode: 'throw' })('/probe');
      expect(required).toHaveBeenCalledTimes(1);
      expect(required.mock.calls[0]?.[0].detail.requestKey).toBe('GET:/apis/locode/protected');
    } finally {
      window.removeEventListener('locode-auth-required', required);
    }
  });

  it('marks successful reads and writes once without replaying writes or marking errors', async () => {
    const succeeded = vi.fn();
    window.addEventListener('locode-request-succeeded', succeeded);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response('{"code":0,"data":{}}'))
        .mockResolvedValueOnce(new Response('{"code":0,"data":{}}'))
        .mockResolvedValueOnce(new Response('{"code":401,"message":"login"}')),
    );
    try {
      const client = new LocodeApiClient();
      await client.request('/read');
      await client.request('/save', { method: 'POST', body: {} });
      await expect(client.request('/protected')).rejects.toMatchObject({ businessCode: 401 });
      expect(succeeded).toHaveBeenCalledTimes(2);
      expect(succeeded.mock.calls[0]?.[0].detail.requestKey).toBe('GET:/apis/locode/read');
      expect(succeeded.mock.calls[1]?.[0].detail.requestKey).toBe('POST:/apis/locode/save');
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(3);
    } finally {
      window.removeEventListener('locode-request-succeeded', succeeded);
    }
  });
});
