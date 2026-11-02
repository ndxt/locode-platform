import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createLocodeMcpServer } from '../src/server.js';
import { createLocodeArtifactRuntimeTools } from '../src/runtimeTools.js';
import { LocodeBackendClient } from '../src/client.js';
import { LocodeGatewayRuntimeService } from '../src/gatewayRuntimeService.js';
import { LOCODE_GATEWAY_RUN_TOOL_NAME } from '../src/toolDefinitions.js';
import { buildAnthropicRequestBody } from '../../core/src/adapters/anthropicModel.js';
import { ClaudeCodeRuntime } from '../../core/src/runtime/ClaudeCodeRuntime.js';
import { createMemoryStorageAdapter } from '../../core/src/adapters/memoryStorage.js';
import { createPiAgentRuntime } from '../../../../../packages/agent-pi/src/runtime.js';
import { createToolPool } from '../../core/src/tools/createToolPool.js';
import type { ToolRegistryContext } from '../../core/src/tools/types.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from '../../../test/browserHarness.js';
import {
  admitRuntimeToolCall,
  parseRuntimeToolInput,
} from '../../core/src/tools/toolInputAdmission.js';

test('gateway exposes its optional object body unchanged to the selected GLM protocol', () => {
  const tool = createLocodeArtifactRuntimeTools({ applicationId: 'fixture-app' } as never).find(
    (item) => item.name === LOCODE_GATEWAY_RUN_TOOL_NAME,
  )!;
  const bodySchema = tool.inputSchema.properties?.body;
  assert.ok(bodySchema && typeof bodySchema === 'object' && 'type' in bodySchema);
  assert.equal(bodySchema.type, 'object');
  assert.ok('additionalProperties' in bodySchema);
  assert.equal(bodySchema.additionalProperties, true);
  assert.equal(tool.inputSchema.required?.includes('body'), false);
  const request = buildAnthropicRequestBody(
    { provider: 'zhipu', model: 'glm-5.3' },
    { system: 'Offline schema check', messages: [], tools: [tool] },
    'glm-5.3',
  );
  const sent = (request.tools as Array<{ name: string; input_schema: unknown }>).find(
    (item) => item.name === tool.name,
  );
  assert.deepEqual(sent?.input_schema, tool.inputSchema);
  for (const body of [{ value: 1, rows: [{ id: 1 }], optional: null }, undefined]) {
    const input = {
      fileId: 'fixture-api',
      method: 'POST',
      mode: 'draft',
      ...(body === undefined ? {} : { body }),
    };
    const parsed = parseRuntimeToolInput(tool.name, JSON.stringify(input));
    const call = { id: 'fixture-call', name: tool.name, input: parsed };
    assert.equal(admitRuntimeToolCall(call, [tool]), call);
    assert.deepEqual(parsed, input);
  }
  for (const body of ['{"value":1}', 'plain', [], 7, false, null]) {
    const call = { id: 'rejected-call', name: tool.name, input: { fileId: 'fixture-api', body } };
    assert.throws(() => admitRuntimeToolCall(call, [tool]), /must be object/);
  }
});

for (const engine of ['Max', 'Mini'] as const) {
  for (const role of ['analyze', 'verify'] as const) {
    test(`${engine} ${role} cannot discover or force a potentially-writing Gateway call`, async () => {
      let handled = 0;
      let childRequests = 0;
      let parentRequests = 0;
      const tool = createLocodeArtifactRuntimeTools({
        applicationId: 'fixture-app',
        runGateway: async () => {
          handled++;
        },
      } as never).find((item) => item.name === LOCODE_GATEWAY_RUN_TOOL_NAME)!;
      assert.equal(tool.effects?.external, 'write');
      assert.equal(tool.effects?.observationOnly, undefined);
      const model = new ScriptedBrowserModel((request) => {
        if (request.metadata?.subagent === true) {
          childRequests++;
          assert.equal(
            request.tools.some((item) => item.name === tool.name),
            false,
          );
          return browserStreamEvents(
            childRequests === 1
              ? [
                  {
                    type: 'tool_use_delta',
                    index: 0,
                    toolUseId: 'forced-run',
                    name: tool.name,
                    inputDelta: JSON.stringify(
                      role === 'verify'
                        ? { fileId: 'fixture-api', method: 'GET' }
                        : { fileId: 'fixture-api', body: { value: 1 } },
                    ),
                  },
                  { type: 'message_stop', stopReason: 'tool_calls' },
                ]
              : [
                  { type: 'text_delta', text: 'Run is outside this read-only role.' },
                  { type: 'message_stop', stopReason: 'end_turn' },
                ],
          );
        }
        return browserStreamEvents(
          parentRequests++ === 0
            ? [
                {
                  type: 'tool_use_delta',
                  index: 0,
                  toolUseId: 'delegate',
                  name: 'Agent',
                  inputDelta: JSON.stringify({
                    subagent_type: role,
                    access: 'read',
                    description: 'Inspect tools',
                    prompt: 'Inspect permitted tools. Do not perform business writes.',
                  }),
                },
                { type: 'message_stop', stopReason: 'tool_calls' },
              ]
            : [
                { type: 'text_delta', text: 'Inspection finished.' },
                { type: 'message_stop', stopReason: 'end_turn' },
              ],
        );
      });
      const options = {
        maxTurns: 5,
        subagents: { enabled: true },
        adapters: {
          model,
          storage: createMemoryStorageAdapter(),
          workspace: createMemoryWorkspaceAdapter(),
          permissions: browserAutoPermission(),
        },
        toolRegistry: {
          createTools: (context: ToolRegistryContext) => [...createToolPool(context), tool],
        },
      };
      const runtime =
        engine === 'Max' ? new ClaudeCodeRuntime(options) : await createPiAgentRuntime(options);
      try {
        const session = await runtime.createSession({ cwd: '/workspace' });
        await collectBrowserEvents(session.send('Delegate a read-only inspection.'));
        assert.ok(childRequests > 0);
        assert.equal(handled, 0);
      } finally {
        await runtime.dispose();
      }
    });
  }

  test(`${engine} uses the shared object schema before dispatching a Gateway call`, async () => {
    const bodies: unknown[] = [];
    const service = {
      applicationId: 'fixture-app',
      withRequestSignal(signal: AbortSignal) {
        signal.throwIfAborted();
        return this;
      },
      runGateway: async (input: { body: unknown }) => {
        bodies.push(input.body);
        return {
          fileId: 'fixture-api',
          mode: 'draft',
          method: 'POST',
          status: 200,
          duration: 1,
          executionAttempted: true,
          data: { ok: true },
        };
      },
    };
    const tool = createLocodeArtifactRuntimeTools(service as never).find(
      (item) => item.name === LOCODE_GATEWAY_RUN_TOOL_NAME,
    )!;
    const body = { rows: [{ id: 1 }], optional: null };
    let requests = 0;
    const model = new ScriptedBrowserModel((request) => {
      requests++;
      assert.deepEqual(
        request.tools.find((item) => item.name === tool.name)?.inputSchema,
        tool.inputSchema,
      );
      if (requests === 2) assert.equal(bodies.length, 0);
      return browserStreamEvents(
        requests <= 2
          ? [
              {
                type: 'tool_use_delta',
                index: 0,
                toolUseId: `gateway-${requests}`,
                name: tool.name,
                inputDelta: JSON.stringify({
                  fileId: 'fixture-api',
                  mode: 'draft',
                  method: 'POST',
                  body: requests === 1 ? JSON.stringify(body) : body,
                }),
              },
              { type: 'message_stop', stopReason: 'tool_calls' },
            ]
          : [
              { type: 'text_delta', text: 'The object request completed.' },
              { type: 'message_stop', stopReason: 'end_turn' },
            ],
      );
    });
    const options = {
      maxTurns: 6,
      adapters: {
        model,
        storage: createMemoryStorageAdapter(),
        workspace: createMemoryWorkspaceAdapter(),
        permissions: browserAutoPermission(),
      },
      toolRegistry: { createTools: () => [tool] },
    };
    const runtime =
      engine === 'Max' ? new ClaudeCodeRuntime(options) : await createPiAgentRuntime(options);
    try {
      const session = await runtime.createSession({ cwd: '/workspace' });
      const events = await collectBrowserEvents(
        session.send({
          text: 'Run the existing API.',
          executionPolicy: { allowedTools: [tool.name] },
        }),
      );
      assert.equal(requests, 3);
      assert.deepEqual(bodies, [body]);
      const result = events.at(-1);
      assert.ok(result?.type === 'result');
      assert.equal(result.isError, false);
    } finally {
      await runtime.dispose();
    }
  });
}

const outcomes = [
  { status: 200, businessCode: 800, error: 'invalid target', data: { code: 800 }, failed: true },
  { status: 200, businessCode: 701, error: 'required field', data: { code: 701 }, failed: true },
  { status: 200, businessCode: 701, data: { code: 701 }, failed: true },
  { status: null, error: 'connection lost', failureKind: 'transport', failed: true },
  { status: 200, data: { ok: true }, failed: false },
];

for (const mode of ['embedded', 'stdio'] as const) {
  test(`${mode} rejects non-object bodies before the Gateway handler and preserves nested arrays`, async () => {
    const handled: unknown[] = [];
    const service = {
      applicationId: 'fixture-app',
      withRequestSignal(signal: AbortSignal) {
        signal.throwIfAborted();
        return this;
      },
      recordMcpHeartbeat: async () => undefined,
      recordMcpActivity: async () => undefined,
      runGateway: async (input: unknown) => {
        handled.push(input);
        return {
          fileId: 'fixture-api',
          mode: 'draft',
          method: 'POST',
          status: 200,
          duration: 1,
          executionAttempted: true,
          data: { ok: true },
        };
      },
    };
    const tool = createLocodeArtifactRuntimeTools(service as never).find(
      (item) => item.name === LOCODE_GATEWAY_RUN_TOOL_NAME,
    )!;
    const server = mode === 'stdio' ? createLocodeMcpServer(service as never) : undefined;
    const client = server
      ? new Client({ name: 'body-contract-client', version: '1' }, { capabilities: {} })
      : undefined;
    if (server && client) {
      const [ct, st] = InMemoryTransport.createLinkedPair();
      await Promise.all([server.connect(st), client.connect(ct)]);
    }
    const call = async (input: Record<string, unknown>) => {
      if (client) return client.callTool({ name: tool.name, arguments: input });
      const iterator = tool.execute(input, {
        toolUseId: 'body-contract',
        services: {
          sessionId: 'body-contract-session',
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
      return step.value;
    };
    try {
      const base = { fileId: 'fixture-api', mode: 'draft', method: 'POST' };
      for (const body of ['{"value":1}', 'plain', [], 7, false, null]) {
        const result = await call({ ...base, body });
        assert.equal(result.isError, true);
        assert.equal(handled.length, 0);
      }
      const body = { rows: [{ id: 1 }, { id: 2 }], optional: null };
      assert.notEqual((await call({ ...base, body })).isError, true);
      assert.notEqual((await call(base)).isError, true);
      assert.deepEqual(handled, [{ ...base, body }, base]);
    } finally {
      await client?.close();
      await server?.close();
    }
  });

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

test('native Gateway transport preserves raw JSON independently of the ShenBi object contract', async () => {
  const values = [{ value: 1 }, [{ value: 1 }], '{"value":1}', 'plain', 7, false, null];
  for (const body of values) {
    let received: unknown;
    const client = new LocodeBackendClient({
      fetchImpl: (async (url, init) => {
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
