import { afterEach, expect, it, vi } from 'vitest';
import { ProxyWebFetchService } from '../packages/web/src/proxyWebFetch.js';

afterEach(() => vi.unstubAllGlobals());

function service() {
  return new ProxyWebFetchService({
    fetchEndpoint: '/api/webfetch/fetch',
    applyEndpoint: '/api/webfetch/apply',
    includeDocumentBytes: false,
    maxContentBytes: 1024,
  });
}

it('stops the actual research fetch without starting a follow-up request', async () => {
  const owner = new AbortController();
  let transport!: AbortSignal;
  const fetch = vi.fn(async (_url, init: RequestInit) => {
    transport = init.signal!;
    return await new Promise<Response>((_resolve, reject) => {
      transport.addEventListener('abort', () => reject(transport.reason), { once: true });
    });
  });
  vi.stubGlobal('fetch', fetch);
  const pending = service().fetch('https://example.com/reference', owner.signal);
  owner.abort(new DOMException('Stopped by user.', 'AbortError'));
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(transport.aborted).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('does not dispatch research for a stopped invocation', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const owner = new AbortController();
  owner.abort(new DOMException('Stopped by user.', 'AbortError'));
  await expect(
    service().fetch('https://example.com/reference', owner.signal),
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(fetch).not.toHaveBeenCalled();
});
