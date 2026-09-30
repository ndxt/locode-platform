import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeBackendClient, LocodeBackendError } from '../src/client.js';

for (const [header, expected] of [
  ['120', 120000],
  ['0', 0],
  ['invalid', undefined],
  ['-1', undefined],
] as const) {
  test(`native HTTP error retains Retry-After ${header} without hiding failure`, async () => {
    const client = new LocodeBackendClient({
      baseUrl: 'https://isolated.invalid',
      fetchImpl: async () =>
        new Response('{"message":"busy"}', { status: 429, headers: { 'retry-after': header } }),
    });
    await assert.rejects(client.request('/read'), (error) => {
      assert.ok(error instanceof LocodeBackendError);
      assert.equal(error.httpStatus, 429);
      assert.equal(error.retryAfterMs, expected);
      assert.equal(error.failureKind, 'http');
      return true;
    });
  });
}
test('native Retry-After date uses a future deadline', async () => {
  const deadline = Date.now() + 120000;
  const client = new LocodeBackendClient({
    baseUrl: 'https://isolated.invalid',
    fetchImpl: async () =>
      new Response('', {
        status: 503,
        headers: { 'retry-after': new Date(deadline).toUTCString() },
      }),
  });
  await assert.rejects(client.request('/read'), (error) => {
    assert.ok(error instanceof LocodeBackendError);
    assert.ok(error.retryAfterMs! > 118000 && error.retryAfterMs! <= 120000);
    return true;
  });
});
