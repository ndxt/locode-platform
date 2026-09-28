import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeBackendClient, LocodeBackendError } from '../src/client.js';
import { LocodeGatewayRuntimeService } from '../src/gatewayRuntimeService.js';

for (const scenario of [
  {
    name: 'created envelope',
    status: 201,
    payload: { code: 0, data: { id: 'new-id' } },
    businessCode: 0,
  },
  { name: 'unwrapped object', status: 200, payload: { items: [] } },
  { name: 'array', status: 200, payload: [1, 2] },
  { name: 'empty response', status: 204, payload: undefined },
  {
    name: 'HTTP rejection',
    status: 403,
    payload: { code: 701, message: 'Denied' },
    businessCode: 701,
    failureKind: 'http',
  },
  {
    name: 'business rejection over HTTP 200',
    status: 200,
    payload: { code: 701, message: 'Invalid' },
    businessCode: 701,
    failureKind: 'business',
  },
  {
    name: 'invalid envelope code',
    status: 200,
    payload: { code: 'invalid' },
    failureKind: 'protocol',
  },
  {
    name: 'inner data code is not an envelope',
    status: 200,
    payload: { code: 0, data: { code: 701 } },
    businessCode: 0,
  },
]) {
  test(`gateway preserves ${scenario.name} without replay or invented wrapper`, async () => {
    let calls = 0;
    const client = new LocodeBackendClient({
      fetchImpl: async () => {
        calls++;
        return scenario.payload === undefined
          ? new Response(null, { status: scenario.status })
          : Response.json(scenario.payload, { status: scenario.status });
      },
    });
    const result = await new LocodeGatewayRuntimeService(client).run({
      fileId: 'api',
      method: 'GET',
    });
    assert.equal(calls, 1);
    assert.equal(result.executionAttempted, true);
    assert.equal(result.status, scenario.status);
    assert.equal(result.businessCode, scenario.businessCode);
    assert.equal(result.failureKind, scenario.failureKind);
    assert.equal(Boolean(result.error), Boolean(scenario.failureKind));
    assert.deepEqual(result.data, scenario.payload);
  });
}

test('lost response is uncertain transport, not an invented HTTP 500, with no replay', async () => {
  let calls = 0;
  const client = new LocodeBackendClient({
    fetchImpl: async () => {
      calls++;
      throw new Error('Response lost');
    },
  });
  const result = await new LocodeGatewayRuntimeService(client).run({
    fileId: 'api',
    method: 'DELETE',
  });
  assert.equal(calls, 1);
  assert.equal(result.executionAttempted, true);
  assert.equal(result.status, null);
  assert.equal(result.failureKind, 'transport');
  assert.equal(result.failurePhase, 'execution');
  assert.equal(result.businessCode, undefined);
});

test('backend client exposes actual status while ordinary metadata reads unwrap exactly once', async () => {
  let calls = 0;
  const payload = { code: 0, data: { code: 701, name: 'a business record' } };
  const client = new LocodeBackendClient({
    fetchImpl: async () => {
      calls++;
      return Response.json(payload, { status: 201 });
    },
  });
  assert.deepEqual(await client.request('/fixture'), payload.data);
  const response = await client.requestWithResponse('/fixture');
  assert.equal(calls, 2);
  assert.deepEqual(response, { status: 201, businessCode: 0, data: payload.data, payload });
});

test('business error has separate HTTP and business codes without the obsolete status alias', async () => {
  const client = new LocodeBackendClient({ fetchImpl: async () => Response.json({ code: 409 }) });
  await assert.rejects(client.request('/fixture'), (error: unknown) => {
    assert.ok(error instanceof LocodeBackendError);
    assert.equal(error.httpStatus, 200);
    assert.equal(error.businessCode, 409);
    assert.equal(error.failureKind, 'business');
    assert.equal('status' in error, false);
    return true;
  });
});
