import assert from 'node:assert/strict';
import test from 'node:test';
import { ResearchSourceError } from '@local/claude-code-agent-runtime/browser';
import { createNodeResearchSourceService } from '@local/claude-code-agent-runtime/node';
import { createLocodeResearchRuntimeSearchProvider } from '../src/researchRuntimeClient.js';
import { createLocodeResearchSourceServiceFromEnv } from '../src/researchSourceService.js';

const scope = {
  applicationId: 'app-a',
  topUnit: 'tenant-a',
  sessionId: 'session-a',
  ownerFingerprint: 'a'.repeat(64),
};
const input = { query: 'applicable norms', maxResults: 2, scope };
const endpoint = 'https://agent.example/api/agent/research/search';
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('research HTTP client uses explicit endpoint, native identity headers and trusted scope without redirect forwarding', async () => {
  for (const auth of [
    { kind: 'session' as const, token: 'fixture-session' },
    { kind: 'bearer' as const, token: 'fixture-bearer' },
  ]) {
    const provider = createLocodeResearchRuntimeSearchProvider({
      endpoint,
      auth,
      fetchImpl: async (url, init) => {
        assert.equal(String(url), endpoint);
        assert.equal(init?.redirect, 'manual');
        assert.equal(
          new Headers(init?.headers).get('X-Locode-Application-Id'),
          scope.applicationId,
        );
        assert.equal(
          new Headers(init?.headers).get(
            auth.kind === 'session' ? 'x-auth-token' : 'authorization',
          ),
          auth.kind === 'session' ? auth.token : `Bearer ${auth.token}`,
        );
        assert.deepEqual(JSON.parse(init!.body as string), {
          query: input.query,
          maxResults: 2,
          applicationId: scope.applicationId,
          topUnit: scope.topUnit,
          sessionId: scope.sessionId,
        });
        return json({
          status: 'ok',
          query: input.query,
          sources: [{ url: 'https://standards.example/norm' }],
        });
      },
    });
    assert.equal((await provider(input)).status, 'ok');
  }
});

test('research HTTP client preserves availability and empty results while rejecting failed or invalid results', async () => {
  for (const status of ['not_configured', 'unsupported'] as const) {
    const provider = createLocodeResearchRuntimeSearchProvider({
      endpoint,
      fetchImpl: async () => json({ status, sources: [], reason: 'Host search unavailable' }),
    });
    assert.deepEqual(await provider(input), { status, reason: 'Host search unavailable' });
  }
  assert.deepEqual(
    await createLocodeResearchRuntimeSearchProvider({
      endpoint,
      fetchImpl: async () => json({ status: 'empty', sources: [] }),
    })(input),
    { status: 'ok', sources: [] },
  );
  for (const body of [
    null,
    [],
    { status: 'failed', error: { message: 'Do not echo raw upstream body' } },
    { status: 'ok', sources: 'invalid' },
    { status: 'unsupported' },
  ]) {
    await assert.rejects(
      createLocodeResearchRuntimeSearchProvider({ endpoint, fetchImpl: async () => json(body) })(
        input,
      ),
      { code: 'RESEARCH_SEARCH_FAILED' },
    );
  }
});

test('research HTTP client preserves actual Node service failure retryability without exposing upstream reasons or replaying', async () => {
  for (const retryable of [false, true]) {
    let calls = 0;
    const service = createNodeResearchSourceService({
      scope,
      searchProvider: async () => {
        throw new ResearchSourceError(
          'RESEARCH_SEARCH_FAILED',
          'Untrusted upstream response text',
          retryable,
        );
      },
    });
    const provider = createLocodeResearchRuntimeSearchProvider({
      endpoint,
      fetchImpl: async () => {
        calls += 1;
        return json(await service.search(input));
      },
    });
    await assert.rejects(provider(input), {
      code: 'RESEARCH_SEARCH_FAILED',
      message: 'Configured research runtime search failed.',
      retryable,
    });
    assert.equal(calls, 1);
  }
  for (const body of [
    { status: 'failed', reason: 'Obsolete flat shape', retryable: false },
    { status: 'failed', error: null },
    { status: 'failed', error: [] },
    { status: 'failed', error: { code: 'OTHER', message: 'Untrusted text', retryable: false } },
    {
      status: 'failed',
      error: { code: 'RESEARCH_SEARCH_FAILED', message: null, retryable: false },
    },
    {
      status: 'failed',
      error: { code: 'RESEARCH_SEARCH_FAILED', message: 'Untrusted text', retryable: 'false' },
    },
  ]) {
    await assert.rejects(
      createLocodeResearchRuntimeSearchProvider({ endpoint, fetchImpl: async () => json(body) })(
        input,
      ),
      {
        code: 'RESEARCH_SEARCH_FAILED',
        message: 'Research runtime did not return valid search evidence.',
        retryable: true,
      },
    );
  }
});

test('research HTTP client bounds streamed response bytes and rejects malformed JSON', async () => {
  for (const headers of [{}, { 'content-length': '500' }]) {
    const provider = createLocodeResearchRuntimeSearchProvider({
      endpoint,
      maxResponseBytes: 50,
      fetchImpl: async () => new Response('x'.repeat(500), { headers }),
    });
    await assert.rejects(provider(input), { code: 'RESEARCH_SEARCH_FAILED' });
  }
  const provider = createLocodeResearchRuntimeSearchProvider({
    endpoint,
    fetchImpl: async () => new Response('{ malformed'),
  });
  await assert.rejects(provider(input), { code: 'RESEARCH_SEARCH_FAILED' });
});

test('research HTTP client terminates stalled fetches and body reads, and forwards caller abort', async () => {
  for (const stalled of ['fetch', 'body']) {
    let requestSignal: AbortSignal | undefined;
    const provider = createLocodeResearchRuntimeSearchProvider({
      endpoint,
      timeoutMs: 10,
      fetchImpl: async (_url, init) => {
        requestSignal = init?.signal as AbortSignal;
        if (stalled === 'fetch') return await new Promise<Response>(() => {});
        return new Response(new ReadableStream({ start() {} }));
      },
    });
    await assert.rejects(provider(input), { code: 'RESEARCH_SEARCH_FAILED' });
    assert.equal(requestSignal?.aborted, true);
  }
  const controller = new AbortController();
  const provider = createLocodeResearchRuntimeSearchProvider({
    endpoint,
    fetchImpl: async () => {
      controller.abort();
      return await new Promise<Response>(() => {});
    },
  });
  await assert.rejects(provider({ ...input, signal: controller.signal }), {
    code: 'RESEARCH_SEARCH_FAILED',
  });
  for (const options of [
    { endpoint: 'not-a-url' },
    { endpoint, maxResponseBytes: 0 },
    { endpoint, timeoutMs: 0 },
  ])
    assert.throws(() => createLocodeResearchRuntimeSearchProvider(options), {
      code: 'RESEARCH_INPUT_INVALID',
    });
});

test('research HTTP client rejects HTTP denial and credential-bearing redirects without following', async () => {
  for (const status of [401, 403, 302, 503]) {
    let calls = 0;
    const provider = createLocodeResearchRuntimeSearchProvider({
      endpoint,
      fetchImpl: async () => {
        calls += 1;
        return new Response(null, {
          status,
          headers: { location: 'https://other.example/private' },
        });
      },
    });
    await assert.rejects(provider(input), { code: 'RESEARCH_SEARCH_FAILED' });
    assert.equal(calls, 1);
  }
  assert.throws(
    () =>
      createLocodeResearchRuntimeSearchProvider({
        endpoint: 'https://user:secret@agent.example/search',
      }),
    { code: 'RESEARCH_INPUT_INVALID' },
  );
});

test('stdio search only activates an explicit research endpoint and retains configured provider overrides', async (t) => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    assert.equal(String(url), endpoint);
    assert.equal(new Headers(init?.headers).get('x-auth-token'), 'fixture-session');
    return json({
      status: 'not_configured',
      query: input.query,
      sources: [],
      reason: 'Existing model search is off',
    });
  });
  const service = createLocodeResearchSourceServiceFromEnv(
    scope,
    {},
    {
      LOCODE_RESEARCH_RUNTIME_URL: endpoint,
      LOCODE_AUTH_TOKEN: 'fixture-session',
      LOCODE_AUTH_MODE: 'session',
      LOCODE_BASE_URL: 'https://business.example',
      OPENAI_MODEL: 'must-not-parse',
    },
  );
  assert.equal((await service.search({ query: input.query })).status, 'not_configured');
  assert.equal(calls, 1);
  const unconfigured = createLocodeResearchSourceServiceFromEnv(
    scope,
    {},
    { LOCODE_BASE_URL: 'https://business.example', LOCODE_AUTH_TOKEN: 'fixture-session' },
  );
  assert.equal((await unconfigured.search({ query: input.query })).status, 'not_configured');
  assert.equal(calls, 1);
  const override = createLocodeResearchSourceServiceFromEnv(
    scope,
    { searchProvider: async () => ({ status: 'ok', sources: [] }) },
    { LOCODE_RESEARCH_RUNTIME_URL: endpoint },
  );
  assert.equal((await override.search({ query: input.query })).status, 'empty');
  assert.equal(calls, 1);
});
