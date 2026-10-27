import { afterEach, describe, expect, it, vi } from 'vitest';
import { toPublicTraceError } from '../apps/web-api/src/agentTrace.js';
import { createAnthropicCompatibleModelAdapter } from '../packages/core/src/adapters/anthropicModel.js';
import {
  createOpenAICompatibleModelAdapter,
  type OpenAICompatibleModelAdapterOptions,
} from '../packages/core/src/adapters/model.js';
import { isStructuredModelError } from '../packages/core/src/adapters/modelErrors.js';
import type { ModelAdapter, ModelStreamEvent } from '../packages/core/src/adapters/types.js';
import type { AgentTraceEvent } from '../packages/core/src/protocol/trace.js';
import { createProxyModelAdapter } from '../packages/web/src/proxyModel.js';

type Protocol = 'openai' | 'anthropic';

afterEach(() => vi.unstubAllGlobals());

async function collect(adapter: ModelAdapter): Promise<ModelStreamEvent[]> {
  const events: ModelStreamEvent[] = [];
  for await (const event of adapter.stream({
    system: 'system',
    messages: [],
    tools: [],
    trace: {
      traceId: 'trace_provider_http_error',
      runId: 'run_provider_http_error',
      rootRunId: 'run_provider_http_error',
      modelRequestId: 'model_provider_http_error',
    },
  })) {
    events.push(event);
  }
  return events;
}

async function providerFailure(
  protocol: Protocol,
  body: string,
  options: Partial<OpenAICompatibleModelAdapterOptions> = {},
  status = 401,
) {
  const traces: AgentTraceEvent[] = [];
  const fetchMock = vi.fn<typeof fetch>(async () => new Response(body, { status }));
  vi.stubGlobal('fetch', fetchMock);
  const common = {
    baseURL: 'https://model.example.test/v1',
    provider: 'opencode',
    model: 'test-model',
    maxRetries: 3,
    retryBaseDelayMs: 0,
    retryMaxDelayMs: 0,
    ...options,
    trace: (event: AgentTraceEvent) => {
      traces.push(event);
    },
  };
  const adapter =
    protocol === 'anthropic'
      ? createAnthropicCompatibleModelAdapter(common)
      : createOpenAICompatibleModelAdapter(common);
  const events = await collect(adapter);
  const failure = events.find((event) => event.type === 'error');
  if (failure?.type !== 'error' || !isStructuredModelError(failure.error)) {
    throw new Error('Expected a structured provider HTTP error.');
  }
  return { error: failure.error, traces, fetchMock, events };
}

describe.each<Protocol>(['openai', 'anthropic'])('provider HTTP diagnostics: %s', (protocol) => {
  it('shows the upstream expired-key reason in the UI and failure traces without retrying', async () => {
    const body = JSON.stringify({
      error: {
        code: 'api_key_expired',
        type: 'authentication_error',
        message:
          'API key expired. Create a new key in Console; logging in again does not renew it.',
      },
    });
    const { error, traces, fetchMock } = await providerFailure(protocol, body);

    expect(error).toMatchObject({ code: 'http_401', source: 'provider', retryable: false });
    expect(error.message).toContain('HTTP 401');
    expect(error.message).toContain('api_key_expired');
    expect(error.message).toContain('Create a new key in Console');
    expect(error.details).not.toHaveProperty('body');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const failures = traces.filter((event) => event.name.endsWith('.failed'));
    expect(failures.length).toBeGreaterThanOrEqual(1);
    for (const event of failures) {
      expect(event.error).toMatchObject({
        code: 'http_401',
        source: 'provider',
        retryable: false,
        message: error.message,
      });
    }

    const publicError = toPublicTraceError(error, 'sidecar');
    expect(publicError.message).toBe(error.message);
    expect(publicError.message).not.toContain('sha256=');
    fetchMock.mockResolvedValueOnce(
      new Response(`${JSON.stringify({ type: 'error', error: publicError })}\n`, {
        headers: { 'content-type': 'application/x-ndjson' },
      }),
    );
    const visibleEvents = await collect(
      createProxyModelAdapter({ provider: 'opencode', model: 'test-model' }),
    );
    expect(visibleEvents.find((event) => event.type === 'error')).toMatchObject({
      type: 'error',
      error: {
        code: 'http_401',
        source: 'provider',
        retryable: false,
        message: error.message,
      },
    });
  });

  it('uses the Anthropic-style error type when no upstream code is supplied', async () => {
    const { error } = await providerFailure(
      protocol,
      JSON.stringify({
        type: 'error',
        error: { type: 'authentication_error', message: 'The API key is invalid.' },
      }),
    );
    expect(error.message).toContain('authentication_error');
    expect(error.message).toContain('The API key is invalid.');
  });

  it.each(['', '<html><body>PRIVATE_HTML_BODY</body></html>', 'not valid JSON'])(
    'keeps a useful HTTP fallback for non-JSON response %j',
    async (body) => {
      const { error, traces, fetchMock } = await providerFailure(protocol, body);
      expect(error.message).toBe('Model request failed (http_401): HTTP 401.');
      expect(error.details).not.toHaveProperty('body');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(traces)).not.toContain('PRIVATE_HTML_BODY');
    },
  );

  it('ignores oversized response bodies rather than displaying a partial or raw payload', async () => {
    const { error, traces } = await providerFailure(
      protocol,
      JSON.stringify({
        error: { code: 'api_key_expired', message: 'OVERSIZED_PROVIDER_REASON' },
        body: 'PRIVATE_OVERSIZED_BODY'.repeat(4_000),
      }),
    );
    expect(error.message).toBe('Model request failed (http_401): HTTP 401.');
    expect(error.details).not.toHaveProperty('body');
    expect(JSON.stringify(traces)).not.toContain('OVERSIZED_PROVIDER_REASON');
    expect(JSON.stringify(traces)).not.toContain('PRIVATE_OVERSIZED_BODY');
  });

  it('bounds long JSON error messages before public logging can replace them with a hash', async () => {
    const { error } = await providerFailure(
      protocol,
      JSON.stringify({
        error: {
          code: 'api_key_expired',
          message: `API key expired. ${'Create a new key in Console. '.repeat(100)}`,
        },
      }),
    );
    expect(error.message).toContain('API key expired.');
    expect(error.message.length).toBeLessThanOrEqual(512);
    expect(toPublicTraceError(error).message).toBe(error.message.trim());
    expect(toPublicTraceError(error).message).not.toContain('sha256=');
  });

  it('redacts configured credentials, URL secrets, local paths and echoed JSON from errors and traces', async () => {
    const secrets = {
      apiKey: 'custom-provider-key-without-known-prefix',
      authorization: 'custom-auth-header-value',
      apiHeader: 'custom-api-header-value',
      authToken: 'custom-token-header-value',
      bearer: 'inline-bearer-value',
      token: 'inline-token-value',
      urlUser: 'private-url-user',
      urlPassword: 'private-url-password',
      query: 'private-query-value',
      fragment: 'private-fragment-value',
      windows: 'private-windows-user',
      unix: 'private-unix-user',
      payload: 'PRIVATE_ECHOED_REQUEST_BODY',
    };
    const { error, traces } = await providerFailure(
      protocol,
      JSON.stringify({
        error: {
          code: 'authentication_error',
          message: [
            'Invalid authentication.',
            secrets.apiKey,
            secrets.authorization,
            secrets.apiHeader,
            secrets.authToken,
            `Bearer ${secrets.bearer}`,
            `token=${secrets.token}`,
            `https://${secrets.urlUser}:${secrets.urlPassword}@provider.example.test/help?key=${secrets.query}#${secrets.fragment}`,
            `C:\\Users\\${secrets.windows}\\request.json`,
            `/home/${secrets.unix}/request.json`,
            `body={"messages":[{"content":"${secrets.payload}"}]}`,
          ].join(' '),
        },
      }),
      {
        apiKey: secrets.apiKey,
        headers: {
          authorization: `Bearer ${secrets.authorization}`,
          'x-api-key': secrets.apiHeader,
          'X-Auth-Token': secrets.authToken,
        },
      },
    );
    const recorded = JSON.stringify({
      message: error.message,
      details: error.details,
      publicError: toPublicTraceError(error),
      traces,
    });
    expect(error.message).toContain('Invalid authentication.');
    expect(error.message).toContain('authentication_error');
    expect(error.details).not.toHaveProperty('body');
    for (const secret of Object.values(secrets)) expect(recorded).not.toContain(secret);
  });

  it.each([
    ['Bearer values', 'Bearer private-bearer-value', ['private-bearer-value']],
    ['inline assignments', 'token=private-inline-token', ['private-inline-token']],
    [
      'URL credentials and query values',
      'https://private-user:private-password@provider.example.test/help?key=private-query#private-fragment',
      ['private-user', 'private-password', 'private-query', 'private-fragment'],
    ],
    ['Windows paths', 'C:\\Users\\private-path-user\\request.json', ['private-path-user']],
    ['Unix paths', '/home/private-path-user/request.json', ['private-path-user']],
    [
      'echoed request JSON',
      'body={"messages":[{"content":"PRIVATE_JSON_BODY"}]}',
      ['PRIVATE_JSON_BODY'],
    ],
    ['quoted input', 'received: "PRIVATE_INPUT_VALUE"', ['PRIVATE_INPUT_VALUE']],
  ])(
    'redacts %s even when they appear before the truncation boundary',
    async (_name, text, hidden) => {
      const { error, traces } = await providerFailure(
        protocol,
        JSON.stringify({
          error: { code: 'authentication_error', message: `Invalid authentication. ${text}` },
        }),
      );
      expect(error.message).toContain('Invalid authentication.');
      const recorded = JSON.stringify({ message: error.message, details: error.details, traces });
      for (const value of hidden) expect(recorded).not.toContain(value);
    },
  );

  it('keeps the existing prompt-too-long classification and non-retryable behavior', async () => {
    const { error, fetchMock } = await providerFailure(
      protocol,
      JSON.stringify({ error: { type: 'invalid_request_error', message: 'Prompt is too long.' } }),
      {},
      400,
    );
    expect(error).toMatchObject({ code: 'prompt_too_long', source: 'provider', retryable: false });
    expect(error.message).toContain('HTTP 400');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
