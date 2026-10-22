import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MODEL_MALFORMED_TOOL_CALL_CODE,
  MODEL_PROVIDER_FAILED_CODE,
  MODEL_STREAM_INCOMPLETE_CODE,
  TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  createStructuredModelError,
  createToolPool,
  type AgentStreamEvent,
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

function recordToolRegistry(onExecute: () => void): ToolRegistry {
  return {
    createTools: () => [
      {
        name: 'Write',
        description: 'Record one validated value.',
        effects: { workspace: 'none' },
        inputSchema: {
          type: 'object',
          properties: { value: { type: 'string' } },
          required: ['value'],
          additionalProperties: false,
        },
        async *execute(input) {
          yield* [];
          onExecute();
          return { content: JSON.stringify(input) };
        },
      },
    ],
  };
}

for (const mode of ['reset', 'unlimited', 'deny'] as const) {
  test(`Pi turn limit ${mode} preserves work and resumes only after a user decision`, async () => {
    let calls = 0;
    let writes = 0;
    let prompts = 0;
    const workspace = createMemoryWorkspaceAdapter();
    const model = new ScriptedBrowserModel(async () => {
      const call = ++calls;
      return browserStreamEvents(
        call <= 4
          ? [
              { type: 'message_start', messageId: `turn-${call}` },
              {
                type: 'tool_use_delta',
                index: 0,
                toolUseId: `write-${call}`,
                name: 'Write',
                inputDelta: JSON.stringify({ value: `write-${call}` }),
              },
              { type: 'message_stop', stopReason: 'tool_calls' },
            ]
          : [
              { type: 'message_start', messageId: 'done' },
              { type: 'text_delta', text: 'done' },
              { type: 'message_stop', stopReason: 'stop' },
            ],
      );
    });
    const runtime = await createPiAgentRuntime({
      maxTurns: 1,
      adapters: { model, workspace, permissions: browserAutoPermission() },
      toolRegistry: recordToolRegistry(() => writes++),
    });
    try {
      const session = await runtime.createSession({ cwd: workspace.cwd() });
      const events = [];
      for await (const event of session.send('finish all four writes')) {
        events.push(event);
        if (event.type === 'permission_request') {
          assert.equal(event.toolName, 'AgentTurnLimit');
          prompts++;
          assert.equal(writes, prompts === 1 ? 1 : 3);
          await session.resolvePermission(
            event.requestId,
            mode === 'deny'
              ? { behavior: 'deny' }
              : {
                  behavior: 'allow',
                  updatedInput: mode === 'unlimited' ? { mode } : { mode, additionalTurns: 2 },
                },
          );
        }
      }
      assert.equal(prompts, mode === 'reset' ? 2 : 1);
      assert.equal(writes, mode === 'deny' ? 1 : 4);
      assert.equal(calls, mode === 'deny' ? 1 : 5);
      assert.equal(events.at(-1)?.type, 'result');
      assert.equal((events.at(-1) as { isError?: boolean }).isError, mode === 'deny');
    } finally {
      await runtime.dispose();
    }
  });
}

test('Pi keeps multiple Skill results contiguous before inline instructions', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let observed: RuntimeMessage[] = [];
  let turns = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (turns++ === 0) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'skills' },
        ...['one', 'two'].map((skill, index) => ({
          type: 'tool_use_delta' as const,
          index,
          toolUseId: `skill-${skill}`,
          name: 'Skill',
          inputDelta: JSON.stringify({ skill }),
        })),
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    observed = request.messages;
    return browserStreamEvents([
      { type: 'message_start', messageId: 'done' },
      { type: 'text_delta', text: 'done' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      skills: {
        listSkills: async () => ['one', 'two'].map((name) => ({ name, description: name })),
        loadSkill: async (name) => ({ name, content: `Instructions for ${name}` }),
      },
    },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    await collectBrowserEvents(session.send('load both skills'));
    assert.equal(turns, 2);
    assert.deepEqual(
      observed.map((message) => message.role),
      ['user', 'assistant', 'tool', 'tool', 'user', 'user'],
    );
    assert.deepEqual(
      observed.slice(2, 4).map((message) => message.toolCallId),
      ['skill-one', 'skill-two'],
    );
    assert.match(JSON.stringify(observed.slice(4)), /Instructions for one/);
    assert.match(JSON.stringify(observed.slice(4)), /Instructions for two/);
  } finally {
    await runtime.dispose();
  }
});

test('Pi keeps a successful tool result when a context-patch skill refresh fails', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const traces: AgentTraceEvent[] = [];
  let skillLists = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.messages.some((message) => message.role === 'tool')) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'refresh-done' },
        { type: 'text_delta', text: 'tool remained successful' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'refresh-tool' },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'refresh-probe',
        name: 'Write',
        inputDelta: '{}',
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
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
      workspace,
      permissions: browserAutoPermission(),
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
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('run refresh probe'));

  const final = events.at(-1);
  assert.equal(final?.type, 'result');
  if (final?.type !== 'result') throw new Error('missing final result');
  assert.equal(final.isError, false);
  assert.equal(final.text, 'tool remained successful');
  assert.equal(
    traces.some(
      (event) =>
        event.level === 'warn' &&
        event.category === 'context' &&
        event.name === 'skill.refresh.degraded',
    ),
    true,
  );
  await runtime.dispose();
});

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
      agents: {
        async listAgents() {
          throw new Error('disabled subagents must not load agent definitions');
        },
      },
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

  const initEvent = events[0];
  assert.equal(initEvent?.type, 'session_init');
  assert.deepEqual(initEvent?.type === 'session_init' ? initEvent.agents : undefined, []);
  assert.equal(
    initEvent?.type === 'session_init' ? initEvent.tools.includes('Agent') : undefined,
    false,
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
    traceEvents.some((event) => event.category === 'model' && event.name === 'request_incomplete'),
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

test('Pi recovers once from malformed tool JSON before history or execution', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const rawSentinel = 'RAW_PAYLOAD_MUST_NOT_PERSIST';
  let executions = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (model.requests.length === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'malformed-tool-input' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'record-malformed',
          name: 'Write',
          inputDelta: `{"value":"${rawSentinel}`,
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    if (model.requests.length === 2) {
      const recovery = request.messages.find(
        (message) => message.metadata?.runtime === 'tool_input_recovery',
      );
      assert.ok(recovery);
      assert.doesNotMatch(recovery.content, new RegExp(rawSentinel));
      assert.deepEqual(
        request.tools.map((tool) => tool.name),
        ['Write'],
      );
      assert.equal(request.toolChoice, 'required');
      return browserStreamEvents([
        { type: 'message_start', messageId: 'corrected-tool-input' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'record-corrected',
          name: 'Write',
          inputDelta: '{"value":"accepted"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'record-done' },
      { type: 'text_delta', text: 'done' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    toolRegistry: recordToolRegistry(() => {
      executions += 1;
    }),
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('record once'));

  assert.equal(executions, 1);
  assert.equal(model.requests.length, 3);
  assert.equal(events.filter((event) => event.type === 'tool_use_start').length, 1);
  assert.doesNotMatch(JSON.stringify(events), new RegExp(rawSentinel));
  assert.doesNotMatch(JSON.stringify(await session.getMessages()), new RegExp(rawSentinel));
  await runtime.dispose();
});

test('Pi directs an oversized malformed tool payload to split the work', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const oversizedPayload = `{"value":"${'x'.repeat(17_000)}`;
  let executions = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (model.requests.length === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'oversized-malformed' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'oversized-malformed-call',
          name: 'Write',
          inputDelta: oversizedPayload,
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    if (model.requests.length === 2) {
      const recovery = request.messages.find(
        (message) => message.metadata?.runtime === 'tool_input_recovery',
      );
      assert.ok(recovery);
      assert.match(recovery.content, /split the work into several smaller tool calls/);
      assert.match(recovery.content, new RegExp(`${oversizedPayload.length} characters`));
      assert.equal(request.toolChoice, 'required');
      return browserStreamEvents([
        { type: 'message_start', messageId: 'oversized-corrected' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'oversized-corrected-call',
          name: 'Write',
          inputDelta: '{"value":"small"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'oversized-done' },
      { type: 'text_delta', text: 'done' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    toolRegistry: recordToolRegistry(() => {
      executions += 1;
    }),
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('record oversized input'));

  assert.equal(executions, 1);
  assert.equal(model.requests.length, 3);
  assert.equal(events.filter((event) => event.type === 'tool_use_start').length, 1);
  await runtime.dispose();
});

test('Pi grants a second directed recovery after repeated malformed tool JSON', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let executions = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (model.requests.length <= 2) {
      const recoveryCount = request.messages.filter(
        (message) => message.metadata?.runtime === 'tool_input_recovery',
      ).length;
      if (model.requests.length === 2) {
        assert.equal(recoveryCount, 1);
        assert.match(
          request.messages.filter(
            (message) => message.metadata?.runtime === 'tool_input_recovery',
          )[0].content,
          /Directed retry 1\/2/,
        );
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: `repeat-malformed-${model.requests.length}` },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `repeat-malformed-call-${model.requests.length}`,
          name: 'Write',
          inputDelta: '{"value":',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    if (model.requests.length === 3) {
      const recoveryMessages = request.messages.filter(
        (message) => message.metadata?.runtime === 'tool_input_recovery',
      );
      assert.equal(recoveryMessages.length, 2);
      assert.match(recoveryMessages[1].content, /Directed retry 2\/2/);
      return browserStreamEvents([
        { type: 'message_start', messageId: 'repeat-corrected' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'repeat-corrected-call',
          name: 'Write',
          inputDelta: '{"value":"accepted"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'repeat-done' },
      { type: 'text_delta', text: 'done' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    toolRegistry: recordToolRegistry(() => {
      executions += 1;
    }),
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('record repeated malformed input'));

  assert.equal(executions, 1);
  assert.equal(model.requests.length, 4);
  assert.equal(events.filter((event) => event.type === 'tool_use_start').length, 1);
  assert.equal(
    events.some((event) => event.type === 'runtime_error'),
    false,
  );
  await runtime.dispose();
});

test('Pi still stops after the second malformed recovery fails', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let executions = 0;
  const model = new ScriptedBrowserModel(async () =>
    browserStreamEvents([
      { type: 'message_start', messageId: `exhaust-malformed-${model.requests.length}` },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `exhaust-malformed-call-${model.requests.length}`,
        name: 'Write',
        inputDelta: '{"value":',
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]),
  );
  const runtime = await createPiAgentRuntime({
    toolRegistry: recordToolRegistry(() => {
      executions += 1;
    }),
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('record always malformed'));
  const runtimeError = events.find((event) => event.type === 'runtime_error');

  assert.equal(executions, 0);
  assert.equal(model.requests.length, 3);
  assert.equal(
    runtimeError?.type === 'runtime_error' ? runtimeError.code : undefined,
    TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
  );
  await runtime.dispose();
});

test('Pi recovers once from an adapter-level malformed tool error', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let executions = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (model.requests.length === 1) {
      const error = createStructuredModelError({
        code: MODEL_MALFORMED_TOOL_CALL_CODE,
        message: 'Provider rejected malformed tool arguments.',
        source: 'protocol',
        retryable: true,
        details: { toolName: 'Write' },
      });
      return browserStreamEvents([
        { type: 'message_start', messageId: 'adapter-malformed-tool' },
        { type: 'error', error },
      ]);
    }
    if (model.requests.length === 2) {
      assert.ok(
        request.messages.some((message) => message.metadata?.runtime === 'tool_input_recovery'),
      );
      assert.deepEqual(
        request.tools.map((tool) => tool.name),
        ['Write'],
      );
      assert.equal(request.toolChoice, 'required');
      return browserStreamEvents([
        { type: 'message_start', messageId: 'adapter-malformed-corrected' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'adapter-malformed-write',
          name: 'Write',
          inputDelta: '{"value":"accepted"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'adapter-malformed-done' },
      { type: 'text_delta', text: 'done' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    toolRegistry: recordToolRegistry(() => {
      executions += 1;
    }),
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('recover provider tool error'));

  assert.equal(executions, 1);
  assert.equal(model.requests.length, 3);
  assert.equal(events.filter((event) => event.type === 'tool_use_start').length, 1);
  await runtime.dispose();
});

test('Pi does not guess a recovery tool for an adapter error without stable identity', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let executions = 0;
  const model = new ScriptedBrowserModel(async () => {
    const error = createStructuredModelError({
      code: MODEL_MALFORMED_TOOL_CALL_CODE,
      message: 'Provider rejected malformed tool arguments without identifying the tool.',
      source: 'protocol',
      retryable: true,
    });
    return browserStreamEvents([
      { type: 'message_start', messageId: 'adapter-malformed-tool-without-identity' },
      { type: 'error', error },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    toolRegistry: recordToolRegistry(() => {
      executions += 1;
    }),
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('do not guess a tool'));

  assert.equal(model.requests.length, 1);
  assert.equal(executions, 0);
  assert.equal(
    events.some(
      (event) => event.type === 'runtime_error' && event.code === MODEL_MALFORMED_TOOL_CALL_CODE,
    ),
    true,
  );
  assert.equal(
    (await session.getMessages()).some(
      (message) => message.metadata?.runtime === 'tool_input_recovery',
    ),
    false,
  );
  await runtime.dispose();
});

test('Pi stops after a second schema-invalid _raw tool call without executing it', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const rawSentinel = 'SCHEMA_RAW_PAYLOAD_MUST_NOT_PERSIST';
  let executions = 0;
  const model = new ScriptedBrowserModel(async () =>
    browserStreamEvents([
      { type: 'message_start', messageId: `raw-tool-${model.requests.length}` },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `record-raw-${model.requests.length}`,
        name: 'Write',
        inputDelta: JSON.stringify({ _raw: rawSentinel }),
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]),
  );
  const runtime = await createPiAgentRuntime({
    toolRegistry: recordToolRegistry(() => {
      executions += 1;
    }),
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('record invalid input'));
  const runtimeError = events.find((event) => event.type === 'runtime_error');

  assert.equal(executions, 0);
  assert.equal(model.requests.length, 2);
  assert.equal(
    runtimeError?.type === 'runtime_error' ? runtimeError.code : undefined,
    TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
  );
  assert.equal(
    events.some((event) => event.type === 'tool_use_start'),
    false,
  );
  assert.doesNotMatch(JSON.stringify(events), new RegExp(rawSentinel));
  assert.doesNotMatch(JSON.stringify(await session.getMessages()), new RegExp(rawSentinel));
  await runtime.dispose();
});

test('Pi lets the model choose another active tool after an ordinary schema rejection', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let submitExecutions = 0;
  let unrelatedExecutions = 0;
  const pageSubmit: RuntimeTool = {
    name: 'mcp__locode_page__submit',
    description: 'Submit one bound page.',
    effects: { workspace: 'none' },
    inputSchema: {
      type: 'object',
      properties: {
        page: {
          type: 'object',
          properties: { body: { type: 'object' } },
          required: ['body'],
        },
      },
      required: ['page'],
      additionalProperties: false,
    },
    async *execute() {
      yield* [];
      submitExecutions += 1;
      return { content: 'submitted' };
    },
  };
  const unrelated: RuntimeTool = {
    name: 'UnrelatedRead',
    description: 'An unrelated read tool.',
    effects: { workspace: 'none' },
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async *execute() {
      yield* [];
      unrelatedExecutions += 1;
      return { content: 'read' };
    },
  };
  const model = new ScriptedBrowserModel(async (request) => {
    const first = model.requests.length === 1;
    if (model.requests.length > 2)
      return browserStreamEvents([
        { type: 'text_delta', text: 'The read completed; the page was not submitted.' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    if (!first) {
      assert.ok(request.tools.some((tool) => tool.name === unrelated.name));
      assert.notEqual(request.toolChoice, 'required');
      assert.ok(
        request.messages.some(
          (message) => message.role === 'tool' && message.metadata?.isError === true,
        ),
      );
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: `page-submit-${model.requests.length}` },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `page-submit-call-${model.requests.length}`,
        name: first ? pageSubmit.name : unrelated.name,
        inputDelta: first ? '{"path":"wrong"}' : '{}',
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    toolRegistry: { createTools: () => [pageSubmit, unrelated] },
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
      skills: {
        async listSkills() {
          return [
            {
              name: 'page-submit-recovery',
              description: 'Exercise the bound page submit contract.',
              allowedTools: [pageSubmit.name, unrelated.name],
              userInvocable: true,
            },
          ];
        },
        async loadSkill() {
          return {
            name: 'page-submit-recovery',
            description: 'Exercise the bound page submit contract.',
            content: 'Submit the bound page.',
            allowedTools: [pageSubmit.name, unrelated.name],
            userInvocable: true,
          };
        },
      },
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('/page-submit-recovery'));
  assert.equal(model.requests.length, 3);
  assert.equal(submitExecutions, 0);
  assert.equal(unrelatedExecutions, 1);
  assert.equal(
    events.some((event) => event.type === 'runtime_error'),
    false,
  );
  await runtime.dispose();
});

test('Pi pairs valid write, schema rejection and valid read results in the same assistant message', async () => {
  const workspace = createMemoryWorkspaceAdapter({ 'existing.db.json': '{"id":"er-existing"}' });
  const writes: unknown[] = [];
  let reads = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (model.requests.length === 1)
      return browserStreamEvents([
        { type: 'message_start', messageId: 'mixed-tool-group' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'mixed-write',
          name: 'Write',
          inputDelta: '{"value":"kept"}',
        },
        {
          type: 'tool_use_delta',
          index: 1,
          toolUseId: 'mixed-invalid',
          name: 'Write',
          inputDelta: '{}',
        },
        {
          type: 'tool_use_delta',
          index: 2,
          toolUseId: 'mixed-read',
          name: 'Read',
          inputDelta: '{}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    assert.notEqual(request.toolChoice, 'required');
    const results = request.messages.filter((message) => message.role === 'tool');
    assert.deepEqual(
      results.map((message) => [message.toolCallId, message.metadata?.isError]),
      [
        ['mixed-write', false],
        ['mixed-invalid', true],
        ['mixed-read', false],
      ],
    );
    assert.equal(results[1]?.metadata?.errorCode, 'TOOL_INPUT_SCHEMA_INVALID');
    return browserStreamEvents([
      {
        type: 'text_delta',
        text: 'The valid write and read completed; the invalid call did not execute.',
      },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    adapters: { model, workspace, permissions: browserAutoPermission() },
    toolRegistry: {
      createTools: () => [
        {
          name: 'Write',
          description: 'Write a validated value.',
          effects: { workspace: 'write' },
          inputSchema: {
            type: 'object',
            properties: { value: { type: 'string' } },
            required: ['value'],
          },
          async *execute(input) {
            yield* [];
            writes.push(input);
            await workspace.writeTextAtomic('completed.txt', 'kept', {});
            return { content: 'saved' };
          },
        },
        {
          name: 'Read',
          description: 'Read the existing ER.',
          effects: { workspace: 'read' },
          inputSchema: { type: 'object' },
          async *execute() {
            yield* [];
            reads++;
            return { content: (await workspace.readTextWithMetadata('existing.db.json')).content };
          },
        },
      ],
    },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('write once and read the existing ER'));
    assert.deepEqual(writes, [{ value: 'kept' }]);
    assert.equal(reads, 1);
    assert.equal((await workspace.readTextWithMetadata('completed.txt')).content, 'kept');
    assert.equal(model.requests.length, 2);
    assert.equal(events.filter((event) => event.type === 'tool_result').length, 3);
    assert.equal(
      events.some((event) => event.type === 'runtime_error'),
      false,
    );
  } finally {
    await runtime.dispose();
  }
});

test('Pi returns a trusted schema error to the normal loop after a directed JSON repair', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let executions = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    const turn = model.requests.length;
    if (turn === 2) assert.equal(request.toolChoice, 'required');
    if (turn === 3) {
      assert.notEqual(request.toolChoice, 'required');
      assert.ok(
        request.messages.some(
          (message) =>
            message.role === 'tool' && message.metadata?.errorCode === 'TOOL_INPUT_SCHEMA_INVALID',
        ),
      );
    }
    if (turn > 3)
      return browserStreamEvents([
        { type: 'text_delta', text: 'The corrected write completed.' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    return browserStreamEvents([
      { type: 'message_start', messageId: `repair-${turn}` },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `repair-${turn}`,
        name: 'Write',
        inputDelta: turn === 1 ? '{"value":' : turn === 2 ? '{}' : '{"value":"corrected"}',
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    toolRegistry: recordToolRegistry(() => executions++),
    adapters: { model, workspace, permissions: browserAutoPermission() },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(
      session.send('repair the JSON and correct the arguments'),
    );
    assert.equal(executions, 1);
    assert.equal(model.requests.length, 4);
    assert.equal(
      events.some((event) => event.type === 'runtime_error'),
      false,
    );
  } finally {
    await runtime.dispose();
  }
});

test('Pi preserves a completed write and updates the existing ER after rejecting create arguments', async () => {
  const workspace = createMemoryWorkspaceAdapter({ 'existing.db.json': '{"id":"er-existing"}' });
  const traces: AgentTraceEvent[] = [];
  const executed: string[] = [];
  const createName = 'mcp__locode_db__stage_design_document';
  const readName = 'ReadDesignDocuments';
  const updateName = 'UpdateDesignDocument';
  const tools: RuntimeTool[] = [
    {
      name: 'Write',
      description: 'Save independent completed work.',
      inputSchema: { type: 'object' },
      effects: { workspace: 'write' },
      async *execute() {
        yield* [];
        executed.push('Write');
        await workspace.writeTextAtomic('completed.txt', 'preserved', {});
        return { content: 'independent work saved' };
      },
    },
    {
      name: createName,
      description: 'Create an ER only when none exists.',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          moduleId: { type: 'string' },
          expectedNoDesignDocuments: { const: true },
        },
        required: ['name', 'moduleId', 'expectedNoDesignDocuments'],
      },
      effects: { workspace: 'write' },
      async *execute() {
        yield* [];
        executed.push(createName);
        throw new Error('Invalid creation arguments must never reach the tool.');
      },
    },
    {
      name: readName,
      description: 'Read the existing ER.',
      inputSchema: { type: 'object' },
      effects: { workspace: 'read' },
      async *execute() {
        yield* [];
        executed.push(readName);
        const file = await workspace.readTextWithMetadata('existing.db.json');
        return { content: file.content };
      },
    },
    {
      name: updateName,
      description: 'Update the selected existing ER.',
      inputSchema: {
        type: 'object',
        properties: { id: { const: 'er-existing' } },
        required: ['id'],
      },
      effects: { workspace: 'write' },
      async *execute() {
        yield* [];
        executed.push(updateName);
        await workspace.writeTextAtomic(
          'existing.db.json',
          '{"id":"er-existing","updated":true}',
          {},
        );
        return { content: 'existing ER updated' };
      },
    },
  ];
  const model = new ScriptedBrowserModel(async (request) => {
    const turn = model.requests.length;
    if (turn === 3) {
      assert.notEqual(request.toolChoice, 'required');
      assert.ok(request.tools.some((tool) => tool.name === updateName));
      const rejected = request.messages.find((message) => message.toolCallId === 'er-call-2');
      assert.equal(rejected?.metadata?.isError, true);
      assert.match(rejected!.content, /required field/);
      assert.ok(request.messages.some((message) => message.toolCallId === 'er-call-1'));
    }
    if (turn > 4)
      return browserStreamEvents([
        { type: 'text_delta', text: 'Existing ER updated; independent work preserved.' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    const name = ['Write', createName, readName, updateName][turn - 1]!;
    return browserStreamEvents([
      { type: 'message_start', messageId: `er-${turn}` },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `er-call-${turn}`,
        name,
        inputDelta: JSON.stringify(
          turn === 2
            ? { expectedNoDesignDocuments: false }
            : turn === 4
              ? { id: 'er-existing' }
              : {},
        ),
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    toolRegistry: { createTools: () => tools },
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      trace: { emit: (event) => traces.push(event) },
      skills: {
        async listSkills() {
          return [
            {
              name: 'er-repair',
              description: 'Edit the existing ER.',
              allowedTools: tools.map((tool) => tool.name),
              userInvocable: true,
            },
          ];
        },
        async loadSkill() {
          return {
            name: 'er-repair',
            description: 'Edit the existing ER.',
            content: 'Read and update the existing ER.',
            allowedTools: tools.map((tool) => tool.name),
            userInvocable: true,
          };
        },
      },
    },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('/er-repair'));
    assert.deepEqual(executed, ['Write', readName, updateName]);
    assert.equal((await workspace.readTextWithMetadata('completed.txt')).content, 'preserved');
    assert.match(
      (await workspace.readTextWithMetadata('existing.db.json')).content,
      /"updated":true/,
    );
    assert.equal(
      events.some((event) => event.type === 'runtime_error'),
      false,
    );
    assert.equal(
      events.some((event) => event.type === 'permission_request'),
      false,
    );
    assert.equal(
      traces.some(
        (event) => event.name === 'writer_acquired' && event.data?.toolName === createName,
      ),
      false,
    );
    assert.equal(
      traces.find(
        (event) =>
          event.category === 'tool' &&
          event.name === 'failed' &&
          event.data?.toolName === createName,
      )?.data?.executed,
      false,
    );
    assert.equal(
      (await session.getMessages()).some(
        (message) => message.metadata?.runtime === 'tool_input_recovery',
      ),
      false,
    );
  } finally {
    await runtime.dispose();
  }
});

test('Pi uses the existing loop guard when ordinary schema errors never make progress', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let executions = 0;
  const model = new ScriptedBrowserModel(async () =>
    browserStreamEvents([
      { type: 'message_start', messageId: `invalid-${model.requests.length}` },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `invalid-${model.requests.length}`,
        name: 'Write',
        inputDelta: '{}',
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]),
  );
  const runtime = await createPiAgentRuntime({
    toolRegistry: recordToolRegistry(() => executions++),
    adapters: { model, workspace, permissions: browserAutoPermission() },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('write a valid value'));
    assert.equal(executions, 0);
    assert.equal(model.requests.length, 24);
    assert.equal(
      events.find((event) => event.type === 'runtime_error')?.code,
      'AGENT_TASK_STALLED',
    );
    assert.ok(
      (await session.getMessages()).some(
        (message) => message.metadata?.runtime === 'tool_loop_diagnosis',
      ),
    );
    assert.equal(
      (await session.getMessages()).some(
        (message) => message.metadata?.runtime === 'tool_input_recovery',
      ),
      false,
    );
  } finally {
    await runtime.dispose();
  }
});

test('Pi gives a later independent invalid call its own directed recovery attempt', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const rawSentinel = 'INTERLEAVED_RAW_PAYLOAD_MUST_NOT_PERSIST';
  let executions = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (model.requests.length === 1 || model.requests.length === 3) {
      return browserStreamEvents([
        { type: 'message_start', messageId: `invalid-write-${model.requests.length}` },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `invalid-write-call-${model.requests.length}`,
          name: 'Write',
          inputDelta: JSON.stringify({ _raw: rawSentinel }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    if (model.requests.length === 2 || model.requests.length === 4) {
      const recoveryMessages = request.messages.filter(
        (message) => message.metadata?.runtime === 'tool_input_recovery',
      );
      assert.equal(recoveryMessages.length, model.requests.length === 2 ? 1 : 2);
      assert.deepEqual(
        request.tools.map((tool) => tool.name),
        ['Write'],
      );
      assert.equal(request.toolChoice, 'required');
      if (recoveryMessages.length === 2) {
        assert.notEqual(
          recoveryMessages[0]?.metadata?.recoveryGroupId,
          recoveryMessages[1]?.metadata?.recoveryGroupId,
        );
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: `valid-write-${model.requests.length}` },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `valid-write-call-${model.requests.length}`,
          name: 'Write',
          inputDelta: JSON.stringify({ value: `accepted-${model.requests.length}` }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'independent-recoveries-done' },
      { type: 'text_delta', text: 'done' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    toolRegistry: recordToolRegistry(() => {
      executions += 1;
    }),
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('interleave invalid and valid tools'));

  assert.equal(model.requests.length, 5);
  assert.equal(executions, 2);
  assert.equal(
    events.some((event) => event.type === 'runtime_error'),
    false,
  );
  assert.deepEqual(
    events.filter((event) => event.type === 'tool_use_start').map((event) => event.toolName),
    ['Write', 'Write'],
  );
  assert.doesNotMatch(JSON.stringify(events), new RegExp(rawSentinel));
  assert.doesNotMatch(JSON.stringify(await session.getMessages()), new RegExp(rawSentinel));
  await runtime.dispose();
});

test('Pi retries a length-truncated tool turn without exposing a tool card', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let executions = 0;
  const model = new ScriptedBrowserModel(async () => {
    if (model.requests.length <= 2) {
      return browserStreamEvents([
        { type: 'message_start', messageId: `length-tool-${model.requests.length}` },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `record-length-${model.requests.length}`,
          name: 'Write',
          inputDelta: '{"value":"accepted"}',
        },
        {
          type: 'message_stop',
          stopReason: model.requests.length === 1 ? 'length' : 'tool_calls',
        },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'length-done' },
      { type: 'text_delta', text: 'done' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    toolRegistry: recordToolRegistry(() => {
      executions += 1;
    }),
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('record after truncation'));

  assert.equal(executions, 1);
  assert.deepEqual(
    events.filter((event) => event.type === 'tool_use_start').map((event) => event.toolUseId),
    ['record-length-2'],
  );
  const messages = await session.getMessages();
  assert.equal(
    messages.some((message) => message.toolCalls?.some((call) => call.id === 'record-length-1')),
    false,
  );
  await runtime.dispose();
});

for (const stopReason of ['max_tokens', 'max_output_tokens'] as const) {
  test(`Pi routes ${stopReason} before parsing or executing partial tool input`, async () => {
    const workspace = createMemoryWorkspaceAdapter();
    let executions = 0;
    const model = new ScriptedBrowserModel(async () => {
      if (model.requests.length === 1) {
        return browserStreamEvents([
          { type: 'message_start', messageId: `${stopReason}-partial-tool` },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: `${stopReason}-partial-call`,
            name: 'Write',
            inputDelta: '{"value":',
          },
          { type: 'message_stop', stopReason },
        ]);
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: `${stopReason}-continued` },
        { type: 'text_delta', text: 'continued safely' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    });
    const runtime = await createPiAgentRuntime({
      toolRegistry: recordToolRegistry(() => {
        executions += 1;
      }),
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('continue after output limit'));

    assert.equal(model.requests.length, 2);
    assert.equal(executions, 0);
    assert.equal(
      events.some((event) => event.type === 'tool_use_start'),
      false,
    );
    assert.match(JSON.stringify(events.at(-1)), /continued safely/);
    await runtime.dispose();
  });
}

test('Pi keeps output-token recovery independent from tool-input recovery', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let executions = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (model.requests.length === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'independent-invalid-tool' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'independent-invalid-tool-call',
          name: 'Write',
          inputDelta: '{"value":',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    if (model.requests.length === 2) {
      assert.equal(request.toolChoice, 'required');
      return browserStreamEvents([
        { type: 'message_start', messageId: 'independent-valid-tool' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'independent-valid-tool-call',
          name: 'Write',
          inputDelta: '{"value":"accepted"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    if (model.requests.length === 3) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'independent-output-limit' },
        { type: 'text_delta', text: 'partial response' },
        { type: 'message_stop', stopReason: 'max_tokens' },
      ]);
    }
    assert.ok(
      request.messages.some(
        (message) => message.metadata?.runtime === 'max_output_tokens_recovery',
      ),
    );
    return browserStreamEvents([
      { type: 'message_start', messageId: 'independent-output-recovered' },
      { type: 'text_delta', text: 'completed after both recoveries' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    toolRegistry: recordToolRegistry(() => {
      executions += 1;
    }),
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('exercise independent recoveries'));

  assert.equal(model.requests.length, 4);
  assert.equal(executions, 1);
  assert.equal(
    events.some((event) => event.type === 'runtime_error'),
    false,
  );
  assert.match(JSON.stringify(events.at(-1)), /completed after both recoveries/);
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

test('Pi executes a delta plus terminal snapshot tool call exactly once', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let executions = 0;
  const model = new ScriptedBrowserModel(async () => {
    if (model.requests.length === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'snapshot-write' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'snapshot-write-call',
          name: 'Write',
          inputDelta: '{"value":',
          inputMode: 'append',
          source: 'delta',
        },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'snapshot-write-call',
          name: 'Write',
          inputDelta: '{"value":"accepted"}',
          inputMode: 'snapshot',
          source: 'message',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'snapshot-write-done' },
      { type: 'text_delta', text: 'done' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    toolRegistry: recordToolRegistry(() => {
      executions += 1;
    }),
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('record snapshot once'));

  assert.equal(executions, 1);
  assert.equal(events.filter((event) => event.type === 'tool_use_start').length, 1);
  assert.equal(model.requests.length, 2);
  await runtime.dispose();
});

test('Pi does not retry a malformed tool stream whose tool identity is missing', async () => {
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

test('ToolSearch recognizes visible Pi tools without activating unrelated schemas', async () => {
  const model = new ScriptedBrowserModel(async () =>
    browserStreamEvents(
      model.requests.length === 1
        ? [
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'search-visible',
              name: 'ToolSearch',
              inputDelta: JSON.stringify({ query: 'Read、Glob（MCP workspace）' }),
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]
        : [
            { type: 'text_delta', text: 'Done' },
            { type: 'message_stop', stopReason: 'end_turn' },
          ],
    ),
  );
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace: createMemoryWorkspaceAdapter(),
      permissions: browserAutoPermission(),
    },
    toolRegistry: {
      createTools: (context) => [
        ...createToolPool(context),
        {
          name: 'mcp__workspace__write',
          description: 'MCP workspace operation',
          inputSchema: { type: 'object' },
          effects: { workspace: 'write' },
          async *execute() {
            yield* [];
            throw new Error('Must not execute');
          },
        },
      ],
    },
  });
  try {
    const session = await runtime.createSession({ cwd: '/workspace' });
    const events = await collectBrowserEvents(session.send('Discover visible tools'));
    assert.deepEqual(
      events.filter((event) => event.type === 'result' && event.isError),
      [],
    );
    assert.equal(model.requests.length, 2);
    const names = model.requests.map((request) => request.tools.map((tool) => tool.name));
    assert.deepEqual(names[1], names[0]);
    assert.ok(!names[1].includes('mcp__workspace__write'));
    assert.ok(
      model.requests[1].messages.some(
        (message) =>
          message.role === 'tool' && String(message.content).includes('Already available'),
      ),
    );
  } finally {
    await runtime.dispose();
  }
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
      assert.equal(activated.length, 1);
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
  const createTestRuntime = (requestModel: ModelAdapter) =>
    createPiAgentRuntime({
      adapters: {
        model: requestModel,
        workspace,
        permissions: browserAutoPermission(),
      },
      toolRegistry: registry,
      toolActivation: { maxActivatedTools: 8 },
    });
  const allVisibleModel = new ScriptedBrowserModel(async () =>
    browserStreamEvents([
      { type: 'text_delta', text: 'complete' },
      { type: 'message_stop', stopReason: 'stop' },
    ]),
  );
  const runtime = await createTestRuntime(model);
  const allVisibleRuntime = await createTestRuntime(allVisibleModel);
  try {
    const text = 'use the specialized Locode tool';
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    await collectBrowserEvents(session.send(text));
    const allVisibleSession = await allVisibleRuntime.createSession({ cwd: workspace.cwd() });
    await collectBrowserEvents(
      allVisibleSession.send({ text, executionPolicy: { allowedTools: ['*'] } }),
    );

    assert.equal(allVisibleModel.requests.length, 1);
    const initialTools = model.requests[0]!.tools;
    const completeTools = allVisibleModel.requests[0]!.tools;
    const specializedNames = new Set(specializedTools.map((tool) => tool.name));
    assert.equal(
      initialTools.some((tool) => specializedNames.has(tool.name)),
      false,
    );
    assert.equal(new Set(initialTools.map((tool) => tool.name)).size, initialTools.length);
    assert.equal(new Set(completeTools.map((tool) => tool.name)).size, completeTools.length);
    assert.deepEqual(
      completeTools.filter((tool) => !specializedNames.has(tool.name)),
      initialTools,
    );
    assert.deepEqual(
      completeTools.filter((tool) => specializedNames.has(tool.name)),
      specializedTools.map(({ name, description, inputSchema }) => ({
        name,
        description,
        inputSchema,
      })),
    );
    assert.equal(completeTools.length, initialTools.length + specializedTools.length);

    // Compare the same complete request field; the baseline includes the same
    // common tools and ToolSearch overhead, rather than only specialized definitions.
    const initialSchemaChars = JSON.stringify(initialTools).length;
    const completeSchemaChars = JSON.stringify(completeTools).length;
    assert.equal(
      initialSchemaChars < completeSchemaChars * 0.6,
      true,
      JSON.stringify({ initialSchemaChars, completeSchemaChars }),
    );
    assert.equal(specializedExecutionCount, 1);
  } finally {
    await runtime.dispose();
    await allVisibleRuntime.dispose();
  }
});

test('Pi loads the real schema and retries an exact registered tool called before activation', async () => {
  let executionCount = 0;
  const hiddenTool: RuntimeTool = {
    name: 'mcp__locode_application_map__validate',
    description: 'Validate a Locode application map proposal.',
    effects: { workspace: 'none' },
    inputSchema: {
      type: 'object',
      properties: { revision: { type: 'number' } },
      required: ['revision'],
      additionalProperties: false,
    },
    // eslint-disable-next-line require-yield
    async *execute(input) {
      executionCount += 1;
      return { content: `validated-${String((input as { revision: number }).revision)}` };
    },
  };
  const registry: ToolRegistry = {
    createTools(context) {
      return [...createToolPool(context), hiddenTool];
    },
  };
  const model = new ScriptedBrowserModel(async (request) => {
    if (model.requests.length === 1) {
      assert.equal(
        request.tools.some((tool) => tool.name === hiddenTool.name),
        false,
      );
      return browserStreamEvents([
        { type: 'message_start', messageId: 'premature-hidden-call' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'premature_validate',
          name: hiddenTool.name,
          inputDelta: '{"revision":12}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    if (model.requests.length === 2) {
      assert.deepEqual(
        request.tools.map((tool) => tool.name),
        [hiddenTool.name],
      );
      return browserStreamEvents([
        { type: 'message_start', messageId: 'recovered-hidden-call' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'recovered_validate',
          name: hiddenTool.name,
          inputDelta: '{"revision":12}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'done' },
      { type: 'text_delta', text: 'validation complete' },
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
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('validate the application map'));

  assert.equal(executionCount, 1);
  assert.equal(
    events.some((event) => event.type === 'result' && event.isError),
    false,
  );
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

test('Pi preloads a per-send Skill and exposes only execution-policy tools for that turn', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let skillLoads = 0;
  const skills: SkillProvider = {
    async listSkills() {
      return [{ name: 'map-plan', description: 'Plan one map node.' }];
    },
    async loadSkill() {
      skillLoads += 1;
      return {
        name: 'map-plan',
        description: 'Plan one map node.',
        content: 'Use the progressive map-plan workflow.',
        allowedTools: ['AllowedPlanTool', 'BlockedOrdinaryStage'],
      };
    },
  };
  const tool = (name: string): RuntimeTool => ({
    name,
    description: name,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async *execute() {
      yield* [];
      return { content: 'ok' };
    },
  });
  let modelCalls = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    modelCalls += 1;
    if (modelCalls === 1) {
      assert.equal(
        request.messages.some(
          (message) =>
            message.role === 'user' && message.content === 'Use the progressive map-plan workflow.',
        ),
        true,
      );
      assert.deepEqual(
        request.tools.map((item) => item.name),
        ['AllowedPlanTool'],
      );
    } else {
      assert.deepEqual(
        request.tools.map((item) => item.name),
        ['ToolSearch'],
      );
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'policy-done' },
      { type: 'text_delta', text: 'done' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    adapters: { model, workspace, permissions: browserAutoPermission(), skills },
    toolRegistry: {
      createTools: () => [tool('AllowedPlanTool'), tool('BlockedOrdinaryStage')],
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(
    session.send({
      text: 'plan the map',
      executionPolicy: {
        preloadSkills: ['map-plan'],
        allowedTools: ['AllowedPlanTool'],
      },
    }),
  );
  await collectBrowserEvents(session.send('normal turn'));

  assert.equal(skillLoads, 1);
  assert.equal(modelCalls, 2);
  assert.equal(
    events.some((event) => event.type === 'skill_start'),
    true,
  );
  assert.equal(events.at(-1)?.type, 'result');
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

test('Pi compaction keeps retained paths exact while discarding references at a budget cut', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const storage = createMemoryStorageAdapter();
  const path = '/workspace/Design  Notes/Schema.JSON';
  await storage.writeTranscript?.(
    'pi_path_fidelity',
    [
      {
        id: 'source',
        role: 'user',
        content: `Read ${path}\n/workspace/${'LongName'.repeat(120)}.md`,
      },
      { id: 'answer', role: 'assistant', content: 'Source inspected.' },
      { id: 'latest', role: 'user', content: 'Continue the task.' },
    ],
    { cwd: workspace.cwd(), engineId: 'pi' },
  );
  const runtime = await createPiAgentRuntime({
    adapters: {
      model: new ScriptedBrowserModel(async () => browserStreamEvents([])),
      workspace,
      storage,
      permissions: browserAutoPermission(),
    },
  });
  try {
    const session = await runtime.createSession({
      cwd: workspace.cwd(),
      sessionId: 'pi_path_fidelity',
      resume: true,
    });
    await session.compact({ keepLastMessages: 2 });
    const summary = (await session.getMessages())[0];
    assert.equal(summary?.metadata?.runtime, 'pi_compaction');
    assert.equal(summary?.content.includes(path), true);
    assert.equal(summary?.content.includes('LongName'), false);
  } finally {
    await runtime.dispose();
  }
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

test('Pi runs a typed sub-agent with isolated context and exposes session controls', async () => {
  const workspace = createMemoryWorkspaceAdapter({
    '/workspace/src/value.ts': 'export const value = 1;\n',
  });
  const traceEvents: AgentTraceEvent[] = [];
  let foregroundTurns = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      assert.equal(request.messages.length, 1);
      assert.equal(request.metadata.priority, 'subagent');
      assert.equal(request.model, 'main-model');
      assert.match(request.system, /read-only exploration sub-agent/);
      const contextPack = JSON.parse(request.messages[0]!.content) as {
        referencedPaths?: string[];
        contextSummary?: string;
      };
      assert.deepEqual(contextPack.referencedPaths, ['src/value.ts']);
      assert.equal(contextPack.contextSummary, 'The value export is the only relevant context.');
      return browserStreamEvents([
        { type: 'message_start', messageId: 'pi-child-result' },
        { type: 'text_delta', text: 'child inspected one file' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    }
    foregroundTurns += 1;
    if (foregroundTurns === 1) {
      const agentSchema = request.tools?.find((tool) => tool.name === 'Agent')?.inputSchema as
        | {
            properties?: Record<string, unknown>;
          }
        | undefined;
      assert.equal(Boolean(agentSchema?.properties?.referenced_paths), true);
      assert.equal(Boolean(agentSchema?.properties?.context_summary), true);
      return browserStreamEvents([
        { type: 'message_start', messageId: 'pi-parent-delegate' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'pi-agent-call',
          name: 'Agent',
          inputDelta: JSON.stringify({
            subagent_type: 'explore',
            description: 'inspect value',
            prompt: 'Inspect src/value.ts and report the exported value.',
            model: 'unknown-cross-provider-model',
            referenced_paths: ['src/value.ts'],
            context_summary: 'The value export is the only relevant context.',
            access: 'read',
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'pi-parent-final' },
      { type: 'text_delta', text: 'parent used bounded child result' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    subagents: { enabled: true, availableModels: ['main-model'] },
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
      trace: { emit: (event) => traceEvents.push(event) },
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd(), model: 'main-model' });
  const events = await collectBrowserEvents(
    session.send({
      text: 'delegate inspection',
      trace: {
        traceId: 'trace-pi-agent',
        runId: 'run-pi-agent',
        rootRunId: 'run-pi-agent',
        level: 'metadata',
      },
    }),
  );
  const start = events.find((event) => event.type === 'subagent_start');
  const result = events.find((event) => event.type === 'subagent_result');
  assert.equal(start?.type, 'subagent_start');
  assert.equal(start?.type === 'subagent_start' ? start.runId?.startsWith('subrun_') : false, true);
  assert.equal(start?.type === 'subagent_start' ? start.access : undefined, 'read');
  assert.deepEqual(start?.type === 'subagent_start' ? start.writeScopes : undefined, []);
  assert.equal(
    result?.type === 'subagent_result' ? result.result : undefined,
    'child inspected one file',
  );
  const runs = session.listSubagents('run-pi-agent');
  assert.equal(runs.length, 1);
  assert.equal(runs[0]?.state, 'completed');
  assert.equal(runs[0]?.access, 'read');
  assert.equal((await session.readSubagentTranscript(runs[0]!.agentId)).length > 0, true);
  assert.equal(
    traceEvents.some(
      (event) =>
        event.category === 'scheduler' &&
        event.name === 'subagent.model.fallback' &&
        event.data?.requestedModel === 'unknown-cross-provider-model',
    ),
    true,
  );
  await runtime.dispose();
});

test('Pi stops a Locode page writer before turn 6 while rereading repeated resources', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let foregroundTurns = 0;
  let childTurns = 0;
  let resourceLoads = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      childTurns += 1;
      return browserStreamEvents([
        { type: 'message_start', messageId: `pi-page-child-${childTurns}` },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `pi-page-resource-${childTurns}`,
          name: 'ReadSkillResource',
          inputDelta: '{"uri":"skill://locode/page"}',
        },
        {
          type: 'message_stop',
          stopReason: 'tool_calls',
          usage: { input_tokens: 10, cache_read_input_tokens: 4, output_tokens: 1 },
        },
      ]);
    }
    foregroundTurns += 1;
    if (foregroundTurns === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'pi-page-parent-delegate' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'pi-page-agent',
          name: 'Agent',
          inputDelta: JSON.stringify({
            subagent_type: 'locode-page-writer',
            description: 'generate page',
            prompt: 'Generate pages/dashboard.page.json.',
            access: 'write',
            write_scopes: ['pages/dashboard.page.json'],
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'pi-page-parent-done' },
      { type: 'text_delta', text: 'page writer stopped safely' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    subagents: { enabled: true },
    skillResources: {
      async listResources() {
        return [{ uri: 'skill://locode/page' }];
      },
      async readResource(uri) {
        resourceLoads += 1;
        return { uri, resource: 'compact page guidance' };
      },
    },
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
      agents: {
        async listAgents() {
          return [
            {
              name: 'locode-page-writer',
              description: 'Generate one Locode page.',
              prompt: 'Write one page, then validate and diff it.',
              tools: ['ReadSkillResource', 'Write'],
              source: 'managed',
              access: 'write',
              maxTurns: 10,
              maxRunMs: 360_000,
              resourceReadLimit: 8,
              firstWriteReminderTurn: 4,
              stallWithoutWriteTurn: 6,
            },
          ];
        },
      },
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('delegate a page'));
  const [run] = session.listSubagents();

  assert.equal(childTurns, 5, JSON.stringify({ run, events }, null, 2));
  assert.equal(resourceLoads, 5);
  assert.equal(run?.state, 'incomplete');
  assert.equal(run?.result?.errorCode, 'AGENT_STALLED_BEFORE_WRITE');
  assert.deepEqual(run?.result?.metrics, {
    turns: 6,
    modelRequests: 5,
    modelDurationMs: run?.result?.metrics?.modelDurationMs,
    resourceReads: 5,
    uniqueResourceReads: 1,
    duplicateResourceReads: 4,
    contextPackResources: 0,
    contextLoads: 0,
    writeCalls: 0,
    editCalls: 0,
    submitAttempts: 0,
    submitRejected: 0,
    submitSucceeded: 0,
    schemaIssueCount: 0,
    validateCalls: 0,
    validateSucceeded: 0,
    diffCalls: 0,
    diffSucceeded: 0,
    permissionWaitCount: 0,
    permissionWaitMs: 0,
    phase: 'loading_context',
  });
  assert.equal(run?.result?.usage?.inputTokens, 50);
  assert.equal(run?.result?.usage?.inputCacheTokens, 20);
  assert.equal(run?.result?.usage?.outputTokens, 5);
  assert.match(run?.result?.summary ?? '', /未发生文件写入/);
  assert.equal(
    events.some(
      (event) =>
        event.type === 'subagent_result' &&
        event.isError === false &&
        event.result.includes('未发生文件写入'),
    ),
    true,
  );
  await runtime.dispose();
});

for (const scenario of [
  {
    name: 'retries a failed resource read successfully',
    versions: [new Error('temporary failure'), 'recovered body'],
  },
  {
    name: 'observes resource versions A to B to A',
    versions: ['version A', 'version B', 'version A'],
  },
]) {
  test(`Pi ${scenario.name} while enforcing the distinct-resource budget`, async () => {
    const workspace = createMemoryWorkspaceAdapter();
    const uri = 'skill://sample/references/rules.md';
    const otherUri = 'skill://sample/references/other.md';
    const readUris = [...scenario.versions.map(() => uri), otherUri, uri];
    const lastBody = scenario.versions.at(-1) as string;
    const expectedBodies = [
      ...scenario.versions.map((value) =>
        value instanceof Error ? `Skill resource read failed: ${value.message}` : value,
      ),
      'Resource read budget exhausted (1 distinct resources). Write the target file now.',
      lastBody,
    ];
    let foregroundTurns = 0;
    let childTurns = 0;
    const providerUris: string[] = [];
    const model = new ScriptedBrowserModel(async (request) => {
      if (request.metadata?.subagent === true) {
        childTurns += 1;
        if (childTurns > 1) {
          const previous = request.messages.filter((message) => message.role === 'tool').at(-1);
          assert.equal(previous?.toolCallId, `resource-${childTurns - 1}`);
          assert.equal(previous?.content, expectedBodies[childTurns - 2]);
          assert.equal(
            previous?.metadata?.isError,
            previous?.content.startsWith('Resource read budget') ||
              previous?.content.startsWith('Skill resource read failed'),
          );
        }
        if (childTurns <= readUris.length) {
          return browserStreamEvents([
            { type: 'message_start', messageId: `reader-turn-${childTurns}` },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: `resource-${childTurns}`,
              name: 'ReadSkillResource',
              inputDelta: JSON.stringify({ uri: readUris[childTurns - 1] }),
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]);
        }
      } else if (++foregroundTurns === 1) {
        return browserStreamEvents([
          { type: 'message_start', messageId: 'delegate-reader' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'reader',
            name: 'Agent',
            inputDelta: JSON.stringify({
              subagent_type: 'resource-reader',
              description: 'read current references',
              prompt: 'Read the requested reference versions.',
              access: 'read',
            }),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: 'reader-done' },
        { type: 'text_delta', text: 'reference reads complete' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    });
    const runtime = await createPiAgentRuntime({
      subagents: { enabled: true },
      skillResources: {
        async listResources() {
          return [{ uri }, { uri: otherUri }];
        },
        async readResource(requestedUri) {
          providerUris.push(requestedUri);
          const value = scenario.versions[providerUris.length - 1] ?? lastBody;
          if (value instanceof Error) throw value;
          return { uri: requestedUri, resource: value };
        },
      },
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
        agents: {
          async listAgents() {
            return [
              {
                name: 'resource-reader',
                description: 'Read current reference contents.',
                prompt: 'Read references.',
                tools: ['ReadSkillResource'],
                access: 'read',
                source: 'managed',
                maxTurns: 10,
                resourceReadLimit: 1,
              },
            ];
          },
        },
      },
    });
    try {
      const session = await runtime.createSession({ cwd: workspace.cwd() });
      await collectBrowserEvents(session.send('delegate reference reads'));
      const [run] = session.listSubagents();
      assert.equal(run?.state, 'completed', JSON.stringify(run?.result));
      assert.deepEqual(providerUris, Array(scenario.versions.length + 1).fill(uri));
      assert.equal(run?.result?.metrics?.resourceReads, readUris.length);
      assert.equal(run?.result?.metrics?.uniqueResourceReads, 1);
      assert.equal(run?.result?.metrics?.duplicateResourceReads, scenario.versions.length);
      const transcript = await session.readSubagentTranscript(run!.agentId);
      assert.deepEqual(
        transcript
          .filter((message) => message.role === 'tool' && message.name === 'ReadSkillResource')
          .map((message) => message.content),
        expectedBodies,
      );
    } finally {
      await runtime.dispose();
    }
  });
}

test('Pi checkpoints a child assistant and tool batch before the next model turn blocks', async () => {
  const workspace = createMemoryWorkspaceAdapter({
    '/workspace/src/value.ts': 'export const value = 1;\n',
  });
  const storage = createMemoryStorageAdapter();
  let foregroundTurns = 0;
  let childTurns = 0;
  let resolveBlockedTurn!: () => void;
  const blockedTurnStarted = new Promise<void>((resolve) => {
    resolveBlockedTurn = resolve;
  });
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      childTurns += 1;
      if (childTurns === 1) {
        return browserStreamEvents([
          { type: 'message_start', messageId: 'checkpoint-child-read' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'checkpoint-child-read-call',
            name: 'Read',
            inputDelta: JSON.stringify({ file_path: 'src/value.ts' }),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      }
      resolveBlockedTurn();
      return (async function* waitForCancel() {
        yield* [];
        await new Promise<void>((resolve) => {
          if (request.signal?.aborted) {
            resolve();
            return;
          }
          request.signal?.addEventListener('abort', () => resolve(), { once: true });
        });
        throw Object.assign(new Error('child canceled while its next turn was blocked'), {
          name: 'AbortError',
        });
      })();
    }
    foregroundTurns += 1;
    if (foregroundTurns === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'checkpoint-parent-delegate' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'checkpoint-parent-agent-call',
          name: 'Agent',
          inputDelta: JSON.stringify({
            subagent_type: 'explore',
            description: 'checkpoint child progress',
            prompt: 'Read src/value.ts, then continue inspecting until canceled.',
            access: 'read',
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'checkpoint-parent-final' },
      { type: 'text_delta', text: 'child cancellation handled' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    subagents: { enabled: true },
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage,
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const send = collectBrowserEvents(
    session.send({
      text: 'delegate and checkpoint the child',
      trace: {
        traceId: 'trace-pi-child-checkpoint',
        runId: 'run-pi-child-checkpoint',
        rootRunId: 'run-pi-child-checkpoint',
        level: 'metadata',
      },
    }),
  );

  await blockedTurnStarted;
  const run = session.listSubagents('run-pi-child-checkpoint')[0]!;
  const checkpoint = await storage.readSidechainTranscript(run.agentId);
  assert.deepEqual(
    checkpoint.map((message) => message.role),
    ['user', 'assistant', 'tool'],
  );
  assert.equal(
    checkpoint.some(
      (message) => message.role === 'tool' && message.toolCallId === 'checkpoint-child-read-call',
    ),
    true,
  );

  assert.equal(session.cancelSubagent(run.runId, 'checkpoint regression cancellation'), true);
  const events = await send;
  assert.equal(
    events.some(
      (event) =>
        event.type === 'result' &&
        event.isError === false &&
        event.text === 'child cancellation handled',
    ),
    true,
  );
  await runtime.dispose();
});

test('Pi child checkpoint storage failures are traced without failing the parent run', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const baseStorage = createMemoryStorageAdapter();
  const traceEvents: AgentTraceEvent[] = [];
  let foregroundTurns = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'checkpoint-failure-child' },
        { type: 'text_delta', text: 'child completed despite storage failure' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    }
    foregroundTurns += 1;
    if (foregroundTurns === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'checkpoint-failure-parent-delegate' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'checkpoint-failure-agent-call',
          name: 'Agent',
          inputDelta: JSON.stringify({
            subagent_type: 'explore',
            description: 'survive checkpoint failure',
            prompt: 'Return a concise result.',
            access: 'read',
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'checkpoint-failure-parent-final' },
      { type: 'text_delta', text: 'parent completed after checkpoint failure' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    subagents: { enabled: true },
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: {
        ...baseStorage,
        async appendSidechainTranscript() {
          throw new Error('simulated sidechain storage failure');
        },
      },
      trace: { emit: (event) => traceEvents.push(event) },
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(session.send('delegate despite storage failure'));

  assert.equal(
    events.some(
      (event) =>
        event.type === 'result' &&
        event.isError === false &&
        event.text === 'parent completed after checkpoint failure',
    ),
    true,
  );
  assert.equal(
    traceEvents.some(
      (event) =>
        event.category === 'checkpoint' &&
        event.name === 'failed' &&
        event.data?.kind === 'subagent',
    ),
    true,
  );
  await runtime.dispose();
});

test('Pi falls back when a configured role model is outside the provider model allowlist', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const traceEvents: AgentTraceEvent[] = [];
  let foregroundTurns = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      assert.equal(request.model, 'main-model');
      return browserStreamEvents([
        { type: 'message_start', messageId: 'pi-role-child' },
        { type: 'text_delta', text: 'role fallback worked' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    }
    foregroundTurns += 1;
    if (foregroundTurns === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'pi-role-parent-delegate' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'pi-role-agent-call',
          name: 'Agent',
          inputDelta: JSON.stringify({
            subagent_type: 'explore',
            description: 'test role fallback',
            prompt: 'Inspect with the configured role model.',
            access: 'read',
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'pi-role-parent-final' },
      { type: 'text_delta', text: 'done' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    subagents: {
      enabled: true,
      availableModels: ['main-model'],
      roleModels: { explore: 'unavailable-role-model' },
    },
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
      trace: { emit: (event) => traceEvents.push(event) },
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd(), model: 'main-model' });
  await collectBrowserEvents(
    session.send({
      text: 'delegate with role model',
      trace: {
        traceId: 'trace-pi-role-fallback',
        runId: 'run-pi-role-fallback',
        rootRunId: 'run-pi-role-fallback',
        level: 'metadata',
      },
    }),
  );
  assert.equal(
    traceEvents.some(
      (event) =>
        event.category === 'scheduler' &&
        event.name === 'subagent.model.fallback' &&
        event.data?.requestedModel === 'unavailable-role-model',
    ),
    true,
  );
  await runtime.dispose();
});

test('Claude runs the same typed sub-agent protocol and session controls', async () => {
  const workspace = createMemoryWorkspaceAdapter({
    '/workspace/src/value.ts': 'export const value = 1;\n',
  });
  const storage = createMemoryStorageAdapter();
  let foregroundTurns = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      assert.equal(request.messages.length, 1);
      assert.equal(request.metadata.priority, 'subagent');
      return browserStreamEvents([
        { type: 'message_start', messageId: 'claude-child-result' },
        { type: 'text_delta', text: 'claude child inspected one file' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    }
    foregroundTurns += 1;
    if (foregroundTurns === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'claude-parent-delegate' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'claude-agent-call',
          name: 'Agent',
          inputDelta: JSON.stringify({
            subagent_type: 'explore',
            description: 'inspect value',
            prompt: 'Inspect src/value.ts and report the exported value.',
            access: 'read',
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'claude-parent-final' },
      { type: 'text_delta', text: 'claude parent used bounded child result' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createClaudeCodeAgentRuntime({
    subagents: { enabled: true },
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage,
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(
    session.send({
      text: 'delegate inspection',
      trace: {
        traceId: 'trace-claude-agent',
        runId: 'run-claude-agent',
        rootRunId: 'run-claude-agent',
        level: 'metadata',
      },
    }),
  );
  const start = events.find((event) => event.type === 'subagent_start');
  const result = events.find((event) => event.type === 'subagent_result');
  assert.equal(start?.type, 'subagent_start');
  assert.equal(
    result?.type === 'subagent_result' ? result.result : undefined,
    'claude child inspected one file',
  );
  const runs = session.listSubagents('run-claude-agent');
  assert.equal(runs.length, 1);
  assert.equal(runs[0]?.state, 'completed');
  assert.equal((await session.readSubagentTranscript(runs[0]!.agentId)).length > 0, true);
  await runtime.dispose();
});

test('Pi cancels only the failed root background child and rejects its permission waiter', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const traceEvents: AgentTraceEvent[] = [];
  let foregroundTurns = 0;
  let childPermissionRequestId = '';
  let signalChildPermission!: () => void;
  const childPermissionReached = new Promise<void>((resolve) => {
    signalChildPermission = () => resolve();
  });
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'pi-orphan-child-write' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'pi-orphan-child-write-call',
          name: 'Write',
          inputDelta: JSON.stringify({
            file_path: 'src/orphan.txt',
            content: 'must not be written',
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    foregroundTurns += 1;
    if (foregroundTurns === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'pi-orphan-parent-delegate' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'pi-orphan-parent-agent-call',
          name: 'Agent',
          inputDelta: JSON.stringify({
            subagent_type: 'writer',
            description: 'wait for scoped write',
            prompt: 'Write src/orphan.txt after permission.',
            access: 'write',
            write_scopes: ['src'],
            run_in_background: true,
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    await childPermissionReached;
    const diagnostics = {
      requestId: 'pi-orphan-parent-failure',
      transportEnd: 'network_error' as const,
      protocolOutcome: 'provider_failed' as const,
      bytesReceived: 0,
      transportChunkCount: 0,
      frameCount: 0,
      malformedFrameCount: 0,
      sawProtocolTerminal: false,
    };
    const error = createStructuredModelError({
      code: MODEL_PROVIDER_FAILED_CODE,
      message: 'parent provider disconnected',
      source: 'transport',
      retryable: true,
      diagnostics,
    });
    return browserStreamEvents([{ type: 'error', error, diagnostics }]);
  });
  const runtime = await createPiAgentRuntime({
    subagents: { enabled: true },
    adapters: {
      model,
      workspace,
      permissions: {
        async decide(request) {
          if (request.runId?.startsWith('subrun_')) {
            childPermissionRequestId = request.requestId;
            signalChildPermission();
            return { behavior: 'ask', message: 'Confirm child write' };
          }
          return { behavior: 'allow' };
        },
      },
      storage: createMemoryStorageAdapter(),
      trace: { emit: (event) => traceEvents.push(event) },
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(
    session.send({
      text: 'delegate then fail',
      trace: {
        traceId: 'trace-pi-orphan-cleanup',
        runId: 'run-pi-orphan-cleanup',
        rootRunId: 'run-pi-orphan-cleanup',
        level: 'metadata',
      },
    }),
  );

  assert.equal(events.at(-1)?.type === 'result' ? events.at(-1)?.isError : undefined, true);
  const run = session.listSubagents('run-pi-orphan-cleanup')[0]!;
  assert.equal(run.state, 'canceled');
  assert.equal(run.result?.errorCode, 'AGENT_CANCELED');
  assert.equal(childPermissionRequestId.length > 0, true);
  await assert.rejects(
    session.resolvePermission(childPermissionRequestId, { behavior: 'allow' }),
    /No pending permission request/,
  );
  assert.equal(
    traceEvents.some(
      (event) =>
        event.name === 'parent_failed_cleanup' &&
        event.context.rootRunId === 'run-pi-orphan-cleanup',
    ),
    true,
  );
  assert.equal((await workspace.stat('/workspace/src/orphan.txt')).exists, false);
  await runtime.dispose();
});

test('Claude cancels a failed root background child and clears its permission waiter', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const traceEvents: AgentTraceEvent[] = [];
  let foregroundTurns = 0;
  let childPermissionRequestId = '';
  let signalChildPermission!: () => void;
  const childPermissionReached = new Promise<void>((resolve) => {
    signalChildPermission = () => resolve();
  });
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'claude-orphan-child-write' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'claude-orphan-child-write-call',
          name: 'Write',
          inputDelta: JSON.stringify({
            file_path: 'src/orphan.txt',
            content: 'must not be written',
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    foregroundTurns += 1;
    if (foregroundTurns === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'claude-orphan-parent-delegate' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'claude-orphan-parent-agent-call',
          name: 'Agent',
          inputDelta: JSON.stringify({
            subagent_type: 'writer',
            description: 'wait for scoped write',
            prompt: 'Write src/orphan.txt after permission.',
            access: 'write',
            write_scopes: ['src'],
            run_in_background: true,
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    await childPermissionReached;
    const diagnostics = {
      requestId: 'claude-orphan-parent-failure',
      transportEnd: 'network_error' as const,
      protocolOutcome: 'provider_failed' as const,
      bytesReceived: 0,
      transportChunkCount: 0,
      frameCount: 0,
      malformedFrameCount: 0,
      sawProtocolTerminal: false,
    };
    const error = createStructuredModelError({
      code: MODEL_PROVIDER_FAILED_CODE,
      message: 'parent provider disconnected',
      source: 'transport',
      retryable: true,
      diagnostics,
    });
    return browserStreamEvents([{ type: 'error', error, diagnostics }]);
  });
  const runtime = await createClaudeCodeAgentRuntime({
    subagents: { enabled: true },
    adapters: {
      model,
      workspace,
      permissions: {
        async decide(request) {
          if (request.runId?.startsWith('subrun_')) {
            childPermissionRequestId = request.requestId;
            signalChildPermission();
            return { behavior: 'ask', message: 'Confirm child write' };
          }
          return { behavior: 'allow' };
        },
      },
      storage: createMemoryStorageAdapter(),
      trace: { emit: (event) => traceEvents.push(event) },
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(
    session.send({
      text: 'delegate then fail',
      trace: {
        traceId: 'trace-claude-orphan-cleanup',
        runId: 'run-claude-orphan-cleanup',
        rootRunId: 'run-claude-orphan-cleanup',
        level: 'metadata',
      },
    }),
  );

  assert.equal(events.at(-1)?.type === 'result' ? events.at(-1)?.isError : undefined, true);
  const run = session.listSubagents('run-claude-orphan-cleanup')[0]!;
  assert.equal(run.state, 'canceled');
  assert.equal(run.result?.errorCode, 'AGENT_CANCELED');
  assert.equal(childPermissionRequestId.length > 0, true);
  await assert.rejects(
    session.resolvePermission(childPermissionRequestId, { behavior: 'allow' }),
    /No pending permission request/,
  );
  assert.equal(
    traceEvents.some(
      (event) =>
        event.name === 'subagent.parent_failed_cleanup' &&
        event.context.rootRunId === 'run-claude-orphan-cleanup',
    ),
    true,
  );
  assert.equal((await workspace.stat('/workspace/src/orphan.txt')).exists, false);
  await runtime.dispose();
});

test('Pi child file-state cache is isolated from the parent read-before-write cache', async () => {
  const workspace = createMemoryWorkspaceAdapter({
    '/workspace/src/value.ts': 'export const value = 1;\n',
  });
  const traceEvents: AgentTraceEvent[] = [];
  let foregroundTurns = 0;
  let childTurns = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      childTurns += 1;
      if (childTurns === 1) {
        return browserStreamEvents([
          { type: 'message_start', messageId: 'isolated-child-edit' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'isolated-edit-call',
            name: 'Edit',
            inputDelta: JSON.stringify({
              file_path: 'src/value.ts',
              old_string: 'value = 1',
              new_string: 'value = 2',
            }),
          },
          {
            type: 'message_stop',
            stopReason: 'tool_calls',
            usage: { prompt_tokens: 7, completion_tokens: 2, total_tokens: 9 },
          },
        ]);
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: 'isolated-child-done' },
        { type: 'text_delta', text: 'edit was rejected until child reads the file' },
        {
          type: 'message_stop',
          stopReason: 'stop',
          usage: { input_tokens: 11, output_tokens: 3 },
        },
      ]);
    }
    foregroundTurns += 1;
    if (foregroundTurns === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'parent-read' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'parent-read-call',
          name: 'Read',
          inputDelta: JSON.stringify({ file_path: 'src/value.ts' }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    if (foregroundTurns === 2) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'parent-delegate-writer' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'parent-writer-call',
          name: 'Agent',
          inputDelta: JSON.stringify({
            subagent_type: 'writer',
            description: 'attempt scoped edit',
            prompt: 'Change value to 2 without reading the file first.',
            access: 'write',
            write_scopes: ['src'],
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'parent-isolation-final' },
      { type: 'text_delta', text: 'done' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    subagents: { enabled: true },
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
      trace: { emit: (event) => traceEvents.push(event) },
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  await collectBrowserEvents(session.send('read then delegate'));
  assert.equal(
    (await workspace.readTextWithMetadata('/workspace/src/value.ts')).content,
    'export const value = 1;\n',
  );
  const run = session.listSubagents()[0]!;
  assert.deepEqual(run.result?.usage, {
    inputTokens: 18,
    outputTokens: 5,
    totalTokens: 23,
  });
  const completedTrace = traceEvents.find(
    (event) => event.category === 'subagent' && event.name === 'completed',
  );
  assert.equal(typeof completedTrace?.data?.contextPackBytes, 'number');
  assert.equal(typeof completedTrace?.data?.returnedResultBytes, 'number');
  assert.equal(completedTrace?.data?.childInputTokens, 18);
  assert.equal(completedTrace?.data?.childOutputTokens, 5);
  await runtime.dispose();
});

test('Pi completion barrier cancels a timed-out background child and injects one bounded terminal result', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const traceEvents: AgentTraceEvent[] = [];
  let foregroundTurns = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      // Deliberately ignore the abort signal to prove the coordinator releases
      // its slot and ignores the provider's late completion.
      await new Promise((resolve) => setTimeout(resolve, 50));
      return browserStreamEvents([
        { type: 'message_start', messageId: 'late-background-child' },
        { type: 'text_delta', text: 'late child response' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    }
    foregroundTurns += 1;
    if (foregroundTurns === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'background-parent-delegate' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'background-agent-call',
          name: 'Agent',
          inputDelta: JSON.stringify({
            subagent_type: 'explore',
            description: 'slow background inspection',
            prompt: 'Inspect slowly.',
            access: 'read',
            run_in_background: true,
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    if (foregroundTurns === 2) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'background-parent-preliminary' },
        { type: 'text_delta', text: 'preliminary answer' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    }
    assert.equal(
      request.messages.some(
        (message) =>
          message.metadata?.runtime === 'subagent_barrier' &&
          message.content.includes('AGENT_TIMEOUT'),
      ),
      true,
    );
    return browserStreamEvents([
      { type: 'message_start', messageId: 'background-parent-synthesis' },
      { type: 'text_delta', text: 'synthesized after background timeout' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    subagents: { enabled: true, maxRunMs: 10 },
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
      trace: { emit: (event) => traceEvents.push(event) },
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(
    session.send({
      text: 'delegate background work',
      trace: {
        traceId: 'trace-pi-background-barrier',
        runId: 'run-pi-background-barrier',
        rootRunId: 'run-pi-background-barrier',
        level: 'metadata',
      },
    }),
  );
  const finalEvent = events.find((event) => event.type === 'result');
  assert.equal(
    events.some(
      (event) =>
        (event.type === 'assistant_text_delta' || event.type === 'assistant_message') &&
        event.text.includes('preliminary answer'),
    ),
    false,
  );
  assert.equal(
    finalEvent?.type === 'result' ? finalEvent.text : undefined,
    'synthesized after background timeout',
  );
  const run = session.listSubagents('run-pi-background-barrier')[0]!;
  assert.equal(run.state, 'incomplete');
  assert.equal(run.result?.errorCode, 'AGENT_TIMEOUT');
  const barrierTrace = traceEvents.find(
    (event) => event.name === 'subagent.barrier.results_injected',
  );
  assert.equal(barrierTrace?.data?.count, 1);
  assert.equal(
    typeof barrierTrace?.data?.injectedResultsBytes === 'number' &&
      barrierTrace.data.injectedResultsBytes <= 12 * 1024,
    true,
  );
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(session.listSubagents('run-pi-background-barrier')[0]?.state, 'incomplete');
  await runtime.dispose();
});

test('Claude hides a preliminary background answer and only presents the synthesized result', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let foregroundTurns = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return browserStreamEvents([
        { type: 'message_start', messageId: 'claude-background-child' },
        { type: 'text_delta', text: 'bounded child finding' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    }
    foregroundTurns += 1;
    if (foregroundTurns === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'claude-background-delegate' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'claude-background-agent-call',
          name: 'Agent',
          inputDelta: JSON.stringify({
            subagent_type: 'explore',
            description: 'background inspection',
            prompt: 'Inspect in the background.',
            access: 'read',
            run_in_background: true,
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    if (foregroundTurns === 2) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'claude-background-preliminary' },
        { type: 'text_delta', text: 'hidden preliminary answer' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    }
    assert.equal(
      request.messages.some((message) => message.metadata?.runtime === 'subagent_barrier'),
      true,
    );
    return browserStreamEvents([
      { type: 'message_start', messageId: 'claude-background-synthesis' },
      { type: 'text_delta', text: 'visible synthesized answer' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createClaudeCodeAgentRuntime({
    subagents: { enabled: true },
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const events = await collectBrowserEvents(
    session.send({
      text: 'delegate Claude background work',
      trace: {
        traceId: 'trace-claude-background',
        runId: 'run-claude-background',
        rootRunId: 'run-claude-background',
        level: 'metadata',
      },
    }),
  );
  assert.equal(
    events.some(
      (event) =>
        (event.type === 'assistant_text_delta' || event.type === 'assistant_message') &&
        event.text.includes('hidden preliminary answer'),
    ),
    false,
  );
  assert.equal(
    events.some(
      (event) =>
        (event.type === 'assistant_text_delta' || event.type === 'assistant_message') &&
        event.text.includes('visible synthesized answer'),
    ),
    true,
  );
  assert.equal(session.listSubagents('run-claude-background')[0]?.state, 'completed');
  await runtime.dispose();
});

for (const engine of ['pi', 'claude'] as const) {
  test(`${engine} preserves the tool-result workflow phase after an executor snapshot`, async () => {
    const workspace = createMemoryWorkspaceAdapter();
    const rootRunId = `run-${engine}-phase-order`;
    let foregroundTurns = 0;
    let childTurns = 0;
    const model = new ScriptedBrowserModel(async (request) => {
      if (request.metadata?.subagent === true) {
        childTurns += 1;
        if (childTurns === 1) {
          return browserStreamEvents([
            { type: 'message_start', messageId: `${engine}-phase-child-submit` },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: `${engine}-phase-submit-call`,
              name: 'mcp__locode_page__submit',
              inputDelta: JSON.stringify({ page: { body: {} } }),
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ]);
        }
        return browserStreamEvents([
          { type: 'message_start', messageId: `${engine}-phase-child-done` },
          { type: 'text_delta', text: 'page submitted' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      }
      foregroundTurns += 1;
      if (foregroundTurns === 1) {
        return browserStreamEvents([
          { type: 'message_start', messageId: `${engine}-phase-parent` },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: `${engine}-phase-agent-call`,
            name: 'Agent',
            inputDelta: JSON.stringify({
              subagent_type: 'phase-probe',
              description: 'submit one page',
              prompt: 'Submit the bound page once, then finish.',
              access: 'write',
              write_scopes: ['pages/phase.page.json'],
            }),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: `${engine}-phase-parent-done` },
        { type: 'text_delta', text: 'phase checked' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    });
    const submitTool: RuntimeTool = {
      name: 'mcp__locode_page__submit',
      description: 'Submit one page for the phase-order regression test.',
      effects: { workspace: 'write' },
      inputSchema: {
        type: 'object',
        properties: {
          page: {
            type: 'object',
            properties: { body: { type: 'object' } },
            required: ['body'],
          },
        },
        required: ['page'],
        additionalProperties: false,
      },
      async *execute() {
        yield* [];
        return { content: 'submitted' };
      },
    };
    const options = {
      subagents: { enabled: true },
      toolRegistry: {
        createTools(context: Parameters<ToolRegistry['createTools']>[0]) {
          return [...createToolPool(context), submitTool];
        },
      },
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
        agents: {
          async listAgents() {
            return [
              {
                name: 'phase-probe',
                description: 'Exercise page submission phase reporting.',
                prompt: 'Submit one page and report completion.',
                tools: [submitTool.name],
                source: 'managed' as const,
                access: 'write' as const,
                maxTurns: 3,
              },
            ];
          },
        },
      },
    };
    const runtime =
      engine === 'pi'
        ? await createPiAgentRuntime(options)
        : await createClaudeCodeAgentRuntime(options);
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const phases: string[] = [];
    const updates: Array<{ phase: string; event?: string }> = [];
    const unsubscribe = session.subscribeSubagents(({ run, event }) => {
      if (run.rootRunId === rootRunId && run.metrics?.phase) {
        phases.push(run.metrics.phase);
        updates.push({
          phase: run.metrics.phase,
          event: event?.type === 'subagent_event' ? event.event.type : event?.type,
        });
      }
    });

    await collectBrowserEvents(
      session.send({
        text: 'delegate the phase-order check',
        trace: {
          traceId: `trace-${engine}-phase-order`,
          runId: rootRunId,
          rootRunId,
          level: 'metadata',
        },
      }),
    );
    unsubscribe();

    const submittedIndex = phases.indexOf('submitted');
    assert.notEqual(submittedIndex, -1, JSON.stringify(phases));
    assert.equal(
      phases.slice(submittedIndex + 1).includes('writing'),
      false,
      `stale executor phase regressed the coordinator milestone: ${JSON.stringify(updates)}`,
    );
    await runtime.dispose();
  });

  test(`${engine} writer child surfaces CAS conflicts without retrying or overwriting`, async () => {
    const baseWorkspace = createMemoryWorkspaceAdapter();
    const workspace = {
      ...baseWorkspace,
      async writeTextAtomic() {
        throw Object.assign(new Error('CAS conflict at /workspace/src/conflict.ts'), {
          code: 'AGENT_WRITE_CONFLICT',
        });
      },
    };
    let foregroundTurns = 0;
    let childModelRequests = 0;
    const model = new ScriptedBrowserModel(async (request) => {
      if (request.metadata?.subagent === true) {
        childModelRequests += 1;
        assert.equal(childModelRequests, 1, 'conflicted write must not be retried');
        return browserStreamEvents([
          { type: 'message_start', messageId: `${engine}-conflict-child` },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: `${engine}-conflict-write`,
            name: 'Write',
            inputDelta: JSON.stringify({
              file_path: 'src/conflict.ts',
              content: 'export const conflict = true;\n',
            }),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      }
      foregroundTurns += 1;
      if (foregroundTurns === 1) {
        return browserStreamEvents([
          { type: 'message_start', messageId: `${engine}-conflict-parent` },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: `${engine}-conflict-agent`,
            name: 'Agent',
            inputDelta: JSON.stringify({
              subagent_type: 'writer',
              description: 'attempt conflicting write',
              prompt: 'Create src/conflict.ts once.',
              access: 'write',
              write_scopes: ['src'],
            }),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: `${engine}-conflict-final` },
        { type: 'text_delta', text: 'conflict preserved' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    });
    const runtime =
      engine === 'pi'
        ? await createPiAgentRuntime({
            subagents: { enabled: true },
            adapters: {
              model,
              workspace,
              permissions: browserAutoPermission(),
              storage: createMemoryStorageAdapter(),
            },
          })
        : await createClaudeCodeAgentRuntime({
            subagents: { enabled: true },
            adapters: {
              model,
              workspace,
              permissions: browserAutoPermission(),
              storage: createMemoryStorageAdapter(),
            },
          });
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(
      session.send({
        text: 'delegate one conflicting write',
        trace: {
          traceId: `trace-${engine}-conflict`,
          runId: `run-${engine}-conflict`,
          rootRunId: `run-${engine}-conflict`,
          level: 'metadata',
        },
      }),
    );
    const run = session.listSubagents(`run-${engine}-conflict`)[0]!;
    assert.equal(run.state, 'conflicted');
    assert.equal(run.result?.errorCode, 'AGENT_WRITE_CONFLICT');
    assert.match(run.result?.blockers?.[0] ?? '', /conflict\.ts/);
    const conflictEvent = events
      .filter((event) => event.type === 'subagent_event')
      .map((event) => (event.type === 'subagent_event' ? event.event : undefined))
      .find((event) => event?.type === 'tool_result');
    assert.equal(
      conflictEvent?.type === 'tool_result' ? conflictEvent.errorCode : undefined,
      'AGENT_WRITE_CONFLICT',
    );
    assert.equal(
      (await workspace.readTextWithMetadata('/workspace/src/conflict.ts')).exists,
      false,
    );
    assert.equal(childModelRequests, 1);
    await runtime.dispose();
  });
}

for (const engine of ['pi', 'claude'] as const) {
  test(`${engine} child provider failure settles as failed without self-canceling`, async () => {
    const workspace = createMemoryWorkspaceAdapter();
    let foregroundTurns = 0;
    const model = new ScriptedBrowserModel(async (request) => {
      if (request.metadata?.subagent === true) {
        const diagnostics = {
          requestId: `${engine}-child-provider-failure`,
          transportEnd: 'network_error' as const,
          protocolOutcome: 'provider_failed' as const,
          bytesReceived: 0,
          transportChunkCount: 0,
          frameCount: 0,
          malformedFrameCount: 0,
          sawProtocolTerminal: false,
        };
        const error = createStructuredModelError({
          code: MODEL_PROVIDER_FAILED_CODE,
          message: 'child provider disconnected',
          source: 'transport',
          retryable: true,
          diagnostics,
        });
        return browserStreamEvents([{ type: 'error', error, diagnostics }]);
      }
      foregroundTurns += 1;
      if (foregroundTurns === 1) {
        return browserStreamEvents([
          { type: 'message_start', messageId: `${engine}-failed-child-parent` },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: `${engine}-failed-child-agent`,
            name: 'Agent',
            inputDelta: JSON.stringify({
              subagent_type: 'explore',
              description: 'observe provider failure',
              prompt: 'Report after the provider responds.',
              access: 'read',
            }),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: `${engine}-failed-child-parent-final` },
        { type: 'text_delta', text: 'parent observed failed child' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    });
    const runtime =
      engine === 'pi'
        ? await createPiAgentRuntime({
            subagents: { enabled: true },
            adapters: {
              model,
              workspace,
              permissions: browserAutoPermission(),
              storage: createMemoryStorageAdapter(),
            },
          })
        : await createClaudeCodeAgentRuntime({
            subagents: { enabled: true },
            adapters: {
              model,
              workspace,
              permissions: browserAutoPermission(),
              storage: createMemoryStorageAdapter(),
            },
          });
    const rootRunId = `run-${engine}-failed-child`;
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(
      session.send({
        text: 'delegate provider failure',
        trace: {
          traceId: `trace-${engine}-failed-child`,
          runId: rootRunId,
          rootRunId,
          level: 'metadata',
        },
      }),
    );

    const run = session.listSubagents(rootRunId)[0]!;
    assert.equal(run.state, 'failed');
    assert.equal(run.result?.status, 'failed');
    assert.notEqual(run.result?.errorCode, 'AGENT_CANCELED');
    assert.equal(
      events.some((event) => event.type === 'subagent_result' && event.isError === true),
      true,
    );
    await runtime.dispose();
  });
}

test('Claude iterator return cancels the current root background child before closing', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      return (async function* () {
        yield* [];
        await new Promise<never>((_resolve, reject) => {
          const rejectOnAbort = () =>
            reject(
              Object.assign(new Error('child aborted'), {
                name: 'AbortError',
              }),
            );
          if (request.signal.aborted) rejectOnAbort();
          else request.signal.addEventListener('abort', rejectOnAbort, { once: true });
        });
      })();
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'claude-return-parent-delegate' },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'claude-return-parent-agent',
        name: 'Agent',
        inputDelta: JSON.stringify({
          subagent_type: 'explore',
          description: 'wait until consumer closes',
          prompt: 'Wait until canceled.',
          access: 'read',
          run_in_background: true,
        }),
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]);
  });
  const runtime = await createClaudeCodeAgentRuntime({
    subagents: { enabled: true },
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const rootRunId = 'run-claude-consumer-return';
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  const iterator = session
    .send({
      text: 'delegate and close',
      trace: {
        traceId: 'trace-claude-consumer-return',
        runId: rootRunId,
        rootRunId,
        level: 'metadata',
      },
    })
    [Symbol.asyncIterator]();
  let sawStart = false;
  while (!sawStart) {
    const step = await iterator.next();
    assert.equal(step.done, false);
    sawStart = step.value?.type === 'subagent_start';
  }
  await iterator.return?.();

  const run = session.listSubagents(rootRunId)[0]!;
  assert.equal(run.state, 'canceled');
  assert.equal(run.result?.errorCode, 'AGENT_CANCELED');
  await runtime.dispose();
});

test('Pi writer detects a file created while permission is pending and never overwrites it', async () => {
  const baseWorkspace = createMemoryWorkspaceAdapter();
  let childCommitAttempts = 0;
  const workspace = {
    ...baseWorkspace,
    async writeTextAtomic(
      path: string,
      content: string,
      options: Parameters<typeof baseWorkspace.writeTextAtomic>[2],
    ) {
      childCommitAttempts += 1;
      return baseWorkspace.writeTextAtomic(path, content, options);
    },
  };
  let foregroundTurns = 0;
  let childModelRequests = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      childModelRequests += 1;
      assert.equal(childModelRequests, 1);
      return browserStreamEvents([
        { type: 'message_start', messageId: 'permission-race-child' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'permission-race-write',
          name: 'Write',
          inputDelta: JSON.stringify({
            file_path: 'src/race.ts',
            content: 'child content\n',
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    foregroundTurns += 1;
    if (foregroundTurns === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'permission-race-parent' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'permission-race-agent',
          name: 'Agent',
          inputDelta: JSON.stringify({
            subagent_type: 'writer',
            description: 'permission race write',
            prompt: 'Create src/race.ts once.',
            access: 'write',
            write_scopes: ['src'],
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'permission-race-final' },
      { type: 'text_delta', text: 'external content preserved' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    subagents: { enabled: true },
    adapters: {
      model,
      workspace,
      permissions: {
        async decide(request) {
          if (request.toolName === 'Write') {
            await baseWorkspace.writeTextAtomic('/workspace/src/race.ts', 'external content\n', {
              expectedExists: false,
              createDirs: true,
            });
          }
          return { behavior: 'allow' };
        },
      },
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  await collectBrowserEvents(
    session.send({
      text: 'delegate permission race',
      trace: {
        traceId: 'trace-pi-permission-race',
        runId: 'run-pi-permission-race',
        rootRunId: 'run-pi-permission-race',
        level: 'metadata',
      },
    }),
  );
  const run = session.listSubagents('run-pi-permission-race')[0]!;
  assert.equal(run.state, 'conflicted');
  assert.equal(run.result?.errorCode, 'AGENT_WRITE_CONFLICT');
  assert.equal(childCommitAttempts, 0);
  assert.equal(childModelRequests, 1);
  assert.equal(
    (await workspace.readTextWithMetadata('/workspace/src/race.ts')).content,
    'external content\n',
  );
  await runtime.dispose();
});

test('Pi child role prompt, todo state, and plan permission mode are isolated from the parent', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  let foregroundTurns = 0;
  let childTurns = 0;
  let parentObservedTodos = -1;
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      childTurns += 1;
      assert.match(request.system, /read-only general research and debugging sub-agent/);
      if (childTurns === 1) {
        assert.doesNotMatch(request.system, /Plan mode is active/);
        return browserStreamEvents([
          { type: 'message_start', messageId: 'isolated-state-child-todo' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'isolated-state-todo-call',
            name: 'TodoWrite',
            inputDelta: JSON.stringify({
              todos: [{ content: 'child-only todo', status: 'in_progress' }],
            }),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      }
      if (childTurns === 2) {
        return browserStreamEvents([
          { type: 'message_start', messageId: 'isolated-state-child-plan' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'isolated-state-plan-call',
            name: 'EnterPlanMode',
            inputDelta: '{}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      }
      assert.match(request.system, /Plan mode is active/);
      return browserStreamEvents([
        { type: 'message_start', messageId: 'isolated-state-child-final' },
        { type: 'text_delta', text: 'child state changed independently' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    }
    foregroundTurns += 1;
    if (foregroundTurns === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'isolated-state-parent-agent' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'isolated-state-agent-call',
          name: 'Agent',
          inputDelta: JSON.stringify({
            subagent_type: 'general-purpose',
            description: 'mutate isolated child state',
            prompt: 'Set a todo and enter plan mode, then finish.',
            access: 'read',
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    if (foregroundTurns === 2) {
      assert.doesNotMatch(request.system, /Plan mode is active/);
      return browserStreamEvents([
        { type: 'message_start', messageId: 'isolated-state-parent-inspect' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'isolated-state-parent-todo-call',
          name: 'TodoWrite',
          inputDelta: JSON.stringify({ todos: [] }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    assert.doesNotMatch(request.system, /Plan mode is active/);
    return browserStreamEvents([
      { type: 'message_start', messageId: 'isolated-state-parent-final' },
      { type: 'text_delta', text: 'parent state remained isolated' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const todoProbe: RuntimeTool = {
    name: 'TodoWrite',
    effects: { workspace: 'none' },
    description: 'Test todo state isolation.',
    inputSchema: {
      type: 'object',
      properties: { todos: { type: 'array' } },
      required: ['todos'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      yield* [];
      const todos = (input as { todos?: Array<{ content: string; status: string }> }).todos ?? [];
      if (todos.length === 0) parentObservedTodos = context.services.appState.get().todos.length;
      else context.services.appState.set((previous) => ({ ...previous, todos }));
      return { content: `observed ${context.services.appState.get().todos.length} todos` };
    },
  };
  const runtime = await createPiAgentRuntime({
    subagents: { enabled: true },
    toolRegistry: {
      createTools(context) {
        return createToolPool(context).map((tool) =>
          tool.name === 'TodoWrite' ? todoProbe : tool,
        );
      },
    },
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  await collectBrowserEvents(session.send('delegate isolated state changes'));
  assert.equal(childTurns, 3);
  assert.equal(parentObservedTodos, 0);
  await runtime.dispose();
});

test('Pi classifies a child permission lease timeout as incomplete in its terminal trace', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const traceEvents: AgentTraceEvent[] = [];
  let parentTurns = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    if (request.metadata?.subagent === true) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'pi-permission-timeout-child' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'pi-permission-timeout-write',
          name: 'Write',
          inputDelta: JSON.stringify({
            file_path: 'pending.txt',
            content: 'pending',
          }),
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    }
    parentTurns += 1;
    if (parentTurns === 1) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'pi-permission-timeout-parent' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'pi-permission-timeout-agent',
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
    return browserStreamEvents([
      { type: 'message_start', messageId: 'pi-permission-timeout-parent-done' },
      { type: 'text_delta', text: 'observed permission timeout' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    subagents: { enabled: true, maxRunMs: 20 },
    adapters: {
      model,
      workspace,
      permissions: {
        async decide(request) {
          return request.runId?.startsWith('subrun_')
            ? { behavior: 'ask', message: 'Confirm child write' }
            : { behavior: 'allow' };
        },
      },
      storage: createMemoryStorageAdapter(),
      trace: { emit: (event) => traceEvents.push(event) },
    },
  });
  const session = await runtime.createSession({ cwd: workspace.cwd() });
  await collectBrowserEvents(session.send('delegate a permission-blocked write'));
  const [run] = session.listSubagents();

  assert.equal(run?.state, 'incomplete');
  assert.equal(run?.result?.status, 'incomplete');
  assert.equal(run?.result?.errorCode, 'AGENT_PERMISSION_TIMEOUT');
  assert.equal(run?.result?.stopReason, 'waiting_permission');
  const terminalTrace = traceEvents.find(
    (event) =>
      event.context.runId === run?.runId &&
      event.name === 'incomplete' &&
      event.error?.code === 'AGENT_PERMISSION_TIMEOUT',
  );
  assert.ok(
    terminalTrace,
    JSON.stringify(
      traceEvents
        .filter((event) => event.context.runId === run?.runId)
        .map((event) => ({
          name: event.name,
          level: event.level,
          data: event.data,
          error: event.error,
        })),
      null,
      2,
    ),
  );
  assert.equal(terminalTrace?.level, 'warn');
  assert.equal(terminalTrace?.data?.errorCode, 'AGENT_PERMISSION_TIMEOUT');
  assert.equal(terminalTrace?.data?.stopReason, 'waiting_permission');
  await runtime.dispose();
});

test('Pi resume repairs missing tool results without replaying uncertain writes', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const storage = createMemoryStorageAdapter();
  const transcript: RuntimeMessage[] = [
    { id: 'u', role: 'user', content: 'read and write' },
    {
      id: 'a',
      role: 'assistant',
      content: '',
      toolCalls: [
        { id: 'finished-read', name: 'Read', input: { file_path: 'read.txt' } },
        {
          id: 'missing-write',
          name: 'Write',
          input: { file_path: 'unknown.txt', content: 'unknown' },
        },
        {
          id: 'unstarted-write',
          name: 'Write',
          input: { file_path: 'unstarted.txt', content: 'unknown' },
        },
      ],
    },
    {
      id: 'r',
      role: 'tool',
      name: 'Read',
      toolCallId: 'finished-read',
      content: 'verified original result',
    },
    { id: 'previous-resume', role: 'user', content: 'previous resume after interruption' },
  ];
  await storage.writeTranscript?.('pi-interrupted-history', transcript, {
    cwd: workspace.cwd(),
    engineId: 'pi',
  });
  let requests = 0;
  const model = new ScriptedBrowserModel(async (request) => {
    requests += 1;
    const results = request.messages.filter((m) => m.role === 'tool');
    assert.equal(results.length, 3);
    assert.deepEqual(
      JSON.parse(JSON.stringify(results.find((m) => m.toolCallId === 'finished-read'))),
      transcript[2],
    );
    for (const id of ['missing-write', 'unstarted-write']) {
      const result = results.find((m) => m.toolCallId === id)!;
      assert.equal(result.metadata?.isError, true);
      assert.match(result.content, /unavailable/i);
      assert.match(result.content, /inspect/i);
      assert.ok(
        request.messages.indexOf(result) <
          request.messages.findIndex((m) => m.id === 'previous-resume'),
      );
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'recovered-' + requests },
      { type: 'text_delta', text: 'inspect before retrying' },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
  });
  const runtime = await createPiAgentRuntime({
    adapters: { model, workspace, storage, permissions: browserAutoPermission() },
  });
  const session = await runtime.createSession({
    cwd: workspace.cwd(),
    sessionId: 'pi-interrupted-history',
    resume: true,
  });
  try {
    const events = await collectBrowserEvents(session.send('continue'));
    assert.equal(
      events.some((e) => e.type === 'result' && e.isError),
      false,
      JSON.stringify(events),
    );
    await collectBrowserEvents(session.send('continue again'));
    assert.equal(requests, 2);
    assert.equal((await workspace.readTextWithMetadata('/workspace/unknown.txt')).exists, false);
    assert.equal((await workspace.readTextWithMetadata('/workspace/unstarted.txt')).exists, false);
  } finally {
    await runtime.dispose();
  }
});

for (const [engine, factory] of [
  ['claude', createClaudeCodeAgentRuntime],
  ['pi', createPiAgentRuntime],
] as const) {
  test(
    `${engine} remembers similar permission across session resume`,
    { timeout: 5000 },
    async () => {
      const workspace = createMemoryWorkspaceAdapter();
      const storage = createMemoryStorageAdapter();
      let turn = 0;
      const model = new ScriptedBrowserModel(async () => {
        turn++;
        return browserStreamEvents(
          turn % 2 === 1
            ? [
                { type: 'message_start', messageId: `message-${turn}` },
                {
                  type: 'tool_use_delta',
                  index: 0,
                  toolUseId: `write-${turn}`,
                  name: 'Write',
                  inputDelta: JSON.stringify({ file_path: `file-${turn}.txt`, content: 'saved' }),
                },
                { type: 'message_stop', stopReason: 'tool_calls' },
              ]
            : [
                { type: 'message_start', messageId: `message-${turn}` },
                { type: 'text_delta', text: 'done' },
                { type: 'message_stop', stopReason: 'end_turn' },
              ],
        );
      });
      const runtime = await factory({
        adapters: {
          model,
          workspace,
          storage,
          permissions: {
            decide: async (request) => ({ behavior: 'ask', message: request.message }),
          },
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd() });
      for await (const event of session.send('create a file')) {
        if (event.type === 'permission_request') {
          await session.resolvePermission(event.requestId, { behavior: 'allow', scope: 'similar' });
        }
      }
      await session.dispose();
      const resumed = await runtime.createSession({
        cwd: workspace.cwd(),
        sessionId: session.id,
        resume: true,
      });
      // No UI resolution is supplied for the second write.
      await collectBrowserEvents(resumed.send('create another file'));
      assert.equal(
        (await workspace.readTextWithMetadata('/workspace/file-3.txt')).content,
        'saved',
      );
      await runtime.dispose();
    },
  );
}

for (const outcome of ['approved', 'denied', 'interrupted']) {
  const approved = outcome !== 'denied';
  const interrupted = outcome === 'interrupted';
  test(`Pi planning turn preserves approval and the real ${outcome} outcome`, async () => {
    const workspace = createMemoryWorkspaceAdapter();
    const storage = createMemoryStorageAdapter();
    const order: string[] = [];
    const writeTranscript = storage.writeTranscript!.bind(storage);
    storage.writeTranscript = async (sessionId, messages, metadata) => {
      await writeTranscript(sessionId, messages, metadata);
      if (messages.some((message) => message.role === 'tool' && message.name === 'ExitPlanMode')) {
        order.push('approval-saved');
      }
    };
    const model = new ScriptedBrowserModel(async (request) => {
      if (request.messages.some((message) => message.role === 'tool')) {
        assert.equal(approved, false, 'An approved planning turn must not call the model again.');
        assert.match(request.system, /Plan mode is active/);
        return browserStreamEvents([
          { type: 'message_start', messageId: 'revise' },
          { type: 'text_delta', text: 'revise the plan' },
          { type: 'message_stop', stopReason: 'end_turn' },
        ]);
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: 'approve' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'exit-plan',
          name: 'ExitPlanMode',
          inputDelta: '{}',
        },
        ...(approved
          ? [
              {
                type: 'tool_use_delta' as const,
                index: 1,
                toolUseId: 'unrequested-write',
                name: 'Write',
                inputDelta: '{"file_path":"source.txt","content":"must not run"}',
              },
            ]
          : []),
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    });
    const runtime = await createPiAgentRuntime({
      adapters: {
        model,
        workspace,
        storage,
        permissions: {
          decide: async () =>
            approved ? { behavior: 'allow' } : { behavior: 'deny', message: 'revise the plan' },
        },
        trace: {
          emit(event) {
            if (event.category === 'run') order.push(event.name);
          },
        },
      },
    });
    try {
      const session = await runtime.createSession({
        cwd: workspace.cwd(),
        sessionId: `planning-finalize-${approved}`,
        permissionMode: 'plan',
      });
      const events: AgentStreamEvent[] = [];
      for await (const event of session.send({
        text: 'finish the plan',
        metadata: { chatMode: 'design' },
      })) {
        events.push(event);
        if (interrupted && event.type === 'tool_result' && event.toolName === 'ExitPlanMode') {
          session.interrupt('User stopped after approval.');
        }
      }
      const result = events.at(-1);
      assert.ok(result?.type === 'result');
      assert.equal(result.isError, interrupted);
      assert.equal(result.stopReason, interrupted ? 'aborted' : 'end_turn');
      assert.ok(
        order.indexOf('approval-saved') < order.indexOf(interrupted ? 'aborted' : 'completed'),
      );
      assert.equal(order.includes(interrupted ? 'completed' : 'failed'), false);
      assert.equal((await workspace.readTextWithMetadata('/workspace/source.txt')).exists, false);
      const messages = await storage.readTranscript!(session.id);
      assert.equal(
        messages.find((message) => message.toolCallId === 'exit-plan')?.metadata?.isError,
        !approved,
      );
      await session.setMode('assistant');
      if (approved) {
        const skipped = messages.find((message) => message.toolCallId === 'unrequested-write');
        assert.equal(skipped?.metadata?.isError, true);
        assert.match(skipped!.content, /Not executed/);
        const restored = await runtime.createSession({
          cwd: workspace.cwd(),
          sessionId: session.id,
          resume: true,
        });
        assert.deepEqual(
          (await restored.getMessages()).filter((message) => message.role === 'tool'),
          messages.filter((message) => message.role === 'tool'),
        );
      }
    } finally {
      await runtime.dispose();
    }
  });
}

test('Pi assistant can enter and exit plan mode before continuing implementation in the same send', async () => {
  const workspace = createMemoryWorkspaceAdapter();
  const model = new ScriptedBrowserModel(async (request) => {
    const entered = request.messages.some(
      (message) => message.role === 'tool' && message.name === 'EnterPlanMode',
    );
    const approved = request.messages.some(
      (message) => message.role === 'tool' && message.name === 'ExitPlanMode',
    );
    return browserStreamEvents(
      approved
        ? [
            { type: 'message_start', messageId: 'implement' },
            { type: 'text_delta', text: 'implementation can continue' },
            { type: 'message_stop', stopReason: 'end_turn' },
          ]
        : [
            { type: 'message_start', messageId: entered ? 'exit' : 'enter' },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: entered ? 'exit-plan' : 'enter-plan',
              name: entered ? 'ExitPlanMode' : 'EnterPlanMode',
              inputDelta: '{}',
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ],
    );
  });
  const runtime = await createPiAgentRuntime({
    adapters: { model, workspace, permissions: browserAutoPermission() },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(
      session.send({ text: 'plan then implement', metadata: { chatMode: 'assistant' } }),
    );
    assert.equal(model.requests.length, 3);
    const result = events.at(-1);
    assert.ok(result?.type === 'result');
    assert.equal(result.isError, false);
    assert.equal(result.text, 'implementation can continue');
  } finally {
    await runtime.dispose();
  }
});
