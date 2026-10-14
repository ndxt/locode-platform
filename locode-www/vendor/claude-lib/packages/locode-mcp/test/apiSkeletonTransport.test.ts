import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  LOCODE_API_SKELETON_TOOL_NAME,
  LOCODE_SKILL_READ_TOOL_NAME,
  LocodeArtifactService,
  LocodeBackendClient,
  artifactDiffDigest,
  createLocodeApiWriterSkeleton,
  executeLocodeArtifactTool,
  getLocodeCapabilityMetadata,
  resolveLocodeToolWireName,
} from '../src/index.js';
import { createLocodeMcpServer } from '../src/server.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { locodeToolSearchTerms } from '../src/locodeToolSearchTerms.js';
import { readLocodeApiWriterContext } from '../src/apiWriterContext.js';
import {
  createApiWriterPilotBackend,
  createApiWriterPilotWorkOrder,
} from '../../../test/fixtures/locode-api-writer-pilot.js';

const readySkills = () => ({
  list: () => [],
  read: () => 'isolated Skill fixture',
  readSkills: new Set(['locode', 'locode-api']),
});

function fixture(order = createApiWriterPilotWorkOrder()) {
  const backend = createApiWriterPilotBackend(order);
  const service = new LocodeArtifactService({
    applicationId: order.applicationId,
    client: backend.client,
    projectGeneration: order.generation,
  });
  // Disable optional connection telemetry only; all native scope reads use the real client.
  service.recordMcpHeartbeat = async () => {};
  service.recordMcpActivity = async () => undefined;
  return { order, backend, service };
}

async function runRuntime(
  tool: ReturnType<typeof createLocodeArtifactRuntimeTools>[number],
  input: unknown,
) {
  const iterator = tool.execute(input, {
    toolUseId: 'skeleton',
    agentId: 'test',
    services: {
      sessionId: 'test',
      workspace: new Proxy(
        {},
        {
          get: () => {
            throw new Error('Skeleton must not touch workspace');
          },
        },
      ),
    },
  } as never);
  let step = await iterator.next();
  while (!step.done) step = await iterator.next();
  return step.value;
}

test('actual SDK and Browser RuntimeTool share native checks, authoring result, exact schema and Skill gate', async () => {
  const { order, backend, service } = fixture();
  const provider = readySkills();
  provider.readSkills.clear();
  const forbiddenHostHook = () => {
    throw new Error('Readonly skeleton must not prepare or reconcile drafts');
  };
  const tool = createLocodeArtifactRuntimeTools(service, {
    skillProvider: provider,
    prepareArtifactStage: forbiddenHostHook,
    refreshWorkspace: forbiddenHostHook,
    reconcileCommittedArtifacts: forbiddenHostHook,
  }).find((item) => item.name === LOCODE_API_SKELETON_TOOL_NAME)!;
  const input = { applicationId: order.applicationId, work_order: order };
  const server = createLocodeMcpServer(service);
  const client = new Client({ name: 'api-skeleton-contract', version: '1' }, { capabilities: {} });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([client.connect(ct), server.connect(st)]);
  try {
    const advertised = (await client.listTools()).tools.find(
      (item) => item.name === LOCODE_API_SKELETON_TOOL_NAME,
    )!;
    assert.ok(advertised);
    assert.deepEqual(advertised.inputSchema, tool.inputSchema);
    assert.equal(
      resolveLocodeToolWireName(LOCODE_API_SKELETON_TOOL_NAME),
      LOCODE_API_SKELETON_TOOL_NAME,
    );
    assert.deepEqual(getLocodeCapabilityMetadata(tool.name)?.effects, {
      workspace: 'none',
      external: 'read',
      observationMode: 'always',
    });
    assert.ok(locodeToolSearchTerms(tool.name).includes('接口骨架'));
    const blockedBrowser = await runRuntime(tool, input);
    const blockedSdk = await client.callTool({ name: tool.name, arguments: input });
    assert.equal(blockedBrowser.isError, true);
    assert.equal(blockedSdk.isError, true);
    assert.equal((blockedBrowser.data as any).issues[0].code, 'LOCODE_SKILL_REQUIRED');
    assert.deepEqual(backend.requests, []);
    for (const name of ['locode', 'locode-api']) {
      provider.readSkills.add(name);
      const read = await client.callTool({
        name: resolveLocodeToolWireName(LOCODE_SKILL_READ_TOOL_NAME),
        arguments: { name },
      });
      assert.equal(read.isError, undefined);
    }
    const browserResult = await runRuntime(tool, input);
    const sdkResult = await client.callTool({ name: tool.name, arguments: input });
    assert.equal(browserResult.isError, undefined);
    assert.equal(sdkResult.isError, undefined);
    assert.deepEqual(
      (sdkResult.structuredContent as { result: unknown }).result,
      browserResult.data,
    );
    const expected = createLocodeApiWriterSkeleton(order);
    const result = browserResult.data as Awaited<
      ReturnType<LocodeArtifactService['createApiSkeleton']>
    >;
    assert.deepEqual(result.api, expected.api);
    assert.equal(result.skeletonDigest, await artifactDiffDigest(expected));
    assert.equal(result.workOrderHash, await artifactDiffDigest(order));
    const context = await readLocodeApiWriterContext(backend.client, order.applicationId, order);
    assert.equal(result.nativeContextHash, await artifactDiffDigest(context));
    assert.equal(result.authoringOnly, true);
    assert.equal(result.nativeSaved, false);
    assert.equal(result.businessLogic, 'pending');
    assert.equal(result.applicationId, order.applicationId);
    assert.equal(result.moduleId, order.moduleId);
    assert.equal(result.generation, order.generation);
    assert.deepEqual(result.target, order.target);
    assert.ok(backend.requests.every((request) => request.method === 'GET'));
    const previousReads = backend.requests.length;
    const wrongApp = await client.callTool({
      name: tool.name,
      arguments: { ...input, applicationId: 'foreign-app' },
    });
    assert.equal(wrongApp.isError, true);
    assert.equal(backend.requests.length, previousReads);
  } finally {
    await client.close();
    await server.close();
  }
});

test('edit work orders and malformed inputs reject before native reads', async () => {
  const { service, backend } = fixture();
  await assert.rejects(
    service.createApiSkeleton(createApiWriterPilotWorkOrder('edit')),
    /create work order/,
  );
  await assert.rejects(
    executeLocodeArtifactTool(
      service,
      LOCODE_API_SKELETON_TOOL_NAME,
      { work_order: {} },
      readySkills(),
    ),
    /LOCODE_TOOL_INPUT_INVALID/,
  );
  await assert.rejects(
    executeLocodeArtifactTool(
      service,
      LOCODE_API_SKELETON_TOOL_NAME,
      { work_order: createApiWriterPilotWorkOrder(), paths: ['foreign.api.json'] },
      readySkills(),
    ),
    /LOCODE_TOOL_INPUT_INVALID/,
  );
  assert.deepEqual(backend.requests, []);
});

for (const mutation of [
  {
    name: 'work-order foreign application',
    mutate: ({ order }: ReturnType<typeof fixture>) => {
      order.applicationId = 'foreign';
    },
    message: /scope mismatch/,
  },
  {
    name: 'native foreign application',
    mutate: ({ backend }: ReturnType<typeof fixture>) => {
      backend.application.applicationId = 'foreign';
    },
    message: /application, tenant or project generation/,
  },
  {
    name: 'native changed generation',
    mutate: ({ backend }: ReturnType<typeof fixture>) => {
      backend.application.generation = '8';
    },
    message: /generation changed/,
  },
  {
    name: 'native foreign module',
    mutate: ({ backend }: ReturnType<typeof fixture>) => {
      backend.modules[0]!.applicationId = 'foreign';
    },
    message: /module inventory/,
  },
  {
    name: 'missing actual module',
    mutate: ({ backend }: ReturnType<typeof fixture>) => {
      backend.modules.length = 0;
    },
    message: /actual business permission module/,
  },
  {
    name: 'manifest target now exists',
    mutate: ({ order, backend }: ReturnType<typeof fixture>) => {
      backend.nodes.push({
        id: 'collision',
        remoteId: order.target.fileId,
        type: 'file',
        fileType: 'api',
        name: order.target.name,
        parentId: null,
      });
    },
    message: /create target now exists/,
  },
  {
    name: 'native target exists outside manifest',
    mutate: ({ order, backend }: ReturnType<typeof fixture>) => {
      backend.drafts.set(order.target.fileId, {
        applicationId: order.applicationId,
        optApiId: order.target.fileId,
      });
    },
    message: /already exists/,
  },
]) {
  test(`skeleton rejects ${mutation.name} without a native write`, async () => {
    const current = fixture();
    mutation.mutate(current);
    await assert.rejects(current.service.createApiSkeleton(current.order), mutation.message);
    assert.ok(current.backend.requests.every((request) => request.method === 'GET'));
  });
}

function dependencyFixture() {
  const order = createApiWriterPilotWorkOrder();
  order.artifactDependencies = [
    {
      fileId: 'requirements',
      fileType: 'document',
      nodeRevision: '4',
      contentRevision: '5',
      pointers: ['/policy'],
      purpose: 'Reviewed quote rule',
    },
  ];
  const current = fixture(order);
  current.backend.nodes.push({
    id: 'source',
    type: 'file',
    remoteId: 'requirements',
    fileType: 'document',
    name: 'rules',
    parentId: null,
    nodeRevision: '4',
    contentRevision: '5',
  });
  current.backend.drafts.set('requirements', {
    docId: 'requirements',
    applicationId: order.applicationId,
    docContent: JSON.stringify({ policy: { minQuantity: 1 } }),
  });
  return current;
}

test('skeleton binds the selected native dependency content without exposing its complete source', async () => {
  const { order, backend, service } = dependencyFixture();
  const first = await service.createApiSkeleton(order);
  backend.drafts.set('requirements', {
    docId: 'requirements',
    applicationId: order.applicationId,
    docContent: JSON.stringify({ policy: { minQuantity: 2 } }),
  });
  const second = await service.createApiSkeleton(order);
  assert.notEqual(first.nativeContextHash, second.nativeContextHash);
  assert.equal(first.workOrderHash, second.workOrderHash);
  assert.equal(first.skeletonDigest, second.skeletonDigest);
  assert.equal(Object.hasOwn(first, 'artifacts'), false);
  assert.ok(
    backend.requests.every(
      (request) =>
        request.method === 'GET' ||
        (request.method === 'POST' && request.path.endsWith('/contents:batch')),
    ),
  );
});

test('changed native dependency version rejects before reading content or emitting a skeleton', async () => {
  const { order, backend, service } = dependencyFixture();
  backend.nodes[0]!.contentRevision = '6';
  await assert.rejects(service.createApiSkeleton(order), /identity or version changed/);
  assert.ok(backend.requests.every((request) => request.method === 'GET'));
});

test('native permission denial remains a denial through the public tool instead of an absence assumption', async () => {
  const requests: string[] = [];
  const client = new LocodeBackendClient({
    baseUrl: 'https://denied-native.invalid',
    fetchImpl: async (input) => {
      requests.push(String(input));
      return new Response(
        JSON.stringify({ code: 403, message: 'Native developer access denied' }),
        { status: 403 },
      );
    },
  });
  const service = new LocodeArtifactService({
    applicationId: 'pilot-app',
    projectGeneration: '7',
    client,
  });
  await assert.rejects(
    executeLocodeArtifactTool(
      service,
      LOCODE_API_SKELETON_TOOL_NAME,
      { work_order: createApiWriterPilotWorkOrder() },
      readySkills(),
    ),
    /denied/,
  );
  assert.ok(requests.length > 0);
  assert.ok(requests.every((url) => !url.includes('/dde/run/') && !url.includes('/commit')));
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
  const service = new LocodeArtifactService({
    applicationId: order.applicationId,
    projectGeneration: order.generation,
    client,
  });
  return { order, client, service, reads };
}

test('native HTTP200/business404 draft absence permits a create skeleton with both fresh scope reads', async () => {
  const { order, service, reads } = nativeDraftEnvelopeFixture(404);
  const skeleton = await service.createApiSkeleton(order);
  assert.equal(skeleton.api.id, order.target.fileId);
  assert.equal(skeleton.nativeSaved, false);
  assert.equal(skeleton.businessLogic, 'pending');
  assert.equal(reads.filter((path) => path.endsWith(`/draft/${order.target.fileId}`)).length, 2);
});

for (const code of [401, 403, 500]) {
  test(`native HTTP200/business${code} is rejected rather than treated as draft absence`, async () => {
    const { service } = nativeDraftEnvelopeFixture(code);
    await assert.rejects(
      service.createApiSkeleton(createApiWriterPilotWorkOrder()),
      (error: any) => {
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
