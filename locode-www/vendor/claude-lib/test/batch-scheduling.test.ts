import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  batchSummary,
  persistBatch,
  restoreBatch,
  verifyBatchTargets,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { createMemoryWorkspaceAdapter } from './browserHarness.js';

const content = { id: 'stable', required: true };
function fixture() {
  const workspace = createMemoryWorkspaceAdapter();
  const reads: string[] = [];
  const tool: RuntimeTool = {
    name: 'ReadSaved',
    description: 'Read saved artifact',
    inputSchema: { type: 'object' },
    taskVerification: {
      supports: (path) => path.endsWith('.json'),
      read: async (path) => {
        reads.push(path);
        return { expected: content, actual: content, valid: true, details: [] };
      },
    },
    async *execute() {
      yield* [];
      return { content: 'read' };
    },
  };
  const batch: BatchProgress = {
    id: 'full',
    objective: 'Verify every target without shrinking scope',
    scopes: [
      {
        id: 'full',
        objective: 'Verify every target without shrinking scope',
        targets: ['a.json', 'b.json', 'c.json', 'd.json', 'e.json', 'f.json', 'g.json'],
      },
    ],
    items: ['a.json', 'b.json', 'c.json', 'd.json', 'e.json', 'f.json', 'g.json'].map((path) => ({
      path,
      status: 'in_progress',
      reviewed: true,
      expected: content,
      checks: [{ pointer: '/required', equals: true }],
    })),
  };
  const services = {
    workspace,
    currentDirectory: workspace.cwd(),
    abortSignal: new AbortController().signal,
  };
  return { batch, tool, reads, services };
}

afterEach(() => vi.restoreAllMocks());

describe('incremental verification scheduling / OBS-023 regression patterns', () => {
  it('skips cooling targets before taking three slots and preserves their checkpoint after restart', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const f = fixture();
    for (const item of f.batch.items.slice(0, 3)) {
      item.verificationRetry = {
        failures: 2,
        nextAttemptAt: 60_000,
        error: 'Temporary unavailable',
      };
    }
    const storage = createMemoryStorageAdapter();
    await persistBatch(storage, 'scope', f.batch);
    const restored = (await restoreBatch(storage, 'scope'))!;
    await verifyBatchTargets(restored, [f.tool], f.services, { finalSweep: false });
    expect(f.reads).toEqual(['d.json', 'e.json', 'f.json']);
    expect(restored.items).toHaveLength(7);
    expect(restored.items.slice(0, 3)).toEqual(f.batch.items.slice(0, 3));
    await verifyBatchTargets(restored, [f.tool], f.services, { finalSweep: false });
    expect(f.reads).toEqual(['d.json', 'e.json', 'f.json', 'g.json']);
    clock.mockReturnValue(60_000);
    await verifyBatchTargets(restored, [f.tool], f.services, { finalSweep: false });
    expect(f.reads.slice(-3)).toEqual(['a.json', 'b.json', 'c.json']);
    expect(restored.items.every((item) => item.status === 'completed')).toBe(true);
  });

  it('known unsupported targets consume no read slots and recover when the host supplies support', async () => {
    const f = fixture();
    const unsupported = f.batch.items.slice(0, 3);
    for (const item of unsupported) {
      item.path = item.path.replace('.json', '.native');
      item.status = 'blocked';
      item.blocker = 'No verifier';
      item.verification = {
        saved: false,
        valid: false,
        checksPassed: false,
        readback: 'unknown',
        unavailable: true,
        checkedAt: 1,
        details: ['No verifier'],
      };
    }
    await verifyBatchTargets(f.batch, [f.tool], f.services, { finalSweep: false });
    expect(f.reads).toEqual(['d.json', 'e.json', 'f.json']);
    expect(unsupported.every((item) => item.status === 'blocked')).toBe(true);
    f.tool.taskVerification!.supports = () => true;
    await verifyBatchTargets(f.batch, [f.tool], f.services, {
      finalSweep: false,
      requestedPaths: ['a.native'],
    });
    expect(f.reads.at(-1)).toBe('a.native');
    expect(unsupported[0]!.status).toBe('completed');
    expect(unsupported[1]!.status).toBe('blocked');
  });

  it('repeated mismatches cannot keep unread later targets out of the next incremental batch', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const f = fixture();
    for (const item of f.batch.items) item.checks = [{ pointer: '/required', equals: false }];
    await verifyBatchTargets(f.batch, [f.tool], f.services, { finalSweep: false });
    clock.mockReturnValue(2_000);
    await verifyBatchTargets(f.batch, [f.tool], f.services, { finalSweep: false });
    expect(f.reads).toEqual(['a.json', 'b.json', 'c.json', 'd.json', 'e.json', 'f.json']);
    expect(f.batch.items.every((item) => item.status === 'in_progress')).toBe(true);
  });

  it('summary keeps the full denominator and a retry checkpoint without recommending cooling reads', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const f = fixture();
    for (const item of f.batch.items.slice(0, 3))
      item.verificationRetry = { failures: 1, nextAttemptAt: 60_000, error: 'Timeout' };
    const summary = JSON.parse(batchSummary(f.batch, ['a.json']));
    expect(summary.total).toBe(7);
    expect(summary.remaining).toBe(7);
    expect(summary.nextBatch.map((item: { path: string }) => item.path)).toEqual([
      'd.json',
      'e.json',
      'f.json',
    ]);
    expect(summary.deferredVerification).toEqual({ total: 3, nextAttemptAt: 60_000 });
    expect(summary.requestedVerification[0].verificationRetry.nextAttemptAt).toBe(60_000);
    expect(batchSummary(f.batch)).not.toContain('"expected"');
  });

  it('global rate limiting still prevents explicit reads while pending implementation remains visible', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const f = fixture();
    f.batch.verificationRetryAt = 60_000;
    f.batch.items[6]!.status = 'pending';
    await verifyBatchTargets(f.batch, [f.tool], f.services, {
      finalSweep: false,
      requestedPaths: ['d.json'],
    });
    expect(f.reads).toEqual([]);
    const summary = JSON.parse(batchSummary(f.batch));
    expect(summary.nextBatch.map((item: { path: string }) => item.path)).toEqual(['g.json']);
    expect(summary.remaining).toBe(7);
    expect(summary.deferredVerification).toEqual({ total: 6, nextAttemptAt: 60_000 });
    const controller = new AbortController();
    controller.abort();
    await expect(
      verifyBatchTargets(
        f.batch,
        [f.tool],
        { ...f.services, abortSignal: controller.signal },
        { finalSweep: false },
      ),
    ).rejects.toThrow();
  });
});
