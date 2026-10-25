import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { createLocodeMcpServer } from '../src/server.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { LOCODE_GATEWAY_RUN_TOOL_NAME } from '../src/toolDefinitions.js';
import type { LocodeGatewayRunInput, LocodeGatewayRunResult } from '../src/types.js';
import { LocodeBackendClient } from '../src/client.js';
import { LocodeGatewayRuntimeService } from '../src/gatewayRuntimeService.js';

const applicationId = 'developer-app';
const nativeId = 'native-api';

function fixture(
  options: {
    lostExecutionResponse?: boolean;
    lostDefinitionResponse?: boolean;
    draftTaskType?: string;
    publishedTaskType?: string;
    definitionStatus?: number;
    definitionId?: string;
    definitionPayload?: unknown;
    executionCode?: number;
    executionStatus?: number;
  } = {},
) {
  const requests: Array<{
    path: string;
    method: string;
    query: string;
    body: unknown;
    authorization: string | null;
    applicationScope: string | null;
  }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    const headers = new Headers(init?.headers);
    requests.push({
      path,
      method: init?.method ?? 'GET',
      query: new URL(String(url)).searchParams.toString(),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      authorization: headers.get('Authorization'),
      applicationScope: headers.get('X-Locode-Application-Id'),
    });
    const json = (data: unknown) => Response.json({ code: 0, data });
    if (/\/dde\/info\/(?:draft|published)\/native-api$/.test(path)) {
      if (options.lostDefinitionResponse) throw new Error('Definition connection lost');
      if (Object.hasOwn(options, 'definitionPayload')) return json(options.definitionPayload);
      if (options.definitionStatus)
        return Response.json(
          { code: options.definitionStatus, message: 'Selected definition unavailable' },
          { status: options.definitionStatus },
        );
      return json({
        optApiId: options.definitionId ?? nativeId,
        applicationId,
        taskType: path.includes('/draft/')
          ? (options.draftTaskType ?? 'P')
          : (options.publishedTaskType ?? 'G'),
      });
    }
    if (path.endsWith(`/app/workspace/${applicationId}/snapshot`))
      return json({
        mode: 'v2',
        generation: '7',
        revision: '41',
        fileTree: {
          version: 1,
          applicationId,
          nodes: [
            {
              id: 'workspace-node',
              remoteId: nativeId,
              type: 'file',
              fileType: 'api',
              name: 'Reviewed API.api.json',
              parentId: null,
            },
          ],
          tombstones: [],
        },
      });
    if (/\/dde\/(?:run|runDraft)\/native-api$/.test(path)) {
      if (options.lostExecutionResponse) throw new Error('Native write response lost');
      if (options.executionCode)
        return Response.json(
          { code: options.executionCode, message: 'Native execution rejected', data: null },
          { status: options.executionStatus ?? 200 },
        );
      return json({ source: path.includes('/runDraft/') ? 'draft' : 'published', accepted: true });
    }
    // No tenant business catalog, public API doc, or fallback endpoint is enabled in this fixture.
    return Response.json(
      { code: 403, message: 'Endpoint outside developer fixture scope' },
      { status: 403 },
    );
  };
  const configuration = {
    applicationId,
    baseUrl: 'https://developer.fixture',
    apiPrefix: '/apis',
    auth: { kind: 'bearer' as const, token: 'loc_pat_fixture_only' },
    fetchImpl,
  };
  return {
    requests,
    service: new LocodeArtifactService(configuration),
    gateway: new LocodeGatewayRuntimeService(new LocodeBackendClient(configuration), applicationId),
  };
}

for (const transport of ['embedded', 'stdio'] as const) {
  test(`${transport} defaults to draft and derives POST from the selected native definition`, async () => {
    const f = fixture();
    const body = { rows: [{ quantity: 1 }] };
    const result = await execute(transport, f.service, { fileId: 'workspace-node', body });
    assert.equal(result.mode, 'draft');
    assert.equal(result.method, 'POST');
    assert.equal(result.executionAttempted, true);
    assert.deepEqual(result.data, { code: 0, data: { source: 'draft', accepted: true } });
    assert.deepEqual(
      f.requests
        .filter((r) => r.path.includes('/dde/'))
        .map(({ path, method, body }) => ({ path, method, body })),
      [
        { path: `/apis/dde/info/draft/${nativeId}`, method: 'GET', body: undefined },
        { path: `/apis/dde/runDraft/${nativeId}`, method: 'POST', body },
      ],
    );
  });
}

test('published inference reads only the published definition and preserves query', async () => {
  const f = fixture({ draftTaskType: 'P', publishedTaskType: 'G' });
  const result = await f.gateway.run({ fileId: nativeId, mode: 'published', query: { id: 'one' } });
  assert.equal(result.method, 'GET');
  assert.equal(result.mode, 'published');
  assert.equal(f.requests[1]?.query, 'id=one');
  assert.deepEqual(
    f.requests.map(({ path }) => path),
    [`/apis/dde/info/published/${nativeId}`, `/apis/dde/run/${nativeId}`],
  );
});

for (const [taskType, method] of [
  ['G', 'GET'],
  ['D', 'DELETE'],
] as const) {
  test(`inferred ${method} uses query and does not silently send or discard body`, async () => {
    const f = fixture({ draftTaskType: taskType });
    const success = await f.gateway.run({ fileId: nativeId, query: { id: 'one' } });
    assert.equal(success.method, method);
    assert.equal(f.requests[1]?.method, method);
    assert.equal(f.requests[1]?.query, 'id=one');
    assert.equal(f.requests[1]?.body, undefined);
    const wrongLocation = await f.gateway.run({ fileId: nativeId, body: { id: 'one' } });
    assert.equal(wrongLocation.executionAttempted, false);
    assert.equal(wrongLocation.failurePhase, 'input-validation');
    assert.equal(wrongLocation.method, method);
    assert.equal(f.requests.length, 3); // The second call reads its target but never executes it.
  });
}

for (const status of [403, 404]) {
  test(`definition ${status} leaves execution unattempted and never switches versions`, async () => {
    const f = fixture({ definitionStatus: status });
    const result = await f.gateway.run({ fileId: nativeId, mode: 'published' });
    assert.equal(result.executionAttempted, false);
    assert.equal(result.failurePhase, 'contract-read');
    assert.equal(result.status, null);
    assert.equal(result.method, null);
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0]?.path, `/apis/dde/info/published/${nativeId}`);
  });
}

test('a mismatched native definition cannot select a method or execute', async () => {
  const f = fixture({ definitionId: 'another-api' });
  const result = await f.gateway.run({ fileId: nativeId });
  assert.equal(result.executionAttempted, false);
  assert.equal(result.method, null);
  assert.equal(result.failureKind, 'protocol');
  assert.match(String(result.error), /identity or application differs/);
  assert.equal(f.requests.length, 1);
});

for (const definitionPayload of [null, {}, []]) {
  test(`missing native definition ${JSON.stringify(definitionPayload)} is unavailable, not a mismatched identity`, async () => {
    const f = fixture({ definitionPayload });
    const result = await f.gateway.run({ fileId: nativeId });
    assert.equal(result.executionAttempted, false);
    assert.equal(result.method, null);
    assert.equal(result.status, null);
    assert.equal(result.failurePhase, 'contract-read');
    assert.equal(result.failureKind, 'protocol');
    assert.match(String(result.error), /definition is unavailable/);
    assert.equal(f.requests.length, 1);
  });
}

test('a lost definition read is a transport failure without attempted execution', async () => {
  const f = fixture({ lostDefinitionResponse: true });
  const result = await f.gateway.run({ fileId: nativeId });
  assert.equal(result.executionAttempted, false);
  assert.equal(result.failurePhase, 'contract-read');
  assert.equal(result.failureKind, 'transport');
  assert.equal(result.status, null);
  assert.equal(f.requests.length, 1);
});

test('native PUT inference preserves the object body and query', async () => {
  const f = fixture({ draftTaskType: 'U' });
  const body = { rows: [{ quantity: 2 }] };
  const result = await f.gateway.run({ fileId: nativeId, query: { id: 'one' }, body });
  assert.equal(result.method, 'PUT');
  assert.equal(f.requests[1]?.method, 'PUT');
  assert.equal(f.requests[1]?.query, 'id=one');
  assert.deepEqual(f.requests[1]?.body, body);
});

for (const taskType of ['S', 'T', 'M', 'unknown']) {
  test(`${taskType} has no inferred GET but retains explicit native execution intent`, async () => {
    const f = fixture({ draftTaskType: taskType });
    const unresolved = await f.gateway.run({ fileId: nativeId });
    assert.equal(unresolved.executionAttempted, false);
    assert.equal(unresolved.method, null);
    assert.equal(f.requests.length, 1);
    const explicit = await f.gateway.run({ fileId: nativeId, method: 'POST', body: {} });
    assert.equal(explicit.executionAttempted, true);
    assert.equal(explicit.mode, 'draft');
    assert.equal(f.requests.length, 2);
    assert.equal(f.requests[1]?.path, `/apis/dde/runDraft/${nativeId}`);
  });
}

test('explicit method conflict remains a native 405 without a new definition permission', async () => {
  const f = fixture({ definitionStatus: 403, executionCode: 405, executionStatus: 405 });
  const result = await f.gateway.run({ fileId: nativeId, method: 'GET' });
  assert.equal(result.executionAttempted, true);
  assert.equal(result.status, 405);
  assert.equal(result.businessCode, 405);
  assert.equal(result.failurePhase, 'execution');
  assert.deepEqual(result.data, { code: 405, message: 'Native execution rejected', data: null });
  assert.equal(f.requests.length, 1);
  assert.equal(f.requests[0]?.path, `/apis/dde/runDraft/${nativeId}`);
});

test('explicit draft PATCH is left to the native route instead of a local special case', async () => {
  const f = fixture({ executionCode: 405, executionStatus: 405 });
  const result = await f.gateway.run({ fileId: nativeId, method: 'PATCH', body: {} });
  assert.equal(result.executionAttempted, true);
  assert.equal(result.status, 405);
  assert.equal(f.requests.length, 1);
  assert.equal(f.requests[0]?.method, 'PATCH');
});

test('inferred execution preserves a native HTTP 200 business 614 response body', async () => {
  const f = fixture({ executionCode: 614 });
  const result = await f.gateway.run({ fileId: nativeId, body: {} });
  assert.equal(result.executionAttempted, true);
  assert.equal(result.status, 200);
  assert.equal(result.businessCode, 614);
  assert.equal(result.failurePhase, 'execution');
  assert.deepEqual(result.data, { code: 614, message: 'Native execution rejected', data: null });
  assert.equal(f.requests.length, 2);
});

async function execute(
  transport: 'embedded' | 'stdio',
  service: LocodeArtifactService,
  input: LocodeGatewayRunInput,
): Promise<LocodeGatewayRunResult> {
  if (transport === 'embedded') {
    const tool = createLocodeArtifactRuntimeTools(service).find(
      (value) => value.name === LOCODE_GATEWAY_RUN_TOOL_NAME,
    )!;
    const iterator = tool.execute(input, {
      toolUseId: 'developer-fixture-call',
      agentId: 'developer-fixture-agent',
      services: {
        sessionId: 'developer-fixture-session',
        abortSignal: new AbortController().signal,
        currentDirectory: '',
        permissionChannel: {
          async *request() {
            yield* [];
            return { behavior: 'allow' };
          },
        },
      },
    } as never);
    let result = await iterator.next();
    while (!result.done) result = await iterator.next();
    assert.equal(result.value.isError, undefined);
    return result.value.data as LocodeGatewayRunResult;
  }
  const server = createLocodeMcpServer(service);
  const client = new Client(
    { name: 'developer-fixture-client', version: '1' },
    { capabilities: {} },
  );
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const result = await client.callTool({
      name: LOCODE_GATEWAY_RUN_TOOL_NAME,
      arguments: { ...input },
    });
    assert.equal(Boolean(result.isError), false);
    return (result.structuredContent as { result: LocodeGatewayRunResult }).result;
  } finally {
    await client.close();
    await server.close();
  }
}

for (const transport of ['embedded', 'stdio'] as const) {
  for (const mode of ['published', 'draft'] as const) {
    for (const method of ['POST', 'PUT'] as const) {
      test(`${transport} ${method} ${mode} resolves the scoped target and executes once without metadata reads`, async () => {
        const f = fixture();
        const body = mode === 'published' ? { quantity: 1 } : { rows: [{ quantity: 1 }] };
        const result = await execute(transport, f.service, {
          fileId: 'workspace-node',
          method,
          body,
          // Development execution defaults to draft; published is an explicit selection.
          ...(mode === 'published' ? { mode } : {}),
        });
        assert.equal(result.fileId, nativeId);
        assert.equal(result.mode, mode);
        assert.equal(result.executionAttempted, true);
        assert.deepEqual(result.data, { code: 0, data: { source: mode, accepted: true } });
        const calls = f.requests.filter((request) => request.path.includes('/dde/'));
        assert.deepEqual(
          calls.map(({ path, method }) => ({ path, method })),
          [{ path: `/apis/dde/${mode === 'draft' ? 'runDraft' : 'run'}/${nativeId}`, method }],
        );
        assert.deepEqual(calls[0]?.body, body);
        for (const call of calls) {
          assert.equal(call.authorization, 'Bearer loc_pat_fixture_only');
          assert.equal(call.applicationScope, applicationId);
        }
        assert.equal(
          f.requests.some((request) => request.path.includes('/dde/meta')),
          false,
        );
      });
    }
  }
}

for (const mode of ['published', 'draft'] as const) {
  test(`${mode} lost write acknowledgment preserves the unknown result without execution replay`, async () => {
    const f = fixture({ lostExecutionResponse: true });
    const result = await f.gateway.run({
      fileId: nativeId,
      mode,
      method: 'POST',
      body: mode === 'published' ? {} : [],
    });
    assert.equal(result.executionAttempted, true);
    assert.equal(result.failureKind, 'transport');
    assert.equal(result.failurePhase, 'execution');
    assert.equal(result.status, null);
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests.filter((request) => request.method === 'POST').length, 1);
  });
}
