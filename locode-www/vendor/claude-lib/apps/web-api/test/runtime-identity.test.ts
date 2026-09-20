import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRuntimeAgentRouter } from '../src/runtimeAgent.ts';
import { createLocodeIdentityVerifier, RuntimeIdentityError } from '../src/runtimeIdentity.ts';
import { parseRuntimePolicy } from '../src/runtimePolicy.ts';

const streamModel = async function* () { yield 'ok'; };

test('runtime rejects missing verifier and unverified identity headers', async () => {
  const missing = createRuntimeAgentRouter({ streamModel });
  assert.equal((await missing.request('/sessions')).status, 503);
  const app = createRuntimeAgentRouter({ streamModel, authenticate: createLocodeIdentityVerifier({
    baseUrl: () => 'https://locode.invalid/apis',
    fetch: async () => { throw new Error('Must not call upstream without credentials'); },
  }) });
  for (const name of ['x-user-id', 'x-user-code', 'x-forwarded-user']) {
    assert.equal((await app.request('/sessions', { headers: { [name]: 'victim' } })).status, 401);
  }
});

test('Java identity owns sessions; spoofing and revoked credentials cannot read them', async () => {
  let revoked = false;
  let calls = 0;
  const app = createRuntimeAgentRouter({ streamModel,
    authorizeScope: async ({ applicationId }) => ({ applicationId: applicationId || 'app-a', topUnit: 'tenant-a',
      policy: parseRuntimePolicy({ schemaVersion: 2, enabled: true, executionMode: 'read-only' }) }),
    authenticate: createLocodeIdentityVerifier({
    baseUrl: () => 'https://locode.invalid/apis/',
    fetch: async (url, init) => {
      calls++;
      assert.equal(url, 'https://locode.invalid/apis/sys/auth/currentUser');
      assert.equal(init?.redirect, 'manual');
      const headers = new Headers(init?.headers);
      assert.equal(headers.get('x-user-id'), null);
      assert.equal(headers.get('x-user-code'), null);
      assert.equal(headers.get('x-forwarded-user'), null);
      return Response.json(revoked ? { code: 401 } : {
        code: 0, data: { userCode: headers.get('x-auth-token') === 'token-a' ? 'a' : 'b' },
      });
    },
  }) });
  const created = await app.request('/sessions', { method: 'POST',
    headers: { 'content-type': 'application/json', 'x-auth-token': 'token-a', 'x-user-id': 'b' },
    body: JSON.stringify({ applicationId: 'app-a' }),
  });
  assert.equal(created.status, 200);
  const a = await app.request('/sessions', { headers: { 'x-auth-token': 'token-a', 'x-user-id': 'b' } });
  assert.equal((await a.json()).sessions.length, 1);
  const b = await app.request('/sessions', { headers: { 'x-auth-token': 'token-b', 'x-user-id': 'a' } });
  assert.equal((await b.json()).sessions.length, 0);
  const session = await created.json();
  const spoofed = await app.request(`/sessions/${session.sessionId}/messages/stream`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-auth-token': 'token-b', 'x-user-id': 'a' },
    body: JSON.stringify({ message: 'private history' }),
  });
  assert.equal(spoofed.status, 404);
  revoked = true;
  assert.equal((await app.request('/sessions', { headers: { 'x-auth-token': 'token-a' } })).status, 401);
  assert.equal(calls, 5);
});

test('verifier fails closed on redirects, malformed payloads and unavailable upstream', async () => {
  for (const [response, status] of [
    [new Response(null, { status: 302 }), 401],
    [Response.json({ userCode: 'a' }), 401],
    [Response.json({ code: 0, data: { userCode: 'anonymous' } }), 401],
    [new Response('unavailable', { status: 500 }), 503],
    [new Response('not json'), 503],
  ] as const) {
    const verify = createLocodeIdentityVerifier({ baseUrl: () => 'https://locode.invalid', fetch: async () => response });
    await assert.rejects(verify(new Headers({ cookie: 'session=test' })),
      (error: unknown) => error instanceof RuntimeIdentityError && error.status === status);
  }
  const verify = createLocodeIdentityVerifier({ baseUrl: () => 'https://locode.invalid', fetch: async () => { throw new Error('secret endpoint'); } });
  await assert.rejects(verify(new Headers({ authorization: 'Bearer test' })),
    (error: unknown) => error instanceof RuntimeIdentityError && error.status === 503 && !error.message.includes('secret'));
});
