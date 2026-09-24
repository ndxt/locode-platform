import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRuntimeAgentRouter } from '../src/runtimeAgent.ts';
import { createLocodeScopeAuthorizer, RuntimeScopeError } from '../src/runtimeScope.ts';
import { parseRuntimePolicy } from '../src/runtimePolicy.ts';

const optAgent = { schemaVersion: 2, enabled: true, attachments: true, executionMode: 'read-only' };

function fixture() {
  let revoked = false;
  let tenant = 'tenant-a';
  let modelCalls = 0;
  const app = createRuntimeAgentRouter({
    authenticate: async () => ({ userId: 'verified-user' }),
    authorizeScope: async ({ applicationId, manage, headers }) => {
      if (!applicationId) throw new RuntimeScopeError(400);
      if (revoked || !['app-a', 'app-b'].includes(applicationId)) throw new RuntimeScopeError(403);
      if (manage && headers.get('x-auth-token') !== 'developer') throw new RuntimeScopeError(403);
      return {
        applicationId,
        topUnit: applicationId === 'app-a' ? tenant : 'tenant-b',
        policy: parseRuntimePolicy(optAgent),
      };
    },
    streamModel: async function* () {
      modelCalls++;
      yield 'ok';
    },
  });
  return {
    app,
    revoke: () => {
      revoked = true;
    },
    moveTenant: () => {
      tenant = 'other-tenant';
    },
    modelCalls: () => modelCalls,
  };
}

function json(body: unknown, developer = false): RequestInit {
  return {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-auth-token': developer ? 'developer' : 'user',
    },
    body: JSON.stringify(body),
  };
}

test('sessions require scope, isolate applications and reject tenant changes and revoked access', async () => {
  const f = fixture();
  assert.equal((await f.app.request('/sessions', json({}))).status, 400);
  assert.equal(
    (await f.app.request('/sessions', json({ applicationId: 'app-a', topUnit: 'forged' }))).status,
    403,
  );
  const created = await f.app.request('/sessions', json({ applicationId: 'app-a' }));
  assert.equal(created.status, 200);
  const { sessionId } = await created.json();
  assert.equal(
    (await (await f.app.request('/sessions?applicationId=app-a')).json()).sessions.length,
    1,
  );
  assert.equal(
    (await (await f.app.request('/sessions?applicationId=app-b')).json()).sessions.length,
    0,
  );
  assert.equal(
    (
      await f.app.request(
        `/sessions/${sessionId}/messages/stream?applicationId=app-b`,
        json({ message: 'x' }),
      )
    ).status,
    404,
  );
  assert.equal(
    (await f.app.request('/sessions?applicationId=app-b', json({ applicationId: 'app-a' }))).status,
    400,
  );
  f.moveTenant();
  assert.equal(
    (await f.app.request(`/sessions/${sessionId}/messages/stream`, json({ message: 'x' }))).status,
    404,
  );
  f.revoke();
  assert.equal((await f.app.request('/sessions?applicationId=app-a')).status, 403);
  assert.equal(
    (
      await f.app.request(`/sessions/${sessionId}/attachments?name=test.txt`, {
        method: 'POST',
        body: 'test',
      })
    ).status,
    403,
  );
  assert.equal(
    (await f.app.request(`/sessions/${sessionId}/messages/stream`, json({ message: 'x' }))).status,
    403,
  );
  assert.equal(f.modelCalls(), 0);
});

test('configuration mutations require developer access and cannot rebind existing resource IDs', async () => {
  const { app } = fixture();
  assert.equal(
    (await app.request('/knowledge/bases', json({ id: 'kb-a', applicationId: 'app-a' }, true)))
      .status,
    200,
  );
  assert.equal(
    (await app.request('/knowledge/bases', json({ id: 'kb-a', applicationId: 'app-b' }, true)))
      .status,
    404,
  );
  assert.equal((await app.request('/knowledge/bases/kb-a/status?applicationId=app-b')).status, 404);
  assert.equal(
    (await app.request('/knowledge/bases/kb-a/files', json({ id: 'doc-a', content: 'private' })))
      .status,
    403,
  );
  assert.equal(
    (await app.request('/profiles/default/instructions?applicationId=app-a')).status,
    403,
  );
  assert.equal(
    (
      await app.request('/profiles/default/instructions', {
        ...json({ applicationId: 'app-a', agentsMd: 'safe' }, true),
        method: 'PUT',
      })
    ).status,
    200,
  );
  assert.equal(
    (await app.request('/knowledge/bases', json({ id: 'sessions', applicationId: 'app-a' }, true)))
      .status,
    200,
  );
  assert.equal(
    (
      await app.request('/knowledge/bases/sessions/status', {
        headers: { 'x-auth-token': 'developer' },
      })
    ).status,
    200,
  );
});

test('scope verifier obtains tenant from Java and uses developer endpoint for configuration', async () => {
  const paths: string[] = [];
  const authorize = createLocodeScopeAuthorizer({
    baseUrl: () => 'https://locode.invalid/apis',
    fetch: async (url, init) => {
      paths.push(String(url));
      assert.equal(new Headers(init?.headers).get('x-user-id'), null);
      assert.equal(init?.redirect, 'manual');
      return Response.json({
        code: 0,
        data: String(url).includes('/dde/meta/')
          ? { tools: [{ name: 'visible' }] }
          : { applicationId: 'app-a', topUnit: 'java-tenant', appSetUp: { optAgent } },
      });
    },
  });
  const request = {
    applicationId: 'app-a',
    manage: false,
    headers: new Headers({ 'x-auth-token': 'real', 'x-user-id': 'forged' }),
  };
  assert.deepEqual(await authorize(request), {
    applicationId: 'app-a',
    topUnit: 'java-tenant',
    policy: parseRuntimePolicy(optAgent),
  });
  assert.match(paths[1]!, /topUnit=java-tenant/);
  assert.match(paths[1]!, /limit=1/);
  await authorize({ ...request, manage: true });
  assert.equal(paths[2], 'https://locode.invalid/apis/app/info/detail/app-a');
  assert.equal(paths.length, 3);
});

test('scope verifier fails closed on absent scope, empty catalogs, malformed metadata and unavailable Java', async () => {
  for (const data of [
    null,
    {},
    { applicationId: 'different', topUnit: 'tenant' },
    { applicationId: 'app-a', topUnit: '' },
  ]) {
    const authorize = createLocodeScopeAuthorizer({
      baseUrl: () => 'https://locode.invalid',
      fetch: async () => Response.json({ code: 0, data }),
    });
    await assert.rejects(
      authorize({ applicationId: 'app-a', manage: false, headers: new Headers() }),
      (e: unknown) => e instanceof RuntimeScopeError && e.status === 403,
    );
  }
  const authorize = createLocodeScopeAuthorizer({
    baseUrl: () => 'https://locode.invalid',
    fetch: async (url) =>
      Response.json({
        code: 0,
        data: String(url).includes('/dde/')
          ? { tools: [] }
          : { applicationId: 'app-a', topUnit: 'tenant', appSetUp: { optAgent } },
      }),
  });
  await assert.rejects(
    authorize({ manage: false, headers: new Headers() }),
    (e: unknown) => e instanceof RuntimeScopeError && e.status === 400,
  );
  await assert.rejects(
    authorize({ applicationId: 'app-a', manage: false, headers: new Headers() }),
    (e: unknown) => e instanceof RuntimeScopeError && e.status === 403,
  );
  const unavailable = createLocodeScopeAuthorizer({
    baseUrl: () => 'https://locode.invalid',
    fetch: async () => {
      throw Error('internal secret');
    },
  });
  await assert.rejects(
    unavailable({ applicationId: 'app-a', manage: true, headers: new Headers() }),
    (e: unknown) =>
      e instanceof RuntimeScopeError && e.status === 503 && !e.message.includes('secret'),
  );
});

test('a user with only an authorized page or own task can enter the assistant', async () => {
  for (const source of ['menu', 'task', 'later-task', 'incomplete']) {
    let taskPages = 0;
    const authorize = createLocodeScopeAuthorizer({
      baseUrl: () => 'https://locode.invalid/apis',
      fetch: async (url) => {
        const path = String(url);
        let data: unknown = { applicationId: 'app-a', topUnit: 'tenant', appSetUp: { optAgent } };
        if (path.includes('/dde/meta/')) data = { tools: [] };
        if (path.includes('/sys/auth/modules/'))
          data = source === 'menu' ? [{ moduleType: 'O', isInToolbar: 'T', pageCode: 'page' }] : [];
        if (path.includes('/flow/task/')) {
          taskPages++;
          assert.equal(new URL(path).searchParams.get('userCode'), 'verified');
          data = { objList: [{ userCode: 'verified', applicationId: 'app-a', nodeType: 'C' }] };
          if (source === 'incomplete' || (source === 'later-task' && taskPages === 1))
            data = {
              objList: Array.from({ length: 50 }, () => ({
                userCode: 'verified',
                applicationId: 'app-a',
                nodeType: 'A',
              })),
            };
        }
        return Response.json({ code: 0, data });
      },
    });
    if (source === 'incomplete') {
      await assert.rejects(
        authorize({
          applicationId: 'app-a',
          userId: 'verified',
          manage: false,
          headers: new Headers(),
        }),
        { status: 503 },
      );
      assert.equal(taskPages, 20);
      continue;
    }
    assert.equal(
      (
        await authorize({
          applicationId: 'app-a',
          userId: 'verified',
          manage: false,
          headers: new Headers(),
        })
      ).applicationId,
      'app-a',
    );
    if (source === 'later-task') assert.equal(taskPages, 2);
  }
});


test('an application without assistant setup defaults to dynamic capabilities and still checks access', async () => {
  let granted = true;
  const authorize = createLocodeScopeAuthorizer({
    baseUrl: () => 'https://locode.invalid/apis',
    fetch: async (url) => Response.json({ code: 0, data:
      String(url).includes('/app/info/') ? { applicationId: 'app-a', topUnit: 'tenant' } :
      String(url).includes('/dde/') ? { tools: granted ? [{ name: 'authorized-api' }] : [] } : [] }),
  });
  const request = { applicationId: 'app-a', manage: false, headers: new Headers() };
  const scope = await authorize(request);
  assert.equal(scope.policy?.enabled, true);
  assert.equal(scope.policy?.schemaVersion, 2);
  granted = false;
  await assert.rejects(authorize(request), (error: unknown) => error instanceof RuntimeScopeError && error.status === 403);
});
