import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRuntimeAgentRouter } from '../src/runtimeAgent.ts';
import type { RuntimeConversationState } from '../src/runtimeConversation.ts';
import { resolveRuntimeNavigation } from '../src/runtimeNavigation.ts';
import { bindPageGateways } from '../src/runtimePageActions.ts';
import { parseRuntimePolicy, RuntimePolicyError } from '../src/runtimePolicy.ts';
import { RuntimeScopeError } from '../src/runtimeScope.ts';
import { executeRuntimePageQuery, prepareRuntimeAgentTools } from '../src/server.ts';

const pageDigest = '1'.repeat(64);
const sourceDigest = '2'.repeat(64);
const bindingId = 'mounted';
const scope = { applicationId: 'app', topUnit: 'tenant', policy: parseRuntimePolicy({}) };

async function fixture() {
  const records = new Map<string, { revision: string; state: RuntimeConversationState }>();
  const reads: string[] = [];
  let actionMode: 'open' | 'current' | undefined;
  const settings = {
    userId: 'reader',
    revoked: false,
    republishedOnDispatch: false,
    discover: false,
    ambiguous: false,
    incompleteEnvelope: false,
    failChart: false,
    conflictingSave: false,
    additionalProposals: [] as Array<Record<string, string | boolean>>,
    amount: { total: 0, privateColumn: 'never in IM' } as Record<string, unknown>,
    wait: undefined as Promise<void> | undefined,
    dispatched: undefined as (() => void) | undefined,
  };
  const baseUrl = 'https://locode.invalid';
  const fetcher: typeof fetch = async (raw, init) => {
    const url = new URL(String(raw));
    const path = url.pathname;
    let data;
    if (path === '/app/info/app') data = { applicationId: 'app', topUnit: 'tenant' };
    else if (path === '/dde/meta/mcp-tools') data = { tools: [{}] };
    else if (path.startsWith('/dde/meta/mcp-tools/')) {
      if (settings.revoked) return new Response(null, { status: 403 });
      data = {
        annotations: { readOnlyHint: true },
        _meta: {
          applicationId: 'app',
          optApiId: path.split('/').at(-1),
          definitionDigest: sourceDigest,
          httpMethod: 'GET',
          execution: { effect: 'read' },
          inputBindings: { q: { in: 'query' }, enabled: { in: 'query' } },
        },
        inputSchema: {
          type: 'object',
          properties: { q: { type: 'string' }, enabled: { type: 'boolean' } },
          required: ['q'],
        },
        outputSchema: { type: 'object', properties: { total: { type: 'number' } } },
      };
    } else if (path === '/page/meta/entries') {
      const result = {
        applicationId: 'app',
        topUnit: 'tenant',
        pageId: 'report',
        definitionDigest: pageDigest,
        title: 'Report',
      };
      data = {
        applicationId: 'app',
        topUnit: 'tenant',
        hasMore: false,
        entries: settings.ambiguous ? [result, { ...result, pageId: 'another' }] : [result],
      };
    } else if (path === '/page/meta/entries/report') {
      data = {
        pageId: 'report',
        applicationId: 'app',
        topUnit: 'tenant',
        title: 'Report',
        definitionDigest: pageDigest,
        paramsSchema: { filter: { kind: 'string', required: true }, enabled: { kind: 'boolean' } },
        assistantActions: {
          refresh: {
            label: 'Search',
            effect: 'query',
            inputs: ['filter', 'enabled'],
            gateways: ['metric', 'chart'].map((gatewayFileId) => ({
              gatewayFileId,
              bindings: { q: 'filter', enabled: 'enabled' },
            })),
            result: { apiId: 'metric', path: ['total'], label: 'Metric', unit: 'units' },
          },
        },
      };
    } else if (path.startsWith('/dde/run/')) {
      assert.equal(init?.method, 'GET');
      assert.equal(new Headers(init?.headers).get('X-Locode-Application-Id'), 'app');
      assert.equal(new Headers(init?.headers).get('x-auth-token'), 'test-session');
      assert.equal(new Headers(init?.headers).get('X-Locode-Reference-Kind'), 'resource');
      assert.equal(new Headers(init?.headers).get('X-Locode-Expected-Api-Digest'), sourceDigest);
      if (settings.republishedOnDispatch) return Response.json({ code: 409 });
      assert.equal(url.searchParams.get('q'), 'chosen');
      reads.push(url.pathname + url.search);
      settings.dispatched?.();
      await settings.wait;
      if (path === '/dde/run/chart' && settings.failChart) return Response.json({ code: 701 });
      data = path === '/dde/run/metric' ? settings.amount : ['chart row'];
      if (settings.incompleteEnvelope) return Response.json({ code: 0, data, hasMore: true });
    } else throw new Error('Unexpected path: ' + path);
    return Response.json({ code: 0, data });
  };
  const transport = { baseUrl, fetch: fetcher };
  const business = { locodeApiBaseUrl: baseUrl, fetcher };
  let version = 0;
  const router = createRuntimeAgentRouter({
    authenticate: async () => ({ userId: settings.userId }),
    authorizeScope: async () => scope,
    resolveNavigation: (input) => resolveRuntimeNavigation(input, transport),
    bindPageAction: (action, scope, digest, headers, expected) =>
      bindPageGateways(action, scope, digest, headers, transport, expected),
    executePageQuery: (input) => executeRuntimePageQuery(input, business),
    conversationStore: () => ({
      async list() {
        return [];
      },
      async load(id) {
        const record = records.get(id);
        if (!record) throw new RuntimeScopeError(404);
        return structuredClone(record);
      },
      async save(id, _app, state, revision) {
        if (settings.conflictingSave || records.get(id)?.revision !== revision)
          throw new RuntimePolicyError(409, 'Concurrent conversation change.');
        const next = String(++version);
        records.set(id, { revision: next, state: structuredClone(state) });
        return next;
      },
      async delete(id) {
        records.delete(id);
      },
    }),
    streamModel: async function* (input) {
      const prepared = await prepareRuntimeAgentTools(input, business);
      if (settings.discover) {
        const search = prepared.tools.find((tool) => tool.discovery === 'search')!;
        await prepared.execute({
          tool: search,
          input: { source: 'page', keyword: 'Report' },
          session: input.session,
        });
        const load = prepared.tools.find((tool) => tool.discovery === 'load')!;
        await prepared.execute({
          tool: load,
          input: { source: 'page', id: 'report' },
          session: input.session,
        });
      }
      const tool = prepared.tools.find((tool) => tool.navigation);
      assert.ok(tool);
      const result = await prepared.execute({
        tool,
        input: {
          actionId: 'refresh',
          ...(actionMode ? { actionMode } : {}),
          values: { filter: 'chosen', ...(settings.discover ? { enabled: false } : {}) },
          ...(settings.discover ? { runUniqueQuery: true } : {}),
        },
        session: input.session,
      });
      yield { type: 'tool_result', success: true, toolId: tool.id, result };
      for (const values of settings.additionalProposals) {
        const result = await prepared.execute({
          tool,
          input: { actionId: 'refresh', actionMode, values },
          session: input.session,
        });
        yield { type: 'tool_result', success: true, toolId: tool.id, result };
      }
    },
  });
  const post = (path: string, body: unknown) =>
    router.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-auth-token': 'test-session' },
      body: JSON.stringify(body),
    });
  const session = (await (await post('/sessions', { applicationId: 'app' })).json()).sessionId;
  const path = '/sessions/' + session;
  async function ask(mode: 'current' | 'open' | undefined, mounted = mode === 'current') {
    actionMode = mode;
    const response = await post(path + '/messages/stream', {
      message: 'Query the report',
      supportsPageActions: true,
      ...(mounted
        ? { activePage: { pageId: 'report', bindingId, definitionDigest: pageDigest } }
        : settings.discover
          ? {}
          : { navigationCandidates: [{ source: 'page', id: 'report' }] }),
    });
    assert.match(await response.text(), /event: message_done/);
    const target = records.get(session)!.state.messages.at(-1)!.navigation![0]!;
    const command = (operation: string, payload: object) =>
      post(path + '/page-actions/' + target.navigationId + '/' + operation, {
        bindingId,
        ...payload,
      });
    return { target, command };
  }
  return { ask, settings, reads, session, records, router };
}

test('current and newly opened reports render the authenticated GET once and deliver a zero only to the initiating turn', async () => {
  for (const mode of ['current', 'open'] as const) {
    const { ask, settings, reads, session, records, router } = await fixture();
    const { command, target } = await ask(mode);
    assert.equal(target.pageAction?.mode, mode);
    assert.equal((await command('resolve', {})).status, 200);
    const values = mode === 'current' ? { filter: 'chosen', enabled: false } : { filter: 'chosen' };
    if (mode === 'open')
      assert.equal(
        (await command('query', { gatewayFileId: 'metric', values: { ...values, enabled: false } }))
          .status,
        409,
      );
    const first = await command('query', { gatewayFileId: 'metric', values });
    assert.equal(first.status, 200);
    const result = await first.json();
    assert.deepEqual(result.data, settings.amount);
    assert.match(result.answer, /Metric：0 units/);
    assert.ok(!result.answer.includes('privateColumn'));
    assert.equal((await command('query', { gatewayFileId: 'metric', values })).status, 409);
    assert.equal((await command('query', { gatewayFileId: 'chart', values })).status, 200);
    const completed = await (
      await command('complete', { status: 'success', amount: 854102 })
    ).json();
    assert.equal(completed.status, 'success');
    assert.equal(completed.displayAnswer, true);
    const receipt = records.get(session)!.state.messages.at(-1)!.navigation![0]!.pageAction
      ?.receipt;
    assert.equal(receipt?.sourceApiId, 'metric');
    assert.equal(receipt?.status, 'success');
    assert.equal(
      (await (await command('complete', { status: 'success' })).json()).displayAnswer,
      false,
    );
    const restored = await (await router.request('/sessions/' + session)).text();
    assert.ok(restored.includes('"sourceApiId":"metric"'));
    assert.ok(
      !restored.includes('854102') &&
        !restored.includes('privateColumn') &&
        !restored.includes('Metric：0'),
    );
    assert.equal(reads.length, 2);
    if (mode === 'current') assert.ok(reads.every((read) => read.includes('enabled=false')));
  }
});

test('equal proposals reuse the first card, while different explicit filters remain available', async () => {
  for (const mode of ['open', 'current'] as const) {
    const { ask, settings, records, session, reads } = await fixture();
    settings.additionalProposals = [
      { filter: 'chosen' },
      { filter: 'chosen', enabled: false },
      { enabled: false, filter: 'chosen' },
      { filter: 'other' },
      ...(mode === 'current' ? [{ enabled: true }] : []),
    ];
    const { target } = await ask(mode);
    const cards = records.get(session)!.state.messages.at(-1)!.navigation!;
    const expected = [
      { filter: 'chosen' }, { filter: 'chosen', enabled: false }, { filter: 'other' },
      ...(mode === 'current' ? [{ enabled: true }] : []),
    ];
    assert.deepEqual(cards.map(card => card.pageAction!.values), expected);
    assert.equal(target.navigationId, cards[0]!.navigationId);
    assert.equal(new Set(cards.map(card => card.navigationId)).size, expected.length);
    assert.ok(cards.every(card => card.pageAction?.bindingId === (mode === 'current' ? bindingId : undefined)));
    assert.deepEqual(reads, []);
  }
});

test('partial, null and incomplete pages have independent source receipts without invented output', async () => {
  for (const row of [{ total: null }, { total: 77, hasMore: true }, { total: 'bad' }, {}]) {
    const { ask, settings } = await fixture();
    settings.amount = row;
    settings.failChart = true;
    const { command } = await ask('current');
    await command('resolve', {});
    const values = { filter: 'chosen' };
    const result = await (await command('query', { gatewayFileId: 'metric', values })).json();
    if (row.total === null) assert.match(result.answer, /没有返回值/);
    else assert.equal(result.answer, undefined);
    assert.equal((await command('query', { gatewayFileId: 'chart', values })).status, 503);
    const completion = await (await command('complete', { status: 'success' })).json();
    assert.equal(completion.status, 'partial');
    assert.equal(completion.displayAnswer, row.total === null);
  }
});

test('edited conditions, account switch, simultaneous replay, revoked source and a changed IM revision cannot deliver a stale result', async () => {
  const { ask, settings, reads, records, session } = await fixture();
  const { command } = await ask('current');
  await command('resolve', {});
  assert.equal(
    (await command('query', { gatewayFileId: 'metric', values: { filter: 'different' } })).status,
    409,
  );
  settings.userId = 'other';
  assert.equal(
    (await command('query', { gatewayFileId: 'metric', values: { filter: 'chosen' } })).status,
    404,
  );
  settings.userId = 'reader';
  const firstDispatched = Promise.withResolvers<void>();
  const unblock = Promise.withResolvers<void>();
  settings.wait = unblock.promise;
  settings.dispatched = firstDispatched.resolve;
  const first = command('query', { gatewayFileId: 'metric', values: { filter: 'chosen' } });
  await firstDispatched.promise;
  assert.equal(
    (await command('query', { gatewayFileId: 'metric', values: { filter: 'chosen' } })).status,
    409,
  );
  unblock.resolve();
  assert.equal((await first).status, 200);
  settings.revoked = true;
  assert.equal((await command('complete', { status: 'success' })).status, 403);
  settings.revoked = false;
  settings.conflictingSave = true;
  assert.equal((await command('complete', { status: 'success' })).status, 409);
  assert.equal(
    records.get(session)!.state.messages.at(-1)!.navigation![0]!.pageAction?.receipt,
    undefined,
  );
  settings.conflictingSave = false;
  records.get(session)!.revision = 'external-change';
  assert.equal((await command('complete', { status: 'success' })).status, 409);
  assert.equal(reads.length, 1);
});

test('a goal without initial candidates loads the formal page; automatic opening requires one matching output', async () => {
  const { ask, settings, reads } = await fixture();
  settings.discover = true;
  const single = await ask('open');
  assert.equal(single.target.pageAction?.autoOpen, true);
  assert.equal(single.target.pageAction?.mode, 'open');
  settings.ambiguous = true;
  const ambiguous = await ask('open');
  assert.equal(ambiguous.target.pageAction?.autoOpen, undefined);
  assert.equal((await single.command('resolve', {})).status, 409);
  assert.equal(reads.length, 0);
});

test('independent questions use only their own filters when discovery matches the displayed page', async () => {
  for (const mode of ['open', undefined] as const) {
    const { ask, settings, reads } = await fixture();
    settings.discover = true;
    const { command, target } = await ask(mode, true);
    assert.equal(target.pageAction?.mode, 'open');
    assert.equal(target.pageAction?.bindingId, undefined);
    assert.equal(target.pageAction?.autoOpen, true);
    assert.equal((await command('resolve', {})).status, 200);
    const query = (enabled: boolean) =>
      command('query', {
        gatewayFileId: 'metric',
        values: { filter: 'chosen', enabled },
      });
    assert.equal((await query(true)).status, 409);
    assert.equal(reads.length, 0);
    assert.equal((await query(false)).status, 200);
    assert.equal(reads.length, 1);
  }
});

test('pagination in the response envelope suppresses the live answer and preserves the page data', async () => {
  const { ask, settings } = await fixture();
  settings.incompleteEnvelope = true;
  const { command } = await ask('current');
  await command('resolve', {});
  const result = await (
    await command('query', { gatewayFileId: 'metric', values: { filter: 'chosen' } })
  ).json();
  assert.deepEqual(result, { data: settings.amount });
  assert.equal(
    (await (await command('complete', { status: 'partial' })).json()).displayAnswer,
    false,
  );
});

test('a republish between admission and the Java GET retains conflict status and withholds an answer', async () => {
  const { settings, ask, reads } = await fixture();
  const { command } = await ask('current');
  await command('resolve', {});
  settings.republishedOnDispatch = true;
  const denied = await command('query', { gatewayFileId: 'metric', values: { filter: 'chosen' } });
  assert.equal(denied.status, 409);
  assert.equal(
    (await (await command('complete', { status: 'success' })).json()).displayAnswer,
    false,
  );
  assert.equal(reads.length, 0);
});
