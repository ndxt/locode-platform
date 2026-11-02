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
        'stop',
      );
      assert.doesNotMatch(second.model.requests[0]!.system, /full-scope/);
      assert.match(second.model.requests[1]!.system, /full-scope/);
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
      'stop',
    );
    const reads = f.reads.length;
    assert.equal(
      result(await collectBrowserEvents(f.session.send('Use the implemented rule; verify it.')))
        ?.stopReason,
      'stop',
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
    assert.equal(result(events)?.stopReason, 'stop');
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
    assert.equal(result(events)?.stopReason, 'stop');
    assert.match(result(events)!.text, /3 targets, 1 completed, 2 unfinished/);
    assert.deepEqual(
      (await f.ledger())!.items.map((item) => item.status),
      ['completed', 'pending', 'blocked'],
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
      assert.equal(result(events)?.stopReason, 'stop');
      assert.equal(
        f.model.requests[0]!.tools.some((tool) => tool.name === 'SavedArtifactReader'),
        false,
      );
      assert.equal(f.reads.length > 0, allowed);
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
    assert.deepEqual(saved.items[0]!.expected, document);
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
    () => call({ updates: [verify('a.json')] }),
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
    assert.equal(result(await collectBrowserEvents(f.session.send('Execute')))?.stopReason, 'stop');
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
