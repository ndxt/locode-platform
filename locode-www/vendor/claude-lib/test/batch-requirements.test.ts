import { expect, it } from 'vitest';
import {
  batchDisposition,
  verifyBatchTargets,
  persistBatch,
  restoreBatch,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';
import { batchSummary, listBatchCheckpoints } from '../packages/core/src/runtime/batchContext.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';

const plan = 'resource://root-plan.md',
  page = 'resource://page',
  api = 'resource://api';
const requirement = (id: string, target: string, equals: unknown = true) => ({
  id,
  criterion: `Confirmed ${id}`,
  checks: [{ target, pointer: '/required', equals }],
});
function fixture(rows = [requirement('REQ-1', page), requirement('REQ-2', api)]) {
  const batch: BatchProgress = {
    id: 'phase',
    objective: 'Full scope',
    scopes: [{ id: 'phase', objective: 'Full scope', targets: [page, api, plan] }],
    requirements: {
      source: plan,
      knownIds: [],
      rows: [],
      allocations: rows.map((row) => ({ id: row.id, checks: row.checks })),
    },
    items: [page, api, plan].map((path) => ({
      path,
      status: 'in_progress',
      reviewed: true,
      checks: path === plan ? [{ pointer: '', contains: '# Plan' }] : [],
    })),
  };
  const documents = new Map<string, unknown>([
    [page, { required: true }],
    [api, { required: true }],
    [
      plan,
      '# Plan\n\n' +
        rows
          .map((row) => `### ${row.id} ${row.criterion}\n完成结果：${row.criterion}\n`)
          .join('\n'),
    ],
  ]);
  const calls: string[] = [];
  const tools = [
    {
      taskVerification: {
        targetKind: 'resource',
        supports: () => true,
        read: async (path: string) => {
          calls.push(path);
          const actual = documents.get(path);
          if (actual === undefined) throw new Error('Source unavailable');
          return {
            expected: typeof actual === 'string' ? actual : {},
            actual,
            valid: true,
            details: [],
          };
        },
      },
    },
  ] as RuntimeTool[];
  const services = { abortSignal: new AbortController().signal } as never;
  const update = (next: typeof rows) => {
    documents.set(
      plan,
      '# Plan\n\n' +
        next
          .map((row) => `### ${row.id} ${row.criterion}\n完成结果：${row.criterion}\n`)
          .join('\n'),
    );
    batch.requirements!.allocations = next.map((row) => ({ id: row.id, checks: row.checks }));
    batch.items.find((i) => i.path === plan)!.expected = documents.get(plan);
  };
  return { batch, documents, calls, tools, services, update };
}

it('reads the authoritative plan first and enforces its checks without model re-registration', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(f.calls[0]).toBe(plan);
  expect(batchDisposition(f.batch)).toBe('task_verified');
  expect(JSON.parse(batchSummary(f.batch)).requirements).toMatchObject({
    total: 2,
    covered: 2,
    unresolved: 0,
  });
  expect(f.batch.items[0]!.verification?.requirements).toHaveProperty('REQ-1');
});

it('a missing target or unallocated requirement prevents a reduced denominator from completing', async () => {
  const f = fixture([
    requirement('REQ-1', page),
    requirement('REQ-2', 'resource://not-registered'),
    { id: 'REQ-3', criterion: 'Still needs allocation', checks: [] },
  ]);
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(batchDisposition(f.batch)).toBe('continue');
  expect(JSON.parse(batchSummary(f.batch)).requirements).toMatchObject({
    total: 3,
    covered: 1,
    unresolved: 2,
  });
});

it('source null, false and absent values are not interchangeable', async () => {
  const f = fixture([requirement('REQ-1', page, null), requirement('REQ-2', api, false)]);
  f.documents.set(page, {});
  f.documents.set(api, { required: 0 });
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(f.batch.items.slice(0, 2).every((i) => i.verification?.checksPassed === false)).toBe(true);
  expect(batchDisposition(f.batch)).toBe('continue');
});

it('a changed requirement invalidates only its mapped targets while preserving prior evidence', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  const oldPage = structuredClone(f.batch.items[0]!.verification),
    oldApi = structuredClone(f.batch.items[1]!.verification);
  f.update([requirement('REQ-1', page, false), requirement('REQ-2', api)]);
  await verifyBatchTargets(f.batch, f.tools, f.services, { requestedPaths: [plan] });
  expect(f.batch.items[0]!.status).toBe('in_progress');
  expect(f.batch.items[0]!.lastSuccessfulVerification).toEqual(oldPage);
  expect(f.batch.items[1]!.verification).toEqual(oldApi);
  expect(f.batch.items[1]!.status).toBe('completed');
  expect(f.batch.items[0]!.reviewed).toBe(false);
});

it('omitting an observed requirement keeps its original ID unresolved across persistence', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  f.update([requirement('REQ-1', page)]);
  await verifyBatchTargets(f.batch, f.tools, f.services);
  const storage = createMemoryStorageAdapter();
  await persistBatch(storage, 'session', f.batch);
  const restored = (await restoreBatch(storage, 'session'))!;
  expect(restored.requirements!.knownIds).toEqual(['REQ-1', 'REQ-2']);
  expect(JSON.parse(batchSummary(restored)).requirements).toMatchObject({
    total: 2,
    unresolved: 1,
  });
  expect(batchDisposition(restored)).toBe('continue');
});

it.each(['duplicate', 'malformed', 'multiple', 'self'])(
  'an invalid %s source cannot replace prior requirement evidence',
  async (kind) => {
    const f = fixture();
    await verifyBatchTargets(f.batch, f.tools, f.services);
    const ids = [...f.batch.requirements!.knownIds];
    if (kind === 'duplicate') f.update([requirement('REQ-1', page), requirement('REQ-1', api)]);
    if (kind === 'self') f.update([requirement('REQ-1', plan)]);
    if (kind === 'malformed') {
      f.documents.set(plan, '# No inventory');
      f.batch.items[2]!.expected = '# No inventory';
    }
    if (kind === 'multiple') {
      const text = String(f.documents.get(plan)).repeat(2);
      f.documents.set(plan, text);
      f.batch.items[2]!.expected = text;
    }
    await verifyBatchTargets(f.batch, f.tools, f.services);
    expect(f.batch.requirements!.knownIds).toEqual(ids);
    expect(f.batch.requirements!.error).toBeTruthy();
    expect(batchDisposition(f.batch)).toBe('continue');
  },
);

it('unreadable source does not use historical rows to claim current coverage', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  f.documents.delete(plan);
  f.calls.length = 0;
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(f.calls).toEqual([plan]);
  expect(JSON.parse(batchSummary(f.batch)).requirements).toMatchObject({
    total: 2,
    covered: 0,
    unresolved: 2,
  });
});

it('source binding cannot be switched to a shorter list and requirement summaries are paged', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  let state = { batchProgress: f.batch };
  const generator = createTodoWriteTool().execute(
    { batch: { id: 'other', objective: 'Other', targets: [page], requirementSource: page } },
    {
      services: {
        appState: {
          get: () => state,
          set: (next: typeof state) => {
            state = next;
          },
        },
      },
    } as never,
  );
  const result = await generator.next();
  expect(result.value).toMatchObject({ isError: true });
  expect(state.batchProgress.requirements!.source).toBe(plan);
  const listing = listBatchCheckpoints(f.batch, { kind: 'requirements', offset: 1, limit: 1 });
  expect(listing).toMatchObject({ total: 2, offset: 1, hasMore: false });
  expect(listing.items).toMatchObject([{ id: 'REQ-2' }]);
});

it('an explicit target blocker stops at the decision with unresolved requirements preserved', async () => {
  const f = fixture();
  f.batch.items[0]!.status = 'blocked';
  f.batch.items[0]!.blocker = 'Choose review policy';
  await verifyBatchTargets(f.batch, f.tools, f.services);
  expect(batchDisposition(f.batch)).toBe('needs_decision');
  expect(JSON.parse(batchSummary(f.batch)).requirements).toMatchObject({
    total: 2,
    covered: 1,
    unresolved: 1,
  });
});

it('an explicit downstream verification refreshes the requirement source first', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services, { requestedPaths: [page] });
  expect(f.calls).toEqual([plan, page]);
});

it('non-semantic plan edits preserve unaffected requirement versions and review', async () => {
  const f = fixture();
  await verifyBatchTargets(f.batch, f.tools, f.services);
  const evidence = structuredClone(f.batch.items[0]!.verification);
  f.documents.set(plan, '# Updated heading\n' + f.documents.get(plan));
  f.batch.items[2]!.expected = f.documents.get(plan);
  await verifyBatchTargets(f.batch, f.tools, f.services, { requestedPaths: [plan] });
  expect(f.batch.items[0]!.verification).toEqual(evidence);
  expect(f.batch.items[0]!.reviewed).toBe(true);
});
