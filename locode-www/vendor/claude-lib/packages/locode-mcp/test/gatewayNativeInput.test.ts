import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeBackendClient } from '../src/client.js';
import { LocodeGatewayRuntimeService } from '../src/gatewayRuntimeService.js';

function fixture(
  options: { mode?: 'draft' | 'published'; runCode?: number; networkFailure?: boolean } = {},
) {
  const requests: Array<{ path: string; method: string; body: unknown; scope: string | null }> = [];
  const client = new LocodeBackendClient({
    baseUrl: 'https://fixture.example',
    apiPrefix: '/fixture',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      requests.push({
        path,
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
        scope: new Headers(init?.headers).get('X-Locode-Application-Id'),
      });
      assert.match(path, /\/dde\/(?:run|runDraft)\/fixture-api$/);
      if (options.networkFailure) throw new Error('Response lost');
      return Response.json({ code: options.runCode ?? 0, data: { accepted: true } });
    },
  });
  return {
    requests,
    run: (body: unknown, method = 'POST') =>
      new LocodeGatewayRuntimeService(client, 'fixture-app').run({
        fileId: 'fixture-api',
        mode: options.mode ?? 'draft',
        method,
        body,
      }),
  };
}

for (const mode of ['draft', 'published'] as const) {
  test(`${mode} sends JSON values once without a schema-read prerequisite or coercion`, async () => {
    for (const body of [
      { quantity: 3 },
      '{"quantity":3}',
      [],
      'plain',
      7,
      false,
      null,
      undefined,
    ]) {
      const f = fixture({ mode });
      const result = await f.run(body);
      assert.equal(result.executionAttempted, true);
      assert.equal(result.status, 200);
      assert.equal(f.requests.length, 1);
      assert.equal(
        f.requests[0]!.path,
        `/fixture/dde/${mode === 'draft' ? 'runDraft' : 'run'}/fixture-api`,
      );
      assert.deepEqual(f.requests[0]!.body, body);
      assert.equal(f.requests[0]!.scope, 'fixture-app');
    }
  });
}

test('native component failure retains its actual business receipt after one execution', async () => {
  const f = fixture({ runCode: 701 });
  const result = await f.run('component-rejected-input');
  assert.equal(result.executionAttempted, true);
  assert.equal(result.failurePhase, 'execution');
  assert.equal(result.status, 200);
  assert.equal(result.businessCode, 701);
  assert.equal(result.failureKind, 'business');
  assert.equal(f.requests.length, 1);
});

test('transport loss retains the unknown result and never replays the write', async () => {
  const f = fixture({ networkFailure: true });
  const result = await f.run({ quantity: 3 });
  assert.equal(result.status, null);
  assert.equal(result.failurePhase, 'execution');
  assert.equal(result.executionAttempted, true);
  assert.equal(f.requests.length, 1);
});

test('GET and DELETE bodies are rejected instead of silently dropped', async () => {
  for (const method of ['GET', 'DELETE']) {
    const f = fixture();
    assert.equal((await f.run({}, method)).executionAttempted, false);
    assert.equal(f.requests.length, 0);
    assert.equal((await f.run(undefined, method)).executionAttempted, true);
    assert.equal(f.requests.length, 1);
  }
});
