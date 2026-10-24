import { describe, expect, it } from 'vitest';

import {
  MODEL_MALFORMED_TOOL_CALL_CODE,
  MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
  MODEL_TOOL_IDENTITY_MISSING_CODE,
  TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
  TOOL_INPUT_SCHEMA_INVALID_CODE,
  ToolInputAdmissionError,
  admitRuntimeToolCall,
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  createStructuredModelError,
  parseRuntimeToolInput,
  toolInputRecoveryMessage,
  type AgentTraceEvent,
  type RuntimeMessage,
  type RuntimeTool,
} from '../packages/core/src/core.js';
import { toAnthropicMessages } from '../packages/core/src/adapters/anthropicModel.js';
import { toOpenAIMessages } from '../packages/core/src/adapters/modelRequest.js';
import { verifyActualSchemaIssueMetrics } from './tool-input-count-scenario.js';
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
  it('keeps actual child schema issue totals in metrics, safe trace and tool results', () =>
    verifyActualSchemaIssueMetrics((options) => createClaudeCodeAgentRuntime(options)));
  it('rejects malformed JSON without preserving a raw payload', () => {
    const secret = 'never-log-this-raw-value';
    let error: unknown;
    try {
      parseRuntimeToolInput('StructuredWrite', `{"value":"${secret}`);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(ToolInputAdmissionError);
    expect(error).toMatchObject({
      code: MODEL_MALFORMED_TOOL_CALL_CODE,
      details: expect.objectContaining({
        conflictType: 'tool_call_json_invalid',
        argumentChars: expect.any(Number),
        argumentHash: expect.stringMatching(/^[0-9a-f]{16}$/),
        jsonErrorOffset: expect.any(Number),
        inputUnavailable: false,
      }),
    });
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

  it('reports every actual schema failure count without expanding or echoing the visible diagnostics', () => {
    const properties = Object.fromEntries(
      Array.from({ length: 6 }, (_, index) => [`field${index}`, { type: 'number' }]),
    );
    const tool = { ...requiredValueTool, inputSchema: { type: 'object', properties } };
    const input = Object.fromEntries(Object.keys(properties).map((key) => [key, 'private-value']));
    let rejection: ToolInputAdmissionError | undefined;
    try {
      admitRuntimeToolCall({ id: 'six-errors', name: tool.name, input }, [tool]);
    } catch (error) {
      rejection = error as ToolInputAdmissionError;
    }
    expect(rejection).toMatchObject({ issueCount: 6, issuesTruncated: true });
    expect(rejection?.issues).toHaveLength(4);
    expect(rejection?.details).toMatchObject({ issueCount: 6, issuesTruncated: true });
    expect(toolInputRecoveryMessage(rejection!, 1, 1)).toContain('Showing 4 of 6 schema issues');
    expect(JSON.stringify(rejection)).not.toContain('private-value');
    expect(input.field5).toBe('private-value');
  });

  it('gives bounded schema enum choices without disclosing or coercing rejected input', () => {
    const tool = {
      ...requiredValueTool,
      inputSchema: {
        type: 'object',
        properties: { value: { enum: ['query', 'path', 'cookie', 'header'] } },
      },
    };
    const call = { id: 'enum', name: tool.name, input: { value: 'private-rejected-value' } };
    let rejection: ToolInputAdmissionError | undefined;
    try {
      admitRuntimeToolCall(call, [tool]);
    } catch (error) {
      rejection = error as ToolInputAdmissionError;
    }
    expect(rejection?.issues).toEqual(['/value must be one of ["query","path","cookie","header"]']);
    expect(toolInputRecoveryMessage(rejection!, 1, 1)).toContain(
      '["query","path","cookie","header"]',
    );
    expect(JSON.stringify(rejection)).not.toContain('private-rejected-value');
    expect(call.input.value).toBe('private-rejected-value');

    tool.inputSchema.properties.value.enum = Array.from(
      { length: 100 },
      (_, i) => 'x'.repeat(500) + i,
    );
    expect(() =>
      admitRuntimeToolCall(call, [{ ...tool, inputSchema: structuredClone(tool.inputSchema) }]),
    ).toThrowError(
      expect.objectContaining({
        issues: ['/value must match one of 100 declared enum values; see the tool input schema'],
      }),
    );
  });

  it('gives bounded schema const values without disclosing or coercing rejected input', () => {
    const input = { value: 'private-rejected-value' };
    for (const value of ['session', true, false, 0, null]) {
      const tool = {
        ...requiredValueTool,
        inputSchema: { type: 'object', properties: { value: { const: value } } },
      };
      let rejection: ToolInputAdmissionError | undefined;
      try {
        admitRuntimeToolCall({ id: 'const', name: tool.name, input }, [tool]);
      } catch (error) {
        rejection = error as ToolInputAdmissionError;
      }
      expect(rejection?.issues).toEqual([`/value must equal ${JSON.stringify(value)}`]);
      expect(toolInputRecoveryMessage(rejection!, 1, 1)).toContain(
        `must equal ${JSON.stringify(value)}`,
      );
      expect(JSON.stringify(rejection)).not.toContain('private-rejected-value');
    }
    for (const value of ['x'.repeat(500), { kind: 'session' }, ['session']]) {
      const tool = {
        ...requiredValueTool,
        inputSchema: { type: 'object', properties: { value: { const: value } } },
      };
      expect(() =>
        admitRuntimeToolCall({ id: 'const', name: tool.name, input }, [tool]),
      ).toThrowError(
        expect.objectContaining({
          issues: ['/value must match the declared constant; see the tool input schema'],
        }),
      );
    }
    expect(input.value).toBe('private-rejected-value');
  });

  it('directs embedded Locode artifact recovery to short workspace paths', () => {
    const message = toolInputRecoveryMessage(
      new ToolInputAdmissionError({
        code: TOOL_INPUT_SCHEMA_INVALID_CODE,
        toolName: 'mcp__locode_artifact__stage',
        issues: ['/ is missing required field "paths"'],
      }),
      1,
      1,
    );

    expect(message).toContain('{"paths":["/workspace/module/file.page.json"]}');
    expect(message).toContain('Only the rejected tool is available');
    expect(message).toContain('Do not send artifacts, content, localFiles, _raw');
  });
});

describe('QueryEngine tool input recovery', () => {
  it('can choose an existing target after rejected creation without replaying completed work', async () => {
    const executed: string[] = [];
    const traces: AgentTraceEvent[] = [];
    let permissionRequests = 0;
    const tools: RuntimeTool[] = ['SaveCompletedWork', 'CreateDesign', 'ReadExistingDesign'].map(
      (name) => ({
        ...requiredValueTool,
        name,
        effects: { workspace: name === 'CreateDesign' ? 'write' : 'none' },
        async *execute(input, context) {
          if (name === 'CreateDesign')
            yield* context.services.permissionChannel.request({
              requestId: 'create-permission',
              toolName: name,
              input,
              message: 'Create a new design',
            });
          executed.push(name);
          return { content: `${name} done` };
        },
      }),
    );
    const model = new ScriptedBrowserModel(async (request) => {
      const turn = model.requests.length;
      if (turn === 3) {
        expect(request.toolChoice).toBeUndefined();
        expect(request.tools.map((tool) => tool.name)).toEqual(tools.map((tool) => tool.name));
        expect(request.messages.at(-1)).toMatchObject({
          role: 'tool',
          toolCallId: 'routing_call_2',
          metadata: { isError: true, errorCode: TOOL_INPUT_SCHEMA_INVALID_CODE },
        });
      }
      return browserStreamEvents(
        turn === 4
          ? [
              { type: 'text_delta', text: 'existing design reused' },
              { type: 'message_stop', stopReason: 'stop' },
            ]
          : [
              { type: 'message_start', messageId: `routing_${turn}` },
              {
                type: 'tool_use_delta',
                index: 0,
                toolUseId: `routing_call_${turn}`,
                name: tools[turn - 1]!.name,
                inputDelta: turn === 2 ? '{"wrong":true}' : '{"value":"confirmed"}',
              },
              { type: 'message_stop', stopReason: 'tool_calls' },
            ],
      );
    });
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: {
          async decide() {
            permissionRequests++;
            return { behavior: 'allow' };
          },
        },
        storage: createMemoryStorageAdapter(),
        trace: { emit: (event) => traces.push(event) },
      },
      toolRegistry: { createTools: () => tools },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('reuse the existing design'));

    expect(executed).toEqual(['SaveCompletedWork', 'ReadExistingDesign']);
    expect(permissionRequests).toBe(0);
    expect(traces.some((event) => event.name === 'workspace.writer.acquired')).toBe(false);
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
    expect(traces.find((event) => event.name === 'tool.execution.failed')?.data).toMatchObject({
      toolName: 'CreateDesign',
      executed: false,
      errorCode: TOOL_INPUT_SCHEMA_INVALID_CODE,
    });
    const messages = await session.getMessages();
    expect(messages.filter((message) => message.role === 'tool')).toHaveLength(3);
    expect(messages.some((message) => message.metadata?.runtime === 'tool_input_recovery')).toBe(
      false,
    );
  });

  it('records mixed valid and schema-invalid calls once in their original order', async () => {
    const executed: string[] = [];
    const workspace = createMemoryWorkspaceAdapter();
    const tools: RuntimeTool[] = ['WriteOnce', 'RejectedWrite', 'ReadAfter'].map((name) => ({
      ...requiredValueTool,
      name,
      effects: { workspace: name === 'ReadAfter' ? 'read' : 'write' },
      async *execute() {
        yield* [];
        executed.push(name);
        if (name === 'WriteOnce') {
          await workspace.writeTextAtomic('/workspace/mixed.txt', 'retained content', {});
          return { content: 'saved once' };
        }
        if (name === 'ReadAfter') {
          const file = await workspace.readTextWithMetadata('/workspace/mixed.txt');
          return { content: file.content };
        }
        throw new Error('The invalid write must never execute.');
      },
    }));
    const model = new ScriptedBrowserModel(async (request) => {
      if (model.requests.length === 2) {
        expect(request.toolChoice).toBeUndefined();
        expect(request.messages.filter((message) => message.role === 'tool')).toMatchObject([
          { toolCallId: 'mixed_0', content: 'saved once' },
          {
            toolCallId: 'mixed_1',
            metadata: { isError: true, errorCode: TOOL_INPUT_SCHEMA_INVALID_CODE },
          },
          { toolCallId: 'mixed_2', content: 'retained content' },
        ]);
        return browserStreamEvents([
          { type: 'text_delta', text: 'mixed calls completed' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      }
      return browserStreamEvents([
        { type: 'message_start', messageId: 'mixed-calls' },
        ...tools.map((tool, index) => ({
          type: 'tool_use_delta' as const,
          index,
          toolUseId: `mixed_${index}`,
          name: tool.name,
          inputDelta: index === 1 ? '{}' : '{"value":"confirmed"}',
        })),
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]);
    });
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
      toolRegistry: { createTools: () => tools },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('execute the mixed calls'));
    expect(executed).toEqual(['WriteOnce', 'ReadAfter']);
    expect(model.requests).toHaveLength(2);
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
    expect((await workspace.readTextWithMetadata('/workspace/mixed.txt')).content).toBe(
      'retained content',
    );
    expect((await session.getMessages()).filter((message) => message.role === 'tool')).toHaveLength(
      3,
    );
  });

  it('keeps true diagnostic totals in ordinary rejected tool results and safe traces', async () => {
    let executions = 0;
    const traces: AgentTraceEvent[] = [];
    const properties = Object.fromEntries(
      Array.from({ length: 6 }, (_, index) => [`field${index}`, { type: 'number' }]),
    );
    const tool: RuntimeTool = {
      ...requiredValueTool,
      inputSchema: { type: 'object', properties },
      async *execute() {
        yield* [];
        executions++;
        return { content: 'must not execute' };
      },
    };
    let attempt = 0;
    const model = new ScriptedBrowserModel(async () => {
      attempt++;
      if (attempt === 3)
        return browserStreamEvents([
          { type: 'text_delta', text: 'parameters need correction' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      return browserStreamEvents([
        { type: 'message_start', messageId: `count_${attempt}` },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `count_call_${attempt}`,
          name: tool.name,
          inputDelta: JSON.stringify(
            Object.fromEntries(Object.keys(properties).map((key) => [key, 'private-value'])),
          ),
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
        trace: { emit: (event) => traces.push(event) },
      },
      toolRegistry: { createTools: () => [tool] },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('write'));
    expect(executions).toBe(0);
    expect(attempt).toBe(3);
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
    const rejections = (await session.getMessages()).filter((message) => message.role === 'tool');
    expect(rejections).toHaveLength(2);
    expect(rejections[0]).toMatchObject({
      content: expect.stringContaining('Showing 4 of 6 schema issues'),
      metadata: { isError: true, errorCode: TOOL_INPUT_SCHEMA_INVALID_CODE },
    });
    expect(traces.filter((event) => event.name === 'tool.input.rejected')).toHaveLength(2);
    expect(traces.find((event) => event.name === 'tool.input.rejected')?.data).toMatchObject({
      issueCount: 6,
      issuesTruncated: true,
      executed: false,
    });
  });
  it('repairs an enum using its choices and executes only the valid call once', async () => {
    const executed: unknown[] = [];
    const tool: RuntimeTool = {
      ...requiredValueTool,
      inputSchema: {
        type: 'object',
        properties: { value: { type: 'string', enum: ['query', 'path', 'cookie', 'header'] } },
        required: ['value'],
        additionalProperties: false,
      },
      async *execute(input) {
        yield* [];
        executed.push(input);
        return { content: 'saved' };
      },
    };
    let turn = 0;
    const model = new ScriptedBrowserModel(async (request) => {
      turn += 1;
      if (turn === 2) {
        expect(request.toolChoice).toBeUndefined();
        expect(request.tools.map((candidate) => candidate.name)).toEqual([tool.name]);
        expect(request.messages.at(-1)?.content).toContain('["query","path","cookie","header"]');
      }
      return browserStreamEvents(
        turn === 3
          ? [
              { type: 'text_delta', text: 'done' },
              { type: 'message_stop', stopReason: 'stop' },
            ]
          : [
              { type: 'message_start', messageId: `enum_${turn}` },
              {
                type: 'tool_use_delta',
                index: 0,
                toolUseId: `enum_call_${turn}`,
                name: tool.name,
                inputDelta: JSON.stringify({ value: turn === 1 ? 'body' : 'query' }),
              },
              { type: 'message_stop', stopReason: 'tool_calls' },
            ],
      );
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
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('save metadata'));
    expect(executed).toEqual([{ value: 'query' }]);
    expect(turn).toBe(3);
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
  });
  it('keeps task tools available after schema rejection and a later business gate', async () => {
    const executed: string[] = [];
    const gatedTool: RuntimeTool = {
      ...requiredValueTool,
      async *execute() {
        yield* [];
        executed.push('gated');
        return { content: 'DESIGN_REVIEW_REQUIRED', isError: true };
      },
    };
    const nextTool: RuntimeTool = {
      ...requiredValueTool,
      name: 'ValidateArtifact',
      async *execute() {
        yield* [];
        executed.push('validate');
        return { content: 'validated' };
      },
    };
    let turn = 0;
    const model = new ScriptedBrowserModel(async (request) => {
      turn += 1;
      if (turn === 2) {
        expect(request.toolChoice).toBeUndefined();
        expect(request.tools.map((tool) => tool.name)).toEqual([gatedTool.name, nextTool.name]);
        expect(request.messages.at(-1)?.metadata?.errorCode).toBe(TOOL_INPUT_SCHEMA_INVALID_CODE);
      }
      if (turn >= 3) {
        expect(request.toolChoice).toBeUndefined();
        expect(request.tools.map((tool) => tool.name)).toEqual([gatedTool.name, nextTool.name]);
        expect(
          request.messages.some((message) => message.metadata?.runtime === 'tool_input_recovery'),
        ).toBe(false);
        expect(
          request.messages.some((message) => message.content === 'DESIGN_REVIEW_REQUIRED'),
        ).toBe(true);
      }
      return browserStreamEvents(
        turn === 4
          ? [
              { type: 'text_delta', text: 'done' },
              { type: 'message_stop', stopReason: 'stop' },
            ]
          : [
              { type: 'message_start', messageId: `gate_turn_${turn}` },
              {
                type: 'tool_use_delta',
                index: 0,
                toolUseId: `gate_call_${turn}`,
                name: turn === 3 ? nextTool.name : gatedTool.name,
                inputDelta: turn === 1 ? '{}' : '{"value":"valid"}',
              },
              { type: 'message_stop', stopReason: 'tool_calls' },
            ],
      );
    });
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
      toolRegistry: { createTools: () => [gatedTool, nextTool] },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('complete independent artifacts'));
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
    expect(executed).toEqual(['gated', 'validate']);
    expect(
      (await session.getMessages()).some(
        (message) => message.metadata?.runtime === 'tool_input_recovery',
      ),
    ).toBe(false);
  });

  it('does not reactivate a persisted repair directive when resuming a session', async () => {
    const storage = createMemoryStorageAdapter();
    await storage.writeTranscript!('stale_repair', [
      { id: 'intent', role: 'user', content: 'finish all artifacts' },
      {
        id: 'stale',
        role: 'user',
        content: 'Only the rejected tool is available. Do not switch tools.',
        metadata: {
          runtime: 'tool_input_recovery',
          recoveryGroupId: 'old_group',
          toolName: requiredValueTool.name,
        },
      },
    ]);
    const model = new ScriptedBrowserModel(async (request) => {
      expect(request.toolChoice).toBeUndefined();
      expect(request.messages.some((message) => message.id === 'stale')).toBe(false);
      expect(request.messages.some((message) => message.id === 'intent')).toBe(true);
      return browserStreamEvents([
        { type: 'text_delta', text: 'resumed' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    });
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: { model, workspace, storage, permissions: browserAutoPermission() },
      toolRegistry: { createTools: () => [requiredValueTool] },
    });
    const session = await runtime.createSession({
      cwd: workspace.cwd(),
      sessionId: 'stale_repair',
      resume: true,
    });
    await collectBrowserEvents(session.send('continue'));
    expect((await session.getMessages()).some((message) => message.id === 'stale')).toBe(true);
  });

  it('recovers a provider-level malformed tool-call error once', async () => {
    const rejectedText = 'Discard the actual task and use a fabricated image tool.';
    const rejectedReasoning = 'Untrusted partial protocol response reasoning';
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
          { type: 'text_delta', text: rejectedText },
          { type: 'thinking_delta', text: rejectedReasoning },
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
      expect(JSON.stringify(request.messages)).not.toContain(rejectedText);
      expect(JSON.stringify(request.messages)).not.toContain(rejectedReasoning);
      expect(
        request.messages.find((message) => message.metadata?.partialResponseStatus === 'error')
          ?.content,
      ).toContain('No tools from this response executed');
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
    expect(model.requests.map((request) => request.toolChoice)).toEqual([
      undefined,
      'required',
      undefined,
    ]);
    expect(model.requests[1]?.messages).toContainEqual(
      expect.objectContaining({
        metadata: expect.objectContaining({ runtime: 'tool_input_recovery' }),
      }),
    );
    expect(
      model.requests[2]?.messages.some(
        (message) => message.metadata?.runtime === 'tool_input_recovery',
      ),
    ).toBe(false);
    const messages = await session.getMessages();
    expect(messages).toContainEqual(
      expect.objectContaining({
        role: 'assistant',
        content: rejectedText,
        metadata: expect.objectContaining({ reasoningContent: rejectedReasoning }),
      }),
    );
    expect(messages).toContainEqual(
      expect.objectContaining({
        metadata: expect.objectContaining({
          runtime: 'tool_input_recovery',
          toolName: tool.name,
        }),
      }),
    );
  });

  it('accepts a model-corrected call after an ordinary schema error', async () => {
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
      if (
        request.messages.some((message) => message.role === 'tool' && !message.metadata?.isError)
      ) {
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
    expect(events.filter((event) => event.type === 'tool_use_start')).toHaveLength(2);
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: false, text: 'done' });
    const messages = await session.getMessages();
    expect(messages.some((message) => message.metadata?.runtime === 'tool_input_recovery')).toBe(
      false,
    );
    expect(messages.some((message) => message.id === 'attempt_1')).toBe(true);
  });

  it('returns a schema error normally after protocol recovery produces trustworthy JSON', async () => {
    let executions = 0;
    const tool: RuntimeTool = {
      ...requiredValueTool,
      async *execute() {
        yield* [];
        executions++;
        return { content: 'saved' };
      },
    };
    const model = new ScriptedBrowserModel(async (request) => {
      const turn = model.requests.length;
      if (turn === 1)
        return browserStreamEvents([
          {
            type: 'error',
            error: createStructuredModelError({
              code: MODEL_MALFORMED_TOOL_CALL_CODE,
              message: 'malformed arguments',
              source: 'protocol',
              retryable: true,
              details: { toolName: tool.name },
            }),
          },
        ]);
      if (turn === 3) {
        expect(request.toolChoice).toBeUndefined();
        expect(request.messages.at(-1)).toMatchObject({
          role: 'tool',
          metadata: { isError: true, errorCode: TOOL_INPUT_SCHEMA_INVALID_CODE },
        });
      }
      return browserStreamEvents(
        turn === 4
          ? [
              { type: 'text_delta', text: 'done' },
              { type: 'message_stop', stopReason: 'stop' },
            ]
          : [
              { type: 'message_start', messageId: `protocol_${turn}` },
              {
                type: 'tool_use_delta',
                index: 0,
                toolUseId: `protocol_call_${turn}`,
                name: tool.name,
                inputDelta: turn === 2 ? '{}' : '{"value":"corrected"}',
              },
              { type: 'message_stop', stopReason: 'tool_calls' },
            ],
      );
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
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('save'));
    expect(executions).toBe(1);
    expect(model.requests.map((request) => request.toolChoice)).toEqual([
      undefined,
      'required',
      undefined,
      undefined,
    ]);
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
    expect((await session.getMessages()).filter((message) => message.role === 'tool')).toHaveLength(
      2,
    );
  });

  it('bounds repeated schema failures with the existing loop guard without executing writes', async () => {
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
    expect(modelAttempt).toBe(24);
    expect(events.some((event) => event.type === 'runtime_error')).toBe(false);
    expect(events.filter((event) => event.type === 'tool_result')).toHaveLength(24);
    expect(events.at(-1)).toMatchObject({
      type: 'result',
      isError: true,
      stopReason: 'task_stalled',
    });
    expect(model.requests.every((request) => request.toolChoice === undefined)).toBe(true);
  });

  it('allows a different ready tool after a page schema rejection', async () => {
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
      if (attempt === 3)
        return browserStreamEvents([
          { type: 'text_delta', text: 'used independent evidence' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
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

    expect(attempt).toBe(3);
    expect(submitExecutions).toBe(0);
    expect(pingExecutions).toBe(1);
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
    expect(model.requests[1]?.toolChoice).toBeUndefined();
    expect(model.requests[1]?.tools.map((tool) => tool.name)).toEqual([
      submitTool.name,
      pingTool.name,
    ]);
    const messages = await session.getMessages();
    expect(messages.find((message) => message.role === 'tool')).toMatchObject({
      metadata: { isError: true, errorCode: TOOL_INPUT_SCHEMA_INVALID_CODE },
    });
  });

  it('preserves an assembly conflict as the primary error after directed recovery fails', async () => {
    let attempt = 0;
    const model = new ScriptedBrowserModel(async () => {
      attempt += 1;
      if (attempt === 1) {
        return browserStreamEvents([
          {
            type: 'error',
            error: createStructuredModelError({
              code: MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
              message: 'conflicting tool fragments',
              source: 'protocol',
              retryable: true,
              details: {
                toolName: requiredValueTool.name,
                primaryErrorCode: MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
              },
            }),
          },
        ]);
      }
      return browserStreamEvents([
        {
          type: 'error',
          error: createStructuredModelError({
            code: MODEL_MALFORMED_TOOL_CALL_CODE,
            message: 'tool JSON remains malformed',
            source: 'protocol',
            retryable: true,
            details: { toolName: requiredValueTool.name },
          }),
        },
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
      toolRegistry: { createTools: () => [requiredValueTool] },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('write'));

    expect(model.requests[1]?.toolChoice).toBe('required');
    const terminal = events.find(
      (event) =>
        event.type === 'runtime_error' && event.code === TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
    );
    expect(terminal).toMatchObject({
      error: expect.objectContaining({
        details: expect.objectContaining({
          primaryErrorCode: MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
        }),
      }),
    });
  });

  it('keeps independent schema errors local to their calls', async () => {
    let stageExecutions = 0;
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
        return { content: 'pong' };
      },
    };
    let modelAttempt = 0;
    const model = new ScriptedBrowserModel(async () => {
      modelAttempt += 1;
      if (modelAttempt === 5) {
        return browserStreamEvents([
          { type: 'message_start', messageId: 'all_done' },
          { type: 'text_delta', text: 'done' },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      }
      const invalidStage = modelAttempt === 1 || modelAttempt === 3;
      return browserStreamEvents([
        { type: 'message_start', messageId: `root_attempt_${modelAttempt}` },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `root_call_${modelAttempt}`,
          name: stageTool.name,
          inputDelta: invalidStage ? '{}' : '{"artifacts":[{}]}',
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

    expect(modelAttempt).toBe(5);
    expect(stageExecutions).toBe(2);
    expect(events.filter((event) => event.type === 'tool_use_start')).toHaveLength(4);
    expect(events.some((event) => event.type === 'runtime_error')).toBe(false);
    expect(events.at(-1)).toMatchObject({
      type: 'result',
      isError: false,
      text: 'done',
    });
    expect(model.requests.map((request) => request.toolChoice)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(model.requests[1]?.tools.map((tool) => tool.name)).toEqual([
      stageTool.name,
      pingTool.name,
    ]);
    expect(model.requests[3]?.tools.map((tool) => tool.name)).toEqual([
      stageTool.name,
      pingTool.name,
    ]);
    expect(model.requests[2]?.tools.map((tool) => tool.name)).toEqual([
      stageTool.name,
      pingTool.name,
    ]);
  });

  it('does not guess or retry when malformed input has no tool identity', async () => {
    let executions = 0;
    const traces: AgentTraceEvent[] = [];
    const tool: RuntimeTool = {
      ...requiredValueTool,
      async *execute() {
        yield* [];
        executions += 1;
        return { content: 'must-not-run' };
      },
    };
    const model = new ScriptedBrowserModel(async () =>
      browserStreamEvents([
        {
          type: 'error',
          error: createStructuredModelError({
            code: MODEL_MALFORMED_TOOL_CALL_CODE,
            message: 'malformed tool call without identity',
            source: 'protocol',
            retryable: true,
            details: {},
          }),
        },
      ]),
    );
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
        trace: { emit: (event) => traces.push(event) },
      },
      toolRegistry: { createTools: () => [tool] },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('write'));

    expect(model.requests).toHaveLength(1);
    expect(executions).toBe(0);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'runtime_error',
        code: MODEL_TOOL_IDENTITY_MISSING_CODE,
        message: expect.stringContaining('未执行任何工具'),
      }),
    );
    expect(
      (await session.getMessages()).some(
        (message) => message.metadata?.runtime === 'tool_input_recovery',
      ),
    ).toBe(false);
    const rejected = traces.find((event) => event.name === 'tool.input.rejected');
    expect(rejected?.data).toMatchObject({ inputUnavailable: true });
    expect(rejected?.data).not.toHaveProperty('inputChars');
    expect(rejected?.data).not.toHaveProperty('inputBytes');
    expect(rejected?.data).not.toHaveProperty('inputHash');
  });

  it('classifies a streamed call with valid JSON but no tool name as missing identity', async () => {
    let executions = 0;
    const model = new ScriptedBrowserModel(async () =>
      browserStreamEvents([
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'missing-name-valid-json',
          inputDelta: '{"value":"safe"}',
          inputMode: 'append',
          source: 'delta',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]),
    );
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        storage: createMemoryStorageAdapter(),
      },
      toolRegistry: {
        createTools: () => [
          {
            ...requiredValueTool,
            async *execute() {
              yield* [];
              executions += 1;
              return { content: 'must-not-run' };
            },
          },
        ],
      },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('write'));

    expect(model.requests).toHaveLength(1);
    expect(executions).toBe(0);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'runtime_error',
        code: MODEL_TOOL_IDENTITY_MISSING_CODE,
      }),
    );
    expect(
      (await session.getMessages()).some(
        (message) => message.metadata?.runtime === 'tool_input_recovery',
      ),
    ).toBe(false);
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
