import { describe, expect, it } from 'vitest';
import {
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  type AgentTraceEvent,
  type ModelAdapter,
  type RuntimeTool,
} from '../packages/core/src/core.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
} from './browserHarness.js';
import { createTestContainer } from './helpers.js';
import { createAgentTraceContext } from '../packages/core/src/protocol/trace.js';
import { executeToolCall } from '../packages/core/src/vendor/claude-code-core/toolExecution.js';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function fixture(
  model: ModelAdapter,
  options: {
    adapters?: Partial<Parameters<typeof createClaudeCodeAgentRuntime>[0]['adapters']>;
    tools?: RuntimeTool[];
    flush?: () => Promise<void> | void;
  } = {},
) {
  const traces: AgentTraceEvent[] = [];
  const workspace = options.adapters?.workspace ?? createMemoryWorkspaceAdapter();
  const storage = options.adapters?.storage ?? createMemoryStorageAdapter();
  const runtime = await createClaudeCodeAgentRuntime({
    adapters: {
      model,
      workspace,
      storage,
      permissions: browserAutoPermission(),
      ...options.adapters,
      trace: {
        emit(event) {
          traces.push(event);
        },
        async flush() {
          await options.flush?.();
        },
      },
    },
    ...(options.tools ? { toolRegistry: { createTools: () => options.tools! } } : {}),
  });
  const session = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'lifecycle-test',
  });
  return { runtime, session, traces, workspace, storage };
}

function expectTerminalsOnce(traces: AgentTraceEvent[], runCount = 1) {
  expect(traces.filter((event) => event.name === 'agent.run.started')).toHaveLength(runCount);
  expect(
    traces.filter((event) => /^agent\.run\.(completed|failed|aborted)$/.test(event.name)),
  ).toHaveLength(runCount);
  for (const start of traces.filter((event) => event.name === 'model.turn.started')) {
    expect(
      traces.filter(
        (event) =>
          /^model\.turn\.(completed|failed)$/.test(event.name) &&
          event.context.modelRequestId === start.context.modelRequestId,
      ),
    ).toHaveLength(1);
  }
}

describe('runtime stream lifecycle', () => {
  it('waits for active model unwind and trace flush, including concurrent dispose calls', async () => {
    const entered = deferred(),
      aborted = deferred(),
      cleanup = deferred(),
      flush = deferred();
    let cleanupDone = false,
      flushStarted = false,
      modelCalls = 0;
    const model: ModelAdapter = {
      async *stream(request) {
        modelCalls++;
        yield { type: 'message_start', messageId: 'pending-model' };
        yield { type: 'text_delta', text: 'partial answer' };
        request.signal!.addEventListener('abort', () => aborted.resolve(), { once: true });
        entered.resolve();
        await aborted.promise;
        await cleanup.promise;
        cleanupDone = true;
        throw Object.assign(new Error('model canceled'), { name: 'AbortError' });
      },
    };
    const f = await fixture(model, {
      flush: async () => {
        flushStarted = true;
        await flush.promise;
      },
    });
    const pump = collectBrowserEvents(f.session.send('mock request'));
    await entered.promise;
    const disposing = f.session.dispose();
    expect(f.session.dispose()).toBe(disposing);
    let disposed = false;
    void disposing.then(() => {
      disposed = true;
    });
    await aborted.promise;
    await tick();
    expect(disposed).toBe(false);
    expect(cleanupDone).toBe(false);
    cleanup.resolve();
    await tick();
    expect(flushStarted).toBe(true);
    expect(disposed).toBe(false);
    expectTerminalsOnce(f.traces);
    flush.resolve();
    await Promise.all([pump, disposing]);
    expect(cleanupDone).toBe(true);
    expect(modelCalls).toBe(1);
    expectTerminalsOnce(f.traces);
    await f.runtime.dispose();
  });

  it('closes a send paused at session_init without starting a run or model', async () => {
    let modelCalls = 0;
    const f = await fixture({
      async *stream() {
        modelCalls++;
      },
    });
    const stream = f.session.send('mock request')[Symbol.asyncIterator]();
    expect((await stream.next()).value.type).toBe('session_init');
    await f.session.dispose();
    expect((await stream.next()).done).toBe(true);
    expect(modelCalls).toBe(0);
    expectTerminalsOnce(f.traces, 0);
    await f.runtime.dispose();
  });

  it('closes nested model and run scopes when the consumer returns at context_usage', async () => {
    let modelCalls = 0;
    const f = await fixture({
      async *stream() {
        modelCalls++;
      },
    });
    const stream = f.session.send('mock request')[Symbol.asyncIterator]();
    while ((await stream.next()).value.type !== 'context_usage') {
      /* consume setup */
    }
    await stream.return?.();
    expect(modelCalls).toBe(0);
    expectTerminalsOnce(f.traces);
    const closed = f.traces.filter((event) =>
      ['model.turn.failed', 'agent.run.failed'].includes(event.name),
    );
    expect(closed).toHaveLength(2);
    expect(closed.every((event) => !Object.hasOwn(event.data ?? {}, 'usage'))).toBe(true);
    await f.runtime.dispose();
  });

  it('closes provider iteration and does not dispatch residual tools after partial text', async () => {
    let providerClosed = false,
      hostCalls = 0;
    const tool: RuntimeTool = {
      name: 'NeverRun',
      description: 'Test tool',
      inputSchema: { type: 'object' },
      async *execute() {
        hostCalls++;
        return { content: 'unexpected' };
      },
    };
    const f = await fixture(
      {
        async *stream() {
          try {
            yield { type: 'message_start', messageId: 'partial' };
            yield { type: 'text_delta', text: 'partial answer' };
            yield {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'never',
              name: 'NeverRun',
              inputDelta: '{}',
            };
            yield { type: 'message_stop', stopReason: 'tool_calls' };
          } finally {
            providerClosed = true;
          }
        },
      },
      { tools: [tool] },
    );
    const stream = f.session.send('mock request')[Symbol.asyncIterator]();
    while ((await stream.next()).value.type !== 'assistant_text_delta') {
      /* consume setup */
    }
    await stream.return?.();
    expect(providerClosed).toBe(true);
    expect(hostCalls).toBe(0);
    expectTerminalsOnce(f.traces);
    await f.runtime.dispose();
  });

  it('emits one failed run if preparation fails before the main model loop', async () => {
    const memory = createMemoryStorageAdapter();
    let modelCalls = 0;
    const f = await fixture(
      {
        async *stream() {
          modelCalls++;
        },
      },
      {
        adapters: {
          storage: {
            ...memory,
            async writeTranscript() {
              throw new Error('storage unavailable');
            },
          },
        },
      },
    );
    await expect(collectBrowserEvents(f.session.send('mock request'))).rejects.toThrow(
      'storage unavailable',
    );
    expect(modelCalls).toBe(0);
    expectTerminalsOnce(f.traces);
    await f.runtime.dispose();
  });

  it('preserves the normal command terminal without starting a model', async () => {
    let modelCalls = 0;
    const f = await fixture({
      async *stream() {
        modelCalls++;
      },
    });
    const events = await collectBrowserEvents(f.session.send('/plan'));
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: false, stopReason: 'command' });
    expect(modelCalls).toBe(0);
    expectTerminalsOnce(f.traces);
    await f.runtime.dispose();
  });

  it('preserves real normal usage and avoids a second terminal during later disposal', async () => {
    const usage = { input_tokens: 7, output_tokens: 3 };
    const f = await fixture({
      stream: () =>
        browserStreamEvents([
          { type: 'message_start', messageId: 'normal' },
          { type: 'text_delta', text: 'done' },
          { type: 'message_stop', stopReason: 'stop', usage },
        ]),
    });
    await collectBrowserEvents(f.session.send('mock request'));
    await f.session.dispose();
    await f.runtime.dispose();
    expectTerminalsOnce(f.traces);
    expect(f.traces.find((event) => event.name === 'model.turn.completed')?.data?.usage).toEqual(
      usage,
    );
    expect(f.traces.find((event) => event.name === 'agent.run.completed')?.data?.usage).toEqual({
      ...usage,
      inputTokens: 7,
      outputTokens: 3,
      totalTokens: 10,
    });
  });

  it('preserves one model and run terminal for a normal provider error', async () => {
    const f = await fixture({
      async *stream() {
        throw new Error('provider failed');
      },
    });
    const events = await collectBrowserEvents(f.session.send('mock request'));
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: true });
    await f.runtime.dispose();
    expectTerminalsOnce(f.traces);
    expect(f.traces.filter((event) => event.name === 'model.turn.failed')).toHaveLength(1);
  });

  it('cancels permission waiting without executing the proposed write', async () => {
    const f = await fixture(
      {
        stream: () =>
          browserStreamEvents([
            { type: 'message_start', messageId: 'write' },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'write',
              name: 'Write',
              inputDelta: '{"file_path":"new.txt","content":"must not write"}',
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]),
      },
      {
        adapters: {
          permissions: {
            async decide() {
              return { behavior: 'ask' };
            },
          },
        },
      },
    );
    const stream = f.session.send('mock request')[Symbol.asyncIterator]();
    while ((await stream.next()).value.type !== 'permission_request') {
      /* consume setup */
    }
    await f.session.dispose();
    expect((await f.workspace.stat('/workspace/new.txt')).exists).toBe(false);
    expectTerminalsOnce(f.traces);
    await f.runtime.dispose();
  });

  it('waits for an already pending host write instead of inventing cancellation or replaying it', async () => {
    const entered = deferred(),
      settle = deferred();
    const workspace = createMemoryWorkspaceAdapter();
    const write = workspace.writeTextAtomic.bind(workspace);
    let writes = 0,
      modelCalls = 0;
    workspace.writeTextAtomic = async (...args) => {
      writes++;
      entered.resolve();
      await settle.promise;
      return write(...args);
    };
    const f = await fixture(
      {
        stream() {
          modelCalls++;
          return browserStreamEvents([
            { type: 'message_start', messageId: 'write' },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'write',
              name: 'Write',
              inputDelta: '{"file_path":"saved.txt","content":"known after settle"}',
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]);
        },
      },
      { adapters: { workspace } },
    );
    const pump = collectBrowserEvents(f.session.send('mock request'));
    await entered.promise;
    let disposed = false;
    const disposing = f.session.dispose().then(() => {
      disposed = true;
    });
    await tick();
    expect(disposed).toBe(false);
    expect(f.traces.some((event) => event.name === 'workspace.writer.released')).toBe(false);
    expect(f.traces.some((event) => event.name === 'agent.run.failed')).toBe(false);
    settle.resolve();
    await Promise.all([pump, disposing]);
    expect(writes).toBe(1);
    expect(modelCalls).toBe(1);
    expect((await workspace.readTextWithMetadata('/workspace/saved.txt')).content).toBe(
      'known after settle',
    );
    expectTerminalsOnce(f.traces);
    await f.runtime.dispose();
  });

  it('waits for all parallel host iterators before disposal completes', async () => {
    const bothEntered = deferred(),
      first = deferred(),
      second = deferred();
    let entered = 0,
      settled = 0;
    const tool: RuntimeTool = {
      // Agent calls are the runtime's supported parallel tool group.
      name: 'Agent',
      description: 'Isolated deferred host read',
      inputSchema: { type: 'object' },
      async *execute(input) {
        if (++entered === 2) bothEntered.resolve();
        await ((input as { index: number }).index === 1 ? first.promise : second.promise);
        settled++;
        return { content: 'known read result' };
      },
    };
    const f = await fixture(
      {
        stream: () =>
          browserStreamEvents([
            { type: 'message_start', messageId: 'parallel' },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'one',
              name: 'Agent',
              inputDelta: '{"index":1}',
            },
            {
              type: 'tool_use_delta',
              index: 1,
              toolUseId: 'two',
              name: 'Agent',
              inputDelta: '{"index":2}',
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]),
      },
      { tools: [tool] },
    );
    const pump = collectBrowserEvents(f.session.send('mock request'));
    await bothEntered.promise;
    let disposed = false;
    const disposing = f.session.dispose().then(() => {
      disposed = true;
    });
    first.resolve();
    await tick();
    expect(settled).toBe(1);
    expect(disposed).toBe(false);
    second.resolve();
    await Promise.all([pump, disposing]);
    expect(settled).toBe(2);
    expectTerminalsOnce(f.traces);
    await f.runtime.dispose();
  });

  it.each([false, true])(
    'records a known tool outcome before presentation, isError=%s',
    async (isError) => {
      const tool: RuntimeTool = {
        name: 'KnownWrite',
        description: 'Isolated known operation',
        inputSchema: { type: 'object' },
        effects: { workspace: 'write' },
        async *execute() {
          return { content: 'known result', isError };
        },
      };
      const f = await fixture(
        {
          stream: () =>
            browserStreamEvents([
              { type: 'message_start', messageId: 'known' },
              {
                type: 'tool_use_delta',
                index: 0,
                toolUseId: 'known',
                name: 'KnownWrite',
                inputDelta: '{}',
              },
              { type: 'message_stop', stopReason: 'tool_calls' },
            ]),
        },
        { tools: [tool] },
      );
      const stream = f.session.send('mock request')[Symbol.asyncIterator]();
      while ((await stream.next()).value.type !== 'tool_result') {
        /* consume setup */
      }
      const terminalName = isError ? 'tool.execution.failed' : 'tool.execution.completed';
      expect(f.traces.filter((event) => event.name === terminalName)).toHaveLength(1);
      const writerReleased = f.traces.findIndex(
        (event) => event.name === 'workspace.writer.released',
      );
      const toolClosed = f.traces.findIndex((event) => event.name === terminalName);
      expect(writerReleased).toBeGreaterThanOrEqual(0);
      expect(toolClosed).toBeGreaterThan(writerReleased);
      await stream.return?.();
      await f.runtime.dispose();
      expect(f.traces.filter((event) => event.name === terminalName)).toHaveLength(1);
      expectTerminalsOnce(f.traces);
    },
  );

  it('records an unavailable tool before its result without claiming it executed', async () => {
    const traces: AgentTraceEvent[] = [];
    const container = createTestContainer({ cwd: '/workspace' });
    container.adapters.workspace = createMemoryWorkspaceAdapter();
    container.adapters.trace = {
      emit(event) {
        traces.push(event);
      },
    };
    const stream = executeToolCall({
      toolCall: { id: 'missing', name: 'MissingTool', input: {} },
      tools: [],
      verificationTools: [],
      container,
      runSubagent: async function* () {
        return '';
      },
      trace: createAgentTraceContext({ traceId: 'missing-tool', runId: 'missing-tool' }),
    });
    expect((await stream.next()).value).toMatchObject({ type: 'tool_use_start' });
    expect((await stream.next()).value).toMatchObject({ type: 'tool_result', isError: true });
    expect(traces.find((event) => event.name === 'tool.execution.failed')?.data).toMatchObject({
      reason: 'unavailable',
      executed: false,
    });
    await stream.return(undefined as never);
    expect(traces.filter((event) => event.name === 'tool.execution.failed')).toHaveLength(1);
    expect(traces.some((event) => event.name === 'workspace.writer.acquired')).toBe(false);
  });

  it('awaits paused inner-tool cleanup before releasing its writer and leaves unknown outcome unknown', async () => {
    const cleanupEntered = deferred(),
      cleanupSettled = deferred();
    let cleaned = false,
      nextAction = 0;
    const tool: RuntimeTool = {
      name: 'PausedTool',
      description: 'Isolated paused streaming tool',
      inputSchema: { type: 'object' },
      effects: { workspace: 'write' },
      async *execute(_input, context) {
        try {
          yield {
            type: 'tool_progress',
            toolUseId: context.toolUseId,
            progress: 'pending outcome',
          };
          nextAction++;
          return { content: 'must not resume this action' };
        } finally {
          cleanupEntered.resolve();
          await cleanupSettled.promise;
          cleaned = true;
        }
      },
    };
    const f = await fixture(
      {
        stream: () =>
          browserStreamEvents([
            { type: 'message_start', messageId: 'paused-tool' },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'paused-tool',
              name: 'PausedTool',
              inputDelta: '{}',
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]),
      },
      { tools: [tool] },
    );
    const stream = f.session.send('mock request')[Symbol.asyncIterator]();
    while ((await stream.next()).value.type !== 'tool_progress') {
      /* consume setup */
    }
    let disposed = false;
    const disposing = f.session.dispose().then(() => {
      disposed = true;
    });
    await cleanupEntered.promise;
    await tick();
    expect(disposed).toBe(false);
    expect(f.traces.some((event) => event.name === 'workspace.writer.released')).toBe(false);
    expect(f.traces.some((event) => event.name === 'agent.run.failed')).toBe(false);
    cleanupSettled.resolve();
    await disposing;
    expect(cleaned).toBe(true);
    expect(nextAction).toBe(0);
    expect(f.traces.filter((event) => event.name === 'workspace.writer.released')).toHaveLength(1);
    expect(f.traces.some((event) => /^tool\.execution\.(failed|completed)$/.test(event.name))).toBe(
      false,
    );
    expectTerminalsOnce(f.traces);
    await f.runtime.dispose();
  });
});
