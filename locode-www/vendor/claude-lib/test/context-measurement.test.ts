import { describe, expect, it, vi } from 'vitest';
import {
  analyzeContextUsage,
  type ContextRequestShape,
} from '../packages/core/src/runtime/contextBudget.js';
import type { RuntimeMessage } from '../packages/core/src/protocol/events.js';
import type { ModelAdapter } from '../packages/core/src/adapters/types.js';
import { createOpenAICompatibleModelAdapter } from '../packages/core/src/adapters/model.js';
import { createAnthropicCompatibleModelAdapter } from '../packages/core/src/adapters/anthropicModel.js';

const adapter: ModelAdapter = {
  async *stream() {
    yield { type: 'message_stop' };
  },
};
const request: ContextRequestShape = {
  sessionId: 'session_1',
  model: 'generic',
  system: 'System instructions',
  messages: [{ id: 'user', role: 'user', content: 'Analyze menus' }],
  tools: [{ name: 'ReadContext', description: 'Read menus', inputSchema: { type: 'object' } }],
  modelRequestId: 'request_1',
};

function toolMessages(content: string, metadata?: Record<string, unknown>): RuntimeMessage[] {
  return [
    ...request.messages,
    {
      id: 'assistant',
      role: 'assistant',
      content: '',
      toolCalls: [{ id: 'call_1', name: 'ReadContext', input: {} }],
      metadata: { reasoningContent: 'Check the existing menus first.' },
    },
    { id: 'tool', role: 'tool', content, toolCallId: 'call_1', metadata },
  ];
}

async function measure(messages = request.messages, modelAdapter = adapter) {
  return analyzeContextUsage({
    adapter: modelAdapter,
    context: { maxInputTokens: 200_000 },
    request: { ...request, messages },
  });
}

describe('provider-visible context measurement', () => {
  it('does not count UI data or preserved full results a second time', async () => {
    const content = 'x'.repeat(675_000);
    const plain = await measure(toolMessages(content));
    const duplicate = await measure(
      toolMessages(content, { data: { payload: content }, fullResult: 'x'.repeat(800_000) }),
    );
    expect(duplicate.inputTokensEstimate).toBe(plain.inputTokensEstimate);
    expect(duplicate.inputTokensEstimate).toBeLessThan(170_000);
    expect(duplicate.toolResultChars).toBe(content.length);
    expect(duplicate.breakdown?.toolResultTokens).toBeGreaterThan(168_000);
    expect(duplicate.modelRequestId).toBe('request_1');
    expect(duplicate.measuredAt).toEqual(expect.any(Number));
    expect(duplicate.estimateSource).toBe('local');
  });

  it('counts contentBlocks instead of fallback content and ignores attachment metadata', async () => {
    const message: RuntimeMessage = {
      id: 'user',
      role: 'user',
      content: 'x'.repeat(800_000),
      contentBlocks: [{ type: 'text', text: 'Actual text' }],
      metadata: { attachments: [{ text: 'x'.repeat(800_000) }] },
    };
    const minimal = { ...message, content: '', metadata: undefined };
    expect((await measure([message])).inputTokensEstimate).toBe(
      (await measure([minimal])).inputTokensEstimate,
    );
  });

  it.each(['openai', 'anthropic'] as const)(
    'estimates %s images independently of base64 length',
    async (format) => {
      const modelAdapter =
        format === 'openai'
          ? createOpenAICompatibleModelAdapter({
              baseURL: 'https://example.com/v1',
              model: 'generic',
            })
          : createAnthropicCompatibleModelAdapter({ model: 'generic' });
      const messages = (data: string): RuntimeMessage[] => [
        {
          id: 'image',
          role: 'user',
          content: 'fallback',
          contentBlocks: [
            { type: 'text', text: 'Describe' },
            { type: 'image', data },
          ],
        },
      ];
      const small = await measure(messages('AAAA'), modelAdapter);
      const large = await measure(messages('A'.repeat(800_000)), modelAdapter);
      expect(large.inputTokensEstimate).toBe(small.inputTokensEstimate);
      expect(large.breakdown?.imageTokens).toBeGreaterThan(0);
      expect(large.bodyChars).toBeLessThan(1000);
    },
  );

  it('counts reasoning only when the configured adapter replays it', async () => {
    const options = { provider: 'deepseek', baseURL: 'https://example.com/v1', model: 'generic' };
    const messages = toolMessages('menu list');
    const replay = await measure(messages, createOpenAICompatibleModelAdapter(options));
    const disabled = await measure(
      messages,
      createOpenAICompatibleModelAdapter({ ...options, replayReasoningContent: false }),
    );
    const anthropic = await measure(
      messages,
      createAnthropicCompatibleModelAdapter({ model: 'generic' }),
    );
    expect(replay.breakdown?.reasoningTokens).toBeGreaterThan(0);
    expect(disabled.breakdown?.reasoningTokens).toBe(0);
    expect(anthropic.breakdown?.reasoningTokens).toBe(0);
    for (const event of [replay, disabled, anthropic]) {
      expect(Object.values(event.breakdown!).reduce((sum, value) => sum + value, 0)).toBe(
        event.inputTokensEstimate,
      );
      expect(event.breakdown?.toolResultTokens).toBeGreaterThan(0);
    }
  });

  it('excludes orphan tool results that the outbound serializer drops', async () => {
    const event = await measure([
      { id: 'tool', role: 'tool', toolCallId: 'missing', content: 'x'.repeat(800_000) },
    ]);
    expect(event.toolResultChars).toBe(0);
    expect(event.breakdown?.toolResultTokens).toBe(0);
  });

  it('preserves countTokens compatibility but supplies only visible text', async () => {
    const countTokens = vi.fn(async (input: { text: string; model?: string }) =>
      input.text ? 1234 : 0,
    );
    const event = await measure(
      toolMessages('Visible menu', { fullResult: 'SECRET_RUNTIME_DATA' }),
      { ...adapter, countTokens },
    );
    expect(countTokens).toHaveBeenCalledOnce();
    const counted = countTokens.mock.calls[0]![0];
    expect(counted.text).toContain('Visible menu');
    expect(counted.text).not.toContain('SECRET_RUNTIME_DATA');
    expect(counted.model).toBe('generic');
    expect(event.estimateSource).toBe('adapter');
    expect(event.inputTokensEstimate).toBe(1234);
    expect(Object.values(event.breakdown!).reduce((sum, value) => sum + value, 0)).toBe(1234);
  });

  it.each([NaN, Infinity, -1])('falls back for invalid adapter count %s', async (count) => {
    const expected = await measure();
    const actual = await measure(request.messages, { ...adapter, countTokens: async () => count });
    expect(actual.inputTokensEstimate).toBe(expected.inputTokensEstimate);
    expect(actual.estimateSource).toBe('local');
  });
});
