import { afterEach, describe, expect, it, vi } from 'vitest';
import { isStructuredModelError } from '../packages/core/src/adapters/modelErrors.js';
import type { ModelStreamEvent } from '../packages/core/src/adapters/types.js';
import {
  createAgentModelAdapter,
  createProxyModelAdapter,
  createVia3100Provider,
  DIRECT_LLM_PROVIDER_NOT_READY,
  LlmRouteError,
  PERSONAL_DIRECT_CONFIG_INVALID,
  PERSONAL_LLM_KEY_REJECTED,
  resolveLlmStreamEndpoint,
  selectLlmRoute,
} from '../packages/web/src/index.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('LLM route selection', () => {
  it('keeps the default path on the 3100 proxy', () => {
    expect(selectLlmRoute()).toEqual({ route: 'via-3100', reason: 'via-3100-default' });
    expect(selectLlmRoute({ personalDirect: null })).toEqual({
      route: 'via-3100',
      reason: 'via-3100-default',
    });
    expect(createVia3100Provider().route).toBe('via-3100');
    expect(resolveLlmStreamEndpoint()).toBe('/api/model/stream');
    expect(resolveLlmStreamEndpoint({ via3100Endpoint: '/api/agent/model/stream' })).toBe(
      '/api/agent/model/stream',
    );
  });

  it('selects direct only for a loopback proxy and refuses provider keys', () => {
    expect(selectLlmRoute({ personalDirect: { proxyOrigin: 'http://127.0.0.1:4317' } })).toEqual({
      route: 'direct',
      reason: 'personal-direct',
    });
    expect(() =>
      selectLlmRoute({
        personalDirect: { proxyOrigin: 'http://127.0.0.1:4317', apiKey: 'sk-local' } as never,
      }),
    ).toThrow(expect.objectContaining({ code: PERSONAL_LLM_KEY_REJECTED }));
    expect(() =>
      selectLlmRoute({ personalDirect: { proxyOrigin: 'https://api.example/v1' } }),
    ).toThrow(expect.objectContaining({ code: PERSONAL_DIRECT_CONFIG_INVALID }));
    expect(() =>
      resolveLlmStreamEndpoint({ personalDirect: { proxyOrigin: 'http://localhost:4317' } }),
    ).toThrow(LlmRouteError);
  });
});

describe('Via3100 provider', () => {
  it('posts the same agent stream request as the existing proxy adapter', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      ndjson([
        { type: 'text_delta', text: 'ok' },
        { type: 'message_stop', stopReason: 'end_turn' },
      ]),
    );
    const adapter = createAgentModelAdapter({
      endpoint: '/api/agent/model/stream',
      provider: 'openai',
      model: 'gpt-test',
      apiFormat: 'openai',
    });

    const events = await collect(adapter.stream(request()));

    expect(events.map((event) => event.type)).toEqual(['text_delta', 'message_stop']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/agent/model/stream');
    expect(init?.method).toBe('POST');
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({
      provider: 'openai',
      model: 'gpt-test',
      request: { model: 'gpt-test', system: 'system', messages: [], tools: [] },
    });
  });

  it('matches the proxy adapter endpoint when no personal direct config is supplied', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => ndjson([{ type: 'message_stop', stopReason: 'end_turn' }]));
    await collect(createAgentModelAdapter({ endpoint: '/api/model/stream' }).stream(request()));
    await collect(createProxyModelAdapter({ endpoint: '/api/model/stream' }).stream(request()));
    const urls = fetchMock.mock.calls.map((call) => call[0]);
    expect(urls).toEqual(['/api/model/stream', '/api/model/stream']);
  });
});

describe('Direct LLM provider stub', () => {
  it('does not call 3100 or a provider', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const adapter = createAgentModelAdapter({
      endpoint: '/api/agent/model/stream',
      provider: 'openai',
      model: 'gpt-test',
      personalDirect: { proxyOrigin: 'http://127.0.0.1:4317' },
    });

    const events = await collect(adapter.stream(request()));
    const failure = events.find((event) => event.type === 'error');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(failure?.type).toBe('error');
    if (failure?.type !== 'error' || !isStructuredModelError(failure.error)) {
      throw new Error('Expected the direct stub to yield a structured error.');
    }
    expect(failure.error).toMatchObject({
      code: DIRECT_LLM_PROVIDER_NOT_READY,
      source: 'transport',
      retryable: false,
    });
  });
});

function request() {
  return {
    model: 'gpt-test',
    system: 'system',
    messages: [],
    tools: [],
  };
}

async function collect(iterable: AsyncIterable<ModelStreamEvent>): Promise<ModelStreamEvent[]> {
  const events: ModelStreamEvent[] = [];
  for await (const event of iterable) events.push(event);
  return events;
}

function ndjson(events: unknown[]): Response {
  return new Response(events.map((event) => JSON.stringify(event)).join('\n') + '\n', {
    headers: { 'content-type': 'application/x-ndjson' },
  });
}
