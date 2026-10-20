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
    nativeApplicationId?: string | null;
    nativeFileId?: string;
    contractDenied?: boolean;
    lostExecutionResponse?: boolean;
  } = {},
) {
  const requests: Array<{
    path: string;
    method: string;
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
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      authorization: headers.get('Authorization'),
      applicationScope: headers.get('X-Locode-Application-Id'),
    });
    const json = (data: unknown) => Response.json({ code: 0, data });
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
    if (/\/dde\/info\/(?:published|draft)\/native-api$/.test(path)) {
      if (options.contractDenied)
        return Response.json(
          { code: 403, message: 'Native development access denied' },
          { status: 403 },
        );
      const source = path.includes('/published/') ? 'published' : 'draft';
      return json({
        optApiId: options.nativeFileId ?? nativeId,
        ...(options.nativeApplicationId === null
          ? {}
          : { applicationId: options.nativeApplicationId ?? applicationId }),
        optName: `Actual ${source} API`,
        moduleId: 'native-owner',
        taskType: 'P',
        // The response is the native published/draft PO, not ApiDocView or a business tool.
        // Different version contracts make a silent draft substitution observable.
        extProps: JSON.stringify({
          requestBody: {
            required: true,
            schema: { type: source === 'published' ? 'object' : 'array' },
          },
        }),
      });
    }
    if (/\/dde\/(?:run|runDraft)\/native-api$/.test(path)) {
      if (options.lostExecutionResponse) throw new Error('Native write response lost');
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
      test(`${transport} ${method} ${mode} reads the exact native development contract before one execution`, async () => {
        const f = fixture();
        const body = mode === 'published' ? { quantity: 1 } : [{ quantity: 1 }];
        const result = await execute(transport, f.service, {
          fileId: 'workspace-node',
          method,
          body,
          // Omitted mode must continue to select the published version.
          ...(mode === 'draft' ? { mode } : {}),
        });
        assert.equal(result.fileId, nativeId);
        assert.equal(result.mode, mode);
        assert.equal(result.executionAttempted, true);
        assert.equal(result.requestValidation?.source, mode);
        assert.equal(result.requestValidation?.outcome, 'passed');
        assert.deepEqual(result.data, { code: 0, data: { source: mode, accepted: true } });
        const calls = f.requests.filter((request) => request.path.includes('/dde/'));
        assert.deepEqual(
          calls.map(({ path, method }) => ({ path, method })),
          [
            { path: `/apis/dde/info/${mode}/${nativeId}`, method: 'GET' },
            { path: `/apis/dde/${mode === 'draft' ? 'runDraft' : 'run'}/${nativeId}`, method },
          ],
        );
        assert.equal(calls[0]?.body, undefined);
        assert.deepEqual(calls[1]?.body, body);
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
  for (const [reason, options] of [
    ['another native ID', { nativeFileId: 'foreign-api' }],
    ['another native application', { nativeApplicationId: 'foreign-app' }],
    ['missing native application', { nativeApplicationId: null }],
    ['denied development access', { contractDenied: true }],
  ] as const) {
    test(`${mode} ${reason} prevents even a deliberate negative execution without metadata fallback`, async () => {
      const f = fixture(options);
      const result = await f.gateway.run({
        fileId: nativeId,
        mode,
        method: 'POST',
        body: mode === 'published' ? {} : [],
        requestValidation: 'negative-test',
      });
      assert.equal(result.executionAttempted, false);
      assert.equal(result.failurePhase, 'contract-read');
      assert.equal(result.status, null);
      assert.equal(result.data, undefined);
      assert.equal(f.requests.length, 1);
      assert.equal(f.requests[0]?.path, `/apis/dde/info/${mode}/${nativeId}`);
    });
  }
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
    assert.equal(result.requestValidation?.source, mode);
    assert.equal(f.requests.length, 2);
    assert.equal(f.requests.filter((request) => request.method === 'POST').length, 1);
  });
}
