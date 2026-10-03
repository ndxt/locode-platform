import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  type AgentTraceEvent,
  type CreateRuntimeOptions,
  type ModelAdapter,
} from '../packages/core/src/core.js';
import { createProxyModelAdapter } from '../packages/web/src/proxyModel.js';
import {
  browserAutoPermission,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
} from './browserHarness.js';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const emptyModel: ModelAdapter = { async *stream() {} };
const memoryService = {
  async loadSystemPromptBlock() {
    return undefined;
  },
};

async function fixture(
  model: ModelAdapter = emptyModel,
  options: {
    flush?: () => Promise<void> | void;
    runtime?: Partial<CreateRuntimeOptions>;
    storage?: ReturnType<typeof createMemoryStorageAdapter>;
  } = {},
) {
  const traces: AgentTraceEvent[] = [];
  const storage = options.storage ?? createMemoryStorageAdapter();
  const runtime = await createClaudeCodeAgentRuntime({
    ...options.runtime,
    adapters: {
      model,
      workspace: createMemoryWorkspaceAdapter(),
      storage,
      permissions: browserAutoPermission(),
      trace: {
        emit(event) {
          traces.push(event);
        },
        async flush() {
          await options.flush?.();
        },
      },
    },
    toolRegistry: { createTools: () => [] },
  });
  return { runtime, traces, storage };
}

function expectClosedOnce(traces: AgentTraceEvent[]) {
  expect(traces.filter((event) => event.name === 'agent.run.started')).toHaveLength(1);
  expect(
    traces.filter((event) => /^agent\.run\.(completed|failed)$/.test(event.name)),
  ).toHaveLength(1);
  expect(traces.filter((event) => event.name === 'model.turn.started')).toHaveLength(1);
  expect(
    traces.filter((event) => /^model\.turn\.(completed|failed)$/.test(event.name)),
  ).toHaveLength(1);
}

function pendingModel() {
  const entered = deferred(),
    aborted = deferred(),
    cleanup = deferred();
  let modelClosed = false;
  const model: ModelAdapter = {
    async *stream(request) {
      try {
        yield { type: 'message_start', messageId: 'pending' };
        yield { type: 'text_delta', text: 'partial ownership fixture' };
        request.signal!.addEventListener('abort', aborted.resolve, { once: true });
        if (request.signal!.aborted) aborted.resolve();
        entered.resolve();
        await aborted.promise;
        await cleanup.promise;
        throw Object.assign(new Error('fixture cancellation'), { name: 'AbortError' });
      } finally {
        modelClosed = true;
      }
    },
  };
  return { model, entered, aborted, cleanup, isClosed: () => modelClosed };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('runtime session ownership', () => {
  it('awaits an active same-ID owner and its flush before reading resumed state or replacing it', async () => {
    const m = pendingModel(),
      flush = deferred();
    let flushBlocked = false;
    const storage = createMemoryStorageAdapter();
    const read = vi.spyOn(storage, 'readTranscript');
    const f = await fixture(m.model, {
      storage,
      flush: async () => {
        if (flushBlocked) await flush.promise;
      },
    });
    const original = await f.runtime.createSession({ cwd: '/workspace', sessionId: 'same' });
    const pump = collectBrowserEvents(original.send('first'));
    await m.entered.promise;
    flushBlocked = true;
    let replaced = false;
    const replacement = f.runtime
      .createSession({ cwd: '/workspace', sessionId: 'same', resume: true })
      .then((session) => {
        replaced = true;
        return session;
      });
    await m.aborted.promise;
    await tick();
    expect(replaced).toBe(false);
    expect(read).not.toHaveBeenCalled();
    expect(m.isClosed()).toBe(false);
    m.cleanup.resolve();
    await tick();
    expect(replaced).toBe(false);
    expectClosedOnce(f.traces);
    flush.resolve();
    const resumed = await replacement;
    await pump;
    expect(resumed.id).toBe('same');
    expect(read).toHaveBeenCalledWith('same');
    const transcript = await storage.readTranscript('same');
    expect(
      transcript.some(
        (message) =>
          message.role === 'assistant' && message.content.includes('partial ownership fixture'),
      ),
    ).toBe(true);
    await expect(collectBrowserEvents(original.send('cannot use old owner'))).rejects.toThrow(
      'disposed',
    );
    await f.runtime.dispose();
  });

  it('serializes builders for the same identity without retaining multiple usable owners', async () => {
    const firstEntered = deferred(),
      releaseFirst = deferred();
    let builders = 0;
    const f = await fixture(emptyModel, {
      runtime: {
        memory: { enabled: true },
        services: {
          async createMemoryService() {
            builders++;
            if (builders === 1) {
              firstEntered.resolve();
              await releaseFirst.promise;
            }
            return memoryService;
          },
        },
      },
    });
    const first = f.runtime.createSession({ cwd: '/workspace', sessionId: 'same' });
    const second = f.runtime.createSession({ cwd: '/workspace', sessionId: 'same' });
    const third = f.runtime.createSession({ cwd: '/workspace', sessionId: 'same' });
    await firstEntered.promise;
    await tick();
    expect(builders).toBe(1);
    releaseFirst.resolve();
    const [a, b, c] = await Promise.all([first, second, third]);
    expect(builders).toBe(3);
    await expect(collectBrowserEvents(a.send('old'))).rejects.toThrow('disposed');
    await expect(collectBrowserEvents(b.send('old'))).rejects.toThrow('disposed');
    const disposed = f.runtime.dispose();
    expect(f.runtime.dispose()).toBe(disposed);
    await disposed;
    await expect(collectBrowserEvents(c.send('closed'))).rejects.toThrow('disposed');
  });

  it('keeps different-identity construction concurrent', async () => {
    const enteredA = deferred(),
      enteredB = deferred(),
      releaseA = deferred();
    const f = await fixture(emptyModel, {
      runtime: {
        memory: { enabled: true },
        services: {
          async createMemoryService(input) {
            if (input.cwd === '/a') {
              enteredA.resolve();
              await releaseA.promise;
            } else {
              enteredB.resolve();
            }
            return memoryService;
          },
        },
      },
    });
    const a = f.runtime.createSession({ cwd: '/a', sessionId: 'a' });
    await enteredA.promise;
    const b = f.runtime.createSession({ cwd: '/b', sessionId: 'b' });
    await enteredB.promise;
    expect((await b).id).toBe('b');
    releaseA.resolve();
    expect((await a).id).toBe('a');
    await f.runtime.dispose();
  });

  it('waits for an admitted builder during cached disposal and refuses to return a late session', async () => {
    const entered = deferred(),
      release = deferred();
    const f = await fixture(emptyModel, {
      runtime: {
        memory: { enabled: true },
        services: {
          async createMemoryService() {
            entered.resolve();
            await release.promise;
            return memoryService;
          },
        },
      },
    });
    const creation = f.runtime.createSession({ cwd: '/workspace', sessionId: 'late' });
    const rejected = expect(creation).rejects.toThrow('Runtime has been disposed');
    await entered.promise;
    const disposal = f.runtime.dispose();
    expect(f.runtime.dispose()).toBe(disposal);
    let complete = false;
    void disposal.then(() => {
      complete = true;
    });
    await tick();
    expect(complete).toBe(false);
    await expect(f.runtime.createSession({ cwd: '/workspace', sessionId: 'new' })).rejects.toThrow(
      'disposed',
    );
    release.resolve();
    await Promise.all([rejected, disposal]);
    expect(complete).toBe(true);
  });

  it('includes latest-session discovery admitted before runtime disposal', async () => {
    const entered = deferred(),
      release = deferred();
    const storage = createMemoryStorageAdapter();
    vi.spyOn(storage, 'getLatestSession').mockImplementation(async () => {
      entered.resolve();
      await release.promise;
      return { sessionId: 'latest', cwd: '/workspace', updatedAt: Date.now() };
    });
    const f = await fixture(emptyModel, { storage });
    const creation = f.runtime.createSession({ cwd: '/workspace', resume: true });
    const rejected = expect(creation).rejects.toThrow('disposed');
    await entered.promise;
    let disposed = false;
    const cleanup = f.runtime.dispose().then(() => {
      disposed = true;
    });
    await tick();
    expect(disposed).toBe(false);
    release.resolve();
    await Promise.all([rejected, cleanup]);
    expect(f.traces).toHaveLength(0);
  });

  it('releases a failed same-ID builder queue so the next valid request can proceed', async () => {
    let calls = 0;
    const f = await fixture(emptyModel, {
      runtime: {
        memory: { enabled: true },
        services: {
          async createMemoryService() {
            if (++calls === 1) throw new Error('fixture builder failure');
            return memoryService;
          },
        },
      },
    });
    const first = f.runtime.createSession({ cwd: '/workspace', sessionId: 'retry' });
    const second = f.runtime.createSession({ cwd: '/workspace', sessionId: 'retry' });
    await expect(first).rejects.toThrow('fixture builder failure');
    expect((await second).id).toBe('retry');
    await f.runtime.dispose();
  });

  it('awaits old cancellation when disposal races with a queued same-ID replacement', async () => {
    const m = pendingModel();
    const f = await fixture(m.model);
    const original = await f.runtime.createSession({ cwd: '/workspace', sessionId: 'race' });
    const pump = collectBrowserEvents(original.send('mock'));
    await m.entered.promise;
    const replacement = f.runtime.createSession({
      cwd: '/workspace',
      sessionId: 'race',
      resume: true,
    });
    const rejected = expect(replacement).rejects.toThrow('disposed');
    await m.aborted.promise;
    const disposing = f.runtime.dispose();
    expect(f.runtime.dispose()).toBe(disposing);
    let closed = false;
    void disposing.then(() => {
      closed = true;
    });
    await tick();
    expect(closed).toBe(false);
    m.cleanup.resolve();
    await Promise.all([pump, disposing, rejected]);
    expect(m.isClosed()).toBe(true);
    expectClosedOnce(f.traces);
  });

  it('attempts every owned cleanup and retains a disposal error instead of reporting success', async () => {
    const f = await fixture();
    const a = await f.runtime.createSession({ cwd: '/workspace', sessionId: 'a' });
    const b = await f.runtime.createSession({ cwd: '/workspace', sessionId: 'b' });
    const error = new Error('fixture cleanup failure');
    vi.spyOn(a, 'dispose').mockRejectedValue(error);
    const bDispose = vi.spyOn(b, 'dispose');
    const disposal = f.runtime.dispose();
    expect(f.runtime.dispose()).toBe(disposal);
    await expect(disposal).rejects.toBe(error);
    expect(bDispose).toHaveBeenCalledTimes(1);
    await expect(collectBrowserEvents(b.send('closed'))).rejects.toThrow('disposed');
  });
});

function proxyFetchFixture() {
  const entered = deferred();
  let aborted = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      let controller!: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({
        start(value) {
          controller = value;
          controller.enqueue(
            new TextEncoder().encode(
              `${JSON.stringify({ type: 'message_start', messageId: 'mock' })}\n${JSON.stringify({ type: 'text_delta', text: 'partial' })}\n`,
            ),
          );
        },
      });
      init.signal!.addEventListener(
        'abort',
        () => {
          aborted++;
          try {
            controller.error(Object.assign(new Error('mock fetch abort'), { name: 'AbortError' }));
          } catch {
            /* stream already closed */
          }
        },
        { once: true },
      );
      entered.resolve();
      return new Response(body, {
        status: 200,
        headers: { 'content-type': 'application/x-ndjson' },
      });
    }),
  );
  return { entered, aborted: () => aborted };
}

describe('actual proxy adapter ownership regression', () => {
  it('closes upper scopes when the UI consumer throws after a text delta', async () => {
    const fetch = proxyFetchFixture();
    const f = await fixture(createProxyModelAdapter({ endpoint: 'mock://no-http' }));
    const session = await f.runtime.createSession({ cwd: '/workspace', sessionId: 'consumer' });
    await expect(
      (async () => {
        for await (const event of session.send('fixture')) {
          if (event.type === 'assistant_text_delta') throw new Error('mock UI consumer exception');
        }
      })(),
    ).rejects.toThrow('mock UI consumer exception');
    await f.runtime.dispose();
    expect(fetch.aborted()).toBe(1);
    expectClosedOnce(f.traces);
  });

  it('closes the active reader and both upper scopes before the host may close its trace sink', async () => {
    const fetch = proxyFetchFixture();
    const f = await fixture(createProxyModelAdapter({ endpoint: 'mock://no-http' }));
    const original = await f.runtime.createSession({ cwd: '/workspace', sessionId: 'proxy-same' });
    const pump = collectBrowserEvents(original.send('fixture'));
    await fetch.entered.promise;
    const replacement = await f.runtime.createSession({
      cwd: '/workspace',
      sessionId: 'proxy-same',
      resume: true,
    });
    await pump;
    expect(fetch.aborted()).toBe(1);
    expectClosedOnce(f.traces);
    await f.runtime.dispose();
    await expect(collectBrowserEvents(replacement.send('closed'))).rejects.toThrow('disposed');
  });
});
