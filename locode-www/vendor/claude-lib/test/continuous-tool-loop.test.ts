import { describe, it, expect } from 'vitest';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { ToolLoopGuard } from '../packages/core/src/runtime/toolLoopGuard.js';
import type { BatchProgress } from '../packages/core/src/runtime/batchProgress.js';
import { createToolSearchTool } from '../packages/core/src/tools/toolSearch.js';
import type { RuntimeTool, ToolExecutionContext } from '../packages/core/src/tools/types.js';
import { verifyContinuousToolLoop } from './continuous-tool-loop-scenario.js';

for (const mode of [
  'alternating',
  'research',
  'unknown-write',
  'queued-input',
  'artifact-churn',
  'artifact-content-change',
  'file-problems-churn',
  'file-problems-change',
] as const)
  it(`Max continuous loop: ${mode}`, async () =>
    verifyContinuousToolLoop((options) => new ClaudeCodeRuntime(options), mode));

describe('continuous semantic progress boundaries', () => {
  const commitReceipt = (i: number, fileId = 'flow-1') => ({
    stageId: `locode-stage-${i}`,
    status: 'completed',
    replayed: i % 2 === 0,
    expiresAt: new Date(1_800_000 + i * 1000).toISOString(),
    revision: String(i),
    committed: [
      {
        fileId,
        fileType: 'flow',
        name: 'Approval',
        moduleId: 'flow-module',
        path: '/approval.flow.json',
        operation: 'update',
        published: false,
        publishResult: null,
        result: {
          status: 'committed',
          applicationId: 'app',
          operationId: `operation-${i}`,
          transactionId: `transaction-${i}`,
          revision: String(i),
          nodes: [
            { id: 'node-1', remoteId: fileId, nodeRevision: String(i), contentRevision: String(i) },
          ],
          artifacts: [
            { nodeId: 'node-1', remoteId: fileId, fileType: 'flow', moduleId: 'flow-module' },
          ],
        },
      },
    ],
  });
  const artifactObservation = (
    guard: ToolLoopGuard,
    i: number,
    tool: 'commit' | 'diff',
    data: unknown,
  ) =>
    guard.after(
      {
        id: `artifact-${i}`,
        name: `mcp__locode_artifact__${tool}`,
        input:
          tool === 'commit' ? { stageId: `locode-stage-${i}` } : { paths: ['/approval.flow.json'] },
      },
      { content: JSON.stringify(data), data },
      { effects: { workspace: 'none', external: tool === 'commit' ? 'write' : 'read' } },
    );
  const diffReceipt = (i: number, proposedDigest = 'b'.repeat(64)) => [
    {
      artifactIndex: 0,
      fileType: 'flow',
      fileId: 'flow-1',
      name: 'Approval',
      path: '/approval.flow.json',
      operation: 'update',
      changed: true,
      baseReadback: 'observed',
      snapshot: { baseDigest: String(i).padStart(64, '0'), proposedDigest },
      changes: [
        {
          path: '$.lastUpdateTime',
          type: 'changed',
          beforeValue: { kind: 'string', preview: `platform-${i}`, length: 10 },
          afterValue: { kind: 'string', preview: 'original', length: 8 },
        },
      ],
      changePage: { total: 1, offset: 0, limit: 25, returned: 1, nextOffset: null },
    },
  ];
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
  const contractReader: RuntimeTool = {
    name: 'ContractReader',
    description: 'Read a contract.',
    inputSchema: { type: 'object' },
    effects: { workspace: 'read' },
    async *execute() {
      yield* [];
      return { content: 'unused' };
    },
  };
  const searchObservation = async (
    guard: ToolLoopGuard,
    tool: RuntimeTool,
    input: Record<string, unknown>,
    i: number,
  ) => {
    const step = await tool.execute(input, {} as ToolExecutionContext).next();
    if (!step.done) throw new Error('ToolSearch unexpectedly streamed a domain event');
    const retained = structuredClone(step.value);
    const output = guard.after({ id: `search-${i}`, name: tool.name, input }, step.value, tool);
    expect(output.result).toBe(step.value);
    expect(output.result).toEqual(retained);
    return step.value;
  };
  for (const existing of [false, true])
    it(`does not count changed search wording with ${existing ? 'the same available tool' : 'no matches'} as progress`, async () => {
      const guard = new ToolLoopGuard();
      const tool = createToolSearchTool({
        tools: () => (existing ? [contractReader] : []),
        isActive: () => true,
        activate: () => {},
      });
      for (let i = 0; i < 25; i++) {
        await searchObservation(
          guard,
          tool,
          { query: `wording-${i}`, ...(existing ? { names: [contractReader.name] } : {}) },
          i,
        );
        if (i === 12) expect(guard.continuation()?.action).toBe('diagnose');
      }
      expect(guard.continuation()?.action).toBe('stalled');
    });
  it('retains real tool discovery and activation as new evidence', async () => {
    const guard = new ToolLoopGuard();
    const candidates: RuntimeTool[] = [];
    const active = new Set<string>();
    const tool = createToolSearchTool({
      tools: () => candidates,
      isActive: (candidate) => active.has(candidate.name),
      activate: (names) => names.forEach((name) => active.add(name)),
    });
    for (let i = 0; i < 13; i++) await searchObservation(guard, tool, { query: `wording-${i}` }, i);
    expect(guard.continuation()?.action).toBe('diagnose');
    candidates.push(contractReader);
    await searchObservation(guard, tool, { names: [contractReader.name] }, 13);
    expect(active.has(contractReader.name)).toBe(true);
    expect(guard.continuation()).toBeUndefined();
  });
  it('retains meaningful query fields from other tools', () => {
    const guard = new ToolLoopGuard();
    for (let i = 0; i < 30; i++) {
      observation(guard, i, 'BusinessRead', { query: `business-query-${i}` });
      expect(guard.continuation()).toBeUndefined();
    }
  });
  it('does not count artifact receipt IDs, expiry or native revisions as substantive progress', () => {
    const guard = new ToolLoopGuard();
    for (let i = 0; i < 13; i++) {
      const receipt = commitReceipt(i);
      const retained = structuredClone(receipt);
      const output = artifactObservation(guard, i, 'commit', receipt);
      expect(output.result.data).toBe(receipt);
      expect(receipt).toEqual(retained);
    }
    expect(guard.continuation()?.action).toBe('diagnose');
    for (let i = 13; i < 25; i++) artifactObservation(guard, i, 'commit', commitReceipt(i));
    expect(guard.continuation()?.action).toBe('stalled');
  });
  it('compares artifact proposed content while retaining actual diff and readback changes', () => {
    const guard = new ToolLoopGuard();
    for (let i = 0; i < 13; i++) artifactObservation(guard, i, 'diff', diffReceipt(i));
    expect(guard.continuation()?.action).toBe('diagnose');
    const saved = diffReceipt(13).map((item) => ({ ...item, changed: false, changes: [] }));
    artifactObservation(guard, 13, 'diff', saved);
    expect(guard.continuation()).toBeUndefined();

    const readback = new ToolLoopGuard();
    const unavailable = [
      {
        ...diffReceipt(0)[0]!,
        changed: null,
        baseReadback: 'unavailable',
        operation: 'unknown',
        snapshot: { baseDigest: null, proposedDigest: 'b'.repeat(64) },
        changes: [],
      },
    ];
    for (let i = 0; i < 13; i++) artifactObservation(readback, i, 'diff', unavailable);
    expect(readback.continuation()?.action).toBe('diagnose');
    artifactObservation(readback, 13, 'diff', diffReceipt(13));
    expect(readback.continuation()).toBeUndefined();
  });
  it('retains new artifact content, target and publication evidence without erasing business versions', () => {
    const content = new ToolLoopGuard();
    const targets = new ToolLoopGuard();
    const business = new ToolLoopGuard();
    for (let i = 0; i < 50; i++) {
      artifactObservation(content, i, 'diff', diffReceipt(i, String(i).padStart(64, 'a')));
      artifactObservation(targets, i, 'commit', commitReceipt(i, `flow-${i}`));
      observation(business, i, 'BusinessRead', { revision: i, expiresAt: i });
      expect(content.continuation()).toBeUndefined();
      expect(targets.continuation()).toBeUndefined();
      expect(business.continuation()).toBeUndefined();
    }
    const publication = new ToolLoopGuard();
    for (let i = 0; i < 13; i++) artifactObservation(publication, i, 'commit', commitReceipt(i));
    expect(publication.continuation()?.action).toBe('diagnose');
    const published = commitReceipt(13);
    artifactObservation(publication, 13, 'commit', {
      ...published,
      committed: published.committed.map((item) => ({
        ...item,
        published: true,
        publishResult: { revision: 'business-v2', expiresAt: 'business-expiry' },
      })),
    });
    expect(publication.continuation()).toBeUndefined();
    for (let i = 0; i < 12; i++)
      artifactObservation(content, i, 'diff', diffReceipt(i, String(i % 2).padStart(64, 'a')));
    expect(content.continuation()?.action).toBe('diagnose');
  });
  it('retains actual diff page progress without counting repeated page transport changes', () => {
    const guard = new ToolLoopGuard();
    for (let i = 0; i < 50; i++) {
      const page = diffReceipt(i).map((item) => ({
        ...item,
        changePage: {
          total: 50,
          offset: i,
          limit: 1,
          returned: 1,
          nextOffset: i < 49 ? i + 1 : null,
        },
      }));
      artifactObservation(guard, i, 'diff', page);
      expect(guard.continuation()).toBeUndefined();
    }
    for (let i = 0; i < 12; i++) {
      const page = diffReceipt(i).map((item) => ({
        ...item,
        changePage: { total: 100 + i, offset: 0, limit: 1, returned: 1, nextOffset: 20 + i },
      }));
      artifactObservation(guard, i, 'diff', page);
    }
    expect(guard.continuation()?.action).toBe('diagnose');
  });
  it('does not count different empty diff pages as substantive progress', () => {
    const guard = new ToolLoopGuard();
    for (let i = 0; i < 13; i++) {
      const empty = diffReceipt(i).map((item) => ({
        ...item,
        changes: [],
        changePage: { total: 1, offset: 100 + i, limit: 1, returned: 0, nextOffset: null },
      }));
      artifactObservation(guard, i, 'diff', empty);
    }
    expect(guard.continuation()?.action).toBe('diagnose');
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
