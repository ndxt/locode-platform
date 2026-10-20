import { describe, it, expect } from 'vitest';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { ToolLoopGuard } from '../packages/core/src/runtime/toolLoopGuard.js';
import type { BatchProgress } from '../packages/core/src/runtime/batchProgress.js';
import { verifyContinuousToolLoop } from './continuous-tool-loop-scenario.js';

for (const mode of ['alternating', 'research', 'unknown-write', 'queued-input'] as const)
  it(`Max continuous loop: ${mode}`, async () =>
    verifyContinuousToolLoop((options) => new ClaudeCodeRuntime(options), mode));

describe('continuous semantic progress boundaries', () => {
  const observation = (
    guard: ToolLoopGuard,
    i: number,
    name = 'Inspect',
    data: unknown = { value: 1, checkedAt: i },
  ) =>
    guard.after(
      { id: `call-${i}`, name, input: { attempt: i } },
      { content: JSON.stringify(data), data },
      { effects: { external: 'read' } },
    );
  it('does not count timestamps, changing arguments or A/B repetition as substantive progress', () => {
    const guard = new ToolLoopGuard();
    for (let i = 0; i < 13; i++) observation(guard, i, i % 2 ? 'A' : 'B');
    expect(guard.continuation()?.action).toBe('diagnose');
    for (let i = 13; i < 25; i++) observation(guard, i, i % 2 ? 'A' : 'B');
    expect(guard.continuation()?.action).toBe('stalled');
  });
  it('never strips metadata from returned evidence or guesses equivalence for non-JSON results', () => {
    const guard = new ToolLoopGuard();
    const data = { value: 1, checkedAt: 7, operationId: 'original-operation' };
    const result = observation(guard, 1, 'Read', data);
    expect(result.result.data).toBe(data);
    expect(result.result.data).toEqual(data);
    for (let i = 0; i < 30; i++) observation(guard, i, 'Read', { observed: new Date(i) });
    expect(guard.continuation()).toBeUndefined();
  });
  it('retains genuine new evidence and detects cycling through old observations', () => {
    const guard = new ToolLoopGuard();
    for (let i = 0; i < 50; i++) {
      observation(guard, i, 'Research', { text: `page ${i}`, contentHash: `hash${i}` });
      expect(guard.continuation()).toBeUndefined();
    }
    for (let i = 0; i < 12; i++)
      observation(guard, i, 'Research', { text: `page ${i % 2}`, contentHash: `hash${i % 2}` });
    expect(guard.continuation()?.action).toBe('diagnose');
  });
  it('uses actual staged/verified/dependency evidence, not repeated TodoWrite or checkedAt', () => {
    const guard = new ToolLoopGuard();
    const batch: BatchProgress = {
      id: 'scope',
      objective: 'work',
      scopes: [{ id: 'scope', objective: 'work', targets: ['a'] }],
      items: [
        {
          path: 'a',
          status: 'in_progress',
          checks: [],
          expected: { body: 'draft-v1' },
          verification: {
            saved: true,
            valid: true,
            checksPassed: false,
            readback: 'matched',
            fingerprint: 'v1',
            dependencies: { source: 'source-v1' },
            checkedAt: 1,
            details: [],
          },
        },
      ],
    };
    guard.observeTaskProgress(batch);
    for (let i = 0; i < 12; i++) {
      observation(guard, i, 'TodoWrite', { batchProgress: { checkedAt: i } });
      batch.items[0]!.verification!.checkedAt = i;
      guard.observeTaskProgress(batch);
    }
    expect(guard.continuation()?.action).toBe('diagnose');
    batch.items[0]!.expected = { body: 'draft-v2' };
    batch.items[0]!.verification!.dependencies = { source: 'source-v2' };
    guard.observeTaskProgress(batch);
    expect(guard.continuation()).toBeUndefined();
  });
});
