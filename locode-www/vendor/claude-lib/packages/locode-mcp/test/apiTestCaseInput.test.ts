import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactToolWithActivity } from '../src/toolHandlers.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { createLocodeMcpServer } from '../src/server.js';
import { LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME as toolName } from '../src/toolDefinitions.js';
import {
  validateLocodeToolInput,
  LocodeToolInputValidationError,
} from '../src/toolInputValidation.js';

const wrap = (content: unknown) => ({
  fileId: 'fixture-api',
  cases: [{ name: 'fixture', content }],
});
const invalid: Array<[unknown, RegExp]> = [
  [wrap({ method: 'GET' }), /kind/],
  [wrap({ kind: 'api', request: { secret: 'sensitive-value' } }), /unsupported field "request"/],
  [wrap({ kind: 'api', query: 'sensitive-value' }), /query.*object/],
  [
    wrap({ kind: 'api', assertions: [{ target: '$.code', operator: 'eq', expected: 0 }] }),
    /operator/,
  ],
  [wrap({ kind: 'api', assertions: [{ target: '$.code', operator: 'equals' }] }), /expected/],
  [wrap({ kind: 'api', steps: [null] }), /steps\/0.*object/],
  [wrap({ kind: 'api', cleanupSteps: [{ method: 'DELETE' }] }), /cleanupSteps\/0.*path/],
  [wrap({ kind: 'api', executionMode: 'published' }), /executionMode/],
  [wrap({ kind: 'api-static', checks: ['not-a-check'] }), /checks\/0/],
  [wrap({ kind: 'api-static', query: {} }), /unsupported field "query"/],
  [
    { fileId: 'fixture-api', cases: [null, { name: 'fixture', content: { kind: 'api-static' } }] },
    /cases\/0/,
  ],
];

test('API test input rejects malformed content before activity and backend IO', async () => {
  let readsOrWrites = 0;
  const service = new LocodeArtifactService({
    projectGeneration: '7',
    applicationId: 'fixture-app',
    fetchImpl: async () => {
      readsOrWrites++;
      throw new Error('Unexpected IO');
    },
  });
  for (const [input, expected] of invalid) {
    for (const run of [
      () => service.saveApiTestCases(input as never),
      () => executeLocodeArtifactToolWithActivity(service, toolName, input),
    ]) {
      await assert.rejects(run, (error: unknown) => {
        assert.ok(error instanceof LocodeToolInputValidationError);
        assert.match(error.message, expected);
        assert.equal(JSON.stringify(error).includes('sensitive-value'), false);
        return true;
      });
    }
  }
  assert.equal(readsOrWrites, 0);
});

test('API test input preserves actual request/step/assertion values without coercion', () => {
  const input = wrap({
    kind: 'api',
    executionMode: 'remoteDebug',
    method: 'POST',
    path: '/fixture',
    body: { label: 'AI_TEST_fixture' },
    query: {},
    params: {},
    headers: {},
    requestSchema: { required: ['label'], fieldTypes: { label: 'string' } },
    expected: { status: 200, response: null, template: 'standardMutation' },
    assertions: [
      { target: '$.code', operator: 'equals', expected: 0 },
      { target: '$.data', operator: 'exists' },
    ],
    steps: [{ method: 'GET', path: '/before', capture: { beforeId: '$.data.id' } }],
    cleanupSteps: [{ method: 'DELETE', path: '/fixture', query: { id: '{{createdId}}' } }],
  });
  assert.equal(validateLocodeToolInput(toolName, input), input);
  assert.doesNotThrow(() =>
    validateLocodeToolInput(
      toolName,
      wrap({ kind: 'api-static', validatorVersion: 1, checks: ['graph', 'ports'] }),
    ),
  );
  assert.doesNotThrow(() =>
    validateLocodeToolInput(
      toolName,
      wrap({
        kind: 'api',
        executionMode: 'sandbox',
        sandbox: { seedData: [{ id: 1 }], idField: 'id', mockStatus: 200, mockResponse: [] },
      }),
    ),
  );
});

test('embedded input failure does not echo case payload or call save', async () => {
  let calls = 0;
  const service = {
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    applicationId: 'fixture-app',
    saveApiTestCases: async () => {
      calls++;
    },
  };
  const tool = createLocodeArtifactRuntimeTools(service as never).find(
    (entry) => entry.name === toolName,
  )!;
  const iterator = tool.execute(invalid[1]![0], {
    services: {
      abortSignal: new AbortController().signal,
      sessionId: 'fixture',
      permissionChannel: {
        async *request() {
          return { behavior: 'allow' };
        },
      },
    },
  } as never);
  let step = await iterator.next();
  while (!step.done) step = await iterator.next();
  assert.equal(step.value.isError, true);
  assert.match(step.value.content, /unsupported field "request"/);
  assert.equal(JSON.stringify(step.value).includes('sensitive-value'), false);
  assert.equal(calls, 0);
});

test('stdio advertises and validates the same detailed content schema before IO', async () => {
  let calls = 0;
  const service = {
    withRequestSignal(signal: AbortSignal) {
      signal.throwIfAborted();
      return this;
    },
    applicationId: 'fixture-app',
    recordMcpHeartbeat: async () => undefined,
    recordMcpActivity: async () => {
      calls++;
    },
    saveApiTestCases: async () => {
      calls++;
    },
  };
  const server = createLocodeMcpServer(service as never);
  const client = new Client({ name: 'fixture', version: '1' }, { capabilities: {} });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  try {
    const tools = await client.listTools();
    const schema = tools.tools.find(
      (entry) => entry.name === 'test_save_api_test_cases',
    )!.inputSchema;
    assert.ok(schema.$defs);
    calls = 0;
    const response = await client.callTool({
      name: 'test_save_api_test_cases',
      arguments: invalid[1]![0] as Record<string, unknown>,
    });
    assert.equal(response.isError, true);
    assert.match(JSON.stringify(response), /unsupported field \\"request\\"/);
    assert.equal(JSON.stringify(response).includes('sensitive-value'), false);
    assert.equal(calls, 0);
  } finally {
    await client.close();
    await server.close();
  }
});
