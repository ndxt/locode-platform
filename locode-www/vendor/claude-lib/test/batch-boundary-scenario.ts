import assert from 'node:assert/strict';
import type { AgentRuntime, CreateRuntimeOptions } from '../packages/core/src/runtime/types.js';
import {
  persistBatch,
  restoreBatch,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

/** The real engines must stop dispatch, persist all 15 targets/R01-R12, and resume only on send. */
export async function verifyBatchBoundary(
  createRuntime: (options: CreateRuntimeOptions) => AgentRuntime | Promise<AgentRuntime>,
) {
  const storage = createMemoryStorageAdapter();
  const workspace = createMemoryWorkspaceAdapter();
  const sessionId = 'bounded-task';
  const paths = ['plan.json', ...Array.from({ length: 14 }, (_, i) => `target-${i + 1}.json`)];
  const batch: BatchProgress = {
    id: 'full-task',
    objective: 'Keep the agreed task',
    scopes: [{ id: 'full-task', objective: 'Keep the agreed task', targets: paths }],
    items: paths.map((path) => ({ path, status: 'pending', checks: [] })),
    requirements: {
      source: 'plan.json',
      knownIds: Array.from({ length: 12 }, (_, i) => `R${String(i + 1).padStart(2, '0')}`),
      rows: Array.from({ length: 12 }, (_, i) => ({
        id: `R${String(i + 1).padStart(2, '0')}`,
        criterion: `Full requirement ${i + 1}`,
        revision: `requirement-${i + 1}`,
        checks: [],
      })),
    },
  };
  await persistBatch(storage, sessionId, batch);
  const actual = { id: 'original', saved: true };
  const writes: string[] = [];
  const reader: RuntimeTool = {
    name: 'Read',
    description: 'Isolated saved artifact',
    inputSchema: { type: 'object' },
    effects: { workspace: 'read' },
    taskVerification: {
      supports: (path) => path.endsWith('.json'),
      read: async () => ({ expected: actual, actual, valid: true, details: [] }),
    },
    async *execute() {
      yield* [];
      writes.push('unexpected');
      return { content: 'unexpected' };
    },
  };
  let turn = 0;
  const model = new ScriptedBrowserModel(async () => {
    turn++;
    return browserStreamEvents([
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `checkpoint-${turn}`,
        name: 'TodoWrite',
        inputDelta: JSON.stringify({
          updates: [
            {
              path: `target-${turn}.json`,
              status: 'verify',
              checks: [{ pointer: '/id', equals: 'original' }],
            },
          ],
          checkpoint: { reason: 'One agreed target processed; stop before the next batch' },
        }),
      },
      // A provider may return multiple tools together. This one must get a cancellation result.
      {
        type: 'tool_use_delta',
        index: 1,
        toolUseId: `queued-${turn}`,
        name: 'Read',
        inputDelta: '{}',
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]);
  });
  const options: CreateRuntimeOptions = {
    adapters: { storage, model, workspace, permissions: browserAutoPermission() },
    toolRegistry: { createTools: () => [createTodoWriteTool(), reader] },
    maxTurns: 8,
  };
  for (let run = 1; run <= 2; run++) {
    const runtime = await createRuntime(options);
    try {
      const session = await runtime.createSession({
        sessionId,
        cwd: workspace.cwd(),
        resume: true,
      });
      const events = await collectBrowserEvents(
        session.send(
          run === 1
            ? 'Only the first target, then checkpoint'
            : 'Continue one more target, then checkpoint',
        ),
      );
      const result = events.findLast((e) => e.type === 'result');
      assert.equal(result?.stopReason, 'batch_checkpoint', JSON.stringify(result));
      assert.equal(result?.isError, false);
      assert.equal(model.requests.length, run, 'No completion reminder or further model call');
      assert.deepEqual(writes, [], 'No queued tool executed');
      assert.ok(
        events.some((e) => e.type === 'tool_result' && e.errorCode === 'BATCH_CHECKPOINT_REACHED'),
      );
      const restored = (await restoreBatch(storage, sessionId))!;
      assert.equal(restored.items.length, 15);
      assert.equal(restored.requirements?.knownIds.length, 12);
      assert.equal(restored.requirements?.rows.length, 12);
      assert.equal(
        restored.requirements?.rows.every((r) => r.checks.length === 0),
        true,
      );
      assert.equal(restored.settled === true, false);
      assert.ok(restored.checkpoint);
      assert.equal(restored.items.filter((i) => i.status === 'completed').length, run);
      assert.equal(restored.items.at(-1)?.status, 'pending');
    } finally {
      await runtime.dispose();
    }
  }
}
