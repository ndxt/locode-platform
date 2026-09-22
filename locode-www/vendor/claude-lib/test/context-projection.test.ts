import { describe, expect, it } from 'vitest';
import { createProxyModelAdapter } from '../packages/web/src/proxyModel.js';
import { analyzeContextUsage } from '../packages/core/src/runtime/contextBudget.js';
import { projectModelContext } from '../packages/core/src/adapters/contextProjection.js';
import type { ModelRequest } from '../packages/core/src/adapters/types.js';

const request: ModelRequest = {
  system: 'System',
  tools: [],
  messages: [
    {
      id: 'assistant',
      role: 'assistant',
      content: 'Checking',
      toolCalls: [{ id: 'read_1', name: 'Read', input: { file_path: '/menu' } }],
      metadata: { reasoningContent: 'A required reasoning replay', data: 'private debug data' },
    },
    {
      id: 'result',
      role: 'tool',
      toolCallId: 'read_1',
      content: 'Menu data',
      metadata: { fullResult: 'private full result' },
    },
  ],
};

describe('model context projection', () => {
  it('retains only complete OpenAI tool exchanges using the outbound admission rules', () => {
    const dangling = { ...request, messages: request.messages.slice(0, 1) };
    const projected = projectModelContext({ model: 'deepseek-chat' }, dangling);
    expect(projected.messages).toEqual([{ role: 'assistant', content: 'Checking' }]);
    expect(JSON.stringify(projected)).not.toContain('private debug data');
  });

  it('uses proxy provider configuration to count required reasoning for aliased model names', async () => {
    const adapter = createProxyModelAdapter({ provider: 'deepseek', model: 'alias-model' });
    const event = await analyzeContextUsage({
      adapter,
      request: { ...request, sessionId: 'session_1' },
    });
    expect(event.breakdown?.reasoningTokens).toBeGreaterThan(0);
    const projected = adapter.contextProjection!(request);
    expect(JSON.stringify(projected)).toContain('A required reasoning replay');
    expect(JSON.stringify(projected)).not.toContain('private full result');
  });

  it('uses the proxy API format when a provider uses Anthropic messages', async () => {
    const adapter = createProxyModelAdapter({
      provider: 'deepseek',
      model: 'alias-model',
      apiFormat: 'anthropic',
    });
    const projected = adapter.contextProjection!(request);
    expect(projected.messages[1]).toMatchObject({
      role: 'user',
      content: [{ type: 'tool_result', content: 'Menu data' }],
    });
    const event = await analyzeContextUsage({
      adapter,
      request: { ...request, sessionId: 'session_1' },
    });
    expect(event.breakdown?.reasoningTokens).toBe(0);
    expect(event.breakdown?.toolResultTokens).toBeGreaterThan(0);
  });
});
