/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocodeApiClient } from './client';
import { createLocodeAuthorizedFetch } from './runtime-api';

afterEach(() => vi.unstubAllGlobals());

describe('runtime authentication signals', () => {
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
