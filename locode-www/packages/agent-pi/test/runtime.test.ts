import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MODEL_PROVIDER_FAILED_CODE,
  MODEL_STREAM_INCOMPLETE_CODE,
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  createStructuredModelError,
  createToolPool,
  type AgentTraceEvent,
  type ModelAdapter,
  type RuntimeMessage,
  type RuntimeTool,
  type SkillProvider,
  type SkillResourceProvider,
  type ToolRegistry,
} from '@local/claude-code-agent-runtime/browser';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from '../../../vendor/claude-lib/test/browserHarness.ts';
import { createPiAgentRuntime } from '../src/index.ts';

test('Pi persists partial text and classifies a missing model terminal without executing tools', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const traceEvents: AgentTraceEvent[] = [];
  let toolExecutions = 0;
  const model: ModelAdapter = {
    async *stream() {
      yield { type: 'message_start', messageId: 'partial-message' } as const;
      yield { type: 'text_delta', text: '已经生成的部分回答' } as const;
      yield {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'partial-tool',
        name: 'Write',
        inputDelta: '{"path":"unfinished',
      } as const;
      const diagnostics = {
        requestId: 'model-request-incomplete',
        transportEnd: 'eof' as const,
        protocolOutcome: 'missing_terminal' as const,
        bytesReceived: 128,
        transportChunkCount: 2,
        frameCount: 3,
        malformedFrameCount: 0,
        sawProtocolTerminal: false,
      };
      const error = createStructuredModelError({
        code: MODEL_STREAM_INCOMPLETE_CODE,
        message: 'stream ended before finish_reason',
        source: 'protocol',
        retryable: true,
        diagnostics,
      });
      yield { type: 'error', error, diagnostics } as const;
    },
  };
  const toolRegistry: ToolRegistry = {
    createTools: () => [
      {
        name: 'Write',
        description: 'must never execute from an incomplete stream',
        inputSchema: { type: 'object' },
        // eslint-disable-next-line require-yield
        async *execute() {
          toolExecutions += 1;
          return { content: 'unexpected' };
        },
      },
    ],
  };
  const runtime = await createPiAgentRuntime({
    toolRegistry,
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
      trace: { emit: (event) => traceEvents.push(event) },
    },
  });
  const session = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'pi_incomplete',
  });
  const events = await collectBrowserEvents(
    session.send({
      text: 'start',
      trace: {
        traceId: 'trace_pi_incomplete',
        runId: 'run_pi_incomplete',
        rootRunId: 'run_pi_incomplete',
        level: 'metadata',
      },
    }),
  );

  const runtimeError = events.find((event) => event.type === 'runtime_error');
  const result = events.find((event) => event.type === 'result');
  assert.equal(
    runtimeError?.type === 'runtime_error' ? runtimeError.code : undefined,
    MODEL_STREAM_INCOMPLETE_CODE,
  );
  assert.equal(
    runtimeError?.type === 'runtime_error' ? runtimeError.traceId : undefined,
    'trace_pi_incomplete',
  );
  assert.equal(result?.type === 'result' ? result.stopReason : undefined, 'incomplete');
  assert.equal(result?.type === 'result' ? result.text : undefined, '已经生成的部分回答');
  assert.equal(toolExecutions, 0);

  const messages = await session.getMessages();
  const partial = messages.find((message) => message.id === 'partial-message');
  assert.equal(partial?.content, '已经生成的部分回答');
  assert.equal(partial?.metadata?.incomplete, true);
  assert.equal(partial?.metadata?.partialResponseStatus, 'incomplete');
  assert.equal(partial?.metadata?.errorCode, MODEL_STREAM_INCOMPLETE_CODE);
  assert.equal(partial?.metadata?.traceId, 'trace_pi_incomplete');
  assert.deepEqual(partial?.toolCalls ?? [], []);
  assert.equal(
    traceEvents.some(
      (event) => event.category === 'model' && event.name === 'request_incomplete',
    ),
    true,
  );
  assert.equal(
    traceEvents.some(
      (event) =>
        event.category === 'run' &&
        event.name === 'incomplete' &&
        event.context.traceId === 'trace_pi_incomplete',
    ),
    true,
  );
  const runStarted = traceEvents.find(
    (event) => event.category === 'run' && event.name === 'started',
  );
  const turnStarted = traceEvents.find(
    (event) => event.category === 'turn' && event.name === 'started',
  );
  const modelStarted = traceEvents.find(
    (event) => event.category === 'model' && event.name === 'request_started',
  );
  assert.equal(turnStarted?.context.parentSpanId, runStarted?.context.spanId);
  assert.equal(modelStarted?.context.parentSpanId, turnStarted?.context.spanId);
  assert.equal(
    traceEvents.every(
      (event) =>
        event.context.spanId === undefined || event.context.spanId !== event.context.parentSpanId,
    ),
    true,
  );
  await runtime.dispose();
});

test('Pi restores provider-failed partial text as an error instead of incomplete', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const model: ModelAdapter = {
    async *stream() {
      yield { type: 'message_start', messageId: 'provider-failed-partial' } as const;
      yield { type: 'text_delta', text: 'partial before provider reset' } as const;
      const diagnostics = {
        requestId: 'model-provider-failed',
        transportEnd: 'network_error' as const,
        protocolOutcome: 'provider_failed' as const,
        bytesReceived: 96,
        transportChunkCount: 2,
        frameCount: 2,
        malformedFrameCount: 0,
        sawProtocolTerminal: false,
      };
      const error = createStructuredModelError({
        code: MODEL_PROVIDER_FAILED_CODE,
        message: 'provider reset',
        source: 'transport',
        retryable: true,
        diagnostics,
      });
      yield { type: 'error', error, diagnostics } as const;
    },
  };
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });

  const events = await collectBrowserEvents(session.send({ text: 'start' }));

  const final = events.at(-1);
  assert.equal(final?.type === 'result' ? final.stopReason : undefined, 'error');
  const partial = (await session.getMessages()).find(
    (message) => message.id === 'provider-failed-partial',
  );
  assert.equal(partial?.content, 'partial before provider reset');
  assert.equal(partial?.metadata?.incomplete, false);
  assert.equal(partial?.metadata?.partialResponseStatus, 'error');
  assert.equal(partial?.metadata?.errorCode, MODEL_PROVIDER_FAILED_CODE);
  await runtime.dispose();
});

test('Pi streams text and executes a file write exactly once', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let writeCount = 0;
  const originalWrite = workspace.writeTextAtomic.bind(workspace);
  workspace.writeTextAtomic = async (...args) => {
    writeCount += 1;
    return originalWrite(...args);
  };
  const model = new ScriptedBrowserModel(async (request) => {
    if (!request.messages.some((message) => message.role === 'tool')) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'write' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'write_once',
          name: 'Write',
          inputDelta: '{"file_path":"pi.txt","content":"written by pi"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'done' },
      { type: 'thinking_delta', text: 'Checking the result.' },
      { type: 'text_delta', text: 'done' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd(), sessionId: 'pi_write' });
  const events = await collectBrowserEvents(session.send('write the file'));

  assert.equal(events[0]?.type, 'session_init');
  assert.equal(events[0]?.type === 'session_init' ? events[0].engineId : undefined, 'pi');
  assert.equal(writeCount, 1);
  assert.equal(
    events.filter((event) => event.type === 'tool_use_start' && event.toolUseId === 'write_once')
      .length,
    1,
  );
  assert.equal(
    events.filter((event) => event.type === 'tool_result' && event.toolUseId === 'write_once')
      .length,
    1,
  );
  assert.equal(
    events.some((event) => event.type === 'thinking_delta'),
    true,
  );
  assert.equal(
    (await workspace.readTextWithMetadata('/workspace/pi.txt')).content,
    'written by pi',
  );
  await runtime.dispose();
});

test('Pi executes OpenAI-compatible split Glob calls without phantom retries', async () => {
  const workspace = createMemoryWorkspaceAdapter({
    'pages/users.page.json': '{}',
    'gateway/users.gateway.json': '{}',
  });
  const model = new ScriptedBrowserModel(async () => {
    if (model.requests.length === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'split-globs' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'glob-pages',
          name: 'Glob',
        },
        {
          type: 'tool_use_delta',
          index: 1,
          toolUseId: 'glob-gateways',
          name: 'Glob',
        },
        {
          type: 'tool_use_delta',
          index: 0,
          inputDelta: '{"pattern":"**/*.page.json"}',
        },
        {
          type: 'tool_use_delta',
          index: 1,
          inputDelta: '{"pattern":"**/*.gateway.json"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'split-globs-done' },
      { type: 'text_delta', text: 'done' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'pi_split_globs',
  });
  const events = await collectBrowserEvents(session.send('list page and gateway files'));
  const toolStarts = events.filter((event) => event.type === 'tool_use_start');
  const toolResults = events.filter((event) => event.type === 'tool_result');

  assert.equal(model.requests.length, 2);
  assert.deepEqual(
    toolStarts.map((event) => ({
      id: event.toolUseId,
      name: event.toolName,
      input: event.input,
    })),
    [
      {
        id: 'glob-pages',
        name: 'Glob',
        input: { pattern: '**/*.page.json' },
      },
      {
        id: 'glob-gateways',
        name: 'Glob',
        input: { pattern: '**/*.gateway.json' },
      },
    ],
  );
  assert.equal(toolResults.length, 2);
  assert.equal(
    toolResults.every((event) => event.isError !== true),
    true,
  );
  assert.equal(
    events.some((event) => event.type === 'runtime_error'),
    false,
  );
  assert.equal(
    JSON.stringify(events).includes('unknown') ||
      JSON.stringify(events).includes('pattern is required'),
    false,
  );
  await runtime.dispose();
});

test('Pi exposes malformed tool stream codes without rendering or retrying fake tools', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const model = new ScriptedBrowserModel(async () =>
    browserStreamEvents([
      { type: 'message_start', messageId: 'malformed-tool-stream' },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'missing-tool-name',
        inputDelta: '{"pattern":"**/*.page.json"}',
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]),
  );
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'pi_malformed_tool_stream',
  });
  const events = await collectBrowserEvents(session.send('list files'));

  assert.equal(model.requests.length, 1);
  assert.equal(
    events.some((event) => event.type === 'tool_use_start'),
    false,
  );
  assert.equal(
    events.some((event) => event.type === 'tool_result'),
    false,
  );
  assert.equal(
    events.some(
      (event) => event.type === 'runtime_error' && event.code === 'PI_MALFORMED_TOOL_CALL',
    ),
    true,
  );
  assert.equal(
    events.some((event) => event.type === 'result' && event.isError),
    true,
  );
  await runtime.dispose();
});

test('ToolSearch keeps specialized schemas out of the initial Pi request and activates at most eight', async () => {
  let specializedExecutionCount = 0;
  const specializedTools = Array.from(
    { length: 20 },
    (_, index): RuntimeTool => ({
      name: `LocodeSpecialized${index}`,
      description: `Specialized Locode capability ${index}. ${'Detailed schema context. '.repeat(20)}`,
      inputSchema: {
        type: 'object',
        properties: {
          value: { type: 'string', description: 'A deliberately descriptive test input.' },
        },
        additionalProperties: false,
      },
      // eslint-disable-next-line require-yield
      async *execute() {
        specializedExecutionCount += 1;
        return { content: `specialized-${index}` };
      },
    }),
  );
  const registry: ToolRegistry = {
    createTools(context) {
      return [...createToolPool(context), ...specializedTools];
    },
  };
  const model = new ScriptedBrowserModel(async (request) => {
    if (model.requests.length === 1) {
      assert.equal(
        request.tools.some((tool) => tool.name === 'LocodeSpecialized0'),
        false,
      );
      return browserStreamEvents([
        { type: 'message_start', messageId: 'search' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'search_tools',
          name: 'ToolSearch',
          inputDelta: '{"query":"specialized locode capability","names":["LocodeSpecialized0"]}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    if (model.requests.length === 2) {
      const activated = request.tools.filter((tool) => tool.name.startsWith('LocodeSpecialized'));
      assert.equal(activated.length <= 8, true);
      assert.equal(
        activated.some((tool) => tool.name === 'LocodeSpecialized0'),
        true,
      );
      return browserStreamEvents([
        { type: 'message_start', messageId: 'specialized' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'specialized_call',
          name: 'LocodeSpecialized0',
          inputDelta: '{}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'done' },
      { type: 'text_delta', text: 'complete' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const workspace = createMemoryWorkspaceAdapter();
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
    },
    toolRegistry: registry,
    toolActivation: { maxActivatedTools: 8 },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  await collectBrowserEvents(session.send('use the specialized Locode tool'));

  const initialSchemaChars = JSON.stringify(model.requests[0]?.tools ?? []).length;
  const completeSpecializedSchemaChars = JSON.stringify(specializedTools).length;
  assert.equal(initialSchemaChars < completeSpecializedSchemaChars * 0.6, true);
  assert.equal(specializedExecutionCount, 1);
  await runtime.dispose();
});

test('Pi rejects a slash Skill that requires an external MCP tool before model execution', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const skills: SkillProvider = {
    async listSkills() {
      return [
        {
          name: 'external-only',
          description: 'Requires an external MCP server.',
          allowedTools: ['mcp__external__query'],
          userInvocable: true,
        },
      ];
    },
    async loadSkill() {
      return {
        name: 'external-only',
        description: 'Requires an external MCP server.',
        content: 'Use the external tool.',
        allowedTools: ['mcp__external__query'],
        userInvocable: true,
      };
    },
  };
  let modelCalls = 0;
  const model: ModelAdapter = {
    async *stream() {
      modelCalls += 1;
      yield { type: 'message_start', messageId: 'unexpected' };
      yield { type: 'message_stop', stopReason: 'stop' };
    },
  };
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      skills,
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('/external-only'));
  const error = events.find((event) => event.type === 'runtime_error');

  assert.equal(modelCalls, 0);
  assert.equal(error?.type, 'runtime_error');
  assert.match(error?.type === 'runtime_error' ? error.message : '', /external MCP tools/);
  await runtime.dispose();
});

test('interrupt aborts an active Pi model stream and returns a stable error code', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let markStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  const model: ModelAdapter = {
    async *stream(request) {
      yield { type: 'message_start', messageId: 'waiting' };
      markStarted();
      await new Promise<void>((_resolve, reject) => {
        const abort = () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        };
        if (request.signal?.aborted) abort();
        else request.signal?.addEventListener('abort', abort, { once: true });
      });
    },
  };
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const eventsPromise = collectBrowserEvents(session.send('wait'));
  await started;
  session.interrupt('test interrupt');
  const events = await eventsPromise;

  assert.equal(
    events.some((event) => event.type === 'runtime_error' && event.code === 'PI_ABORTED'),
    true,
  );
  assert.equal(
    events.some(
      (event) => event.type === 'result' && event.isError && event.stopReason === 'aborted',
    ),
    true,
  );
  await runtime.dispose();
});

test('Pi resumes its own transcript and supports manual compaction', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const storage = createMemoryStorageAdapter();
  const model = new ScriptedBrowserModel(async () =>
    browserStreamEvents([
      { type: 'message_start', messageId: 'answer' },
      { type: 'text_delta', text: 'persisted answer' },
      { type: 'message_stop', stopReason: 'stop' },
    ]),
  );
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage,
    },
  });
  const first = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'pi_resume',
  });
  await collectBrowserEvents(first.send('persist this'));
  await first.dispose();
  const resumed = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'pi_resume',
    resume: true,
  });
  const messages = await resumed.getMessages();
  assert.equal(
    messages.some((message) => message.content.includes('persist this')),
    true,
  );
  assert.equal(
    messages.some((message) => message.content.includes('persisted answer')),
    true,
  );
  const compacted = await resumed.compact({ keepLastMessages: 1 });
  assert.equal(compacted.type, 'compact_boundary');
  await runtime.dispose();
});

test('Pi compaction retains a complete assistant tool group across an interleaved message', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const storage = createMemoryStorageAdapter();
  const transcript: RuntimeMessage[] = [
    {
      id: 'compact-user',
      role: 'user',
      content: 'Inspect page and gateway files.',
    },
    {
      id: 'compact-assistant-tools',
      role: 'assistant',
      content: '',
      toolCalls: [
        {
          id: 'compact-page-tool',
          name: 'Glob',
          input: { pattern: '**/*.page.json' },
        },
        {
          id: 'compact-gateway-tool',
          name: 'Glob',
          input: { pattern: '**/*.gateway.json' },
        },
      ],
    },
    {
      id: 'compact-page-result',
      role: 'tool',
      name: 'Glob',
      toolCallId: 'compact-page-tool',
      content: '/workspace/pages/list.page.json',
    },
    {
      id: 'compact-skill-message',
      role: 'user',
      content: 'Additional Skill instructions loaded between tool results.',
      metadata: { runtime: 'skill', isMeta: true },
    },
    {
      id: 'compact-gateway-result',
      role: 'tool',
      name: 'Glob',
      toolCallId: 'compact-gateway-tool',
      content: '/workspace/gateways/list.gateway.json',
    },
  ];
  await storage.writeTranscript?.('pi_compact_tool_group', transcript, {
    cwd: workspace.cwd(),
    engineId: 'pi',
  });
  const model = new ScriptedBrowserModel(async () =>
    browserStreamEvents([
      { type: 'message_start', messageId: 'unused' },
      { type: 'text_delta', text: 'unused' },
      { type: 'message_stop', stopReason: 'stop' },
    ]),
  );
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage,
    },
  });
  const session = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'pi_compact_tool_group',
    resume: true,
  });
  const boundary = await session.compact({ keepLastMessages: 2 });
  const messages = await session.getMessages();

  assert.equal(messages[0]?.role, 'user');
  assert.equal(messages[0]?.metadata?.runtime, 'pi_compaction');
  assert.deepEqual(
    messages.slice(1).map((message) => message.id),
    [
      'compact-assistant-tools',
      'compact-page-result',
      'compact-skill-message',
      'compact-gateway-result',
    ],
  );
  assert.equal(
    boundary.type === 'compact_boundary' ? boundary.metadata?.removedMessages : undefined,
    1,
  );
  assert.equal(
    boundary.type === 'compact_boundary' ? boundary.metadata?.retainedMessages : undefined,
    4,
  );
  await runtime.dispose();
});

test('Pi resumes legacy system compaction summaries as user context and persists the migration', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const storage = createMemoryStorageAdapter();
  await storage.writeTranscript?.(
    'pi_legacy_compaction',
    [
      {
        id: 'legacy-summary',
        role: 'system',
        content: 'Legacy compacted context.',
        metadata: { runtime: 'pi_compaction', removedMessages: 20 },
      },
      {
        id: 'legacy-assistant',
        role: 'assistant',
        content: 'Previous progress.',
      },
    ],
    {
      cwd: workspace.cwd(),
      engineId: 'pi',
    },
  );
  const model = new ScriptedBrowserModel(async () =>
    browserStreamEvents([
      { type: 'message_start', messageId: 'legacy-answer' },
      { type: 'text_delta', text: 'continued' },
      { type: 'message_stop', stopReason: 'stop' },
    ]),
  );
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage,
    },
  });
  const session = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'pi_legacy_compaction',
    resume: true,
  });

  assert.equal((await session.getMessages())[0]?.role, 'user');
  await collectBrowserEvents(session.send('Continue the work.'));
  const persisted = await storage.readTranscript('pi_legacy_compaction');
  assert.equal(persisted[0]?.role, 'user');
  assert.equal(persisted[0]?.metadata?.runtime, 'pi_compaction');
  await runtime.dispose();
});

test('Pi repeated compaction always keeps the synthetic summary as user context', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const storage = createMemoryStorageAdapter();
  await storage.writeTranscript?.(
    'pi_repeated_compaction',
    Array.from(
      { length: 6 },
      (_, index): RuntimeMessage => ({
        id: `repeat-${index}`,
        role: index % 2 === 0 ? 'user' : 'assistant',
        content: `message ${index}`,
      }),
    ),
    {
      cwd: workspace.cwd(),
      engineId: 'pi',
    },
  );
  const model = new ScriptedBrowserModel(async () =>
    browserStreamEvents([
      { type: 'message_start', messageId: `repeat-answer-${model.requests.length}` },
      { type: 'text_delta', text: 'continued' },
      { type: 'message_stop', stopReason: 'stop' },
    ]),
  );
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage,
    },
  });
  const session = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'pi_repeated_compaction',
    resume: true,
  });

  await session.compact({ keepLastMessages: 2 });
  await collectBrowserEvents(session.send('Add another turn.'));
  await session.compact({ keepLastMessages: 2 });
  const messages = await session.getMessages();

  assert.equal(messages[0]?.role, 'user');
  assert.equal(messages[0]?.metadata?.runtime, 'pi_compaction');
  assert.equal(
    messages.some(
      (message) => message.role === 'system' && message.metadata?.runtime === 'pi_compaction',
    ),
    false,
  );
  await runtime.dispose();
});

test('fork Skills persist an isolated internal Pi child session linked to the parent', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const storage = createMemoryStorageAdapter();
  const traceEvents: AgentTraceEvent[] = [];
  const storedEntrySessions = new Map<string, unknown[]>();
  const skills: SkillProvider = {
    async listSkills() {
      return [
        {
          name: 'forked',
          description: 'Run isolated.',
          context: 'fork',
          userInvocable: true,
        },
      ];
    },
    async loadSkill() {
      return {
        name: 'forked',
        description: 'Run isolated.',
        content: 'Inspect the workspace and return a concise result.',
        context: 'fork',
        userInvocable: true,
      };
    },
  };
  const model = new ScriptedBrowserModel(async () =>
    browserStreamEvents([
      { type: 'message_start', messageId: 'fork-answer' },
      { type: 'text_delta', text: 'isolated result' },
      { type: 'message_stop', stopReason: 'stop' },
    ]),
  );
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage,
      skills,
      trace: { emit: (event) => traceEvents.push(event) },
    },
    sessionEntryStore: {
      async replaceSession(sessionId, entries) {
        storedEntrySessions.set(sessionId, entries);
      },
    },
  });
  const parent = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'pi-parent',
  });
  const events = await collectBrowserEvents(
    parent.send({
      text: '/forked',
      trace: {
        traceId: 'trace-pi-fork',
        runId: 'run-pi-parent',
        rootRunId: 'run-pi-parent',
        level: 'metadata',
      },
    }),
  );
  const childStart = events.find((event) => event.type === 'subagent_start');
  assert.equal(childStart?.type, 'subagent_start');
  const childSessionId = childStart?.type === 'subagent_start' ? childStart.agentId : '';
  const visible = await storage.listSessions?.({ engineId: 'pi' });
  const withInternal = await storage.listSessions?.({
    engineId: 'pi',
    includeInternal: true,
  });

  assert.deepEqual(
    visible?.map((session) => session.sessionId),
    ['pi-parent'],
  );
  assert.equal(
    withInternal?.some((session) => session.sessionId === childSessionId),
    true,
  );
  assert.equal(
    withInternal?.find((session) => session.sessionId === childSessionId)?.parentSessionId,
    'pi-parent',
  );
  assert.equal(
    withInternal?.find((session) => session.sessionId === childSessionId)?.visibility,
    'internal',
  );
  assert.equal(storedEntrySessions.has(childSessionId), true);
  const rootRun = traceEvents.find(
    (event) => event.category === 'run' && event.name === 'started' && !event.context.parentRunId,
  );
  const childRun = traceEvents.find(
    (event) => event.category === 'subagent' && event.name === 'started',
  );
  assert.equal(childRun?.context.traceId, 'trace-pi-fork');
  assert.equal(childRun?.context.rootRunId, 'run-pi-parent');
  assert.equal(childRun?.context.parentRunId, 'run-pi-parent');
  assert.notEqual(childRun?.context.runId, 'run-pi-parent');
  assert.equal(childRun?.context.parentSpanId, rootRun?.context.spanId);
  assert.ok(childRun?.context.spanId);
  await runtime.dispose();
});

test('model-invoked Skills pass arguments, constrain tools, and read exact skill resources', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let loadedArgs: string | undefined;
  const skills: SkillProvider = {
    async listSkills() {
      return [
        {
          name: 'reference-reader',
          description: 'Loads and reads the reference.',
        },
      ];
    },
    async loadSkill(_name, context) {
      loadedArgs = context.args;
      return {
        name: 'reference-reader',
        description: 'Loads and reads the reference.',
        content: 'Read skill://reference-reader/guide.md before answering.',
        allowedTools: ['ReadSkillResource'],
      };
    },
  };
  const skillResources: SkillResourceProvider = {
    async listResources() {
      return [{ uri: 'skill://reference-reader/guide.md' }];
    },
    async readResource(uri) {
      return {
        uri,
        resource: '# Exact guide\nUse the project convention.',
      };
    },
  };
  const model = new ScriptedBrowserModel(async (request) => {
    if (model.requests.length === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'load-skill' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'skill-call',
          name: 'Skill',
          inputDelta: '{"name":"reference-reader","args":"feature=orders"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    if (model.requests.length === 2) {
      assert.equal(
        request.messages.some((message) =>
          message.content.includes('skill://reference-reader/guide.md'),
        ),
        true,
      );
      assert.equal(
        request.tools.some((tool) => tool.name === 'ReadSkillResource'),
        true,
      );
      assert.equal(
        request.tools.some((tool) => tool.name === 'Write'),
        false,
      );
      return browserStreamEvents([
        { type: 'message_start', messageId: 'read-resource' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'resource-call',
          name: 'ReadSkillResource',
          inputDelta: '{"uri":"skill://reference-reader/guide.md"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    assert.equal(
      request.messages.some(
        (message) => message.role === 'tool' && message.content.includes('Exact guide'),
      ),
      true,
    );
    return browserStreamEvents([
      { type: 'message_start', messageId: 'done' },
      { type: 'text_delta', text: 'used the reference' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      skills,
    },
    skillResources,
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('follow the reference skill'));

  assert.equal(loadedArgs, 'feature=orders');
  assert.equal(
    events.some((event) => event.type === 'skill_start'),
    true,
  );
  assert.equal(
    events.some(
      (event) =>
        event.type === 'tool_result' && event.toolUseId === 'resource-call' && !event.isError,
    ),
    true,
  );
  await runtime.dispose();
});

test('small-model benchmark keeps Pi system plus tool schema at least 40% below Claude', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const specializedTools = Array.from(
    { length: 24 },
    (_, index): RuntimeTool => ({
      name: `BenchmarkLocodeTool${index}`,
      description: `Large specialized Locode tool ${index}. ${'Schema guidance and operational constraints. '.repeat(24)}`,
      inputSchema: {
        type: 'object',
        properties: Object.fromEntries(
          Array.from({ length: 8 }, (_item, propertyIndex) => [
            `field${propertyIndex}`,
            {
              type: 'string',
              description: `Benchmark field ${propertyIndex} for specialized operation ${index}.`,
            },
          ]),
        ),
        additionalProperties: false,
      },
      // eslint-disable-next-line require-yield
      async *execute() {
        return { content: 'unused' };
      },
    }),
  );
  const registry: ToolRegistry = {
    createTools(context) {
      return [...createToolPool(context), ...specializedTools];
    },
  };
  const createCaptureModel = () =>
    new ScriptedBrowserModel(async () =>
      browserStreamEvents([
        { type: 'message_start', messageId: 'benchmark' },
        { type: 'text_delta', text: 'ready' },
        { type: 'message_stop', stopReason: 'stop' },
      ]),
    );
  const claudeModel = createCaptureModel();
  const piModel = createCaptureModel();
  const common = {
    workspace,
    permissions: browserAutoPermission(),
  };
  const claude = await createClaudeCodeAgentRuntime({
    adapters: { ...common, model: claudeModel },
    toolRegistry: registry,
  });
  const pi = await createPiAgentRuntime({
    adapters: { ...common, model: piModel },
    toolRegistry: registry,
  });
  const [claudeSession, piSession] = await Promise.all([
    claude.createSession({ cwd: workspace.cwd(), sessionId: 'benchmark-claude' }),
    pi.createSession({ cwd: workspace.cwd(), sessionId: 'benchmark-pi' }),
  ]);
  await Promise.all([
    collectBrowserEvents(claudeSession.send('Inspect this Locode project.')),
    collectBrowserEvents(piSession.send('Inspect this Locode project.')),
  ]);
  const claudeRequest = claudeModel.requests[0]!;
  const piRequest = piModel.requests[0]!;
  const claudeSystemAndTools =
    claudeRequest.system.length + JSON.stringify(claudeRequest.tools).length;
  const piSystemAndTools = piRequest.system.length + JSON.stringify(piRequest.tools).length;
  const claudeInput =
    claudeSystemAndTools +
    claudeRequest.messages.reduce((sum, message) => sum + message.content.length, 0);
  const piInput =
    piSystemAndTools + piRequest.messages.reduce((sum, message) => sum + message.content.length, 0);

  assert.equal(piSystemAndTools / claudeSystemAndTools <= 0.6, true);
  assert.equal(piInput / claudeInput <= 0.7, true);
  await Promise.all([claude.dispose(), pi.dispose()]);
});

test('Pi automatically compacts at the configured 70% context threshold', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const storage = createMemoryStorageAdapter();
  await storage.writeTranscript?.(
    'pi-auto-compact',
    Array.from({ length: 10 }, (_, index) => ({
      id: `history-${index}`,
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
      content: `historical message ${index} ${'context '.repeat(20)}`,
    })),
    {
      cwd: workspace.cwd(),
      engineId: 'pi',
    },
  );
  const model = new ScriptedBrowserModel(async () =>
    browserStreamEvents([
      { type: 'message_start', messageId: 'after-compact' },
      { type: 'text_delta', text: 'compacted' },
      { type: 'message_stop', stopReason: 'stop' },
    ]),
  );
  model.countTokens = async () => 75;
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage,
    },
    context: {
      maxInputTokens: 100,
      compactAt: 70,
      compact: { keepLastMessages: 2 },
    },
  });
  const session = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'pi-auto-compact',
    resume: true,
  });
  const events = await collectBrowserEvents(session.send('continue'));
  const boundary = events.find((event) => event.type === 'compact_boundary');

  assert.equal(boundary?.type, 'compact_boundary');
  assert.equal(boundary?.type === 'compact_boundary' && boundary.metadata?.compacted, true);
  assert.equal(model.requests[0]?.metadata?.compactionCount, 1);
  await runtime.dispose();
});

test('Pi auto compaction keeps an Ark-compatible user-first history after parallel tools', async () => {
  const workspace = createMemoryWorkspaceAdapter({
    'pages/list.page.json': '{}',
    'gateways/list.gateway.json': '{}',
  });
  const storage = createMemoryStorageAdapter();
  const model = new ScriptedBrowserModel(async (request) => {
    if (model.requests.length === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'compact-parallel-tools' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'compact-page-glob',
          name: 'Glob',
          inputDelta: '{"pattern":"**/*.page.json"}',
        },
        {
          type: 'tool_use_delta',
          index: 1,
          toolUseId: 'compact-gateway-glob',
          name: 'Glob',
          inputDelta: '{"pattern":"**/*.gateway.json"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }

    const firstConversationMessage = request.messages.find((message) => message.role !== 'system');
    if (firstConversationMessage?.role !== 'user') {
      const error = new Error('A parameter specified in the request is not valid');
      error.name = 'http_400';
      throw error;
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'compact-parallel-done' },
      { type: 'text_delta', text: 'continued after compaction' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  let tokenCountCalls = 0;
  model.countTokens = async () => {
    tokenCountCalls += 1;
    return tokenCountCalls === 1 ? 50 : 75;
  };
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage,
    },
    context: {
      maxInputTokens: 100,
      compactAt: 70,
      compact: { keepLastMessages: 2 },
    },
  });
  const session = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'pi_ark_compaction',
  });
  const events = await collectBrowserEvents(session.send('Inspect both file types.'));
  const compactedRequest = model.requests[1];

  assert.equal(model.requests.length, 2);
  assert.equal(
    events.some((event) => event.type === 'compact_boundary'),
    true,
  );
  assert.equal(
    events.some((event) => event.type === 'runtime_error'),
    false,
  );
  assert.equal(compactedRequest?.messages[0]?.role, 'user');
  assert.deepEqual(
    compactedRequest?.messages.slice(1).map((message) => message.role),
    ['assistant', 'tool', 'tool'],
  );
  assert.equal(
    events.some(
      (event) =>
        event.type === 'result' &&
        event.isError === false &&
        event.text === 'continued after compaction',
    ),
    true,
  );
  await runtime.dispose();
});

test('large tool results expose an opaque continuation handle without duplicating UI lifecycle events', async () => {
  const workspace = createMemoryWorkspaceAdapter({
    'large.txt': Array.from({ length: 80 }, (_, index) => `line-${index}-${'x'.repeat(20)}`).join(
      '\n',
    ),
  });
  let continuationHandle = '';
  const model = new ScriptedBrowserModel(async (request) => {
    if (model.requests.length === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'read-large' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'large-read',
          name: 'Read',
          inputDelta: '{"file_path":"large.txt"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    if (model.requests.length === 2) {
      const toolResult =
        request.messages.find(
          (message) => message.role === 'tool' && message.toolCallId === 'large-read',
        )?.content ?? '';
      continuationHandle = toolResult.match(/ContinueToolResult with handle "([^"]+)"/)?.[1] ?? '';
      assert.match(continuationHandle, /^pi_continue_large-read_/);
      return browserStreamEvents([
        { type: 'message_start', messageId: 'continue-large' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'continue-read',
          name: 'ContinueToolResult',
          inputDelta: JSON.stringify({ handle: continuationHandle }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    assert.equal(
      request.messages.some(
        (message) =>
          message.role === 'tool' &&
          message.toolCallId === 'continue-read' &&
          message.content.includes('line-'),
      ),
      true,
    );
    return browserStreamEvents([
      { type: 'message_start', messageId: 'done' },
      { type: 'text_delta', text: 'continued' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
    },
    context: {
      toolResultBudget: {
        maxModelChars: 120,
        preserveFullResult: true,
      },
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('read the large file'));

  assert.notEqual(continuationHandle, '');
  assert.equal(
    events.filter((event) => event.type === 'tool_use_start' && event.toolUseId === 'large-read')
      .length,
    1,
  );
  assert.equal(
    events.filter((event) => event.type === 'tool_result' && event.toolUseId === 'large-read')
      .length,
    1,
  );
  await runtime.dispose();
});

test('interrupt cancels a pending Pi permission request', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const model = new ScriptedBrowserModel(async () =>
    browserStreamEvents([
      { type: 'message_start', messageId: 'permission-write' },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'permission-write-call',
        name: 'Write',
        inputDelta: '{"file_path":"blocked.txt","content":"must not be written"}',
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]),
  );
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: {
        async decide(request) {
          return {
            behavior: 'ask',
            message: request.message,
          };
        },
      },
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const iterator = session.send('request a write')[Symbol.asyncIterator]();
  const events = [];
  while (true) {
    const step = await iterator.next();
    if (step.done) break;
    events.push(step.value);
    if (step.value.type === 'permission_request') break;
  }
  session.interrupt('cancel permission');
  while (true) {
    const step = await iterator.next();
    if (step.done) break;
    events.push(step.value);
  }

  assert.equal(
    events.some((event) => event.type === 'permission_request'),
    true,
  );
  assert.equal(
    events.some((event) => event.type === 'runtime_error' && event.code === 'PI_ABORTED'),
    true,
  );
  assert.equal((await workspace.readTextWithMetadata('/workspace/blocked.txt')).exists, false);
  await runtime.dispose();
});
