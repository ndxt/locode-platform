import { describe, expect, it, vi } from 'vitest';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { createClaudeCodeAgentRuntime } from '../packages/node/src/index.js';
import type { ModelStreamEvent } from '../packages/core/src/adapters/types.js';
import type { AgentTraceEvent } from '../packages/core/src/protocol/trace.js';
import {
  MODEL_PROVIDER_FAILED_CODE,
  MODEL_STREAM_INCOMPLETE_CODE,
  createModelStreamDiagnostics,
  createStructuredModelError,
} from '../packages/core/src/adapters/modelErrors.js';
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js';
import { createMemoryStorageAdapter } from '../packages/node/src/adapters/storage.js';
import {
  autoPermission,
  collect,
  createTempWorkspace,
  ScriptedModel,
  streamEvents,
} from './helpers.js';

function todoToolCallEvents(turn: number): ModelStreamEvent[] {
  return [
    { type: 'message_start', messageId: `todo_${turn}` },
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: `todo_${turn}`,
      name: 'TodoWrite',
      inputDelta: JSON.stringify({
        todos: [{ content: `turn ${turn}`, status: 'in_progress' }],
      }),
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ];
}

function deferred<T = void>(): {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
} {
  let settled = false;
  let resolvePromise!: (value: T) => void;
  let rejectPromise!: (error: unknown) => void;
  const promise = new Promise<T>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });
  return {
    promise,
    resolve(value: T) {
      if (settled) return;
      settled = true;
      resolvePromise(value);
    },
    reject(error: unknown) {
      if (settled) return;
      settled = true;
      rejectPromise(error);
    },
  };
}

async function waitFor(predicate: () => boolean, message: string, timeoutMs = 500): Promise<void> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(message);
}

function waitForAbort(signal: AbortSignal | undefined, label: string): Promise<never> {
  if (signal?.aborted) return Promise.reject(new Error(`aborted ${label}`));
  return new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => reject(new Error(`aborted ${label}`)), { once: true });
  });
}

describe('ClaudeCodeAgentRuntime', () => {
  it('persists an incomplete partial assistant, drops residual tools, and emits correlated trace events', async () => {
    const workspace = await createTempWorkspace();
    try {
      const diagnostics = createModelStreamDiagnostics('model_local_1', {
        transportEnd: 'eof',
        protocolOutcome: 'missing_terminal',
        frameCount: 3,
      });
      const incomplete = createStructuredModelError({
        code: MODEL_STREAM_INCOMPLETE_CODE,
        message: 'local model disconnected',
        source: 'protocol',
        retryable: true,
        diagnostics,
      });
      const model = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'partial_message' },
          { type: 'text_delta', text: 'half answer' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'residual_tool',
            name: 'Read',
            inputDelta: '{"file_path":"secret.txt"',
          },
          { type: 'error', error: incomplete, diagnostics },
        ]),
      );
      const traces: AgentTraceEvent[] = [];
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage: createMemoryStorageAdapter(),
          trace: { emit: (event) => traces.push(event) },
        },
      });
      const session = await runtime.createSession({
        cwd: workspace.cwd,
        sessionId: 'trace_session',
      });
      const events = await collect(
        session.send({
          text: 'ask local model',
          trace: {
            traceId: 'trace_test',
            runId: 'run_test',
            rootRunId: 'run_test',
            level: 'detailed',
          },
        }),
      );

      expect(events.some((event) => event.type === 'tool_use_start')).toBe(false);
      expect(events.find((event) => event.type === 'runtime_error')).toMatchObject({
        type: 'runtime_error',
        code: MODEL_STREAM_INCOMPLETE_CODE,
        traceId: 'trace_test',
        runId: 'run_test',
        modelRequestId: expect.any(String),
      });
      expect(events.at(-1)).toMatchObject({
        type: 'result',
        text: 'half answer',
        isError: true,
        stopReason: 'incomplete',
        traceId: 'trace_test',
        runId: 'run_test',
      });
      const messages = await session.getMessages();
      expect(messages.at(-1)).toMatchObject({
        id: 'partial_message',
        role: 'assistant',
        content: 'half answer',
        toolCalls: [],
        metadata: {
          incomplete: true,
          errorCode: MODEL_STREAM_INCOMPLETE_CODE,
          traceId: 'trace_test',
          runId: 'run_test',
          droppedToolCallsDueToIncompleteStream: 1,
        },
      });
      expect(traces.map((event) => event.name)).toEqual(
        expect.arrayContaining([
          'agent.run.started',
          'agent.turn.started',
          'model.turn.started',
          'model.turn.failed',
          'session.checkpoint.incomplete_assistant',
          'agent.run.failed',
        ]),
      );
      expect(model.requests[0]?.trace).toMatchObject({
        traceId: 'trace_test',
        runId: 'run_test',
        modelRequestId: expect.any(String),
      });
      const runStarted = traces.find((event) => event.name === 'agent.run.started');
      const turnStarted = traces.find((event) => event.name === 'agent.turn.started');
      const modelStarted = traces.find((event) => event.name === 'model.turn.started');
      const checkpointStarted = traces.find(
        (event) =>
          event.name === 'session.checkpoint.started' &&
          event.context.parentSpanId === modelStarted?.context.spanId,
      );
      expect(turnStarted?.context.parentSpanId).toBe(runStarted?.context.spanId);
      expect(modelStarted?.context.parentSpanId).toBe(turnStarted?.context.spanId);
      expect(checkpointStarted).toBeDefined();
      expect(
        traces.every(
          (event) => !event.context.spanId || event.context.spanId !== event.context.parentSpanId,
        ),
      ).toBe(true);
    } finally {
      await workspace.cleanup();
    }
  });

  it('checkpoints partial assistant text when the provider fails after streaming output', async () => {
    const workspace = await createTempWorkspace();
    try {
      const diagnostics = createModelStreamDiagnostics('model_network_1', {
        transportEnd: 'network_error',
        protocolOutcome: 'provider_failed',
        frameCount: 2,
      });
      const providerFailure = createStructuredModelError({
        code: MODEL_PROVIDER_FAILED_CODE,
        message: 'local provider connection reset',
        source: 'transport',
        retryable: true,
        diagnostics,
      });
      const model = new ScriptedModel(async () =>
        (async function* () {
          yield { type: 'message_start', messageId: 'network_partial' } as ModelStreamEvent;
          yield { type: 'text_delta', text: 'recoverable partial text' } as ModelStreamEvent;
          yield {
            type: 'error',
            error: providerFailure,
            diagnostics,
          } as ModelStreamEvent;
        })(),
      );
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage: createMemoryStorageAdapter(),
        },
      });
      const session = await runtime.createSession({
        cwd: workspace.cwd,
        sessionId: 'network_partial_session',
      });

      const events = await collect(session.send({ text: 'stream then fail' }));

      expect(events.at(-1)).toMatchObject({
        type: 'result',
        text: 'recoverable partial text',
        isError: true,
        stopReason: 'error',
      });
      expect((await session.getMessages()).at(-1)).toMatchObject({
        id: 'network_partial',
        role: 'assistant',
        content: 'recoverable partial text',
        toolCalls: [],
        metadata: {
          incomplete: false,
          partialResponseStatus: 'error',
          errorCode: MODEL_PROVIDER_FAILED_CODE,
          modelStreamDiagnostics: {
            transportEnd: 'network_error',
            protocolOutcome: 'provider_failed',
          },
        },
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('creates a session, streams tool events, and keeps multi-turn history', async () => {
    const workspace = await createTempWorkspace({ 'note.txt': 'alpha\nbeta\n' });
    try {
      const model = new ScriptedModel(async (request) => {
        const hasToolResult = request.messages.some((message) => message.role === 'tool');
        if (hasToolResult) {
          return streamEvents([
            { type: 'message_start', messageId: 'msg_final' },
            { type: 'text_delta', text: 'Read complete.' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'msg_tool' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'tool_read',
            name: 'Read',
            inputDelta: '{"file_',
          },
          {
            type: 'tool_use_delta',
            index: 0,
            inputDelta: 'path":"note.txt","offset":2,"limit":1}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage: createMemoryStorageAdapter(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd, sessionId: 's1' });
      const events = await collect(session.send('read note'));

      expect(events[0]?.type).toBe('session_init');
      expect(events[0]).toMatchObject({
        type: 'session_init',
        tools: expect.arrayContaining(['Read', 'Write', 'CreateDirectory', 'Delete', 'Move']),
      });
      expect(
        events.some((event) => event.type === 'tool_use_start' && event.toolName === 'Read'),
      ).toBe(true);
      expect(events.some((event) => event.type === 'file_read')).toBe(true);
      expect(
        events.some(
          (event) => event.type === 'assistant_text_delta' && event.text === 'Read complete.',
        ),
      ).toBe(true);
      expect(events.at(-1)).toMatchObject({
        type: 'result',
        text: 'Read complete.',
        isError: false,
      });
      expect(events.at(-1)).toMatchObject({ type: 'result', durationMs: expect.any(Number) });

      const messages = await session.getMessages();
      expect(messages.map((message) => message.role)).toEqual([
        'user',
        'assistant',
        'tool',
        'assistant',
      ]);
      expect(model.requests).toHaveLength(2);
      expect(model.requests[0]?.system).toContain('For Chinese user input, think in Chinese.');
    } finally {
      await workspace.cleanup();
    }
  });

  it('can disable subagents for a runtime', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'subagents_disabled' },
          { type: 'text_delta', text: 'subagents disabled' },
          { type: 'message_stop', stopReason: 'stop' },
        ]),
      );
      const runtime = await createClaudeCodeAgentRuntime({
        subagents: { enabled: false },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage: createMemoryStorageAdapter(),
          agents: {
            async listAgents() {
              throw new Error('disabled subagents must not load agent definitions');
            },
          },
        },
      });

      await expect(runtime.listAgents(workspace.cwd)).resolves.toEqual([]);
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('hello'));
      const initEvent = events[0];
      const firstRequest = model.requests[0];

      if (initEvent?.type !== 'session_init') throw new Error('missing session_init');
      if (!firstRequest) throw new Error('missing model request');
      expect(initEvent.agents).toEqual([]);
      expect(initEvent.tools).not.toContain('Agent');
      expect(firstRequest.tools.map((tool) => tool.name)).not.toContain('Agent');
      expect(firstRequest.system).toContain('Subagents are disabled for this session.');
      expect(firstRequest.system).not.toContain('Parallel Agent calls are useful');
      expect(events.at(-1)).toMatchObject({
        type: 'result',
        text: 'subagents disabled',
        isError: false,
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('uses an 80 turn default so longer sequential tool loops can complete', async () => {
    const workspace = await createTempWorkspace();
    try {
      let toolTurns = 0;
      const model = new ScriptedModel(async () => {
        if (toolTurns < 21) {
          toolTurns += 1;
          return streamEvents(todoToolCallEvents(toolTurns));
        }
        return streamEvents([
          { type: 'message_start', messageId: 'done_after_default_turns' },
          { type: 'text_delta', text: 'completed after tools' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('run many steps'));

      expect(model.requests).toHaveLength(22);
      expect(
        events.filter((event) => event.type === 'tool_use_start' && event.toolName === 'TodoWrite'),
      ).toHaveLength(21);
      expect(
        events.some(
          (event) =>
            event.type === 'runtime_error' && event.message.includes('Maximum agent turns reached'),
        ),
      ).toBe(false);
      expect(events.at(-1)).toMatchObject({
        type: 'result',
        text: 'completed after tools',
        isError: false,
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('honors an explicit runtime maxTurns override', async () => {
    const workspace = await createTempWorkspace();
    try {
      let toolTurns = 0;
      const model = new ScriptedModel(async () => {
        toolTurns += 1;
        return streamEvents(todoToolCallEvents(toolTurns));
      });
      const runtime = await createClaudeCodeAgentRuntime({
        maxTurns: 2,
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = [];
      for await (const event of session.send('stop at runtime limit')) {
        events.push(event);
        if (event.type === 'permission_request')
          await session.resolvePermission(event.requestId, { behavior: 'deny' });
      }

      expect(model.requests).toHaveLength(2);
      expect(
        events.some(
          (event) =>
            event.type === 'runtime_error' && event.message === 'Maximum agent turns reached (2).',
        ),
      ).toBe(true);
      expect(events.at(-1)).toMatchObject({
        type: 'result',
        text: '',
        isError: true,
        stopReason: 'max_turns',
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('lets session maxTurns override the runtime default', async () => {
    const workspace = await createTempWorkspace();
    try {
      let toolTurns = 0;
      const model = new ScriptedModel(async () => {
        toolTurns += 1;
        return streamEvents(todoToolCallEvents(toolTurns));
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd, maxTurns: 3 });
      const events = [];
      for await (const event of session.send('stop at session limit')) {
        events.push(event);
        if (event.type === 'permission_request')
          await session.resolvePermission(event.requestId, { behavior: 'deny' });
      }

      expect(model.requests).toHaveLength(3);
      expect(
        events.some(
          (event) =>
            event.type === 'runtime_error' && event.message === 'Maximum agent turns reached (3).',
        ),
      ).toBe(true);
      expect(events.at(-1)).toMatchObject({
        type: 'result',
        text: '',
        isError: true,
        stopReason: 'max_turns',
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('emits context usage in observe mode without changing model input', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'ok' },
          { type: 'message_stop', stopReason: 'stop' },
        ]),
      );
      model.countTokens = async () => 950;
      const runtime = await createClaudeCodeAgentRuntime({
        context: { maxInputTokens: 1000, warnAt: 900, compactAt: 980, mode: 'observe' },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('hello'));
      const usage = events.find((event) => event.type === 'context_usage');

      expect(usage).toMatchObject({
        type: 'context_usage',
        status: 'warning',
        mode: 'observe',
        inputTokensEstimate: 950,
      });
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'ok', isError: false });
      expect(model.requests).toHaveLength(1);
    } finally {
      await workspace.cleanup();
    }
  });

  it('does not persist assistant messages without visible content or tool calls', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'reasoning_only' },
          { type: 'thinking_delta', text: 'internal reasoning' },
          { type: 'message_stop', stopReason: 'stop', reasoning: 'internal reasoning' },
        ]),
      );
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage: createMemoryStorageAdapter(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('think only'));

      expect(events.some((event) => event.type === 'thinking_delta')).toBe(true);
      expect(events.some((event) => event.type === 'assistant_message')).toBe(false);
      expect(events.at(-1)).toMatchObject({ type: 'result', text: '', isError: false });

      const messages = await session.getMessages();
      expect(messages.map((message) => message.role)).toEqual(['user']);
    } finally {
      await workspace.cleanup();
    }
  });

  it('manually compacts older messages and can continue the session', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'continued' },
          { type: 'message_stop', stopReason: 'stop' },
        ]),
      );
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      await collect(session.send('first requirement '.repeat(300)));
      await collect(session.send('second requirement '.repeat(300)));
      await collect(session.send('current requirement '.repeat(300)));

      const event = await session.compact({ keepLastMessages: 2 });
      expect(event).toMatchObject({ type: 'compact_boundary' });
      const messages = await session.getMessages();
      expect(messages[0]?.metadata).toMatchObject({ runtime: 'compact_summary' });
      expect(messages.length).toBeLessThan(6);

      await collect(session.send('after compact'));
      expect(model.requests.at(-1)?.messages[0]?.metadata).toMatchObject({
        runtime: 'compact_summary',
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('auto-compacts when context budget mode is compact', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'ok' },
          { type: 'message_stop', stopReason: 'stop' },
        ]),
      );
      model.countTokens = async (request) =>
        request.text.includes('[Conversation compacted:') ? 100 : 950;
      const storage = createMemoryStorageAdapter();
      await storage.writeTranscript?.(
        'auto_compact_session',
        Array.from({ length: 20 }, (_, index) => ({
          id: `m${index}`,
          role: index % 2 === 0 ? 'user' : 'assistant',
          content: `old message ${index}`,
        })),
        { cwd: workspace.cwd },
      );
      const runtime = await createClaudeCodeAgentRuntime({
        context: {
          maxInputTokens: 1000,
          compactAt: 900,
          mode: 'compact',
          compact: { keepLastMessages: 4 },
        },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage,
        },
      });
      const session = await runtime.createSession({
        cwd: workspace.cwd,
        sessionId: 'auto_compact_session',
        resume: true,
      });
      const events = await collect(session.send('new'));

      expect(events.some((event) => event.type === 'compact_boundary')).toBe(true);
      expect(events.find((event) => event.type === 'context_usage')).toMatchObject({
        status: 'ok',
        compacted: true,
      });
      const mainRequest = model.requests.find(
        (request) => request.metadata?.querySource !== 'compact_summary',
      );
      expect(
        model.requests.some((request) => request.metadata?.querySource === 'compact_summary'),
      ).toBe(true);
      expect(mainRequest?.messages[0]?.metadata).toMatchObject({
        runtime: 'compact_summary',
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('uses model-first compact summaries and can fall back to local summaries', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.metadata?.querySource === 'compact_summary') {
          return streamEvents([
            { type: 'message_start', messageId: 'summary' },
            { type: 'text_delta', text: 'AI compact summary with decisions.' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'ok' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      await collect(session.send('first requirement '.repeat(300)));
      await collect(session.send('second requirement '.repeat(300)));
      await collect(session.send('current requirement '.repeat(300)));

      await session.compact({ keepLastMessages: 2 });
      const messages = await session.getMessages();

      expect(messages[0]?.content).toContain('AI compact summary with decisions.');
      expect(messages[0]?.metadata).toMatchObject({
        runtime: 'compact_summary',
        summarySource: 'model',
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('falls back to local compact summaries when model summarization fails', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.metadata?.querySource === 'compact_summary') {
          return streamEvents([{ type: 'error', error: new Error('summary failed') }]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'ok' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      await collect(session.send('first requirement '.repeat(300)));
      await collect(session.send('second requirement '.repeat(300)));
      await collect(session.send('current requirement '.repeat(300)));

      await session.compact({ keepLastMessages: 2 });
      const messages = await session.getMessages();

      expect(messages[0]?.content).toContain('Summary of compacted messages');
      expect(messages[0]?.metadata).toMatchObject({
        runtime: 'compact_summary',
        summarySource: 'local',
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('auto-compacts and retries once after prompt-too-long model errors', async () => {
    const workspace = await createTempWorkspace();
    try {
      let mainCalls = 0;
      const model = new ScriptedModel(async (request) => {
        if (request.metadata?.querySource === 'compact_summary') {
          return streamEvents([
            { type: 'message_start', messageId: 'summary' },
            { type: 'text_delta', text: 'Recovered summary.' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        mainCalls += 1;
        if (mainCalls === 1) {
          const error = new Error('Model request failed (prompt_too_long): prompt too long');
          error.name = 'prompt_too_long';
          return streamEvents([{ type: 'error', error }]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'after retry' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      });
      const storage = createMemoryStorageAdapter();
      await storage.writeTranscript?.(
        'prompt_too_long_session',
        Array.from({ length: 20 }, (_, index) => ({
          id: `m${index}`,
          role: index % 2 === 0 ? 'user' : 'assistant',
          content: `old message ${index}`,
        })),
        { cwd: workspace.cwd },
      );
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage,
        },
      });
      const session = await runtime.createSession({
        cwd: workspace.cwd,
        sessionId: 'prompt_too_long_session',
        resume: true,
      });

      const events = await collect(session.send('new request'));

      expect(mainCalls).toBe(2);
      expect(events.some((event) => event.type === 'compact_boundary')).toBe(true);
      expect(events.at(-1)).toMatchObject({
        type: 'result',
        text: 'after retry',
        isError: false,
      });
      expect((await session.getMessages())[0]?.metadata).toMatchObject({
        runtime: 'compact_summary',
        summarySource: 'model',
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('budgets large tool results for model context while preserving full data', async () => {
    const workspace = await createTempWorkspace({ 'big.txt': `${'x'.repeat(2000)}\n` });
    try {
      const model = new ScriptedModel(async (request) => {
        const toolMessage = request.messages.find((message) => message.role === 'tool');
        if (toolMessage) {
          expect(toolMessage.content.length).toBeLessThan(800);
          expect(toolMessage.content).toContain('Tool result truncated for model context');
          return streamEvents([
            { type: 'message_start', messageId: 'done' },
            { type: 'text_delta', text: 'done' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'read' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'read_big',
            name: 'Read',
            inputDelta: '{"file_path":"big.txt"}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        context: { toolResultBudget: { maxModelChars: 500 } },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('read big'));
      const toolResult = events.find((event) => event.type === 'tool_result');

      expect(
        toolResult?.type === 'tool_result' && String(toolResult.result).length,
      ).toBeGreaterThan(1500);
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'done', isError: false });
    } finally {
      await workspace.cleanup();
    }
  });

  it('emits readable Read errors in tool result events', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'done' },
            { type: 'text_delta', text: 'done' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'read_missing' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'read_missing',
            name: 'Read',
            inputDelta: '{"file_path":"missing.txt"}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage: createMemoryStorageAdapter(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('read missing'));
      const toolResult = events.find(
        (event) => event.type === 'tool_result' && event.toolName === 'Read',
      );

      expect(toolResult).toBeDefined();
      if (!toolResult || toolResult.type !== 'tool_result') throw new Error('missing tool result');
      expect(toolResult.isError).toBe(true);
      expect(typeof toolResult.result).toBe('string');
      expect(String(toolResult.result)).toContain('missing.txt');
      expect(String(toolResult.result)).not.toBe('{}');
    } finally {
      await workspace.cleanup();
    }
  });

  it('exposes MCP and LSP tools when adapters are configured', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'done' },
            { type: 'text_delta', text: 'tools done' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'use_mcp' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'mcp_list',
            name: 'ListMcpResources',
            inputDelta: '{}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          mcp: {
            async listResources() {
              return [{ uri: 'app://demo', name: 'Demo' }];
            },
            async readResource(uri) {
              return { uri, text: 'demo' };
            },
          },
          lsp: {
            async diagnostics() {
              return [{ filePath: 'a.ts', line: 1, severity: 'warning', message: 'check' }];
            },
            async symbols() {
              return [{ filePath: 'a.ts', line: 1, kind: 'function', name: 'main' }];
            },
          },
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('list resources'));

      expect(events[0]).toMatchObject({
        type: 'session_init',
        tools: expect.arrayContaining(['ListMcpResources', 'ReadMcpResource', 'LSP']),
      });
      expect(
        events.some(
          (event) => event.type === 'tool_use_start' && event.toolName === 'ListMcpResources',
        ),
      ).toBe(true);
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'tools done', isError: false });
    } finally {
      await workspace.cleanup();
    }
  });

  it('passes a minimal context to custom tool registries', async () => {
    const workspace = await createTempWorkspace();
    const registryContexts: unknown[] = [];
    try {
      const runtime = await createClaudeCodeAgentRuntime({
        toolRegistry: {
          createTools(context) {
            registryContexts.push(context);
            expect('adapters' in context).toBe(false);
            expect('workspace' in context).toBe(false);
            expect('permissionChannel' in context).toBe(false);
            return [];
          },
        },
        adapters: {
          model: new ScriptedModel(async () =>
            streamEvents([
              { type: 'message_start', messageId: 'done' },
              { type: 'text_delta', text: 'ok' },
              { type: 'message_stop', stopReason: 'stop' },
            ]),
          ),
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      await runtime.createSession({ cwd: workspace.cwd });

      expect(registryContexts).toHaveLength(1);
      expect(registryContexts[0]).toMatchObject({
        planMode: {
          enabled: true,
          planFilePath: expect.any(String),
        },
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('executes a delta plus terminal snapshot tool call exactly once', async () => {
    const workspace = await createTempWorkspace();
    let executions = 0;
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'snapshot_done' },
            { type: 'text_delta', text: 'done' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'snapshot_tool' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'snapshot_call',
            name: 'Record',
            inputDelta: '{"value":',
            inputMode: 'append',
            source: 'delta',
          },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'snapshot_call',
            name: 'Record',
            inputDelta: '{"value":"accepted"}',
            inputMode: 'snapshot',
            source: 'message',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        toolRegistry: {
          createTools: () => [
            {
              name: 'Record',
              description: 'Record one value.',
              inputSchema: {
                type: 'object',
                properties: { value: { type: 'string' } },
                required: ['value'],
                additionalProperties: false,
              },
              async *execute() {
                yield* [];
                executions += 1;
                return { content: 'recorded' };
              },
            },
          ],
        },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('record once'));

      expect(executions).toBe(1);
      expect(events.filter((event) => event.type === 'tool_use_start')).toHaveLength(1);
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'done', isError: false });
    } finally {
      await workspace.cleanup();
    }
  });

  it('keeps a successful tool result when a context-patch skill refresh fails', async () => {
    const workspace = await createTempWorkspace();
    const traces: AgentTraceEvent[] = [];
    let skillLists = 0;
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'refresh_done' },
            { type: 'text_delta', text: 'tool remained successful' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'refresh_tool' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'refresh_probe',
            name: 'Write',
            inputDelta: '{}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        toolRegistry: {
          createTools: () => [
            {
              name: 'Write',
              description: 'Returns a durable success before refreshing skills.',
              inputSchema: { type: 'object', properties: {}, additionalProperties: false },
              async *execute() {
                yield* [];
                return { content: 'durable success', contextPatch: { refreshSkills: true } };
              },
            },
          ],
        },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage: createMemoryStorageAdapter(),
          skills: {
            async listSkills() {
              skillLists += 1;
              if (skillLists > 1) throw new Error('simulated skill refresh failure');
              return [];
            },
            async loadSkill() {
              return undefined;
            },
          },
          trace: { emit: (event) => traces.push(event) },
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('run refresh probe'));

      expect(events.at(-1)).toMatchObject({
        type: 'result',
        text: 'tool remained successful',
        isError: false,
      });
      expect(traces).toContainEqual(
        expect.objectContaining({
          level: 'warn',
          category: 'context',
          name: 'skill.refresh.degraded',
        }),
      );
    } finally {
      await workspace.cleanup();
    }
  });

  it('runs synchronous sub-agents and wraps child events', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.metadata?.agentType === 'general-purpose') {
          return streamEvents([
            { type: 'message_start', messageId: 'child_msg' },
            { type: 'text_delta', text: 'child done' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        const hasToolResult = request.messages.some((message) => message.role === 'tool');
        if (hasToolResult) {
          return streamEvents([
            { type: 'message_start', messageId: 'parent_final' },
            { type: 'text_delta', text: 'parent done' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'parent_tool' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'tool_agent',
            name: 'Agent',
            inputDelta:
              '{"subagent_type":"general-purpose","description":"delegate","prompt":"do child work","access":"read"}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const traces: AgentTraceEvent[] = [];
      const runtime = await createClaudeCodeAgentRuntime({
        subagents: { enabled: true },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          trace: { emit: (event) => traces.push(event) },
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('delegate'));

      expect(events.find((event) => event.type === 'subagent_start')).toMatchObject({
        type: 'subagent_start',
        access: 'read',
        writeScopes: [],
      });
      expect(events.some((event) => event.type === 'subagent_event')).toBe(true);
      expect(
        events.some((event) => event.type === 'subagent_result' && event.result === 'child done'),
      ).toBe(true);
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'parent done', isError: false });
      const subagentStarted = traces.find((event) => event.name === 'subagent.started');
      expect(subagentStarted).toMatchObject({
        category: 'subagent',
        context: {
          traceId: expect.any(String),
          runId: expect.any(String),
          parentRunId: expect.any(String),
          rootRunId: expect.any(String),
          agentId: expect.stringMatching(/^agent_/),
        },
      });
      expect(subagentStarted?.context.runId).not.toBe(subagentStarted?.context.parentRunId);
      expect(traces.some((event) => event.name === 'subagent.completed')).toBe(true);
    } finally {
      await workspace.cleanup();
    }
  });

  it('classifies a child permission lease timeout as incomplete in its terminal trace', async () => {
    const workspace = await createTempWorkspace();
    const traces: AgentTraceEvent[] = [];
    let parentTurns = 0;
    let runtime: Awaited<ReturnType<typeof createClaudeCodeAgentRuntime>> | undefined;
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.metadata?.agentType === 'writer') {
          return streamEvents([
            { type: 'message_start', messageId: 'permission_timeout_child' },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'permission_timeout_write',
              name: 'Write',
              inputDelta: '{"file_path":"pending.txt","content":"pending"}',
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]);
        }
        parentTurns += 1;
        if (parentTurns === 1) {
          return streamEvents([
            { type: 'message_start', messageId: 'permission_timeout_parent' },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'permission_timeout_agent',
              name: 'Agent',
              inputDelta: JSON.stringify({
                subagent_type: 'writer',
                description: 'wait for write permission',
                prompt: 'Write pending.txt.',
                access: 'write',
                write_scopes: ['pending.txt'],
              }),
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'permission_timeout_parent_done' },
          { type: 'text_delta', text: 'observed permission timeout' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      });
      const workspaceAdapter = createNodeWorkspaceAdapter(workspace.cwd) as ReturnType<
        typeof createNodeWorkspaceAdapter
      > & { capabilities?: { atomicWriteCas?: boolean } };
      workspaceAdapter.capabilities = { atomicWriteCas: true };
      runtime = await createClaudeCodeAgentRuntime({
        subagents: { enabled: true, maxRunMs: 20 },
        adapters: {
          model,
          workspace: workspaceAdapter,
          permissions: {
            async decide(request) {
              return request.runId?.startsWith('subrun_')
                ? { behavior: 'ask', message: 'Confirm child write' }
                : { behavior: 'allow' };
            },
          },
          storage: createMemoryStorageAdapter(),
          trace: { emit: (event) => traces.push(event) },
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      // Child initialization must not consume the execution deadline under suite load.
      // Advance only after the real permission event has armed the separate lease.
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
      let permissionObserved = false;
      for await (const event of session.send('delegate a permission-blocked write')) {
        const leaf = event.type === 'subagent_event' ? event.event : event;
        if (leaf.type !== 'permission_request') continue;
        expect(permissionObserved).toBe(false);
        permissionObserved = true;
        expect(leaf.toolName).toBe('Write');
        expect(session.listSubagents()[0]?.state).toBe('waiting_permission');
        await vi.advanceTimersByTimeAsync(19);
        expect(session.listSubagents()[0]?.state).toBe('waiting_permission');
        await vi.advanceTimersByTimeAsync(1);
      }
      expect(permissionObserved).toBe(true);
      const [run] = session.listSubagents();

      expect(run?.state).toBe('incomplete');
      expect(run?.result).toMatchObject({
        status: 'incomplete',
        errorCode: 'AGENT_PERMISSION_TIMEOUT',
        stopReason: 'waiting_permission',
      });
      expect(
        traces.find(
          (event) =>
            event.context.runId === run?.runId &&
            event.name === 'subagent.incomplete' &&
            event.error?.code === 'AGENT_PERMISSION_TIMEOUT',
        ),
      ).toMatchObject({
        level: 'warn',
        data: {
          errorCode: 'AGENT_PERMISSION_TIMEOUT',
          stopReason: 'waiting_permission',
        },
      });
    } finally {
      vi.useRealTimers();
      await runtime?.dispose();
      await workspace.cleanup();
    }
  });

  it('stops a page writer before turn 6 when repeated resource reads never lead to a write', async () => {
    const workspace = await createTempWorkspace();
    let childRequests = 0;
    let resourceLoads = 0;
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.metadata?.agentType === 'locode-page-writer') {
          childRequests += 1;
          return streamEvents([
            { type: 'message_start', messageId: `page_writer_${childRequests}` },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: `page_resource_${childRequests}`,
              name: 'ReadMcpResource',
              inputDelta: '{"uri":"skill://locode/page"}',
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]);
        }
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'page_parent_done' },
            { type: 'text_delta', text: 'page child stopped safely' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'page_parent_delegate' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'page_agent',
            name: 'Agent',
            inputDelta: JSON.stringify({
              subagent_type: 'locode-page-writer',
              description: 'generate one page',
              prompt: 'Generate pages/dashboard.page.json.',
              access: 'write',
              write_scopes: ['pages/dashboard.page.json'],
            }),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const workspaceAdapter = createNodeWorkspaceAdapter(workspace.cwd) as ReturnType<
        typeof createNodeWorkspaceAdapter
      > & { capabilities?: { atomicWriteCas?: boolean } };
      workspaceAdapter.capabilities = { atomicWriteCas: true };
      const runtime = await createClaudeCodeAgentRuntime({
        subagents: { enabled: true },
        adapters: {
          model,
          workspace: workspaceAdapter,
          permissions: autoPermission(),
          agents: {
            async listAgents() {
              return [
                {
                  name: 'locode-page-writer',
                  description: 'Generate one Locode page.',
                  prompt: 'Write one page, then validate and diff it.',
                  tools: ['ReadMcpResource', 'Write'],
                  source: 'managed',
                  access: 'write',
                  maxTurns: 10,
                  maxRunMs: 6 * 60_000,
                  resourceReadLimit: 8,
                  firstWriteReminderTurn: 4,
                  stallWithoutWriteTurn: 6,
                },
              ];
            },
          },
          mcp: {
            async listResources() {
              return [];
            },
            async readResource(uri) {
              resourceLoads += 1;
              return { uri, text: 'compact page guidance' };
            },
          },
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('delegate the page'));
      const [run] = session.listSubagents();

      expect(
        childRequests,
        JSON.stringify(
          { run, events: events.filter((event) => event.type !== 'session_init') },
          null,
          2,
        ),
      ).toBe(5);
      expect(resourceLoads).toBe(5);
      expect(run?.state).toBe('incomplete');
      expect(run?.result).toMatchObject({
        status: 'incomplete',
        errorCode: 'AGENT_STALLED_BEFORE_WRITE',
        metrics: {
          turns: 6,
          resourceReads: 5,
          uniqueResourceReads: 1,
          duplicateResourceReads: 4,
          writeCalls: 0,
        },
      });
      expect(run?.result?.summary).toContain('未发生文件写入');
      expect(
        events.some(
          (event) => event.type === 'subagent_result' && event.result.includes('未发生文件写入'),
        ),
      ).toBe(true);
      expect(events.at(-1)).toMatchObject({
        type: 'result',
        text: 'page child stopped safely',
        isError: false,
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('caps a page writer at eight distinct extra resources in one model turn', async () => {
    const workspace = await createTempWorkspace();
    let childRequests = 0;
    let resourceLoads = 0;
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.metadata?.agentType === 'locode-page-writer') {
          childRequests += 1;
          if (childRequests > 1) {
            return streamEvents([
              { type: 'message_start', messageId: 'resource_limit_child_done' },
              { type: 'text_delta', text: 'resource budget respected' },
              {
                type: 'message_stop',
                stopReason: 'stop',
                usage: { input_tokens: 20, cache_read_input_tokens: 6, output_tokens: 2 },
              },
            ]);
          }
          return streamEvents([
            { type: 'message_start', messageId: 'resource_limit_child_tools' },
            ...Array.from({ length: 9 }, (_, index) => ({
              type: 'tool_use_delta' as const,
              index,
              toolUseId: `resource_${index}`,
              name: 'ReadMcpResource',
              inputDelta: JSON.stringify({ uri: `skill://locode/page/${index}` }),
            })),
            {
              type: 'message_stop',
              stopReason: 'tool_calls',
              usage: { input_tokens: 10, cache_read_input_tokens: 4, output_tokens: 1 },
            },
          ]);
        }
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'resource_limit_parent_done' },
            { type: 'text_delta', text: 'done' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'resource_limit_parent_delegate' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'resource_limit_agent',
            name: 'Agent',
            inputDelta: JSON.stringify({
              subagent_type: 'locode-page-writer',
              description: 'resource bounded page',
              prompt: 'Generate pages/resource.page.json.',
              access: 'write',
              write_scopes: ['pages/resource.page.json'],
            }),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const workspaceAdapter = createNodeWorkspaceAdapter(workspace.cwd) as ReturnType<
        typeof createNodeWorkspaceAdapter
      > & { capabilities?: { atomicWriteCas?: boolean } };
      workspaceAdapter.capabilities = { atomicWriteCas: true };
      const runtime = await createClaudeCodeAgentRuntime({
        subagents: { enabled: true },
        adapters: {
          model,
          workspace: workspaceAdapter,
          permissions: autoPermission(),
          agents: {
            async listAgents() {
              return [
                {
                  name: 'locode-page-writer',
                  description: 'Generate one Locode page.',
                  prompt: 'Write one page.',
                  tools: ['ReadMcpResource', 'Write'],
                  source: 'managed',
                  access: 'write',
                  maxTurns: 10,
                  resourceReadLimit: 8,
                  firstWriteReminderTurn: 4,
                  stallWithoutWriteTurn: 6,
                },
              ];
            },
          },
          mcp: {
            async listResources() {
              return [];
            },
            async readResource(uri) {
              resourceLoads += 1;
              return { uri, text: 'page guidance' };
            },
          },
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      await collect(session.send('delegate with a resource budget'));
      const [run] = session.listSubagents();

      expect(resourceLoads).toBe(8);
      expect(run?.result).toMatchObject({
        status: 'completed',
        usage: {
          inputTokens: 30,
          inputCacheTokens: 10,
          outputTokens: 3,
          totalTokens: 33,
        },
        metrics: {
          resourceReads: 9,
          uniqueResourceReads: 8,
        },
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('rejects a write task assigned to a read-only role before starting a child', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'role_mismatch_final' },
            { type: 'text_delta', text: 'role mismatch was rejected' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'role_mismatch_tool' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'role_mismatch_agent',
            name: 'Agent',
            inputDelta: JSON.stringify({
              subagent_type: 'general-purpose',
              description: 'incorrect write assignment',
              prompt: 'Create src/new.ts.',
              access: 'write',
              write_scopes: ['src/new.ts'],
            }),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        subagents: { enabled: true },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('delegate an invalid write role'));

      expect(events.some((event) => event.type === 'subagent_start')).toBe(false);
      expect(
        events.some(
          (event) =>
            event.type === 'tool_result' &&
            event.isError === true &&
            String(event.result).includes('Use the writer role'),
        ),
      ).toBe(true);
      expect(events.at(-1)).toMatchObject({
        type: 'result',
        text: 'role mismatch was rejected',
        isError: false,
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('runs consecutive Agent tool calls in parallel and records tool messages in call order', async () => {
    const workspace = await createTempWorkspace();
    const firstRelease = deferred();
    const secondRelease = deferred();
    const childStarts: string[] = [];
    try {
      const model = new ScriptedModel(async (request) => {
        const lastMessage = request.messages.at(-1);
        const prompt = typeof lastMessage?.content === 'string' ? lastMessage.content : '';
        if (request.metadata?.agentType === 'general-purpose') {
          return (async function* (): AsyncIterable<ModelStreamEvent> {
            const label = prompt.includes('first') ? 'first' : 'second';
            childStarts.push(label);
            await (label === 'first' ? firstRelease.promise : secondRelease.promise);
            yield { type: 'message_start', messageId: `child_${label}` };
            yield { type: 'text_delta', text: `${label} done` };
            yield { type: 'message_stop', stopReason: 'stop' };
          })();
        }
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'parent_final' },
            { type: 'text_delta', text: 'parent done' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'parent_tools' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'agent_first',
            name: 'Agent',
            inputDelta:
              '{"subagent_type":"general-purpose","description":"first task","prompt":"do first work","access":"read"}',
          },
          {
            type: 'tool_use_delta',
            index: 1,
            toolUseId: 'agent_second',
            name: 'Agent',
            inputDelta:
              '{"subagent_type":"general-purpose","description":"second task","prompt":"do second work","access":"read"}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        subagents: { enabled: true },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage: createMemoryStorageAdapter(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const sendPromise = collect(session.send('delegate twice'));
      let waitError: unknown;
      try {
        await waitFor(
          () => childStarts.length === 2,
          'second child did not start while first child was still running',
        );
      } catch (error) {
        waitError = error;
      } finally {
        firstRelease.resolve(undefined);
        secondRelease.resolve(undefined);
      }
      const events = await sendPromise;
      if (waitError) throw waitError;

      const subagentStartIndexes = events.flatMap((event, index) =>
        event.type === 'subagent_start' ? [index] : [],
      );
      const firstSubagentResultIndex = events.findIndex(
        (event) => event.type === 'subagent_result',
      );
      expect(subagentStartIndexes).toHaveLength(2);
      expect(Math.max(...subagentStartIndexes)).toBeLessThan(firstSubagentResultIndex);
      expect(events.filter((event) => event.type === 'subagent_result')).toHaveLength(2);

      const toolMessages = (await session.getMessages()).filter(
        (message) => message.role === 'tool',
      );
      expect(toolMessages.map((message) => message.toolCallId)).toEqual([
        'agent_first',
        'agent_second',
      ]);
      expect(toolMessages.map((message) => message.name)).toEqual(['Agent', 'Agent']);
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'parent done', isError: false });
    } finally {
      firstRelease.resolve(undefined);
      secondRelease.resolve(undefined);
      await workspace.cleanup();
    }
  });

  it('does not parallelize Agent calls across non-Agent tool calls', async () => {
    const workspace = await createTempWorkspace({ 'note.txt': 'alpha\n' });
    try {
      const model = new ScriptedModel(async (request) => {
        const lastMessage = request.messages.at(-1);
        const prompt = typeof lastMessage?.content === 'string' ? lastMessage.content : '';
        if (request.metadata?.agentType === 'general-purpose') {
          return streamEvents([
            {
              type: 'message_start',
              messageId: `child_${prompt.includes('first') ? 'first' : 'second'}`,
            },
            { type: 'text_delta', text: prompt.includes('first') ? 'first done' : 'second done' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'parent_final' },
            { type: 'text_delta', text: 'done' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'parent_tools' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'agent_first',
            name: 'Agent',
            inputDelta:
              '{"subagent_type":"general-purpose","description":"first task","prompt":"do first work","access":"read"}',
          },
          {
            type: 'tool_use_delta',
            index: 1,
            toolUseId: 'read_between',
            name: 'Read',
            inputDelta: '{"file_path":"note.txt"}',
          },
          {
            type: 'tool_use_delta',
            index: 2,
            toolUseId: 'agent_second',
            name: 'Agent',
            inputDelta:
              '{"subagent_type":"general-purpose","description":"second task","prompt":"do second work","access":"read"}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        subagents: { enabled: true },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage: createMemoryStorageAdapter(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('delegate around read'));

      const firstResultIndex = events.findIndex((event) => event.type === 'subagent_result');
      const readIndex = events.findIndex(
        (event) => event.type === 'file_read' && event.toolUseId === 'read_between',
      );
      const secondStartIndex = events.findIndex(
        (event) => event.type === 'subagent_start' && event.parentToolUseId === 'agent_second',
      );
      expect(firstResultIndex).toBeGreaterThan(-1);
      expect(readIndex).toBeGreaterThan(firstResultIndex);
      expect(secondStartIndex).toBeGreaterThan(readIndex);
    } finally {
      await workspace.cleanup();
    }
  });

  it('interrupts parallel Agent calls and marks their results as errors', async () => {
    const workspace = await createTempWorkspace();
    const childStarts: string[] = [];
    try {
      const model = new ScriptedModel(async (request) => {
        const lastMessage = request.messages.at(-1);
        const prompt = typeof lastMessage?.content === 'string' ? lastMessage.content : '';
        if (request.metadata?.agentType === 'general-purpose') {
          return (async function* (): AsyncIterable<ModelStreamEvent> {
            const label = prompt.includes('first') ? 'first' : 'second';
            childStarts.push(label);
            yield { type: 'message_start', messageId: `child_${label}` };
            await waitForAbort(request.signal, label);
          })();
        }
        return streamEvents([
          { type: 'message_start', messageId: 'parent_tools' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'agent_first',
            name: 'Agent',
            inputDelta:
              '{"subagent_type":"general-purpose","description":"first task","prompt":"do first work","access":"read"}',
          },
          {
            type: 'tool_use_delta',
            index: 1,
            toolUseId: 'agent_second',
            name: 'Agent',
            inputDelta:
              '{"subagent_type":"general-purpose","description":"second task","prompt":"do second work","access":"read"}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        subagents: { enabled: true },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage: createMemoryStorageAdapter(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const sendPromise = collect(session.send('delegate and stop'));
      let waitError: unknown;
      try {
        await waitFor(
          () => childStarts.length === 2,
          'parallel children did not both start before interrupt',
        );
      } catch (error) {
        waitError = error;
      }
      session.interrupt('test interrupt');
      const events = await sendPromise;
      if (waitError) throw waitError;

      const subagentResults = events.filter((event) => event.type === 'subagent_result');
      const agentToolResults = events.filter(
        (event) => event.type === 'tool_result' && event.toolName === 'Agent',
      );
      expect(subagentResults).toHaveLength(2);
      expect(
        subagentResults.every((event) => event.type === 'subagent_result' && event.isError),
      ).toBe(true);
      expect(agentToolResults).toHaveLength(2);
      expect(agentToolResults.every((event) => event.type === 'tool_result' && event.isError)).toBe(
        true,
      );
      expect(events.at(-1)).toMatchObject({
        type: 'result',
        isError: true,
        stopReason: 'interrupted',
      });
    } finally {
      await workspace.cleanup();
    }
  });

  it('writes through model tool calls after permission approval', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async (request) => {
        const hasToolResult = request.messages.some((message) => message.role === 'tool');
        if (hasToolResult) {
          return streamEvents([
            { type: 'message_start', messageId: 'done' },
            { type: 'text_delta', text: 'created' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'write' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'tool_write',
            name: 'Write',
            inputDelta: '{"file_path":"created.txt","content":"hello"}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('create file'));

      expect(
        events.some((event) => event.type === 'permission_request' && event.toolName === 'Write'),
      ).toBe(true);
      expect(events.some((event) => event.type === 'file_write_applied')).toBe(true);
      await expect(readFile(path.join(workspace.cwd, 'created.txt'), 'utf8')).resolves.toBe(
        'hello',
      );
    } finally {
      await workspace.cleanup();
    }
  });

  it('streams markdown Write content before applying the file write', async () => {
    const workspace = await createTempWorkspace();
    const content = '# PLAN\n\n- alpha\n- beta\n';
    const writeInput = JSON.stringify({ file_path: 'PLAN.md', content });
    const splitAt = writeInput.indexOf('alpha') + 3;
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'done' },
            { type: 'text_delta', text: 'created' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'write_md' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'tool_write_md',
            name: 'Write',
            inputDelta: writeInput.slice(0, splitAt),
          },
          {
            type: 'tool_use_delta',
            index: 0,
            inputDelta: writeInput.slice(splitAt),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('create markdown plan'));
      const streamWrites = events.filter((event) => event.type === 'file_write_stream');
      const finalStreamIndex = events.findIndex(
        (event) => event.type === 'file_write_stream' && event.complete,
      );
      const appliedIndex = events.findIndex((event) => event.type === 'file_write_applied');

      expect(streamWrites.length).toBeGreaterThan(0);
      expect(streamWrites.at(-1)).toMatchObject({
        type: 'file_write_stream',
        toolUseId: 'tool_write_md',
        filePath: path.join(workspace.cwd, 'PLAN.md'),
        content,
        complete: true,
      });
      expect(finalStreamIndex).toBeGreaterThan(-1);
      expect(appliedIndex).toBeGreaterThan(finalStreamIndex);
      await expect(readFile(path.join(workspace.cwd, 'PLAN.md'), 'utf8')).resolves.toBe(content);
    } finally {
      await workspace.cleanup();
    }
  });

  it('creates directories through model tool calls after permission approval', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'done' },
            { type: 'text_delta', text: 'directory created' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'mkdir' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'tool_mkdir',
            name: 'CreateDirectory',
            inputDelta: '{"path":"empty/nested"}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('create directory'));

      expect(
        events.some(
          (event) => event.type === 'permission_request' && event.toolName === 'CreateDirectory',
        ),
      ).toBe(true);
      expect(events.some((event) => event.type === 'directory_create_applied')).toBe(true);
      expect((await stat(path.join(workspace.cwd, 'empty', 'nested'))).isDirectory()).toBe(true);
    } finally {
      await workspace.cleanup();
    }
  });

  it('moves files through model tool calls after permission approval', async () => {
    const workspace = await createTempWorkspace({ 'old.txt': 'move\n' });
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'done' },
            { type: 'text_delta', text: 'moved' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'move' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'tool_move',
            name: 'Move',
            inputDelta: '{"source_path":"old.txt","destination_path":"renamed.txt"}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('rename file'));

      expect(
        events.some((event) => event.type === 'permission_request' && event.toolName === 'Move'),
      ).toBe(true);
      expect(events.some((event) => event.type === 'file_move_applied')).toBe(true);
      await expect(readFile(path.join(workspace.cwd, 'old.txt'), 'utf8')).rejects.toThrow();
      await expect(readFile(path.join(workspace.cwd, 'renamed.txt'), 'utf8')).resolves.toBe(
        'move\n',
      );
    } finally {
      await workspace.cleanup();
    }
  });

  it('retries once with required tool_choice when provider returns empty tool_calls stop', async () => {
    const workspace = await createTempWorkspace({ 'note.txt': 'fallback\n' });
    try {
      const model = new ScriptedModel(async (request) => {
        if (request.messages.some((message) => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'final' },
            { type: 'text_delta', text: 'done' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        if (request.toolChoice === 'required') {
          return streamEvents([
            { type: 'message_start', messageId: 'required_tool' },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'tool_required_read',
              name: 'Read',
              inputDelta: '{"file_path":"note.txt"}',
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'empty_tool_stop' },
          { type: 'text_delta', text: 'I will inspect files.' },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('inspect'));

      expect(model.requests.map((request) => request.toolChoice)).toEqual([
        undefined,
        'required',
        undefined,
      ]);
      expect(
        events.some((event) => event.type === 'tool_use_start' && event.toolName === 'Read'),
      ).toBe(true);
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'done', isError: false });
    } finally {
      await workspace.cleanup();
    }
  });

  it('recovers from output token length stop by asking the model to continue', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async (request) => {
        const hasRecoveryPrompt = request.messages.some(
          (message) =>
            message.role === 'user' &&
            message.content.includes(
              'Output token limit hit during the previous assistant message',
            ),
        );
        if (hasRecoveryPrompt) {
          return streamEvents([
            { type: 'message_start', messageId: 'continued' },
            { type: 'text_delta', text: 'continued' },
            { type: 'message_stop', stopReason: 'stop' },
          ]);
        }
        return streamEvents([
          { type: 'message_start', messageId: 'truncated' },
          { type: 'text_delta', text: 'partial' },
          { type: 'message_stop', stopReason: 'length' },
        ]);
      });
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('long answer'));

      expect(model.requests).toHaveLength(2);
      expect(
        events.some((event) => event.type === 'assistant_text_delta' && event.text === 'partial'),
      ).toBe(true);
      expect(
        events.some((event) => event.type === 'assistant_text_delta' && event.text === 'continued'),
      ).toBe(true);
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'continued', isError: false });

      const messages = await session.getMessages();
      expect(messages.map((message) => message.role)).toEqual([
        'user',
        'assistant',
        'user',
        'assistant',
      ]);
      expect(messages[2]?.metadata).toMatchObject({ runtime: 'max_output_tokens_recovery' });
    } finally {
      await workspace.cleanup();
    }
  });

  for (const stopReason of ['length', 'max_tokens', 'max_output_tokens'] as const) {
    it(`does not parse or execute partial tool input before ${stopReason} recovery`, async () => {
      const workspace = await createTempWorkspace();
      try {
        const model = new ScriptedModel(async (request) => {
          const recovering = request.messages.some(
            (message) => message.metadata?.runtime === 'max_output_tokens_recovery',
          );
          if (recovering) {
            return streamEvents([
              { type: 'message_start', messageId: `${stopReason}_continued` },
              { type: 'text_delta', text: 'continued safely' },
              { type: 'message_stop', stopReason: 'stop' },
            ]);
          }
          return streamEvents([
            { type: 'message_start', messageId: `${stopReason}_truncated_tool` },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: `${stopReason}_write`,
              name: 'Write',
              inputDelta: '{"file_path":"partial.txt","content":',
            },
            { type: 'message_stop', stopReason },
          ]);
        });
        const runtime = await createClaudeCodeAgentRuntime({
          adapters: {
            model,
            workspace: createNodeWorkspaceAdapter(workspace.cwd),
            permissions: autoPermission(),
          },
        });
        const session = await runtime.createSession({ cwd: workspace.cwd });
        const events = await collect(session.send('write only after a complete turn'));

        expect(model.requests).toHaveLength(2);
        expect(events.some((event) => event.type === 'tool_use_start')).toBe(false);
        expect(events.at(-1)).toMatchObject({
          type: 'result',
          text: 'continued safely',
          isError: false,
        });
        await expect(stat(path.join(workspace.cwd, 'partial.txt'))).rejects.toMatchObject({
          code: 'ENOENT',
        });
      } finally {
        await workspace.cleanup();
      }
    });
  }

  it('reports an error when repeated output token length stops cannot recover', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'truncated' },
          { type: 'message_stop', stopReason: 'length' },
        ]),
      );
      const runtime = await createClaudeCodeAgentRuntime({
        maxTurns: 10,
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('long answer'));

      expect(model.requests).toHaveLength(4);
      expect(events.some((event) => event.type === 'runtime_error')).toBe(true);
      expect(events.at(-1)).toMatchObject({ type: 'result', stopReason: 'length', isError: true });
    } finally {
      await workspace.cleanup();
    }
  });

  it('persists provider reasoning content on assistant messages for replay-capable adapters', async () => {
    const workspace = await createTempWorkspace();
    try {
      const model = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'assistant_reasoning' },
          { type: 'thinking_delta', text: '先分析。' },
          { type: 'text_delta', text: '完成' },
          { type: 'message_stop', stopReason: 'stop', reasoning: '先分析。' },
        ]),
      );
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage: createMemoryStorageAdapter(),
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      await collect(session.send('测试'));

      const messages = await session.getMessages();
      expect(messages[1]?.metadata).toMatchObject({ reasoningContent: '先分析。' });
    } finally {
      await workspace.cleanup();
    }
  });

  it('resumes the latest session for the same cwd and overwrites transcript snapshots', async () => {
    const workspace = await createTempWorkspace();
    try {
      const storage = createMemoryStorageAdapter();
      const firstModel = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'first_assistant' },
          { type: 'text_delta', text: 'first done' },
          { type: 'message_stop', stopReason: 'stop' },
        ]),
      );
      const firstRuntime = await createClaudeCodeAgentRuntime({
        adapters: {
          model: firstModel,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage,
        },
      });
      const firstSession = await firstRuntime.createSession({
        cwd: workspace.cwd,
        sessionId: 'session_resume_latest',
      });
      await collect(firstSession.send('first'));
      await firstRuntime.dispose();

      const secondModel = new ScriptedModel(async (request) => {
        expect(request.messages.map((message) => message.content)).toEqual([
          'first',
          'first done',
          'second',
        ]);
        return streamEvents([
          { type: 'message_start', messageId: 'second_assistant' },
          { type: 'text_delta', text: 'second done' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      });
      const secondRuntime = await createClaudeCodeAgentRuntime({
        adapters: {
          model: secondModel,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage,
        },
      });
      const resumedSession = await secondRuntime.createSession({
        cwd: workspace.cwd,
        resume: true,
      });
      expect(resumedSession.id).toBe('session_resume_latest');
      await collect(resumedSession.send('second'));

      const transcript = await storage.readTranscript('session_resume_latest');
      expect(transcript.map((message) => message.role)).toEqual([
        'user',
        'assistant',
        'user',
        'assistant',
      ]);
      expect(secondModel.requests).toHaveLength(1);
    } finally {
      await workspace.cleanup();
    }
  });

  it('resumes an explicit session id and creates a fresh session when resume is false', async () => {
    const workspace = await createTempWorkspace();
    try {
      const storage = createMemoryStorageAdapter();
      await storage.writeTranscript?.(
        'session_chosen',
        [
          { id: 'u1', role: 'user', content: 'saved prompt' },
          { id: 'a1', role: 'assistant', content: 'saved response' },
        ],
        { cwd: workspace.cwd },
      );
      await storage.writeTranscript?.(
        'session_other',
        [{ id: 'u2', role: 'user', content: 'other prompt' }],
        { cwd: workspace.cwd },
      );
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model: new ScriptedModel(async () =>
            streamEvents([
              { type: 'message_start', messageId: 'unused' },
              { type: 'message_stop', stopReason: 'stop' },
            ]),
          ),
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage,
        },
      });

      const resumed = await runtime.createSession({
        cwd: workspace.cwd,
        sessionId: 'session_chosen',
        resume: true,
      });
      expect(resumed.id).toBe('session_chosen');
      await expect(resumed.getMessages()).resolves.toHaveLength(2);

      const fresh = await runtime.createSession({
        cwd: workspace.cwd,
        sessionId: 'session_chosen',
        resume: false,
      });
      await expect(fresh.getMessages()).resolves.toEqual([]);
    } finally {
      await workspace.cleanup();
    }
  });
});
