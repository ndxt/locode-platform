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
} from '../src/server.ts';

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
        assert.equal(new Headers(init?.headers).get('X-Locode-Assistant-Definition'), digest);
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
  await assert.rejects(executeLocodeGatewayTool(execution, options), /not enabled/);
  effect = 'read';
  revoked = true;
  await assert.rejects(revalidateRuntimeHistory(history, options), { status: 409 });
  assert.deepEqual(await resolveAuthorizedRuntimeTools(input, options), []);
  await assert.rejects(executeLocodeGatewayTool(execution, options), /denied/);
  assert.equal(executions, 1);
});
