import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  businessDigest,
  createBusinessRuntimeFixture,
} from './fixtures/business-runtime-fixture.ts';

type Fixture = ReturnType<typeof createBusinessRuntimeFixture>;
type Form = {
  formId: string;
  revision: string;
  optApiId: string;
  definitionDigest: string;
  parameterStatus: 'needs_input' | 'ready';
  values: Record<string, unknown>;
  execution?: { status: 'submitting' | 'received' | 'unknown'; result?: unknown };
};

async function readJson<T>(response: Response, expectedStatus = 200): Promise<T> {
  const value = await response.json();
  assert.equal(response.status, expectedStatus, JSON.stringify(value));
  return value as T;
}

async function session(fixture: Fixture): Promise<string> {
  const created = await readJson<{ sessionId: string }>(
    await fixture.request('/sessions', 'POST', { applicationId: 'app' }),
  );
  assert.ok(created.sessionId);
  return created.sessionId;
}

async function prepare(
  fixture: Fixture,
  sessionId: string,
  optApiId: string,
  values: Record<string, unknown>,
): Promise<Form> {
  const result = await readJson<{ form: Form }>(
    await fixture.request(`/sessions/${sessionId}/form`, 'POST', {
      reference: { optApiId, definitionDigest: businessDigest },
      values,
    }),
  );
  return result.form;
}

function dispatched(fixture: Fixture) {
  return fixture.requests.filter((request) => request.path.startsWith('/dde/run/'));
}

test('another login of the same account discovers the synced form and submits it once', async () => {
  const fixture = createBusinessRuntimeFixture();
  const firstSessionId = await session(fixture);
  const firstPath = `/sessions/${firstSessionId}/form`;
  const draft = await prepare(fixture, firstSessionId, 'post', {});
  const savedValues = { purpose: 'Prepared on the first device' };
  const { form: saved } = await readJson<{ form: Form }>(
    await fixture.request(firstPath, 'PUT', { revision: draft.revision, values: savedValues }),
  );
  assert.equal(saved.parameterStatus, 'needs_input');

  const second = fixture.connect('token-A-second');
  const listPath = '/sessions?applicationId=app&profileId=default';
  const otherAccount = fixture.connect('token-B');
  const hidden = await readJson<{ sessions: unknown[] }>(await otherAccount(listPath));
  assert.deepEqual(hidden.sessions, []);
  const { sessions } = await readJson<{ sessions: Array<{ sessionId: string }> }>(
    await second(listPath),
  );
  assert.equal(sessions.length, 1);
  const secondPath = `/sessions/${sessions[0]!.sessionId}/form`;
  const { session: restored } = await readJson<{ session: { formReference: { formId: string } } }>(
    await second(`/sessions/${sessions[0]!.sessionId}`),
  );
  assert.equal(restored.formReference.formId, saved.formId);
  const { form: opened } = await readJson<{ form: Form }>(await second(secondPath));
  assert.equal(opened.formId, saved.formId);
  assert.equal(opened.revision, saved.revision);
  assert.deepEqual(opened.values, savedValues);
  const finalValues = { ...opened.values, amount: 31 };
  const { form: edited } = await readJson<{ form: Form }>(
    await second(secondPath, 'PUT', { revision: opened.revision, values: finalValues }),
  );
  assert.notEqual(edited.revision, opened.revision);
  assert.equal(edited.parameterStatus, 'ready');
  await readJson(
    await fixture.request(firstPath + '/submit', 'POST', { revision: saved.revision }),
    409,
  );
  assert.equal(fixture.writes, 0);

  const { form: submitted } = await readJson<{ form: Form }>(
    await second(secondPath + '/submit', 'POST', { revision: edited.revision }),
  );
  assert.equal(submitted.formId, saved.formId);
  assert.equal(submitted.execution?.status, 'received');
  const receipt = submitted.execution?.result as { code: number; data: { id: string } };
  assert.equal(receipt.code, 0);
  const writes = dispatched(fixture);
  assert.equal(writes.length, 1);
  assert.equal(writes[0]!.person, 'token-A-second');
  assert.deepEqual(writes[0]!.body, finalValues);
  const business = await readJson<{ code: number; data: unknown[] }>(
    await fixture.readSubmitted(receipt.data.id, 'token-A'),
  );
  assert.equal(business.code, 0);
  assert.deepEqual(business.data, [finalValues]);

  const { form: firstReadback } = await readJson<{ form: Form }>(await fixture.request(firstPath));
  const { form: secondReadback } = await readJson<{ form: Form }>(await second(secondPath));
  assert.deepEqual(firstReadback, submitted);
  assert.deepEqual(secondReadback, submitted);
  assert.equal(fixture.writes, 1);
});

for (const [optApiId, method] of [
  ['query', 'GET'],
  ['post', 'POST'],
  ['put', 'PUT'],
  ['delete', 'DELETE'],
] as const) {
  test(`real form transport dispatches reauthorized ${method} metadata to the native API identity`, async () => {
    const fixture = createBusinessRuntimeFixture();
    const sessionId = await session(fixture);
    const values =
      optApiId === 'query' ? { month: '2026-10' } : { purpose: 'Reviewed & retained', amount: 25 };
    const form = await prepare(fixture, sessionId, optApiId, values);
    assert.equal(form.parameterStatus, 'ready');
    assert.deepEqual(dispatched(fixture), []);
    const beforeSubmit = fixture.requests.length;
    const result = await readJson<{ form: Form }>(
      await fixture.request(`/sessions/${sessionId}/form/submit`, 'POST', {
        revision: form.revision,
      }),
    );
    assert.equal(result.form.execution?.status, 'received');
    assert.equal((result.form.execution?.result as { code: number }).code, 0);
    const calls = dispatched(fixture);
    assert.equal(calls.length, 1);
    const native = calls[0]!;
    const url = new URL(native.path, 'http://backend');
    assert.equal(url.pathname, `/dde/run/${optApiId}`);
    assert.equal(native.method, method);
    assert.equal(native.person, 'token-A');
    assert.equal(native.redirect, 'error');
    if (method === 'GET' || method === 'DELETE') {
      assert.equal(native.body, undefined);
      assert.equal(native.contentType, null);
      assert.deepEqual(
        Object.fromEntries(url.searchParams),
        Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value)])),
      );
    } else {
      assert.equal(url.search, '');
      assert.equal(native.contentType, 'application/json');
      assert.deepEqual(native.body, values);
    }
    const metadataIndex = fixture.requests.findLastIndex((request) =>
      request.path.startsWith(`/dde/meta/mcp-tools/${optApiId}?`),
    );
    const dispatchIndex = fixture.requests.indexOf(native);
    assert.ok(metadataIndex >= beforeSubmit && metadataIndex < dispatchIndex);
    const metadataUrl = new URL(fixture.requests[metadataIndex]!.path, 'http://backend');
    assert.equal(metadataUrl.searchParams.get('applicationId'), 'app');
    assert.equal(metadataUrl.searchParams.get('topUnit'), 'tenant');
    assert.equal(fixture.requests[metadataIndex]!.person, 'token-A');
    await readJson(
      await fixture.request(`/sessions/${sessionId}/form/submit`, 'POST', {
        revision: form.revision,
      }),
    );
    assert.equal(dispatched(fixture).length, 1);
    assert.equal(fixture.writes, method === 'GET' ? 0 : 1);
  });
}

test('native input bindings determine query/body names while the execution path remains the reauthorized API ID', async () => {
  const fixture = createBusinessRuntimeFixture();
  fixture.overrideMetadata('post', {
    inputBindings: {
      purpose: { in: 'path', name: 'nativePurpose' },
      amount: { in: 'body', name: 'nativeAmount' },
    },
  });
  const sessionId = await session(fixture);
  const form = await prepare(fixture, sessionId, 'post', { purpose: 'A / B & C', amount: 19 });
  await readJson(
    await fixture.request(`/sessions/${sessionId}/form/submit`, 'POST', {
      revision: form.revision,
    }),
  );
  const [native] = dispatched(fixture);
  assert.ok(native);
  const url = new URL(native.path, 'http://backend');
  assert.equal(url.pathname, '/dde/run/post');
  assert.deepEqual(Object.fromEntries(url.searchParams), { nativePurpose: 'A / B & C' });
  assert.deepEqual(native.body, { nativeAmount: 19 });
  assert.equal(native.method, 'POST');
});

test('missing parameters survive a real business continuation and persisted session restoration before dispatch', async () => {
  const fixture = createBusinessRuntimeFixture();
  const sessionId = await session(fixture);
  const original = await prepare(fixture, sessionId, 'post', {
    purpose: 'Already supplied purpose',
  });
  assert.equal(original.parameterStatus, 'needs_input');
  await readJson(
    await fixture.request(`/sessions/${sessionId}/form/submit`, 'POST', {
      revision: original.revision,
    }),
    400,
  );
  assert.deepEqual(dispatched(fixture), []);
  const turn = await readJson<{ turnId: string; tools: Array<{ id: string }> }>(
    await fixture.request(`/sessions/${sessionId}/business/turn`, 'POST', {
      message: 'The amount is 31; retain the purpose.',
    }),
  );
  assert.ok(turn.tools.some((tool) => tool.id === 'form_post'));
  await readJson(
    await fixture.request(`/sessions/${sessionId}/business/tools/call`, 'POST', {
      turnId: turn.turnId,
      toolId: 'form_post',
      input: { values: { amount: 31 } },
    }),
  );
  fixture.restartRouter();
  const { form } = await readJson<{ form: Form }>(
    await fixture.request(`/sessions/${sessionId}/form`),
  );
  assert.equal(form.formId, original.formId);
  assert.notEqual(form.revision, original.revision);
  assert.equal(form.optApiId, 'post');
  assert.equal(form.definitionDigest, businessDigest);
  assert.equal(form.parameterStatus, 'ready');
  assert.deepEqual(form.values, { purpose: 'Already supplied purpose', amount: 31 });
  const saved = fixture.records.get(sessionId)!;
  assert.doesNotMatch(JSON.stringify(saved.state), /amount is 31/);
  assert.deepEqual(saved.state.session.formDraft?.values, form.values);
  assert.ok(
    saved.state.messages.some((message) =>
      message.capabilityReferences?.forms?.some(
        (reference) =>
          reference.optApiId === 'post' && reference.definitionDigest === businessDigest,
      ),
    ),
  );
  assert.deepEqual(dispatched(fixture), []);
  await readJson(
    await fixture.request(`/sessions/${sessionId}/form/submit`, 'POST', {
      revision: form.revision,
    }),
  );
  assert.deepEqual(dispatched(fixture)[0]!.body, form.values);
  assert.equal(fixture.writes, 1);
});

for (const [name, status, revoke] of [
  ['application permission revoked', 403, (fixture: Fixture) => fixture.deny()],
  ['API permission revoked', 403, (fixture: Fixture) => fixture.denyApi()],
  ['published definition changed', 409, (fixture: Fixture) => fixture.change()],
  [
    'metadata belongs to another application',
    403,
    (fixture: Fixture) => fixture.overrideMetadata('post', { applicationId: 'other' }),
  ],
  [
    'metadata names another API',
    403,
    (fixture: Fixture) => fixture.overrideMetadata('post', { optApiId: 'other-api' }),
  ],
] as const) {
  test(`reauthorization rejects ${name} before native business dispatch`, async () => {
    const fixture = createBusinessRuntimeFixture();
    const sessionId = await session(fixture);
    const form = await prepare(fixture, sessionId, 'post', {
      purpose: 'Reviewed purpose',
      amount: 42,
    });
    const original = structuredClone(fixture.records.get(sessionId)!.state.session.formDraft);
    revoke(fixture);
    await readJson(
      await fixture.request(`/sessions/${sessionId}/form/submit`, 'POST', {
        revision: form.revision,
      }),
      status,
    );
    assert.deepEqual(dispatched(fixture), []);
    assert.equal(fixture.writes, 0);
    assert.deepEqual(fixture.records.get(sessionId)!.state.session.formDraft, original);
  });
}

test('another authenticated person, caller application, or undeclared identity parameter cannot dispatch a pending form', async () => {
  const fixture = createBusinessRuntimeFixture();
  const sessionId = await session(fixture);
  const form = await prepare(fixture, sessionId, 'post', { purpose: 'Owned purpose', amount: 7 });
  await readJson(
    await fixture.request(
      `/sessions/${sessionId}/form/submit`,
      'POST',
      { revision: form.revision },
      'token-B',
    ),
    404,
  );
  await readJson(
    await fixture.request(`/sessions/${sessionId}/form/submit`, 'POST', {
      revision: form.revision,
      applicationId: 'other',
    }),
    404,
  );
  await readJson(
    await fixture.request(`/sessions/${sessionId}/form`, 'PUT', {
      revision: form.revision,
      values: { ...form.values, userCode: 'B' },
    }),
    400,
  );
  assert.deepEqual(dispatched(fixture), []);
  assert.equal(fixture.writes, 0);
  assert.deepEqual(fixture.records.get(sessionId)!.state.session.formDraft?.values, form.values);
});

for (const optApiId of ['post', 'put', 'delete'] as const) {
  test(`unknown ${optApiId.toUpperCase()} receipt remains durable and never redispatches across retry or router restart`, async () => {
    const fixture = createBusinessRuntimeFixture();
    const sessionId = await session(fixture);
    const form = await prepare(fixture, sessionId, optApiId, {
      purpose: 'Verify the actual business record',
      amount: 8,
    });
    fixture.loseReceipt();
    const first = await readJson<{ form: Form }>(
      await fixture.request(`/sessions/${sessionId}/form/submit`, 'POST', {
        revision: form.revision,
      }),
    );
    assert.equal(first.form.execution?.status, 'unknown');
    assert.equal(first.form.execution.result, undefined);
    assert.equal(
      fixture.records.get(sessionId)!.state.session.formDraft?.execution?.status,
      'unknown',
    );
    assert.equal(fixture.writes, 1);
    fixture.restartRouter();
    const retried = await readJson<{ form: Form }>(
      await fixture.request(`/sessions/${sessionId}/form/submit`, 'POST', {
        revision: form.revision,
      }),
    );
    assert.equal(retried.form.execution?.status, 'unknown');
    await readJson(
      await fixture.request(`/sessions/${sessionId}/form`, 'PUT', {
        revision: form.revision,
        values: form.values,
      }),
      409,
    );
    await readJson(
      await fixture.request(`/sessions/${sessionId}/form`, 'POST', {
        reference: { optApiId, definitionDigest: businessDigest },
        values: form.values,
      }),
      409,
    );
    assert.equal(fixture.writes, 1);
    assert.equal(dispatched(fixture).length, 1);
    assert.equal(dispatched(fixture)[0]!.method, optApiId.toUpperCase());
  });
}
