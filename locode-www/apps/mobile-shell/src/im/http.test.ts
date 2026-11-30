import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestJson } from '../api';
afterEach(() => {
  vi.unstubAllGlobals();
});
describe('native IM HTTP boundary', () => {
  it('encodes paging/search parameters and reads a rotated session header', async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(JSON.stringify({ code: 0, data: { objList: [] } }), {
          headers: { 'x-auth-token': 'rotated' },
        }),
    );
    vi.stubGlobal('fetch', fetcher);
    const result = await requestJson('https://backend/apis', '/sys/user', {
      token: 'current',
      query: { topUnit: 'tenant', currentPage: 2, pageSize: 50, g1_userName_lk: '%李%' },
    });
    const [url, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(new URL(url).searchParams.get('g1_userName_lk')).toBe('%李%');
    expect(options.headers).toMatchObject({ 'x-auth-token': 'current' });
    expect(result.token).toBe('rotated');
  });
  it('passes multipart through without forcing a JSON content type', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ code: 0, data: [] })));
    vi.stubGlobal('fetch', fetcher);
    const form = new FormData();
    form.append('file', new Blob(['test']), 'sample.txt');
    await requestJson('https://backend/apis', '/file/upload/whole', { method: 'POST', body: form });
    const options = (fetcher.mock.calls as unknown as Array<[string, RequestInit]>)[0]![1];
    expect(options.body).toBe(form);
    expect(options.headers).not.toHaveProperty('Content-Type');
  });
  it('forwards session cancellation without turning it into a user-facing timeout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, options: RequestInit) =>
          new Promise((_resolve, reject) => {
            options.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      ),
    );
    const controller = new AbortController();
    const request = requestJson('https://backend/apis', '/im/message/conversations', {
      signal: controller.signal,
    });
    controller.abort();
    await expect(request).rejects.toMatchObject({ name: 'AbortError' });
  });
});
