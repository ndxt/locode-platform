import { describe, expect, it } from 'vitest';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import { createWriteTool } from '../packages/core/src/tools/file/createWriteTool.js';
import {
  batchCheckpointKey,
  missingBatchFields,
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
const document = {
  description: 'value is required',
  fields: [{ name: 'value', type: 'string', required: true, dictionary: 'D01' }],
};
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
      expect(saved.scopes?.map((item) => item.id)).toEqual(['batch-1', 'phase-2']);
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
      ...scope,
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
      ...scope,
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
      ...scope,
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
      ...scope,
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
