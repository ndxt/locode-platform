import assert from 'node:assert/strict';
import type {
  AgentRuntime,
  AgentSession,
  CreateRuntimeOptions,
} from '../packages/core/src/runtime/types.js';
import type { ModelAdapter, ModelStreamEvent } from '../packages/core/src/adapters/types.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createOpenAICompatibleModelAdapter } from '../packages/core/src/adapters/model.js';
import {
  persistBatch,
  restoreBatch,
  verifyBatchTargets,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import { LocodeBackendClient } from '../packages/locode-mcp/src/client.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

type Factory = (options: CreateRuntimeOptions) => AgentRuntime | Promise<AgentRuntime>;
const plan = 'resource://plan',
  api = 'resource://api',
  page = 'resource://page',
  other = 'resource://other';
const paths = [
  plan,
  api,
  page,
  other,
  ...Array.from({ length: 11 }, (_, i) => `resource://remaining-${i}`),
];
const ids = Array.from({ length: 12 }, (_, i) => `R${String(i + 1).padStart(2, '0')}`);
const call = (input: unknown, name = 'TodoWrite'): AsyncIterable<ModelStreamEvent> =>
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
const done = () =>
  browserStreamEvents([
    { type: 'text_delta', text: 'Requested recovery observation complete.' },
    { type: 'message_stop', stopReason: 'stop' },
  ]);

async function fixture(factory: Factory) {
  const storage = createMemoryStorageAdapter(),
    workspace = createMemoryWorkspaceAdapter();
  const sessionId = 'recovery-matrix';
  const rows = ids.map((id) => ({ id, criterion: `Preserve ${id}`, checks: [] }));
  const actual = new Map<string, unknown>(paths.map((path) => [path, { ok: true, revision: 1 }]));
  actual.set(plan, { requirements: rows });
  actual.set(page, { apiId: 'native-api' });
  const expected = new Map(actual);
  const identity = new Map(
    paths.map((path) => [path, { fileId: `native-${path.split('//')[1]}` }]),
  );
  const reads: string[] = [],
    writes: string[] = [];
  let session: AgentSession, runtime: AgentRuntime;
  const reader: RuntimeTool = {
    name: 'Read',
    description: 'Independent native identity read',
    inputSchema: { type: 'object' },
    effects: { workspace: 'none', external: 'read' },
    taskVerification: {
      targetKind: 'resource',
      supports: (path) => paths.includes(path),
      prepare: async (path) => structuredClone(expected.get(path)),
      read: async (path) => {
        reads.push(path);
        const value = actual.get(path);
        if (value instanceof Error) throw value;
        return {
          expected: expected.get(path),
          actual: value,
          identity: identity.get(path),
          valid: true,
          details: [],
        };
      },
    },
    async *execute() {
      yield* [];
      return { content: 'fresh read' };
    },
  };
  const batch = {
    id: 'fixed-task',
    objective: 'Preserve the complete fixed task',
    scopes: [{ id: 'fixed-task', objective: 'Preserve the complete fixed task', targets: paths }],
    requirements: { source: plan, knownIds: ids, rows, sourceFingerprint: 'original-source' },
    items: paths.map((path, i) => ({
      path,
      status: i < 4 ? 'in_progress' : 'pending',
      reviewed: i < 4,
      checks:
        path === plan
          ? [{ pointer: '/requirements/0/id', equals: 'R01' }]
          : path === page
            ? [
                {
                  pointer: '/apiId',
                  equalsFrom: { target: api, source: 'identity', pointer: '/fileId' },
                },
              ]
            : [{ pointer: '/ok', equals: true }],
      dependencies: path === page ? [api] : [],
    })),
  };
  await verifyBatchTargets(
    batch as BatchProgress,
    [reader],
    { workspace, currentDirectory: workspace.cwd(), abortSignal: new AbortController().signal },
    { requestedPaths: paths.slice(0, 4) },
  );
  await persistBatch(storage, sessionId, batch as BatchProgress);
  const ledger = async () => {
    const value = (await restoreBatch(storage, sessionId))!;
    assert.equal(value.items.length, 15);
    assert.deepEqual((value as unknown as typeof batch).requirements, batch.requirements);
    return value;
  };
  const open = async (
    model: ModelAdapter,
    extra: Partial<CreateRuntimeOptions> = {},
    tools: RuntimeTool[] = [],
  ) => {
    runtime = await factory({
      maxTurns: 4,
      adapters: { model, storage, workspace, permissions: browserAutoPermission() },
      toolRegistry: { createTools: () => [createTodoWriteTool(), reader, ...tools] },
      ...extra,
    });
    session = await runtime.createSession({ sessionId, cwd: workspace.cwd(), resume: true });
    return session;
  };
  const close = async () => {
    await runtime?.dispose();
  };
  const resume = async (inspect?: string, tools: RuntimeTool[] = []) => {
    let turn = 0;
    const model = new ScriptedBrowserModel(() => {
      if (++turn === 1 && inspect)
        return call({
          updates: [
            {
              path: inspect,
              status: 'verify',
              concern: 'Readback observation only; the original operation is not replayed.',
            },
          ],
        });
      if (turn === 2 && inspect) return call({ inspect });
      return done();
    });
    await open(model, {}, tools);
    const events = await collectBrowserEvents(
      session.send('Read only the requested recovery state; never replay an operation.'),
    );
    assert.equal(events.findLast((e) => e.type === 'result')?.stopReason, 'stop');
    assert.equal(model.requests.length, inspect ? 3 : 1);
    assert.ok(!model.requests[0]!.system.includes('"total":15'));
    await ledger();
    return { model, events };
  };
  return {
    storage,
    sessionId,
    actual,
    expected,
    identity,
    reads,
    writes,
    reader,
    ledger,
    open,
    close,
    resume,
    session: () => session,
    rows,
  };
}

export const recoveryCases: Record<string, (factory: Factory) => Promise<void>> = {
  'REC-01 automatic compression retains complete authoritative ledger': async (factory) => {
    const f = await fixture(factory);
    try {
      await f.storage.writeTranscript?.(
        f.sessionId,
        Array.from({ length: 12 }, (_, i) => ({
          id: `history-${i}`,
          role: i % 2 ? ('assistant' as const) : ('user' as const),
          content: i < 10 ? 'Old observation only '.repeat(1500) : 'Keep the full fixed task',
        })),
      );
      let summaryCalls = 0;
      const model: ScriptedBrowserModel & ModelAdapter = new ScriptedBrowserModel((request) => {
        if (request.metadata?.querySource === 'compact_summary') {
          summaryCalls++;
          return browserStreamEvents([
            {
              type: 'text_delta',
              text: 'Keep all 15 targets, R01-R12 and native identities. Read the durable ledger for original intent.',
            },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return done();
      });
      model.countTokens = async ({ text }: { text: string }) => Math.ceil(text.length / 4);
      await f.open(model, {
        context: {
          mode: 'compact',
          maxInputTokens: 100000,
          compactAt: 60000,
          compact: { keepLastMessages: 2 },
        },
      });
      const events = await collectBrowserEvents(
        f.session().send('Only this recovery probe, checkpoint'),
      );
      assert.ok(events.some((e) => e.type === 'compact_boundary'));
      assert.ok(
        (await f.session().getMessages()).some((m) =>
          ['compact_summary', 'pi_compaction'].includes(String(m.metadata?.runtime)),
        ),
      );
      assert.equal(events.findLast((e) => e.type === 'result')?.stopReason, 'stop');
      await f.ledger();
      await f.close();
      await f.resume();
      assert.deepEqual(f.writes, []);
      assert.ok(summaryCalls <= 1);
    } finally {
      await f.close();
    }
  },
  'REC-01 manual compression retains unknown save (Max summary failure, Pi local)': async (
    factory,
  ) => {
    const f = await fixture(factory);
    try {
      const saved = await f.ledger();
      saved.items[1]!.expected = { ok: true, revision: 2, operationId: 'operation-original' };
      saved.items[1]!.status = 'in_progress';
      saved.items[1]!.verification = {
        saved: false,
        valid: false,
        checksPassed: false,
        readback: 'unknown',
        checkedAt: 1,
        details: ['receipt lost'],
      };
      await persistBatch(f.storage, f.sessionId, saved);
      await f.storage.writeTranscript?.(
        f.sessionId,
        [
          {
            id: 'old-user',
            role: 'user',
            content: 'Keep native-api and operation-original; all R01-R12 apply',
          },
          { id: 'old-result', role: 'assistant', content: 'old history '.repeat(40000) },
          { id: 'recent-user', role: 'user', content: 'Only recover the uncertain write' },
        ],
        { cwd: '/workspace' },
      );
      let summaryFailures = 0;
      const model: ScriptedBrowserModel & ModelAdapter = new ScriptedBrowserModel((request) => {
        assert.equal(request.metadata?.querySource, 'compact_summary');
        summaryFailures++;
        return browserStreamEvents([
          { type: 'error', error: new Error('Injected summary unavailable') },
        ]);
      });
      model.countTokens = async ({ text }: { text: string }) => Math.ceil(text.length / 4);
      const session = await f.open(model, {
        context: { mode: 'compact', maxInputTokens: 100000, compactAt: 80000 },
      });
      await session.compact({
        summaryMode: 'model-first',
        keepLastMessages: 1,
        targetInputTokens: 20000,
      });
      const messages = await session.getMessages();
      const maxSummary = messages.some((m) => m.metadata?.runtime === 'compact_summary');
      assert.equal(summaryFailures, maxSummary ? 1 : 0);
      assert.ok(maxSummary || messages.some((m) => m.metadata?.runtime === 'pi_compaction'));
      assert.deepEqual((await f.ledger()).items[1]!.expected, saved.items[1]!.expected);
      await f.close();
      await f.resume();
      assert.deepEqual((await f.ledger()).items[1]!.expected, saved.items[1]!.expected);
      assert.deepEqual(f.writes, []);
    } finally {
      await f.close();
    }
  },
  'REC-02 interrupted partial tool JSON across reconstruction': async (factory) => {
    const f = await fixture(factory);
    let dispatches = 0;
    try {
      const model = new ScriptedBrowserModel(() =>
        browserStreamEvents([
          { type: 'message_start', messageId: 'partial-response' },
          { type: 'text_delta', text: 'Preserved partial answer' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'partial-write',
            name: 'Write',
            inputDelta: '{"path":',
          },
          {
            type: 'error',
            error: Object.assign(new Error('Injected transport disconnected'), {
              code: 'MODEL_STREAM_INCOMPLETE',
              diagnostics: { partialText: true },
            }),
          },
        ]),
      );
      await f.open(model, {}, [
        {
          name: 'Write',
          description: 'Must not execute',
          inputSchema: { type: 'object' },
          effects: { workspace: 'none', external: 'write' },
          async *execute() {
            yield* [];
            dispatches++;
            return { content: 'unexpected' };
          },
        },
      ]);
      const events = await collectBrowserEvents(f.session().send('Recover full fixed task'));
      assert.equal(dispatches, 0);
      assert.ok(events.some((e) => e.type === 'runtime_error'));
      const partial = (await f.session().getMessages()).find((m) => m.id === 'partial-response');
      assert.equal(partial?.content, 'Preserved partial answer');
      assert.deepEqual(partial?.toolCalls ?? [], []);
      await f.close();
      await f.resume();
      assert.equal(dispatches, 0);
    } finally {
      await f.close();
    }
  },
  'REC-03 native model 429 Retry-After pause': async (factory) => {
    const f = await fixture(factory),
      originalFetch = globalThis.fetch;
    let requests = 0,
      rateLimited = 0;
    try {
      globalThis.fetch = async () => {
        requests++;
        return new Response('{"error":"busy"}', { status: 429, headers: { 'retry-after': '120' } });
      };
      const model = createOpenAICompatibleModelAdapter({
        baseURL: 'https://isolated.invalid/v1',
        model: 'fixture',
        maxRetries: 2,
        retryBaseDelayMs: 1,
        retryMaxDelayMs: 2,
        trace: {
          emit: (event) => {
            if (event.name === 'model.scheduler.rate_limited') {
              rateLimited++;
              f.session().interrupt('Explicit user pause during provider backoff');
            }
          },
        },
      });
      await f.open(model);
      const started = Date.now();
      const events = await collectBrowserEvents(f.session().send('Start recovery probe'));
      assert.equal(requests, 1);
      assert.equal(rateLimited, 1);
      assert.ok(Date.now() - started < 1000, 'Pause must abort 120-second Retry-After');
      assert.equal(events.findLast((e) => e.type === 'result')?.isError, true);
      await f.ledger();
      await f.close();
      globalThis.fetch = originalFetch;
      await f.resume();
      assert.equal(requests, 1);
    } finally {
      globalThis.fetch = originalFetch;
      await f.close();
    }
  },
  'REC-03 native tool 429 preserves header deadline and old evidence': async (factory) => {
    const f = await fixture(factory);
    let requests = 0;
    const client = new LocodeBackendClient({
      baseUrl: 'https://isolated.invalid',
      fetchImpl: async () => {
        requests++;
        return new Response('{"message":"busy"}', {
          status: 429,
          headers: { 'retry-after': '120' },
        });
      },
    });
    f.reader.taskVerification!.read = async () => client.request('/read');
    try {
      let probeTurn = 0;
      await f.open(
        new ScriptedBrowserModel(() =>
          ++probeTurn === 1
            ? call({
                updates: [
                  {
                    path: plan,
                    status: 'verify',
                    concern: 'Observation deferred by the native server deadline.',
                  },
                ],
              })
            : done(),
        ),
      );
      await collectBrowserEvents(
        f.session().send('Observe this native read once; do not bypass Retry-After'),
      );
      const value = await f.ledger();
      assert.equal(requests, 1);
      assert.equal(value.items[0]!.verification?.readback, 'unknown');
      assert.ok(value.items[0]!.lastSuccessfulVerification);
      assert.ok(value.verificationRetryAt! >= Date.now() + 119000);
      await f.close();
      await f.resume();
      assert.equal(requests, 1, 'Reconstruction must preserve provider deadline');
    } finally {
      await f.close();
    }
  },
};

for (const outcome of ['committed', 'not-committed', 'unknown'] as const) {
  recoveryCases[`REC-04 lost receipt ${outcome} after owner reconstruction`] = async (factory) => {
    const f = await fixture(factory);
    const intended = { ok: true, revision: 2, operationId: 'operation-original' };
    f.expected.set(api, intended);
    let saves = 0;
    try {
      // This fixture represents an explicitly retained intent, not an automatic Write/Edit effect.
      const retained = await f.ledger();
      const target = retained.items.find((item) => item.path === api)!;
      target.expected = structuredClone(intended);
      target.status = 'in_progress';
      target.reviewed = false;
      await persistBatch(f.storage, f.sessionId, retained);
      const writer: RuntimeTool = {
        name: 'Edit',
        description: 'Native save loses its receipt',
        inputSchema: { type: 'object' },
        effects: { workspace: 'none', external: 'write' },
        async *execute() {
          yield* [];
          saves++;
          f.writes.push('operation-original');
          if (outcome === 'committed') f.actual.set(api, intended);
          if (outcome === 'unknown')
            f.actual.set(api, new Error('Injected independent read unavailable'));
          return { content: 'Injected receipt lost', isError: true };
        },
      };
      let turn = 0;
      await f.open(
        new ScriptedBrowserModel(() =>
          ++turn === 1
            ? call({ updates: [{ path: api, status: 'in_progress' }] })
            : turn === 2
              ? call({ path: api, operationId: 'operation-original' }, 'Edit')
              : browserStreamEvents([
                  { type: 'error', error: new Error('Injected owner disconnected') },
                ]),
        ),
        {},
        [writer],
      );
      await collectBrowserEvents(f.session().send('Save exactly original identity once'));
      assert.equal(saves, 1);
      await f.close();
      const readCount = f.reads.filter((path) => path === api).length;
      // The original writer remains registered after reconstruction; observation must not invoke it.
      const { events } = await f.resume(api, [writer]);
      const value = await f.ledger(),
        item = value.items.find((i) => i.path === api)!;
      assert.deepEqual(item.expected, intended);
      assert.deepEqual(item.verification?.identity ?? item.lastSuccessfulVerification?.identity, {
        fileId: 'native-api',
      });
      assert.equal(
        item.verification?.readback,
        outcome === 'committed' ? 'matched' : outcome === 'not-committed' ? 'mismatch' : 'unknown',
      );
      assert.equal(saves, 1);
      assert.deepEqual(f.writes, ['operation-original']);
      assert.equal(f.reads.filter((path) => path === api).length, readCount + 1);
      assert.deepEqual(events.findLast((event) => event.type === 'tool_result')?.result, item);
    } finally {
      await f.close();
    }
  };
}

for (const fault of ['version', 'identity', 'read-failure'] as const) {
  recoveryCases[`REC-06 ${fault} after compaction and reconstruction`] = async (factory) => {
    const f = await fixture(factory);
    try {
      await f.storage.writeTranscript?.(f.sessionId, [
        {
          id: 'old-user',
          role: 'user',
          content: 'Keep all requirements and stable native references',
        },
        { id: 'history', role: 'assistant', content: 'old '.repeat(20000) },
        { id: 'latest-user', role: 'user', content: 'Recover only this native identity' },
        { id: 'latest-answer', role: 'assistant', content: 'Pending new read' },
      ]);
      await f.open(new ScriptedBrowserModel(() => done()));
      await f
        .session()
        .compact({ summaryMode: 'local', keepLastMessages: 0, targetInputTokens: 1000 });
      assert.ok(
        (await f.session().getMessages()).some((m) =>
          ['compact_summary', 'pi_compaction'].includes(String(m.metadata?.runtime)),
        ),
      );
      await f.close();
      const prior = (await f.ledger()).items.find((i) => i.path === api)!.verification;
      if (fault === 'version') f.actual.set(api, { ok: true, revision: 2 });
      if (fault === 'identity') f.identity.set(api, { fileId: 'replacement-api' });
      if (fault === 'read-failure')
        f.actual.set(api, new Error('Injected upstream read unavailable'));
      await f.resume(api);
      const value = await f.ledger();
      assert.equal(value.items.find((i) => i.path === api)!.status, 'in_progress');
      const current = value.items.find((item) => item.path === api)!;
      assert.equal(
        current.verification?.readback,
        fault === 'read-failure' ? 'unknown' : fault === 'version' ? 'mismatch' : 'matched',
      );
      if (fault === 'identity') {
        assert.deepEqual(current.verification?.identity, { fileId: 'replacement-api' });
        assert.equal(current.reviewed, false);
        assert.notEqual(current.verification?.fingerprint, prior?.fingerprint);
      }
      assert.equal(value.items.find((i) => i.path === page)!.status, 'completed');
      assert.equal(value.items.find((i) => i.path === other)!.status, 'completed');
      assert.deepEqual(value.items.find((i) => i.path === api)!.lastSuccessfulVerification, prior);
    } finally {
      await f.close();
    }
  };
}

for (const boundary of ['permission', 'model-stream', 'save'] as const) {
  recoveryCases[`REC-05 explicit pause during ${boundary}, reconstruction needs new send`] = async (
    factory,
  ) => {
    const f = await fixture(factory);
    let dispatches = 0,
      injections = 0;
    try {
      const tool: RuntimeTool = {
        name: 'Write',
        description: 'Pause boundary probe',
        inputSchema: { type: 'object' },
        effects: { workspace: 'none', external: 'write' },
        async *execute(_input, context) {
          const services = context.services;
          if (boundary === 'permission') {
            yield* services.permissionChannel.request({
              requestId: 'paused-permission',
              toolName: 'Write',
              input: {},
              message: 'Isolated permission boundary',
            });
            services.abortSignal.throwIfAborted();
          }
          yield* [];
          dispatches++;
          f.actual.set(api, new Error('Write receipt pending at pause'));
          injections++;
          f.session().interrupt('Explicit user pause during save');
          services.abortSignal.throwIfAborted();
          return { content: 'unreachable' };
        },
      };
      const model = new ScriptedBrowserModel(async function* (request) {
        if (boundary === 'model-stream') {
          yield { type: 'text_delta', text: 'Partial stream before user pause' };
          injections++;
          f.session().interrupt('Explicit user pause during model stream');
          request.signal?.throwIfAborted();
        } else yield* call({ path: api }, 'Write');
      });
      const adapters: CreateRuntimeOptions['adapters'] = {
        model,
        storage: f.storage,
        workspace: createMemoryWorkspaceAdapter(),
        permissions:
          boundary === 'permission'
            ? {
                async decide() {
                  return { behavior: 'ask', message: 'Await explicit isolated permission' };
                },
              }
            : browserAutoPermission(),
      };
      await f.open(model, { adapters }, [tool]);
      const events = [];
      for await (const event of f.session().send('Probe only this pause boundary')) {
        events.push(event);
        if (boundary === 'permission' && event.type === 'permission_request') {
          injections++;
          f.session().interrupt('Explicit user pause during permission');
        }
      }
      assert.equal(injections, 1);
      assert.equal(dispatches, boundary === 'save' ? 1 : 0);
      assert.equal(model.requests.length, 1);
      assert.equal(events.findLast((e) => e.type === 'result')?.isError, true);
      await f.ledger();
      await f.close();
      await f.open(
        new ScriptedBrowserModel(() => {
          throw new Error('Reconstruction cannot restart a model');
        }),
      );
      await f.ledger();
      await f.close();
      await f.resume();
      assert.equal(dispatches, boundary === 'save' ? 1 : 0);
    } finally {
      await f.close();
    }
  };
}
