import { expect, it } from 'vitest';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { fingerprint } from '../packages/core/src/runtime/batchValues.js';
import {
  persistBatch,
  restoreBatch,
  selectBatchTargets,
  settleCompletedBatch,
  updateBatchTargets,
  verifyBatchTargets,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import { admitRuntimeToolCall } from '../packages/core/src/tools/toolInputAdmission.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { createMemoryWorkspaceAdapter } from './browserHarness.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  ScriptedBrowserModel,
} from './browserHarness.js';
import { createClaudeCodeAgentRuntime } from '../packages/core/src/runtime/createRuntime.js';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/index.js';

it.each([
  { checkpoint: { reason: 'Old instruction' } },
  { batch: { id: 'old', objective: 'Old', targets: ['a.md'], requirementSource: 'a.md' } },
  { batch: { id: 'old', objective: 'Old', targets: ['a.md'], requirementIds: ['T01'] } },
  { batch: { id: 'old', objective: 'Old', targets: ['a.md'], requirementAllocations: [] } },
  { list: { kind: 'requirements' } },
])(
  'rejects retired TodoWrite input in schema admission and direct execution (%j)',
  async (input) => {
    const tool = createTodoWriteTool();
    expect(() => admitRuntimeToolCall({ id: 'old', name: tool.name, input }, [tool])).toThrow();
    const step = await tool
      .execute(input, {
        services: {
          appState: {
            get: () => {
              throw new Error('No state may be read');
            },
          },
        },
      } as never)
      .next();
    expect(step).toMatchObject({ done: true, value: { isError: true } });
  },
);

it.each([false, true])(
  'reads a current dependency on a clone without rewriting historical work (failure: %s)',
  async (failure) => {
    const storage = createMemoryStorageAdapter();
    const workspace = createMemoryWorkspaceAdapter();
    const old = {
      path: 'resource://upstream',
      status: 'completed' as const,
      reviewed: true,
      expected: { value: true },
      checks: [{ pointer: '/value', equals: true }],
      verification: {
        saved: true,
        valid: true,
        checksPassed: true,
        readback: 'matched' as const,
        fingerprint: await fingerprint({ value: true }),
        checkedAt: 1,
        details: ['Old observation'],
      },
    };
    const unrelated = {
      path: 'resource://historical-dependent',
      status: 'completed' as const,
      reviewed: true,
      checks: [{ pointer: '/ok', equals: true }],
      dependencies: [old.path],
      verification: {
        ...old.verification,
        fingerprint: 'old-dependent',
        dependencies: { [old.path]: 'stale' },
      },
    };
    const current = {
      path: 'resource://current',
      status: 'in_progress' as const,
      reviewed: true,
      checks: [{ pointer: '/value', equalsFrom: { target: old.path, pointer: '/value' } }],
      dependencies: [old.path],
      expected: { value: true },
    };
    const batch = {
      id: 'now',
      objective: 'Only current work',
      scopes: [
        { id: 'history', objective: 'Old work', targets: [old.path, unrelated.path] },
        { id: 'now', objective: 'Only current work', targets: [current.path] },
      ],
      items: [old, unrelated, current],
      settled: false,
      checkpoint: { reason: 'Old model pause', requestedAt: 1 },
      requirements: { source: 'deleted-plan.md', selectedIds: ['T01'], error: 'Old failure' },
    };
    const retained = structuredClone(batch);
    const reads: string[] = [];
    const reader: RuntimeTool = {
      name: 'NativeRead',
      description: '',
      inputSchema: {},
      taskVerification: {
        targetKind: 'resource',
        supports: () => true,
        read: async (path) => {
          reads.push(path);
          if (failure && path === old.path)
            throw new Error('Fresh dependency observation unavailable');
          return { expected: { value: true }, actual: { value: true }, valid: true, details: [] };
        },
      },
      async *execute() {
        return { content: 'Read only' };
      },
    };
    await verifyBatchTargets(
      batch,
      [reader],
      {
        workspace,
        currentDirectory: workspace.cwd(),
        abortSignal: new AbortController().signal,
      },
      { requestedPaths: [current.path], activePaths: new Set([current.path]) },
    );
    expect(batch.items.slice(0, 2)).toEqual(retained.items.slice(0, 2));
    expect(batch.checkpoint).toEqual(retained.checkpoint);
    expect(batch.requirements).toEqual(retained.requirements);
    expect(reads).not.toContain(unrelated.path);
    expect(batch.items[2]!.status).toBe(failure ? 'in_progress' : 'completed');
    const selected = selectBatchTargets(batch, new Set([current.path]))!;
    expect(selected.scopes).toEqual([batch.scopes[1]]);
    expect(selected.items).toHaveLength(1);
    expect(selectBatchTargets(batch, new Set())).toBeUndefined();
    // An unfinished historical target cannot become globally settled through a current view.
    batch.items[1]!.status = 'pending' as never;
    settleCompletedBatch(batch, new Set([current.path]));
    expect(batch.settled).toBe(false);
    batch.items[1]!.status = 'completed' as never;
    settleCompletedBatch(batch, new Set([current.path]));
    expect(batch.settled).toBe(false);
    await persistBatch(storage, 'owned', batch);
    const restored = await restoreBatch(storage, 'owned');
    expect((restored as unknown as typeof batch).requirements).toEqual(retained.requirements);
    expect((restored as unknown as typeof batch).checkpoint).toEqual(retained.checkpoint);
  },
);

it.each(['claude', 'pi'] as const)(
  '%s keeps inspect/list results after selecting targets and recovers from a retired checkpoint call',
  async (engine) => {
    const createRuntime = engine === 'claude' ? createClaudeCodeAgentRuntime : createPiAgentRuntime;
    const storage = createMemoryStorageAdapter();
    const workspace = createMemoryWorkspaceAdapter();
    const calls = [
      { checkpoint: { reason: 'Obsolete history instruction' } },
      {
        batch: { id: 'current', objective: 'Inspect current saved output', targets: ['a.json'] },
        updates: [{ path: 'a.json', status: 'verify', checks: [{ pointer: '/ok', equals: true }] }],
      },
      { inspect: 'a.json' },
      { list: { kind: 'targets', offset: 0, limit: 1 } },
    ];
    let index = 0;
    const model = new ScriptedBrowserModel(async () => {
      const input = calls[index++];
      return browserStreamEvents(
        input
          ? [
              {
                type: 'tool_use_delta',
                index: 0,
                toolUseId: 'todo-' + index,
                name: 'TodoWrite',
                inputDelta: JSON.stringify(input),
              },
              { type: 'message_stop', stopReason: 'tool_calls' },
            ]
          : [
              { type: 'text_delta', text: 'Saved output inspected.' },
              { type: 'message_stop', stopReason: 'stop' },
            ],
      );
    });
    const verifier: RuntimeTool = {
      name: 'ReadSaved',
      description: '',
      inputSchema: {},
      taskVerification: {
        supports: (path) => path === 'a.json',
        read: async () => ({
          expected: { ok: true },
          actual: { ok: true },
          valid: true,
          details: [],
        }),
      },
      async *execute() {
        return { content: 'Read only' };
      },
    };
    const runtime = await createRuntime({
      adapters: { storage, workspace, model, permissions: browserAutoPermission() },
      toolRegistry: { createTools: () => [createTodoWriteTool(), verifier] },
      maxTurns: 10,
    });
    try {
      const session = await runtime.createSession({
        sessionId: 'inspection-' + engine,
        cwd: workspace.cwd(),
      });
      const events = await collectBrowserEvents(
        session.send('Verify and inspect this saved output, then finish.'),
      );
      expect(events.findLast((event) => event.type === 'result')).toMatchObject({
        isError: false,
        stopReason: 'task_verified',
      });
      expect(model.requests).toHaveLength(5);
      const messages = await session.getMessages();
      const inspected = messages.find(
        (message) => message.role === 'tool' && message.toolCallId === 'todo-3',
      )!;
      expect(JSON.parse(inspected.content)).toMatchObject({
        path: 'a.json',
        expected: { ok: true },
        checks: [{ pointer: '/ok', equals: true }],
      });
      const listing = messages.find(
        (message) => message.role === 'tool' && message.toolCallId === 'todo-4',
      )!;
      expect(JSON.parse(listing.content)).toMatchObject({
        kind: 'targets',
        total: 1,
        offset: 0,
        limit: 1,
        hasMore: false,
      });
      expect(
        events.some((event) => event.type === 'result' && event.stopReason === 'batch_checkpoint'),
      ).toBe(false);
    } finally {
      await runtime.dispose();
    }
  },
);

// Native allocation changes identity, never the authorization or membership of another task.
it('follows current native identity corrections while keeping historical corrections inactive', () => {
  const selected = new Set(['table.db.json', 'another-current.api.json']);
  const result = {
    databaseAllocation: {
      coverage: [
        {
          planningTarget: 'table.db.json',
          nativeTargets: [
            'locode-db://draft/db/1',
            'locode-db://metadata/db/2',
            'locode-db://physical/db/2',
          ],
        },
        { planningTarget: 'history.db.json', nativeTargets: ['locode-db://draft/other/3'] },
      ],
    },
  };
  expect(updateBatchTargets(selected, { allocateDatabase: {} }, result)).toBe(true);
  expect([...selected]).toEqual([
    'another-current.api.json',
    'locode-db://draft/db/1',
    'locode-db://metadata/db/2',
    'locode-db://physical/db/2',
  ]);
  const unrelated = new Set<string>();
  expect(updateBatchTargets(unrelated, { allocateDatabase: {} }, result)).toBe(false);
  expect(unrelated.size).toBe(0);
});
