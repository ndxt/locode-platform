import { describe, expect, it, vi } from 'vitest';
import type {
  ModelAdapter,
  ModelContextProjection,
  ModelRequest,
} from '../packages/core/src/adapters/types.js';
import type { ContextUsageEvent, RuntimeMessage } from '../packages/core/src/protocol/events.js';
import type { AgentTraceEvent } from '../packages/core/src/protocol/trace.js';
import { createAnthropicCompatibleModelAdapter } from '../packages/core/src/adapters/anthropicModel.js';
import { createOpenAICompatibleModelAdapter } from '../packages/core/src/adapters/model.js';
import { projectModelContext } from '../packages/core/src/adapters/contextProjection.js';
import { analyzeContextUsage } from '../packages/core/src/runtime/contextBudget.js';
import { skillInstructionMetadata } from '../packages/core/src/runtime/skillInstructions.js';
import { createReadMcpResourceTool } from '../packages/core/src/tools/mcp/createReadMcpResourceTool.js';
import type { ToolExecutionContext } from '../packages/core/src/tools/types.js';
import { toolResultMetadata } from '../packages/core/src/vendor/claude-code-core/toolExecution.js';
import { createClaudeCodeAgentRuntime } from '../packages/core/src/runtime/createRuntime.js';
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js';
import {
  autoPermission,
  collect,
  createTempWorkspace,
  ScriptedModel,
  streamEvents,
} from './helpers.js';

const skill = {
  name: 'example',
  content: 'SKILL_BODY_SENTINEL '.repeat(50),
  source: '/private/skill/source',
};
const referenceUri = 'skill://example/references/forms/input.md';
const messages: RuntimeMessage[] = [
  { id: 'user', role: 'user', content: 'Review the current form.' },
  {
    id: 'skill',
    role: 'user',
    content: skill.content,
    metadata: skillInstructionMetadata(skill, 'PRIVATE_INVOCATION_ARGUMENT'),
  },
  {
    id: 'assistant',
    role: 'assistant',
    content: 'Read the contract and existing file.',
    toolCalls: [
      { id: 'reference-call', name: 'ReadMcpResource', input: { uri: referenceUri } },
      { id: 'file-call', name: 'Read', input: { file_path: 'form.json' } },
    ],
    metadata: { reasoningContent: 'REPLAYED_REASONING '.repeat(10) },
  },
  {
    id: 'reference',
    role: 'tool',
    toolCallId: 'reference-call',
    name: 'ReadMcpResource',
    content: 'REFERENCE_BODY_SENTINEL '.repeat(80),
    metadata: { contextSource: 'skill_reference', fullResult: 'PRIVATE_FULL_RESULT' },
  },
  {
    id: 'file',
    role: 'tool',
    toolCallId: 'file-call',
    name: 'Read',
    content: 'Existing form data '.repeat(40),
    metadata: { data: { authorization: 'PRIVATE_CREDENTIAL' } },
  },
];
const request: ModelRequest = {
  system: 'System instructions',
  model: 'generic',
  tools: [{ name: 'Read', description: 'Read a file', inputSchema: { type: 'object' } }],
  messages,
};

function adapterFor(format: 'openai' | 'anthropic'): ModelAdapter {
  return format === 'anthropic'
    ? createAnthropicCompatibleModelAdapter({ model: 'generic' })
    : createOpenAICompatibleModelAdapter({
        model: 'generic',
        provider: 'deepseek',
        baseURL: 'https://example.invalid/v1',
      });
}

function measure(adapter: ModelAdapter, value = request) {
  return analyzeContextUsage({
    adapter,
    context: { maxInputTokens: 200_000, mode: 'observe' },
    request: { ...value, sessionId: 'session', modelRequestId: 'request' },
  });
}

function expectConserved(event: ContextUsageEvent) {
  const source = event.sourceBreakdown!;
  expect(Object.values(source).every((count) => Number.isInteger(count) && count >= 0)).toBe(true);
  expect(Object.values(source).reduce((sum, count) => sum + count, 0)).toBe(
    event.breakdown!.messageTokens + event.breakdown!.toolResultTokens,
  );
  expect(Object.values(event.breakdown!).reduce((sum, count) => sum + count, 0)).toBe(
    event.inputTokensEstimate,
  );
}

function withoutProvenance(projection: ModelContextProjection): ModelContextProjection {
  const { messageSources: _sources, ...visible } = projection;
  return visible;
}

describe('context source attribution (estimates, not provider usage)', () => {
  it.each(['openai', 'anthropic'] as const)(
    'attributes %s visible tool results to calls without exposing parameters or hidden bodies',
    async (format) => {
      const event = await measure(adapterFor(format));
      const result = event.toolResultBreakdown!;
      expect(result.resultCount).toBe(2);
      const largest = Object.values(result.largestResults);
      expect(largest.map((entry) => entry.toolName)).toEqual(['ReadMcpResource', 'Read']);
      expect(largest.every((entry) => entry.projectedBytes >= entry.projectedChars)).toBe(true);
      expect(largest[0]?.inputHash).not.toBe(largest[1]?.inputHash);
      expect(largest.every((entry) => /^[0-9a-f]{16}$/.test(entry.toolCallIdHash!))).toBe(true);
      expect(
        largest.reduce((sum, entry) => sum + entry.tokensEstimate, 0) +
          result.omittedTokensEstimate +
          result.unattributedTokensEstimate,
      ).toBe(event.breakdown!.toolResultTokens);
      const serialized = JSON.stringify(result);
      for (const value of [
        referenceUri,
        'form.json',
        'REFERENCE_BODY_SENTINEL',
        'PRIVATE_FULL_RESULT',
        'PRIVATE_CREDENTIAL',
      ]) {
        expect(serialized).not.toContain(value);
      }
      expectConserved(event);
    },
  );

  it('bounds top results, keeps the complete denominator, and separates same-name different inputs', async () => {
    const many: RuntimeMessage[] = [
      {
        id: 'calls',
        role: 'assistant',
        content: '',
        toolCalls: Array.from({ length: 17 }, (_, i) => ({
          id: `c${i}`,
          name: 'Read',
          input: { path: i % 2 },
        })),
      },
      ...Array.from(
        { length: 17 },
        (_, i): RuntimeMessage => ({
          id: `r${i}`,
          role: 'tool',
          toolCallId: `c${i}`,
          content: '文'.repeat(100 + i),
          metadata: { fullResult: 'HIDDEN'.repeat(10000) },
        }),
      ),
    ];
    const countTokens = vi.fn(async () => 10000);
    const event = await measure(
      { ...adapterFor('openai'), countTokens },
      { ...request, messages: many },
    );
    const result = event.toolResultBreakdown!;
    expect(Object.keys(result.largestResults)).toHaveLength(12);
    expect(result.resultCount).toBe(17);
    expect(result.omittedResultCount).toBe(5);
    expect(result.omittedTokensEstimate).toBeGreaterThan(0);
    const entries = Object.values(result.largestResults);
    expect(new Set(entries.map((entry) => entry.inputHash)).size).toBe(2);
    expect(entries[0]!.projectedChars).toBeGreaterThan(entries.at(-1)!.projectedChars);
    expect(
      entries.reduce((sum, entry) => sum + entry.tokensEstimate, 0) +
        result.omittedTokensEstimate +
        result.unattributedTokensEstimate,
    ).toBe(event.breakdown!.toolResultTokens);
    expect(countTokens).toHaveBeenCalledTimes(1);
    expectConserved(event);
  });

  it('leaves unknown call identity and oversized argument hashes explicitly unavailable', async () => {
    const unlinked = await measure({
      ...adapterFor('openai'),
      contextProjection: () => ({
        system: '',
        tools: [],
        messages: [{ role: 'tool', tool_call_id: 'unknown', content: 'visible' }],
      }),
    });
    expect(unlinked.toolResultBreakdown!.largestResults.rank_1).toMatchObject({
      toolName: null,
      toolCallIdHash: null,
      inputHash: null,
      inputChars: null,
    });
    const large = await measure(adapterFor('openai'), {
      ...request,
      messages: [
        {
          id: 'a',
          role: 'assistant',
          content: '',
          toolCalls: [{ id: 'big', name: 'Read', input: { secret: 'x'.repeat(100000) } }],
        },
        { id: 'b', role: 'tool', toolCallId: 'big', content: 'visible' },
      ],
    });
    expect(large.toolResultBreakdown!.largestResults.rank_1).toMatchObject({
      inputHash: null,
      inputHashBudgetExceeded: true,
    });
    expect(JSON.stringify(large.toolResultBreakdown)).not.toContain('secret');
  });
  it.each(['openai', 'anthropic'] as const)(
    'partitions %s visible sources without changing existing totals or counting hidden data',
    async (format) => {
      const adapter = adapterFor(format);
      const event = await measure(adapter);
      const unmarkedRequest = {
        ...request,
        messages: request.messages.map((message) => {
          const {
            contextSource: _source,
            runtime: _runtime,
            skill: _skill,
            ...metadata
          } = message.metadata ?? {};
          return { ...message, metadata };
        }),
      };
      expect(withoutProvenance(adapter.contextProjection!(request))).toEqual(
        withoutProvenance(adapter.contextProjection!(unmarkedRequest)),
      );
      const untagged = await measure({
        ...adapter,
        contextProjection: (input) => withoutProvenance(adapter.contextProjection!(input)),
      });
      expect(event.breakdown).toEqual(untagged.breakdown);
      expect(event.inputTokensEstimate).toBe(untagged.inputTokensEstimate);
      expect(event.bodyChars).toBe(untagged.bodyChars);
      expect(event.toolResultChars).toBe(untagged.toolResultChars);
      expect(event.status).toBe(untagged.status);
      expectConserved(event);
      for (const key of [
        'skillEntryTokens',
        'skillReferenceTokens',
        'toolResultTokens',
        'historyTokens',
      ] as const) {
        expect(event.sourceBreakdown![key]).toBeGreaterThan(0);
      }
      expect(untagged.sourceBreakdown!.unattributedTokens).toBe(
        event.breakdown!.messageTokens + event.breakdown!.toolResultTokens,
      );
      const serialized = JSON.stringify(event);
      for (const privateValue of [
        skill.content,
        skill.source,
        referenceUri,
        'PRIVATE_INVOCATION_ARGUMENT',
        'REFERENCE_BODY_SENTINEL',
        'PRIVATE_FULL_RESULT',
        'PRIVATE_CREDENTIAL',
      ]) {
        expect(serialized).not.toContain(privateValue);
      }
    },
  );

  it('keeps per-block provenance when Anthropic merges different tool-result sources', () => {
    const projection = projectModelContext({ model: 'generic', apiFormat: 'anthropic' }, request);
    expect(projection.messageSources).toHaveLength(projection.messages.length);
    expect(projection.messageSources!.at(-1)).toEqual({
      source: 'unattributed',
      contentSources: ['skill_reference', 'tool_result'],
    });
    expect(projection.messages.at(-1)).toMatchObject({
      role: 'user',
      content: [{ type: 'tool_result' }, { type: 'tool_result' }],
    });
    expect(JSON.stringify(projection.messageSources)).not.toContain('SENTINEL');
  });

  it.each(['openai', 'anthropic'] as const)(
    'ignores orphan %s results and does not mistake summaries or tool names for skills',
    async (format) => {
      const adapter = adapterFor(format);
      const orphan = await measure(adapter, { ...request, messages: [messages[3]!] });
      expect(orphan.sourceBreakdown!.skillReferenceTokens).toBe(0);
      expect(orphan.toolResultChars).toBe(0);
      const summary = await measure(adapter, {
        ...request,
        messages: [{ ...messages[1]!, metadata: { runtime: 'compact_summary', skill: 'example' } }],
      });
      expect(summary.sourceBreakdown!.skillEntryTokens).toBe(0);
      expect(summary.sourceBreakdown!.historyTokens).toBeGreaterThan(0);
      const legacy = await measure(adapter, {
        ...request,
        messages: messages.map((message) =>
          message.id === 'reference'
            ? { ...message, metadata: { data: { uri: referenceUri } } }
            : message,
        ),
      });
      expect(legacy.sourceBreakdown!.skillReferenceTokens).toBe(0);
      expect(legacy.sourceBreakdown!.toolResultTokens).toBeGreaterThan(0);
      const retained = await measure(adapter, { ...request, messages: [messages[1]!] });
      const duplicate = await measure(adapter, {
        ...request,
        messages: [messages[1]!, { ...messages[1]!, id: 'duplicate' }],
      });
      expect(duplicate.sourceBreakdown!.skillEntryTokens).toBeGreaterThan(
        retained.sourceBreakdown!.skillEntryTokens,
      );
      for (const event of [orphan, summary, legacy, retained, duplicate]) expectConserved(event);
    },
  );

  it.each([0, 1, 7, 1234.5, NaN, Infinity, -1])(
    'conserves the unchanged parent buckets for adapter token count %s',
    async (count) => {
      const adapter = adapterFor('anthropic');
      const countTokens = vi.fn(async () => count);
      const measured = await measure({ ...adapter, countTokens });
      const countedText = countTokens.mock.calls;
      expect(countedText).toHaveLength(1);
      const untaggedCounter = vi.fn(async () => count);
      const untagged = await measure({
        ...adapter,
        countTokens: untaggedCounter,
        contextProjection: (value) => withoutProvenance(adapter.contextProjection!(value)),
      });
      expect(countTokens.mock.calls).toEqual(untaggedCounter.mock.calls);
      expect(measured.breakdown).toEqual(untagged.breakdown);
      expect(measured.estimateSource).toBe(untagged.estimateSource);
      expectConserved(measured);
    },
  );

  it('counts only projected contentBlocks and keeps image/reasoning tokens outside source estimates', async () => {
    const value = {
      ...request,
      messages: [
        {
          ...messages[1]!,
          content: 'HIDDEN_FALLBACK'.repeat(10000),
          contentBlocks: [
            { type: 'text' as const, text: 'Visible skill' },
            { type: 'image' as const, data: 'A'.repeat(10000) },
          ],
        },
        ...messages.slice(2),
      ],
    };
    const event = await measure(adapterFor('openai'), value);
    expect(event.breakdown!.imageTokens).toBeGreaterThan(0);
    expect(event.breakdown!.reasoningTokens).toBeGreaterThan(0);
    expect(event.sourceBreakdown!.skillEntryTokens).toBeLessThan(100);
    expectConserved(event);
  });

  it('preserves local fallback and attributes an empty custom projection conservatively', async () => {
    const adapter = adapterFor('openai');
    const countTokens = vi.fn(async () => {
      throw new Error('Optional counter unavailable');
    });
    const fallback = await measure({ ...adapter, countTokens });
    const local = await measure(adapter);
    expect(countTokens).toHaveBeenCalledTimes(1);
    expect(fallback.breakdown).toEqual(local.breakdown);
    expect(fallback.sourceBreakdown).toEqual(local.sourceBreakdown);
    expect(fallback.estimateSource).toBe('local');
    expectConserved(fallback);

    const empty = await measure({
      ...adapter,
      countTokens: async () => 7,
      contextProjection: () => ({ system: '', messages: [], tools: [] }),
    });
    expect(empty.sourceBreakdown!.unattributedTokens).toBe(7);
    expectConserved(empty);
  });

  it('handles custom projections with missing or invalid provenance conservatively', async () => {
    const adapter = adapterFor('openai');
    for (const source of [undefined, '__proto__']) {
      const event = await measure({
        ...adapter,
        contextProjection: () => ({
          system: '',
          tools: [],
          messages: [{ role: 'user', content: skill.content }],
          ...(source ? { messageSources: [{ source: source as never }] } : {}),
        }),
      });
      expect(event.sourceBreakdown!.unattributedTokens).toBe(event.breakdown!.messageTokens);
      expectConserved(event);
    }
  });
});

describe('built-in resource source marker', () => {
  async function read(uri: string, resource: unknown = 'A real reference') {
    const context = {
      services: { mcp: { readResource: async () => resource } },
    } as unknown as ToolExecutionContext;
    const result = await createReadMcpResourceTool().execute({ uri }, context).next();
    if (!result.done) throw new Error('Unexpected resource event');
    return result.value;
  }

  it('marks only successful string references without adding markers to visible content', async () => {
    const result = await read(referenceUri);
    expect(result.contextSource).toBe('skill_reference');
    expect(result.content).toBe('A real reference');
    expect(toolResultMetadata(result)?.contextSource).toBe('skill_reference');
    expect(toolResultMetadata({ ...result, isError: true })?.contextSource).toBeUndefined();
    expect(
      (await read(referenceUri, { error: 'unknown result shape' })).contextSource,
    ).toBeUndefined();
  });

  it.each([
    'skill://example/SKILL.md',
    'skill://_instructions/AGENTS.md',
    'skill://example/references/../SKILL.md',
    'skill://example/references/%2E%2E/secret',
    'skill://example/references/a.md?token=secret',
    'skill://example/references/a.md#section',
    'custom://example/references/a.md',
  ])('leaves unsupported resource URI %s as an ordinary tool result', async (uri) => {
    expect((await read(uri)).contextSource).toBeUndefined();
  });

  it('measures the clipped result retained by core, not its preserved full body', async () => {
    const workspace = await createTempWorkspace();
    try {
      const traces: AgentTraceEvent[] = [];
      let retained: RuntimeMessage | undefined;
      const model = new ScriptedModel(async (input) => {
        retained = input.messages.find((message) => message.role === 'tool');
        return streamEvents(
          retained
            ? [
                { type: 'text_delta', text: 'Done' },
                { type: 'message_stop', stopReason: 'stop' },
              ]
            : [
                {
                  type: 'tool_use_delta',
                  index: 0,
                  toolUseId: 'reference-call',
                  name: 'ReadMcpResource',
                  inputDelta: JSON.stringify({ uri: referenceUri }),
                },
                { type: 'message_stop', stopReason: 'tool_calls' },
              ],
        );
      });
      const runtime = await createClaudeCodeAgentRuntime({
        context: { mode: 'observe', toolResultBudget: { maxModelChars: 500 } },
        adapters: {
          model,
          trace: (event) => {
            traces.push(event);
          },
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          mcp: {
            listResources: async () => [],
            readResource: async () => 'PRIVATE_REFERENCE '.repeat(1000),
          },
        },
      });
      const session = await runtime.createSession({ cwd: workspace.cwd });
      const events = await collect(session.send('Read the reference'));
      expect(retained!.content.length).toBeLessThan(800);
      expect(retained!.content).toContain('Tool result truncated');
      expect(retained!.metadata?.contextSource).toBe('skill_reference');
      const usage = events
        .filter((event): event is ContextUsageEvent => event.type === 'context_usage')
        .at(-1)!;
      expect(usage.toolResultChars).toBe(retained!.content.length);
      expect(usage.sourceBreakdown!.skillReferenceTokens).toBeGreaterThan(0);
      expect(usage.sourceBreakdown!.skillReferenceTokens).toBeLessThan(300);
      expect(JSON.stringify(usage)).not.toContain('PRIVATE_REFERENCE');
      const analyzed = traces.filter((event) => event.name === 'context.analyzed').at(-1)!;
      expect(analyzed.data!.sourceBreakdown).toEqual(usage.sourceBreakdown);
      expect(analyzed.data!.breakdown).toEqual(usage.breakdown);
      expect(analyzed.data!.toolResultBreakdown).toEqual(usage.toolResultBreakdown);
      expect(JSON.stringify(analyzed.data)).not.toMatch(/PRIVATE_REFERENCE|skill:\/\//);
      expectConserved(usage);
    } finally {
      await workspace.cleanup();
    }
  });
});
