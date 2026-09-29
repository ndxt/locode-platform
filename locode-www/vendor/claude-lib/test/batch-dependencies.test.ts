import { expect, it } from 'vitest';
import {
  verifyBatchTargets,
  persistBatch,
  restoreBatch,
  batchDisposition,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';

const paths = ['resource://page', 'resource://api', 'resource://db', 'resource://independent'];
function fixture() {
  const batch: BatchProgress = {
    id: 'vertical',
    objective: 'Keep current versions',
    scopes: [{ id: 'vertical', objective: 'Keep current versions', targets: paths }],
    items: paths.map((path, i) => ({
      path,
      status: 'in_progress',
      reviewed: true,
      checks: [{ pointer: '/ok', equals: true }],
      dependencies: i < 2 ? [paths[i + 1]!] : [],
    })),
  };
  const revisions = new Map(paths.map((path) => [path, 1]));
  const calls: string[] = [];
  const tools = [
    {
      taskVerification: {
        targetKind: 'resource',
        supports: () => true,
        read: async (path: string) => {
          calls.push(path);
          const revision = revisions.get(path);
          if (revision === -1) throw new Error('offline');
          return {
            expected: { ok: true },
            actual: { ok: true, revision },
            valid: true,
            details: [],
          };
        },
      },
    },
  ] as RuntimeTool[];
  const services = { abortSignal: new AbortController().signal } as never;
  return { batch, revisions, calls, tools, services };
}

it('verifies dependencies first and binds evidence to every upstream fingerprint', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(f.calls.indexOf(paths[2]!)).toBeLessThan(f.calls.indexOf(paths[1]!));
  expect(f.calls.indexOf(paths[1]!)).toBeLessThan(f.calls.indexOf(paths[0]!));
  expect(f.batch.items.every((i) => i.status === 'completed')).toBe(true);
  expect(f.batch.items[0]!.verification?.dependencies).toEqual({
    [paths[1]!]: f.batch.items[1]!.verification!.fingerprint,
  });
});

it('an upstream change invalidates only its transitive dependents and requires fresh review', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  const prior = structuredClone(f.batch.items[0]!.verification);
  f.revisions.set(paths[2]!, 2);
  await verifyBatchTargets(f.batch, f.tools, f.services, { requestedPaths: [paths[2]!] });
  expect(f.batch.items.map((i) => i.status)).toEqual([
    'in_progress',
    'in_progress',
    'completed',
    'completed',
  ]);
  expect(f.batch.items[0]!.lastSuccessfulVerification).toEqual(prior);
  expect(f.batch.items[0]!.reviewed).toBe(false);
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(f.batch.items[0]!.status).toBe('in_progress');
  f.batch.items[1]!.reviewed = true;
  f.batch.items[0]!.reviewed = true;
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(f.batch.items.every((i) => i.status === 'completed')).toBe(true);
});

it('an explicit downstream verify rereads its ancestors once, without unrelated reads', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services, { requestedPaths: [paths[0]!] });
  expect(f.calls).toEqual([paths[2], paths[1], paths[0]]);
  expect(f.batch.items[3]!.status).toBe('in_progress');
});

it('failed upstream reads do not reuse historical success or reread dependent artifacts', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  f.calls.length = 0;
  f.revisions.set(paths[2]!, -1);
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(f.calls).toEqual([paths[2], paths[3]]);
  expect(f.batch.items[0]!.status).toBe('in_progress');
  expect(f.batch.items[0]!.dependencyWait).toEqual([paths[1]]);
  expect(f.batch.items[3]!.status).toBe('completed');
});

it('a blocked or unresolved upstream keeps dependent work pending but preserves the full scope', async () => {
  const f = fixture();
  f.batch.items[2]!.status = 'blocked';
  f.batch.items[2]!.blocker = 'Decision required';
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(f.calls).toEqual([paths[3]]);
  expect(f.batch.items[0]!.status).toBe('in_progress');
  expect(f.batch.scopes[0]!.targets).toEqual(paths);
  expect(batchDisposition(f.batch)).toBe('needs_decision');
});

it('semantic uncertainty invalidates affected completion and cannot be treated as ready work', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  f.batch.items[2]!.concern = 'Need a decision about nullable vs required';
  f.calls.length = 0;
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(f.calls).toEqual([paths[2], paths[3]]);
  expect(f.batch.items[0]!.status).toBe('in_progress');
  expect(batchDisposition(f.batch)).toBe('needs_decision');
});

it('incremental verification does not spend its three slots on waiting dependents', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services, { finalSweep: false });
  expect(f.calls).toEqual([paths[2], paths[3]]);
  f.calls.length = 0;
  await verifyBatchTargets(f.batch, f.tools, f.services, { finalSweep: false });
  expect(f.calls).toEqual([paths[1]]);
  f.calls.length = 0;
  await verifyBatchTargets(f.batch, f.tools, f.services, { finalSweep: false });
  expect(f.calls).toEqual([paths[0]]);
  expect(batchDisposition(f.batch)).toBe('task_verified');
});

it('persists dependency identities and their exact evidence across session recovery', async () => {
  const f = fixture(),
    storage = createMemoryStorageAdapter();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  await persistBatch(storage, 'session', f.batch);
  expect(await restoreBatch(storage, 'session')).toEqual(f.batch);
});

it('freezes a dependent write intent while an upstream decision prevents readback', async () => {
  const f = fixture();
  f.batch.items[2]!.status = 'blocked';
  f.batch.items[2]!.blocker = 'Need decision';
  const staged = { requiredFields: ['a', 'b'] };
  f.tools[0]!.taskVerification!.prepare = async () => staged;
  await verifyBatchTargets(f.batch, f.tools, f.services, {
    requestedPaths: [paths[0]!],
    captureExpected: true,
  });
  expect(f.batch.items[0]!.expected).toEqual(staged);
  expect(f.calls).toEqual([]);
  expect(f.batch.items[0]!.status).toBe('in_progress');
});

it.each(['cycle', 'missing', 'duplicate', 'self'])(
  'rejects a %s dependency checkpoint',
  async (kind) => {
    const f = fixture();
    f.batch.items[2]!.dependencies =
      kind === 'cycle'
        ? [paths[0]!]
        : kind === 'missing'
          ? ['missing']
          : kind === 'self'
            ? [paths[2]!]
            : [paths[3]!, paths[3]!];
    await expect(persistBatch(createMemoryStorageAdapter(), 'session', f.batch)).rejects.toThrow(
      /dependency/i,
    );
  },
);

it('TodoWrite dependencies are append-only and reject a cycle without replacing prior state', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  let state = { batchProgress: f.batch };
  const context = {
    services: {
      appState: {
        get: () => state,
        set: (next: typeof state) => {
          state = next;
        },
      },
    },
  } as never;
  const tool = createTodoWriteTool();
  const run = async (input: unknown) => {
    const generator = tool.execute(input, context);
    let result = await generator.next();
    while (!result.done) result = await generator.next();
    return result.value;
  };
  await run({ updates: [{ path: paths[0], dependencies: [paths[3]] }] });
  expect(state.batchProgress.items[0]!.dependencies).toEqual([paths[1], paths[3]]);
  expect(state.batchProgress.items[0]!.status).toBe('in_progress');
  const before = structuredClone(state);
  expect((await run({ updates: [{ path: paths[3], dependencies: [paths[0]] }] })).isError).toBe(
    true,
  );
  expect(state).toEqual(before);
});
