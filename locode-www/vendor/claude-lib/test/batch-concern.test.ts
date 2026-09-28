import { expect, it } from 'vitest';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import { createTestContainer, createTempWorkspace, runTool } from './helpers.js';
import {
  persistBatch,
  restoreBatch,
  verifyBatchItems,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';

const concern = 'Which approval rule is authoritative?';
const resolution = 'User confirmed rule A in the task decision.';
const value = { rule: 'A' };
const initial = (): BatchProgress => ({
  id: 'scope',
  objective: 'Implement approved rule',
  scopes: [{ id: 'scope', objective: 'Implement approved rule', targets: ['a.json'] }],
  settled: true,
  items: [
    {
      path: 'a.json',
      status: 'completed',
      reviewed: true,
      concern,
      expected: value,
      checks: [{ pointer: '/rule', equals: 'A' }],
      verification: {
        saved: true,
        valid: true,
        checksPassed: true,
        readback: 'matched',
        fingerprint: 'old-version',
        checkedAt: 1,
        details: [],
      },
    },
  ],
});
const verifier: RuntimeTool = {
  name: 'Verify',
  description: 'Read persisted evidence',
  inputSchema: {},
  taskVerification: {
    supports: () => true,
    read: async () => ({ expected: value, actual: value, valid: true, details: [] }),
  },
  async *execute() {
    yield* [];
    return { content: 'read' };
  },
};

it('does not resolve a separate external blocker or approve unchanged content by clearing a concern', async () => {
  const workspace = await createTempWorkspace();
  const container = createTestContainer({ cwd: workspace.cwd });
  const batch = initial();
  batch.items[0]!.status = 'blocked';
  batch.items[0]!.blocker = 'Missing deployment permission';
  container.appState.set({ ...container.appState.get(), batchProgress: batch });
  try {
    const result = await runTool(
      createTodoWriteTool(),
      { updates: [{ path: 'a.json', resolveConcern: { previous: concern, resolution } }] },
      container,
    );
    expect(result.result.isError).not.toBe(true);
    const current = container.appState.get().batchProgress!.items[0]!;
    expect(current.status).toBe('blocked');
    expect(current.blocker).toBe('Missing deployment permission');
    expect(current.reviewed).toBe(false);
  } finally {
    await workspace.cleanup();
  }
});

it('resolves the exact recorded concern with an audit, survives restore and requires fresh review', async () => {
  const workspace = await createTempWorkspace();
  const container = createTestContainer({ cwd: workspace.cwd });
  container.appState.set({ ...container.appState.get(), batchProgress: initial() });
  try {
    const update = await runTool(
      createTodoWriteTool(),
      { updates: [{ path: 'a.json', resolveConcern: { previous: concern, resolution } }] },
      container,
    );
    expect(update.result.isError).not.toBe(true);
    const batch = container.appState.get().batchProgress!;
    expect(batch.settled).toBe(false);
    expect(batch.items[0]!.concern).toBeUndefined();
    expect(batch.items[0]!.reviewed).toBe(false);
    expect(batch.items[0]!.concernResolutions).toEqual([
      expect.objectContaining({ concern, resolution, priorFingerprint: 'old-version' }),
    ]);
    expect(batch.items[0]!.expected).toEqual(value);
    expect(batch.items[0]!.checks).toEqual(initial().items[0]!.checks);
    await persistBatch(container.adapters.storage, container.sessionId, batch);
    const restored = (await restoreBatch(container.adapters.storage, container.sessionId))!;
    expect(restored).toEqual(batch);
    const services = {
      workspace: container.adapters.workspace,
      currentDirectory: workspace.cwd,
      abortSignal: container.abortController.signal,
    };
    await verifyBatchItems(restored, [verifier], services);
    expect(restored.items[0]!.status).toBe('in_progress');
    container.appState.set({ ...container.appState.get(), batchProgress: restored });
    await runTool(
      createTodoWriteTool(),
      { updates: [{ path: 'a.json', status: 'verify' }] },
      container,
    );
    const reviewed = container.appState.get().batchProgress!;
    await verifyBatchItems(reviewed, [verifier], services);
    expect(reviewed.items[0]!.status).toBe('completed');
    expect(reviewed.items[0]!.verification!.fingerprint).not.toBe('old-version');
  } finally {
    await workspace.cleanup();
  }
});

it.each([
  { resolveConcern: { previous: 'stale concern', resolution } },
  { resolveConcern: { previous: concern, resolution: '   ' } },
  { concern: 'Overwrite unresolved issue' },
])('rejects invalid resolution/overwrite atomically: %j', async (update) => {
  const workspace = await createTempWorkspace();
  const container = createTestContainer({ cwd: workspace.cwd });
  container.appState.set({ ...container.appState.get(), batchProgress: initial() });
  try {
    const before = structuredClone(container.appState.get());
    const result = await runTool(
      createTodoWriteTool(),
      {
        todos: [{ content: 'must not apply', status: 'completed' }],
        updates: [{ path: 'a.json', ...update }],
      },
      container,
    );
    expect(result.result.isError).toBe(true);
    expect(container.appState.get()).toEqual(before);
  } finally {
    await workspace.cleanup();
  }
});

it('allows replacing a resolved issue while preserving the new decision and independent targets', async () => {
  const workspace = await createTempWorkspace();
  const container = createTestContainer({ cwd: workspace.cwd });
  const batch = initial();
  batch.items.push({ path: 'b.json', status: 'completed', checks: [] });
  container.appState.set({ ...container.appState.get(), batchProgress: batch });
  try {
    const result = await runTool(
      createTodoWriteTool(),
      {
        updates: [
          {
            path: 'a.json',
            resolveConcern: { previous: concern, resolution },
            concern: 'Need owner confirmation',
          },
        ],
      },
      container,
    );
    expect(result.result.isError).not.toBe(true);
    const current = container.appState.get().batchProgress!;
    expect(current.items[0]!.concern).toBe('Need owner confirmation');
    expect(current.items[0]!.concernResolutions).toHaveLength(1);
    expect(current.items[1]).toEqual(batch.items[1]);
  } finally {
    await workspace.cleanup();
  }
});
