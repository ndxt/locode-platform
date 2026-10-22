import { expect, it, vi } from 'vitest';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import {
  batchCheckpointKey,
  persistBatch,
  restoreBatch,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';
import { createClaudeCodeAgentRuntime } from '../packages/core/src/runtime/createRuntime.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import { admitRuntimeToolCall } from '../packages/core/src/tools/toolInputAdmission.js';
import { RuntimeAppStateStore } from '../packages/core/src/runtime/RuntimeAppState.js';
import { commitAtomicTextWrite } from '../packages/core/src/tools/file/atomicTextWrite.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/index.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

function historicalBatch(count = 1): BatchProgress {
  const targets = Array.from({ length: count }, (_, index) => `history/${index}.json`);
  return {
    id: 'history',
    objective: 'Preserve unfinished historical work',
    scopes: [{ id: 'history', objective: 'Preserve unfinished historical work', targets }],
    items: targets.map((path) => ({
      path,
      status: 'in_progress',
      checks: [],
      expected: { content: 'historical frozen content '.repeat(100) },
      verification: undefined,
    })),
    settled: false,
  };
}

it.each(['claude', 'pi'] as const)(
  '%s avoids ledger rewrites for unrelated read, ordinary todos and a later conversation',
  async (engine) => {
    const storage = createMemoryStorageAdapter();
    const workspace = createMemoryWorkspaceAdapter();
    const sessionId = 'unrelated-ledger-' + engine;
    const original = historicalBatch(100);
    await storage.writeAgentMetadata(
      batchCheckpointKey(sessionId),
      { version: 1, batch: original },
      sessionId,
    );
    let writes = 0;
    let bytes = 0;
    let reads = 0;
    let verificationReads = 0;
    const write = storage.writeAgentMetadata.bind(storage);
    storage.writeAgentMetadata = async (key, value, owner) => {
      if (key === batchCheckpointKey(sessionId)) {
        writes++;
        bytes += Buffer.byteLength(JSON.stringify(value));
      }
      await write(key, value, owner);
    };
    const read = storage.readAgentMetadata.bind(storage);
    storage.readAgentMetadata = async (key) => {
      if (key === batchCheckpointKey(sessionId)) reads++;
      return read(key);
    };
    const script = [
      { name: 'Read', input: {} },
      {
        name: 'TodoWrite',
        input: {
          todos: [
            { content: 'Answer current question', status: 'completed', activeForm: 'Answering' },
          ],
        },
      },
      undefined,
      undefined,
    ];
    let index = 0;
    const model = new ScriptedBrowserModel(async () => {
      const call = script[index++];
      return browserStreamEvents(
        call
          ? [
              {
                type: 'tool_use_delta',
                index: 0,
                toolUseId: 'context-' + index,
                name: call.name,
                inputDelta: JSON.stringify(call.input),
              },
              { type: 'message_stop', stopReason: 'tool_calls' },
            ]
          : [
              { type: 'text_delta', text: 'Current question answered.' },
              { type: 'message_stop', stopReason: 'stop' },
            ],
      );
    });
    const reader: RuntimeTool = {
      name: 'Read',
      description: 'Read unrelated context',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      taskVerification: {
        supports: () => true,
        read: async () => {
          verificationReads++;
          throw new Error('Unrelated history must not be verified');
        },
      },
      async *execute() {
        return { content: 'Current unrelated context.' };
      },
    };
    const createRuntime = engine === 'claude' ? createClaudeCodeAgentRuntime : createPiAgentRuntime;
    const start = performance.now();
    const runtime = await createRuntime({
      adapters: { storage, workspace, model, permissions: browserAutoPermission() },
      toolRegistry: { createTools: () => [createTodoWriteTool(), reader] },
      maxTurns: 10,
    });
    try {
      const session = await runtime.createSession({
        sessionId,
        cwd: workspace.cwd(),
        resume: true,
      });
      for (const message of [
        'Read current context and answer my question.',
        'Explain the answer.',
      ]) {
        const events = await collectBrowserEvents(session.send(message));
        expect(
          events.findLast((event) => event.type === 'result'),
          JSON.stringify(events),
        ).toMatchObject({ isError: false });
      }
      const elapsedMs = performance.now() - start;
      expect((await read(batchCheckpointKey(sessionId)))!.batch).toEqual(original);
      expect(verificationReads).toBe(0);
      expect(model.requests).toHaveLength(4);
      console.log(
        'LEDGER_PERSISTENCE_METRICS ' +
          JSON.stringify({ engine, writes, bytes, reads, verificationReads, elapsedMs }),
      );
      if (!process.env.LEDGER_BASELINE) expect(writes).toBe(0);
    } finally {
      await runtime.dispose();
    }
  },
);

it('deduplicates unchanged snapshots but saves every in-place mutation and new ledger object', async () => {
  const storage = createMemoryStorageAdapter();
  const write = vi.spyOn(storage, 'writeAgentMetadata');
  const batch = historicalBatch();
  for (let index = 0; index < 20; index++) await persistBatch(storage, 'same', batch);
  expect(write).toHaveBeenCalledTimes(1);
  batch.items[0]!.expected = { content: 'New frozen intent' };
  await persistBatch(storage, 'same', batch);
  expect(write).toHaveBeenCalledTimes(2);
  expect((await restoreBatch(storage, 'same'))!.items[0]!.expected).toEqual(
    batch.items[0]!.expected,
  );
  await persistBatch(storage, 'same', structuredClone(batch));
  expect(write).toHaveBeenCalledTimes(3);
});

it.each([false, true])(
  'invalidates a successful snapshot after a failed write (committed: %s)',
  async (commitBeforeReject) => {
    const storage = createMemoryStorageAdapter();
    const actualWrite = storage.writeAgentMetadata.bind(storage);
    let fail = false;
    const write = vi.fn(async (...args: Parameters<typeof actualWrite>) => {
      if (fail) {
        fail = false;
        if (commitBeforeReject) await actualWrite(...args);
        throw new Error('Storage unavailable');
      }
      return actualWrite(...args);
    });
    storage.writeAgentMetadata = write;
    const batch = historicalBatch();
    const original = structuredClone(batch);
    await persistBatch(storage, 'failed', batch);
    batch.items[0]!.expected = 'possibly committed new content';
    fail = true;
    await expect(persistBatch(storage, 'failed', batch)).rejects.toThrow('Storage unavailable');
    batch.items[0]!.expected = structuredClone(original.items[0]!.expected);
    await persistBatch(storage, 'failed', batch);
    expect(write).toHaveBeenCalledTimes(3);
    expect(await restoreBatch(storage, 'failed')).toEqual(original);
  },
);

it('never shares a successful signature across storage adapters or session identities', async () => {
  const first = createMemoryStorageAdapter();
  const second = createMemoryStorageAdapter();
  const firstWrite = vi.spyOn(first, 'writeAgentMetadata');
  const secondWrite = vi.spyOn(second, 'writeAgentMetadata');
  const batch = historicalBatch();
  await persistBatch(first, 'one', batch);
  await persistBatch(first, 'two', batch);
  await persistBatch(second, 'one', batch);
  await persistBatch(first, 'one', batch);
  expect(firstWrite).toHaveBeenCalledTimes(3);
  expect(secondWrite).toHaveBeenCalledTimes(1);
  expect(await restoreBatch(first, 'one')).toEqual(batch);
  expect(await restoreBatch(first, 'two')).toEqual(batch);
  expect(await restoreBatch(second, 'one')).toEqual(batch);
});

it('re-saves an earlier object after a different ledger object replaced the same storage key', async () => {
  const storage = createMemoryStorageAdapter();
  const write = vi.spyOn(storage, 'writeAgentMetadata');
  const first = historicalBatch();
  const second = historicalBatch();
  second.items[0]!.expected = 'Different object replaced the checkpoint';
  await persistBatch(storage, 'replacement', first);
  await persistBatch(storage, 'replacement', second);
  await persistBatch(storage, 'replacement', first);
  expect(write).toHaveBeenCalledTimes(3);
  expect(await restoreBatch(storage, 'replacement')).toEqual(first);
});

it('does not trust separate ledger objects written concurrently to the same storage key', async () => {
  const storage = createMemoryStorageAdapter();
  const actualWrite = storage.writeAgentMetadata.bind(storage);
  const completions: Array<() => void> = [];
  let writes = 0;
  storage.writeAgentMetadata = async (...args) => {
    writes++;
    const call = writes;
    await actualWrite(...args);
    if (call <= 2)
      await new Promise<void>((resolve) => {
        completions.push(resolve);
      });
  };
  const first = historicalBatch();
  const second = historicalBatch();
  second.items[0]!.expected = 'Second object snapshot';
  const one = persistBatch(storage, 'shared-key', first);
  await vi.waitFor(() => expect(completions).toHaveLength(1));
  const two = persistBatch(storage, 'shared-key', second);
  await vi.waitFor(() => expect(completions).toHaveLength(2));
  completions[1]!();
  await two;
  completions[0]!();
  await one;
  await persistBatch(storage, 'shared-key', first);
  expect(writes).toBe(3);
  expect(await restoreBatch(storage, 'shared-key')).toEqual(first);
});

it.each([false, true])(
  'does not seed a stale restore when another write overlaps it (write started first: %s)',
  async (writeFirst) => {
    const storage = createMemoryStorageAdapter();
    const first = historicalBatch();
    await persistBatch(storage, 'restore-race', first);
    const actualRead = storage.readAgentMetadata.bind(storage);
    const actualWrite = storage.writeAgentMetadata.bind(storage);
    let releaseRead!: () => void;
    let releaseWrite!: () => void;
    let readCaptured = false;
    let writeStarted = false;
    let writes = 0;
    storage.readAgentMetadata = async (key) => {
      const captured = structuredClone(await actualRead(key));
      readCaptured = true;
      await new Promise<void>((resolve) => {
        releaseRead = resolve;
      });
      return captured;
    };
    storage.writeAgentMetadata = async (...args) => {
      writes++;
      if (writes === 1 && writeFirst) {
        writeStarted = true;
        await new Promise<void>((resolve) => {
          releaseWrite = resolve;
        });
      }
      await actualWrite(...args);
    };
    const replacement = historicalBatch();
    replacement.items[0]!.expected = 'Replacement completed while a prior read was pending';
    let saving: Promise<void> | undefined;
    if (writeFirst) {
      saving = persistBatch(storage, 'restore-race', replacement);
      await vi.waitFor(() => expect(writeStarted).toBe(true));
    }
    const restoring = restoreBatch(storage, 'restore-race');
    await vi.waitFor(() => expect(readCaptured).toBe(true));
    if (writeFirst) releaseWrite();
    else saving = persistBatch(storage, 'restore-race', replacement);
    await saving;
    releaseRead();
    const staleRead = (await restoring)!;
    expect(staleRead).toEqual(first);
    await persistBatch(storage, 'restore-race', staleRead);
    expect(writes).toBe(2);
    expect((await actualRead(batchCheckpointKey('restore-race')))!.batch).toEqual(first);
  },
);

it('seeds only the newly restored ledger and refreshes after external changes', async () => {
  const storage = createMemoryStorageAdapter();
  const original = historicalBatch();
  await persistBatch(storage, 'restore', original);
  const restored = (await restoreBatch(storage, 'restore'))!;
  const write = vi.spyOn(storage, 'writeAgentMetadata');
  await persistBatch(storage, 'restore', restored);
  expect(write).not.toHaveBeenCalled();
  const external = historicalBatch();
  external.items[0]!.expected = { content: 'Externally recovered checkpoint' };
  await storage.writeAgentMetadata(
    batchCheckpointKey('restore'),
    { version: 1, batch: external },
    'restore',
  );
  const fresh = (await restoreBatch(storage, 'restore'))!;
  expect(fresh).toEqual(external);
  await persistBatch(storage, 'restore', fresh);
  expect(write).toHaveBeenCalledTimes(1);
  fresh.items[0]!.reviewed = true;
  await persistBatch(storage, 'restore', fresh);
  expect(write).toHaveBeenCalledTimes(2);
});

it('treats restored business evidence as a historical view without rewriting the original receipt', async () => {
  const storage = createMemoryStorageAdapter();
  const batch = historicalBatch();
  batch.businessEvidence = [
    {
      target: batch.items[0]!.path,
      layer: 'runtime',
      source: 'platform-readback',
      evidenceId: 'original-receipt',
      fingerprint: 'original-fingerprint',
      checkedAt: 1,
      state: 'passed',
    },
  ];
  await persistBatch(storage, 'evidence', batch);
  const original = structuredClone(await storage.readAgentMetadata(batchCheckpointKey('evidence')));
  const restored = (await restoreBatch(storage, 'evidence'))!;
  expect(restored.businessEvidence![0]!.historical).toBe(true);
  const write = vi.spyOn(storage, 'writeAgentMetadata');
  await persistBatch(storage, 'evidence', restored);
  expect(write).not.toHaveBeenCalled();
  expect(await storage.readAgentMetadata(batchCheckpointKey('evidence'))).toEqual(original);
  expect((original!.batch as BatchProgress).businessEvidence![0]!.historical).toBeUndefined();
});

it('preserves raw undefined, sparse arrays, shared references, key ordering and cycles', async () => {
  const storage = createMemoryStorageAdapter();
  const batch = historicalBatch() as BatchProgress & { raw?: unknown };
  const shared = { undefinedSlot: undefined };
  const raw = { first: shared, second: shared, sparse: new Array(2) } as Record<string, unknown>;
  raw.cycle = raw;
  batch.raw = raw;
  const write = vi.spyOn(storage, 'writeAgentMetadata');
  await persistBatch(storage, 'raw', batch);
  await persistBatch(storage, 'raw', batch);
  expect(write).toHaveBeenCalledTimes(1);
  (raw.sparse as unknown[])[0] = undefined;
  await persistBatch(storage, 'raw', batch);
  delete shared.undefinedSlot;
  await persistBatch(storage, 'raw', batch);
  raw.second = {};
  await persistBatch(storage, 'raw', batch);
  delete raw.first;
  raw.first = shared;
  await persistBatch(storage, 'raw', batch);
  expect(write).toHaveBeenCalledTimes(5);
  expect(await restoreBatch(storage, 'raw')).toEqual(batch);
});

it('conservatively writes uncommon structured values instead of dropping them through JSON equality', async () => {
  const storage = createMemoryStorageAdapter();
  const batch = historicalBatch() as BatchProgress & { raw?: unknown };
  batch.raw = new Map([['observed', new Date(0)]]);
  const write = vi.spyOn(storage, 'writeAgentMetadata');
  await persistBatch(storage, 'structured', batch);
  await persistBatch(storage, 'structured', batch);
  expect(write).toHaveBeenCalledTimes(2);
  expect(await restoreBatch(storage, 'structured')).toEqual(batch);
});

it('does not trust overlapping writes whose commit and completion orders differ', async () => {
  const storage = createMemoryStorageAdapter();
  const actualWrite = storage.writeAgentMetadata.bind(storage);
  const completions: Array<() => void> = [];
  const write = vi.fn(async (...args: Parameters<typeof actualWrite>) => {
    await actualWrite(...args);
    await new Promise<void>((resolve) => {
      completions.push(resolve);
    });
  });
  storage.writeAgentMetadata = write;
  const batch = historicalBatch();
  const one = persistBatch(storage, 'concurrent', batch);
  await vi.waitFor(() => expect(completions).toHaveLength(1));
  batch.items[0]!.expected = 'Second snapshot';
  const two = persistBatch(storage, 'concurrent', batch);
  await vi.waitFor(() => expect(completions).toHaveLength(2));
  completions[1]!();
  await two;
  completions[0]!();
  await one;
  batch.items[0]!.expected = historicalBatch().items[0]!.expected;
  const retry = persistBatch(storage, 'concurrent', batch);
  await vi.waitFor(() => expect(completions).toHaveLength(3));
  completions[2]!();
  await retry;
  expect(write).toHaveBeenCalledTimes(3);
  expect(await restoreBatch(storage, 'concurrent')).toEqual(batch);
});

it('ordinary todos retains the ledger object and never reconciles unrelated historical evidence', async () => {
  const batch = historicalBatch();
  const state = new RuntimeAppStateStore({
    permissionMode: 'default',
    todos: [],
    batchProgress: batch,
  });
  const step = await createTodoWriteTool()
    .execute({ todos: [{ content: 'Answer', status: 'completed' }] }, {
      services: { appState: state },
    } as never)
    .next();
  expect(step.done).toBe(true);
  expect(step.value.isError).not.toBe(true);
  expect(state.get().batchProgress).toBe(batch);
});

it('admits ten TodoWrite target updates and rejects eleven at the real schema boundary', async () => {
  const tool = createTodoWriteTool();
  const paths = Array.from({ length: 11 }, (_, index) => `target-${index}.json`);
  const input = {
    batch: { id: 'ten', objective: 'Update ten targets', targets: paths },
    updates: paths.slice(0, 10).map((path) => ({ path, status: 'in_progress' })),
  };
  expect(() => admitRuntimeToolCall({ id: 'ten', name: tool.name, input }, [tool])).not.toThrow();
  const state = new RuntimeAppStateStore({ permissionMode: 'default', todos: [] });
  const step = await tool.execute(input, { services: { appState: state } } as never).next();
  expect(step.done).toBe(true);
  expect(step.value.isError).not.toBe(true);
  expect(
    state.get().batchProgress!.items.filter((item) => item.status === 'in_progress'),
  ).toHaveLength(10);
  input.updates.push({ path: paths[10]!, status: 'in_progress' });
  expect(() => admitRuntimeToolCall({ id: 'eleven', name: tool.name, input }, [tool])).toThrow();
});

it.each([
  { engine: 'claude', failIntent: false },
  { engine: 'pi', failIntent: false },
  { engine: 'claude', failIntent: true },
  { engine: 'pi', failIntent: true },
] as const)(
  '$engine persists intent before a real write and evidence afterwards (intent failure: $failIntent)',
  async ({ engine, failIntent }) => {
    const storage = createMemoryStorageAdapter();
    const workspace = createMemoryWorkspaceAdapter({ 'durable.json': '{"version":1}' });
    const sessionId = `durable-${engine}-${failIntent}`;
    const intended = { version: 2 };
    const key = batchCheckpointKey(sessionId);
    const actualMetadataWrite = storage.writeAgentMetadata.bind(storage);
    let failureInjected = false;
    storage.writeAgentMetadata = async (id, value, owner) => {
      const batch = value.batch as BatchProgress | undefined;
      if (
        failIntent &&
        !failureInjected &&
        id === key &&
        (batch?.items[0]?.expected as { version?: number } | undefined)?.version === 2
      ) {
        failureInjected = true;
        throw new Error('Durable intent storage failed');
      }
      await actualMetadataWrite(id, value, owner);
    };
    const actualWorkspaceWrite = workspace.writeTextAtomic.bind(workspace);
    let workspaceWrites = 0;
    workspace.writeTextAtomic = async (...args) => {
      const saved = (await storage.readAgentMetadata(key))!.batch as BatchProgress;
      expect(saved.items[0]!.expected).toEqual(intended);
      expect(saved.items[0]!.status).toBe('in_progress');
      expect(saved.items[0]!.verification).toBeUndefined();
      workspaceWrites++;
      return actualWorkspaceWrite(...args);
    };
    const writer: RuntimeTool = {
      name: 'Write',
      description: 'Commit the supplied JSON through the actual CAS and intent hook',
      inputSchema: {
        type: 'object',
        properties: { path: { type: 'string' }, content: { type: 'string' } },
        required: ['path', 'content'],
        additionalProperties: false,
      },
      taskEffect: 'save',
      taskTargets: (input) => [(input as { path: string }).path],
      taskVerification: {
        supports: (path) => path.endsWith('durable.json'),
        read: async (path) => {
          const saved = await workspace.readTextWithMetadata(path);
          return {
            expected: intended,
            actual: JSON.parse(saved.content),
            valid: true,
            details: [],
          };
        },
      },
      async *execute(input, context) {
        const value = input as { path: string; content: string };
        const result = await commitAtomicTextWrite(context.services, {
          filePath: await workspace.resolvePath(value.path, workspace.cwd()),
          content: value.content,
          expected: await workspace.readTextWithMetadata(value.path),
          toolUseId: context.toolUseId,
          conflictMessage: 'Workspace changed',
        });
        return { content: result.ok ? 'JSON saved.' : result.message, isError: !result.ok };
      },
    };
    const calls = [
      {
        name: 'TodoWrite',
        input: {
          batch: { id: 'durable', objective: 'Update JSON durably', targets: ['durable.json'] },
        },
      },
      { name: 'Write', input: { path: 'durable.json', content: JSON.stringify(intended) } },
      {
        name: 'TodoWrite',
        input: {
          updates: [
            {
              path: 'durable.json',
              status: 'verify',
              checks: [{ pointer: '/version', equals: 2 }],
            },
          ],
        },
      },
    ];
    let index = 0;
    const model = new ScriptedBrowserModel(async () => {
      const call = calls[index++];
      return browserStreamEvents(
        call
          ? [
              {
                type: 'tool_use_delta',
                index: 0,
                toolUseId: 'durable-' + index,
                name: call.name,
                inputDelta: JSON.stringify(call.input),
              },
              { type: 'message_stop', stopReason: 'tool_calls' },
            ]
          : [
              { type: 'text_delta', text: 'JSON update complete.' },
              { type: 'message_stop', stopReason: 'stop' },
            ],
      );
    });
    const createRuntime = engine === 'claude' ? createClaudeCodeAgentRuntime : createPiAgentRuntime;
    const runtime = await createRuntime({
      adapters: { storage, workspace, model, permissions: browserAutoPermission() },
      toolRegistry: { createTools: () => [createTodoWriteTool(), writer] },
      maxTurns: 8,
    });
    try {
      const session = await runtime.createSession({ sessionId, cwd: workspace.cwd() });
      const events = await collectBrowserEvents(
        session.send('Update the JSON and verify the saved version.'),
      );
      expect(workspaceWrites, JSON.stringify(events)).toBe(failIntent ? 0 : 1);
      expect(JSON.parse((await workspace.readTextWithMetadata('durable.json')).content)).toEqual({
        version: failIntent ? 1 : 2,
      });
      if (failIntent) {
        expect(
          events.some(
            (event) =>
              event.type === 'runtime_error' || (event.type === 'tool_result' && event.isError),
          ),
        ).toBe(true);
        expect((await restoreBatch(storage, sessionId))!.items[0]!.status).not.toBe('completed');
      } else {
        expect(events.findLast((event) => event.type === 'result')).toMatchObject({
          isError: false,
          stopReason: 'task_verified',
        });
        const batch = (await restoreBatch(storage, sessionId))!;
        expect(batch.items[0]!.verification).toMatchObject({
          saved: true,
          valid: true,
          readback: 'matched',
          checksPassed: true,
        });
        expect(batch.items[0]!.status).toBe('completed');
      }
    } finally {
      await runtime.dispose();
    }
  },
);
