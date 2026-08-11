import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SubagentCoordinator,
  SubagentError,
  formatSubagentResultsForParent,
  formatSubagentRunsForTool,
  createScopedWorkspaceAdapter,
  createSubagentFileActivity,
  recordSubagentFileActivity,
  type SubagentExecutorContext,
} from '../src/index.js';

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

test('SubagentCoordinator serializes writers while allowing readers', async () => {
  const coordinator = new SubagentCoordinator({ maxActive: 3 });
  const writerGate = deferred<void>();
  const writerOne = coordinator.start(
    { ...request('writer-1'), access: 'write', writeScopes: ['src/a'] },
    async () => {
      await writerGate.promise;
      return { status: 'completed', summary: 'writer one' };
    },
  );
  const writerTwo = coordinator.start(
    { ...request('writer-2'), access: 'write', writeScopes: ['src/b'] },
    async () => ({ status: 'completed', summary: 'writer two' }),
  );
  const reader = coordinator.start(request('reader'), async () => ({
    status: 'completed',
    summary: 'reader',
  }));

  assert.equal(
    coordinator.list().find((run) => run.runId === writerTwo.run.runId)?.state,
    'waiting_writer',
  );
  await reader.completion;
  writerGate.resolve();
  await writerOne.completion;
  await writerTwo.completion;
  assert.equal(
    coordinator.list().find((run) => run.runId === writerTwo.run.runId)?.state,
    'completed',
  );
  const releaseMainWriter = await coordinator.acquireWriter('root-agent');
  const writerThree = coordinator.start(
    { ...request('writer-3'), access: 'write', writeScopes: ['src/c'] },
    async () => ({ status: 'completed', summary: 'writer three' }),
  );
  assert.equal(
    coordinator.list().find((run) => run.runId === writerThree.run.runId)?.state,
    'waiting_writer',
  );
  releaseMainWriter();
  assert.equal((await writerThree.completion).status, 'completed');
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
