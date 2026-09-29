import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryStorageAdapter,
  createToolPool,
  type AgentStreamEvent,
  type RuntimeTool,
  type BatchProgress,
} from '@local/claude-code-agent-runtime/browser';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from '../../../vendor/claude-lib/test/browserHarness.ts';
import { createPiAgentRuntime } from '../src/index.ts';

const document = { id: 'stable-id', description: 'required value', revision: 1 };
test('Pi refuses incomplete scope checkpoints before model execution and preserves saved data', async () => {
  const storage = createMemoryStorageAdapter();
  const saved = {
    version: 1,
    batch: {
      id: 'old',
      objective: 'Keep all work',
      items: [{ path: 'a.json', status: 'pending', checks: [] }],
    },
  };
  await storage.writeAgentMetadata('batch-progress-pi-batch', saved, 'pi-batch');
  const model = new ScriptedBrowserModel(async () => {
    throw new Error('Must not invoke model');
  });
  const workspace = createMemoryWorkspaceAdapter();
  const runtime = await createPiAgentRuntime({ adapters: { storage, model, workspace } });
  await assert.rejects(
    runtime.createSession({ sessionId: 'pi-batch', cwd: workspace.cwd(), resume: true }),
    /Invalid batch checkpoint/,
  );
  assert.equal(model.requests.length, 0);
  assert.deepEqual(await storage.readAgentMetadata('batch-progress-pi-batch'), saved);
});
const check = { pointer: '/description', contains: 'required' };
const scope = {
  id: 'full-scope',
  objective: 'Verify all artifacts',
  targets: ['a.json', 'b.json'],
};
const verify = (path: string) => ({ path, status: 'verify', checks: [check] });
const done = () =>
  browserStreamEvents([
    { type: 'text_delta', text: 'All done' },
    { type: 'message_stop', stopReason: 'stop' },
  ]);
const call = (input: unknown, name = 'TodoWrite') =>
  browserStreamEvents([
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: `call-${Math.random()}`,
      name,
      inputDelta: JSON.stringify(input),
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);
const fail = () =>
  browserStreamEvents([{ type: 'error', error: new Error('provider interrupted') }]);
const result = (events: AgentStreamEvent[]) => events.findLast((event) => event.type === 'result');

async function fixture(
  script: Array<() => ReturnType<typeof done>>,
  storage = createMemoryStorageAdapter(),
  readerName = 'Read',
) {
  let index = 0;
  const reads: string[] = [];
  const writes: string[] = [];
  const saves: string[] = [];
  const actual = new Map<string, unknown>(scope.targets.map((path) => [path, document]));
  const expected = new Map<string, unknown>(scope.targets.map((path) => [path, document]));
  const workspace = createMemoryWorkspaceAdapter();
  const model = new ScriptedBrowserModel(async () => (script[index++] ?? done)());
  const reader: RuntimeTool = {
    name: readerName,
    description: 'Saved artifact verification',
    inputSchema: { type: 'object' },
    effects: { workspace: 'read', external: 'read' },
    taskVerification: {
      supports: (path) => path.endsWith('.json'),
      prepare: async (path) => structuredClone(expected.get(path)),
      read: async (path) => {
        reads.push(path);
        const value = actual.get(path);
        if (value instanceof Error) throw value;
        return {
          expected: structuredClone(expected.get(path)),
          actual: value,
          valid: true,
          details: [],
        };
      },
    },
    async *execute() {
      yield* [];
      return { content: 'read' };
    },
  };
  const writer: RuntimeTool = {
    name: 'Write',
    description: 'Stage target',
    inputSchema: { type: 'object' },
    effects: { workspace: 'write' },
    taskEffect: 'prepare',
    taskTargets: (input) => [(input as { path: string }).path],
    async *execute(input) {
      yield* [];
      const { path, revision } = input as { path: string; revision: number };
      expected.set(path, { ...document, revision });
      writes.push(path);
      return { content: 'staged' };
    },
  };
  const runtime = await createPiAgentRuntime({
    adapters: { model, storage, workspace, permissions: browserAutoPermission() },
    toolRegistry: {
      createTools: (options) => [
        ...createToolPool(options).filter((tool) => tool.name === 'TodoWrite'),
        reader,
        writer,
        {
          name: 'Edit',
          description: 'Save with a lost response',
          inputSchema: { type: 'object' },
          effects: { external: 'write' },
          taskEffect: 'save',
          taskTargets: (input) => [(input as { path: string }).path],
          async *execute(input) {
            yield* [];
            const { path } = input as { path: string };
            saves.push(path);
            actual.set(path, structuredClone(expected.get(path)));
            return { content: 'Save response lost', isError: true };
          },
        },
      ],
    },
  });
  const session = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'pi-batch',
    resume: true,
  });
  const ledger = async () =>
    (await storage.readAgentMetadata('batch-progress-pi-batch'))?.batch as
      | BatchProgress
      | undefined;
  return {
    runtime,
    session,
    model,
    reads,
    writes,
    saves,
    actual,
    expected,
    storage,
    ledger,
    reader,
  };
}

test('Pi preserves complete scope, verifies every target and continues after a premature answer', async () => {
  const f = await fixture([
    () => call({ batch: scope, updates: [verify('a.json')] }),
    done,
    () =>
      call({
        batch: { ...scope, id: 'later-phase', targets: ['b.json'] },
        updates: [verify('b.json')],
      }),
    done,
  ]);
  try {
    const events = await collectBrowserEvents(f.session.send('Complete both artifacts'));
    assert.equal(result(events)?.stopReason, 'task_verified');
    assert.equal((await f.ledger())?.items.length, 2);
    assert.deepEqual(
      (await f.ledger())?.items.map((item) => item.status),
      ['completed', 'completed'],
    );
    assert.match(f.model.requests[2]!.system, /"total":2/);
    assert.match(f.model.requests[2]!.messages.at(-1)!.content, /NOT complete/);
    const toolResult = events.find((event) => event.type === 'tool_result');
    assert.equal(
      (
        toolResult?.result as {
          batchProgress: { requestedVerification: Array<{ status: string }> };
        }
      ).batchProgress.requestedVerification[0]!.status,
      'completed',
    );
  } finally {
    await f.runtime.dispose();
  }
});

test('Pi checkpoints survive compaction and a new runtime without replaying writes', async () => {
  const first = await fixture([() => call({ batch: scope, updates: [verify('a.json')] }), fail]);
  try {
    assert.equal(result(await collectBrowserEvents(first.session.send('Start')))!.isError, true);
    await first.session.compact({ keepLastMessages: 2 });
    assert.equal((await first.ledger())?.items[0]!.status, 'completed');
    const second = await fixture(
      [() => call({ updates: [verify('b.json')] }), done],
      first.storage,
    );
    try {
      assert.equal(
        result(await collectBrowserEvents(second.session.send('Continue')))!.stopReason,
        'task_verified',
      );
      assert.match(second.model.requests[0]!.system, /full-scope/);
      assert.equal(
        (await second.ledger())?.items[0]!.expected &&
          ((await second.ledger())!.items[0]!.expected as typeof document).id,
        'stable-id',
      );
      assert.deepEqual(second.writes, []);
    } finally {
      await second.runtime.dispose();
    }
  } finally {
    await first.runtime.dispose();
  }
});

test('Pi bounds repeated premature stops and retains an explicitly unfinished checkpoint', async () => {
  const f = await fixture([() => call({ batch: scope }), done]);
  try {
    const events = await collectBrowserEvents(f.session.send('Complete both'));
    assert.equal(result(events)?.isError, true);
    assert.equal(result(events)?.stopReason, 'task_stalled');
    assert.ok(f.model.requests.length <= 6);
    assert.equal((await f.ledger())?.settled, false);
    assert.deepEqual(
      (await f.ledger())?.items.map((item) => item.status),
      ['pending', 'pending'],
    );
  } finally {
    await f.runtime.dispose();
  }
});

test('Pi resolves a user decision in a later send and freshly verifies the preserved scope', async () => {
  const concern = 'Which rule should be described?';
  const f = await fixture([
    () => call({ batch: scope, updates: [{ ...verify('a.json'), concern }, verify('b.json')] }),
    done,
    () =>
      call({
        updates: [
          {
            ...verify('a.json'),
            resolveConcern: { previous: concern, resolution: 'User chose the implemented rule.' },
          },
        ],
      }),
    done,
  ]);
  try {
    assert.equal(
      result(await collectBrowserEvents(f.session.send('Review both targets')))?.stopReason,
      'needs_decision',
    );
    const reads = f.reads.length;
    assert.equal(
      result(await collectBrowserEvents(f.session.send('Use the implemented rule; verify it.')))
        ?.stopReason,
      'task_verified',
    );
    assert(f.reads.length > reads);
    const saved = (await f.ledger())!;
    assert.equal(saved.items.length, 2);
    assert.equal(saved.items[0]!.concern, undefined);
    assert.equal(saved.items[0]!.concernResolutions?.length, 1);
  } finally {
    await f.runtime.dispose();
  }
});

test('Pi retains waiting dependents and reports the upstream decision without stalling', async () => {
  const f = await fixture([
    () =>
      call({
        batch: scope,
        updates: [
          { ...verify('a.json'), dependencies: ['b.json'] },
          { path: 'b.json', status: 'blocked', reason: 'User must select an assignment rule' },
        ],
      }),
    done,
  ]);
  try {
    const events = await collectBrowserEvents(f.session.send('Complete the full scope'));
    assert.equal(result(events)?.stopReason, 'needs_decision');
    const batch = (await f.ledger())!;
    assert.deepEqual(
      batch.items.map((item) => item.status),
      ['in_progress', 'blocked'],
    );
    assert.deepEqual(batch.items[0]!.dependencyWait, ['b.json']);
    assert.equal(f.reads.length, 0);
  } finally {
    await f.runtime.dispose();
  }
});

for (const missing of [false, true])
  test(`Pi enforces the read-back requirement denominator (missing target: ${missing})`, async () => {
    const manifest = {
      approved: true,
      requirements: [
        {
          id: 'REQ-1',
          criterion: 'Required description',
          checks: [{ target: 'a.json', pointer: '/description', contains: 'required' }],
        },
        ...(missing
          ? [
              {
                id: 'REQ-2',
                criterion: 'Unregistered work',
                checks: [{ target: 'omitted.json', pointer: '/ok', equals: true }],
              },
            ]
          : []),
      ],
    };
    const f = await fixture([
      () =>
        call({
          batch: {
            id: 'requirements',
            objective: 'Full denominator',
            targets: ['a.json', 'plan.json'],
            requirementSource: 'plan.json',
          },
          updates: [
            {
              path: 'plan.json',
              status: 'verify',
              checks: [{ pointer: '/approved', equals: true }],
            },
            { path: 'a.json', status: 'verify' },
          ],
        }),
      done,
    ]);
    f.actual.set('plan.json', manifest);
    f.expected.set('plan.json', manifest);
    try {
      const events = await collectBrowserEvents(f.session.send('Complete all requirements'));
      assert.equal(result(events)?.stopReason, missing ? 'task_stalled' : 'task_verified');
      assert.equal((await f.ledger())!.requirements!.knownIds.length, missing ? 2 : 1);
    } finally {
      await f.runtime.dispose();
    }
  });

test('Pi reports unsupported targets and explicit blockers while verifying independent work', async () => {
  const f = await fixture([
    () =>
      call({
        batch: { ...scope, targets: ['a.json', 'unsupported.db', 'decision.json'] },
        updates: [
          verify('a.json'),
          { path: 'decision.json', status: 'blocked', reason: 'Assignment rule needs a decision' },
        ],
      }),
    done,
  ]);
  try {
    const events = await collectBrowserEvents(f.session.send('Complete the agreed scope'));
    assert.equal(result(events)?.stopReason, 'needs_decision');
    assert.match(result(events)!.text, /3 targets, 1 completed, 2 unfinished/);
    assert.deepEqual(
      (await f.ledger())!.items.map((item) => item.status),
      ['completed', 'blocked', 'blocked'],
    );
    assert.ok(f.reads.every((path) => path === 'a.json'));
  } finally {
    await f.runtime.dispose();
  }
});

for (const allowed of [true, false])
  test(`Pi hidden verifier respects per-send permission scope (${allowed})`, async () => {
    const f = await fixture(
      [() => call({ batch: { ...scope, targets: ['a.json'] }, updates: [verify('a.json')] }), done],
      undefined,
      'SavedArtifactReader',
    );
    try {
      const events = await collectBrowserEvents(
        f.session.send(
          allowed ? 'Verify' : { text: 'Verify', executionPolicy: { allowedTools: ['TodoWrite'] } },
        ),
      );
      assert.equal(result(events)?.stopReason, allowed ? 'task_verified' : 'needs_decision');
      assert.equal(
        f.model.requests[0]!.tools.some((tool) => tool.name === 'SavedArtifactReader'),
        false,
      );
      assert.equal(f.reads.length > 0, allowed);
    } finally {
      await f.runtime.dispose();
    }
  });

test('Pi prepare freezes only the requested fourth target before interruption', async () => {
  const f = await fixture([
    () =>
      call({
        batch: { ...scope, targets: ['a.json', 'b.json', 'c.json', 'd.json'] },
        updates: [{ path: 'd.json', status: 'in_progress' }],
      }),
    () => call({ path: 'd.json', revision: 2 }, 'Write'),
    fail,
  ]);
  try {
    await collectBrowserEvents(f.session.send('Stage fourth target'));
    const saved = (await f.ledger())!;
    assert.deepEqual(saved.items[3]!.expected, { ...document, revision: 2 });
    assert.equal(saved.items[3]!.verification?.readback, 'mismatch');
    assert.ok(
      saved.items
        .slice(0, 3)
        .every((item) => item.expected === undefined && item.status === 'pending'),
    );
  } finally {
    await f.runtime.dispose();
  }
});

test('Pi independently rereads a lost save response before the next model request without replay', async () => {
  const f = await fixture([
    () =>
      call({
        batch: { ...scope, targets: ['a.json'] },
        updates: [{ path: 'a.json', status: 'in_progress', checks: [check] }],
      }),
    () => call({ path: 'a.json', revision: 2 }, 'Write'),
    () => call({ path: 'a.json' }, 'Edit'),
    () => call({ updates: [verify('a.json')] }),
    done,
  ]);
  try {
    const events = await collectBrowserEvents(f.session.send('Save and verify'));
    assert.equal(result(events)?.stopReason, 'task_verified');
    assert.deepEqual(f.saves, ['a.json']);
    assert.match(f.model.requests[3]!.system, /"readback":"matched"/);
    assert.deepEqual((await f.ledger())!.items[0]!.expected, { ...document, revision: 2 });
    assert.ok(
      events.some(
        (event) => event.type === 'tool_result' && event.toolName === 'Edit' && event.isError,
      ),
    );
  } finally {
    await f.runtime.dispose();
  }
});

test('Pi changed content cannot retain earlier completion and a failed read does not freeze other targets', async () => {
  const f = await fixture([
    () => call({ batch: scope, updates: [verify('a.json')] }),
    () => {
      f.actual.set('a.json', new Error('HTTP 503'));
      return call({ updates: [verify('a.json'), verify('b.json')] });
    },
    () => call({ path: 'a.json', revision: 2 }, 'Write'),
    fail,
  ]);
  try {
    await collectBrowserEvents(f.session.send('Verify changed artifacts'));
    const saved = (await f.ledger())!;
    assert.equal(saved.items[0]!.status, 'in_progress');
    assert.equal(saved.items[0]!.verification?.readback, 'unknown');
    assert.deepEqual(saved.items[0]!.expected, { ...document, revision: 2 });
    assert.ok(saved.items[0]!.lastSuccessfulVerification);
    assert.equal(saved.items[1]!.status, 'completed');
    assert.equal(f.reads.filter((path) => path === 'a.json').length, 2);
  } finally {
    await f.runtime.dispose();
  }
});

test('Pi cancellation during verification preserves intent and never reports completion', async () => {
  const f = await fixture([() => call({ batch: scope, updates: [verify('a.json')] }), done]);
  f.reader.taskVerification!.read = async (_path, services) => {
    f.session.interrupt('user stop');
    services.abortSignal.throwIfAborted();
    throw new Error('unreachable');
  };
  try {
    const events = await collectBrowserEvents(f.session.send('Verify'));
    assert.equal(result(events)?.stopReason, 'aborted');
    assert.equal(f.model.requests.length, 1);
    assert.equal((await f.ledger())!.items[0]!.status, 'in_progress');
    assert.deepEqual((await f.ledger())!.items[0]!.checks, [check]);
  } finally {
    await f.runtime.dispose();
  }
});

test('Pi design mode does not run verifiers and an unrelated send does not revive settled work', async () => {
  const f = await fixture([
    () => call({ batch: { ...scope, targets: ['a.json'] }, updates: [verify('a.json')] }),
    done,
    done,
    done,
  ]);
  try {
    await f.session.setMode('design');
    assert.equal(
      result(await collectBrowserEvents(f.session.send('Plan only')))?.stopReason,
      'stop',
    );
    assert.deepEqual(f.reads, []);
    await f.session.setMode('assistant');
    assert.equal(
      result(await collectBrowserEvents(f.session.send('Execute')))?.stopReason,
      'task_verified',
    );
    const reads = f.reads.length;
    assert.equal(
      result(await collectBrowserEvents(f.session.send('Unrelated question')))?.stopReason,
      'stop',
    );
    assert.equal(f.reads.length, reads);
  } finally {
    await f.runtime.dispose();
  }
});
