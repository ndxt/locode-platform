import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAnthropicCompatibleModelAdapter } from '../packages/core/src/adapters/anthropicModel.js';
import {
  createOpenAICompatibleModelAdapter,
  type OpenAICompatibleModelAdapterOptions,
} from '../packages/core/src/adapters/model.js';
import type { ModelAdapter, ModelRequest } from '../packages/core/src/adapters/types.js';

type Protocol = 'chat' | 'responses' | 'anthropic';
type AdapterOptions = Pick<OpenAICompatibleModelAdapterOptions, 'baseURL' | 'provider' | 'headers'>;

const goBaseURL = 'https://opencode.ai/zen/go/v1';
const trace = {
  traceId: 'trace-1',
  runId: 'run-1',
  rootRunId: 'run-1',
};

function createAdapter(protocol: Protocol, options: Partial<AdapterOptions> = {}): ModelAdapter {
  const common = {
    baseURL: goBaseURL,
    model: 'test-model',
    apiKey: 'test-key',
    maxRetries: 1,
    retryBaseDelayMs: 0,
    retryMaxDelayMs: 0,
    ...options,
  };
  return protocol === 'anthropic'
    ? createAnthropicCompatibleModelAdapter(common)
    : createOpenAICompatibleModelAdapter({
        ...common,
        ...(protocol === 'responses'
          ? { webSearch: { enabled: true, mode: 'responses_web_search' as const } }
          : {}),
      });
}

function successResponse(protocol: Protocol): Response {
  const frames =
    protocol === 'anthropic'
      ? [
          { type: 'message_start', message: { id: 'msg-1' } },
          { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
          { type: 'message_stop' },
        ]
      : protocol === 'responses'
        ? [
            { type: 'response.output_text.delta', delta: 'OK' },
            { type: 'response.completed', response: { status: 'completed' } },
          ]
        : [{ choices: [{ delta: { content: 'OK' }, finish_reason: 'stop' }] }];
  const body = frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('');
  return new Response(body + (protocol === 'anthropic' ? '' : 'data: [DONE]\n\n'), {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

function mockFetch(protocol: Protocol) {
  const fetchMock = vi.fn<typeof fetch>(async () => successResponse(protocol));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function complete(adapter: ModelAdapter, request: Partial<ModelRequest> = {}) {
  const events = [];
  for await (const event of adapter.stream({
    system: 'system',
    messages: [],
    tools: [],
    ...request,
  })) {
    events.push(event);
  }
  expect(events.at(-1)).toMatchObject({ type: 'message_stop' });
}

afterEach(() => vi.unstubAllGlobals());

describe.each<Protocol>(['chat', 'responses', 'anthropic'])(
  'Go session headers: %s',
  (protocol) => {
    it.each<ModelRequest['thinking']>([
      { mode: 'none', enabled: false, type: 'disabled' },
      { mode: 'provider-blocks', effort: 'medium' },
    ])('sends session headers independently of thinking configuration %j', async (thinking) => {
      const fetchMock = mockFetch(protocol);
      await complete(createAdapter(protocol), {
        thinking,
        trace: { ...trace, sessionId: 'session-1' },
      });

      const [url, init] = fetchMock.mock.calls[0]!;
      const headers = new Headers(init?.headers);
      expect(headers.get('x-opencode-session')).toBe('session-1');
      expect(headers.get('user-agent')).toBe('shenbi-agent/0.1.0');
      expect(String(url)).toBe(
        `${goBaseURL}/${protocol === 'chat' ? 'chat/completions' : protocol === 'responses' ? 'responses' : 'messages'}`,
      );
    });

    it('keeps sessions stable across retries and turns while isolating different sessions', async () => {
      const fetchMock = mockFetch(protocol);
      fetchMock.mockResolvedValueOnce(new Response('busy', { status: 429 }));
      const configuredHeaders = Object.freeze({ 'x-custom-header': 'keep-me' });
      const adapter = createAdapter(protocol, { headers: configuredHeaders });

      await complete(adapter, { trace: { ...trace, sessionId: 'session-1' } });
      await complete(adapter, { trace: { ...trace, runId: 'run-2', sessionId: 'session-1' } });
      await complete(adapter, { trace: { ...trace, sessionId: 'session-2' } });

      const headers = fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers));
      expect(headers.map((value) => value.get('x-opencode-session'))).toEqual([
        'session-1',
        'session-1',
        'session-1',
        'session-2',
      ]);
      expect(headers.every((value) => value.get('x-custom-header') === 'keep-me')).toBe(true);
      expect(headers.every((value) => value.get('user-agent') === 'shenbi-agent/0.1.0')).toBe(true);
      expect(configuredHeaders).toEqual({ 'x-custom-header': 'keep-me' });
    });

    it.each<{ request: Partial<ModelRequest>; expected: string }>([
      {
        request: {
          trace: { ...trace, sessionId: 'session-child', rootSessionId: 'session-root' },
          metadata: { sessionId: 'session-metadata' },
        },
        expected: 'session-child',
      },
      {
        request: {
          trace: { ...trace, rootSessionId: 'session-root' },
          metadata: { sessionId: 'session-metadata' },
        },
        expected: 'session-metadata',
      },
      {
        request: { trace: { ...trace, rootSessionId: 'session-root' } },
        expected: 'session-root',
      },
    ])('selects the most specific available session: $expected', async ({ request, expected }) => {
      const fetchMock = mockFetch(protocol);
      await complete(createAdapter(protocol), request);
      expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('x-opencode-session')).toBe(
        expected,
      );
    });

    it('uses one fallback session per adapter across turns and retries', async () => {
      const fetchMock = mockFetch(protocol);
      fetchMock.mockResolvedValueOnce(new Response('busy', { status: 429 }));
      const adapter = createAdapter(protocol);
      await complete(adapter);
      await complete(adapter);
      await complete(createAdapter(protocol));

      const sessions = fetchMock.mock.calls.map(([, init]) =>
        new Headers(init?.headers).get('x-opencode-session'),
      );
      expect(sessions).toHaveLength(4);
      expect(sessions[0]).toEqual(expect.any(String));
      expect(sessions[0]?.trim().length).toBeGreaterThan(0);
      expect(sessions.slice(0, 3)).toEqual([sessions[0], sessions[0], sessions[0]]);
      expect(sessions[3]).toEqual(expect.any(String));
      expect(sessions[3]).not.toBe(sessions[0]);
    });

    it('preserves explicit session and user-agent headers case-insensitively', async () => {
      const fetchMock = mockFetch(protocol);
      const configuredHeaders = Object.freeze({
        'X-OpenCode-Session': 'configured-session',
        'User-Agent': 'custom-client/2.0',
      });
      await complete(createAdapter(protocol, { headers: configuredHeaders }), {
        trace: { ...trace, sessionId: 'trace-session' },
      });

      const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
      expect(headers.get('x-opencode-session')).toBe('configured-session');
      expect(headers.get('user-agent')).toBe('custom-client/2.0');
      expect(configuredHeaders).toEqual({
        'X-OpenCode-Session': 'configured-session',
        'User-Agent': 'custom-client/2.0',
      });
    });

    it('fills blank configured headers without appending a duplicate header', async () => {
      const fetchMock = mockFetch(protocol);
      await complete(
        createAdapter(protocol, { headers: { 'X-OpenCode-Session': ' ', 'User-Agent': '' } }),
        { trace: { ...trace, sessionId: 'session-1' } },
      );
      const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
      expect(headers.get('x-opencode-session')).toBe('session-1');
      expect(headers.get('user-agent')).toBe('shenbi-agent/0.1.0');
    });

    it.each([
      { provider: ' OpenCode-Go ', metadata: {} },
      { provider: undefined, metadata: { provider: 'opencode-go' } },
    ])(
      'recognizes Go provider configuration behind a proxy: %j',
      async ({ provider, metadata }) => {
        const fetchMock = mockFetch(protocol);
        await complete(createAdapter(protocol, { baseURL: 'https://proxy.test/v1', provider }), {
          metadata: { ...metadata, sessionId: 'proxy-session' },
        });
        expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('x-opencode-session')).toBe(
          'proxy-session',
        );
      },
    );

    it('prefers the configured provider over request metadata', async () => {
      const fetchMock = mockFetch(protocol);
      await complete(
        createAdapter(protocol, { baseURL: 'https://proxy.test/v1', provider: 'openai' }),
        { metadata: { provider: 'opencode-go', sessionId: 'session-1' } },
      );
      const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
      expect(headers.has('x-opencode-session')).toBe(false);
      expect(headers.has('user-agent')).toBe(false);
    });

    it.each([
      'https://api.openai.com/v1',
      'https://api.anthropic.com/v1',
      'https://opencode.ai/zen/v1',
      'https://opencode.ai/zen/gopher/v1',
      'https://opencode.ai.example.test/zen/go/v1',
      'https://proxy.test/v1?upstream=https://opencode.ai/zen/go/v1',
    ])('does not automatically add Go headers to %s', async (baseURL) => {
      const fetchMock = mockFetch(protocol);
      await complete(createAdapter(protocol, { baseURL }), {
        trace: { ...trace, sessionId: 'private-session' },
      });
      const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
      expect(headers.has('x-opencode-session')).toBe(false);
      expect(headers.has('user-agent')).toBe(false);
    });
  },
);
