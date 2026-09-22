import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  RuntimeSelectionResults,
  revalidateSelections,
  selectionInputSchema,
} from '../src/runtimeSelections.ts';
import { createRuntimeAgentRouter, type RuntimeAgentRouterOptions } from '../src/runtimeAgent.ts';
import { parseRuntimePolicy } from '../src/runtimePolicy.ts';
import { RuntimeScopeError } from '../src/runtimeScope.ts';
import { preparePageParameters } from '../src/runtimePageParameters.ts';

const source = {
  optApiId: 'query',
  definitionDigest: 'b'.repeat(64),
  values: { keyword: 'Same name' },
};
const target = { optApiId: 'submit', definitionDigest: 'a'.repeat(64) };
const schema = {
  type: 'object',
  properties: { projectId: { type: 'string' }, note: { type: 'string' } },
  required: ['projectId'],
  additionalProperties: false,
};
const rows = [
  { id: 'P1', name: 'Same name', department: 'North' },
  { id: 'P2', name: 'Same name', department: 'South' },
];
const mapping = {
  field: 'projectId',
  itemsPath: ['rows'],
  valueField: 'id',
  labelFields: ['name', 'department'],
};
function bind(data: unknown = { rows }, contract: unknown = schema) {
  const results = new RuntimeSelectionResults();
  const resultId = results.capture(source, data)!;
  return results.bind([{ ...mapping, resultId }], contract);
}

test('choices come from query data and retain distinct IDs even with identical names', () => {
  const selections = bind();
  assert.deepEqual(selections[0]?.options, [
    { value: 'P1', label: 'Same name / North [P1]' },
    { value: 'P2', label: 'Same name / South [P2]' },
  ]);
  assert.deepEqual(selectionInputSchema(schema, selections).properties.projectId.enum, [
    'P1',
    'P2',
  ]);
  assert.equal((schema.properties.projectId as { enum?: unknown }).enum, undefined);
  assert.throws(() =>
    new RuntimeSelectionResults().bind([{ ...mapping, resultId: 'invented' }], schema),
  );
});

test('empty, excessive, conflicting or type-incompatible choices never become a guessed object', () => {
  for (const data of [
    { rows: [] },
    { rows: new Array(21).fill(rows[0]) },
    { rows: [...rows, { ...rows[0], name: 'Conflict' }] },
    { rows: [{ id: 123, name: 'Wrong ID type', department: 'N' }] },
    { rows: [{ id: 'P1' }] },
  ])
    assert.throws(() => bind(data));
  const results = new RuntimeSelectionResults();
  const resultId = results.capture(source, { rows })!;
  for (const patch of [
    { itemsPath: ['__proto__'] },
    { valueField: 'constructor' },
    { labelFields: ['missing'] },
    { field: 'unknown' },
    { options: [{ value: 'forged', label: 'fake' }] },
  ])
    assert.throws(() => results.bind([{ ...mapping, resultId, ...patch }], schema));
});

test('selection refresh matches stable IDs after reorder and rejects removed or fabricated IDs', async () => {
  const selections = bind();
  let reads = 0;
  await revalidateSelections(selections, { projectId: 'P2' }, schema, async (query) => {
    reads++;
    assert.deepEqual(query, source);
    return { rows: [...rows].reverse() };
  });
  assert.equal(reads, 1);
  await assert.rejects(
    revalidateSelections(selections, { projectId: 'P2' }, schema, async () => ({
      rows: [rows[0]],
    })),
    { status: 409 },
  );
  await assert.rejects(
    revalidateSelections(selections, { projectId: 'forged' }, schema, async () => {
      throw Error('must not query');
    }),
    { status: 409 },
  );
});

const request = (body?: unknown, method = 'POST', user = 'A') => ({
  method,
  headers: { 'content-type': 'application/json', 'test-user': user },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
function fixture() {
  const saved = new Map<string, any>();
  let revision = 0;
  const state = {
    denied: false,
    writeSource: false,
    failSave: false,
    currentRows: rows,
    reads: 0,
    writes: 0,
  };
  const policy = parseRuntimePolicy({ schemaVersion: 2, enabled: true });
  const options: RuntimeAgentRouterOptions = {
    authenticate: async (headers) => ({ userId: headers.get('test-user') || 'A' }),
    authorizeScope: async () => ({ applicationId: 'app', topUnit: 'tenant', policy }),
    conversationStore: (headers) => ({
      list: async () => [],
      load: async (id) => {
        const value = saved.get(id);
        if (!value || value.state.session.userId !== (headers.get('test-user') || 'A'))
          throw new RuntimeScopeError(404);
        return structuredClone(value);
      },
      save: async (id, _app, value, prior) => {
        if (state.failSave) throw new RuntimeScopeError(503);
        assert.equal(saved.get(id)?.revision, prior);
        const next = String(++revision);
        saved.set(id, structuredClone({ revision: next, state: value }));
        return next;
      },
      delete: async (id) => {
        saved.delete(id);
      },
    }),
    describeFormTool: async ({ toolId }) => {
      if (toolId === 'query') {
        if (state.denied) throw new RuntimeScopeError(403);
        return {
          inputSchema: {},
          annotations: { readOnlyHint: !state.writeSource },
          _meta: { execution: { effect: state.writeSource ? 'write' : 'read' } },
        };
      }
      assert.equal(toolId, 'submit');
      return { inputSchema: schema, title: 'Apply' };
    },
    executeForm: async () => {
      state.writes++;
      return { code: 0, data: { ok: true } };
    },
    readSelection: async () => {
      state.reads++;
      if (state.denied) throw new RuntimeScopeError(403);
      return { rows: state.currentRows };
    },
    streamModel: async function* (input) {
      await input.prepareForm!(target, { note: 'Keep this value' }, bind());
      yield 'Choose the project on the card.';
    },
  };
  return { options, state, saved };
}

test('API object choice persists, preserves known values, rechecks the query and submits only once', async () => {
  const f = fixture();
  const router = createRuntimeAgentRouter(f.options);
  const session = await (
    await router.request('/sessions', request({ applicationId: 'app' }))
  ).json();
  const path = `/sessions/${session.sessionId}`;
  const stream = await router.request(
    path + '/messages/stream',
    request({ message: 'Apply', formCandidates: [target] }),
  );
  assert.equal(stream.status, 200);
  assert.match(await stream.text(), /form_ready/);
  const fresh = createRuntimeAgentRouter(f.options);
  const draft = (await (await fresh.request(path + '/form', request(undefined, 'GET'))).json())
    .form;
  assert.equal(draft.values.note, 'Keep this value');
  assert.equal(draft.parameterOptions.projectId[1].value, 'P2');
  assert.equal(f.state.writes, 0);
  assert.equal(
    (
      await fresh.request(
        path + '/form',
        request({ revision: draft.revision, values: { projectId: 'fake' } }, 'PUT'),
      )
    ).status,
    409,
  );
  const edited = (
    await (
      await fresh.request(
        path + '/form',
        request({ revision: draft.revision, values: { ...draft.values, projectId: 'P2' } }, 'PUT'),
      )
    ).json()
  ).form;
  f.state.currentRows = [rows[0]!];
  assert.equal(
    (await fresh.request(path + '/form/submit', request({ revision: edited.revision }))).status,
    409,
  );
  assert.equal(f.state.writes, 0);
  f.state.currentRows = [...rows].reverse();
  assert.equal(
    (await fresh.request(path + '/form/submit', request({ revision: edited.revision }))).status,
    200,
  );
  assert.equal(
    (await fresh.request(path + '/form/submit', request({ revision: edited.revision }))).status,
    200,
  );
  assert.equal(f.state.writes, 1);
  assert.equal((await fresh.request(path + '/form', request(undefined, 'GET', 'B'))).status, 404);
  f.state.writeSource = true;
  assert.equal((await fresh.request(path + '/form', request(undefined, 'GET'))).status, 403);
  f.state.writeSource = false;
  f.state.denied = true;
  assert.equal((await fresh.request(path + '/form', request(undefined, 'GET'))).status, 403);
});

test('page inputs restore with selection bindings and stale or failed saves cannot replace the current revision', async () => {
  const f = fixture();
  const page = {
    source: 'page' as const,
    id: 'detail',
    applicationId: 'app',
    pageId: 'detail',
    title: 'Project',
    navigationId: 'issued-page',
    parameterRevision: 'initial',
    definitionDigest: 'c'.repeat(64),
    params: {},
    parameterValues: {},
    inputSchema: selectionInputSchema(schema, bind()),
    selections: bind(),
  };
  f.options.streamModel = async function* () {
    yield {
      type: 'tool_result',
      toolId: 'page',
      success: true,
      readOnly: true,
      result: { navigation: page },
    };
  };
  f.options.resolveNavigation = async (input) => ({
    ...page,
    ...preparePageParameters(
      {
        paramsSchema: {
          kind: 'object',
          properties: { projectId: { kind: 'string', required: true } },
        },
      },
      input.params,
      input.requireComplete,
    ),
  });
  const router = createRuntimeAgentRouter(f.options);
  const session = await (
    await router.request('/sessions', request({ applicationId: 'app' }))
  ).json();
  const path = `/sessions/${session.sessionId}`;
  await (
    await router.request(
      path + '/messages/stream',
      request({ message: 'Open', navigationCandidates: [{ source: 'page', id: 'detail' }] }),
    )
  ).text();
  const body = {
    reference: { source: 'page', id: 'detail' },
    definitionDigest: page.definitionDigest,
    navigationId: page.navigationId,
    parameterRevision: 'initial',
    params: { projectId: 'P2' },
  };
  let release!: () => void, entered!: () => void;
  const paused = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const resolvePage = f.options.resolveNavigation!;
  let pauseFirst = true;
  f.options.resolveNavigation = async (input) => {
    if (pauseFirst) {
      pauseFirst = false;
      entered();
      await paused;
    }
    return resolvePage(input);
  };
  const pending = router.request(path + '/navigation', request(body, 'PUT'));
  await started;
  const competing = await router.request(
    path + '/navigation',
    request({ ...body, params: { projectId: 'P1' } }, 'PUT'),
  );
  release();
  const result = await pending;
  assert.equal(
    competing.status,
    409,
    'a second save cannot pass the same parameter revision while the first save is validating',
  );
  assert.equal(result.status, 200);
  const saved = await result.json();
  assert.notEqual(saved.parameterRevision, 'initial');
  assert.equal(f.state.reads, 0); // Editing saves data; only opening re-runs the business read.
  const fresh = createRuntimeAgentRouter(f.options);
  // The backing conversation is what a process restart reloads.
  const persisted = f.saved
    .get(session.sessionId)
    .state.messages.flatMap((m: any) => m.navigation ?? [])[0];
  assert.deepEqual(persisted.parameterValues, { projectId: 'P2' });
  assert.deepEqual(persisted.selections, page.selections);
  assert.equal((await fresh.request(path + '/navigation', request(body, 'PUT'))).status, 409);
  assert.equal((await fresh.request(path + '/navigation', request(body))).status, 409);
  const current = { ...body, parameterRevision: saved.parameterRevision };
  assert.equal((await fresh.request(path + '/navigation', request(current))).status, 200);
  assert.equal(
    (await fresh.request(path + '/navigation', request(current, 'PUT', 'B'))).status,
    404,
  );
  assert.equal(
    (
      await fresh.request(
        path + '/navigation',
        request({ ...current, navigationId: 'invented' }, 'PUT'),
      )
    ).status,
    404,
  );
  f.state.failSave = true;
  assert.equal(
    (
      await fresh.request(
        path + '/navigation',
        request({ ...current, params: { projectId: 'P1' } }, 'PUT'),
      )
    ).status,
    503,
  );
  f.state.failSave = false;
  assert.equal((await fresh.request(path + '/navigation', request(current))).status, 200);
  assert.equal(f.state.writes, 0);
});

test('page opening uses persisted selection bindings and rejects replacement query metadata from the browser', async () => {
  const f = fixture();
  const page = {
    source: 'page' as const,
    id: 'detail',
    applicationId: 'app',
    pageId: 'detail',
    title: 'Project',
    definitionDigest: 'c'.repeat(64),
    params: {},
    parameterValues: {},
    inputSchema: selectionInputSchema(schema, bind()),
    selections: bind(),
  };
  f.options.streamModel = async function* () {
    yield {
      type: 'tool_result',
      toolId: 'page',
      success: true,
      readOnly: true,
      result: { navigation: page },
    };
  };
  f.options.resolveNavigation = async (input) => ({
    ...page,
    ...preparePageParameters(
      {
        paramsSchema: {
          kind: 'object',
          properties: { projectId: { kind: 'string', required: true } },
        },
      },
      input.params,
      input.requireComplete,
    ),
  });
  const router = createRuntimeAgentRouter(f.options);
  const session = await (
    await router.request('/sessions', request({ applicationId: 'app' }))
  ).json();
  const path = `/sessions/${session.sessionId}`;
  await (
    await router.request(
      path + '/messages/stream',
      request({ message: 'Open', navigationCandidates: [{ source: 'page', id: 'detail' }] }),
    )
  ).text();
  const body = {
    reference: { source: 'page', id: 'detail' },
    definitionDigest: page.definitionDigest,
    params: { projectId: 'P2' },
    selections: [],
  };
  assert.equal((await router.request(path + '/navigation', request(body))).status, 200);
  f.state.currentRows = [rows[0]!];
  assert.equal((await router.request(path + '/navigation', request(body))).status, 409);
  f.state.currentRows = rows;
  f.state.denied = true;
  assert.equal((await router.request(path + '/navigation', request(body))).status, 403);
  assert.equal(f.state.writes, 0);
});

test('batch object choices constrain each scalar ID, preserve order and revalidate every selected object', async () => {
  const contract = {
    type: 'object',
    properties: {
      projectId: { type: 'array', minItems: 1, maxItems: 2, items: { type: 'string' } },
    },
    required: ['projectId'],
  };
  const selections = bind({ rows }, contract);
  const derived = selectionInputSchema(contract, selections) as any;
  assert.deepEqual(derived.properties.projectId.items.enum, ['P1', 'P2']);
  assert.equal(derived.properties.projectId.enum, undefined);
  assert.equal(derived.properties.projectId.uniqueItems, true);
  await revalidateSelections(selections, { projectId: ['P2', 'P1'] }, contract, async () => ({
    rows: [...rows].reverse(),
  }));
  await assert.rejects(
    revalidateSelections(selections, { projectId: ['P2', 'P1'] }, contract, async () => ({
      rows: [rows[0]],
    })),
    { status: 409 },
  );
  for (const ids of [
    ['P1', 'P1'],
    ['P1', 'fabricated'],
  ]) {
    await assert.rejects(
      revalidateSelections(selections, { projectId: ids }, contract, async () => {
        throw Error('must not query');
      }),
      { status: 409 },
    );
  }
  await assert.rejects(
    revalidateSelections(selections, { projectId: ['P1'] }, contract, async () => {
      throw new RuntimeScopeError(403);
    }),
    { status: 403 },
  );
  assert.throws(() => bind({ rows: [{ ...rows[0], id: 1 }] }, contract));
});

test('nested object selections constrain actual body IDs and revalidate without losing siblings', async () => {
  for (const multiple of [false, true]) {
    const contract = {
      type: 'object',
      properties: {
        body: {
          ...schema,
          properties: {
            ...schema.properties,
            projectId: multiple ? { type: 'array', items: { type: 'string' } } : { type: 'string' },
          },
        },
      },
      required: ['body'],
      additionalProperties: false,
    };
    const results = new RuntimeSelectionResults();
    const resultId = results.capture(source, { rows })!;
    const selections = results.bind([{ ...mapping, field: 'body.projectId', resultId }], contract);
    const derived = selectionInputSchema(contract, selections) as any;
    const field = derived.properties.body.properties.projectId;
    assert.deepEqual((multiple ? field.items : field).enum, ['P1', 'P2']);
    if (multiple) assert.equal(field.uniqueItems, true);
    const values = { body: { note: 'Keep', projectId: multiple ? ['P2', 'P1'] : 'P2' } };
    await revalidateSelections(selections, values, contract, async () => ({ rows }));
    await assert.rejects(
      revalidateSelections(selections, values, contract, async () => ({ rows: [rows[0]] })),
      { status: 409 },
    );
    for (const bad of multiple ? [['P1', 'P1'], ['invented']] : ['invented']) {
      await assert.rejects(
        revalidateSelections(selections, { body: { projectId: bad } }, contract, async () => {
          throw Error('must not read');
        }),
        { status: 409 },
      );
    }
    for (const field of [
      'body.constructor',
      'body.__proto__',
      'body.unknown',
      'body.projectId.0',
      'body..projectId',
    ])
      assert.throws(() => results.bind([{ ...mapping, field, resultId }], contract));
    assert.equal(values.body.note, 'Keep');
  }
});
