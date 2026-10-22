import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryStorageAdapter,
  type AgentTraceEvent,
  type RuntimeTool,
} from '@local/claude-code-agent-runtime/browser';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from '../../../vendor/claude-lib/test/browserHarness.ts';
import { createPiAgentRuntime } from '../src/index.ts';
import { verifyUnchangedReadDispatch } from '../../../vendor/claude-lib/test/unchanged-read-scenario.ts';
import {
  verifyFailedReadAfterMutation,
  verifyGatewayFailureDispatch,
} from '../../../vendor/claude-lib/test/failed-read-mutation-scenario.ts';

test('Pi bounds unchanged reads, performs uncertain-write readback and resets per user run', async () => {
  await verifyUnchangedReadDispatch(createPiAgentRuntime);
});

test('Pi bounds compound-tool previews but allows confirmation and uncertain-write readback', async () => {
  await verifyUnchangedReadDispatch(createPiAgentRuntime, 'publication');
});

test('Pi freshly verifies failed reads after mutations without replaying uncertain writes', async () => {
  await verifyFailedReadAfterMutation(createPiAgentRuntime);
});

test('Pi defers identical Gateway failures despite timing drift before requesting authorization', async () => {
  await verifyGatewayFailureDispatch(createPiAgentRuntime);
});

test('Pi defers identical failing dispatches, retains compact feedback and resets for a new user run', async () => {
  let turn = 0;
  const dispatched: number[] = [];
  const traces: AgentTraceEvent[] = [];
  const model = new ScriptedBrowserModel(async () => {
    turn++;
    return browserStreamEvents(
      turn === 6 || turn === 8
        ? [
            { type: 'text_delta', text: 'Finished turn' },
            { type: 'message_stop', stopReason: 'stop' },
          ]
        : [
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: `call-${turn}`,
              name: 'Edit',
              inputDelta: JSON.stringify({ revision: turn === 5 ? 2 : 1 }),
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ],
    );
  });
  const tool: RuntimeTool = {
    name: 'Edit',
    description: 'Test edit',
    inputSchema: { type: 'object' },
    async *execute(input) {
      yield* [];
      const revision = (input as { revision: number }).revision;
      dispatched.push(revision);
      return revision === 2
        ? { content: 'repaired' }
        : { content: 'long-error '.repeat(1000), isError: true, errorCode: 'INVALID' };
    },
  };
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      storage: createMemoryStorageAdapter(),
      workspace: createMemoryWorkspaceAdapter(),
      permissions: browserAutoPermission(),
      trace: {
        emit: (event) => {
          traces.push(event);
        },
      },
    },
    maxTurns: 10,
    context: { toolResultBudget: { maxModelChars: 1500 } },
    toolRegistry: { createTools: () => [tool] },
  });
  const session = await runtime.createSession({ cwd: '/workspace' });
  try {
    const events = await collectBrowserEvents(session.send('Run and repair'));
    assert.deepEqual(dispatched, [1, 1, 1, 2]);
    assert(
      events.some(
        (event) => event.type === 'tool_result' && event.errorCode === 'TOOL_RETRY_BACKOFF',
      ),
    );
    const third = model.requests[3]!.messages.find(
      (message) => message.role === 'tool' && message.toolCallId === 'call-3',
    )!;
    assert.match(String(third.content), /Repeated tool failure detected/);
    assert(String(third.content).length < 1200);
    assert(traces.some((event) => event.name === 'loop.deferred'));
    assert(
      traces.some(
        (event) =>
          event.name === 'failed' &&
          event.data?.errorCode === 'TOOL_RETRY_BACKOFF' &&
          event.data?.executed === false,
      ),
    );
    await collectBrowserEvents(session.send('Conditions changed; retry'));
    assert.deepEqual(dispatched, [1, 1, 1, 2, 1]);
  } finally {
    await runtime.dispose();
  }
});

test('Pi sees a changed readback as fresh evidence without counting identical polling as progress', async () => {
  const calls = ['Read', 'Edit', 'Edit', 'Edit', 'Read', 'Edit', 'Read', 'Edit'];
  let turn = 0;
  let read = 0;
  let edits = 0;
  const model = new ScriptedBrowserModel(async () => {
    const name = calls[turn++];
    return browserStreamEvents(
      name
        ? [
            { type: 'tool_use_delta', index: 0, toolUseId: `call-${turn}`, name, inputDelta: '{}' },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]
        : [
            { type: 'text_delta', text: 'stopped' },
            { type: 'message_stop', stopReason: 'stop' },
          ],
    );
  });
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace: createMemoryWorkspaceAdapter(),
      permissions: browserAutoPermission(),
    },
    maxTurns: 12,
    toolRegistry: {
      createTools: () => [
        {
          name: 'Read',
          description: 'Read revision',
          inputSchema: { type: 'object' },
          async *execute() {
            yield* [];
            return { content: ++read >= 3 ? 'v2' : 'v1' };
          },
        },
        {
          name: 'Edit',
          description: 'Edit revision',
          inputSchema: { type: 'object' },
          async *execute() {
            yield* [];
            edits++;
            return { content: 'stale', isError: true };
          },
        },
      ],
    },
  });
  try {
    const session = await runtime.createSession({ cwd: '/workspace' });
    const events = await collectBrowserEvents(session.send('Read and repair'));
    assert.equal(edits, 4);
    assert.equal(
      events.filter(
        (event) => event.type === 'tool_result' && event.errorCode === 'TOOL_RETRY_BACKOFF',
      ).length,
      1,
    );
  } finally {
    await runtime.dispose();
  }
});
