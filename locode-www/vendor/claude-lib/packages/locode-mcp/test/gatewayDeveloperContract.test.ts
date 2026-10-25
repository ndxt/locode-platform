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
      test(`${transport} ${method} ${mode} resolves the scoped target and executes once without metadata reads`, async () => {
        const f = fixture();
        const body = mode === 'published' ? { quantity: 1 } : { rows: [{ quantity: 1 }] };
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
