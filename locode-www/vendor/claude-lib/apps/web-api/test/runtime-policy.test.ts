import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRuntimeAgentRouter } from '../src/runtimeAgent.ts';
import {
  createRuntimeToolGate,
  parseRuntimePolicy,
  requireRuntimePolicy,
} from '../src/runtimePolicy.ts';
import { assertLocodeToolScope } from '../src/runtimeScope.ts';

const config = {
  schemaVersion: 2,
  executionMode: 'read-only',
  enabled: true,
  attachments: false,
  limits: { maxMessageChars: 8, maxToolCallsPerTurn: 1 },
};
const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

test('policy defaults to enabled dynamic discovery, validates limits and honors explicit configuration', () => {
  assert.equal(parseRuntimePolicy({ ...config, limits: {} }).limits.maxToolCallsPerTurn, 12);
  assert.equal(parseRuntimePolicy(config).limits.maxToolCallsPerTurn, 1);
  for (const value of [undefined, null, {}, { schemaVersion: 2 }, { enabled: true }]) {
    const policy = requireRuntimePolicy(parseRuntimePolicy(value));
    assert.equal(policy.schemaVersion, 2);
    assert.equal(policy.enabled, true);
    assert.equal(policy.limits.maxToolCallsPerTurn, 12);
    assert.equal(policy.digest, parseRuntimePolicy({ schemaVersion: 2, enabled: true }).digest);
    createRuntimeToolGate(policy)('dynamically-authorized-api');
  }
  assert.throws(() => requireRuntimePolicy(parseRuntimePolicy({ enabled: false })), /disabled/);
  assert.throws(() => parseRuntimePolicy({ enabled: 'true' }), /Invalid/);
  assert.throws(
    () => parseRuntimePolicy({ ...config, limits: { maxToolCallsPerTurn: 17 } }),
    /Invalid/,
  );
  assert.throws(() => parseRuntimePolicy({ ...config, allowWrites: true }), /Invalid/);
  assert.equal(parseRuntimePolicy(config).digest, parseRuntimePolicy({ ...config }).digest);
  assert.notEqual(
    parseRuntimePolicy(config).digest,
    parseRuntimePolicy({ ...config, attachments: true }).digest,
  );
  const admit = createRuntimeToolGate(parseRuntimePolicy(config));
  assert.throws(() => parseRuntimePolicy({ ...config, allowedApiIds: ['read-api'] }), /Invalid/);
  admit('read-api');
  assert.throws(() => admit('read-api'), /limit reached/);
});

test('sessions enforce size and attachment limits without a historical count quota; changed policy invalidates old session', async () => {
  let policy = parseRuntimePolicy(config);
  let modelCalls = 0;
  const app = createRuntimeAgentRouter({
    authenticate: async () => ({ userId: 'user' }),
    authorizeScope: async () => ({ applicationId: 'app', topUnit: 'tenant', policy }),
    streamModel: async function* () {
      modelCalls++;
      yield 'ok';
    },
  });
  const created = await app.request('/sessions', json({ applicationId: 'app' }));
  assert.equal(created.status, 200);
  const session = await created.json();
  assert.equal(session.policyDigest, policy.digest);
  for (let index = 0; index < 55; index++)
    assert.equal((await app.request('/sessions', json({ applicationId: 'app' }))).status, 200);
  assert.equal(
    (
      await app.request(
        `/sessions/${session.sessionId}/messages/stream`,
        json({ message: '123456789' }),
      )
    ).status,
    413,
  );
  assert.equal(
    (await app.request(`/sessions/${session.sessionId}/attachments`, json({ fileId: 'file' })))
      .status,
    403,
  );
  policy = parseRuntimePolicy({ ...config, attachments: true });
  assert.equal(
    (
      await app.request(
        `/sessions/${session.sessionId}/messages/stream`,
        json({
          message: 'hello',
          candidates: [{ optApiId: 'read-api', definitionDigest: 'a'.repeat(64) }],
        }),
      )
    ).status,
    409,
  );
  assert.equal(modelCalls, 0);
  assert.equal(
    (await app.request(`/sessions/${session.sessionId}`, { method: 'DELETE' })).status,
    200,
  );
  assert.equal((await app.request('/sessions', json({ applicationId: 'app' }))).status, 200);
  policy = parseRuntimePolicy({ enabled: false });
  assert.equal((await app.request('/sessions?applicationId=app')).status, 403);
});

test('policy filters model tools and prevents overlapping turns and deletion of active sessions', async () => {
  let finish: (() => void) | undefined;
  const wait = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const policy = parseRuntimePolicy(config);
  const app = createRuntimeAgentRouter({
    authenticate: async () => ({ userId: 'user' }),
    authorizeScope: async () => ({ applicationId: 'app', topUnit: 'tenant', policy }),
    streamModel: async function* ({ tools }) {
      assert.deepEqual(
        tools.map((tool) => tool.gatewayFileId),
        ['read-api'],
      );
      await wait;
      yield 'done';
    },
  });
  const session = await (
    await app.request('/sessions', json({ applicationId: 'app', toolSetId: 'tools' }))
  ).json();
  const path = `/sessions/${session.sessionId}`;
  const active = await app.request(
    `${path}/messages/stream`,
    json({
      message: 'hello',
      candidates: [{ optApiId: 'read-api', definitionDigest: 'a'.repeat(64) }],
    }),
  );
  assert.equal(
    (await app.request(`${path}/messages/stream`, json({ message: 'again' }))).status,
    409,
  );
  assert.equal((await app.request(path, { method: 'DELETE' })).status, 409);
  finish!();
  assert.match(await active.text(), /done/);
  assert.equal((await app.request(path, { method: 'DELETE' })).status, 200);
});

test('execution rechecks current policy and never admits writes based on HTTP method', async () => {
  const policy = parseRuntimePolicy(config);
  let current = config;
  let readOnlyHint = true;
  let effect: string | undefined = 'read';
  let definitionDigest: string | undefined = 'a'.repeat(64);
  const verify = (purpose?: 'execute-read' | 'prepare-form') =>
    assertLocodeToolScope(
      {
        scope: { applicationId: 'app', topUnit: 'tenant' },
        policyDigest: policy.digest,
        toolId: 'read-api',
        definitionDigest: 'a'.repeat(64),
        headers: new Headers(),
        purpose,
      },
      {
        baseUrl: 'https://locode.invalid',
        fetch: async (url) =>
          Response.json({
            code: 0,
            data: String(url).includes('/app/info/')
              ? { applicationId: 'app', topUnit: 'tenant', appSetUp: { optAgent: current } }
              : String(url).includes('mcp-tools?')
                ? { tools: [{}] }
                : {
                    annotations: { readOnlyHint },
                    _meta: {
                      applicationId: 'app',
                      optApiId: 'read-api',
                      definitionDigest,
                      execution: { effect },
                    },
                  },
          }),
      },
    );
  await verify();
  definitionDigest = 'b'.repeat(64);
  await assert.rejects(verify(), /definition changed/);
  definitionDigest = undefined;
  await assert.rejects(verify(), /definition changed/);
  definitionDigest = 'a'.repeat(64);
  readOnlyHint = false;
  await assert.rejects(verify(), /requires user submission/);
  effect = 'write';
  await verify('prepare-form');
  await assert.rejects(verify(), /requires user submission/);
  readOnlyHint = true;
  effect = undefined;
  await assert.rejects(verify(), /requires user submission/);
  effect = 'read';
  current = {
    ...config,
    attachments: true,
  };
  await assert.rejects(verify(), /configuration changed/);
  current = { ...config, enabled: false };
  await assert.rejects(verify(), /disabled/);
});

test('cancelling a stream retains its session lock until the producer exits', async () => {
  let finish!: () => void;
  const wait = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const app = createRuntimeAgentRouter({
    authenticate: async () => ({ userId: 'user' }),
    authorizeScope: async () => ({
      applicationId: 'app',
      topUnit: 'tenant',
      policy: parseRuntimePolicy(config),
    }),
    streamModel: async function* () {
      await wait;
      yield 'cancelled';
    },
  });
  const session = await (await app.request('/sessions', json({ applicationId: 'app' }))).json();
  const path = `/sessions/${session.sessionId}`;
  const response = await app.request(
    `${path}/messages/stream`,
    json({
      message: 'hello',
      candidates: [{ optApiId: 'read-api', definitionDigest: 'a'.repeat(64) }],
    }),
  );
  await response.body!.cancel();
  assert.equal((await app.request(path, { method: 'DELETE' })).status, 409);
  finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await app.request(path, { method: 'DELETE' })).status, 200);
});
