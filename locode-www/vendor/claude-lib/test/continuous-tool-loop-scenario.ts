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

export async function verifyContinuousToolLoop(
  createRuntime: (options: CreateRuntimeOptions) => AgentRuntime | Promise<AgentRuntime>,
  mode: 'alternating' | 'research' | 'unknown-write' | 'queued-input',
) {
  let turn = 0;
  let writes = 0;
  const traces: AgentTraceEvent[] = [];
  let session: Awaited<ReturnType<AgentRuntime['createSession']>>;
  const model = new ScriptedBrowserModel(async (request) => {
    turn++;
    assert.ok(turn < 55, 'The continuous loop must terminate before the general turn limit.');
    const hasDiagnosis = request.messages.some((message) =>
      String(message.content).includes('Runtime loop check:'),
    );
    if (mode === 'queued-input' && hasDiagnosis && turn === 14) {
      await session.enqueueUserInput({
        clientMessageId: 'continuous-loop-new-instruction',
        text: 'New instruction: preserve the unknown operation and report the blocker.',
      });
    }
    const queued = request.messages.some((message) =>
      String(message.content).includes('New instruction:'),
    );
    if ((mode === 'research' && turn === 41) || (mode === 'queued-input' && queued))
      return browserStreamEvents([
        { type: 'text_delta', text: 'Current assignment finished.' },
        { type: 'message_stop', stopReason: 'end_turn' },
      ]);
    return browserStreamEvents([
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `continuous-${turn}`,
        name:
          mode === 'unknown-write' && turn === 1 ? 'SaveOnce' : turn % 2 ? 'InspectA' : 'InspectB',
        inputDelta: JSON.stringify({ attempt: turn }),
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]);
  });
  const reads = ['InspectA', 'InspectB'].map(
    (name): RuntimeTool => ({
      name,
      description: 'Inspect selected evidence',
      inputSchema: {
        type: 'object',
        properties: { attempt: { type: 'number' } },
        additionalProperties: false,
      },
      effects: { workspace: 'none', external: 'read' },
      async *execute() {
        yield* [];
        const data =
          mode === 'research'
            ? {
                sourceId: 'selected-source',
                contentHash: `page-${turn}`,
                text: `New material on page ${turn}`,
                cursor: turn,
              }
            : {
                state: mode === 'unknown-write' ? 'unknown' : 'unchanged',
                checkedAt: turn,
                requestId: `observation-${turn}`,
                operationId: 'original-operation',
              };
        return { content: JSON.stringify(data), data };
      },
    }),
  );
  const save: RuntimeTool = {
    name: 'SaveOnce',
    description: 'One uncertain native write',
    inputSchema: { type: 'object', properties: { attempt: { type: 'number' } } },
    effects: { workspace: 'none', external: 'write' },
    async *execute() {
      yield* [];
      writes++;
      return {
        content: 'Original response lost; read original-operation only.',
        isError: true,
        data: { operationId: 'original-operation', status: 'unknown' },
      };
    },
  };
  const runtime = await createRuntime({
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
    maxTurns: 55,
    toolRegistry: { createTools: () => [...reads, save] },
  });
  session = await runtime.createSession({ cwd: '/workspace' });
  try {
    const events = await collectBrowserEvents(
      session.send({
        text: 'Complete the current authorized assignment; retain unknown receipts.',
        executionPolicy: { allowedTools: ['InspectA', 'InspectB', 'SaveOnce'] },
      }),
    );
    const final = events.filter((event) => event.type === 'result').at(-1)!;
    if (mode === 'research' || mode === 'queued-input') {
      assert.notEqual(final.stopReason, 'task_stalled');
      assert.equal(final.isError, false, JSON.stringify(final));
    } else {
      assert.equal(final.stopReason, 'task_stalled');
      assert.equal(final.isError, true);
      assert.ok(turn < 40);
    }
    const diagnoses = traces.filter(
      (trace) => trace.name === 'tool.loop.diagnose' || trace.name === 'loop.diagnose',
    );
    assert.equal(diagnoses.length, mode === 'research' ? 0 : 1);
    assert.equal(writes, mode === 'unknown-write' ? 1 : 0);
    if (mode === 'unknown-write') {
      const original = events.find(
        (event) => event.type === 'tool_result' && event.toolName === 'SaveOnce',
      );
      assert.ok(JSON.stringify(original).includes('original-operation'));
    }
    if (mode === 'queued-input')
      assert.ok(
        model.requests.some((request) =>
          request.messages.some((message) => String(message.content).includes('New instruction:')),
        ),
      );
  } finally {
    await session.dispose();
    await runtime.dispose();
  }
}
