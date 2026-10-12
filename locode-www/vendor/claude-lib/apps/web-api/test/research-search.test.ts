import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { Hono } from 'hono';
import {
  createModelResearchSearchProvider,
  createModelAdapter,
  type ModelAdapter,
  type ModelStreamEvent,
  type ResearchSearchProvider,
} from '@local/claude-code-agent-runtime/core';
import {
  createResearchSearchHandler,
  createResearchModelTraceAdapter,
} from '../src/researchSearch.js';
import {
  AgentTraceStore,
  resolveAgentTraceConfig,
  resolveAgentTraceRequest,
} from '../src/agentTrace.js';
import { ModelAdmissionScheduler } from '../src/modelAdmissionScheduler.js';
import { RuntimeIdentityError } from '../src/runtimeIdentity.js';
import { RuntimeScopeError } from '../src/runtimeScope.js';

const scope = { applicationId: 'app-a', topUnit: 'tenant-a', sessionId: 'session-a' };
const body = { query: 'applicable norms', maxResults: 2, ...scope };
function request(app: Hono, input = body, headers: Record<string, string> = {}) {
  return app.request('/research', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(input),
  });
}
function application(provider?: ResearchSearchProvider) {
  const app = new Hono();
  app.post(
    '/research',
    createResearchSearchHandler({
      async authenticate() {
        return { userId: 'verified-developer' };
      },
      async authorizeScope(input) {
        assert.equal(input.manage, true);
        assert.equal(input.userId, 'verified-developer');
        return { applicationId: scope.applicationId, topUnit: scope.topUnit };
      },
      resolveProvider() {
        return provider;
      },
    }),
  );
  return app;
}

test('research route derives app/tenant from native developer authorization and passes bounded query', async () => {
  const app = application(async (input) => {
    assert.deepEqual(input.scope, {
      ...scope,
      ownerFingerprint: createHash('sha256')
        .update(JSON.stringify({ userCode: 'verified-developer' }))
        .digest('hex'),
    });
    assert.equal(input.query, body.query);
    assert.equal(input.maxResults, 2);
    return { status: 'ok', sources: [{ url: 'https://standards.example/norm' }] };
  });
  const response = await request(app);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, 'ok');
});

test('research route returns actual not_configured when existing search service is off', async () => {
  const response = await request(application());
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, 'not_configured');
});

test('research route rejects authentication, developer scope and supplied tenant mismatch before model access', async () => {
  for (const failure of ['identity', 'access', 'tenant']) {
    let models = 0;
    const app = new Hono();
    app.post(
      '/research',
      createResearchSearchHandler({
        async authenticate() {
          if (failure === 'identity') throw new RuntimeIdentityError(401);
          return { userId: 'verified-developer' };
        },
        async authorizeScope() {
          if (failure === 'access') throw new RuntimeScopeError(403);
          return { applicationId: scope.applicationId, topUnit: 'native-other-tenant' };
        },
        resolveProvider() {
          models += 1;
          return undefined;
        },
      }),
    );
    assert.equal((await request(app)).status, failure === 'identity' ? 401 : 403);
    assert.equal(models, 0);
  }
});

test('research route never accepts a supplied model, provider, tool or missing identity', async () => {
  for (const input of [
    { ...body, model: 'unrequested-model' },
    { ...body, provider: 'unrequested-provider' },
    { ...body, tools: [{ name: 'Delete' }] },
    { ...body, sessionId: '' },
    { ...body, query: 'x'.repeat(4_001) },
  ]) {
    assert.equal((await request(application(), input)).status, 400);
  }
});

test('research route only publishes completed native event citations and distinguishes text-only/incomplete streams', async () => {
  const model = (events: Array<Record<string, unknown>>) => ({
    async *stream() {
      for (const event of events) yield event;
    },
  });
  for (const [events, expected] of [
    [[{ type: 'text_delta', text: 'Citation: https://invented.example' }], 'unsupported'],
    [[{ type: 'web_search_end', webSearchId: 'empty', sources: [] }], 'empty'],
    [[{ type: 'web_search_start', webSearchId: 'incomplete' }], 'failed'],
    [
      [
        {
          type: 'web_search_end',
          webSearchId: 'actual',
          sources: [{ url: 'https://standards.example/norm' }],
        },
      ],
      'ok',
    ],
  ] as const) {
    const provider = createModelResearchSearchProvider({
      modelAdapter: model([...events]) as never,
    });
    const response = await request(application(provider));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, expected);
  }
});

test('HTTP research keeps actual native model usage, cache counts and admission trace in the existing store', async (t) => {
  const fixture = await researchTrace(t);
  const scheduler = new ModelAdmissionScheduler({
    remoteInitialConcurrency: 1,
    remoteMaxConcurrency: 1,
  });
  const usage = {
    input_tokens: 100,
    output_tokens: 20,
    total_tokens: 120,
    input_tokens_details: { cached_tokens: 40 },
  };
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    calls += 1;
    const sent = JSON.parse(init!.body as string);
    assert.deepEqual(sent.tools, [{ type: 'web_search' }]);
    return new Response(
      [
        {
          type: 'response.output_item.added',
          item: { id: 'search', type: 'web_search_call', action: { query: 'Private user query' } },
        },
        {
          type: 'response.output_item.done',
          item: {
            id: 'search',
            type: 'web_search_call',
            results: [{ url: 'https://standards.example/norm', title: 'Norm' }],
          },
        },
        { type: 'response.output_text.delta', delta: 'Private response must not enter trace' },
        { type: 'response.completed', response: { status: 'completed', usage } },
      ]
        .map((event) => `data: ${JSON.stringify(event)}\n\n`)
        .join(''),
      { headers: { 'content-type': 'text/event-stream' } },
    );
  });
  const adapter = createModelAdapter({
    provider: 'openai',
    baseURL: 'https://model.example/v1',
    model: 'fixture-model',
    apiKey: 'fixture-model-key',
    webSearch: { enabled: true, mode: 'responses_web_search' },
    admission: scheduler,
    trace: {
      emit: (event) => {
        fixture.store.append(event);
      },
    },
  });
  const traced = createResearchModelTraceAdapter({
    modelAdapter: adapter,
    traceStore: fixture.store,
    traceRequest: fixture.request,
    scope: fixture.scope,
    provider: 'openai',
    model: 'fixture-model',
    subscribeStatus: scheduler.subscribe.bind(scheduler),
  });
  const result = await createModelResearchSearchProvider({ modelAdapter: traced })({
    query: 'Private user query',
    maxResults: 2,
    scope: fixture.scope,
  });
  assert.equal(result.status, 'ok');
  assert.equal(calls, 1);
  const trace = (await fixture.store.exportTrace(fixture.request.context.traceId))!;
  const finished = trace.events.filter((event) => event.name === 'model.proxy.completed');
  assert.equal(finished.length, 1);
  assert.deepEqual(finished[0]!.data?.usage, usage);
  assert.equal(finished[0]!.data?.usagePresent, true);
  assert.equal(finished[0]!.context.modelRequestId, fixture.request.context.modelRequestId);
  assert.equal(finished[0]!.context.sessionId, scope.sessionId);
  assert.equal(finished[0]!.data?.ownerFingerprint, fixture.scope.ownerFingerprint);
  assert.ok(trace.events.some((event) => event.name === 'model.request.completed'));
  assert.ok(
    trace.events.some(
      (event) => event.name === 'model.scheduler.status' && event.data?.phase === 'admitted',
    ),
  );
  assert.ok(
    trace.events.some(
      (event) => event.name === 'model.scheduler.status' && event.data?.phase === 'released',
    ),
  );
  assert.equal(trace.ndjson.includes('Private user query'), false);
  assert.equal(trace.ndjson.includes('Private response'), false);
  assert.equal(trace.ndjson.includes('fixture-model-key'), false);
});

test('research trace preserves partial usage on failure, records absent usage as unavailable and honors the off clamp', async (t) => {
  for (const kind of ['partial', 'missing', 'off']) {
    const fixture = await researchTrace(t, kind === 'off' ? 'off' : 'metadata');
    let calls = 0;
    const adapter: ModelAdapter = {
      async *stream() {
        calls += 1;
        if (kind === 'partial') {
          yield { type: 'error', error: new Error('provider failed') };
          return;
        }
        yield { type: 'message_stop', stopReason: 'end_turn' };
      },
    };
    const traced = createResearchModelTraceAdapter({
      modelAdapter: adapter,
      traceStore: fixture.store,
      traceRequest: fixture.request,
      scope: fixture.scope,
      provider: 'openai',
      model: 'fixture-model',
      readObservedUsage: () =>
        kind === 'partial' ? { input_tokens: 8, output_tokens: 1 } : undefined,
    });
    await createModelResearchSearchProvider({ modelAdapter: traced })({
      query: 'norms',
      maxResults: 1,
      scope: fixture.scope,
    }).catch(() => undefined);
    assert.equal(calls, 1);
    const trace = await fixture.store.exportTrace(fixture.request.context.traceId);
    if (kind === 'off') {
      assert.equal(trace, undefined);
      continue;
    }
    const finished = trace!.events.find(
      (event) =>
        event.name === (kind === 'partial' ? 'model.proxy.failed' : 'model.proxy.completed'),
    )!;
    assert.equal(finished.data?.usagePresent, kind === 'partial');
    if (kind === 'partial')
      assert.deepEqual(finished.data?.usage, { input_tokens: 8, output_tokens: 1 });
    else assert.equal(Object.hasOwn(finished.data!, 'usage'), false);
  }
});

test('research native trace receives authenticated scope and exposes the existing correlation headers', async (t) => {
  const fixture = await researchTrace(t);
  const app = new Hono();
  app.post(
    '/research',
    createResearchSearchHandler({
      authenticate: async () => ({ userId: 'verified-developer' }),
      authorizeScope: async () => ({ applicationId: scope.applicationId, topUnit: scope.topUnit }),
      resolveProvider(input) {
        assert.deepEqual(input.scope, fixture.scope);
        const traceRequest = resolveAgentTraceRequest(input.requestHeaders, fixture.config, {
          sessionId: input.scope.sessionId,
        });
        return {
          provider: createModelResearchSearchProvider({
            modelAdapter: createResearchModelTraceAdapter({
              modelAdapter: {
                async *stream() {
                  yield { type: 'web_search_end', webSearchId: 'search', sources: [] };
                  yield { type: 'message_stop', usage: { input_tokens: 3 } };
                },
              },
              traceStore: fixture.store,
              traceRequest,
              scope: input.scope,
              provider: 'openai',
              model: 'fixture-model',
            }),
          }),
          responseHeaders: traceRequest.responseHeaders,
        };
      },
    }),
  );
  const response = await request(app, body, {
    'x-locode-agent-trace-id': fixture.request.context.traceId,
    'x-locode-agent-run-id': fixture.request.context.runId,
    'x-locode-model-request-id': fixture.request.context.modelRequestId!,
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, 'empty');
  assert.equal(response.headers.get('x-locode-agent-trace-id'), fixture.request.context.traceId);
  assert.equal(
    response.headers.get('x-locode-model-request-id'),
    fixture.request.context.modelRequestId,
  );
  assert.ok(
    (await fixture.store.exportTrace(fixture.request.context.traceId))?.events.some(
      (event) => event.name === 'model.proxy.completed',
    ),
  );
});

test('research trace closes cancellation and incomplete streams without replaying or inventing costs', async (t) => {
  for (const aborted of [false, true]) {
    const fixture = await researchTrace(t);
    let calls = 0;
    let subscriptions = 0;
    const adapter: ModelAdapter = {
      async *stream(input) {
        calls += 1;
        if (aborted)
          await new Promise<void>((_resolve, reject) =>
            input.signal!.addEventListener('abort', () => reject(input.signal!.reason), {
              once: true,
            }),
          );
        else
          yield { type: 'web_search_end', webSearchId: 'search', sources: [] } as ModelStreamEvent;
      },
    };
    const traced = createResearchModelTraceAdapter({
      modelAdapter: adapter,
      traceStore: fixture.store,
      traceRequest: fixture.request,
      scope: fixture.scope,
      provider: 'openai',
      model: 'fixture-model',
      subscribeStatus: () => {
        subscriptions += 1;
        return () => {
          subscriptions -= 1;
        };
      },
    });
    await assert.rejects(
      createModelResearchSearchProvider({ modelAdapter: traced, timeoutMs: 20 })({
        query: 'norms',
        maxResults: 1,
        scope: fixture.scope,
      }),
    );
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls, 1);
    assert.equal(subscriptions, 0);
    const trace = (await fixture.store.exportTrace(fixture.request.context.traceId))!;
    const finished = trace.events.find(
      (event) => event.name === (aborted ? 'model.proxy.aborted' : 'model.proxy.incomplete'),
    )!;
    assert.equal(finished.data?.usagePresent, false);
    assert.equal(finished.data?.protocolOutcome, aborted ? 'client_abort' : 'missing_terminal');
  }
});

async function researchTrace(t: TestContext, level: 'metadata' | 'off' = 'metadata') {
  const root = await mkdtemp(join(tmpdir(), 'locode-research-trace-'));
  assert.ok(resolve(root).startsWith(resolve(tmpdir()) + sep));
  const config = resolveAgentTraceConfig(
    {
      NODE_ENV: 'production',
      AGENT_TRACE_LEVEL: level,
      AGENT_TRACE_MAX_LEVEL: level,
      AGENT_TRACE_DIR: root,
    },
    root,
  );
  const store = new AgentTraceStore(config);
  t.after(async () => {
    await store.flush();
    await rm(root, { recursive: true, force: true });
  });
  const request = resolveAgentTraceRequest(
    new Headers({ 'x-locode-agent-trace-level': 'detailed' }),
    config,
    { sessionId: scope.sessionId },
  );
  return {
    store,
    config,
    request,
    scope: {
      ...scope,
      ownerFingerprint: createHash('sha256')
        .update(JSON.stringify({ userCode: 'verified-developer' }))
        .digest('hex'),
    },
  };
}
