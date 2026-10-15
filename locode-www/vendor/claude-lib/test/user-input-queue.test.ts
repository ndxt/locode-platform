import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClaudeCodeAgentRuntime } from '../packages/core/src/runtime/createRuntime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { DurableUserInputQueue } from '../packages/core/src/runtime/userInputQueue.js';
import { persistBatch } from '../packages/core/src/runtime/batchProgress.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import type {
  ModelAdapter,
  ModelRequest,
  ModelStreamEvent,
  StorageAdapter,
} from '../packages/core/src/adapters/types.js';
import type {
  AgentRuntime,
  AgentSession,
  CreateRuntimeOptions,
} from '../packages/core/src/runtime/types.js';
import type {
  AgentStreamEvent,
  EnqueueUserInput,
  RuntimeMessage,
} from '../packages/core/src/protocol/events.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/index.js';
import { createMemoryWorkspaceAdapter } from './browserHarness.js';
import { ClaudeWebDatabase } from '../packages/web/src/database.js';
import { createIndexedDbStorageAdapter } from '../packages/web/src/storage.js';
import { createIndexedDbAttachmentServiceFactory } from '../packages/web/src/attachments.js';
import { LocodeBusinessProgressStore } from '../packages/locode-bridge/src/locodeBusinessProgressStore.js';
import { LocodeArtifactService } from '../packages/locode-mcp/src/artifactService.js';

const runtimes: AgentRuntime[] = [];
const databases: ClaudeWebDatabase[] = [];
afterEach(async () => {
  await Promise.all(runtimes.splice(0).map((runtime) => runtime.dispose()));
  await Promise.all(databases.splice(0).map((db) => db.delete()));
  vi.restoreAllMocks();
});

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function waitForSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => reject(Object.assign(new Error('Stopped by user'), { name: 'AbortError' }));
    signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

async function* answer(text = 'done'): AsyncIterable<ModelStreamEvent> {
  yield { type: 'message_start', messageId: `answer-${text}` };
  yield { type: 'text_delta', text };
  yield { type: 'message_stop', stopReason: 'stop' };
}

async function* toolCall(): AsyncIterable<ModelStreamEvent> {
  yield { type: 'message_start', messageId: 'tool-turn' };
  yield {
    type: 'tool_use_delta',
    index: 0,
    toolUseId: 'single-tool',
    name: 'Write',
    inputDelta: '{}',
  };
  yield { type: 'message_stop', stopReason: 'tool_calls' };
}

async function collect(
  session: AgentSession,
  text = 'original task',
  onEvent?: (event: AgentStreamEvent) => void,
) {
  const events: AgentStreamEvent[] = [];
  for await (const event of session.send(text)) {
    events.push(event);
    onEvent?.(event);
  }
  return events;
}

async function fixture(
  engineId: 'claude' | 'pi',
  handler: (
    request: ModelRequest,
    index: number,
  ) => AsyncIterable<ModelStreamEvent> | Promise<AsyncIterable<ModelStreamEvent>>,
  input: {
    storage?: StorageAdapter;
    tool?: RuntimeTool;
    options?: Partial<CreateRuntimeOptions>;
    resume?: boolean;
  } = {},
) {
  const requests: ModelRequest[] = [];
  const model: ModelAdapter = {
    async *stream(request) {
      requests.push({ ...request, messages: structuredClone(request.messages) });
      yield* await handler(request, requests.length);
    },
  };
  const storage = input.storage ?? createMemoryStorageAdapter();
  const workspace = createMemoryWorkspaceAdapter();
  const options: CreateRuntimeOptions = {
    defaultModel: 'gated-test-model',
    maxTurns: 20,
    adapters: {
      workspace,
      model,
      storage,
      permissions: {
        async decide() {
          return { behavior: 'allow' };
        },
      },
    },
    toolRegistry: { createTools: () => (input.tool ? [input.tool] : []) },
    ...input.options,
  };
  const runtime =
    engineId === 'claude'
      ? await createClaudeCodeAgentRuntime(options)
      : await createPiAgentRuntime(options);
  runtimes.push(runtime);
  const session = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'running-input-session',
    resume: input.resume,
  });
  return { runtime, session, requests, storage, workspace };
}

const supplement: EnqueueUserInput = {
  clientMessageId: 'user-supplement-1',
  text: 'Also preserve the reviewer note.',
  createdAt: 123,
  metadata: { source: 'composer', note: 'human note' },
};

function queuedMessages(request: ModelRequest) {
  return request.messages.filter(
    (message) => message.metadata?.queuedUserInputId === supplement.clientMessageId,
  );
}

describe.each(['claude', 'pi'] as const)('%s durable running user input', (engineId) => {
  it('joins the next request in the same root run after the in-flight tool executes once', async () => {
    const started = deferred();
    const release = deferred();
    let writes = 0;
    const tool: RuntimeTool = {
      name: 'Write',
      description: 'One gated write',
      effects: { workspace: 'none' },
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      async *execute(_input, context) {
        writes++;
        started.resolve();
        await waitForSignal(release.promise, context.services.abortSignal);
        return { content: 'saved once' };
      },
    };
    const f = await fixture(engineId, (_request, index) => (index === 1 ? toolCall() : answer()), {
      tool,
    });
    const running = collect(f.session);
    await started.promise;
    const receipt = await f.session.enqueueUserInput(supplement);
    expect(receipt.status).toBe('queued');
    expect(f.requests).toHaveLength(1);
    expect(writes).toBe(1);
    release.resolve();
    const events = await running;
    expect(f.requests).toHaveLength(2);
    expect(writes).toBe(1);
    expect(queuedMessages(f.requests[0]!)).toEqual([]);
    expect(queuedMessages(f.requests[1]!)).toHaveLength(1);
    expect(queuedMessages(f.requests[1]!)[0]).toMatchObject({
      id: receipt.message.id,
      createdAt: 123,
      metadata: { runtime: 'queued_user_input', note: 'human note' },
    });
    expect(
      f.requests[1]!.messages.findIndex((message) => message.id === receipt.message.id),
    ).toBeGreaterThan(f.requests[1]!.messages.findIndex((message) => message.role === 'tool'));
    expect(f.requests[1]!.trace?.runId).toBe(f.requests[0]!.trace?.runId);
    expect(events.filter((event) => event.type === 'session_init')).toHaveLength(1);
    expect(events.filter((event) => event.type === 'user_input_status')).toEqual([
      expect.objectContaining({
        status: 'applied',
        id: receipt.id,
        appliedRunId: f.requests[1]!.trace?.runId,
        appliedModelRequestId: f.requests[1]!.trace?.modelRequestId,
      }),
    ]);
  });

  it('continues a normal answer in the same run when a confirmed supplement arrived during the request', async () => {
    const started = deferred();
    const release = deferred();
    const f = await fixture(engineId, async (request, index) => {
      if (index === 1) {
        started.resolve();
        await waitForSignal(release.promise, request.signal);
      }
      return answer();
    });
    const running = collect(f.session);
    await started.promise;
    await f.session.enqueueUserInput(supplement);
    release.resolve();
    await running;
    expect(f.requests).toHaveLength(2);
    expect(f.requests[1]!.trace?.runId).toBe(f.requests[0]!.trace?.runId);
    expect(queuedMessages(f.requests[1]!)).toHaveLength(1);
  });

  it('retains unconsumed input after Stop and refresh, and resumes only on a new manual send', async () => {
    const started = deferred();
    const never = deferred();
    const storage = createMemoryStorageAdapter();
    const f = await fixture(
      engineId,
      async (request) => {
        started.resolve();
        await waitForSignal(never.promise, request.signal);
        return answer();
      },
      { storage },
    );
    const running = collect(f.session);
    await started.promise;
    await f.session.enqueueUserInput(supplement);
    f.session.interrupt('manual stop');
    await running;
    expect((await f.session.listUserInputQueue())[0]?.status).toBe('queued');
    await f.runtime.dispose();
    const resumed = await fixture(engineId, () => answer(), { storage, resume: true });
    expect(resumed.requests).toEqual([]);
    expect((await resumed.session.listUserInputQueue())[0]?.message.metadata?.note).toBe(
      'human note',
    );
    await collect(resumed.session, 'Continue manually.');
    expect(resumed.requests).toHaveLength(1);
    expect(queuedMessages(resumed.requests[0]!)).toHaveLength(1);
    expect((await resumed.session.listUserInputQueue())[0]?.status).toBe('applied');
  });

  it('does not treat an additional message as permission approval', async () => {
    const permission = deferred<string>();
    let writes = 0;
    const tool: RuntimeTool = {
      name: 'Write',
      description: 'Needs explicit permission',
      effects: { workspace: 'none' },
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      async *execute(_input, context) {
        const decision = yield* context.services.permissionChannel.request({
          requestId: 'explicit-permission',
          toolUseId: context.toolUseId,
          toolName: 'Write',
          input: {},
          forceAsk: true,
          message: 'Confirm this write.',
        });
        if (decision.behavior === 'allow') writes++;
        return { content: decision.behavior };
      },
    };
    const f = await fixture(engineId, (_request, index) => (index === 1 ? toolCall() : answer()), {
      tool,
    });
    const running = collect(f.session, 'original task', (event) => {
      if (event.type === 'permission_request') permission.resolve(event.requestId);
    });
    const requestId = await permission.promise;
    await f.session.enqueueUserInput({ ...supplement, text: '允许，但请保留审阅说明' });
    expect(writes).toBe(0);
    expect(f.requests).toHaveLength(1);
    expect((await f.session.listUserInputQueue())[0]?.status).toBe('queued');
    await f.session.resolvePermission(requestId, { behavior: 'allow' });
    await running;
    expect(writes).toBe(1);
    expect(f.requests).toHaveLength(2);
  });

  it('leaves the queue untouched when saving a new entry fails', async () => {
    const storage = createMemoryStorageAdapter();
    const original = storage.writeAgentMetadata.bind(storage);
    vi.spyOn(storage, 'writeAgentMetadata').mockImplementation(async (key, value, sessionId) => {
      if (key.startsWith('user-input-queue-')) throw new Error('queue storage unavailable');
      await original(key, value, sessionId);
    });
    const f = await fixture(engineId, () => answer(), { storage });
    await expect(f.session.enqueueUserInput(supplement)).rejects.toThrow(
      'queue storage unavailable',
    );
    expect(await f.session.listUserInputQueue()).toEqual([]);
    expect(f.requests).toEqual([]);
  });

  it('keeps queued input at an explicit batch checkpoint instead of continuing the run', async () => {
    const started = deferred();
    const release = deferred();
    const storage = createMemoryStorageAdapter();
    await persistBatch(storage, 'running-input-session', {
      id: 'T01',
      objective: 'Keep the reviewed scope',
      scopes: [{ id: 'T01', objective: 'Keep the reviewed scope', targets: ['saved.json'] }],
      items: [{ path: 'saved.json', status: 'pending', checks: [] }],
    });
    const f = await fixture(
      engineId,
      async (request) => {
        started.resolve();
        await waitForSignal(release.promise, request.signal);
        return (async function* (): AsyncIterable<ModelStreamEvent> {
          yield {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'checkpoint',
            name: 'TodoWrite',
            inputDelta: JSON.stringify({ checkpoint: { reason: 'Agreed boundary' } }),
          };
          yield { type: 'message_stop', stopReason: 'tool_calls' };
        })();
      },
      {
        storage,
        resume: true,
        options: { toolRegistry: { createTools: () => [createTodoWriteTool()] } },
      },
    );
    const running = collect(f.session);
    await started.promise;
    await f.session.enqueueUserInput(supplement);
    release.resolve();
    const events = await running;
    expect(f.requests).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ type: 'result', stopReason: 'batch_checkpoint' });
    expect((await f.session.listUserInputQueue())[0]?.status).toBe('queued');
  });

  it('does not replay an interrupted tool while manually resuming retained input', async () => {
    const started = deferred();
    const never = deferred();
    const storage = createMemoryStorageAdapter();
    let writes = 0;
    const tool: RuntimeTool = {
      name: 'Write',
      description: 'One interrupted write',
      effects: { workspace: 'none' },
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      async *execute(_input, context) {
        writes++;
        started.resolve();
        await waitForSignal(never.promise, context.services.abortSignal);
        return { content: 'not reached' };
      },
    };
    const f = await fixture(engineId, () => toolCall(), { storage, tool });
    const running = collect(f.session);
    await started.promise;
    await f.session.enqueueUserInput(supplement);
    f.session.interrupt('manual Stop during tool');
    await running;
    await f.runtime.dispose();
    const resumed = await fixture(engineId, () => answer(), { storage, tool, resume: true });
    await collect(resumed.session, 'Continue without replaying the interrupted write.');
    expect(writes).toBe(1);
    expect(queuedMessages(resumed.requests[0]!)).toHaveLength(1);
  });

  it('retains an unconfirmed transcript entry across compaction and runtime reconstruction', async () => {
    const storage = createMemoryStorageAdapter();
    const history: RuntimeMessage[] = Array.from({ length: 24 }, (_, index) => ({
      id: `old-${index}`,
      role: index % 2 ? 'assistant' : 'user',
      content: `Historical decision ${index}: ${'ordinary completed detail '.repeat(50)}`,
    }));
    await storage.writeTranscript!('running-input-session', history, { engineId });
    const original = storage.writeAgentMetadata.bind(storage);
    let failed = false;
    vi.spyOn(storage, 'writeAgentMetadata').mockImplementation(async (key, value, sessionId) => {
      const entries = value.entries as Array<{ status?: string }> | undefined;
      if (
        !failed &&
        key.startsWith('user-input-queue-') &&
        entries?.some((entry) => entry.status === 'applied')
      ) {
        failed = true;
        throw new Error('applied receipt not saved');
      }
      await original(key, value, sessionId);
    });
    const f = await fixture(engineId, () => answer(), { storage, resume: true });
    const receipt = await f.session.enqueueUserInput(supplement);
    const failedRun = await collect(f.session);
    expect(failedRun.at(-1)).toMatchObject({ type: 'result', isError: true });
    expect((await f.session.listUserInputQueue())[0]?.status).toBe('queued');
    expect(
      (await f.session.getMessages()).filter((message) => message.id === receipt.message.id),
    ).toHaveLength(1);
    await f.session.compact({ keepLastMessages: 2, summaryMode: 'local' });
    expect(
      (await f.session.getMessages()).filter((message) => message.id === receipt.message.id),
    ).toHaveLength(1);
    await f.runtime.dispose();
    const resumed = await fixture(engineId, () => answer(), { storage, resume: true });
    expect(resumed.requests).toEqual([]);
    await collect(resumed.session, 'Continue manually after checking the saved receipt.');
    expect(queuedMessages(resumed.requests[0]!)).toHaveLength(1);
    expect((await resumed.session.listUserInputQueue())[0]).toMatchObject({
      status: 'applied',
      appliedModelRequestId: resumed.requests[0]!.trace?.modelRequestId,
    });
  });

  it('does not reenter Locode continuation or lose this binding through its session guard', async () => {
    const f = await fixture(engineId, () => answer());
    const service = new LocodeArtifactService({
      applicationId: 'app-1',
      fetchImpl: async () => {
        throw new Error('No native operation expected');
      },
    });
    const store = new LocodeBusinessProgressStore({
      storage: f.storage,
      service,
      owner: { applicationId: 'app-1', topUnit: 'tenant-1', userCode: 'developer' },
      engineId,
    });
    const continuation = vi.spyOn(store, 'prepareContinuation');
    const guarded = store.guardSession(f.session);
    const enqueue = guarded.enqueueUserInput;
    const list = guarded.listUserInputQueue;
    const receipt = await enqueue(supplement);
    expect(await list()).toEqual([receipt]);
    expect(continuation).not.toHaveBeenCalled();
    expect(f.requests).toEqual([]);
  });

  it('preserves a confirmed entry in the terminal race without starting another run', async () => {
    const f = await fixture(engineId, () => answer());
    const iterator = f.session.send('original task')[Symbol.asyncIterator]();
    let step;
    do {
      step = await iterator.next();
    } while (!step.done && step.value.type !== 'result');
    await f.session.enqueueUserInput(supplement);
    while (!(await iterator.next()).done) {
      /* finish the original stream */
    }
    expect(f.requests).toHaveLength(1);
    expect((await f.session.listUserInputQueue())[0]?.status).toBe('queued');
    await collect(f.session, 'Continue manually.');
    expect(f.requests).toHaveLength(2);
    expect(queuedMessages(f.requests[1]!)).toHaveLength(1);
  });

  it('applies once across scheduler retries inside the same model request', async () => {
    const f = await fixture(engineId, () =>
      (async function* (): AsyncIterable<ModelStreamEvent> {
        yield {
          type: 'scheduler_status',
          phase: 'retrying',
          state: 'queued',
          retryReason: 'network',
          attempt: 1,
          requestId: 'same-request',
        };
        yield {
          type: 'scheduler_status',
          phase: 'retrying',
          state: 'queued',
          retryReason: 'network',
          attempt: 2,
          requestId: 'same-request',
        };
        yield {
          type: 'scheduler_status',
          phase: 'resumed',
          state: 'running',
          retryReason: 'network',
          requestId: 'same-request',
        };
        yield* answer();
      })(),
    );
    await f.session.enqueueUserInput(supplement);
    const events = await collect(f.session);
    expect(f.requests).toHaveLength(1);
    expect(queuedMessages(f.requests[0]!)).toHaveLength(1);
    expect(events.filter((event) => event.type === 'user_input_status')).toHaveLength(1);
  });

  it('does not start a request when the queued transcript checkpoint fails', async () => {
    const storage = createMemoryStorageAdapter();
    const original = storage.writeTranscript!.bind(storage);
    let failed = false;
    vi.spyOn(storage, 'writeTranscript').mockImplementation(
      async (sessionId, messages, metadata) => {
        if (!failed && messages.some((message) => message.metadata?.queuedUserInputId)) {
          failed = true;
          throw new Error('transcript checkpoint failed');
        }
        await original(sessionId, messages, metadata);
      },
    );
    const f = await fixture(engineId, () => answer(), { storage });
    await f.session.enqueueUserInput(supplement);
    const events = await collect(f.session);
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: true });
    expect(f.requests).toEqual([]);
    expect((await f.session.listUserInputQueue())[0]?.status).toBe('queued');
    await collect(f.session, 'Continue manually after the storage recovered.');
    expect(f.requests).toHaveLength(1);
    expect(queuedMessages(f.requests[0]!)).toHaveLength(1);
  });

  it('prepares and persists real attachment records and inline image blocks before receipt', async () => {
    const db = new ClaudeWebDatabase(`running-input-attachments-${engineId}-${Date.now()}`);
    databases.push(db);
    const f = await fixture(engineId, () => answer(), {
      storage: createIndexedDbStorageAdapter({ db }),
      options: {
        attachments: { enabled: true },
        services: { createAttachmentService: createIndexedDbAttachmentServiceFactory({ db }) },
      },
    });
    const input = {
      ...supplement,
      attachments: [
        {
          type: 'image' as const,
          name: 'note.png',
          mimeType: 'image/png',
          data: new Uint8Array([1, 2, 3, 4]),
        },
      ],
    };
    const receipt = await f.session.enqueueUserInput(input);
    expect(await db.attachments.count()).toBe(1);
    expect(receipt.message.contentBlocks).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'image' })]),
    );
    expect(receipt.message.metadata?.attachments).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'note.png' })]),
    );
    await collect(f.session);
    expect(queuedMessages(f.requests[0]!)[0]?.contentBlocks).toEqual(receipt.message.contentBlocks);
    expect((await f.session.listUserInputQueue())[0]?.status).toBe('applied');
  });

  it('does not acknowledge or store an attachment that failed real preparation', async () => {
    const db = new ClaudeWebDatabase(`running-input-attachment-failure-${engineId}-${Date.now()}`);
    databases.push(db);
    const f = await fixture(engineId, () => answer(), {
      storage: createIndexedDbStorageAdapter({ db }),
      options: {
        attachments: { enabled: true },
        services: {
          createAttachmentService: createIndexedDbAttachmentServiceFactory({ db }),
        },
      },
    });
    await expect(
      f.session.enqueueUserInput({
        ...supplement,
        attachments: [{ type: 'file', name: 'note.txt', uri: '/missing/note.txt' }],
      }),
    ).rejects.toThrow('Attachment file not found');
    expect(await f.session.listUserInputQueue()).toEqual([]);
    expect(f.requests).toEqual([]);
  });
});

describe('shared durable user input queue integrity', () => {
  function queue(storage: StorageAdapter, engineId: 'claude' | 'pi' = 'claude') {
    return new DurableUserInputQueue({
      storage,
      sessionId: 'queue-integrity',
      engineId,
      async prepare(input) {
        return { id: '', role: 'user', content: input.text, metadata: input.metadata };
      },
    });
  }

  it('recovers a lost enqueue receipt with the same ID instead of appending a duplicate', async () => {
    const storage = createMemoryStorageAdapter();
    const original = storage.writeAgentMetadata.bind(storage);
    vi.spyOn(storage, 'writeAgentMetadata').mockImplementationOnce(async (...args) => {
      await original(...args);
      throw new Error('receipt lost');
    });
    const inbox = queue(storage);
    await expect(inbox.enqueue(supplement)).rejects.toThrow('receipt lost');
    const recovered = await inbox.enqueue(supplement);
    expect(recovered.status).toBe('queued');
    expect(await inbox.list()).toHaveLength(1);
    await expect(inbox.enqueue({ ...supplement, text: 'different intent' })).rejects.toThrow(
      'different content',
    );
    expect((await inbox.list())[0]?.message.content).toBe(supplement.text);
  });

  it('reuses the durable transcript ID if interruption preceded the applied receipt', async () => {
    const storage = createMemoryStorageAdapter();
    const first = queue(storage);
    const receipt = await first.enqueue(supplement);
    await storage.writeTranscript!('queue-integrity', [receipt.message]);
    const restored = queue(storage);
    const messages = await storage.readTranscript('queue-integrity');
    const persist = vi.fn(async () => {});
    const ids = await restored.prepareRequest(messages, persist, new AbortController().signal);
    expect(messages).toEqual([receipt.message]);
    expect(persist).not.toHaveBeenCalled();
    expect(await restored.protectedMessageIds()).toEqual(new Set([receipt.message.id]));
    expect((await restored.list())[0]?.status).toBe('queued');
    await restored.confirmRequest(ids, {
      sessionId: 'queue-integrity',
      runId: 'actual-run',
      rootRunId: 'actual-run',
      modelRequestId: 'actual-request',
      traceId: 'trace-actual',
      level: 'metadata',
    });
    expect((await restored.list())[0]).toMatchObject({
      status: 'applied',
      appliedRunId: 'actual-run',
      appliedModelRequestId: 'actual-request',
    });
    expect(await restored.protectedMessageIds()).toEqual(new Set());
  });

  it('rejects wrong-engine records and control/configuration input without overwriting state', async () => {
    const storage = createMemoryStorageAdapter();
    const inbox = queue(storage);
    await inbox.enqueue(supplement);
    const before = await storage.readAgentMetadata('user-input-queue-queue-integrity');
    await expect(queue(storage, 'pi').list()).rejects.toThrow('Invalid user input queue');
    await expect(
      inbox.enqueue({ ...supplement, clientMessageId: 'control', text: '/compact' }),
    ).rejects.toThrow('Slash controls');
    await expect(inbox.enqueue({ ...supplement, trace: {} } as EnqueueUserInput)).rejects.toThrow(
      'configuration',
    );
    await expect(
      inbox.enqueue({ ...supplement, executionPolicy: {} } as EnqueueUserInput),
    ).rejects.toThrow('configuration');
    expect(await storage.readAgentMetadata('user-input-queue-queue-integrity')).toEqual(before);
    await inbox.enqueue({
      clientMessageId: 'path',
      text: 'Please read /workspace/docs/plan.md and keep x/y.',
    });
    expect(await inbox.list()).toHaveLength(2);
  });
});
