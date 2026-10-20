import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createLocodeMcpServer } from '../src/server.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { LocodeBackendClient } from '../src/client.js';
import { LocodeGatewayRuntimeService } from '../src/gatewayRuntimeService.js';
import { LOCODE_GATEWAY_RUN_TOOL_NAME } from '../src/toolDefinitions.js';

const outcomes = [
  { status: 200, businessCode: 800, error: 'invalid target', data: { code: 800 }, failed: true },
  { status: 200, businessCode: 701, error: 'required field', data: { code: 701 }, failed: true },
  { status: 200, businessCode: 701, data: { code: 701 }, failed: true },
  { status: null, error: 'connection lost', failureKind: 'transport', failed: true },
  { status: 200, data: { ok: true }, failed: false },
];

for (const mode of ['embedded', 'stdio'] as const) {
  test(`${mode} preserves gateway failures and success without replaying requests`, async () => {
    for (const { failed, ...outcome } of outcomes) {
      let calls = 0;
      const result = {
        fileId: 'fixture-api',
        mode: 'draft',
        method: 'POST',
        duration: 1,
        ...outcome,
      };
      const service = {
        applicationId: 'fixture-app',
        withRequestSignal(signal: AbortSignal) {
          signal.throwIfAborted();
          return this;
        },
        recordMcpHeartbeat: async () => undefined,
        recordMcpActivity: async () => undefined,
        runGateway: async () => {
          calls++;
          return result;
        },
      };
      const input = { fileId: 'fixture-api', mode: 'draft', method: 'POST', body: { value: 1 } };
      if (mode === 'embedded') {
        const tool = createLocodeArtifactRuntimeTools(service as never).find(
          (t) => t.name === LOCODE_GATEWAY_RUN_TOOL_NAME,
        )!;
        const iterator = tool.execute(input, {
          toolUseId: 'fixture-call',
          agentId: 'fixture-agent',
          services: {
            sessionId: 'fixture-session',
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
        let step = await iterator.next();
        while (!step.done) step = await iterator.next();
        assert.equal(Boolean(step.value.isError), failed);
        assert.deepEqual(step.value.data, result);
      } else {
        const server = createLocodeMcpServer(service as never);
        const client = new Client({ name: 'fixture-client', version: '1' }, { capabilities: {} });
        const [ct, st] = InMemoryTransport.createLinkedPair();
        await Promise.all([server.connect(st), client.connect(ct)]);
        try {
          const response = await client.callTool({
            name: LOCODE_GATEWAY_RUN_TOOL_NAME,
            arguments: input,
          });
          assert.equal(Boolean(response.isError), failed);
          assert.deepEqual(
            (response.structuredContent as { result?: unknown } | undefined)?.result,
            result,
          );
        } finally {
          await client.close();
          await server.close();
        }
      }
      assert.equal(calls, 1);
    }
  });
}

test('gateway serializes raw JSON once and preserves deliberate scalar bodies', async () => {
  const values = [{ value: 1 }, [{ value: 1 }], '{"value":1}', 'plain', 7, false, null];
  for (const body of values) {
    let received: unknown;
    const client = new LocodeBackendClient({
      fetchImpl: (async (url, init) => {
        if (String(url).includes('/dde/info/draft/')) {
          const type = body === null ? 'null' : Array.isArray(body) ? 'array' : typeof body;
          return new Response(
            JSON.stringify({
              code: 0,
              data: { optApiId: 'fixture-api', extProps: { requestBody: { schema: { type } } } },
            }),
          );
        }
        received = JSON.parse(String(init?.body));
        return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
      }) as typeof fetch,
    });
    const result = await new LocodeGatewayRuntimeService(client).run({
      fileId: 'fixture-api',
      mode: 'draft',
      method: 'POST',
      body,
    });
    assert.equal(result.status, 200);
    assert.deepEqual(received, body);
  }
});
