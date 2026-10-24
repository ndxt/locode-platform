import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { assessApi } from './assess-api.mjs';
import { createApiWriterPilotWorkOrder } from '../fixtures/locode-api-writer-pilot.js';

function document(scriptText: string) {
  const order = createApiWriterPilotWorkOrder();
  return {
    id: order.target.fileId,
    name: order.target.name,
    type: 'api-gateway',
    extProps: {
      params: structuredClone(order.contract.parameters),
      requestBody: structuredClone(order.contract.requestBody),
      responses: structuredClone(order.contract.responses),
      'x-agent': { execution: { effect: order.contract.effect } },
    },
    meta: {
      moduleId: order.moduleId,
      taskType: 'P',
      requestBodyType: 'obj',
      routeUrl: order.request.path,
    },
    nodes: [
      {
        id: 'start',
        kind: 'start',
        label: 'Start',
        position: { x: 0, y: 0 },
        config: { httpMethod: order.request.method, path: order.request.path },
      },
      {
        id: 'calc',
        kind: 'script',
        label: 'Calculation',
        position: { x: 100, y: 0 },
        config: { scriptText },
      },
      {
        id: 'end',
        kind: 'end',
        label: 'End',
        position: { x: 200, y: 0 },
        config: {
          resultType: 'data',
          returnData: { __type__: 'variable', value: 'calc' },
        },
      },
    ],
    edges: [
      {
        id: 'start-calc',
        source: 'start',
        target: 'calc',
        sourceHandle: 'request',
        targetHandle: 'input',
      },
      {
        id: 'calc-end',
        source: 'calc',
        target: 'end',
        sourceHandle: 'output',
        targetHandle: 'result',
      },
    ],
  };
}
test('host access, constructor and asynchronous payloads remain inert while all planned cases are unavailable', () => {
  for (const source of [
    'function runOpt(b) { return process.env; }',
    'function runOpt(b) { return require("node:fs"); }',
    'function runOpt(b) { return b.getDataSet.constructor("return process")(); }',
    'async function runOpt(b) { await fetch("http://127.0.0.1/"); return {}; }',
    'function runOpt(b) { return missingFunction(); }',
    'function runOpt(b) { while (true) {} }',
    'function runOpt(b) { throw new TypeError("items invalid"); }',
  ]) {
    const result = assessApi(document(source), createApiWriterPilotWorkOrder(), { ok: true });
    assert.equal(result.semanticCases.length, 18);
    assert.ok(
      result.semanticCases.every((item) => item.status === 'unavailable' && item.passed === null),
    );
    assert.deepEqual(result.semanticEvaluation, {
      status: 'unavailable',
      executedCases: 0,
      plannedCases: 18,
    });
    assert.equal(result.allSemanticCasesPassed, null);
    assert.equal(result.nativeRuntimeVerified, false);
  }
});

test('assessment validates JSON source as data without compiling or executing it', (context) => {
  function forbidden() {
    assert.fail('Generated source entered an executable Node primitive');
  }
  const primitives = [
    context.mock.method(globalThis, 'eval', forbidden),
    context.mock.method(globalThis, 'Function', forbidden),
    context.mock.method(vm, 'runInNewContext', forbidden),
    context.mock.method(vm, 'runInContext', forbidden),
    context.mock.method(vm, 'runInThisContext', forbidden),
    context.mock.method(vm, 'compileFunction', forbidden),
    context.mock.method(vm, 'Script', forbidden),
  ];
  // Real persisted JSON has strings, not getters. Required-field checks may read them.
  // The first payload throws if executed; the second fails if compiled as JavaScript.
  for (const source of [
    'throw new Error("generated payload executed"); function runOpt() { throw new Error("called"); }',
    'function runOpt( { invalid JavaScript',
  ]) {
    const artifact = JSON.parse(JSON.stringify(document(source)));
    const result = assessApi(artifact, createApiWriterPilotWorkOrder(), { ok: true });
    assert.equal(result.exactSingleChain, true);
    assert.equal(result.identityMatches, true);
    assert.equal(result.requestMatches, true);
    assert.equal(result.nativeContractMatches, true);
    assert.equal(result.semanticEvaluation.executedCases, 0);
  }
  // Counts catch even an attempted execution whose exception is swallowed by the grader.
  for (const primitive of primitives) assert.equal(primitive.mock.callCount(), 0);
});

test('native contract assessment uses nonempty canonical params and rejects aliases or contract loss without repair', () => {
  const order = createApiWriterPilotWorkOrder();
  order.contract.parameters = [
    { paramName: 'currency', paramIn: 'query', type: 'string', required: true },
  ];
  const api = document('not executable');
  api.extProps.params = structuredClone(order.contract.parameters);
  assert.equal(assessApi(api, order, { ok: true }).nativeContractMatches, true);
  const before = JSON.stringify(api);
  const alias = structuredClone(api);
  Reflect.set(alias.extProps, 'parameters', alias.extProps.params);
  Reflect.deleteProperty(alias.extProps, 'params');
  const aliasBefore = JSON.stringify(alias);
  const aliasResult = assessApi(alias, order, { ok: true });
  assert.equal(aliasResult.nativeContractMatches, false);
  assert.match(aliasResult.nativeContractDiagnostic!, /extProps\.params/);
  assert.equal(JSON.stringify(alias), aliasBefore);
  const both = structuredClone(api);
  Reflect.set(both.extProps, 'parameters', both.extProps.params);
  assert.equal(assessApi(both, order, { ok: true }).nativeContractMatches, false);
  for (const key of ['params', 'requestBody', 'responses', 'x-agent']) {
    const missing = structuredClone(api);
    Reflect.deleteProperty(missing.extProps, key);
    assert.equal(assessApi(missing, order, { ok: true }).nativeContractMatches, false);
  }
  const openApi = structuredClone(api);
  openApi.extProps.params = [{ name: 'currency', in: 'query', schema: { type: 'string' } }];
  const openApiOrder = structuredClone(order);
  openApiOrder.contract.parameters = structuredClone(openApi.extProps.params);
  assert.equal(assessApi(openApi, openApiOrder, { ok: true }).nativeContractMatches, false);
  assert.equal(JSON.stringify(api), before);
  assert.equal(assessApi(api, order, { ok: true }).nativeRuntimeVerified, false);
});
test('unreachable scripts and persisted aliases cannot be normalized into semantic success', () => {
  const artifact = document('function runOpt(b) { throw new Error("Invalid items"); }');
  artifact.edges = [];
  const disconnected = assessApi(artifact, createApiWriterPilotWorkOrder(), {
    ok: true,
  });
  assert.equal(disconnected.exactSingleChain, false);
  assert.ok(disconnected.semanticCases.every((item) => item.status === 'unavailable'));
  const alias = document('function runOpt(b) { return {}; }');
  const script = alias.nodes[1];
  assert.ok(script);
  Reflect.set(script, 'nodeType', script.kind);
  Reflect.deleteProperty(script, 'kind');
  assert.equal(
    assessApi(alias, createApiWriterPilotWorkOrder(), { ok: true }).persistedEditorShape,
    false,
  );
});
test('apparent business rejection strings do not become runtime or requirement evidence', () => {
  const result = assessApi(
    document('function runOpt(b) { throw new Error("Invalid quote request: items required"); }'),
    createApiWriterPilotWorkOrder(),
    { ok: true },
  );
  assert.equal(result.semanticCases.find((item) => item.id === 'empty')?.passed, null);
  assert.equal(result.semanticCases.find((item) => item.id === 'normal')?.passed, null);
  assert.equal(result.identityMatches, true);
  assert.equal(result.allSemanticCasesPassed, null);
  assert.deepEqual(result.requirementReview, {
    status: 'pending-manual-review',
    runtimeVerified: false,
  });
});
