import { expect, it } from 'vitest';
import {
  batchSummary,
  persistBatch,
  restoreBatch,
} from '../packages/core/src/runtime/batchProgress.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import { admitRuntimeToolCall } from '../packages/core/src/tools/toolInputAdmission.js';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createTestContainer, runTool } from './helpers.js';
import { largeBatch, verifyBatchContextRequests } from './batch-context-scenario.js';

function fixture() {
  const batch = largeBatch();
  const container = createTestContainer({ cwd: '/workspace' });
  container.appState.set({ ...container.appState.get(), batchProgress: batch });
  const tool = createTodoWriteTool();
  return { batch, container, tool };
}

it('keeps every denominator and bounds resident evidence without changing the ledger', async () => {
  const { batch, container } = fixture();
  await persistBatch(container.adapters.storage, 'saved', batch);
  const summary = JSON.parse(batchSummary(batch));
  expect(summary).toMatchObject({
    projection: 'summary',
    total: 120,
    remaining: 3,
    completed: 0,
    blocked: 117,
    scopeCount: 12,
    activeScopeTotal: 10,
    needsDecisionTotal: 120,
    objectiveTruncated: true,
  });
  expect(summary.nextBatch).toHaveLength(3);
  expect(summary.needsDecision).toHaveLength(3);
  expect(summary.nextBatch[0]).toMatchObject({
    checkCount: 1,
    decisionTextTruncated: true,
    verification: {
      readback: 'unknown',
      detailCount: 2,
      detailsTruncated: true,
      fingerprint: 'revision-0',
      checkedAt: 1,
    },
  });
  expect(batchSummary(batch)).not.toMatch(/PREDICATE_|EXPECTED_|EVIDENCE_END_|DECISION_END_/);
  expect(batchSummary(batch).length).toBeLessThan(7500);
  expect(await restoreBatch(container.adapters.storage, 'saved')).toEqual(batch);
  const explicit = JSON.parse(batchSummary(batch, ['artifact-101.json']));
  expect(explicit.requestedVerification[0].verification).toEqual(batch.items[101]!.verification);
});

it('pages every target and phase in registration order with no full evidence in metadata', async () => {
  const { batch, container, tool } = fixture();
  for (const kind of ['targets', 'scopes']) {
    let offset: number | null = 0;
    const found: string[] = [];
    do {
      const { result } = await runTool(tool, { list: { kind, offset, limit: 7 } }, container);
      const page = JSON.parse(result.content);
      expect(result.data).toEqual(page);
      expect(page.total).toBe(kind === 'targets' ? 120 : 12);
      expect(page.matchedTotal).toBe(page.total);
      expect(page.items.length).toBeLessThanOrEqual(7);
      expect(result.content).not.toMatch(/PREDICATE_|EXPECTED_|EVIDENCE_END_|DECISION_END_/);
      found.push(...page.items.map((item: { path?: string; id?: string }) => item.path ?? item.id));
      offset = page.nextOffset;
    } while (offset !== null);
    expect(found).toEqual(
      kind === 'targets'
        ? batch.items.map((item) => item.path)
        : batch.scopes.map((scope) => scope.id),
    );
  }
  expect(container.appState.get().batchProgress).toBe(batch);
});

it('combines target filters, reports empty/outside pages and reads full evidence by stable path', async () => {
  const { batch, container, tool } = fixture();
  const page = JSON.parse(
    (
      await runTool(
        tool,
        { list: { kind: 'targets', scopeId: 'phase-0', status: 'blocked' } },
        container,
      )
    ).result.content,
  );
  expect(page).toMatchObject({ total: 120, matchedTotal: 7, nextOffset: null });
  expect(page.items[0].path).toBe('artifact-003.json');
  const decisions = JSON.parse(
    (
      await runTool(
        tool,
        { list: { kind: 'targets', status: 'needs_decision', offset: 25 } },
        container,
      )
    ).result.content,
  );
  expect(decisions).toMatchObject({ matchedTotal: 120, nextOffset: 50 });
  for (const query of [
    { kind: 'targets', status: 'completed' },
    { kind: 'scopes', offset: 100 },
  ]) {
    expect(
      JSON.parse((await runTool(tool, { list: query }, container)).result.content),
    ).toMatchObject({ items: [], hasMore: false, nextOffset: null });
  }
  const full = (await runTool(tool, { inspect: 'artifact-101.json' }, container)).result;
  expect(JSON.parse(full.content)).toEqual(batch.items[101]);
  expect(full.data).toEqual(batch.items[101]);
  for (const query of [
    { kind: 'targets', scopeId: 'absent' },
    { kind: 'scopes', status: 'blocked' },
  ]) {
    expect((await runTool(tool, { list: query }, container)).result.isError).toBe(true);
  }
});

it('rejects invalid pagination and mixed read/mutation inputs before execution', () => {
  const tool = createTodoWriteTool();
  for (const input of [
    { list: { kind: 'targets', limit: 0 } },
    { list: { kind: 'targets', limit: 101 } },
    { list: { kind: 'targets', offset: -1 } },
    { list: { kind: 'targets', offset: 1.5 } },
    { list: { kind: 'unknown' } },
    { list: { kind: 'targets' }, todos: [] },
    { list: { kind: 'targets' }, inspect: 'a.json' },
    { inspect: 'a.json', updates: [] },
  ])
    expect(() => admitRuntimeToolCall({ id: 'read', name: 'TodoWrite', input }, [tool])).toThrow();
  for (const input of [
    { list: { kind: 'targets' } },
    { inspect: 'a.json' },
    { todos: [], batch: { id: 'b', objective: 'Do all', targets: ['a.json'] } },
  ]) {
    expect(() =>
      admitRuntimeToolCall({ id: 'read', name: 'TodoWrite', input }, [tool]),
    ).not.toThrow();
  }
});

it('Max sends only summaries until explicitly inspecting one full checkpoint', async () => {
  await verifyBatchContextRequests((options) => new ClaudeCodeRuntime(options));
});
