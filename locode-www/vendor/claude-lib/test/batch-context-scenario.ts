import assert from 'node:assert/strict';
import type { BatchProgress } from '../packages/core/src/runtime/batchProgress.js';
import type { AgentRuntime, CreateRuntimeOptions } from '../packages/core/src/runtime/types.js';
import { persistBatch, restoreBatch } from '../packages/core/src/runtime/batchProgress.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

export function largeBatch(): BatchProgress {
  const paths = Array.from(
    { length: 120 },
    (_, i) => `artifact-${String(i).padStart(3, '0')}.json`,
  );
  return {
    id: 'phase-0',
    objective: 'Review scope '.repeat(40),
    settled: true,
    scopes: Array.from({ length: 12 }, (_, i) => ({
      id: `phase-${i}`,
      objective: i === 0 ? 'Review scope '.repeat(40) : `Phase ${i} goal`,
      targets: paths.slice(i * 10, i * 10 + 10),
    })),
    items: paths.map((path, i) => ({
      path,
      status: i < 3 ? 'in_progress' : 'blocked',
      concern: 'Unresolved decision '.repeat(40) + `DECISION_END_${i}`,
      ...(i >= 3 ? { blocker: 'External decision needed '.repeat(40) } : {}),
      checks: [{ pointer: '/description', contains: `PREDICATE_${i} ` + 'condition '.repeat(400) }],
      expected: { description: `EXPECTED_${i}` },
      verification: {
        saved: false,
        valid: false,
        checksPassed: false,
        readback: 'unknown',
        checkedAt: 1,
        fingerprint: `revision-${i}`,
        details: ['Uncertain save '.repeat(80) + `EVIDENCE_END_${i}`, 'Needs independent readback'],
      },
    })),
  };
}

/** Inspect one deep checkpoint through the actual engine, without leaking unrelated full records. */
export async function verifyBatchContextRequests(
  createRuntime: (options: CreateRuntimeOptions) => AgentRuntime | Promise<AgentRuntime>,
) {
  const batch = largeBatch();
  const storage = createMemoryStorageAdapter();
  const sessionId = 'batch-context';
  await persistBatch(storage, sessionId, batch);
  const requests: string[] = [];
  const model = new ScriptedBrowserModel(async (request) => {
    requests.push(JSON.stringify(request));
    const input =
      requests.length === 1
        ? { list: { kind: 'targets', offset: 100, limit: 2 } }
        : requests.length === 2
          ? { inspect: 'artifact-101.json' }
          : undefined;
    return browserStreamEvents(
      input
        ? [
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: `todo-${requests.length}`,
              name: 'TodoWrite',
              inputDelta: JSON.stringify(input),
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]
        : [{ type: 'error', error: new Error('End bounded fixture after inspect') }],
    );
  });
  const workspace = createMemoryWorkspaceAdapter();
  const runtime = await createRuntime({
    adapters: { model, storage, workspace, permissions: browserAutoPermission() },
    toolRegistry: { createTools: () => [createTodoWriteTool()] },
    maxTurns: 4,
  });
  try {
    const session = await runtime.createSession({ sessionId, cwd: workspace.cwd(), resume: true });
    await collectBrowserEvents(
      session.send('Read two checkpoint summaries, then inspect target 101.'),
    );
    assert.equal(requests.length, 3);
    assert.ok(requests[0]!.includes('needsDecisionTotal'));
    for (const content of requests.slice(0, 2)) {
      assert.ok(!content.includes('PREDICATE_'));
      assert.ok(!content.includes('EXPECTED_'));
      assert.ok(!content.includes('EVIDENCE_END_'));
    }
    assert.ok(requests[1]!.includes('artifact-100.json'));
    assert.ok(requests[1]!.includes('artifact-101.json'));
    assert.ok(!requests[1]!.includes('artifact-102.json'));
    assert.ok(requests[2]!.includes('EXPECTED_101'));
    assert.ok(requests[2]!.includes('PREDICATE_101'));
    assert.ok(requests[2]!.includes('EVIDENCE_END_101'));
    assert.ok(!requests[2]!.includes('EXPECTED_100'));
    const restored = await restoreBatch(storage, sessionId);
    // prepareForRun clears the optional resume checkpoint; all other ledger fields stay exact.
    assert.equal(restored?.checkpoint, undefined);
    if (restored) delete restored.checkpoint;
    assert.deepEqual(restored, batch);
  } finally {
    await runtime.dispose();
  }
}
