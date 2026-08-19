import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import {
  SubagentCoordinator,
  SubagentError,
  formatSubagentResultsForParent,
  formatSubagentRunsForTool,
  createScopedWorkspaceAdapter,
  resolveSubagentWriteScopes,
  resolveWorkspaceWriterScopes,
  createSubagentFileActivity,
  recordSubagentFileActivity,
  type SubagentExecutorContext,
  type RuntimeTool,
  type WorkspaceAdapter,
} from '../src/index.js';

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

test('SubagentCoordinator enforces total, depth, context and result bounds', async () => {
  const coordinator = new SubagentCoordinator({ maxTotalPerRoot: 1 });
  let captured!: SubagentExecutorContext;
  const handle = coordinator.start(
    {
      ...request('bounded'),
      prompt: '你'.repeat(20_000),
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
  assert.ok(new TextEncoder().encode(JSON.stringify(captured.context)).byteLength <= 16 * 1024);
  assert.ok(new TextEncoder().encode(result.summary).byteLength <= 4 * 1024);
  assert.ok(new TextEncoder().encode(JSON.stringify(result)).byteLength <= 4 * 1024);
  assert.throws(
    () =>
      coordinator.start(request('overflow'), async () => ({
        status: 'completed',
        summary: 'never',
      })),
    SubagentError,
  );
  assert.throws(
    () =>
      new SubagentCoordinator({ maxDepth: 99 }).start(
        { ...request('nested'), depth: 2 },
        async () => ({ status: 'completed', summary: 'never' }),
      ),
    /depth/i,
  );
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
  assert.equal(result.status, 'interrupted');
  assert.equal(coordinator.list()[0]?.state, 'interrupted');
  const terminalIndex = states.lastIndexOf('interrupted');
  assert.equal(states.slice(terminalIndex + 1).includes('waiting_permission'), false);
});

function request(description: string) {
  return {
    traceId: 'trace-1',
    rootRunId: 'root-1',
    parentRunId: 'root-1',
    agentType: 'explore',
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
