import assert from 'node:assert/strict';
import test from 'node:test';
import {
  measureModelContext,
  type ModelAdapter,
  type ModelRequest,
  type AgentStreamEvent,
} from '@local/claude-code-agent-runtime/browser';
import { projectModelContext } from '../../../vendor/claude-lib/packages/core/src/adapters/contextProjection.ts';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from '../../../vendor/claude-lib/test/browserHarness.ts';
import { PiModelProvider } from '../src/modelProvider.ts';
import { createPiAgentRuntime } from '../src/index.ts';

const done = () =>
  browserStreamEvents([
    { type: 'text_delta', text: 'done' },
    { type: 'message_stop', stopReason: 'stop' },
  ]);
const read = (id: number) =>
  browserStreamEvents([
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: `read-${id}`,
      name: 'ReadSkillResource',
      inputDelta: JSON.stringify({ uri: 'skill://guide/references/contract.md' }),
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);
type Usage = Extract<AgentStreamEvent, { type: 'context_usage' }>;
function assertConserved(usage: Usage) {
  assert.ok(usage.breakdown);
  assert.ok(usage.sourceBreakdown);
  assert.equal(
    Object.values(usage.breakdown).reduce((a, b) => a + b, 0),
    usage.inputTokensEstimate,
  );
  assert.equal(
    Object.values(usage.sourceBreakdown).reduce((a, b) => a + b, 0),
    usage.breakdown.messageTokens + usage.breakdown.toolResultTokens,
  );
  assert.ok(Object.values(usage.sourceBreakdown).every((x) => Number.isInteger(x) && x >= 0));
}

test('Pi request events measure retained Skill bodies and projected references, then classify compaction as history', async () => {
  const resource = 'ACTUAL REFERENCE '.repeat(200);
  const model = new ScriptedBrowserModel(() =>
    model.requests.length <= 2 ? read(model.requests.length) : done(),
  );
  const skill = {
    name: 'guide',
    description: 'guide',
    content: 'REQUIRED SKILL '.repeat(100),
    source: 'project' as const,
  };
  const workspace = createMemoryWorkspaceAdapter();
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      skills: { listSkills: async () => [skill], loadSkill: async () => skill },
    },
    skillResources: {
      listResources: async () => [],
      readResource: async (uri) => ({ uri, resource }),
    },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('/guide'));
    const usages = events.filter((event): event is Usage => event.type === 'context_usage');
    assert.equal(usages.length, model.requests.length);
    for (const [index, usage] of usages.entries()) {
      assertConserved(usage);
      assert.equal(usage.modelRequestId, model.requests[index]!.trace?.modelRequestId);
      assert.equal(usage.estimateSource, 'local');
      assert.ok(usage.measuredAt);
    }
    const last = usages.at(-1)!;
    assert.ok(last.sourceBreakdown!.skillEntryTokens > 0);
    assert.ok(last.sourceBreakdown!.skillReferenceTokens > 0);
    assert.ok(last.toolResultBreakdown);
    assert.equal(last.toolResultBreakdown.resultCount, 2);
    assert.equal(last.toolResultBreakdown.largestResults.rank_1?.toolName, 'ReadSkillResource');
    assert.ok(!JSON.stringify(last.toolResultBreakdown).includes('skill://guide'));
    assert.ok(last.sourceBreakdown!.historyTokens > 0);
    assert.ok(
      last.toolResultChars < resource.length * 2,
      'only the projected duplicate marker counts',
    );
    assert.equal(
      (await session.getMessages())
        .filter((m) => m.role === 'tool')
        .reduce((n, m) => n + m.content.length, 0),
      resource.length * 2,
    );

    await session.compact({ keepLastMessages: 2, summaryMaxChars: 1000 });
    const resumed = await collectBrowserEvents(session.send('continue'));
    const compacted = resumed.find((event): event is Usage => event.type === 'context_usage')!;
    assertConserved(compacted);
    assert.equal(compacted.sourceBreakdown!.skillEntryTokens, 0);
    assert.ok(compacted.sourceBreakdown!.historyTokens > 0);
  } finally {
    await runtime.dispose();
  }
});

test('Pi remeasures the actual request after automatic compaction', async () => {
  const model: ScriptedBrowserModel & ModelAdapter = new ScriptedBrowserModel(() =>
    model.requests.length <= 2 ? read(model.requests.length) : done(),
  );
  let counts = 0;
  model.countTokens = async () => [1, 1, 75, 17][counts++] ?? 17;
  const workspace = createMemoryWorkspaceAdapter();
  const runtime = await createPiAgentRuntime({
    adapters: { model, workspace, permissions: browserAutoPermission() },
    context: { maxInputTokens: 100, compact: { keepLastMessages: 2, summaryMaxChars: 1000 } },
    skillResources: {
      listResources: async () => [],
      readResource: async (uri) => ({ uri, resource: 'REF '.repeat(200) }),
    },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const events = await collectBrowserEvents(session.send('read twice'));
    const usage = events.filter((event): event is Usage => event.type === 'context_usage').at(-1)!;
    assertConserved(usage);
    assert.equal(counts, 4);
    assert.equal(usage.inputTokensEstimate, 17);
    assert.equal(usage.compacted, true);
    assert.equal(usage.messageCount, model.requests.at(-1)!.messages.length);
    assert.equal(usage.modelRequestId, model.requests.at(-1)!.trace?.modelRequestId);
  } finally {
    await runtime.dispose();
  }
});

for (const format of ['openai', 'anthropic'] as const) {
  test(`Pi preserves ${format} provider projection, token counter binding and image boundaries`, async () => {
    let counted = '';
    const delegate: ModelAdapter = {
      stream: done,
      contextProjection(request) {
        assert.equal(this, delegate);
        assert.equal(request.metadata?.engineId, 'pi');
        return projectModelContext({ model: 'selected-model', apiFormat: format }, request);
      },
      async countTokens({ text, model }) {
        assert.equal(this, delegate);
        assert.equal(model, 'selected-model');
        counted = text;
        return 1001;
      },
    };
    const provider = new PiModelProvider(delegate);
    const request: ModelRequest = {
      model: 'selected-model',
      system: 'SYSTEM',
      tools: [],
      messages: [
        {
          id: 'u',
          role: 'user',
          content: 'IGNORED FALLBACK '.repeat(500),
          contentBlocks: [
            { type: 'text', text: 'REAL CONTENT' },
            { type: 'image', data: 'A'.repeat(100_000) },
          ],
          metadata: { data: 'PRIVATE METADATA' },
        },
        {
          id: 'a',
          role: 'assistant',
          content: '',
          toolCalls: [{ id: 'call', name: 'Read', input: { path: 'ARGUMENT_MARKER' } }],
        },
        {
          id: 't',
          role: 'tool',
          toolCallId: 'call',
          content: 'TOOL CONTENT',
          metadata: { fullResult: 'IGNORED FULL RESULT' },
        },
      ],
    };
    const result = await measureModelContext(provider, request);
    assert.equal(result.estimateSource, 'adapter');
    assert.equal(result.breakdown.imageTokens, 1024);
    assert.equal(result.inputTokensEstimate, 2025);
    assert.ok(counted.includes('REAL CONTENT') && counted.includes('ARGUMENT_MARKER'));
    assert.doesNotMatch(counted, /IGNORED|PRIVATE METADATA|A{100}/);
    assert.ok(result.sourceBreakdown.toolResultTokens > 0);
  });
}

test('Pi local fallback is explicitly local when counting is absent, fails or returns invalid values', async () => {
  const request: ModelRequest = {
    system: 'SYSTEM',
    tools: [],
    messages: [{ id: 'u', role: 'user', content: '中文中文 ASCII' }],
  };
  const baseline = await measureModelContext(new PiModelProvider({ stream: done }), request);
  assert.equal(baseline.estimateSource, 'local');
  for (const countTokens of [
    async () => {
      throw new Error('unavailable');
    },
    async () => NaN,
    async () => -1,
  ]) {
    const result = await measureModelContext(
      new PiModelProvider({ stream: done, countTokens }),
      request,
    );
    assert.deepEqual(result, baseline);
  }
});
