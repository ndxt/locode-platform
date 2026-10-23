import assert from 'node:assert/strict';
import type { AgentRuntime, CreateRuntimeOptions } from '../packages/core/src/runtime/types.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import type { AgentTraceEvent } from '../packages/core/src/protocol/trace.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

/** Real engine dispatch: identical read arguments may observe a newly written workspace. */
export async function verifyFailedReadAfterMutation(
  createRuntime: (options: CreateRuntimeOptions) => AgentRuntime | Promise<AgentRuntime>,
): Promise<void> {
  for (const readName of ['Read', 'Validate']) {
    for (const uncertainMutation of [false, true]) {
      const path = '/workspace/design.db.json';
      const calls = [
        readName,
        readName,
        readName,
        readName,
        'Write',
        readName,
        'UncertainWrite',
        'UncertainWrite',
        'UncertainWrite',
        'UncertainWrite',
        'Write',
        'UncertainWrite',
      ];
      const workspace = createMemoryWorkspaceAdapter({ [path]: 'invalid-v1' });
      let turn = 0;
      let reads = 0;
      let writes = 0;
      let uncertainWrites = 0;
      const model = new ScriptedBrowserModel(async () => {
        const name = calls[turn++];
        return browserStreamEvents(
          name
            ? [
                {
                  type: 'tool_use_delta',
                  index: 0,
                  toolUseId: `call-${turn}`,
                  name,
                  inputDelta: JSON.stringify(
                    name === 'Write' ? { path, content: `valid-v${turn}` } : { path },
                  ),
                },
                { type: 'message_stop', stopReason: 'tool_calls' },
              ]
            : [
                { type: 'text_delta', text: 'Done' },
                { type: 'message_stop', stopReason: 'end_turn' },
              ],
        );
      });
      const tools: RuntimeTool[] = [
        {
          name: readName,
          description: 'Read or validate current workspace content',
          inputSchema: { type: 'object' },
          effects: { workspace: 'read', external: 'read' },
          async *execute(_input, context) {
            yield* [];
            reads++;
            const actual = await context.services.workspace.readTextWithMetadata(path);
            return actual.content.startsWith('valid-')
              ? { content: actual.content }
              : { content: 'Invalid workspace structure', isError: true };
          },
        },
        {
          name: 'Write',
          description: 'Repair workspace content',
          inputSchema: { type: 'object' },
          effects: { workspace: 'write' },
          async *execute(input, context) {
            yield* [];
            writes++;
            const actual = await context.services.workspace.readTextWithMetadata(path);
            await context.services.workspace.writeTextAtomic(
              path,
              (input as { content: string }).content,
              { expectedVersion: actual.version },
            );
            return uncertainMutation
              ? { content: 'Write response lost; read back before retrying', isError: true }
              : { content: 'Saved repaired content' };
          },
        },
        {
          name: 'UncertainWrite',
          description: 'An external mutation with an unknown receipt',
          inputSchema: { type: 'object' },
          effects: { workspace: 'none', external: 'write' },
          async *execute() {
            yield* [];
            uncertainWrites++;
            return { content: 'Unknown receipt; use original readback', isError: true };
          },
        },
      ];
      const runtime = await createRuntime({
        adapters: {
          model,
          workspace,
          storage: createMemoryStorageAdapter(),
          permissions: browserAutoPermission(),
        },
        maxTurns: 16,
        toolRegistry: { createTools: () => tools },
      });
      try {
        const session = await runtime.createSession({ cwd: '/workspace' });
        const events = await collectBrowserEvents(
          session.send({
            text: 'Verify, repair, and independently read back without replaying unknown writes',
            executionPolicy: { allowedTools: tools.map((tool) => tool.name) },
          }),
        );
        const results = events.filter((event) => event.type === 'tool_result');
        assert.equal(reads, 4, `${readName}, uncertain=${uncertainMutation}`);
        assert.equal(writes, 2);
        assert.equal(uncertainWrites, 3);
        const result = (id: string) => results.find((event) => event.toolUseId === id);
        assert.equal(result('call-4')?.errorCode, 'TOOL_RETRY_BACKOFF');
        assert(result('call-6') && !result('call-6')?.isError, JSON.stringify(result('call-6')));
        assert.equal(result('call-6')?.result, 'valid-v5');
        assert.equal(result('call-10')?.errorCode, 'TOOL_RETRY_BACKOFF');
        assert.equal(result('call-12')?.errorCode, 'TOOL_RETRY_BACKOFF');
        assert.equal((await workspace.readTextWithMetadata(path)).content, 'valid-v11');
      } finally {
        await runtime.dispose();
      }
    }
  }
}

/** Real engine dispatch: transport timings do not make identical Gateway failures distinct. */
export async function verifyGatewayFailureDispatch(
  createRuntime: (options: CreateRuntimeOptions) => AgentRuntime | Promise<AgentRuntime>,
): Promise<void> {
  const gateway = 'mcp__locode_gateway__run';
  const input = (item: string) => ({
    fileId: 'existing-api',
    mode: 'draft',
    method: 'POST',
    body: JSON.stringify({ item }),
  });
  const original = input('original');
  const changed = input('changed');
  const calls = [
    { name: 'SaveOnce', input: {} },
    { name: gateway, input: { fileId: 12 } },
    ...Array.from({ length: 4 }, () => ({ name: gateway, input: original })),
    ...Array.from({ length: 5 }, () => ({ name: gateway, input: changed })),
    { name: 'ReadReceipt', input: {} },
    { name: gateway, input: original },
    { name: gateway, input: input('repaired') },
    undefined,
    { name: gateway, input: original },
  ];
  const receipt = '{"operationId":"original-operation","status":"unknown"}';
  const workspace = createMemoryWorkspaceAdapter({
    'completed.txt': 'completed work',
    'original-receipt.json': receipt,
  });
  const durations = [285, 267, 294, 328, 345, 329, 311, 285, 267];
  const dispatched: unknown[] = [];
  const traces: AgentTraceEvent[] = [];
  let turn = 0;
  let saves = 0;
  const model = new ScriptedBrowserModel(async () => {
    const call = calls[turn++];
    return browserStreamEvents(
      call
        ? [
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: `gateway-failure-${turn}`,
              name: call.name,
              inputDelta: JSON.stringify(call.input),
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]
        : [
            { type: 'text_delta', text: 'Retained completed work and original uncertain receipt.' },
            { type: 'message_stop', stopReason: 'end_turn' },
          ],
    );
  });
  const tools: RuntimeTool[] = [
    {
      name: gateway,
      description: 'Return a scripted Gateway execution envelope; never access a backend.',
      inputSchema: {
        type: 'object',
        properties: {
          fileId: { type: 'string' },
          mode: { type: 'string' },
          method: { type: 'string' },
          body: { type: 'string' },
        },
        required: ['fileId'],
      },
      effects: { workspace: 'none', external: 'write' },
      async *execute(value, context) {
        yield* context.services.permissionChannel.request({
          requestId: `authorize-${turn}`,
          toolUseId: context.toolUseId,
          toolName: gateway,
          input: value,
          message: 'Authorize one scripted execution.',
        });
        dispatched.push(value);
        const body = turn >= 8 && turn <= 10 ? 'Different business error' : 'Invalid field value';
        const success = (value as { body: string }).body === input('repaired').body;
        const data = {
          fileId: 'existing-api',
          mode: 'draft',
          method: 'POST',
          status: success ? 200 : 500,
          data: JSON.stringify({ code: success ? 0 : 700, message: body }),
          duration: durations[dispatched.length - 1],
          executionAttempted: true,
          ...(success
            ? {}
            : { failureKind: 'http', failurePhase: 'execution', error: 'Gateway request failed.' }),
        };
        return { content: JSON.stringify(data), data, ...(!success ? { isError: true } : {}) };
      },
    },
    {
      name: 'SaveOnce',
      description: 'Keep an already uncertain operation without replay.',
      inputSchema: { type: 'object' },
      effects: { workspace: 'none', external: 'write' },
      async *execute() {
        yield* [];
        saves++;
        return {
          content: 'Original response lost. Read original-operation only.',
          isError: true,
          data: { operationId: 'original-operation', status: 'unknown' },
        };
      },
    },
    {
      name: 'ReadReceipt',
      description: 'Read the original uncertain receipt.',
      inputSchema: { type: 'object' },
      effects: { workspace: 'read' },
      async *execute() {
        yield* [];
        return { content: (await workspace.readTextWithMetadata('original-receipt.json')).content };
      },
    },
  ];
  const runtime = await createRuntime({
    maxTurns: 20,
    adapters: {
      model,
      workspace,
      storage: createMemoryStorageAdapter(),
      permissions: browserAutoPermission(),
      trace: { emit: (event) => traces.push(event) },
    },
    toolRegistry: { createTools: () => tools },
  });
  try {
    const session = await runtime.createSession({ cwd: '/workspace' });
    const send = (text: string) =>
      session.send({ text, executionPolicy: { allowedTools: tools.map((tool) => tool.name) } });
    const events = await collectBrowserEvents(
      send('Diagnose failed execution without losing prior work or replaying uncertain writes.'),
    );
    const result = (id: number) =>
      events.find(
        (event) => event.type === 'tool_result' && event.toolUseId === `gateway-failure-${id}`,
      );
    assert.deepEqual(dispatched, [
      original,
      original,
      original,
      changed,
      changed,
      changed,
      changed,
      input('repaired'),
    ]);
    // allowedTools preauthorizes this fixture, so the channel emits a resolved
    // event instead of calling the interactive permission adapter.
    assert.deepEqual(
      events
        .filter((event) => event.type === 'permission_resolved')
        .map((event) => event.requestId),
      [3, 4, 5, 7, 8, 9, 10, 14].map((id) => `authorize-${id}`),
    );
    const invalid = result(2);
    assert.equal(
      invalid?.type === 'tool_result' ? invalid.errorCode : undefined,
      'TOOL_INPUT_SCHEMA_INVALID',
    );
    for (const id of [6, 11, 13]) {
      const deferred = result(id);
      assert.equal(
        deferred?.type === 'tool_result' ? deferred.errorCode : undefined,
        'TOOL_RETRY_BACKOFF',
      );
      assert.ok(
        traces.some(
          (event) =>
            event.context.toolUseId === `gateway-failure-${id}` && event.data?.executed === false,
        ),
      );
    }
    const third = result(5);
    const thirdRaw = third?.type === 'tool_result' ? third.result : undefined;
    const thirdData = (typeof thirdRaw === 'string' ? JSON.parse(thirdRaw) : thirdRaw) as {
      duration: number;
      data: string;
    };
    assert.equal(thirdData.duration, durations[2]);
    assert.equal(thirdData.data, JSON.stringify({ code: 700, message: 'Invalid field value' }));
    const message = (await session.getMessages()).find(
      (entry) => entry.toolCallId === 'gateway-failure-5',
    );
    assert.equal(JSON.parse(String(message?.metadata?.fullResult)).duration, durations[2]);
    assert.equal(saves, 1);
    assert.equal((await workspace.readTextWithMetadata('completed.txt')).content, 'completed work');
    assert.equal((await workspace.readTextWithMetadata('original-receipt.json')).content, receipt);
    assert.equal(
      events.some((event) => event.type === 'runtime_error'),
      false,
    );
    await collectBrowserEvents(send('Conditions changed; inspect the first failure again.'));
    assert.deepEqual(dispatched, [
      original,
      original,
      original,
      changed,
      changed,
      changed,
      changed,
      input('repaired'),
      original,
    ]);
    assert.equal(saves, 1);
  } finally {
    await runtime.dispose();
  }
}
