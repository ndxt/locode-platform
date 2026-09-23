import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRuntimeAgentRouter, type RuntimeAgentRouterOptions } from '../src/runtimeAgent.ts';
import {
  createLocodeConversationStore,
  type RuntimeConversationState,
} from '../src/runtimeConversation.ts';
import { parseRuntimePolicy, RuntimePolicyError } from '../src/runtimePolicy.ts';
import { RuntimeScopeError } from '../src/runtimeScope.ts';

function fixture() {
  const saved = new Map<string, { state: RuntimeConversationState; revision: string }>();
  let sequence = 0;
  let unavailable = false;
  const options: RuntimeAgentRouterOptions = {
    authenticate: async (headers) => ({ userId: headers.get('test-user') || 'A' }),
    authorizeScope: async ({ applicationId }) => ({
      applicationId: applicationId || 'app',
      topUnit: 'tenant',
      policy: parseRuntimePolicy({ schemaVersion: 2, enabled: true, executionMode: 'read-only' }),
    }),
    streamModel: async function* () {
      yield 'saved answer';
    },
    conversationStore: (headers) => {
      const owner = headers.get('test-user') || 'A';
      return {
        async list(applicationId) {
          return [...saved.values()]
            .filter(
              (item) =>
                item.state.session.applicationId === applicationId &&
                item.state.session.userId === owner,
            )
            .map((item) => ({
              sessionId: item.state.session.id,
              title: item.state.session.title,
              profileId: item.state.session.profileId,
              revision: item.revision,
            }));
        },
        async load(id) {
          const item = saved.get(id);
          if (!item || item.state.session.userId !== owner) throw new RuntimeScopeError(404);
          return structuredClone(item);
        },
        async save(id, _app, state, revision) {
          if (unavailable) throw new RuntimeScopeError(503);
          if (saved.get(id)?.revision !== revision) throw new RuntimePolicyError(409, 'changed');
          const next = String(++sequence);
          saved.set(id, structuredClone({ state, revision: next }));
          return next;
        },
        async delete(id, revision) {
          if (saved.get(id)?.revision !== revision) throw new RuntimePolicyError(409, 'changed');
          saved.delete(id);
        },
      };
    },
  };
  return {
    options,
    saved,
    fail: () => {
      unavailable = true;
    },
  };
}
const post = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

test('analysis streams and survives restart but revoked snapshots are redacted without changing stored history', async () => {
  const { options, saved } = fixture();
  const analysis = {
    id: 'a'.repeat(32), chart: { kind: 'column', category: 'group', value: 'amount' },
    source: { optApiId: 'stats', definitionDigest: 'b'.repeat(64), title: 'Stats', description: '',
      queriedAt: new Date().toISOString(), query: { department: 'private' } },
    columns: [{ field: 'group', label: 'Group', description: '' }, { field: 'amount', label: 'Amount', description: '' }],
    rows: [{ group: 'private', amount: 3 }], context: [{ field: 'unit', label: 'unit', value: 'hours' }],
    returnedRows: 1, displayTruncated: false,
  };
  options.streamModel = async function* () {
    yield { type: 'tool_result', toolId: 'present_analysis', success: true, result: { analysis }, readOnly: true };
    yield 'See the analysis card.';
  };
  options.describeFormTool = async () => ({ annotations: { readOnlyHint: true }, _meta: { execution: { effect: 'read' } } });
  const router = createRuntimeAgentRouter(options);
  const session = await (await router.request('/sessions', post({ applicationId: 'app' }))).json();
  const stream = await (await router.request(`/sessions/${session.sessionId}/messages/stream`, post({ message: 'show chart' }))).text();
  assert.match(stream, /event: analysis/);
  assert.match(stream, /event: message_done/);
  const restored = await (await createRuntimeAgentRouter(options).request(`/sessions/${session.sessionId}`)).json();
  assert.deepEqual(restored.messages[1].analyses[0].rows, analysis.rows);
  options.describeFormTool = async () => { throw new RuntimeScopeError(403); };
  const revoked = await (await createRuntimeAgentRouter(options).request(`/sessions/${session.sessionId}`)).json();
  assert.equal(revoked.messages[1].analyses[0].availability, 'denied');
  assert.deepEqual(revoked.messages[1].analyses[0].rows, []);
  assert.deepEqual(revoked.messages[1].analyses[0].source.query, {});
  assert.deepEqual(saved.get(session.sessionId)!.state.messages[1].analyses![0].rows, analysis.rows);
  assert.equal((await createRuntimeAgentRouter(options).request(`/sessions/${session.sessionId}`, { headers: { 'test-user': 'B' } })).status, 404);
});

test('conversation messages survive a new router and remain owned by the same user', async () => {
  const { options, saved } = fixture();
  const first = createRuntimeAgentRouter(options);
  const session = await (await first.request('/sessions', post({ applicationId: 'app' }))).json();
  assert.match(session.sessionId, /^[a-f0-9]{32}$/);
  const response = await first.request(
    `/sessions/${session.sessionId}/messages/stream`,
    post({ message: 'question' }),
  );
  assert.match(await response.text(), /message_done/);
  const second = createRuntimeAgentRouter(options);
  const restored = await (await second.request(`/sessions/${session.sessionId}`)).json();
  assert.deepEqual(
    restored.messages.map((m: { content: string }) => m.content),
    ['question', 'saved answer'],
  );
  assert.equal(restored.busy, false);
  assert.equal(
    (await second.request(`/sessions/${session.sessionId}`, { headers: { 'test-user': 'B' } }))
      .status,
    404,
  );
  assert.equal(saved.size, 1);
  assert.equal(
    (await second.request(`/sessions/${session.sessionId}`, { method: 'DELETE' })).status,
    200,
  );
  assert.equal(saved.size, 0);
});

test('storage failure stops the model before a user turn can run', async () => {
  const { options, fail } = fixture();
  let calls = 0;
  options.streamModel = async function* () {
    calls++;
    yield 'unexpected';
  };
  const router = createRuntimeAgentRouter(options);
  const session = await (await router.request('/sessions', post({ applicationId: 'app' }))).json();
  fail();
  const response = await router.request(
    `/sessions/${session.sessionId}/messages/stream`,
    post({ message: 'question' }),
  );
  assert.equal(response.status, 503);
  assert.equal(calls, 0);
});

test('a persisted running turn blocks a second Node process', async () => {
  const { options } = fixture();
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  options.streamModel = async function* () {
    await wait;
    yield 'finished';
  };
  const first = createRuntimeAgentRouter(options);
  const session = await (await first.request('/sessions', post({ applicationId: 'app' }))).json();
  const response = await first.request(
    `/sessions/${session.sessionId}/messages/stream`,
    post({ message: 'first' }),
  );
  try {
    const second = createRuntimeAgentRouter(options);
    assert.equal(
      (
        await second.request(
          `/sessions/${session.sessionId}/messages/stream`,
          post({ message: 'overlap' }),
        )
      ).status,
      409,
    );
    assert.equal(
      (await second.request(`/sessions/${session.sessionId}`, { method: 'DELETE' })).status,
      409,
    );
  } finally {
    release();
    await response.text();
  }
});

test('Java storage adapter forwards credentials privately and maps version conflicts', async () => {
  const adapter = createLocodeConversationStore({
    baseUrl: 'https://locode.invalid/apis',
    headers: new Headers({ 'x-auth-token': 'credential' }),
    fetch: async (_url, init) => {
      assert.equal(new Headers(init?.headers).get('x-auth-token'), 'credential');
      assert.equal(init?.cache, 'no-store');
      assert.ok(!String(init?.body).includes('credential'));
      return Response.json({ code: 409, message: 'changed' });
    },
  });
  await assert.rejects(adapter.load('session'), { status: 409 });
});

test('failed final persistence cannot restore an unmarked successful reply', async () => {
  const { options } = fixture();
  const storeFactory = options.conversationStore!;
  let saves = 0;
  options.conversationStore = (headers) => {
    const adapter = storeFactory(headers);
    return {
      ...adapter,
      async save(...args) {
        saves++;
        // Session creation and user turn succeed; final reply fails once.
        if (saves === 3) throw new RuntimeScopeError(503);
        return adapter.save(...args);
      },
    };
  };
  const router = createRuntimeAgentRouter(options);
  const session = await (await router.request('/sessions', post({ applicationId: 'app' }))).json();
  const response = await router.request(
    `/sessions/${session.sessionId}/messages/stream`,
    post({ message: 'question' }),
  );
  const events = await response.text();
  assert.match(events, /event: error/);
  assert.doesNotMatch(events, /event: message_done/);
  const restoredRouter = createRuntimeAgentRouter(options);
  const restored = await (await restoredRouter.request(`/sessions/${session.sessionId}`)).json();
  assert.equal(restored.messages.length, 2);
  assert.match(restored.messages[1].content, /Response interrupted/);
  assert.equal(restored.busy, false);
});

test('long turns stream progress, hold their claim past three minutes and stop at five minutes', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: Date.now() });
  const { options, saved } = fixture();
  let started!: () => void;
  const ready = new Promise<void>((resolve) => { started = resolve; });
  let signal!: AbortSignal;
  options.streamModel = async function* (input) {
    signal = input.signal;
    const aborted = new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => resolve(), { once: true });
    });
    started();
    yield 'partial answer';
    await aborted;
  };
  const router = createRuntimeAgentRouter(options);
  const session = await (await router.request('/sessions', post({ applicationId: 'app' }))).json();
  const response = await router.request(`/sessions/${session.sessionId}/messages/stream`, post({ message: 'question' }));
  const body = response.text();
  await ready;
  // Let the first partial model chunk reach the response before advancing time.
  await Promise.resolve();
  await Promise.resolve();
  t.mock.timers.tick(180_000);
  assert.equal(signal.aborted, false);
  const second = createRuntimeAgentRouter(options);
  assert.equal((await second.request(`/sessions/${session.sessionId}/messages/stream`, post({ message: 'overlap' }))).status, 409);
  assert.equal((await (await second.request(`/sessions/${session.sessionId}`)).json()).busy, true);
  t.mock.timers.tick(119_999);
  assert.equal(signal.aborted, false);
  t.mock.timers.tick(1);
  const events = await body;
  assert.equal(signal.aborted, true);
  assert.match(events, /event: progress/);
  assert.match(events, /event: message_delta/);
  assert.match(events, /partial answer/);
  assert.match(events, /Assistant turn timed out/);
  assert.doesNotMatch(events, /event: message_done/);
  const state = saved.get(session.sessionId)!.state;
  assert.match(state.messages.at(-1)!.content, /partial answer[\s\S]*Response interrupted/);
  assert.doesNotMatch(state.messages.at(-1)!.content, /working|responding/);
  assert.equal(state.session.turnLeaseUntil, undefined);
  // A completed/cancelled response must not retain a heartbeat against its closed stream.
  t.mock.timers.tick(60_000);
});


test('work list projects metadata without loading messages, and does not report an async receipt as completion', async () => {
  const { options } = fixture();
  const previous = options.conversationStore!;
  let loads = 0;
  options.conversationStore = (headers) => ({
    ...previous(headers),
    list: async () => [{ sessionId: 's', title: 'One item', profileId: 'default', revision: 'r',
      work: { form: { executionStatus: 'received', resultCode: 0, asyncRun: true } } }],
    load: async () => { loads++; throw Error('History must not be loaded for the list'); },
  });
  const response = await createRuntimeAgentRouter(options).request('/sessions?applicationId=app&profileId=default');
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.sessions[0].workStatus, 'accepted');
  assert.equal(loads, 0);
});
