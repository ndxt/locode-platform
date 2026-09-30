import assert from 'node:assert/strict';
import type { AgentRuntime, CreateRuntimeOptions } from '../packages/core/src/runtime/types.js';
import type { AgentTraceEvent } from '../packages/core/src/protocol/trace.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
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
  mode: 'read' | 'publication' = 'read',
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
    const action = calls[turn++];
    const name = action && (mode === 'publication' ? 'Publish' : action);
    const input = mode === 'publication' ? { confirm: action === 'Write' } : {};
    return browserStreamEvents(
      name
        ? [
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: `call-${turn}`,
              name,
              inputDelta: JSON.stringify(input),
            },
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
      createTools: (): RuntimeTool[] =>
        mode === 'publication'
          ? [
              {
                name: 'Publish',
                description: 'Preview or confirm the current version',
                inputSchema: { type: 'object', properties: { confirm: { type: 'boolean' } } },
                effects: {
                  workspace: 'none',
                  external: 'write',
                  observationOnly: (input) => (input as { confirm: boolean }).confirm === false,
                },
                async *execute(input) {
                  yield* [];
                  if ((input as { confirm: boolean }).confirm) {
                    writes++;
                    return { content: 'Uncertain write', isError: true };
                  }
                  reads++;
                  return { content: 'stable revision 1', data: { revision: 1 } };
                },
              },
            ]
          : [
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
    // Pi discovers specialized tools lazily. Select this fixture tool explicitly so
    // admission recovery cannot consume a scripted polling turn before dispatch.
    const input = (text: string) => mode === 'publication'
      ? { text, executionPolicy: { allowedTools: ['Publish'] } }
      : text;
    const events = await collectBrowserEvents(
      session.send(input('Check state, then repair and read back')),
    );
    assert.equal(reads, 6);
    assert.equal(writes, 1);
    assert.deepEqual(events.at(-1)?.type, 'result');
    assert.equal(
      events.filter(
        (event) => event.type === 'tool_result' && event.errorCode === 'TOOL_READ_BACKOFF',
      ).length,
      1,
      JSON.stringify({
        results: events.filter((event) => event.type === 'tool_result'),
        loops: traces.filter((event) => event.name.startsWith('loop.')),
      }),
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
    await collectBrowserEvents(session.send(input('Read current state again')));
    assert.equal(reads, 7);
  } finally {
    await runtime.dispose();
  }
}
