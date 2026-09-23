import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createRuntimeAgentRouter,
  parseRuntimeCandidates,
  type RuntimeAgentStreamInput,
} from '../src/runtimeAgent.ts';
import { parseRuntimePolicy } from '../src/runtimePolicy.ts';
import {
  executeLocodeGatewayTool,
  resolveAuthorizedRuntimeTools,
  revalidateRuntimeHistory,
  prepareRuntimeAgentTools,
  streamRuntimeAgentModelWithAdapter,
} from '../src/server.ts';
import { createRuntimeDiscovery } from '../src/runtimeDiscovery.ts';

test('model discovers an omitted operation from conversation context and uses both a card and a page', async () => {
  const preparedValues: unknown[] = [];
  const remembered: string[] = [];
  const digest = 'a'.repeat(64);
  const input = {
    policy: parseRuntimePolicy(undefined),
    session: { applicationId: 'app', topUnit: 'tenant', userId: 'user' },
    profile: { id: 'default', model: 'test', systemInstructionMarkdown: '' },
    prompt: 'Please continue with the same request',
    messages: [
      { id: 'earlier', role: 'user', content: 'Create a registration for 7 units', createdAt: '' },
      { id: 'current', role: 'user', content: 'Please continue with the same request', createdAt: '' },
    ],
    tools: [], formCandidates: [], navigationCandidates: [],
    signal: new AbortController().signal,
    prepareForm: async (_ref: unknown, values: unknown) => { preparedValues.push(values); return { formId: 'draft' }; },
    rememberCapability: (tool: { id: string }) => remembered.push(tool.id),
  } as unknown as RuntimeAgentStreamInput;
  let reads = 0;
  const fetcher: typeof fetch = async (url) => {
    const parsed = new URL(String(url));
    assert.ok(!parsed.pathname.includes('/dde/run/'), 'Discovery and preparation must not dispatch business');
    if (parsed.pathname.startsWith('/app/info/'))
      return Response.json({ code: 0, data: { applicationId: 'app', topUnit: 'tenant' } });
    if (parsed.pathname === '/dde/meta/mcp-tools') {
      if (parsed.searchParams.has('keyword')) {
        reads++;
        assert.equal(parsed.searchParams.get('keyword'), 'registration');
      }
      return Response.json({ code: 0, data: { tools: [{ title: 'Create registration', _meta: {
        applicationId: 'app', optApiId: 'register', definitionDigest: digest,
      } }] } });
    }
    if (parsed.pathname === '/page/meta/entries')
      return Response.json({ code: 0, data: { applicationId: 'app', topUnit: 'tenant', hasMore: false,
        entries: [{ pageId: 'registration', applicationId: 'app', topUnit: 'tenant', title: 'Registration', definitionDigest: digest }] } });
    if (parsed.pathname === '/page/meta/entries/registration')
      return Response.json({ code: 0, data: { pageId: 'registration', applicationId: 'app', topUnit: 'tenant', title: 'Registration', definitionDigest: digest,
        paramsSchema: { quantity: { kind: 'number' } } } });
    assert.equal(parsed.pathname, '/dde/meta/mcp-tools/register');
    return Response.json({ code: 0, data: { title: 'Create registration', inputSchema: {
      type: 'object', properties: { quantity: { type: 'number' } }, additionalProperties: false,
    }, _meta: { applicationId: 'app', optApiId: 'register', definitionDigest: digest, execution: { effect: 'write' } } } });
  };
  const prepared = await prepareRuntimeAgentTools(input, { locodeApiBaseUrl: 'https://locode.invalid', fetcher });
  const sequence = [
    ['search_capabilities', { source: 'api', keyword: 'registration' }],
    ['load_capability', { source: 'api', id: 'register' }],
    ['form_register', { values: { quantity: 7 } }],
    ['search_capabilities', { source: 'page', keyword: 'registration' }],
    ['load_capability', { source: 'page', id: 'registration' }],
    ['navigation_page_registration', { values: { quantity: 7 } }],
  ] as const;
  let step = 0;
  const chunks = [];
  for await (const chunk of streamRuntimeAgentModelWithAdapter({ ...input, tools: prepared.tools }, {
    async *stream(request) {
      assert.match(JSON.stringify(request.messages), /7 units/);
      const next = sequence[step++];
      if (!next) { yield { type: 'text_delta', text: 'Card and page ready; nothing submitted.' }; return; }
      assert.ok(request.tools?.some((tool) => tool.name === next[0]), `tool available at step ${step}`);
      if (step === 1) assert.ok(!request.tools?.some((tool) => tool.name === 'form_register'));
      yield { type: 'tool_use_delta', index: 0, toolUseId: `call-${step}`, name: next[0], inputDelta: JSON.stringify(next[1]) };
      yield { type: 'message_stop', stopReason: 'tool_calls' };
    },
  }, { provider: 'test', model: 'test' }, prepared.execute)) chunks.push(chunk);
  assert.equal(step, 7, 'Must support discovery beyond the obsolete four-step model loop');
  assert.equal(reads, 1);
  assert.deepEqual(preparedValues, [{ quantity: 7 }]);
  assert.deepEqual(remembered, ['form_register', 'navigation_page_registration']);
  assert.equal(input.formCandidates?.[0]?.gatewayFileId, 'register');
  assert.ok(chunks.some((chunk: any) => chunk.result?.navigation?.parameterValues?.quantity === 7));
});

test('discovery rejects guessed IDs and foreign scopes, propagates unavailable catalogs and pagination', async () => {
  let mode = 'valid';
  const digest = 'a'.repeat(64);
  const input = { policy: parseRuntimePolicy(undefined), session: { applicationId: 'app', topUnit: 'tenant', userId: 'user' } } as RuntimeAgentStreamInput;
  const discovery = createRuntimeDiscovery(input, { baseUrl: 'https://locode.invalid', fetch: async (url) => {
    const parsed = new URL(String(url));
    if (parsed.pathname.startsWith('/app/info/')) return Response.json({ code: 0, data: { applicationId: 'app', topUnit: 'tenant' } });
    if (!parsed.searchParams.has('keyword')) return Response.json({ code: 0, data: { tools: [{}] } });
    if (mode === 'unavailable') return new Response('', { status: 503 });
    return Response.json({ code: 0, data: { nextCursor: 'later', tools: [{ title: 'Available', _meta: {
      applicationId: mode === 'foreign' ? 'other' : 'app', optApiId: 'available', definitionDigest: digest,
    } }] } });
  } });
  assert.throws(() => discovery.select({ source: 'api', id: 'guessed' }), { status: 409 });
  const result = await discovery.search({ source: 'api', keyword: 'record' });
  assert.equal(result.nextCursor, 'later');
  assert.equal(discovery.select({ source: 'api', id: 'available' }).definitionDigest, digest);
  mode = 'foreign';
  await assert.rejects(discovery.search({ source: 'api', keyword: 'record' }), { status: 503 });
  mode = 'unavailable';
  await assert.rejects(discovery.search({ source: 'api', keyword: 'record' }), { status: 503 });
});

const config = { schemaVersion: 2, enabled: true, executionMode: 'read-only' };
const digest = 'a'.repeat(64);
const candidate = { optApiId: 'newly-published', definitionDigest: digest };
const policy = parseRuntimePolicy(config);

test('dynamic policy needs no IDs and rejects mixed legacy or write policies', () => {
  assert.equal(policy.schemaVersion, 2);
  assert.throws(() => parseRuntimePolicy({ ...config, allowedApiIds: [] }), /Invalid/);
  assert.throws(() => parseRuntimePolicy({ ...config, executionMode: 'write' }), /Invalid/);
  assert.deepEqual(
    parseRuntimeCandidates([candidate])?.map((t) => t.gatewayFileId),
    ['newly-published'],
  );
  for (const value of [
    [{ ...candidate, inputSchema: {} }],
    [{ ...candidate, url: 'https://invalid' }],
    [{ ...candidate, optApiId: '../other' }],
    [candidate, candidate],
    Array(11).fill(candidate),
  ]) {
    assert.equal(parseRuntimeCandidates(value), undefined);
  }
});

test('v2 session ignores obsolete toolSetId and uses request-only candidates', async () => {
  const observed: string[][] = [];
  const app = createRuntimeAgentRouter({
    authenticate: async () => ({ userId: 'A' }),
    authorizeScope: async () => ({ applicationId: 'app', topUnit: 'tenant', policy }),
    streamModel: async function* (input) {
      observed.push(input.tools.map((t) => t.gatewayFileId));
      yield 'ok';
    },
  });
  const post = (body: unknown) => ({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const response = await app.request(
    '/sessions',
    post({ applicationId: 'app', toolSetId: 'obsolete' }),
  );
  assert.equal(response.status, 200);
  const session = await response.json();
  assert.equal(session.toolSetId, undefined);
  for (const candidates of [[candidate], []]) {
    const reply = await app.request(
      `/sessions/${session.sessionId}/messages/stream`,
      post({ message: 'query', candidates }),
    );
    assert.equal(reply.status, 200);
    await reply.text();
  }
  assert.deepEqual(observed, [['newly-published'], []]);
  const invalid = await app.request(
    `/sessions/${session.sessionId}/messages/stream`,
    post({ message: 'query', candidates: [{ ...candidate, method: 'DELETE' }] }),
  );
  assert.equal(invalid.status, 400);
  assert.equal(observed.length, 2);
});

test('new capability reloads authoritative schema and rejects revoked, changed or write definitions', async () => {
  let effect = 'read';
  let currentDigest = digest;
  let revoked = false;
  let executions = 0;
  const options = {
    locodeApiBaseUrl: 'https://locode.invalid/apis',
    fetcher: async (url: RequestInfo | URL, init?: RequestInit) => {
      const path = String(url);
      if (path.includes('/dde/run/')) {
        assert.equal(new Headers(init?.headers).get('X-Locode-Assistant-Definition'), null);
        executions++;
        return Response.json({ code: 0, data: [] });
      }
      if (path.includes('/app/info/'))
        return Response.json({
          code: 0,
          data: { applicationId: 'app', topUnit: 'tenant', appSetUp: { optAgent: config } },
        });
      if (path.includes('mcp-tools?')) return Response.json({ code: 0, data: { tools: [{}] } });
      if (revoked) return Response.json({ code: 403 });
      return Response.json({
        code: 0,
        data: {
          title: 'Current authorized title',
          description: 'Current description',
          inputSchema: { type: 'object', properties: {} },
          annotations: { readOnlyHint: effect === 'read' },
          _meta: {
            optApiId: candidate.optApiId,
            applicationId: 'app',
            definitionDigest: currentDigest,
            httpMethod: 'GET',
            execution: { effect },
          },
        },
      });
    },
  };
  const input = {
    policy,
    session: { applicationId: 'app', topUnit: 'tenant' },
    tools: parseRuntimeCandidates([candidate]),
  } as RuntimeAgentStreamInput;
  const tools = await resolveAuthorizedRuntimeTools(input, options);
  const history = {
    ...input,
    messages: [
      {
        id: 'old',
        role: 'assistant' as const,
        content: 'previous private result',
        createdAt: '',
        capabilityReferences: { apis: [candidate], navigation: [] },
      },
      { id: 'new', role: 'user' as const, content: 'follow up', createdAt: '' },
    ],
  };
  await revalidateRuntimeHistory(history, options);
  assert.equal(tools[0]?.label, 'Current authorized title');
  const execution = {
    scope: { applicationId: 'app', topUnit: 'tenant' },
    policyDigest: policy.digest,
    tool: tools[0]!,
    input: {},
  };
  await executeLocodeGatewayTool(execution, options);
  assert.equal(executions, 1);
  currentDigest = 'b'.repeat(64);
  await assert.rejects(revalidateRuntimeHistory(history, options), { status: 409 });
  await assert.rejects(resolveAuthorizedRuntimeTools(input, options), /definition changed/);
  await assert.rejects(executeLocodeGatewayTool(execution, options), /definition changed/);
  currentDigest = digest;
  effect = 'write';
  assert.deepEqual(await resolveAuthorizedRuntimeTools(input, options), []);
  await assert.rejects(executeLocodeGatewayTool(execution, options), { status: 403 });
  effect = 'read';
  revoked = true;
  await assert.rejects(revalidateRuntimeHistory(history, options), { status: 409 });
  assert.deepEqual(await resolveAuthorizedRuntimeTools(input, options), []);
  await assert.rejects(executeLocodeGatewayTool(execution, options), /denied/);
  assert.equal(executions, 1);
});
