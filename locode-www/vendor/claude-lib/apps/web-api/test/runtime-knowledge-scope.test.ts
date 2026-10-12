import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRuntimeAgentRouter, type RuntimeAgentRouterOptions } from '../src/runtimeAgent.ts';
import { parseRuntimePolicy } from '../src/runtimePolicy.ts';
import { RuntimeScopeError } from '../src/runtimeScope.ts';

const policy = parseRuntimePolicy({ schemaVersion: 2, enabled: true, attachments: true });
const document = (id: string) => ({ id, title: id, content: `Policy ${id} applies.` });
const json = (body: unknown, developer = false): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-auth-token': developer ? 'developer' : 'user' },
  body: JSON.stringify(body),
});

function fixture(options: Partial<RuntimeAgentRouterOptions> = {}) {
  return createRuntimeAgentRouter({
    ...options,
    authenticate: async () => ({ userId: 'verified-user' }),
    authorizeScope: async ({ applicationId, manage, headers }) => {
      if (!applicationId) throw new RuntimeScopeError(400);
      if (!['app-a', 'app-b'].includes(applicationId)) throw new RuntimeScopeError(403);
      if (manage && headers.get('x-auth-token') !== 'developer') throw new RuntimeScopeError(403);
      return {
        applicationId,
        topUnit: applicationId === 'app-a' ? 'tenant-a' : 'tenant-b',
        policy,
      };
    },
    streamModel:
      options.streamModel ??
      async function* () {
        yield 'ok';
      },
  });
}

test('knowledge catalogs and direct selections require both application and tenant ownership', async () => {
  const app = fixture({
    knowledgeBases: [
      {
        id: 'owned',
        applicationId: 'app-a',
        topUnit: 'tenant-a',
        name: 'Owned',
        documents: [document('owned-doc')],
      },
      {
        id: 'foreign',
        applicationId: 'app-b',
        topUnit: 'tenant-b',
        name: 'Foreign',
        documents: [document('foreign-doc')],
      },
      {
        id: 'wrong-tenant',
        applicationId: 'app-a',
        topUnit: 'tenant-b',
        name: 'Other tenant',
        documents: [document('wrong-doc')],
      },
      { id: 'unassigned', name: 'Unassigned', documents: [document('global-doc')] },
    ],
  });
  const catalog = await app.request('/knowledge/bases/options?applicationId=app-a', {
    headers: { 'x-auth-token': 'developer' },
  });
  assert.equal(catalog.status, 200);
  assert.deepEqual(await catalog.json(), {
    options: [{ value: 'owned', label: 'Owned', groupLabel: 'app-a' }],
  });
  for (const knowledgeBaseId of ['foreign', 'wrong-tenant', 'unassigned']) {
    const selected = await app.request(
      '/sessions',
      json({ applicationId: 'app-a', knowledgeBaseId }),
    );
    assert.equal(selected.status, 400, knowledgeBaseId);
  }
  for (const knowledgeFileId of ['foreign-doc', 'wrong-doc', 'global-doc']) {
    assert.equal(
      (
        await app.request(
          '/sessions',
          json({ applicationId: 'app-a', knowledgeFileIds: [knowledgeFileId] }),
        )
      ).status,
      400,
    );
  }
  assert.equal(
    (await app.request('/sessions', json({ applicationId: 'app-a', knowledgeBaseId: 'owned' })))
      .status,
    200,
  );
});

test('knowledge APIs derive ownership from authorization and reject ownership reassignment', async () => {
  let persisted: any;
  const app = fixture({
    onPersistState: (state) => {
      persisted = state;
    },
  });
  const created = await app.request(
    '/knowledge/bases',
    json({ applicationId: 'app-a', id: 'created', documents: [document('created-doc')] }, true),
  );
  assert.equal(created.status, 200);
  assert.equal(persisted.knowledgeBases[0].applicationId, 'app-a');
  assert.equal(persisted.knowledgeBases[0].topUnit, 'tenant-a');
  assert.equal(
    (
      await app.request(
        '/knowledge/bases',
        json({ applicationId: 'app-a', id: 'forged', topUnit: 'tenant-b' }, true),
      )
    ).status,
    403,
  );
  assert.equal(
    (await app.request('/knowledge/bases', json({ applicationId: 'app-b', id: 'created' }, true)))
      .status,
    404,
  );
  for (const suffix of ['status', 'documents', 'documents/created-doc']) {
    assert.equal(
      (
        await app.request(`/knowledge/bases/created/${suffix}?applicationId=app-b`, {
          headers: { 'x-auth-token': 'developer' },
        })
      ).status,
      404,
    );
  }
  assert.equal(
    (await app.request('/knowledge/bases/created/documents?applicationId=app-a')).status,
    403,
  );
});

test('unassigned knowledge is preserved but cannot be claimed by guessing its identifier', async () => {
  let persisted: any;
  const app = fixture({
    knowledgeBases: [{ id: 'unassigned', name: 'Retained', documents: [document('retained-doc')] }],
    onPersistState: (state) => {
      persisted = state;
    },
  });
  assert.equal(
    (
      await app.request(
        '/knowledge/bases',
        json({ applicationId: 'app-a', id: 'unassigned' }, true),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await app.request('/knowledge/bases/unassigned/status?applicationId=app-a', {
        headers: { 'x-auth-token': 'developer' },
      })
    ).status,
    403,
  );
  await app.request('/knowledge/bases', json({ applicationId: 'app-a', id: 'new' }, true));
  assert.deepEqual(
    persisted.knowledgeBases.find((item: any) => item.id === 'unassigned').documents,
    [document('retained-doc')],
  );
});

test('global profile knowledge is not injected while application-bound profile knowledge remains usable', async () => {
  const seen: string[] = [];
  const profile = {
    id: 'support',
    name: 'Support',
    systemInstructionMarkdown: 'Answer policy questions.',
    knowledgeBaseRefs: [document('global-doc')],
    uploadPolicy: { enabled: false, maxFiles: 0, accept: '' },
    toolAllowlist: ['runtime_docs.search'],
    sessionPolicy: { persistByUser: true },
  };
  const app = fixture({
    profiles: [
      profile,
      { ...profile, applicationId: 'app-b', knowledgeBaseRefs: [document('bound-doc')] },
    ],
    streamModel: async function* ({ prompt }) {
      seen.push(prompt);
      yield 'ok';
    },
  });
  for (const applicationId of ['app-a', 'app-b']) {
    const created = await app.request('/sessions', json({ applicationId, profileId: 'support' }));
    assert.equal(created.status, 200);
    const { sessionId } = await created.json();
    const response = await app.request(
      `/sessions/${sessionId}/messages/stream`,
      json({ message: 'Policy global-doc bound-doc applies?' }),
    );
    assert.equal(response.status, 200);
    await response.text();
  }
  assert.doesNotMatch(seen[0]!, /Policy global-doc applies/);
  assert.match(seen[1]!, /Policy bound-doc applies/);
});

test('an explicit developer update binds the tenant of an application-owned record without replacing documents', async () => {
  let persisted: any;
  const app = fixture({
    knowledgeBases: [
      {
        id: 'assigned',
        applicationId: 'app-a',
        name: 'Assigned',
        documents: [document('assigned-doc')],
      },
    ],
    onPersistState: (state) => {
      persisted = state;
    },
  });
  assert.equal(
    (await app.request('/sessions', json({ applicationId: 'app-a', knowledgeBaseId: 'assigned' })))
      .status,
    400,
  );
  assert.equal(
    (await app.request('/knowledge/bases', json({ applicationId: 'app-b', id: 'assigned' }, true)))
      .status,
    404,
  );
  const bound = await app.request(
    '/knowledge/bases',
    json({ applicationId: 'app-a', id: 'assigned' }, true),
  );
  assert.equal(bound.status, 200);
  assert.equal(persisted.knowledgeBases[0].topUnit, 'tenant-a');
  assert.deepEqual(persisted.knowledgeBases[0].documents, [document('assigned-doc')]);
  assert.equal(
    (await app.request('/sessions', json({ applicationId: 'app-a', knowledgeBaseId: 'assigned' })))
      .status,
    200,
  );
});

test('restored sessions recheck knowledge ownership before retrieving current documents', async () => {
  for (const ownership of [
    {},
    { applicationId: 'app-b', topUnit: 'tenant-b' },
    { applicationId: 'app-a', topUnit: 'tenant-b' },
    { applicationId: 'app-a', topUnit: 'tenant-a' },
  ]) {
    let prompt = '';
    const app = fixture({
      knowledgeBases: [
        {
          id: 'restored-kb',
          ...ownership,
          name: 'Restored',
          documents: [document('restored-doc')],
        },
      ],
      conversationStore: () => ({
        list: async () => {
          throw new Error('Unused');
        },
        load: async () => ({
          revision: '1',
          state: {
            messages: [],
            session: {
              id: 'restored-session',
              profileId: 'default',
              applicationId: 'app-a',
              topUnit: 'tenant-a',
              userId: 'verified-user',
              title: 'Restored',
              createdAt: '2026-10-10',
              updatedAt: '2026-10-10',
              messageCount: 0,
              attachments: [],
              knowledgeBaseId: 'restored-kb',
              policyDigest: policy.digest,
            },
          },
        }),
        save: async () => '2',
        delete: async () => {},
      }),
      streamModel: async function* (input) {
        prompt = input.prompt;
        yield 'ok';
      },
    });
    const response = await app.request(
      '/sessions/restored-session/messages/stream',
      json({ message: 'Policy restored-doc applies?' }),
    );
    assert.equal(response.status, 200);
    await response.text();
    assert.ok(prompt);
    if (ownership.applicationId === 'app-a' && ownership.topUnit === 'tenant-a') {
      assert.match(prompt, /Policy restored-doc applies\./);
    } else {
      assert.doesNotMatch(prompt, /Policy restored-doc applies\./);
    }
  }
});
