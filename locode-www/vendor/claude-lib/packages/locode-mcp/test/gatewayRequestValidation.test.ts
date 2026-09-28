import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeBackendClient } from '../src/client.js';
import { LocodeGatewayRuntimeService } from '../src/gatewayRuntimeService.js';
import { validateGatewayRequestBody } from '../src/gatewayRequestValidation.js';

function fixture(
  options: {
    mode?: 'draft' | 'published';
    descriptor?: unknown;
    contractStatus?: number;
    wrongId?: boolean;
    runStatus?: number;
    networkFailure?: boolean;
  } = {},
) {
  const requests: Array<{ path: string; method: string; body: unknown; scope: string | null }> = [];
  const client = new LocodeBackendClient({
    baseUrl: 'https://fixture.example',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      requests.push({
        path,
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
        scope: new Headers(init?.headers).get('X-Locode-Application-Id'),
      });
      if (path.includes('/info/draft/') || path.includes('/meta/')) {
        const descriptor = options.descriptor ?? { required: true, schema: { type: 'object' } };
        const data = {
          optApiId: options.wrongId ? 'other-api' : 'fixture-api',
          applicationId: 'fixture-app',
          ...(path.includes('/meta/')
            ? { requestBody: descriptor }
            : { extProps: { requestBody: descriptor } }),
        };
        return Response.json(
          { code: options.contractStatus ?? 0, data },
          { status: options.contractStatus ?? 200 },
        );
      }
      if (options.networkFailure) throw new Error('Response lost');
      return Response.json({ code: options.runStatus ?? 0, data: { accepted: true } });
    },
  });
  return {
    requests,
    run: (body: unknown, policy: 'contract' | 'negative-test' = 'contract', method = 'POST') =>
      new LocodeGatewayRuntimeService(client, 'fixture-app').run({
        fileId: 'fixture-api',
        mode: options.mode ?? 'draft',
        method,
        body,
        requestValidation: policy,
      }),
  };
}

for (const mode of ['draft', 'published'] as const) {
  test(`${mode} blocks JSON text for an object contract before execution without exposing values`, async () => {
    const f = fixture({ mode });
    const result = await f.run('{"secret":"sensitive-value"}');
    assert.equal(result.executionAttempted, false);
    assert.equal(result.status, null);
    assert.equal(result.failurePhase, 'input-validation');
    assert.equal(result.requestValidation?.bodyType, 'string');
    assert.deepEqual(result.requestValidation?.expectedTypes, ['object']);
    assert.equal(result.requestValidation?.outcome, 'failed');
    assert.equal(JSON.stringify(result).includes('sensitive-value'), false);
    assert.equal(f.requests.length, 1);
    assert.match(
      f.requests[0]!.path,
      mode === 'draft' ? /\/info\/draft\/fixture-api$/ : /\/meta\/fixture-api$/,
    );
    assert.equal(f.requests[0]!.scope, 'fixture-app');
  });

  test(`${mode} re-reads the matching contract and sends a valid raw body once`, async () => {
    const f = fixture({ mode });
    const body = { quantity: 3 };
    const result = await f.run(body);
    assert.equal(result.executionAttempted, true);
    assert.equal(result.requestValidation?.outcome, 'passed');
    assert.equal(f.requests.length, 2);
    assert.deepEqual(f.requests[1]!.body, body);
    assert.equal(f.requests[1]!.scope, 'fixture-app');
    await f.run(body);
    assert.equal(f.requests.filter((request) => request.method === 'GET').length, 2);
  });
}

test('root type checking supports scalar/array/null contracts without inferring missing schemas', () => {
  for (const [body, type] of [
    [{}, 'object'],
    [[], 'array'],
    ['plain', 'string'],
    [false, 'boolean'],
    [0, 'integer'],
    [1.2, 'number'],
    [null, 'null'],
  ] as const) {
    assert.equal(
      validateGatewayRequestBody(body, { schema: { type } }, 'draft', 'contract').outcome,
      'passed',
    );
  }
  assert.equal(
    validateGatewayRequestBody(1.2, { schema: { type: 'integer' } }, 'draft', 'contract').outcome,
    'failed',
  );
  assert.equal(
    validateGatewayRequestBody(undefined, { required: true }, 'draft', 'contract').outcome,
    'failed',
  );
  assert.equal(
    validateGatewayRequestBody(undefined, { schema: { type: 'object' } }, 'draft', 'contract')
      .outcome,
    'passed',
  );
  assert.equal(
    validateGatewayRequestBody(
      null,
      { schema: { type: 'object', nullable: true } },
      'draft',
      'contract',
    ).outcome,
    'passed',
  );
  assert.equal(
    validateGatewayRequestBody(null, { schema: { type: ['object', 'null'] } }, 'draft', 'contract')
      .outcome,
    'passed',
  );
  for (const descriptor of [
    {},
    { schema: { $ref: '#/Object' } },
    { schema: { type: 'Unknown' } },
    { schema: { oneOf: [{ type: 'object' }] } },
  ]) {
    assert.equal(
      validateGatewayRequestBody('plain', descriptor, 'draft', 'contract').outcome,
      'not-declared',
    );
  }
});

test('deliberate negative probes retain failed diagnostics and execute exactly once', async () => {
  const f = fixture({ runStatus: 701 });
  const result = await f.run('bad-body', 'negative-test');
  assert.equal(result.requestValidation?.outcome, 'failed');
  assert.equal(result.requestValidation?.policy, 'negative-test');
  assert.equal(result.executionAttempted, true);
  assert.equal(result.failurePhase, 'execution');
  assert.equal(result.status, 200);
  assert.equal(result.businessCode, 701);
  assert.equal(result.failureKind, 'business');
  assert.equal(f.requests.length, 2);
  assert.equal(f.requests[1]!.body, 'bad-body');
});

test('missing root type is explicitly unverified and transport loss never replays writes', async () => {
  const f = fixture({ descriptor: {}, networkFailure: true });
  const result = await f.run({ value: 1 });
  assert.equal(result.requestValidation?.outcome, 'not-declared');
  assert.equal(result.failurePhase, 'execution');
  assert.equal(result.executionAttempted, true);
  assert.equal(f.requests.length, 2);
});

test('unreadable or wrong-identity metadata never triggers execution even for a negative test', async () => {
  for (const options of [{ contractStatus: 403 }, { wrongId: true }]) {
    const f = fixture(options);
    const result = await f.run({}, 'negative-test');
    assert.equal(result.executionAttempted, false);
    assert.equal(result.failurePhase, 'contract-read');
    assert.equal(f.requests.length, 1);
    assert.equal(result.data, undefined);
  }
});

test('GET and DELETE bodies are rejected instead of silently dropped', async () => {
  for (const method of ['GET', 'DELETE']) {
    const f = fixture();
    assert.equal((await f.run({}, 'negative-test', method)).executionAttempted, false);
    assert.equal(f.requests.length, 0);
    assert.equal((await f.run(undefined, 'contract', method)).executionAttempted, true);
    assert.equal(f.requests.length, 1);
  }
});
