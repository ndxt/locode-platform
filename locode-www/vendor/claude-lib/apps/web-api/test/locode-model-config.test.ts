import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Hono } from 'hono';
import { registerPersonalModelRoutes } from '../src/personalModelRoutes.js';
import { RuntimeIdentityError } from '../src/runtimeIdentity.js';
import { RuntimeScopeError } from '../src/runtimeScope.js';
import {
  loadApplicationModelCatalog,
  loadRuntimeModelOptions,
  resolveLocodeModelConnection,
} from '../src/locodeModelConfig.js';
import { discoverTenantModels, testTenantModel } from '../src/modelDiscovery.js';

const endpoint = 'http://backend.example/apis/sys/llm/internal/agent-connection';

test('personal model requests use the caller key for discovery, testing and streaming', async (t) => {
  const app = new Hono();
  const origins = { openai: 'https://openai.mock', anthropic: 'https://anthropic.mock' };
  registerPersonalModelRoutes(app, {
    allowedOrigins: () => Object.values(origins).join(','),
    authenticate: async (headers) => {
      if (headers.get('x-auth-token') !== 'personal-test-token')
        throw new RuntimeIdentityError(401);
      return { userId: 'personal-user' };
    },
    authorizeScope: async ({ applicationId, manage }) => {
      assert.equal(manage, true);
      if (applicationId !== 'allowed') throw new RuntimeScopeError(403);
      return { applicationId, topUnit: 'unit' };
    },
  });
  const upstream = t.mock.method(
    globalThis,
    'fetch',
    async (input: RequestInfo | URL, init: RequestInit) => {
      const url = new URL(String(input));
      const anthropic = url.origin === origins.anthropic;
      const headers = new Headers(init.headers);
      const key = anthropic ? headers.get('x-api-key') : headers.get('authorization');
      assert.equal(headers.get('x-auth-token'), null);
      assert.equal(init.redirect, 'error');
      if (key === 'Bearer revoked-secret') {
        return Response.json({ error: { message: 'revoked-secret is invalid' } }, { status: 401 });
      }
      assert.equal(key, anthropic ? 'anthropic-secret' : 'Bearer openai-secret');
      if (url.pathname.endsWith('/models')) {
        return Response.json({
          data: [{ id: 'personal-model', name: 'Personal model', display_name: 'Personal model' }],
        });
      }
      assert.equal(url.pathname, anthropic ? '/v1/messages' : '/v1/chat/completions');
      const payload = JSON.parse(String(init.body));
      assert.equal(payload.model, 'personal-model');
      if (!payload.stream) {
        return Response.json(
          anthropic ? { content: [{ text: 'OK' }] } : { choices: [{ message: { content: 'OK' } }] },
        );
      }
      const body = anthropic
        ? [
            { type: 'message_start', message: { id: 'msg', model: 'personal-model', content: [] } },
            { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
            {
              type: 'content_block_delta',
              index: 0,
              delta: { type: 'text_delta', text: 'personal reply' },
            },
            { type: 'content_block_stop', index: 0 },
            { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
            { type: 'message_stop' },
          ]
            .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
            .join('')
        : [
            { choices: [{ index: 0, delta: { content: 'personal reply' }, finish_reason: null }] },
            { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
          ]
            .map((event) => `data: ${JSON.stringify(event)}\n\n`)
            .join('') + 'data: [DONE]\n\n';
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
    },
  );
  const send = (
    operation: string,
    body: object,
    applicationId = 'allowed',
    token = 'personal-test-token',
  ) =>
    app.request(`/api/agent/model/personal/${operation}?applicationId=${applicationId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-auth-token': token },
      body: JSON.stringify({ userCode: 'personal-user', ...body }),
    });
  const model = 'personal-model';
  const request = {
    model,
    messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
    tools: [],
  };
  for (const apiFormat of ['openai', 'anthropic'] as const) {
    const connection = {
      provider: 'mock',
      baseUrl: origins[apiFormat] + '/v1',
      apiFormat,
      apiKey: apiFormat + '-secret',
    };
    assert.deepEqual((await (await send('discover', { connection })).json()).models, [
      { id: model, name: 'Personal model' },
    ]);
    assert.deepEqual(await (await send('test', { connection, model })).json(), { ok: true });
    const inference = await send('stream', { connection, request });
    assert.equal(inference.headers.get('cache-control'), 'no-store');
    const events = (await inference.text())
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    assert.ok(
      events.some((event) => event.type === 'text_delta' && event.text === 'personal reply'),
    );
    assert.equal(events.at(-1).type, 'message_stop');
    assert.ok(!JSON.stringify(events).includes(connection.apiKey));
  }

  const calls = upstream.mock.callCount();
  assert.equal((await send('discover', {}, 'allowed', 'invalid')).status, 401);
  assert.equal((await send('discover', { userCode: 'someone-else' })).status, 403);
  assert.equal((await send('discover', {}, 'other-app')).status, 403);
  const denied = await send('discover', {
    connection: { provider: 'mock', baseUrl: 'http://unapproved.mock', apiFormat: 'openai' },
  });
  assert.equal((await denied.json()).code, 'LLM_UPSTREAM_NOT_ALLOWED');
  assert.equal(upstream.mock.callCount(), calls);

  const rejected = await send('stream', {
    connection: {
      provider: 'mock',
      baseUrl: origins.openai + '/v1',
      apiFormat: 'openai',
      apiKey: 'revoked-secret',
    },
    request,
  });
  const error = await rejected.text();
  assert.match(error, /LLM_DISCOVERY_AUTH/);
  assert.ok(!error.includes('revoked-secret'));
});
const row = {
  source: 'TENANT',
  provider: 'internal',
  baseUrl: 'http://model.example/v1',
  apiFormat: 'openai',
  defaultModel: 'tenant-default',
  models: ['tenant-extra'],
};

function request() {
  return {
    endpoint,
    applicationId: 'app-a',
    requestedModel: 'previous-platform-model',
    tenantOrigins: 'http://model.example',
    bridgeToken: 'test-bridge',
    headers: new Headers({ 'x-auth-token': 'test-session' }),
    runtime: false,
    signal: new AbortController().signal,
  };
}

test('uses server-resolved provider, model and key for the application', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    assert.equal(String(url), endpoint + '?applicationId=app-a');
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    const headers = new Headers(init.headers);
    assert.equal(headers.get('x-auth-token'), 'test-session');
    assert.equal(headers.get('x-locode-llm-bridge'), 'test-bridge');
    return Response.json({ code: 0, data: { config: row, apiKey: 'tenant-key-for-test' } });
  });
  const result = await resolveLocodeModelConnection(request());
  assert.deepEqual(result, {
    source: 'TENANT',
    provider: 'internal',
    baseURL: 'http://model.example/v1',
    apiFormat: 'openai',
    model: 'tenant-default',
    models: ['tenant-default', 'tenant-extra'],
    apiKey: 'tenant-key-for-test',
  });
  assert.equal(
    (await resolveLocodeModelConnection({ ...request(), requestedModel: 'tenant-extra' })).model,
    'tenant-extra',
  );
});

test('uses an operator-configured platform service when the backend falls back', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      code: 0,
      data: { config: { ...row, source: 'PLATFORM', defaultModel: 'platform-default' } },
    }),
  );
  const result = await resolveLocodeModelConnection({ ...request(), tenantOrigins: undefined });
  assert.equal(result.source, 'PLATFORM');
  assert.equal(result.model, 'platform-default');
  assert.equal(result.apiKey, undefined);
});

test('rejects unapproved managed upstreams and a backend response without model configuration', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ code: 0, data: { config: row } }),
  );
  await assert.rejects(resolveLocodeModelConnection({ ...request(), tenantOrigins: undefined }), {
    code: 'LLM_UPSTREAM_NOT_ALLOWED',
  });
  fetchMock.mock.mockImplementation(async () =>
    Response.json({ code: 0, data: { config: { ...row, source: 'PLATFORM', managed: true } } }),
  );
  await assert.rejects(resolveLocodeModelConnection({ ...request(), tenantOrigins: undefined }), {
    code: 'LLM_CONFIG_INVALID',
  });
  fetchMock.mock.mockImplementation(async () =>
    Response.json({
      code: 712,
      data: { object: { code: 'LLM_SERVICE_UNCONFIGURED' } },
    }),
  );
  await assert.rejects(resolveLocodeModelConnection(request()), {
    code: 'LLM_SERVICE_UNCONFIGURED',
  });
});

test('uses a selected tenant provider and refuses a removed model', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    assert.equal(url.searchParams.get('source'), 'TENANT');
    assert.equal(url.searchParams.get('provider'), 'internal');
    return Response.json({ code: 0, data: { config: row, apiKey: 'test-key' } });
  });
  const input = {
    ...request(),
    selectedProvider: 'tenant:internal',
    requestedModel: 'tenant-extra',
  };
  assert.equal((await resolveLocodeModelConnection(input)).model, 'tenant-extra');
  await assert.rejects(resolveLocodeModelConnection({ ...input, requestedModel: 'removed' }), {
    code: 'LLM_MODEL_UNAVAILABLE',
  });
});

test('keeps same-named tenant and platform suppliers distinct in a scoped catalog', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      code: 0,
      data: {
        tenant: [{ ...row, modelLabels: { 'tenant-default': 'Tenant Chat', removed: 'Hidden' } }],
        platform: { ...row, source: 'PLATFORM', defaultModel: 'platform-default' },
      },
    }),
  );
  const result = await loadApplicationModelCatalog(request());
  assert.equal(result.defaultProvider, 'deployment:internal');
  assert.deepEqual(
    result.providers.map((item) => item.provider),
    ['tenant:internal', 'deployment:internal'],
  );
  assert.ok(result.providers.every((item) => !('apiKey' in item)));
  assert.deepEqual(result.providers[0]?.modelLabels, { 'tenant-default': 'Tenant Chat' });
});

test('lists the deployment provider alongside the tenant default', async (t) => {
  const global = { ...row, source: 'PLATFORM', defaultModel: 'global-default' };
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      code: 0,
      data: {
        tenant: [{ ...row, defaultConfig: true }],
        platform: global,
      },
    }),
  );
  const result = await loadApplicationModelCatalog(request());
  assert.equal(result.defaultProvider, 'tenant:internal');
  assert.deepEqual(
    result.providers.map(({ provider, source }) => ({ provider, source })),
    [
      { provider: 'tenant:internal', source: 'TENANT' },
      { provider: 'deployment:internal', source: 'DEPLOYMENT' },
    ],
  );
});

test('uses the deployment key for global selections and rejects a removed selection source', async (t) => {
  const deployment = { ...row, source: 'PLATFORM', defaultModel: 'deployment-default' };
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url: URL) => {
    assert.equal(url.searchParams.get('source'), 'DEPLOYMENT');
    return Response.json({ code: 0, data: { config: deployment, apiKey: 'test-deployment-key' } });
  });
  const resolved = await resolveLocodeModelConnection({
    ...request(),
    selectedProvider: 'deployment:internal',
    requestedModel: 'deployment-default',
  });
  assert.equal(resolved.apiKey, 'test-deployment-key');
  await assert.rejects(
    resolveLocodeModelConnection({ ...request(), selectedProvider: 'platform:internal' }),
    { code: 'LLM_PROVIDER_UNAVAILABLE' },
  );
  assert.equal(fetchMock.mock.callCount(), 1);
});

function discovery(credential: 'draft' | 'stored' = 'draft') {
  return {
    ...request(),
    body: {
      provider: 'internal',
      baseUrl: 'http://model.example/custom/v1/',
      apiFormat: 'openai',
      credential,
      ...(credential === 'draft' ? { apiKey: 'draft-key' } : {}),
    },
  };
}

test('discovery authorizes in Java, then uses the draft key at the approved endpoint', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    const headers = new Headers(init.headers);
    if (url.hostname === 'backend.example') {
      assert.doesNotMatch(String(init.body), /draft-key/);
      assert.equal(headers.get('X-Locode-Llm-Bridge'), 'test-bridge');
      return Response.json({ code: 0, data: {} });
    }
    assert.equal(url.href, 'http://model.example/custom/v1/models');
    assert.equal(headers.get('authorization'), 'Bearer draft-key');
    assert.equal(headers.get('x-auth-token'), null);
    assert.equal(init.redirect, 'error');
    return Response.json({ data: [{ id: 'a', name: 'Model A' }, { id: 'a' }, { id: '' }] });
  });
  assert.deepEqual(await discoverTenantModels(discovery()), {
    models: [{ id: 'a', name: 'Model A' }],
    truncated: false,
  });
  assert.equal(mock.mock.callCount(), 2);
});

test('discovery uses the matched stored key and follows Anthropic cursors', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    if (url.hostname === 'backend.example') {
      assert.equal(JSON.parse(String(init.body)).useStoredKey, true);
      return Response.json({ code: 0, data: { apiKey: 'stored-key' } });
    }
    const headers = new Headers(init.headers);
    assert.equal(headers.get('x-api-key'), 'stored-key');
    assert.equal(headers.get('anthropic-version'), '2023-06-01');
    assert.equal(url.pathname, '/custom/v1/models');
    return url.searchParams.has('after_id')
      ? Response.json({ data: [{ id: 'b' }] })
      : Response.json({
          data: [{ id: 'a', display_name: 'Model A' }],
          has_more: true,
          last_id: 'a',
        });
  });
  const input = discovery('stored');
  const result = await discoverTenantModels({
    ...input,
    body: { ...input.body, apiFormat: 'anthropic' },
  });
  assert.deepEqual(result.models, [{ id: 'a', name: 'Model A' }, { id: 'b' }]);
});

test('discovers Huawei MaaS models at its documented V2 endpoint', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    if (url.hostname === 'backend.example') {
      return Response.json({ code: 0, data: {} });
    }
    assert.equal(url.href, 'https://api.modelarts-maas.com/v2/models');
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer draft-key');
    return Response.json({ data: [{ id: 'glm-5.2' }] });
  });
  const input = discovery();
  const result = await discoverTenantModels({
    ...input,
    tenantOrigins: undefined,
    body: {
      ...input.body,
      provider: 'HuaWei',
      baseUrl: 'https://api.modelarts-maas.com/openai/v1/',
    },
  });
  assert.deepEqual(result, { models: [{ id: 'glm-5.2' }], truncated: false });
});

test('discovery rejects unauthorized tenants, absent listings and timeouts', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 403 }));
  await assert.rejects(discoverTenantModels(discovery()), { code: 'LLM_CONFIG_FORBIDDEN' });
  assert.equal(fetchMock.mock.callCount(), 1);
  fetchMock.mock.mockImplementation(async (url: URL) =>
    url.hostname === 'backend.example'
      ? Response.json({ code: 0, data: {} })
      : new Response(null, { status: 404 }),
  );
  await assert.rejects(discoverTenantModels(discovery()), { code: 'LLM_DISCOVERY_UNSUPPORTED' });
  t.mock.method(AbortSignal, 'timeout', (ms: number) =>
    ms === 12_000 ? AbortSignal.abort() : new AbortController().signal,
  );
  fetchMock.mock.mockImplementation(async (url: URL, init: RequestInit) => {
    if (init.signal?.aborted) throw new Error('aborted');
    assert.equal(url.hostname, 'backend.example');
    return Response.json({ code: 0, data: {} });
  });
  await assert.rejects(discoverTenantModels(discovery()), { code: 'LLM_DISCOVERY_TIMEOUT' });
});

test('model check reuses the authorized stored key and sends a bounded chat request', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    if (url.hostname === 'backend.example') {
      assert.equal(JSON.parse(String(init.body)).useStoredKey, true);
      return Response.json({ code: 0, data: { apiKey: 'stored-key' } });
    }
    const headers = new Headers(init.headers);
    assert.equal(url.href, 'http://model.example/custom/v1/chat/completions');
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    assert.equal(headers.get('authorization'), 'Bearer stored-key');
    assert.equal(headers.get('x-auth-token'), null);
    assert.equal(headers.get('x-locode-llm-bridge'), null);
    const body = JSON.parse(String(init.body));
    assert.equal(body.model, 'model-a');
    assert.equal(body.max_tokens, 32);
    assert.equal(body.stream, false);
    return Response.json({ choices: [{ message: { content: 'OK' } }] });
  });
  const input = discovery('stored');
  assert.deepEqual(await testTenantModel({ ...input, body: { ...input.body, model: 'model-a' } }), {
    ok: true,
  });
});

test('model check stops before calling the provider when tenant access is denied', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 403 }));
  const input = discovery();
  await assert.rejects(testTenantModel({ ...input, body: { ...input.body, model: 'model-a' } }), {
    code: 'LLM_CONFIG_FORBIDDEN',
  });
  assert.equal(mock.mock.callCount(), 1);
});


test('runtime catalog projects only routable metadata for the verified application tenant', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    assert.equal(url.pathname, '/apis/sys/llm/resolve');
    assert.equal(url.searchParams.get('topUnit'), 'application-tenant');
    assert.equal(init.method ?? 'GET', 'GET');
    assert.equal(new Headers(init.headers).get('x-auth-token'), 'viewer');
    return Response.json({ code: 0, data: { ...row, apiKey: 'never-serialize', ignored: true } });
  });
  const input = {
    endpoint: 'http://backend.example/apis/sys/llm/resolve',
    topUnit: 'application-tenant',
    headers: new Headers({ 'x-auth-token': 'viewer' }),
    signal: new AbortController().signal,
    tenantOrigins: new URL(row.baseUrl).origin,
  };
  const result = await loadRuntimeModelOptions(input);
  assert.equal(result.defaultProvider, row.provider);
  assert.equal(result.defaultModel, row.defaultModel);
  assert.deepEqual(result.providers[0]?.models, [row.defaultModel, 'tenant-extra']);
  assert.ok(!JSON.stringify(result).includes('never-serialize'));
  assert.ok(!JSON.stringify(result).includes(row.baseUrl));
  await assert.rejects(loadRuntimeModelOptions({ ...input, tenantOrigins: undefined }), {
    code: 'LLM_UPSTREAM_NOT_ALLOWED',
  });
});

test('rejects runtime selection if the authoritative provider changed after selecting the model', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 0, data: { config: row } }));
  const input = {
    ...request(),
    runtime: true,
    selectedProvider: row.provider,
    requestedModel: 'tenant-extra',
  };
  assert.equal((await resolveLocodeModelConnection(input)).model, 'tenant-extra');
  await assert.rejects(resolveLocodeModelConnection({ ...input, selectedProvider: 'former' }), {
    code: 'LLM_MODEL_UNAVAILABLE',
  });
});
