import assert from 'node:assert/strict';
import type { AgentRuntime, CreateRuntimeOptions } from '../packages/core/src/runtime/types.js';
import type { AgentTraceEvent } from '../packages/core/src/protocol/trace.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

export async function verifyUnchangedReadDispatch(
  createRuntime: (options: CreateRuntimeOptions) => AgentRuntime | Promise<AgentRuntime>,
): Promise<void> {
  const calls = [
    'Read',
    'Read',
    'Read',
    'Read',
    'Read',
    'Read',
    'Write',
    'Read',
    undefined,
    'Read',
  ];
  let turn = 0;
  let reads = 0;
  let writes = 0;
  const traces: AgentTraceEvent[] = [];
  const requests: string[] = [];
  const model = new ScriptedBrowserModel(async (request) => {
    requests.push(JSON.stringify(request.messages));
    const name = calls[turn++];
    return browserStreamEvents(
      name
        ? [
            { type: 'tool_use_delta', index: 0, toolUseId: `call-${turn}`, name, inputDelta: '{}' },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]
        : [
            { type: 'text_delta', text: 'Done' },
            { type: 'message_stop', stopReason: 'end_turn' },
          ],
    );
  });
  const runtime = await createRuntime({
    adapters: {
      model,
      workspace: createMemoryWorkspaceAdapter(),
      storage: createMemoryStorageAdapter(),
      permissions: browserAutoPermission(),
      trace: {
        emit: (event) => {
          traces.push(event);
        },
      },
    },
    maxTurns: 12,
    toolRegistry: {
      createTools: () => [
        {
          name: 'Read',
          description: 'Read current revision',
          inputSchema: { type: 'object' },
          effects: { workspace: 'read' },
          async *execute() {
            yield* [];
            reads++;
            return { content: 'stable revision 1', data: { revision: 1 } };
          },
        },
        {
          name: 'Write',
          description: 'Try mutation',
          inputSchema: { type: 'object' },
          effects: { workspace: 'write' },
          async *execute() {
            yield* [];
            writes++;
            return { content: 'Uncertain write', isError: true };
          },
        },
      ],
    },
  });
  try {
    const session = await runtime.createSession({ cwd: '/workspace' });
    const events = await collectBrowserEvents(
      session.send('Check state, then repair and read back'),
    );
    assert.equal(reads, 6);
    assert.equal(writes, 1);
    assert.deepEqual(events.at(-1)?.type, 'result');
    assert.equal(
      events.filter(
        (event) => event.type === 'tool_result' && event.errorCode === 'TOOL_READ_BACKOFF',
      ).length,
      1,
    );
    const deferred = traces.find((event) => event.data?.errorCode === 'TOOL_READ_BACKOFF');
    assert.equal(deferred?.data?.executed, false);
    assert(
      traces.some(
        (event) => event.data?.kind === 'unchanged_read' && event.data?.action === 'deferred',
      ),
    );
    assert(requests[6]?.includes('NOT executed; no fresh read evidence'));
    const readback = events.find(
      (event) => event.type === 'tool_result' && event.toolUseId === 'call-8',
    );
    assert(readback?.type === 'tool_result' && !readback.isError);
    await collectBrowserEvents(session.send('Read current state again'));
    assert.equal(reads, 7);
  } finally {
    await runtime.dispose();
  }
}
