import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import {
  SubagentCoordinator,
  formatSubagentResultsForParent,
  formatSubagentRunsForTool,
  createScopedWorkspaceAdapter,
  resolveSubagentWriteScopes,
  resolveWorkspaceWriterScopes,
  createSubagentFileActivity,
  recordSubagentFileActivity,
  type SubagentControl,
  type SubagentExecutorContext,
  type SubagentRun,
  type RuntimeTool,
  type ToolExecutionResult,
  type WorkspaceAdapter,
  type AgentTraceEvent,
  type AgentStreamEvent,
} from '../src/index.js';
import { createAgentWaitTool } from '../../../vendor/claude-lib/packages/core/src/tools/agent/createAgentTool.js';
import type { ToolExecutionContext } from '../../../vendor/claude-lib/packages/core/src/tools/types.js';

test('workspace write targets narrow a delegated authorization scope to the actual file', async () => {
  const workspace = {
    cwd: () => '/workspace',
    async resolvePath(candidate: string, base = '/workspace') {
      return path.posix.resolve(base, candidate);
    },
  } as unknown as WorkspaceAdapter;
  const targetedTool = {
    name: 'WriteTarget',
    description: 'test',
    inputSchema: { type: 'object' },
    effects: {
      workspace: 'write',
      workspaceWriteTargets: (input: unknown) => [String((input as { path: string }).path)],
    },
    async *execute() {
      yield* [];
      return { content: 'ok' };
    },
  } satisfies RuntimeTool;
  const unclassifiedTool = { ...targetedTool, effects: { workspace: 'write' as const } };

  assert.deepEqual(
    await resolveWorkspaceWriterScopes(
      targetedTool,
      { path: '会议管理/查询.api.json' },
      { workspace, currentDirectory: '/workspace' },
      ['/workspace/会议管理'],
    ),
    ['/workspace/会议管理/查询.api.json'],
  );
  assert.deepEqual(
    await resolveWorkspaceWriterScopes(
      unclassifiedTool,
      {},
      { workspace, currentDirectory: '/workspace' },
      ['/workspace/会议管理'],
    ),
    ['/workspace/会议管理'],
  );
  assert.deepEqual(
    await resolveWorkspaceWriterScopes(
      targetedTool,
      { path: '会议管理/查询.api.json' },
      { workspace, currentDirectory: '/workspace' },
      [],
    ),
    [],
  );
});

test('write scopes canonicalize separators, dot segments, ancestry, and Windows case', async () => {
  const workspace = {
    cwd: () => 'C:\\Repo',
    async resolvePath(candidate: string, base = 'C:\\Repo') {
      return path.win32.resolve(base, candidate);
    },
  } as unknown as WorkspaceAdapter;

  const scopes = await resolveSubagentWriteScopes(workspace, 'C:\\Repo', [
    'src\\pages\\..\\pages',
    'C:\\REPO\\SRC\\PAGES\\Dashboard.tsx',
    'src/api.ts',
  ]);
  assert.deepEqual(scopes, ['c:/repo/src/pages', 'c:/repo/src/api.ts']);
  await assert.rejects(
    resolveSubagentWriteScopes(workspace, 'C:\\Repo', ['..\\outside']),
    (error: unknown) =>
      error instanceof Error && 'code' in error && error.code === 'AGENT_WRITE_SCOPE_VIOLATION',
  );
});

test('sub-agent file activity records successful reads and mutations once', () => {
  const activity = createSubagentFileActivity();
  recordSubagentFileActivity(activity, {
    type: 'file_read',
    toolUseId: 'read-1',
    filePath: 'src/input.ts',
    startLine: 1,
    numLines: 10,
    totalLines: 10,
  });
  recordSubagentFileActivity(activity, {
    type: 'file_read',
    toolUseId: 'read-2',
    filePath: 'src/input.ts',
    startLine: 1,
    numLines: 10,
    totalLines: 10,
  });
  recordSubagentFileActivity(activity, {
    type: 'file_move_applied',
    toolUseId: 'move-1',
    sourcePath: 'src/old.ts',
    destinationPath: 'src/new.ts',
    sourceIsDirectory: false,
  });
  assert.deepEqual(activity.filesRead, ['src/input.ts']);
  assert.deepEqual(activity.filesChanged, ['src/old.ts', 'src/new.ts']);
});

test('SubagentCoordinator caps active work at three and queues the remainder', async () => {
  const coordinator = new SubagentCoordinator({ maxActive: 3, maxQueued: 8 });
  const gates = Array.from({ length: 4 }, () => deferred<void>());
  let active = 0;
  let peak = 0;
  const handles = gates.map((gate, index) =>
    coordinator.start(request(`task-${index}`), async () => {
      active++;
      peak = Math.max(peak, active);
      await gate.promise;
      active--;
      return { status: 'completed', summary: `done-${index}` };
    }),
  );

  assert.equal(coordinator.list().filter((run) => run.state === 'running').length, 3);
  assert.equal(coordinator.list().filter((run) => run.state === 'queued').length, 1);
  gates[0]!.resolve();
  await handles[0]!.completion;
  assert.equal(coordinator.list().filter((run) => run.state === 'running').length, 3);
  gates.slice(1).forEach((gate) => gate.resolve());
  await Promise.all(handles.map((handle) => handle.completion));
  assert.equal(peak, 3);
});

test('SubagentCoordinator emits one authoritative terminal snapshot', async () => {
  const traces: AgentTraceEvent[] = [];
  const coordinator = new SubagentCoordinator({
    trace: { emit: (event) => traces.push(event) },
  });
  const handle = coordinator.start(request('terminal-trace'), async (context) => {
    context.reportMetrics?.({
      phase: 'completed',
      turns: 3,
      modelRequests: 2,
      permissionWaitMs: 120,
      writerWaitMs: 45,
      lastMilestone: 'diff',
    });
    return { status: 'completed', summary: 'done' };
  });
  await handle.completion;

  const terminal = traces.filter((event) => event.name === 'subagent.run.terminal');
  assert.equal(terminal.length, 1);
  assert.equal(terminal[0]?.data?.status, 'completed');
  assert.equal(terminal[0]?.data?.phase, 'completed');
  assert.equal(terminal[0]?.data?.permissionWaitMs, 120);
  assert.equal(terminal[0]?.data?.writerWaitMs, 45);
  assert.equal(terminal[0]?.data?.lastMilestone, 'diff');
  assert.equal(terminal[0]?.data?.terminalSource, 'executor');
  assert.equal((terminal[0]?.data?.metrics as { modelRequests?: number })?.modelRequests, 2);
});

test('explicit concurrency and queue capacity are not rewritten to hidden ceilings', async () => {
  const coordinator = new SubagentCoordinator({ maxActive: 17, maxQueued: 65 });
  const gate = deferred<void>();
  const handles = Array.from({ length: 82 }, (_, index) =>
    coordinator.start(request(`configured-${index}`), async () => {
      await gate.promise;
      return { status: 'completed', summary: 'done' };
    }),
  );
  assert.equal(coordinator.list().filter((run) => run.state === 'running').length, 17);
  assert.equal(coordinator.list().filter((run) => run.state === 'queued').length, 65);
  gate.resolve();
  await Promise.all(handles.map((handle) => handle.completion));
  assert.equal(coordinator.list().filter((run) => run.state === 'completed').length, 82);
});

test('delegated events and observed file identities retain entries beyond the old preview limits', async () => {
  const coordinator = new SubagentCoordinator();
  const handle = coordinator.start(request('complete observations'), async ({ emit }) => {
    const activity = createSubagentFileActivity();
    for (let index = 0; index < 600; index++) {
      const event: AgentStreamEvent = {
        type: 'file_write_applied',
        toolUseId: `write-${index}`,
        filePath: `file-${index}.txt`,
        structuredPatch: [],
        mode: 'create',
      };
      recordSubagentFileActivity(activity, event);
      emit(event);
    }
    return {
      status: 'completed',
      summary: 'all observations retained',
      filesChanged: activity.filesChanged,
    };
  });
  const result = await handle.completion;
  const events = [];
  for await (const event of handle.events) events.push(event);
  assert.equal(events.filter((event) => event.type === 'file_write_applied').length, 600);
  assert.equal(result.filesChanged?.length, 600);
  assert.equal(result.filesChanged?.at(-1), 'file-599.txt');
});

test('SubagentCoordinator assigns stable unique names within each root run', async () => {
  const coordinator = new SubagentCoordinator({ maxActive: 12 });
  const handles = Array.from({ length: 12 }, (_, index) =>
    coordinator.start(request(`named-${index}`), async () => ({
      status: 'completed',
      summary: `done-${index}`,
    })),
  );
  const firstSnapshot = coordinator.list('root-1').map((run) => [run.runId, run.displayName]);
  const secondSnapshot = coordinator.list('root-1').map((run) => [run.runId, run.displayName]);
  assert.deepEqual(secondSnapshot, firstSnapshot);
  assert.equal(new Set(firstSnapshot.map(([, name]) => name)).size, 12);
  assert.deepEqual(
    firstSnapshot.map(([, name]) => name),
    [
      'Curie',
      'Turing',
      'Noether',
      'Euler',
      'Hopper',
      'Lovelace',
      'Tesla',
      'Faraday',
      'Gauss',
      'Bohr',
      'Curie 2',
      'Turing 2',
    ],
  );
  await Promise.all(handles.map((handle) => handle.completion));
});

test('SubagentCoordinator runs disjoint writers concurrently and serializes overlapping scopes', async () => {
  const coordinator = new SubagentCoordinator({ maxActive: 3 });
  const writerOneGate = deferred<void>();
  const writerTwoGate = deferred<void>();
  const writerOne = coordinator.start(
    { ...request('writer-1'), access: 'write', writeScopes: ['src/a'] },
    async ({ run, signal }) => {
      const release = await coordinator.acquireWriter(run.runId, signal, ['src/a/file.ts']);
      await writerOneGate.promise;
      release();
      return { status: 'completed', summary: 'writer one' };
    },
  );
  const writerTwo = coordinator.start(
    { ...request('writer-2'), access: 'write', writeScopes: ['src/b'] },
    async ({ run, signal }) => {
      const release = await coordinator.acquireWriter(run.runId, signal, ['src/b/file.ts']);
      await writerTwoGate.promise;
      release();
      return { status: 'completed', summary: 'writer two' };
    },
  );
  const writerThree = coordinator.start(
    { ...request('writer-3'), access: 'write', writeScopes: ['src/a/nested'] },
    async ({ run, signal }) => {
      const release = await coordinator.acquireWriter(run.runId, signal, ['src/a/file.ts']);
      release();
      return { status: 'completed', summary: 'writer three' };
    },
  );

  assert.equal(
    coordinator.list().find((run) => run.runId === writerOne.run.runId)?.state,
    'running',
  );
  assert.equal(
    coordinator.list().find((run) => run.runId === writerTwo.run.runId)?.state,
    'running',
  );
  assert.equal(
    coordinator.list().find((run) => run.runId === writerThree.run.runId)?.state,
    'waiting_writer',
  );
  assert.match(
    coordinator.list().find((run) => run.runId === writerThree.run.runId)?.currentActivity ?? '',
    /writer Curie.*src\/a\/file\.ts/i,
  );
  writerOneGate.resolve();
  await writerOne.completion;
  await writerThree.completion;
  writerTwoGate.resolve();
  await writerTwo.completion;
});

test('SubagentCoordinator preserves FIFO order inside a conflicting scope while allowing disjoint work', async () => {
  const coordinator = new SubagentCoordinator({ maxActive: 4 });
  const activeGate = deferred<void>();
  const parentGate = deferred<void>();
  const siblingGate = deferred<void>();
  const starts: string[] = [];
  const active = coordinator.start(
    { ...request('active'), access: 'write', writeScopes: ['src/a/active'] },
    async ({ run, signal }) => {
      const release = await coordinator.acquireWriter(run.runId, signal, ['src/a/active.ts']);
      starts.push('active');
      await activeGate.promise;
      release();
      return { status: 'completed', summary: 'active done' };
    },
  );
  const parent = coordinator.start(
    { ...request('parent'), access: 'write', writeScopes: ['src/a'] },
    async ({ run, signal }) => {
      const release = await coordinator.acquireWriter(run.runId, signal, ['src/a']);
      starts.push('parent');
      await parentGate.promise;
      release();
      return { status: 'completed', summary: 'parent done' };
    },
  );
  const sibling = coordinator.start(
    { ...request('sibling'), access: 'write', writeScopes: ['src/a/sibling'] },
    async ({ run, signal }) => {
      const release = await coordinator.acquireWriter(run.runId, signal, ['src/a/sibling.ts']);
      starts.push('sibling');
      await siblingGate.promise;
      release();
      return { status: 'completed', summary: 'sibling done' };
    },
  );
  const disjoint = coordinator.start(
    { ...request('disjoint'), access: 'write', writeScopes: ['src/b'] },
    async ({ run, signal }) => {
      const release = await coordinator.acquireWriter(run.runId, signal, ['src/b/file.ts']);
      starts.push('disjoint');
      release();
      return { status: 'completed', summary: 'disjoint done' };
    },
  );

  try {
    await disjoint.completion;
    assert.deepEqual(starts, ['active', 'disjoint']);
    assert.equal(
      coordinator.list().find((run) => run.runId === sibling.run.runId)?.state,
      'waiting_writer',
    );
    activeGate.resolve();
    await active.completion;
    assert.deepEqual(starts, ['active', 'disjoint', 'parent']);
    parentGate.resolve();
    await parent.completion;
    assert.deepEqual(starts, ['active', 'disjoint', 'parent', 'sibling']);
    siblingGate.resolve();
    await sibling.completion;
  } finally {
    activeGate.resolve();
    parentGate.resolve();
    siblingGate.resolve();
    await Promise.allSettled([
      active.completion,
      parent.completion,
      sibling.completion,
      disjoint.completion,
    ]);
  }
});

test('SubagentCoordinator keeps global writers exclusive and reference-counts reentrant leases', async () => {
  const coordinator = new SubagentCoordinator({ maxActive: 3 });
  const releaseGlobalOne = await coordinator.acquireWriter('root-agent');
  const releaseGlobalTwo = await coordinator.acquireWriter('root-agent');
  const writer = coordinator.start(
    { ...request('writer'), access: 'write', writeScopes: ['src/c'] },
    async ({ run, signal }) => {
      const release = await coordinator.acquireWriter(run.runId, signal, ['src/c/file.ts']);
      release();
      return { status: 'completed', summary: 'writer' };
    },
  );
  assert.equal(
    coordinator.list().find((run) => run.runId === writer.run.runId)?.state,
    'waiting_writer',
  );
  releaseGlobalOne();
  assert.equal(
    coordinator.list().find((run) => run.runId === writer.run.runId)?.state,
    'waiting_writer',
  );
  releaseGlobalTwo();
  assert.equal((await writer.completion).status, 'completed');
});

test('SubagentCoordinator tracks multiple leases for one owner and releases canceled waiters', async () => {
  const coordinator = new SubagentCoordinator({ maxActive: 3 });
  const releaseA = await coordinator.acquireWriter('owner-a', undefined, ['src/a.ts']);
  const releaseB = await coordinator.acquireWriter('owner-a', undefined, ['src/b.ts']);
  const waitAController = new AbortController();
  const waitBController = new AbortController();
  let acquiredA = false;
  let acquiredB = false;
  const waitA = coordinator
    .acquireWriter('owner-b', waitAController.signal, ['src/a.ts'])
    .then((release) => {
      acquiredA = true;
      release();
    });
  const waitB = coordinator
    .acquireWriter('owner-c', waitBController.signal, ['src/b.ts'])
    .then((release) => {
      acquiredB = true;
      release();
    });

  await Promise.resolve();
  assert.equal(acquiredA, false);
  assert.equal(acquiredB, false);
  waitAController.abort('cancel A');
  await assert.rejects(waitA, /cancel A/);
  releaseA();
  await Promise.resolve();
  assert.equal(acquiredB, false);
  releaseB();
  await waitB;
  assert.equal(acquiredB, true);
});

test('SubagentCoordinator retains complete delegated instructions, paths and results', async () => {
  const coordinator = new SubagentCoordinator();
  let captured!: SubagentExecutorContext;
  const handle = coordinator.start(
    {
      ...request('bounded'),
      prompt: '你'.repeat(20_000),
      contextSummary: '上下文'.repeat(2_000) + 'context-tail',
      acceptanceCriteria: Array.from({ length: 100 }, () => '验收'.repeat(500)),
      referencedPaths: Array.from(
        { length: 100 },
        (_, index) => `src/${'长'.repeat(500)}-${index}`,
      ),
      writeScopes: Array.from(
        { length: 100 },
        (_, index) => `src/scope-${'长'.repeat(500)}-${index}`,
      ),
    },
    async (context) => {
      captured = context;
      return {
        status: 'completed',
        summary: '好'.repeat(10_000),
        evidence: Array.from({ length: 100 }, () => '证据'.repeat(500)),
        filesRead: Array.from({ length: 100 }, (_, index) => `src/file-${index}.ts`),
        tests: Array.from({ length: 100 }, () => 'test output'.repeat(100)),
      };
    },
  );
  const result = await handle.completion;
  assert.equal(captured.context.task === '你'.repeat(20_000), true);
  assert.equal(captured.context.contextSummary?.endsWith('context-tail'), true);
  assert.equal(captured.context.acceptanceCriteria?.length, 100);
  assert.equal(captured.context.acceptanceCriteria?.[99] === '验收'.repeat(500), true);
  assert.equal(captured.context.referencedPaths?.length, 100);
  assert.equal(captured.context.writeScopes.length, 100);
  assert.equal(
    result.summary === '好'.repeat(10_000),
    true,
    'the complete summary must be retained',
  );
  assert.equal(result.evidence?.length, 100);
  assert.equal(result.tests?.length, 100);
  assert.throws(
    () =>
      new SubagentCoordinator().start({ ...request('nested'), depth: 2 }, async () => ({
        status: 'completed',
        summary: 'never',
      })),
    /nested sub-agents/i,
  );
});

test('FB02-sized metadata must not remove the end of a completed subagent report', async () => {
  const coordinator = new SubagentCoordinator();
  const usage = { inputTokens: 27805, outputTokens: 1197, totalTokens: 29002 };
  const tail = '\nEND_OF_COMPLETE_REPORT';
  const ascii = 'x'.repeat(2474 - tail.length) + tail;
  const extraBytes =
    3976 -
    new TextEncoder().encode(JSON.stringify({ status: 'completed', summary: ascii, usage }))
      .byteLength;
  const wide = '中'.repeat(Math.floor(extraBytes / 2)) + (extraBytes % 2 ? 'é' : '');
  const summary = wide + ascii.slice(wide.length);
  assert.equal(summary.length, 2474);
  assert.equal(
    new TextEncoder().encode(JSON.stringify({ status: 'completed', summary, usage })).byteLength,
    3976,
  );
  const handle = coordinator.start(request('complete report'), async () => ({
    status: 'completed',
    summary,
    usage,
    stopReason: 'end_turn',
    metrics: {
      turns: 2,
      modelRequests: 2,
      modelDurationMs: 61326,
      resourceReads: 0,
      uniqueResourceReads: 0,
      duplicateResourceReads: 0,
      contextPackResources: 0,
      contextLoads: 0,
      writeCalls: 0,
      editCalls: 0,
      submitAttempts: 0,
      submitRejected: 0,
      submitSucceeded: 0,
      schemaIssueCount: 0,
      validateCalls: 0,
      validateSucceeded: 0,
      diffCalls: 0,
      diffSucceeded: 0,
      phase: 'completed',
    },
  }));
  const result = await handle.completion;
  assert.equal(result.summary === summary, true, 'metadata must not trim the report');
  assert.equal(coordinator.list('root-1')[0]?.result?.summary === summary, true);
  assert.ok(result.summary.endsWith(tail));
});

test('sequential completed subagents do not consume a lifetime quota or rewrite explicit turn limits', async () => {
  const coordinator = new SubagentCoordinator();
  for (let index = 0; index < 13; index++) {
    const handle = coordinator.start(
      { ...request(`independent-${index}`), maxTurns: 40 },
      async ({ context }) => {
        assert.equal(context.maxTurns, 40);
        return { status: 'completed', summary: 'Independent work completed.' };
      },
    );
    assert.equal((await handle.completion).status, 'completed');
  }
  assert.equal(coordinator.list().length, 13);
});

test('parent result injection and AgentList/AgentWait views stay below 12 KiB', async () => {
  const coordinator = new SubagentCoordinator({ maxActive: 12 });
  const handles = Array.from({ length: 12 }, (_, index) =>
    coordinator.start(request(`large-result-${index}`), async () => ({
      status: 'completed',
      summary: '长'.repeat(8_000),
      evidence: Array.from({ length: 20 }, () => '证据'.repeat(300)),
      blockers: Array.from({ length: 20 }, () => '阻塞'.repeat(300)),
    })),
  );
  const results = await Promise.all(handles.map((handle) => handle.completion));
  const injected = formatSubagentResultsForParent(results);
  const newline = injected.indexOf('\n');
  assert.ok(new TextEncoder().encode(injected).byteLength <= 12 * 1024);
  assert.doesNotThrow(() => JSON.parse(injected.slice(newline + 1)));

  const formatted = formatSubagentRunsForTool(coordinator.list());
  assert.ok(new TextEncoder().encode(formatted.content).byteLength <= 12 * 1024);
  assert.ok(
    new TextEncoder().encode(JSON.stringify({ runs: formatted.runs })).byteLength <= 12 * 1024,
  );
  assert.equal(formatted.runs.length, 12);
  assert.equal('result' in formatted.runs[0]!, false);
  assert.equal(formatted.total, 12);
  assert.equal(formatted.truncated, true);
  assert.ok(formatted.runs.every((run) => run.summaryTruncated && run.summaryCodePoints === 8_000));
  assert.ok(formatted.runs.every((run) => run.resultRead?.includes(run.runId)));
  const previews = JSON.parse(injected.slice(newline + 1)) as Array<{
    summaryTruncated?: boolean;
    resultRead?: string;
    runId: string;
  }>;
  assert.ok(previews.every((run) => run.summaryTruncated && run.resultRead?.includes(run.runId)));
  assert.ok(results.every((result) => result.summary === '长'.repeat(8_000)));

  const manyResults = Array.from({ length: 120 }, (_, index) => ({
    ...results[0]!,
    runId: `run-${index}-${'x'.repeat(32)}`,
    summary: 'Completed original report.',
    evidence: undefined,
    blockers: undefined,
  }));
  const manyInjected = formatSubagentResultsForParent(manyResults);
  assert.ok(new TextEncoder().encode(manyInjected).byteLength <= 12 * 1024);
  assert.match(manyInjected, /120 total/);
  assert.match(manyInjected, /Omitted previews: [1-9]\d*/);
  assert.match(manyInjected, /AgentWait/);
  const retained = JSON.parse(manyInjected.slice(manyInjected.lastIndexOf('\n') + 1)) as unknown[];
  assert.ok(retained.length > 0 && retained.length < manyResults.length);
});

test('AgentWait pages the same report in Unicode code points within the actual model budget', async () => {
  const coordinator = new SubagentCoordinator();
  const summary = '中🚀\n"'.repeat(200) + 'END_OF_ORIGINAL_REPORT';
  const handle = coordinator.start(request('Unicode report'), async () => ({
    status: 'completed',
    summary,
  }));
  await handle.completion;
  const total = Array.from(summary).length;
  const pieces: string[] = [];
  let offset = 0;
  for (let calls = 0; calls < 30; calls++) {
    const result = await executeRuntimeTool(
      createAgentWaitTool(),
      {
        run_ids: [handle.run.runId],
        result_offset: offset,
        result_limit: 10000,
      },
      { subagents: coordinator, rootRunId: 'root-1', toolResultMaxChars: 500 },
    );
    assert.equal(result.isError, undefined);
    assert.ok(result.content.length <= 500);
    const page = JSON.parse(result.content) as {
      runId: string;
      unit: string;
      offset: number;
      total: number;
      nextOffset: number | null;
      complete: boolean;
      summary: string;
    };
    assert.deepEqual(page, result.data);
    assert.equal(page.runId, handle.run.runId);
    assert.equal(page.unit, 'unicode-codepoints');
    assert.equal(page.offset, offset);
    assert.equal(page.total, total);
    assert.doesNotMatch(page.summary, /\p{Surrogate}/u);
    pieces.push(page.summary);
    const end = offset + Array.from(page.summary).length;
    assert.equal(page.nextOffset, end === total ? null : end);
    assert.equal(page.complete, end === total);
    if (page.complete) break;
    assert.ok(end > offset);
    offset = end;
  }
  assert.equal(pieces.join('') === summary, true);
  assert.equal(coordinator.list('root-1')[0]?.result?.summary === summary, true);
});

test('report paging preserves root scope and rejects invalid or unrepresentable pages without advancing', async () => {
  const coordinator = new SubagentCoordinator();
  const own = coordinator.start(request('own report'), async () => ({
    status: 'completed',
    summary: 'own report',
  }));
  const foreign = coordinator.start(
    { ...request('foreign report'), rootRunId: 'root-2' },
    async () => ({ status: 'completed', summary: 'foreign report' }),
  );
  await Promise.all([own.completion, foreign.completion]);
  const tool = createAgentWaitTool();
  for (const [runIds, rootRunId] of [
    [[foreign.run.runId], 'root-1'],
    [[own.run.runId], undefined],
    [[own.run.runId, foreign.run.runId], 'root-1'],
  ] as const) {
    const result = await executeRuntimeTool(
      tool,
      { run_ids: runIds, result_offset: 0 },
      { subagents: coordinator, rootRunId },
    );
    assert.equal(result.errorCode, 'AGENT_WAIT_SCOPE_VIOLATION');
  }
  for (const input of [
    { result_offset: -1 },
    { result_offset: 0.5 },
    { result_offset: Number.MAX_SAFE_INTEGER + 1 },
    { result_limit: 0 },
    { result_limit: Infinity },
  ]) {
    const result = await executeRuntimeTool(
      tool,
      { run_ids: [own.run.runId], result_offset: 0, ...input },
      { subagents: coordinator, rootRunId: 'root-1' },
    );
    assert.equal(result.errorCode, 'AGENT_RESULT_PAGE_INPUT_INVALID');
  }
  const beyond = await executeRuntimeTool(
    tool,
    { run_ids: [own.run.runId], result_offset: 99 },
    { subagents: coordinator, rootRunId: 'root-1' },
  );
  assert.equal(beyond.errorCode, 'AGENT_RESULT_OFFSET_OUT_OF_RANGE');
  const tiny = await executeRuntimeTool(
    tool,
    { run_ids: [own.run.runId], result_offset: 0 },
    { subagents: coordinator, rootRunId: 'root-1', toolResultMaxChars: 60 },
  );
  assert.equal(tiny.errorCode, 'AGENT_RESULT_BUDGET_UNAVAILABLE');
  assert.equal(Object.hasOwn(tiny.data as object, 'nextOffset'), false);
  const gate = deferred<void>();
  const active = coordinator.start(request('unfinished report'), async () => {
    await gate.promise;
    return { status: 'completed', summary: 'later' };
  });
  try {
    const pending = await executeRuntimeTool(
      tool,
      { run_ids: [active.run.runId], result_offset: 0 },
      { subagents: coordinator, rootRunId: 'root-1' },
    );
    assert.equal(pending.errorCode, 'AGENT_RESULT_UNAVAILABLE');
  } finally {
    gate.resolve();
    await active.completion;
  }
});

test('SubagentCoordinator rejects unscoped writers and times out signal-ignoring executors', async () => {
  const coordinator = new SubagentCoordinator({ maxActive: 1, maxRunMs: 15 });
  assert.throws(
    () =>
      coordinator.start(
        { ...request('unsafe-writer'), access: 'write', writeScopes: [] },
        async () => ({ status: 'completed', summary: 'never' }),
      ),
    /write scope/i,
  );
  const hanging = coordinator.start(
    { ...request('hanging-writer'), access: 'write', writeScopes: ['src'] },
    async () => await new Promise(() => undefined),
  );
  const queued = coordinator.start(request('queued-reader'), async () => ({
    status: 'completed',
    summary: 'reader released',
  }));
  assert.equal((await hanging.completion).errorCode, 'AGENT_TIMEOUT');
  assert.equal((await queued.completion).status, 'completed');
});

test('writer workspace rejects adapters without declared atomic write CAS', async () => {
  const workspace = {
    cwd: () => '/workspace',
  } as never;
  await assert.rejects(
    createScopedWorkspaceAdapter(workspace, '/workspace', 'write', ['src']),
    (error: unknown) =>
      error instanceof Error &&
      (error as Error & { code?: string }).code === 'AGENT_WORKSPACE_CAS_UNAVAILABLE',
  );
  const coordinator = new SubagentCoordinator();
  const handle = coordinator.start(
    { ...request('no-cas-writer'), access: 'write', writeScopes: ['src'] },
    async () => {
      await createScopedWorkspaceAdapter(workspace, '/workspace', 'write', ['src']);
      return { status: 'completed', summary: 'unreachable' };
    },
  );
  assert.equal((await handle.completion).errorCode, 'AGENT_WORKSPACE_CAS_UNAVAILABLE');
});

test('SubagentCoordinator cancels one run without canceling siblings', async () => {
  const coordinator = new SubagentCoordinator({ maxActive: 2 });
  const gate = deferred<void>();
  const first = coordinator.start(
    request('cancel-me'),
    async () => await new Promise<never>(() => undefined),
  );
  const second = coordinator.start(request('keep-me'), async () => {
    await gate.promise;
    return { status: 'completed', summary: 'kept' };
  });
  assert.equal(coordinator.cancel(first.run.runId), true);
  assert.equal((await first.completion).status, 'canceled');
  assert.equal(coordinator.list().find((run) => run.runId === second.run.runId)?.state, 'running');
  gate.resolve();
  assert.equal((await second.completion).status, 'completed');
});

test('SubagentCoordinator exposes model rate-limit state and diagnostics', async () => {
  const coordinator = new SubagentCoordinator();
  const states: string[] = [];
  const unsubscribe = coordinator.subscribe(({ run }) => states.push(run.state));
  const handle = coordinator.start(request('limited'), async ({ emit }) => {
    emit({
      type: 'scheduler_status',
      phase: 'waiting_rate_limit',
      state: 'waiting_rate_limit',
      retryAt: '2030-01-01T00:00:00.000Z',
      limitingDimension: 'requests',
      poolId: 'pool-hash',
      errorCode: 'MODEL_RATE_LIMITED',
    });
    emit({ type: 'scheduler_status', phase: 'resumed', state: 'running' });
    return { status: 'completed', summary: 'resumed' };
  });
  await handle.completion;
  unsubscribe();
  assert.equal(states.includes('waiting_rate_limit'), true);
  const run = coordinator.list()[0]!;
  assert.equal(run.retryAt, undefined);
  assert.equal(run.limitingDimension, undefined);
  assert.equal(run.schedulerPoolId, 'pool-hash');
  assert.equal(run.state, 'completed');
});

test('SubagentCoordinator reports empty summaries as facts or incomplete results', async () => {
  const coordinator = new SubagentCoordinator({ maxActive: 2 });
  const changed = coordinator.start(request('changed without prose'), async () => ({
    status: 'completed',
    summary: '',
    filesChanged: ['src/a.ts', 'src/b.ts'],
  }));
  const empty = coordinator.start(request('empty result'), async () => ({
    status: 'completed',
    summary: '',
  }));

  const changedResult = await changed.completion;
  assert.equal(changedResult.status, 'completed');
  assert.match(changedResult.summary, /Changed 2 file\(s\): src\/a\.ts, src\/b\.ts/);
  const emptyResult = await empty.completion;
  assert.equal(emptyResult.status, 'incomplete');
  assert.equal(emptyResult.errorCode, 'AGENT_EMPTY_SUMMARY');
  assert.doesNotMatch(emptyResult.summary, /completed without a summary/i);
});

test('SubagentCoordinator ignores executor events that arrive after a forced terminal', async () => {
  const coordinator = new SubagentCoordinator({ maxRunMs: 10 });
  const states: string[] = [];
  coordinator.subscribe(({ run }) => states.push(run.state));
  const handle = coordinator.start(request('late-emitter'), async ({ emit }) => {
    await new Promise((resolve) => setTimeout(resolve, 30));
    emit({
      type: 'permission_request',
      requestId: 'late-permission',
      toolName: 'Write',
      input: {},
      message: 'late',
    });
    return { status: 'completed', summary: 'too late' };
  });
  const result = await handle.completion;
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(result.status, 'incomplete');
  assert.equal(result.errorCode, 'AGENT_TIMEOUT');
  assert.equal(coordinator.list()[0]?.state, 'incomplete');
  const terminalIndex = states.lastIndexOf('incomplete');
  assert.equal(states.slice(terminalIndex + 1).includes('waiting_permission'), false);
});

test('SubagentCoordinator preserves live metrics and classifies unresolved permission timeouts', async () => {
  const coordinator = new SubagentCoordinator({ maxRunMs: 40 });
  const handle = coordinator.start(
    {
      ...request('permission timeout'),
      agentType: 'locode-page-writer',
      access: 'write',
      writeScopes: ['/workspace/账号管理/账号表单.page.json'],
    },
    async ({ emit, reportMetrics }) => {
      reportMetrics(
        {
          turns: 3,
          modelRequests: 3,
          modelDurationMs: 12_345,
          contextLoads: 1,
          contextPackResources: 7,
          writeCalls: 1,
          submitAttempts: 1,
          phase: 'writing',
        },
        { inputTokens: 17_459, outputTokens: 13_756, totalTokens: 31_215 },
      );
      emit({
        type: 'permission_request',
        requestId: 'permission-write-1',
        toolName: 'Write',
        input: { path: '/workspace/账号管理/账号表单.page.json' },
        message: 'Allow page write?',
      });
      return await new Promise(() => undefined);
    },
  );

  const attention = await coordinator.wait([handle.run.runId], 100, {
    returnOnAttention: true,
  });
  assert.equal(attention[0]?.state, 'waiting_permission');
  assert.equal(attention[0]?.attentionRequired?.toolName, 'Write');
  assert.equal(attention[0]?.metrics?.modelRequests, 3);
  assert.equal(attention[0]?.metrics?.contextLoads, 1);

  const result = await handle.completion;
  assert.equal(result.status, 'incomplete');
  assert.equal(result.errorCode, 'AGENT_PERMISSION_TIMEOUT');
  assert.equal(result.stopReason, 'waiting_permission');
  assert.equal(result.metrics?.modelRequests, 3);
  assert.equal(result.metrics?.contextLoads, 1);
  assert.equal(result.metrics?.contextPackResources, 7);
  assert.equal(result.metrics?.submitAttempts, 1);
  assert.equal(result.metrics?.permissionWaitCount, 1);
  assert.ok((result.metrics?.permissionWaitMs ?? 0) > 0);
  assert.deepEqual(result.usage, {
    inputTokens: 17_459,
    outputTokens: 13_756,
    totalTokens: 31_215,
  });
  assert.match(result.summary, /等待 Write 授权/);
  assert.equal(coordinator.list()[0]?.attentionRequired, undefined);
});

test('SubagentCoordinator drains the executor final metrics snapshot before sealing a timeout', async () => {
  const coordinator = new SubagentCoordinator({ maxRunMs: 20 });
  const handle = coordinator.start(
    request('late timeout metrics'),
    async ({ signal, reportMetrics }) => {
      return await new Promise((resolve) => {
        signal.addEventListener(
          'abort',
          () => {
            setTimeout(() => {
              reportMetrics(
                {
                  modelRequests: 1,
                  modelDurationMs: 19,
                  submitAttempts: 1,
                  submitSucceeded: 1,
                  phase: 'submitted',
                },
                { inputTokens: 120, outputTokens: 80, totalTokens: 200 },
              );
              resolve({
                status: 'completed',
                summary: 'late success must not override timeout',
                metrics: {
                  turns: 1,
                  modelRequests: 1,
                  modelDurationMs: 19,
                  resourceReads: 0,
                  uniqueResourceReads: 0,
                  duplicateResourceReads: 0,
                  contextPackResources: 0,
                  contextLoads: 0,
                  writeCalls: 1,
                  editCalls: 0,
                  submitAttempts: 1,
                  submitRejected: 0,
                  submitSucceeded: 1,
                  schemaIssueCount: 0,
                  validateCalls: 0,
                  validateSucceeded: 0,
                  diffCalls: 0,
                  diffSucceeded: 0,
                  phase: 'completed',
                },
                usage: { inputTokens: 120, outputTokens: 80, totalTokens: 200 },
              });
            }, 5);
          },
          { once: true },
        );
      });
    },
  );

  const result = await handle.completion;
  assert.equal(result.status, 'incomplete');
  assert.equal(result.errorCode, 'AGENT_TIMEOUT');
  assert.equal(result.metrics?.modelRequests, 1);
  assert.equal(result.metrics?.modelDurationMs, 19);
  assert.equal(result.metrics?.submitSucceeded, 1);
  assert.equal(result.metrics?.phase, 'submitted');
  assert.deepEqual(result.usage, { inputTokens: 120, outputTokens: 80, totalTokens: 200 });
});

test('permission waits pause active execution budget and workflow repair phases can advance', async () => {
  const coordinator = new SubagentCoordinator({ maxRunMs: 1000 });
  const handle = coordinator.start(
    request('permission budget'),
    async ({ emit, reportMetrics }) => {
      await new Promise((resolve) => setTimeout(resolve, 650));
      reportMetrics({ phase: 'repairing', submitRejected: 1 });
      emit({
        type: 'permission_request',
        requestId: 'permission-budget-1',
        toolName: 'Write',
        input: {},
        message: 'Allow repair?',
      });
      await new Promise((resolve) => setTimeout(resolve, 650));
      emit({
        type: 'permission_resolved',
        requestId: 'permission-budget-1',
        decision: { behavior: 'allow' },
      });
      reportMetrics({ phase: 'submitted', submitSucceeded: 1 });
      reportMetrics({ phase: 'validating', validateSucceeded: 1 });
      reportMetrics({ phase: 'diffing', diffSucceeded: 1 });
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { status: 'completed', summary: 'repaired' };
    },
  );

  const result = await handle.completion;
  assert.equal(result.status, 'completed');
  assert.equal(result.metrics?.phase, 'diffing');
  assert.equal(result.metrics?.submitRejected, 1);
  assert.equal(result.metrics?.submitSucceeded, 1);
  assert.ok((result.metrics?.permissionWaitMs ?? 0) >= 500);
});

test('AgentWait returns attentionRequired for current-root permission prompts without polling', async () => {
  const coordinator = new SubagentCoordinator({ maxRunMs: 1_000 });
  const beginPermission = deferred<void>();
  const gate = deferred<void>();
  const permissionResolved = deferred<void>();
  const finish = deferred<void>();
  const handle = coordinator.start(request('needs permission'), async ({ run, emit }) => {
    await beginPermission.promise;
    emit({
      type: 'permission_request',
      requestId: 'permission-read-1',
      toolName: 'Read',
      input: { path: '/workspace/input.json' },
      message: 'Allow read?',
    });
    emit({
      type: 'scheduler_status',
      phase: 'waiting_rate_limit',
      state: 'waiting_rate_limit',
      retryAt: new Date(Date.now() + 1_000).toISOString(),
    });
    const releaseWriter = await coordinator.acquireWriter(run.runId, undefined, [
      '/workspace/parallel.json',
    ]);
    releaseWriter();
    await gate.promise;
    emit({
      type: 'permission_resolved',
      requestId: 'permission-read-1',
      decision: { behavior: 'allow' },
    });
    permissionResolved.resolve();
    await finish.promise;
    emit({
      type: 'scheduler_status',
      phase: 'resumed',
      state: 'running',
    });
    return { status: 'completed', summary: 'permission resolved' };
  });
  const otherRoot = coordinator.start(
    { ...request('other root'), rootRunId: 'root-2', parentRunId: 'root-2' },
    async () => ({ status: 'completed', summary: 'other' }),
  );

  const tool = createAgentWaitTool();
  const waitResult = executeRuntimeTool(
    tool,
    { run_ids: [handle.run.runId] },
    {
      subagents: coordinator,
      rootRunId: 'root-1',
    },
  );
  beginPermission.resolve();
  const result = await waitResult;
  assert.equal(result.isError, undefined);
  assert.match(result.content, /^ATTENTION_REQUIRED:/);
  const data = result.data as {
    attentionRequired: { type: string; runs: Array<{ runId: string; toolName: string }> };
  };
  assert.equal(data.attentionRequired.type, 'permission');
  assert.equal(data.attentionRequired.runs.length, 1);
  assert.equal(data.attentionRequired.runs[0]?.runId, handle.run.runId);
  assert.equal(data.attentionRequired.runs[0]?.toolName, 'Read');
  assert.equal(coordinator.list()[0]?.state, 'waiting_permission');
  assert.match(coordinator.list()[0]?.currentActivity ?? '', /Waiting for permission/);

  const crossRoot = await executeRuntimeTool(
    tool,
    { run_ids: [otherRoot.run.runId] },
    {
      subagents: coordinator,
      rootRunId: 'root-1',
    },
  );
  assert.equal(crossRoot.isError, true);
  assert.equal(crossRoot.errorCode, 'AGENT_WAIT_SCOPE_VIOLATION');

  gate.resolve();
  await permissionResolved.promise;
  assert.equal(coordinator.list()[0]?.state, 'waiting_rate_limit');
  finish.resolve();
  assert.equal((await handle.completion).status, 'completed');
  await otherRoot.completion;
});

test('AgentWait derives attention from raw runs even when bounded formatting drops the tail', async () => {
  const runs = Array.from(
    { length: 40 },
    (_, index): SubagentRun => ({
      runId: `subrun_${index}_${'r'.repeat(240)}`,
      rootRunId: 'root-large',
      traceId: 'trace-large',
      agentId: `agent_${index}_${'a'.repeat(240)}`,
      agentType: 'implement',
      displayName: `Agent ${index}`,
      description: 'large bounded run',
      access: 'write',
      writeScopes: [`/workspace/${index}.json`],
      state: 'running',
      background: true,
      depth: 1,
      createdAt: new Date(1_700_000_000_000 + index).toISOString(),
      currentActivity: 'x'.repeat(256),
      ...(index === 39
        ? {
            attentionRequired: {
              type: 'permission' as const,
              requestId: 'tail-permission',
              toolName: 'Write',
              requestedAt: new Date().toISOString(),
            },
          }
        : {}),
    }),
  );
  const subagents: SubagentControl = {
    list: () => runs,
    wait: async () => runs,
    cancel: () => false,
    cancelAll: () => 0,
    subscribe: () => () => undefined,
  };

  const result = await executeRuntimeTool(
    createAgentWaitTool(),
    {},
    {
      subagents,
      rootRunId: 'root-large',
    },
  );
  assert.match(result.content, /^ATTENTION_REQUIRED:/);
  const data = result.data as {
    attentionRequired: { runs: Array<{ runId: string; requestId: string }> };
    runs: Array<{ runId: string }>;
  };
  assert.equal(data.attentionRequired.runs[0]?.requestId, 'tail-permission');
  assert.equal(data.attentionRequired.runs[0]?.runId, runs[39]!.runId);
  assert.equal(
    data.runs.some((run) => run.runId === runs[39]!.runId),
    false,
  );
  assert.equal(data.runs.length < runs.length, true);
  assert.match(result.content, /"omittedCount":[1-9]/);
  assert.match(result.content, /"total":40/);
  assert.match(result.content, /"truncated":true/);
});

function request(description: string) {
  return {
    traceId: 'trace-1',
    rootRunId: 'root-1',
    parentRunId: 'root-1',
    agentType: 'analyze',
    description,
    prompt: description,
    cwd: '/workspace',
    access: 'read' as const,
    depth: 1,
  };
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function executeRuntimeTool(
  tool: RuntimeTool,
  input: unknown,
  context: Pick<ToolExecutionContext, 'subagents' | 'rootRunId' | 'toolResultMaxChars'>,
): Promise<ToolExecutionResult> {
  const iterator = tool.execute(input, context as ToolExecutionContext);
  while (true) {
    const step = await iterator.next();
    if (step.done) return step.value;
  }
}
