import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  LOCODE_API_SKELETON_TOOL_NAME,
  LOCODE_ARTIFACT_TOOLS,
  LocodeArtifactService,
  LocodeBackendClient,
  LocodeMultiApplicationRuntime,
  createLocodeApiWriterSkeleton,
  executeLocodeArtifactTool,
  getLocodeCapabilityMetadata,
} from '../src/index.js';
import { createLocodeMcpServer } from '../src/server.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { readLocodeApiWriterContext } from '../src/apiWriterContext.js';
import {
  createApiWriterPilotBackend,
  createApiWriterPilotWorkOrder,
} from '../../../test/fixtures/locode-api-writer-pilot.js';

function authoringInput() {
  const { moduleId, target, request, contract } = createApiWriterPilotWorkOrder();
  return { moduleId, target: { fileId: target.fileId, name: target.name }, request, contract };
}
function fixture() {
  const requests: string[] = [];
  const client = new LocodeBackendClient({
    baseUrl: 'https://native-unavailable.invalid',
    fetchImpl: async (url) => {
      requests.push(String(url));
      throw new Error('Pure authoring must not access native data');
    },
  });
  const service = new LocodeArtifactService({ applicationId: 'unused-host', client });
  service.recordMcpHeartbeat = async () => {};
  service.recordMcpActivity = async (input) => ({
    ...input,
    schemaVersion: 1,
    applicationId: 'unused-host',
    statusScope: 'test',
    source: { clientId: 'test', clientName: 'test', transport: 'stdio' },
  });
  return { service, requests };
}

test('pure authoring SDK and Browser tools use one narrow schema without native or workspace access', async () => {
  const { service, requests } = fixture();
  const forbidden = () => {
    throw new Error('Pure authoring must not access the host');
  };
  const tool = createLocodeArtifactRuntimeTools(service, {
    prepareArtifactStage: forbidden,
    refreshWorkspace: forbidden,
    reconcileCommittedArtifacts: forbidden,
  }).find((item) => item.name === LOCODE_API_SKELETON_TOOL_NAME)!;
  const input = authoringInput();
  input.contract.requestBody = {
    schema: { type: 'object', properties: { token: { type: 'string' } } },
  };
  const server = createLocodeMcpServer(service);
  const client = new Client({ name: 'api-skeleton-contract', version: '1' }, { capabilities: {} });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([client.connect(ct), server.connect(st)]);
  try {
    const advertised = (await client.listTools()).tools.find((item) => item.name === tool.name)!;
    assert.deepEqual(advertised.inputSchema, tool.inputSchema);
    assert.deepEqual(Object.keys(tool.inputSchema.properties!).sort(), [
      'contract',
      'moduleId',
      'request',
      'target',
    ]);
    assert.deepEqual(getLocodeCapabilityMetadata(tool.name)?.effects, {
      workspace: 'none',
      external: 'none',
      observationMode: 'always',
    });
    const iterator = tool.execute(input, {
      toolUseId: 'skeleton',
      services: { workspace: new Proxy({}, { get: forbidden }) },
    } as never);
    const browser = await iterator.next();
    assert.equal(browser.done, true);
    assert.equal(browser.value.isError, undefined);
    const sdk = await client.callTool({ name: tool.name, arguments: input });
    assert.equal(sdk.isError, undefined);
    const expected = createLocodeApiWriterSkeleton(input);
    assert.deepEqual(browser.value.data, expected);
    assert.deepEqual((sdk.structuredContent as { result: unknown }).result, expected);
    assert.deepEqual(requests, []);
  } finally {
    await client.close();
    await server.close();
  }
});

test('pure authoring multi-application runtime needs no application selection, generation or discovery', async () => {
  const requests: string[] = [];
  const runtime = new LocodeMultiApplicationRuntime({
    baseUrl: 'https://native-unavailable.invalid',
    fetchImpl: async (url) => {
      requests.push(String(url));
      throw new Error('No native access');
    },
  });
  const input = authoringInput();
  assert.deepEqual(
    await runtime.executeTool(LOCODE_API_SKELETON_TOOL_NAME, input),
    createLocodeApiWriterSkeleton(input),
  );
  await assert.rejects(
    runtime.executeTool(LOCODE_API_SKELETON_TOOL_NAME, { ...input, applicationId: 'foreign' }),
    /LOCODE_TOOL_INPUT_INVALID/,
  );
  assert.deepEqual(requests, []);
});

test('pure authoring rejects old execution envelopes and directs edits to existing node contracts', async () => {
  const { service, requests } = fixture();
  const input = authoringInput();
  const definition = LOCODE_ARTIFACT_TOOLS.find(
    (tool) => tool.name === LOCODE_API_SKELETON_TOOL_NAME,
  )!;
  assert.match(definition.description, /new API/);
  assert.match(definition.description, /edit/i);
  assert.ok(definition.description.includes('skill://locode-api/references/nodes/index.md'));
  for (const invalid of [
    { work_order: createApiWriterPilotWorkOrder() },
    { ...input, generation: '7' },
    { ...input, target: { ...input.target, mode: 'edit', base: { exists: true } } },
  ])
    await assert.rejects(
      executeLocodeArtifactTool(service, LOCODE_API_SKELETON_TOOL_NAME, invalid),
      /LOCODE_TOOL_INPUT_INVALID/,
    );
  assert.deepEqual(requests, []);
});

test('pure authoring requires actual canonical metadata instead of guessing contracts', async () => {
  const { service, requests } = fixture();
  const input = authoringInput();
  for (const contract of [
    {},
    { ...input.contract, responses: [{ statusCode: 200 }] },
    { ...input.contract, parameters: [{ name: 'field', in: 'query' }] },
  ])
    await assert.rejects(
      executeLocodeArtifactTool(service, LOCODE_API_SKELETON_TOOL_NAME, { ...input, contract }),
      /LOCODE_TOOL_INPUT_INVALID/,
    );
  assert.deepEqual(requests, []);
});

function nativeDraftEnvelopeFixture(code: number, mode: 'create' | 'edit' = 'create') {
  const order = createApiWriterPilotWorkOrder(mode);
  const backend = createApiWriterPilotBackend(order);
  const reads: string[] = [];
  const client = new LocodeBackendClient({
    baseUrl: 'https://native-envelope.invalid',
    fetchImpl: async (input, init) => {
      const path = new URL(String(input)).pathname.replace(/^\/locode2\/api/, '');
      assert.equal(init?.method, 'GET');
      reads.push(path);
      if (path === `/dde/info/draft/${order.target.fileId}`)
        return new Response(JSON.stringify({ code, message: 'Native draft read result' }), {
          status: 200,
        });
      return new Response(JSON.stringify({ code: 0, data: await backend.client.request(path) }));
    },
  });
  return { order, client, reads };
}

test('bound writer still checks draft absence with both fresh scope reads', async () => {
  const { order, client, reads } = nativeDraftEnvelopeFixture(404);
  await readLocodeApiWriterContext(client, order.applicationId, order);
  assert.equal(reads.filter((path) => path.endsWith(`/draft/${order.target.fileId}`)).length, 2);
});

for (const code of [401, 403, 500]) {
  test(`native HTTP200/business${code} is rejected rather than treated as draft absence`, async () => {
    const { order, client } = nativeDraftEnvelopeFixture(code);
    await assert.rejects(
      readLocodeApiWriterContext(client, order.applicationId, order),
      (error: unknown) => {
        assert.ok(
          error && typeof error === 'object' && 'businessCode' in error && 'failureKind' in error,
        );
        assert.equal(error.businessCode, code);
        assert.equal(error.failureKind, 'business');
        return true;
      },
    );
  });
}

test('native HTTP200/business404 cannot replace a bound existing edit target', async () => {
  const { order, client } = nativeDraftEnvelopeFixture(404, 'edit');
  await assert.rejects(
    readLocodeApiWriterContext(client, order.applicationId, order),
    /native API edit target identity or module/,
  );
});
