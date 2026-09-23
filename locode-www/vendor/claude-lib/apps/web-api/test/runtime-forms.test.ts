import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRuntimeAgentRouter, type RuntimeAgentRouterOptions } from '../src/runtimeAgent.ts';
import type { RuntimeConversationState } from '../src/runtimeConversation.ts';
import { parseRuntimePolicy, RuntimePolicyError } from '../src/runtimePolicy.ts';
import { RuntimeScopeError } from '../src/runtimeScope.ts';
import { mergeFormValues, partialFormSchema } from '../src/runtimeForms.ts';

const ref = { optApiId: 'api', definitionDigest: 'a'.repeat(64) };
const schema = {
  type: 'object',
  properties: { purpose: { type: 'string', minLength: 1 } },
  required: ['purpose'],
};
const request = (method: string, body?: unknown, user = 'A') => ({
  method,
  headers: { 'content-type': 'application/json', 'test-user': user },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

test('corrections merge object fields, replace arrays and keep nested missing values optional for the model', () => {
  assert.deepEqual(
    mergeFormValues(
      { date: '2026-09-21', address: { city: 'A', street: 'old' }, rows: [1, 2] },
      { address: { street: 'new' }, rows: [3] },
    ),
    { date: '2026-09-21', address: { city: 'A', street: 'new' }, rows: [3] },
  );
  const partial = partialFormSchema({
    type: 'object',
    required: ['rows'],
    properties: {
      rows: {
        type: 'array',
        items: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } },
      },
    },
  });
  assert.ok(!JSON.stringify(partial).includes('required'));
});
function fixture() {
  const records = new Map<string, { revision: string; state: RuntimeConversationState }>();
  let counter = 0,
    denied = false;
  let clock = '2026-09-20T00:00:00Z';
  const options: RuntimeAgentRouterOptions = {
    now: () => clock,
    authenticate: async (headers) => ({ userId: headers.get('test-user') || 'A' }),
    authorizeScope: async ({ applicationId }) => ({
      applicationId: applicationId || 'app',
      topUnit: 'tenant',
      policy: parseRuntimePolicy({ schemaVersion: 2, enabled: true, executionMode: 'read-only' }),
    }),
    describeFormTool: async ({ definitionDigest, toolId, scope }) => {
      assert.equal(toolId, 'api');
      assert.equal(scope.applicationId, 'app');
      if (denied) throw new RuntimeScopeError(403);
      if (definitionDigest !== ref.definitionDigest) throw new RuntimePolicyError(409, 'changed');
      return { title: '申请', inputSchema: schema };
    },
    conversationStore: (headers) => ({
      list: async () => [],
      load: async (id) => {
        const row = records.get(id);
        if (!row || row.state.session.userId !== (headers.get('test-user') || 'A'))
          throw new RuntimeScopeError(404);
        return structuredClone(row);
      },
      save: async (id, _app, state, revision) => {
        if (records.get(id)?.revision !== revision) throw new RuntimePolicyError(409, 'changed');
        const next = String(++counter);
        records.set(id, structuredClone({ revision: next, state }));
        return next;
      },
      delete: async () => {
        throw Error('Unexpected deletion');
      },
    }),
  };
  return {
    options,
    records,
    deny: () => {
      denied = true;
    },
    expire: () => {
      clock = '2026-09-22T00:00:00Z';
    },
  };
}
test('reused historical data cannot copy server fields or bypass current nested validation', async () => {
  const f = fixture();
  const inputSchema = {
    type: 'object',
    properties: {
      collector: { type: 'string' },
      purpose: { type: 'string', minLength: 1 },
      lines: { type: 'array', minItems: 1, items: { type: 'object', properties: {
        productName: { type: 'string' }, quantity: { type: 'number', exclusiveMinimum: 0 },
      }, required: ['productName', 'quantity'] } },
    },
    required: ['collector', 'purpose', 'lines'],
  };
  f.options.describeFormTool = async () => ({ title: '新增申请', inputSchema });
  const dispatches: unknown[] = [];
  f.options.executeForm = async ({ draft }) => {
    dispatches.push(structuredClone(draft.values));
    return { code: 0, data: { requestId: 'new', reviewState: 'draft' } };
  };
  const router = createRuntimeAgentRouter(f.options);
  const session = await (await router.request('/sessions', request('POST', { applicationId: 'app' }))).json();
  const path = `/sessions/${session.sessionId}/form`;
  const values = { collector: '历史领用人', purpose: '本次明确用途', lines: [{ productName: '柴油', quantity: 3.5 }] };
  const first = (await (await router.request(path, request('POST', { reference: ref, values }))).json()).form;
  for (const invalid of [
    { ...values, requestId: 'old', applicantId: 'other', reviewState: 'approved' },
    { ...values, lines: [{ ...values.lines[0], lineId: 'old-line' }] },
  ]) {
    assert.equal((await router.request(path, request('PUT', { revision: first.revision, values: invalid }))).status, 400);
    const persisted = (await (await router.request(path)).json()).form;
    assert.deepEqual(persisted.values, values);
    assert.equal(persisted.revision, first.revision);
  }
  assert.deepEqual(dispatches, []);
  const invalidValues = { ...values, lines: [{ ...values.lines[0], quantity: -1 }] };
  const editing = (await (await router.request(path, request('PUT', { revision: first.revision, values: invalidValues }))).json()).form;
  assert.equal((await router.request(path + '/submit', request('POST', { revision: editing.revision }))).status, 400);
  assert.deepEqual(dispatches, []);
  assert.deepEqual((await (await router.request(path)).json()).form.values, invalidValues);
  const corrected = (await (await router.request(path, request('PUT', { revision: editing.revision, values }))).json()).form;
  const result = await (await router.request(path + '/submit', request('POST', { revision: corrected.revision }))).json();
  assert.equal(result.form.execution.result.data.requestId, 'new');
  assert.deepEqual(dispatches, [values]);
  assert.equal((await router.request(path, request('GET', undefined, 'B'))).status, 404);
});

test('one form survives a new router, has CAS revision, and never executes business', async () => {
  const f = fixture();
  const router = createRuntimeAgentRouter(f.options);
  const session = await (
    await router.request('/sessions', request('POST', { applicationId: 'app' }))
  ).json();
  const path = `/sessions/${session.sessionId}/form`;
  const prepared = await router.request(path, request('POST', { reference: ref, values: {} }));
  assert.equal(prepared.status, 200);
  const first = (await prepared.json()).form;
  assert.equal(first.executionEnabled, false);
  assert.equal((await router.request(path, request('POST', { reference: ref }))).status, 409);
  const restarted = createRuntimeAgentRouter(f.options);
  const saved = await restarted.request(
    path,
    request('PUT', { revision: first.revision, values: { purpose: '设备维护' } }),
  );
  assert.equal(saved.status, 200);
  const second = (await saved.json()).form;
  assert.notEqual(second.revision, first.revision);
  assert.equal(
    (await router.request(path, request('PUT', { revision: first.revision, values: {} }))).status,
    409,
  );
  const restored = await (await createRuntimeAgentRouter(f.options).request(path)).json();
  assert.equal(restored.form.values.purpose, '设备维护');
  assert.equal((await router.request(path, request('GET', undefined, 'B'))).status, 404);
  assert.equal(
    (await router.request(path, request('DELETE', { revision: second.revision }))).status,
    200,
  );
  assert.equal((await (await router.request(path)).json()).form, null);
});
test('revoked and expired forms cannot be read or saved but can be cancelled by their owner', async () => {
  for (const condition of ['deny', 'expire'] as const) {
    const f = fixture(),
      router = createRuntimeAgentRouter(f.options);
    const session = await (
      await router.request('/sessions', request('POST', { applicationId: 'app' }))
    ).json();
    const path = `/sessions/${session.sessionId}/form`;
    const form = (await (await router.request(path, request('POST', { reference: ref }))).json())
      .form;
    f[condition]();
    assert.equal((await router.request(path)).status, condition === 'deny' ? 403 : 409);
    assert.equal(
      (await router.request(path, request('PUT', { revision: form.revision, values: {} }))).status,
      condition === 'deny' ? 403 : 409,
    );
    assert.equal(
      (await router.request(path, request('DELETE', { revision: form.revision }))).status,
      200,
    );
  }
});
test('rejects changed definitions, forged fields and concurrent preparations', async () => {
  const f = fixture(),
    router = createRuntimeAgentRouter(f.options);
  const session = await (
    await router.request('/sessions', request('POST', { applicationId: 'app' }))
  ).json();
  const path = `/sessions/${session.sessionId}/form`;
  assert.equal(
    (
      await router.request(
        path,
        request('POST', { reference: { ...ref, definitionDigest: 'b'.repeat(64) } }),
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await router.request(
        path,
        request('POST', { reference: ref, values: { script: 'execute()' } }),
      )
    ).status,
    400,
  );
  const results = await Promise.all([
    router.request(path, request('POST', { reference: ref })),
    router.request(path, request('POST', { reference: ref })),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.ok(f.records.get(session.sessionId)?.state.session.formDraft);
});

test('model prepares only a current candidate and persists before notification', async () => {
  const f = fixture();
  f.options.streamModel = async function* (input) {
    assert.ok(input.prepareForm);
    await assert.rejects(input.prepareForm({ ...ref, optApiId: 'invented' }, {}));
    await input.prepareForm(ref, { purpose: '用户明确填写' });
    assert.ok(f.records.get(input.session.id)?.state.session.formDraft);
    const previous = f.records.get(input.session.id)!.state.session.formDraft!;
    await input.prepareForm(ref, { purpose: '用户更正' });
    assert.equal(f.records.get(input.session.id)!.state.session.formDraft!.formId, previous.formId);
    yield '已准备填写草稿，未提交业务';
  };
  const router = createRuntimeAgentRouter(f.options);
  const session = await (
    await router.request('/sessions', request('POST', { applicationId: 'app' }))
  ).json();
  const path = `/sessions/${session.sessionId}`;
  const response = await router.request(
    `${path}/messages/stream`,
    request('POST', { message: '我要办理', formCandidates: [ref] }),
  );
  assert.equal(response.status, 200);
  assert.match(await response.text(), /event: form_ready/);
  const saved = await (await router.request(path)).json();
  assert.ok(saved.session.formReference.revision);
  assert.equal((await router.request(path, request('DELETE'))).status, 409);
  const restored = await (await createRuntimeAgentRouter(f.options).request(`${path}/form`)).json();
  assert.equal(restored.form.values.purpose, '用户更正');
});

test('one click submits once across concurrent routers and restores the recorded response', async () => {
  const f = fixture();
  let dispatches = 0;
  f.options.executeForm = async ({ draft }) => {
    dispatches++;
    assert.equal(draft.values.purpose, '设备维护');
    return { code: 0, data: { id: 'record' } };
  };
  const router = createRuntimeAgentRouter(f.options);
  const session = await (
    await router.request('/sessions', request('POST', { applicationId: 'app' }))
  ).json();
  const path = `/sessions/${session.sessionId}/form`;
  const form = (
    await (
      await router.request(
        path,
        request('POST', { reference: ref, values: { purpose: '设备维护' } }),
      )
    ).json()
  ).form;
  const responses = await Promise.all(
    [router, createRuntimeAgentRouter(f.options)].map((r) =>
      r.request(path + '/submit', request('POST', { revision: form.revision })),
    ),
  );
  assert.ok(responses.some((r) => r.status === 200));
  assert.equal(dispatches, 1);
  const restarted = createRuntimeAgentRouter(f.options);
  assert.equal(
    (await restarted.request(path + '/submit', request('POST', { revision: form.revision })))
      .status,
    200,
  );
  assert.equal(dispatches, 1);
  const restored = await (await restarted.request(path)).json();
  assert.equal(restored.form.execution.status, 'received');
  assert.equal(restored.form.execution.result.data.id, 'record');
});

test('missing parameters, stale revisions and revoked permissions never dispatch', async () => {
  const f = fixture();
  let dispatches = 0;
  f.options.executeForm = async () => {
    dispatches++;
    return { code: 0 };
  };
  const router = createRuntimeAgentRouter(f.options);
  const session = await (
    await router.request('/sessions', request('POST', { applicationId: 'app' }))
  ).json();
  const path = `/sessions/${session.sessionId}/form`;
  const form = (await (await router.request(path, request('POST', { reference: ref }))).json())
    .form;
  assert.equal(
    (await router.request(path + '/submit', request('POST', { revision: form.revision }))).status,
    400,
  );
  assert.equal(
    (await router.request(path + '/submit', request('POST', { revision: 'old' }))).status,
    409,
  );
  f.deny();
  assert.equal(
    (await router.request(path + '/submit', request('POST', { revision: form.revision }))).status,
    403,
  );
  assert.equal(dispatches, 0);
});

test('lost response remains unknown, retains parameters and never automatically retries', async () => {
  const f = fixture();
  let dispatches = 0;
  f.options.executeForm = async () => {
    dispatches++;
    throw Error('connection lost');
  };
  const router = createRuntimeAgentRouter(f.options);
  const session = await (
    await router.request('/sessions', request('POST', { applicationId: 'app' }))
  ).json();
  const path = `/sessions/${session.sessionId}/form`;
  const form = (
    await (
      await router.request(path, request('POST', { reference: ref, values: { purpose: 'keep' } }))
    ).json()
  ).form;
  await router.request(path + '/submit', request('POST', { revision: form.revision }));
  const restarted = createRuntimeAgentRouter(f.options);
  await restarted.request(path + '/submit', request('POST', { revision: form.revision }));
  assert.equal(dispatches, 1);
  f.expire();
  const restored = await (await restarted.request(path)).json();
  assert.equal(restored.form.execution.status, 'unknown');
  assert.equal(restored.form.values.purpose, 'keep');
  assert.equal(
    (
      await restarted.request(
        path,
        request('PUT', { revision: form.revision, values: { purpose: 'new' } }),
      )
    ).status,
    409,
  );
});

test('failure saving the dispatch claim never invokes the API', async () => {
  const f = fixture();
  let dispatches = 0;
  f.options.executeForm = async () => {
    dispatches++;
    return { code: 0 };
  };
  const router = createRuntimeAgentRouter(f.options);
  const session = await (
    await router.request('/sessions', request('POST', { applicationId: 'app' }))
  ).json();
  const path = `/sessions/${session.sessionId}/form`;
  const form = (
    await (
      await router.request(path, request('POST', { reference: ref, values: { purpose: 'keep' } }))
    ).json()
  ).form;
  const original = f.options.conversationStore!;
  f.options.conversationStore = (headers) => ({
    ...original(headers),
    save: async () => {
      throw Error('offline');
    },
  });
  assert.equal(
    (await router.request(path + '/submit', request('POST', { revision: form.revision }))).status,
    503,
  );
  assert.equal(dispatches, 0);
});

test('business errors retain inputs for correction; successful calls allow the next request without a finish step', async () => {
  const f = fixture();
  let calls = 0;
  f.options.executeForm = async () =>
    ++calls === 1
      ? { code: 701, message: '参数不满足业务规则' }
      : { code: 0, data: { id: 'saved' } };
  const router = createRuntimeAgentRouter(f.options);
  const session = await (
    await router.request('/sessions', request('POST', { applicationId: 'app' }))
  ).json();
  const path = `/sessions/${session.sessionId}/form`;
  const first = (
    await (
      await router.request(path, request('POST', { reference: ref, values: { purpose: '原值' } }))
    ).json()
  ).form;
  const rejected = (
    await (
      await router.request(path + '/submit', request('POST', { revision: first.revision }))
    ).json()
  ).form;
  assert.equal(rejected.values.purpose, '原值');
  const corrected = (
    await (
      await router.request(
        path,
        request('PUT', { revision: first.revision, values: { purpose: '修正值' } }),
      )
    ).json()
  ).form;
  assert.equal(corrected.execution, undefined);
  await router.request(path + '/submit', request('POST', { revision: corrected.revision }));
  assert.equal(
    (await router.request(path, request('POST', { reference: ref, values: { purpose: '下一项' } })))
      .status,
    200,
  );
  const saved = await (await router.request(`/sessions/${session.sessionId}`)).json();
  assert.equal(
    saved.messages.filter((message: { content: string }) => message.content.includes('saved'))
      .length,
    1,
  );
  assert.equal(calls, 2);
});

test('a crash after dispatch but before result persistence cannot redispatch on a new router', async () => {
  const f = fixture();
  let calls = 0;
  const original = f.options.conversationStore!;
  f.options.executeForm = async () => {
    calls++;
    f.options.conversationStore = (headers) => ({
      ...original(headers),
      save: async () => {
        throw Error('storage unavailable');
      },
    });
    return { code: 0 };
  };
  const router = createRuntimeAgentRouter(f.options);
  const session = await (
    await router.request('/sessions', request('POST', { applicationId: 'app' }))
  ).json();
  const path = `/sessions/${session.sessionId}/form`;
  const form = (
    await (
      await router.request(path, request('POST', { reference: ref, values: { purpose: 'keep' } }))
    ).json()
  ).form;
  assert.equal(
    (await router.request(path + '/submit', request('POST', { revision: form.revision }))).status,
    503,
  );
  f.options.conversationStore = original;
  f.options.now = () => '2099-01-01T00:00:00Z';
  const restarted = createRuntimeAgentRouter(f.options);
  const response = await restarted.request(
    path + '/submit',
    request('POST', { revision: form.revision }),
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).form.execution.status, 'submitting');
  assert.equal(calls, 1);
});


test('native async receipts survive restart/replay without claiming business completion', async () => {
  for (const code of [0, 701]) {
    const f = fixture();
    const describe = f.options.describeFormTool!;
    f.options.describeFormTool = async (request) => ({ ...(await describe(request)), _meta: { asyncRun: true } });
    let calls = 0;
    f.options.executeForm = async ({ draft }) => {
      assert.equal(draft.execution?.asyncRun, true);
      calls++;
      return { code, message: code === 0 ? 'queued' : 'rejected' };
    };
    const router = createRuntimeAgentRouter(f.options);
    const session = await (await router.request('/sessions', request('POST', { applicationId: 'app' }))).json();
    const path = `/sessions/${session.sessionId}/form`;
    const form = (await (await router.request(path, request('POST', { reference: ref, values: { purpose: 'keep' } }))).json()).form;
    const first = await (await router.request(path + '/submit', request('POST', { revision: form.revision }))).json();
    assert.equal(first.form.execution.asyncRun, true);
    assert.equal(first.form.execution.result.code, code);
    const restarted = createRuntimeAgentRouter(f.options);
    const replay = await (await restarted.request(path + '/submit', request('POST', { revision: form.revision }))).json();
    assert.deepEqual(replay.form.execution, first.form.execution);
    assert.equal(calls, 1);
    const saved = await (await restarted.request(`/sessions/${session.sessionId}`)).json();
    assert.equal(saved.messages.some((m: {content: string}) => m.content.includes('异步请求已受理，业务结果待核实')), code === 0);
  }
});


test('a partial batch receipt is replayed without redispatch; a new explicit subset is a separate call', async () => {
  const f=fixture();
  const describe=f.options.describeFormTool!;
  f.options.describeFormTool=async input=>({...await describe(input),inputSchema:{type:'object',properties:{ids:{type:'array',minItems:1,maxItems:20,uniqueItems:true,items:{type:'string'}}},required:['ids']}});
  const calls: unknown[]=[];
  f.options.executeForm=async ({draft})=>{
    calls.push(draft.values.ids);
    return {code:0,data:{results:[{id:'P1',code:0},{id:'P2',code:701,message:'state changed'}]}};
  };
  const router=createRuntimeAgentRouter(f.options);
  const session=await(await router.request('/sessions',request('POST',{applicationId:'app'}))).json();
  const path=`/sessions/${session.sessionId}/form`;
  const first=(await(await router.request(path,request('POST',{reference:ref,values:{ids:['P1','P2']}}))).json()).form;
  const receipt=await(await router.request(path+'/submit',request('POST',{revision:first.revision}))).json();
  const restarted=createRuntimeAgentRouter(f.options);
  const replay=await(await restarted.request(path+'/submit',request('POST',{revision:first.revision}))).json();
  assert.deepEqual(replay.form.execution,receipt.form.execution);
  assert.deepEqual(calls,[['P1','P2']]);
  const next=(await(await restarted.request(path,request('POST',{reference:ref,values:{ids:['P2']}}))).json()).form;
  assert.equal(next.execution,undefined);
  assert.deepEqual(calls,[['P1','P2']]);
  await restarted.request(path+'/submit',request('POST',{revision:next.revision}));
  assert.deepEqual(calls,[['P1','P2'],['P2']]);
});


test('independent conversations preserve their drafts and only the explicitly submitted item executes across restart', async () => {
  const f = fixture();
  const calls: unknown[] = [];
  f.options.executeForm = async (input) => { calls.push(input); return { code: 0, data: { receipt: 'B' } }; };
  let router = createRuntimeAgentRouter(f.options);
  const a = await (await router.request('/sessions', request('POST', { applicationId: 'app' }))).json();
  const b = await (await router.request('/sessions', request('POST', { applicationId: 'app' }))).json();
  const pathA = `/sessions/${a.sessionId}/form`, pathB = `/sessions/${b.sessionId}/form`;
  const draftA = await (await router.request(pathA, request('POST', { reference: ref, values: {} }))).json();
  const draftB = await (await router.request(pathB, request('POST', { reference: ref, values: { purpose: 'B only' } }))).json();
  assert.equal(draftA.form.parameterStatus, 'needs_input');
  assert.equal(draftB.form.parameterStatus, 'ready');
  const body = { revision: draftB.form.revision };
  assert.equal((await router.request(pathB + '/submit', request('POST', body))).status, 200);
  router = createRuntimeAgentRouter(f.options);
  assert.equal((await router.request(pathB + '/submit', request('POST', body))).status, 200);
  assert.equal(calls.length, 1);
  assert.deepEqual((await (await router.request(pathA)).json()).form, draftA.form);
  const saved = await (await router.request(pathA, request('PUT', { revision: draftA.form.revision, values: { purpose: 'A next' } }))).json();
  assert.equal(saved.form.parameterStatus, 'ready');
  assert.equal(saved.form.formId, draftA.form.formId);
  assert.equal(calls.length, 1);
  assert.equal((await router.request(pathA, request('GET', undefined, 'B'))).status, 404);
  assert.equal((await router.request(pathA + '?applicationId=other')).status, 404);
});
