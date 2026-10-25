import assert from 'node:assert/strict';
import {
  createMemoryStorageAdapter,
  createToolPool,
  type CreateRuntimeOptions,
  type AgentRuntime,
  type AgentTraceEvent,
  type RuntimeTool,
} from '../packages/core/src/core.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

export async function verifyActualSchemaIssueMetrics(
  createRuntime: (options: CreateRuntimeOptions) => Promise<AgentRuntime>,
) {
  const toolName = 'mcp__locode_page__submit';
  const properties = Object.fromEntries(
    Array.from({ length: 6 }, (_, index) => [`field${index}`, { type: 'number' }]),
  );
  let executions = 0;
  const tool: RuntimeTool = {
    name: toolName,
    description: 'Validate six diagnostic fields; no backend or file writes.',
    inputSchema: { type: 'object', properties },
    effects: { workspace: 'none' },
    async *execute() {
      yield* [];
      executions++;
      return { content: 'must not execute' };
    },
  };
  let childTurns = 0;
  let parentTurns = 0;
  let discoveryCalls = 0;
  let modelObservedCompleteFeedback = false;
  const traces: AgentTraceEvent[] = [];
  const model = new ScriptedBrowserModel(async (request) => {
    const child = request.metadata?.subagent === true;
    const turn = child ? ++childTurns : ++parentTurns;
    const rejected = request.messages.find(
      (message) => message.role === 'tool' && message.name === toolName,
    );
    if (child && rejected) {
      for (const name of Object.keys(properties))
        assert.ok(rejected.content.includes(`/${name} must be number`));
      assert.ok(!rejected.content.includes('private-diagnostic-value'));
      modelObservedCompleteFeedback = true;
    }
    if (!child && turn > 1)
      return browserStreamEvents([
        { type: 'text_delta', text: 'diagnostic observed' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    if (child && turn > 2 + discoveryCalls)
      return browserStreamEvents([
        { type: 'text_delta', text: 'schema errors observed; no write executed' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    const discover =
      child && turn === 1 && !request.tools.some((candidate) => candidate.name === toolName);
    if (discover) discoveryCalls++;
    const name = child ? (discover ? 'ToolSearch' : toolName) : 'Agent';
    const input = child
      ? discover
        ? { query: toolName, names: [toolName] }
        : Object.fromEntries(
            Object.keys(properties).map((key) => [key, 'private-diagnostic-value']),
          )
      : {
          subagent_type: 'schema-auditor',
          description: 'observe rejection',
          prompt: 'Validate diagnostic fields.',
          access: 'read',
        };
    return browserStreamEvents([
      { type: 'message_start', messageId: `counts-${child}-${turn}` },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `counts-call-${child}-${turn}`,
        name,
        inputDelta: JSON.stringify(input),
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]);
  });
  const workspace = createMemoryWorkspaceAdapter();
  const runtime = await createRuntime({
    subagents: { enabled: true },
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
      trace: {
        emit: (event) => {
          traces.push(event);
        },
      },
      agents: {
        async listAgents() {
          return [
            {
              name: 'schema-auditor',
              description: 'Observe safe schema diagnostics.',
              prompt: 'Only inspect diagnostics.',
              source: 'managed',
              tools: ['ToolSearch', toolName],
              access: 'read',
            },
          ];
        },
      },
    },
    toolRegistry: { createTools: (context) => [...createToolPool(context), tool] },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    await collectBrowserEvents(session.send('observe diagnostic counts'));
    const [run] = session.listSubagents();
    assert.equal(executions, 0);
    assert.equal(modelObservedCompleteFeedback, true);
    assert.equal(childTurns, 3 + discoveryCalls);
    assert.equal(run?.result?.metrics?.submitRejected, 2);
    assert.equal(run?.result?.metrics?.schemaIssueCount, 12);
    const messages = await session.readSubagentTranscript(run!.agentId);
    assert.equal(
      messages.some((message) => message.metadata?.runtime === 'tool_input_recovery'),
      false,
    );
    const rejections = messages.filter(
      (message) =>
        message.role === 'tool' && message.name === toolName && message.metadata?.isError,
    );
    assert.equal(rejections.length, 2);
    for (const rejection of rejections) {
      assert.equal(rejection.metadata?.errorCode, 'TOOL_INPUT_SCHEMA_INVALID');
      for (const name of Object.keys(properties))
        assert.ok(rejection.content.includes(`/${name} must be number`));
      assert.ok(!rejection.content.includes('private-diagnostic-value'));
    }
    const diagnostics = traces.filter(
      (event) => event.data && Array.isArray(event.data.schemaIssues),
    );
    assert.equal(diagnostics.length, 2);
    for (const event of diagnostics) {
      assert.equal(event.data?.issueCount, 6);
      assert.equal(event.data?.issuesTruncated, false);
      assert.equal((event.data?.schemaIssues as unknown[]).length, 4);
      assert.ok(!JSON.stringify(event.data).includes('private-diagnostic-value'));
    }
  } finally {
    await runtime.dispose();
  }
}
