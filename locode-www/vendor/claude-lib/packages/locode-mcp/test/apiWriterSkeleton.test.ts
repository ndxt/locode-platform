import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGateway } from '@shenbi/schema';
import { createLocodeApiWriterSkeleton } from '../src/apiWriterSkeleton.js';
import { parseLocodeApiAuthoringInput } from '../src/apiWriterWorkOrder.js';
import { createApiWriterPilotWorkOrder } from '../../../test/fixtures/locode-api-writer-pilot.js';

function authoringInput() {
  const { moduleId, target, request, contract } = createApiWriterPilotWorkOrder();
  return { moduleId, target: { fileId: target.fileId, name: target.name }, request, contract };
}

test('API skeleton binds reviewed identity, route and complete canonical contracts while leaving business work pending', () => {
  const order = authoringInput();
  order.contract.parameters.push({
    paramName: 'currency',
    paramIn: 'query',
    type: 'string',
    enum: ['CNY'],
    required: false,
  });
  const result = createLocodeApiWriterSkeleton(order);
  assert.deepEqual(result.api.meta, {
    moduleId: order.moduleId,
    taskType: 'P',
    routeUrl: order.request.path,
    requestBodyType: 'obj',
  });
  assert.equal(result.api.id, order.target.fileId);
  assert.equal(result.api.name, order.target.name);
  assert.equal(result.api.type, 'api-gateway');
  assert.deepEqual(result.api.extProps, {
    params: order.contract.parameters,
    requestBody: order.contract.requestBody,
    responses: order.contract.responses,
    'x-agent': { execution: { effect: 'read' } },
  });
  assert.equal(result.authoringOnly, true);
  assert.equal(result.nativeSaved, false);
  assert.equal(result.businessLogic, 'pending');
  assert.deepEqual(
    result.api.nodes.map((node) => (node as { kind: string }).kind),
    ['start', 'end'],
  );
  assert.deepEqual(result.api.edges, []);
  assert.deepEqual((result.api.nodes[1] as { config: unknown }).config, {});
  assert.ok(validateGateway(result.api).some((issue) => issue.code === 'gateway.nodeUnreachable'));
});

test('API skeleton maps all current request methods without inferring execution effect from HTTP method', () => {
  for (const [method, taskType] of [
    ['GET', 'G'],
    ['POST', 'P'],
    ['PUT', 'U'],
    ['DELETE', 'D'],
  ] as const) {
    const order = authoringInput();
    order.request.method = method;
    order.contract.effect = method === 'GET' ? 'write' : 'read';
    const result = createLocodeApiWriterSkeleton(order);
    assert.equal(result.api.meta?.taskType, taskType);
    assert.deepEqual((result.api.extProps?.['x-agent'] as { execution: unknown }).execution, {
      effect: order.contract.effect,
    });
    assert.deepEqual((result.api.nodes[0] as { config: unknown }).config, {
      httpMethod: method,
      path: order.request.path,
    });
  }
});

test('API skeleton uses the supported object body root and leaves array or unresolved roots pending', () => {
  const order = authoringInput();
  order.contract.requestBody = {
    required: true,
    schema: { type: 'array', items: { type: 'object' } },
  };
  const arrayBody = createLocodeApiWriterSkeleton(order);
  assert.equal(Object.hasOwn(arrayBody.api.meta!, 'requestBodyType'), false);
  assert.ok(arrayBody.pendingFields.includes('requestBodyRoot'));
  assert.deepEqual(arrayBody.api.extProps?.requestBody, order.contract.requestBody);
  order.contract.requestBody = {
    required: true,
    schema: { oneOf: [{ type: 'object' }, { type: 'array' }] },
  };
  const unresolved = createLocodeApiWriterSkeleton(order);
  assert.equal(Object.hasOwn(unresolved.api.meta!, 'requestBodyType'), false);
  assert.ok(unresolved.pendingFields.includes('requestBodyRoot'));
  assert.deepEqual(unresolved.api.extProps?.requestBody, order.contract.requestBody);
  delete order.contract.requestBody;
  order.request.method = 'GET';
  const absent = createLocodeApiWriterSkeleton(order);
  assert.equal(Object.hasOwn(absent.api.extProps!, 'requestBody'), false);
  assert.equal(Object.hasOwn(absent.api.meta!, 'requestBodyType'), false);
  assert.equal(absent.pendingFields.includes('requestBodyRoot'), false);
});

test('API skeleton does not mutate the authoring input or share descriptor/graph references across calls', () => {
  const order = authoringInput();
  const original = structuredClone(order);
  const first = createLocodeApiWriterSkeleton(order);
  (first.api.extProps?.requestBody as { schema: { properties: unknown } }).schema.properties = {};
  (first.api.extProps?.responses as unknown[]).length = 0;
  first.api.nodes.length = 0;
  assert.deepEqual(order, original);
  assert.deepEqual(
    createLocodeApiWriterSkeleton(order).api.extProps?.requestBody,
    original.contract.requestBody,
  );
  assert.equal(createLocodeApiWriterSkeleton(order).api.nodes.length, 2);
});

test('API authoring input rejects edit fields and malformed output declarations', () => {
  const order = authoringInput();
  for (const invalid of [
    { ...order, moduleId: '' },
    { ...order, target: { ...order.target, mode: 'edit', base: { exists: true } } },
    { ...order, nodeKinds: ['start', 'script'] },
    { ...order, request: { ...order.request, method: 'PATCH' } },
    { ...order, request: { ...order.request, path: '/route?value=1' } },
  ]) {
    assert.throws(() => parseLocodeApiAuthoringInput(invalid));
  }
});

test('API authoring inputs reject an ID that native storage cannot save', () => {
  const order = authoringInput();
  order.target.fileId = 'R05_mini_g4_1025_full_paged_merge';
  assert.throws(() => parseLocodeApiAuthoringInput(order), /32/);
  assert.equal(order.target.fileId.length, 33);
  order.target.fileId = 'a'.repeat(32);
  assert.equal(createLocodeApiWriterSkeleton(order).api.id, order.target.fileId);
});
