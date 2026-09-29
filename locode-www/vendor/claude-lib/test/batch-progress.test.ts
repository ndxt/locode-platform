import { describe, expect, it, vi } from 'vitest';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import { createWriteTool } from '../packages/core/src/tools/file/createWriteTool.js';
import {
  batchCheckpointKey,
  missingBatchFields,
  persistBatch,
  restoreBatch,
  verifyBatchItems,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import type { ModelStreamEvent } from '../packages/core/src/adapters/types.js';
import {
  autoPermission,
  collect,
  createTempWorkspace,
  ScriptedModel,
  streamEvents,
} from './helpers.js';
const done = (): ModelStreamEvent[] => [
  { type: 'message_start', messageId: 'answer' },
  { type: 'text_delta', text: 'All done' },
  { type: 'message_stop', stopReason: 'end_turn' },
];
const call = (input: unknown, name = 'TodoWrite'): ModelStreamEvent[] => [
  { type: 'message_start', messageId: 'call' },
  {
    type: 'tool_use_delta',
    index: 0,
    toolUseId: 'todo',
    name,
    inputDelta: JSON.stringify(input),
  },
  { type: 'message_stop', stopReason: 'tool_calls' },
];
const check = { pointer: '/description', contains: 'required' };
const update = (path: string) => ({ path, status: 'verify', checks: [check] });
const scope = {
  id: 'batch-1',
  objective: 'Document every artifact',
  targets: ['a.json', 'b.json'],
};

it('Max stops at the upstream decision with dependent identities retained, without false completion or stall', async () => {
  const f = await fixture([
    call({
      batch: scope,
      updates: [
        { ...update('a.json'), dependencies: ['b.json'] },
        { path: 'b.json', status: 'blocked', reason: 'User must select an assignment rule' },
      ],
    }),
    done(),
  ]);
  try {
    const events = await collect(f.session.send('Complete the full scope'));
    expect(events.findLast((event) => event.type === 'result')).toMatchObject({
      stopReason: 'needs_decision',
    });
    const batch = await ledger(f.storage);
    expect(batch.items.map((item) => item.status)).toEqual(['in_progress', 'blocked']);
    expect(batch.items[0]!.dependencyWait).toEqual(['b.json']);
    expect(f.model.requests.length).toBe(2);
  } finally {
    await f.runtime.dispose();
    await f.workspace.cleanup();
  }
});
const progressScope = (targets = scope.targets) => ({
  id: scope.id,
  objective: scope.objective,
  scopes: [{ ...scope, targets }],
});
const document = {
  description: 'value is required',
  fields: [{ name: 'value', type: 'string', required: true, dictionary: 'D01' }],
};

it.each([false, true])(
  'Max enforces a read-back requirement denominator (missing target: %s)',
  async (missing) => {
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
    const reader = verifier();
    reader.taskVerification!.read = async (path) => ({
      expected: path === 'plan.json' ? manifest : document,
      actual: path === 'plan.json' ? manifest : document,
      valid: true,
      details: [],
    });
    const f = await fixture(
      [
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
        done(),
      ],
      createMemoryStorageAdapter(),
      reader,
    );
    try {
      const events = await collect(f.session.send('Complete all requirements'));
      expect(events.findLast((event) => event.type === 'result')).toMatchObject({
        stopReason: missing ? 'task_stalled' : 'task_verified',
      });
      expect((await ledger(f.storage)).requirements!.knownIds).toHaveLength(missing ? 2 : 1);
    } finally {
      await f.runtime.dispose();
      await f.workspace.cleanup();
    }
  },
);
function verifier(actual: () => unknown = () => document): RuntimeTool {
  return {
    name: 'VerifyArtifact',
    description: 'Read saved artifact',
    inputSchema: { type: 'object' },
    effects: { workspace: 'read', external: 'read' },
    taskVerification: {
      supports: () => true,
      prepare: async () => structuredClone(document),
      read: async () => ({
        expected: structuredClone(document),
        actual: actual(),
        valid: true,
        details: [],
      }),
    },
    // RuntimeTool requires an async generator, even without intermediate events.
    // eslint-disable-next-line require-yield
    async *execute() {
      return { content: 'read' };
    },
  };
}
async function fixture(
  script: ModelStreamEvent[][],
  storage = createMemoryStorageAdapter(),
  extra = verifier(),
) {
  const workspace = await createTempWorkspace();
  let index = 0;
  const model = new ScriptedModel(async () => streamEvents(script[index++] ?? done()));
  const runtime = new ClaudeCodeRuntime({
    adapters: {
      model,
      storage,
      workspace: createNodeWorkspaceAdapter(workspace.cwd),
      permissions: autoPermission(),
    },
    toolRegistry: { createTools: () => [createTodoWriteTool(), extra] },
    maxTurns: 15,
  });
  const session = await runtime.createSession({
    cwd: workspace.cwd,
    sessionId: 'batch-session',
    resume: true,
  });
  return { workspace, model, runtime, session, storage };
}
async function ledger(
  storage: ReturnType<typeof createMemoryStorageAdapter>,
): Promise<BatchProgress> {
  return (await storage.readAgentMetadata(batchCheckpointKey('batch-session')))!
    .batch as BatchProgress;
}
describe('durable batch completion', () => {
  it.each(['mismatch', 'backoff'] as const)(
    'reports the requested later target without inventing completion or queued work (%s)',
    async (mode) => {
      const storage = createMemoryStorageAdapter();
      const retryAt = Date.now() + 300_000;
      await persistBatch(storage, 'batch-session', {
        id: 'feedback',
        objective: 'Verify requested target',
        scopes: [
          {
            id: 'feedback',
            objective: 'Verify requested target',
            targets: ['a.json', 'b.json', 'c.json', 'requested.json'],
          },
        ],
        verificationRetryAt: mode === 'backoff' ? retryAt : undefined,
        items: ['a.json', 'b.json', 'c.json', 'requested.json'].map((path) => ({
          path,
          status: 'in_progress',
          checks: [check],
          expected: document,
        })),
      });
      const tool = verifier(() => ({ ...document, description: 'changed required value' }));
      const read = vi.fn(tool.taskVerification!.read);
      tool.taskVerification!.read = read;
      const f = await fixture(
        [
          call({ updates: [update('requested.json')] }),
          [{ type: 'error', error: new Error('Provider interrupted after verification') }],
        ],
        storage,
        tool,
      );
      try {
        await collect(f.session.send('Verify the fourth target'));
        const result = f.model.requests[1]!.messages.filter(
          (message) => message.role === 'tool',
        ).at(-1)!;
        const summary = JSON.parse(result.content as string);
        expect(summary.nextBatch.map((item: { path: string }) => item.path)).not.toContain(
          'requested.json',
        );
        expect(summary.requestedVerification).toHaveLength(1);
        expect(summary.requestedVerification[0]).toMatchObject({
          path: 'requested.json',
          status: 'in_progress',
        });
        expect(summary.requestedVerification[0]).not.toHaveProperty('expected');
        expect(summary.verificationProcessing).toContain('not queued');
        if (mode === 'backoff') {
          expect(read).not.toHaveBeenCalled();
          expect(summary.verificationRetryAt).toBe(retryAt);
          expect(summary.requestedVerification[0]).not.toHaveProperty('verification');
        } else {
          // Resume also verifies the restored batch before processing this request.
          expect(read.mock.calls.some(([path]) => path === 'requested.json')).toBe(true);
          expect(summary.requestedVerification[0].verification).toMatchObject({
            readback: 'mismatch',
            checksPassed: true,
          });
        }
        expect((await ledger(storage)).items[3]!.expected).toEqual(document);
      } finally {
        await f.workspace.cleanup();
      }
    },
  );

  it.each(['success', 'failed', 'unscoped'] as const)(
    'refreshes only the staged fourth target and preserves unrelated intent (%s)',
    async (outcome) => {
      const storage = createMemoryStorageAdapter();
      const paths = ['a.json', 'b.json', 'c.json', './d.json', 'e.json'];
      const oldIntent = { ...document, revision: 1 };
      const newIntent = { ...document, revision: 2 };
      await persistBatch(storage, 'batch-session', {
        id: 'large-batch',
        objective: 'Save all five artifacts',
        scopes: [{ id: 'large-batch', objective: 'Save all five artifacts', targets: paths }],
        items: paths.map((path) => ({
          path,
          status: 'in_progress',
          reviewed: false,
          checks: [check],
          expected: oldIntent,
        })),
      });
      const prepared: string[] = [];
      const stage: RuntimeTool = {
        ...verifier(),
        name: 'StageArtifact',
        taskEffect: 'prepare',
        ...(outcome === 'unscoped' ? {} : { taskTargets: () => ['d.json'] }),
        taskVerification: {
          supports: () => true,
          prepare: async (path) => {
            prepared.push(path);
            return newIntent;
          },
          read: async () => ({ expected: newIntent, actual: newIntent, valid: true, details: [] }),
        },
        async *execute() {
          return { content: 'stage result', isError: outcome === 'failed' };
        },
      };
      const f = await fixture(
        [
          call({ paths: ['d.json'] }, 'StageArtifact'),
          [{ type: 'error', error: new Error('Provider interrupted after stage') }],
        ],
        storage,
        stage,
      );
      try {
        await collect(f.session.send('Stage the fourth target'));
        const saved = await ledger(storage);
        expect(prepared).toEqual(outcome === 'success' ? ['./d.json'] : []);
        expect(saved.items.map((item) => item.expected)).toEqual(
          paths.map((path) =>
            outcome === 'success' && path === './d.json' ? newIntent : oldIntent,
          ),
        );
        expect(saved.settled).not.toBe(true);
      } finally {
        await f.workspace.cleanup();
      }
    },
  );

  it.each(['changed', 'unchanged'] as const)(
    'keeps completed evidence only for unchanged staged intent during backoff (%s)',
    async (mode) => {
      const workspace = await createTempWorkspace();
      const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000);
      const services = {
        workspace: createNodeWorkspaceAdapter(workspace.cwd),
        currentDirectory: workspace.cwd,
        abortSignal: new AbortController().signal,
      };
      const batch: BatchProgress = {
        ...progressScope(),
        items: ['a.json', 'b.json'].map((path) => ({
          path,
          status: 'in_progress',
          reviewed: true,
          checks: [check],
        })),
      };
      const tool = verifier();
      try {
        await verifyBatchItems(batch, [tool], services);
        const success = structuredClone(batch.items[1]!.verification);
        const read = vi.fn(async () => {
          throw new Error('HTTP 429 Too Many Requests');
        });
        tool.taskVerification!.read = read;
        await verifyBatchItems(batch, [tool], services, [batch.items[0]!]);
        expect(batch.items[1]!.status).toBe('completed');

        // Reordering keys is not a content change and must retain valid evidence.
        const staged =
          mode === 'changed'
            ? { ...document, revision: 2 }
            : { fields: document.fields, description: document.description };
        tool.taskVerification!.prepare = async () => staged;
        clock.mockReturnValue(2_000);
        await verifyBatchItems(batch, [tool], services, [batch.items[1]!], true);
        expect(read).toHaveBeenCalledTimes(1);
        expect(batch.verificationRetryAt).toBe(61_000);

        const storage = createMemoryStorageAdapter();
        await persistBatch(storage, 'staged-backoff', batch);
        const restored = (await restoreBatch(storage, 'staged-backoff'))!;
        const target = restored.items[1]!;
        expect(target.expected).toEqual(staged);
        expect(target.lastSuccessfulVerification).toEqual(success);
        if (mode === 'changed') {
          expect(target.status).toBe('in_progress');
          expect(target.verification).toMatchObject({
            saved: false,
            valid: false,
            checksPassed: false,
            readback: 'unknown',
          });
          expect(target.verification?.fingerprint).toBeUndefined();
        } else {
          expect(target.status).toBe('completed');
          expect(target.verification).toEqual(success);
        }

        const freshRead = vi.fn(async () => ({
          expected: staged,
          actual: staged,
          valid: true,
          details: [],
        }));
        tool.taskVerification!.read = freshRead;
        await verifyBatchItems(restored, [tool], services, [target]);
        expect(freshRead).not.toHaveBeenCalled();
        clock.mockReturnValue(61_000);
        await verifyBatchItems(restored, [tool], services, [target]);
        expect(freshRead).toHaveBeenCalledTimes(1);
        expect(target.status).toBe('completed');
        expect(target.verification?.checkedAt).toBe(61_000);
      } finally {
        clock.mockRestore();
        await workspace.cleanup();
      }
    },
  );

  it('retains historical success but defers the whole rate-limited sweep across restart', async () => {
    const workspace = await createTempWorkspace();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const services = {
      workspace: createNodeWorkspaceAdapter(workspace.cwd),
      currentDirectory: workspace.cwd,
      abortSignal: new AbortController().signal,
    };
    const batch: BatchProgress = {
      ...progressScope(),
      items: ['a.json', 'b.json'].map((path) => ({
        path,
        status: 'in_progress',
        reviewed: true,
        checks: [check],
      })),
    };
    const tool = verifier();
    const read = tool.taskVerification!.read;
    try {
      await verifyBatchItems(batch, [tool], services);
      const success = structuredClone(batch.items[0]!.verification);
      const failingRead = vi.fn(async () => {
        throw new Error('HTTP 429 Too Many Requests');
      });
      tool.taskVerification!.read = failingRead;
      await verifyBatchItems(batch, [tool], services);
      expect(failingRead).toHaveBeenCalledTimes(1);
      expect(batch.items[0]).toMatchObject({
        status: 'in_progress',
        lastSuccessfulVerification: success,
        verification: { saved: false, readback: 'unknown' },
      });
      expect(batch.items[1]!.status).toBe('completed');
      const storage = createMemoryStorageAdapter();
      await persistBatch(storage, 'retry', batch);
      const restored = (await restoreBatch(storage, 'retry'))!;
      await verifyBatchItems(restored, [tool], services, [restored.items[1]!]);
      expect(failingRead).toHaveBeenCalledTimes(1);
      expect(restored.items[0]!.lastSuccessfulVerification).toEqual(success);
      const revisedIntent = { ...document, revision: 2 };
      tool.taskVerification!.prepare = async () => revisedIntent;
      await verifyBatchItems(restored, [tool], services, [restored.items[0]!], true);
      expect(restored.items[0]!.expected).toEqual(revisedIntent);
      expect(failingRead).toHaveBeenCalledTimes(1);
      restored.items[0]!.expected = document;
      clock.mockReturnValue(61_000);
      tool.taskVerification!.read = read;
      await verifyBatchItems(restored, [tool], services);
      expect(restored.items.every((item) => item.status === 'completed')).toBe(true);
      expect(restored.items[0]!.verificationRetry).toBeUndefined();
      expect(restored.verificationRetryAt).toBeUndefined();
    } finally {
      clock.mockRestore();
      await workspace.cleanup();
    }
  });
  it('bounds repeated read failures without blocking other artifacts or replacing frozen intent', async () => {
    const workspace = await createTempWorkspace();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const services = {
      workspace: createNodeWorkspaceAdapter(workspace.cwd),
      currentDirectory: workspace.cwd,
      abortSignal: new AbortController().signal,
    };
    const batch: BatchProgress = {
      ...progressScope(),
      items: ['a.json', 'b.json'].map((path) => ({
        path,
        status: 'in_progress',
        reviewed: true,
        checks: [check],
        expected: document,
      })),
    };
    const tool = verifier();
    const read = tool.taskVerification!.read;
    const failingRead = vi.fn(async (path: string, context: typeof services) => {
      if (path === 'a.json') throw new Error('Read timed out');
      return read(path, context);
    });
    tool.taskVerification!.read = failingRead;
    try {
      await verifyBatchItems(batch, [tool], services);
      expect(batch.items[1]!.status).toBe('completed');
      await verifyBatchItems(batch, [tool], services, [batch.items[0]!]);
      expect(failingRead).toHaveBeenCalledTimes(2);
      clock.mockReturnValue(31_000);
      await verifyBatchItems(batch, [tool], services, [batch.items[0]!]);
      expect(batch.items[0]!.verificationRetry).toMatchObject({
        failures: 2,
        nextAttemptAt: 91_000,
      });
      expect(batch.items[0]!.expected).toEqual(document);
      expect(batch.items[0]!.status).toBe('in_progress');
    } finally {
      clock.mockRestore();
      await workspace.cleanup();
    }
  });
  it.each(['unsupported', 'failing'])(
    'verifies the requested later target before reporting, past %s earlier targets',
    async (kind) => {
      const tool = verifier();
      const read = tool.taskVerification!.read;
      tool.taskVerification!.supports = (path) =>
        kind !== 'unsupported' || path === 'requested.json';
      tool.taskVerification!.read = async (path, services) => {
        if (path !== 'requested.json') throw new Error('429: earlier target unavailable');
        return read(path, services);
      };
      const earlier = ['earlier-0.json', 'earlier-1.json', 'earlier-2.json'];
      const f = await fixture(
        [
          call({
            batch: {
              id: 'selection',
              objective: 'Verify explicit target',
              targets: [...earlier, 'requested.json'],
            },
            updates: earlier.map((path) => ({ path, status: 'in_progress', checks: [check] })),
          }),
          call({ updates: [update('requested.json')] }),
          done(),
        ],
        createMemoryStorageAdapter(),
        tool,
      );
      try {
        const events = await collect(f.session.send('Verify the requested target'));
        const nextRequest = f.model.requests[2]!;
        const result = nextRequest.messages.filter((message) => message.role === 'tool').at(-1)!;
        expect(JSON.parse(result.content as string).completed).toBe(1);
        expect(JSON.parse(result.content as string).requestedVerification).toEqual([
          expect.objectContaining({
            path: 'requested.json',
            status: 'completed',
            verification: expect.objectContaining({ readback: 'matched', checksPassed: true }),
          }),
        ]);
        const visible = events.filter(
          (event) => event.type === 'tool_result' && event.toolName === 'TodoWrite',
        )[1]!;
        expect(visible).toMatchObject({ result: { batchProgress: { completed: 1 } } });
        expect(visible).toMatchObject({
          result: {
            batchProgress: {
              requestedVerification: [expect.objectContaining({ path: 'requested.json' })],
            },
          },
        });
        expect(
          (await ledger(f.storage)).items.find((item) => item.path === 'requested.json')?.status,
        ).toBe('completed');
      } finally {
        await f.workspace.cleanup();
      }
    },
  );

  it.each(['missing reason', 'stale predicate'])(
    'rejects %s revisions atomically',
    async (mode) => {
      const typo = { pointer: '/description', contains: 'requird' };
      const f = await fixture([
        call({
          batch: { ...scope, targets: ['a.json'] },
          updates: [{ ...update('a.json'), checks: [typo] }],
        }),
        call({
          updates: [
            {
              path: 'a.json',
              status: 'verify',
              ...(mode === 'stale predicate' ? { reason: 'Correct reviewed spelling' } : {}),
              reviseChecks: [
                { previous: typo, replacement: check },
                ...(mode === 'stale predicate'
                  ? [{ previous: { pointer: '/missing', equals: 1 }, replacement: check }]
                  : []),
              ],
            },
          ],
        }),
        done(),
      ]);
      try {
        await collect(f.session.send('Try invalid correction'));
        const item = (await ledger(f.storage)).items[0]!;
        expect(item.checks).toEqual([typo]);
        expect(item.checkRevisions).toBeUndefined();
        expect(item.status).toBe('in_progress');
      } finally {
        await f.workspace.cleanup();
      }
    },
  );

  it('repairs a mistaken check without replacing scope, frozen content, or other checks', async () => {
    const typo = { pointer: '/fields/0/required', equals: 'true' };
    const corrected = { pointer: '/fields/0/required', equals: true };
    const f = await fixture([
      call({
        batch: scope,
        updates: [{ ...update('a.json'), checks: [check, typo] }, update('b.json')],
      }),
      call({ batch: { ...scope, id: 'retry-phase' } }),
      call({
        updates: [
          {
            path: 'a.json',
            status: 'verify',
            reason: 'The field is boolean, not a string; inspected saved schema.',
            reviseChecks: [{ previous: typo, replacement: corrected }],
          },
        ],
      }),
      done(),
    ]);
    try {
      const events = await collect(f.session.send('Correct the acceptance type'));
      const saved = await ledger(f.storage);
      expect(saved.items.map((item) => item.path)).toEqual(scope.targets);
      expect(saved.items.every((item) => item.status === 'completed')).toBe(true);
      expect(saved.items[0]!.checks).toEqual([check, corrected]);
      expect(saved.items[0]!.expected).toEqual(document);
      expect(saved.items[0]!.checkRevisions).toMatchObject([
        {
          previous: typo,
          replacement: corrected,
          reason: 'The field is boolean, not a string; inspected saved schema.',
        },
      ]);
      expect(events.filter((event) => event.type === 'result').at(-1)).toMatchObject({
        stopReason: 'task_verified',
      });
      const resumed = await fixture([done()], f.storage);
      try {
        await collect(resumed.session.send('Recheck after restart'));
        expect((await ledger(f.storage)).items[0]!.checkRevisions).toEqual(
          saved.items[0]!.checkRevisions,
        );
      } finally {
        await resumed.workspace.cleanup();
      }
    } finally {
      await f.workspace.cleanup();
    }
  });

  it('does not let a corrected check conceal lost saved fields', async () => {
    const typo = { pointer: '/description', contains: 'requird' };
    const f = await fixture(
      [
        call({
          batch: { ...scope, targets: ['a.json'] },
          updates: [{ ...update('a.json'), checks: [typo] }],
        }),
        call({
          updates: [
            {
              path: 'a.json',
              status: 'verify',
              reason: 'Correct spelling from the reviewed requirement.',
              reviseChecks: [{ previous: typo, replacement: check }],
            },
          ],
        }),
        done(),
      ],
      createMemoryStorageAdapter(),
      verifier(() => ({ ...document, fields: [] })),
    );
    try {
      await collect(f.session.send('Repair predicate only'));
      const item = (await ledger(f.storage)).items[0]!;
      expect(item.checks).toEqual([check]);
      expect(item.status).toBe('in_progress');
      expect(item.verification).toMatchObject({
        saved: false,
        checksPassed: true,
        readback: 'mismatch',
      });
      expect(item.expected).toEqual(document);
    } finally {
      await f.workspace.cleanup();
    }
  });

  it('reports unsupported untouched targets without reading supported pending work or looping', async () => {
    const tool = verifier(() => {
      throw new Error('Pending work must not be read');
    });
    tool.taskVerification!.supports = (path) => path.endsWith('.json');
    const f = await fixture(
      [
        call({
          batch: { id: 'legacy', objective: 'Mixed scope', targets: ['table:example', 'a.json'] },
        }),
        done(),
      ],
      createMemoryStorageAdapter(),
      tool,
    );
    try {
      await collect(f.session.send('Inspect scope'));
      const saved = await ledger(f.storage);
      expect(saved.items[0]).toMatchObject({
        status: 'blocked',
        verification: { unavailable: true, readback: 'unknown' },
      });
      expect(saved.items[1]).toMatchObject({ status: 'pending' });
      expect(saved.items[1]!.verification).toBeUndefined();
    } finally {
      await f.workspace.cleanup();
    }
  });

  it('adds a later phase without dropping unfinished targets, checks, or earlier evidence', async () => {
    const f = await fixture([
      call({ batch: scope, updates: [update('a.json')] }),
      call({
        batch: { id: 'phase-2', objective: 'Next phase', targets: ['c.json'] },
        updates: [update('c.json')],
      }),
      done(),
      call({ updates: [update('b.json')] }),
      done(),
    ]);
    try {
      const events = await collect(f.session.send('Complete all phases'));
      const saved = await ledger(f.storage);
      expect(saved.items.map((item) => item.path)).toEqual(['a.json', 'b.json', 'c.json']);
      expect(saved.items.every((item) => item.status === 'completed')).toBe(true);
      expect(saved.scopes.map((item) => item.id)).toEqual(['batch-1', 'phase-2']);
      expect(saved.items[0]!.checks).toEqual([check]);
      expect(events.filter((event) => event.type === 'result').at(-1)).toMatchObject({
        stopReason: 'task_verified',
      });
    } finally {
      await f.workspace.cleanup();
    }
  });

  it('retains unsupported legacy targets as unresolved while a later supported phase completes', async () => {
    const tool = verifier();
    tool.taskVerification!.supports = (path) => path.endsWith('.json');
    const f = await fixture(
      [
        call({
          batch: { id: 'legacy', objective: 'Legacy phase', targets: ['table:example'] },
          updates: [update('table:example')],
        }),
        call({
          batch: { id: 'next', objective: 'Supported phase', targets: ['a.json'] },
          updates: [update('a.json')],
        }),
        done(),
      ],
      createMemoryStorageAdapter(),
      tool,
    );
    try {
      const events = await collect(f.session.send('Continue independent targets'));
      const saved = await ledger(f.storage);
      expect(saved.items[0]).toMatchObject({
        path: 'table:example',
        status: 'blocked',
        verification: { unavailable: true, readback: 'unknown' },
      });
      expect(saved.items[1]!.status).toBe('completed');
      expect(events.filter((event) => event.type === 'result').at(-1)).toMatchObject({
        stopReason: 'needs_decision',
        isError: false,
      });
      const resumed = await fixture(
        [call({ updates: [update('table:example')] }), done()],
        f.storage,
      );
      try {
        // Re-request verification after the host gains support; previous evidence stays intact.
        const restoredEvents = await collect(
          resumed.session.send('Verify with the newly available host adapter'),
        );
        expect((await ledger(f.storage)).items.every((item) => item.status === 'completed')).toBe(
          true,
        );
        expect(restoredEvents.filter((event) => event.type === 'result').at(-1)).toMatchObject({
          stopReason: 'task_verified',
        });
      } finally {
        await resumed.workspace.cleanup();
      }
    } finally {
      await f.workspace.cleanup();
    }
  });

  it('continues after premature final answers until every target is verified', async () => {
    const f = await fixture([
      call({ batch: scope, updates: [update('a.json')] }),
      done(),
      call({ updates: [update('b.json')] }),
      done(),
    ]);
    try {
      const events = await collect(f.session.send('Complete both files'));
      expect(f.model.requests).toHaveLength(4);
      expect(
        f.model.requests[2]!.messages.some(
          (message) => message.metadata?.runtime === 'batch_continuation',
        ),
      ).toBe(true);
      expect((await ledger(f.storage)).items.map((item) => item.status)).toEqual([
        'completed',
        'completed',
      ]);
      expect(events.filter((event) => event.type === 'result').at(-1)).toMatchObject({
        stopReason: 'task_verified',
        isError: false,
      });
    } finally {
      await f.workspace.cleanup();
    }
  });
  it('does not trust completed todos or remove omitted targets', async () => {
    const f = await fixture([
      call({ batch: scope }),
      call({
        batch: { ...scope, targets: ['a.json'] },
        todos: [{ content: 'everything', status: 'completed' }],
      }),
      done(),
    ]);
    try {
      const events = await collect(f.session.send('Complete both files'));
      expect((await ledger(f.storage)).items.map((item) => item.status)).toEqual([
        'pending',
        'pending',
      ]);
      expect(events.filter((event) => event.type === 'result').at(-1)).toMatchObject({
        stopReason: 'task_stalled',
        isError: true,
      });
    } finally {
      await f.workspace.cleanup();
    }
  });
  it('retains checkpoints across compaction and a fresh runtime without repeated writes', async () => {
    const f = await fixture([call({ batch: scope, updates: [update('a.json')] }), done()]);
    try {
      await collect(f.session.send('Complete files'));
      await f.session.compact({ keepLastMessages: 2 });
      const resumed = await fixture([call({ updates: [update('b.json')] }), done()], f.storage);
      try {
        const events = await collect(resumed.session.send('Resume'));
        expect(resumed.model.requests[0]!.system).toContain('"completed":1');
        expect(resumed.model.requests[0]!.system).toContain('b.json');
        expect(events.filter((event) => event.type === 'result').at(-1)).toMatchObject({
          stopReason: 'task_verified',
        });
      } finally {
        await resumed.workspace.cleanup();
      }
    } finally {
      await f.workspace.cleanup();
    }
  });
  it('keeps semantic concerns separate and completes the other targets', async () => {
    const f = await fixture([
      call({
        batch: scope,
        updates: [
          {
            ...update('a.json'),
            concern: 'Label and SQL disagree; describe existing SQL, request decision.',
          },
          update('b.json'),
        ],
      }),
      done(),
    ]);
    try {
      const events = await collect(f.session.send('Describe existing behavior'));
      expect((await ledger(f.storage)).items.every((item) => item.status === 'completed')).toBe(
        true,
      );
      expect(events.filter((event) => event.type === 'result').at(-1)).toMatchObject({
        stopReason: 'needs_decision',
        isError: false,
      });
    } finally {
      await f.workspace.cleanup();
    }
  });
  it('accepts a recorded decision in a later send and freshly verifies before completing', async () => {
    const concern = 'Which rule should be described?';
    let reads = 0;
    const f = await fixture(
      [
        call({ batch: scope, updates: [{ ...update('a.json'), concern }, update('b.json')] }),
        done(),
        call({
          updates: [
            {
              ...update('a.json'),
              resolveConcern: { previous: concern, resolution: 'User chose the implemented rule.' },
            },
          ],
        }),
        done(),
      ],
      undefined,
      verifier(() => {
        reads++;
        return document;
      }),
    );
    try {
      const first = await collect(f.session.send('Review both targets'));
      expect(first.filter((event) => event.type === 'result').at(-1)).toMatchObject({
        stopReason: 'needs_decision',
      });
      const previousReads = reads;
      const second = await collect(f.session.send('Use the implemented rule; verify it.'));
      expect(second.filter((event) => event.type === 'result').at(-1)).toMatchObject({
        stopReason: 'task_verified',
      });
      expect(reads).toBeGreaterThan(previousReads);
      const saved = await ledger(f.storage);
      expect(saved.items).toHaveLength(2);
      expect(saved.items[0]!.concern).toBeUndefined();
      expect(saved.items[0]!.concernResolutions).toHaveLength(1);
    } finally {
      await f.workspace.cleanup();
    }
  });
  it('reports external blockers without counting them as completed', async () => {
    const f = await fixture([
      call({
        batch: scope,
        updates: [
          update('a.json'),
          { path: 'b.json', status: 'blocked', reason: 'Missing access to authoritative metadata' },
        ],
      }),
      done(),
    ]);
    try {
      const events = await collect(f.session.send('Complete files'));
      expect((await ledger(f.storage)).items.map((item) => item.status)).toEqual([
        'completed',
        'blocked',
      ]);
      expect(events.filter((event) => event.type === 'result').at(-1)).toMatchObject({
        stopReason: 'needs_decision',
      });
    } finally {
      await f.workspace.cleanup();
    }
  });
});
describe('saved-content evidence', () => {
  it('retries an unavailable verifier when support becomes available without clearing genuine blockers', async () => {
    const workspace = await createTempWorkspace();
    const batch: BatchProgress = {
      id: 'batch',
      objective: 'Verify',
      scopes: [{ id: 'batch', objective: 'Verify', targets: ['a.json', 'b.json'] }],
      items: [
        { path: 'a.json', status: 'in_progress', reviewed: true, checks: [check] },
        { path: 'b.json', status: 'blocked', blocker: 'Needs user decision', checks: [] },
      ],
    };
    const services = {
      workspace: createNodeWorkspaceAdapter(workspace.cwd),
      currentDirectory: workspace.cwd,
      abortSignal: new AbortController().signal,
    };
    try {
      await verifyBatchItems(batch, [], services);
      expect(batch.items[0]).toMatchObject({
        status: 'blocked',
        verification: { unavailable: true },
      });
      await verifyBatchItems(batch, [verifier()], services);
      expect(batch.items[0]).toMatchObject({ status: 'completed', blocker: undefined });
      expect(batch.items[1]).toMatchObject({ status: 'blocked', blocker: 'Needs user decision' });
    } finally {
      await workspace.cleanup();
    }
  });
  it('checks intended fields, exact array lengths and JSON-pointer escaping', () => {
    expect(missingBatchFields(document, { ...document, fields: [] })).toEqual(['/fields']);
    expect(missingBatchFields({ 'a/b': { '~key': true } }, { 'a/b': {} })).toEqual(['/a~1b/~0key']);
  });
  it('rejects missing descriptions despite structural validity and invalidates changed completion', async () => {
    const workspace = await createTempWorkspace();
    let actual: unknown = document;
    const batch: BatchProgress = {
      ...progressScope(['a.json']),
      items: [{ path: 'a.json', status: 'in_progress', reviewed: true, checks: [check] }],
    };
    const services = {
      workspace: createNodeWorkspaceAdapter(workspace.cwd),
      currentDirectory: workspace.cwd,
      abortSignal: new AbortController().signal,
    };
    try {
      await verifyBatchItems(batch, [verifier(() => actual)], services);
      expect(batch.items[0]!.status).toBe('completed');
      actual = { ...document, description: '' };
      await verifyBatchItems(batch, [verifier(() => actual)], services);
      expect(batch.items[0]!.status).toBe('in_progress');
      expect(batch.items[0]!.verification).toMatchObject({
        saved: false,
        valid: true,
        checksPassed: false,
      });
    } finally {
      await workspace.cleanup();
    }
  });
  it('preserves pre-save intent when refresh replaces the local copy with lossy saved content', async () => {
    const workspace = await createTempWorkspace();
    const batch: BatchProgress = {
      ...progressScope(['a.json']),
      items: [{ path: 'a.json', status: 'in_progress', reviewed: true, checks: [check] }],
    };
    const services = {
      workspace: createNodeWorkspaceAdapter(workspace.cwd),
      currentDirectory: workspace.cwd,
      abortSignal: new AbortController().signal,
    };
    const tool = verifier();
    try {
      await verifyBatchItems(batch, [tool], services, batch.items, true);
      const lossy = { description: document.description, fields: [] };
      tool.taskVerification!.read = async () => ({
        expected: lossy,
        actual: lossy,
        valid: true,
        details: [],
      });
      await verifyBatchItems(batch, [tool], services);
      expect(batch.items[0]!.verification?.saved).toBe(false);
      expect(batch.items[0]!.verification?.details).toContain('Saved content differs at /fields');
    } finally {
      await workspace.cleanup();
    }
  });
  it('does not complete untouched or unreviewed targets', async () => {
    const workspace = await createTempWorkspace();
    const batch: BatchProgress = {
      ...progressScope(),
      items: [
        { path: 'a.json', status: 'pending', checks: [] },
        { path: 'b.json', status: 'in_progress', checks: [] },
      ],
    };
    try {
      await verifyBatchItems(batch, [verifier()], {
        workspace: createNodeWorkspaceAdapter(workspace.cwd),
        currentDirectory: workspace.cwd,
        abortSignal: new AbortController().signal,
      });
      expect(batch.items.map((item) => item.status)).toEqual(['pending', 'in_progress']);
    } finally {
      await workspace.cleanup();
    }
  });
});

describe('batch interruptions', () => {
  it('retains verified and pending targets on HTTP 402 and resumes from saved evidence', async () => {
    const f = await fixture([
      call({ batch: scope, updates: [update('a.json')] }),
      [{ type: 'error', error: new Error('HTTP 402: insufficient balance') }],
    ]);
    try {
      const events = await collect(f.session.send('Complete files'));
      expect(f.model.requests).toHaveLength(2);
      expect(events.filter((event) => event.type === 'result').at(-1)).toMatchObject({
        isError: true,
      });
      expect((await ledger(f.storage)).items.map((item) => item.status)).toEqual([
        'completed',
        'pending',
      ]);
      const resumed = await fixture([call({ updates: [update('b.json')] }), done()], f.storage);
      try {
        await collect(resumed.session.send('Resume after account recovery'));
        expect((await ledger(f.storage)).items.every((item) => item.status === 'completed')).toBe(
          true,
        );
      } finally {
        await resumed.workspace.cleanup();
      }
    } finally {
      await f.workspace.cleanup();
    }
  });

  it('does not continue a settled batch on an unrelated next question', async () => {
    const f = await fixture([
      call({ batch: scope, updates: [update('a.json'), update('b.json')] }),
      done(),
      done(),
    ]);
    try {
      await collect(f.session.send('Complete files'));
      const events = await collect(f.session.send('What does this field mean?'));
      expect(f.model.requests).toHaveLength(3);
      expect(events.filter((event) => event.type === 'result').at(-1)).toMatchObject({
        text: 'All done',
        stopReason: 'end_turn',
      });
    } finally {
      await f.workspace.cleanup();
    }
  });

  it('propagates user cancellation without turning an in-flight verification into completion', async () => {
    const workspace = await createTempWorkspace();
    const controller = new AbortController();
    const batch: BatchProgress = {
      ...progressScope(['a.json']),
      items: [{ path: 'a.json', status: 'in_progress', reviewed: true, checks: [check] }],
    };
    const tool = verifier();
    tool.taskVerification!.read = async () => {
      controller.abort(new Error('User stopped'));
      return { expected: document, actual: document, valid: true, details: [] };
    };
    try {
      await expect(
        verifyBatchItems(batch, [tool], {
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          currentDirectory: workspace.cwd,
          abortSignal: controller.signal,
        }),
      ).rejects.toThrow('User stopped');
      expect(batch.items[0]!.status).toBe('in_progress');
    } finally {
      await workspace.cleanup();
    }
  });
});

it('persists actual Write intent before the workspace write and retains it after provider interruption', async () => {
  const storage = createMemoryStorageAdapter();
  const write = {
    ...createWriteTool(),
    taskEffect: 'save' as const,
    taskVerification: verifier().taskVerification,
  };
  const f = await fixture(
    [
      call({ batch: scope }),
      call({ file_path: 'a.json', content: JSON.stringify(document) }, 'Write'),
      [{ type: 'error', error: new Error('HTTP 402') }],
    ],
    storage,
    write,
  );
  try {
    const events = await collect(f.session.send('Write files'));
    expect(events.some((event) => event.type === 'file_write_applied')).toBe(true);
    expect((await ledger(storage)).items[0]).toMatchObject({
      expected: document,
      status: 'in_progress',
      reviewed: false,
    });
    expect((await ledger(storage)).items[1]!.status).toBe('pending');
  } finally {
    await f.workspace.cleanup();
  }
});

it('keeps Markdown write intent as raw text even when it is valid JSON', async () => {
  const write = {
    ...createWriteTool(),
    taskVerification: {
      supports: (path: string) => path.endsWith('.md'),
      read: async () => ({ expected: '{}', actual: '{}', valid: true, details: [] }),
    },
  };
  const f = await fixture(
    [
      call({ batch: { id: 'docs', objective: 'Save text', targets: ['notes.md'] } }),
      call({ file_path: 'notes.md', content: '{}' }, 'Write'),
      call({
        updates: [{ path: 'notes.md', status: 'verify', checks: [{ pointer: '', equals: '{}' }] }],
      }),
      done(),
    ],
    createMemoryStorageAdapter(),
    write,
  );
  try {
    const events = await collect(f.session.send('Save the Markdown source'));
    expect((await ledger(f.storage)).items[0]).toMatchObject({
      expected: '{}',
      status: 'completed',
    });
    expect(events.filter((event) => event.type === 'result').at(-1)).toMatchObject({
      stopReason: 'task_verified',
    });
  } finally {
    await f.workspace.cleanup();
  }
});
