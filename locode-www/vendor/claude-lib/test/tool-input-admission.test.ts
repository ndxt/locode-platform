import { describe, expect, it } from 'vitest';

import {
  MODEL_MALFORMED_TOOL_CALL_CODE,
  TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
  TOOL_INPUT_SCHEMA_INVALID_CODE,
  ToolInputAdmissionError,
  admitRuntimeToolCall,
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  createStructuredModelError,
  parseRuntimeToolInput,
  type RuntimeMessage,
  type RuntimeTool,
} from '../packages/core/src/core.js';
import { toAnthropicMessages } from '../packages/core/src/adapters/anthropicModel.js';
import { toOpenAIMessages } from '../packages/core/src/adapters/modelRequest.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

const requiredValueTool: RuntimeTool = {
  name: 'StructuredWrite',
  description: 'Writes one structured value.',
  inputSchema: {
    type: 'object',
    properties: { value: { type: 'string' } },
    required: ['value'],
    additionalProperties: false,
  },
  effects: { workspace: 'none' },
  async *execute() {
    yield* [];
    return { content: 'written' };
  },
};

describe('runtime tool input admission', () => {
  it('rejects malformed JSON without preserving a raw payload', () => {
    const secret = 'never-log-this-raw-value';
    let error: unknown;
    try {
      parseRuntimeToolInput('StructuredWrite', `{"value":"${secret}`);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(ToolInputAdmissionError);
    expect(error).toMatchObject({ code: MODEL_MALFORMED_TOOL_CALL_CODE });
    expect(JSON.stringify(error)).not.toContain(secret);
    expect(error).not.toHaveProperty('inputText');
  });

  it('rejects _raw wrappers and missing required fields', () => {
    expect(() =>
      admitRuntimeToolCall(
        { id: 'raw', name: requiredValueTool.name, input: { _raw: '{"value":"x"}' } },
        [requiredValueTool],
      ),
    ).toThrowError(expect.objectContaining({ code: TOOL_INPUT_SCHEMA_INVALID_CODE }));

    expect(() =>
      admitRuntimeToolCall({ id: 'missing', name: requiredValueTool.name, input: {} }, [
        requiredValueTool,
      ]),
    ).toThrowError(
      expect.objectContaining({
        code: TOOL_INPUT_SCHEMA_INVALID_CODE,
        issues: expect.arrayContaining([expect.stringContaining('"value"')]),
      }),
    );
  });

  it('accepts valid structured payloads larger than 7KB', () => {
    const call = {
      id: 'large',
      name: requiredValueTool.name,
      input: { value: 'x'.repeat(8 * 1024) },
    };
    expect(admitRuntimeToolCall(call, [requiredValueTool])).toBe(call);
  });
});

describe('QueryEngine tool input recovery', () => {
  it('recovers a provider-level malformed tool-call error once', async () => {
    let executions = 0;
    const tool: RuntimeTool = {
      ...requiredValueTool,
      async *execute() {
        yield* [];
        executions += 1;
        return { content: 'written' };
      },
    };
    let modelAttempt = 0;
    const model = new ScriptedBrowserModel(async (request) => {
      if (request.messages.some((message) => message.role === 'tool')) {
        return browserStreamEvents([
          { type: 'message_start', messageId: 'provider_done' },
          { type: 'text_delta', text: 'done' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      }
      modelAttempt += 1;
      if (modelAttempt === 1) {
        return browserStreamEvents([
          {
            type: 'error',
            error: createStructuredModelError({
              code: MODEL_MALFORMED_TOOL_CALL_CODE,
              message: 'malformed tool call',
              source: 'protocol',
              retryable: true,
              details: { toolName: tool.name },
            }),
          },
        ]);
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: 'provider_corrected' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'provider_corrected_call',
          name: tool.name,
          inputDelta: '{"value":"corrected"}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    });
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
      toolRegistry: { createTools: () => [tool] },
    });
    const session = await runtime.createSession({
      cwd: workspace.cwd(),
      sessionId: 'recover_provider_malformed',
    });
    const events = await collectBrowserEvents(session.send('write'));

    expect(executions).toBe(1);
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: false, text: 'done' });
    const messages = await session.getMessages();
    expect(messages).toContainEqual(
      expect.objectContaining({
        metadata: expect.objectContaining({
          runtime: 'tool_input_recovery',
          toolName: tool.name,
        }),
      }),
    );
  });

  it('retries one rejected call and executes only the corrected input', async () => {
    let executions = 0;
    const tool: RuntimeTool = {
      ...requiredValueTool,
      async *execute(input) {
        yield* [];
        executions += 1;
        expect(input).toEqual({ value: 'corrected' });
        return { content: 'written' };
      },
    };
    let modelAttempt = 0;
    const model = new ScriptedBrowserModel(async (request) => {
      if (request.messages.some((message) => message.role === 'tool')) {
        return browserStreamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'done' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      }
      modelAttempt += 1;
      const inputDelta = modelAttempt === 1 ? '{"wrong":true}' : '{"value":"corrected"}';
      return browserStreamEvents([
        { type: 'message_start', messageId: `attempt_${modelAttempt}` },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `call_${modelAttempt}`,
          name: tool.name,
          inputDelta,
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    });
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
      toolRegistry: { createTools: () => [tool] },
    });
    const session = await runtime.createSession({
      cwd: workspace.cwd(),
      sessionId: 'recover_once',
    });
    const events = await collectBrowserEvents(session.send('write'));

    expect(executions).toBe(1);
    expect(events.filter((event) => event.type === 'tool_use_start')).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: false, text: 'done' });
    const messages = await session.getMessages();
    expect(messages.some((message) => message.metadata?.runtime === 'tool_input_recovery')).toBe(
      true,
    );
    expect(messages.some((message) => message.id === 'attempt_1')).toBe(false);
  });

  it('stops after the recovery input is invalid and never executes the tool', async () => {
    let executions = 0;
    const tool: RuntimeTool = {
      ...requiredValueTool,
      async *execute() {
        yield* [];
        executions += 1;
        return { content: 'should not run' };
      },
    };
    let modelAttempt = 0;
    const model = new ScriptedBrowserModel(async () => {
      modelAttempt += 1;
      return browserStreamEvents([
        { type: 'message_start', messageId: `invalid_${modelAttempt}` },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `invalid_call_${modelAttempt}`,
          name: tool.name,
          inputDelta: '{"wrong":true}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    });
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
      toolRegistry: { createTools: () => [tool] },
    });
    const session = await runtime.createSession({
      cwd: workspace.cwd(),
      sessionId: 'recover_fail',
    });
    const events = await collectBrowserEvents(session.send('write'));

    expect(executions).toBe(0);
    expect(events.filter((event) => event.type === 'tool_use_start')).toHaveLength(0);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'runtime_error',
        code: TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
      }),
    );
    expect(events.at(-1)).toMatchObject({
      type: 'result',
      isError: true,
      stopReason: 'tool_input_invalid',
    });
  });

  it('allows only a directed page-submit retry after a page contract rejection', async () => {
    let submitExecutions = 0;
    let pingExecutions = 0;
    const submitTool: RuntimeTool = {
      name: 'mcp__locode_page__submit',
      description: 'Submit one bound page.',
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
      effects: { workspace: 'write' },
      async *execute() {
        yield* [];
        submitExecutions += 1;
        return { content: 'submitted' };
      },
    };
    const pingTool: RuntimeTool = {
      name: 'Ping',
      description: 'Unrelated read.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      effects: { workspace: 'none' },
      async *execute() {
        yield* [];
        pingExecutions += 1;
        return { content: 'pong' };
      },
    };
    let attempt = 0;
    const model = new ScriptedBrowserModel(async () => {
      attempt += 1;
      return browserStreamEvents([
        { type: 'message_start', messageId: `page_contract_${attempt}` },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `page_contract_call_${attempt}`,
          name: attempt === 1 ? submitTool.name : pingTool.name,
          inputDelta: attempt === 1 ? '{"path":"wrong"}' : '{}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    });
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
      toolRegistry: { createTools: () => [submitTool, pingTool] },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('create page'));

    expect(attempt).toBe(2);
    expect(submitExecutions).toBe(0);
    expect(pingExecutions).toBe(0);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'runtime_error',
        code: TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
      }),
    );
    expect(events.filter((event) => event.type === 'tool_use_start')).toHaveLength(0);
  });

  it('does not reset the recovery allowance after an unrelated valid tool call', async () => {
    let stageExecutions = 0;
    let pingExecutions = 0;
    const stageTool: RuntimeTool = {
      name: 'ArtifactStage',
      description: 'Stages artifacts.',
      inputSchema: {
        type: 'object',
        properties: { artifacts: { type: 'array', minItems: 1 } },
        required: ['artifacts'],
        additionalProperties: false,
      },
      effects: { workspace: 'none' },
      async *execute() {
        yield* [];
        stageExecutions += 1;
        return { content: 'staged' };
      },
    };
    const pingTool: RuntimeTool = {
      name: 'Ping',
      description: 'Performs an unrelated valid action.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      effects: { workspace: 'none' },
      async *execute() {
        yield* [];
        pingExecutions += 1;
        return { content: 'pong' };
      },
    };
    let modelAttempt = 0;
    const model = new ScriptedBrowserModel(async () => {
      modelAttempt += 1;
      const invalidStage = modelAttempt !== 2;
      return browserStreamEvents([
        { type: 'message_start', messageId: `root_attempt_${modelAttempt}` },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `root_call_${modelAttempt}`,
          name: invalidStage ? stageTool.name : pingTool.name,
          inputDelta: '{}',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    });
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
      toolRegistry: { createTools: () => [stageTool, pingTool] },
    });
    const session = await runtime.createSession({
      cwd: workspace.cwd(),
      sessionId: 'root_recovery_budget',
    });
    const events = await collectBrowserEvents(session.send('stage artifacts'));

    expect(modelAttempt).toBe(3);
    expect(stageExecutions).toBe(0);
    expect(pingExecutions).toBe(1);
    expect(events.filter((event) => event.type === 'tool_use_start')).toHaveLength(1);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'runtime_error',
        code: TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
      }),
    );
    expect(events.at(-1)).toMatchObject({
      type: 'result',
      isError: true,
      stopReason: 'tool_input_invalid',
    });
  });
});

describe('legacy raw tool-call model projection', () => {
  const messages: RuntimeMessage[] = [
    {
      id: 'legacy-assistant',
      role: 'assistant',
      content: '',
      toolCalls: [
        {
          id: 'legacy-raw-call',
          name: 'StructuredWrite',
          input: { _raw: '{"value":' },
        },
      ],
    },
    {
      id: 'legacy-result',
      role: 'tool',
      name: 'StructuredWrite',
      toolCallId: 'legacy-raw-call',
      content: 'legacy empty success',
    },
    { id: 'next-user', role: 'user', content: 'continue' },
  ];

  it('filters raw calls and paired results from OpenAI context', () => {
    const projected = toOpenAIMessages('', messages, {
      profile: { apiFormat: 'openai-chat-completions' } as never,
    });
    const serialized = JSON.stringify(projected);
    expect(serialized).not.toContain('_raw');
    expect(serialized).not.toContain('legacy empty success');
    expect(serialized).toContain('continue');
  });

  it('filters raw calls and paired results from Anthropic context', () => {
    const serialized = JSON.stringify(toAnthropicMessages(messages));
    expect(serialized).not.toContain('_raw');
    expect(serialized).not.toContain('legacy empty success');
    expect(serialized).toContain('continue');
  });
});
