import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '@local/claude-code-agent-locode-mcp/browser';
import { createLocodeRuntimeToolRegistry } from '../src/runtimeHost.js';

test('design registry exposes native workflow context reads while keeping both context writes unavailable', () => {
  const service = new LocodeArtifactService({ applicationId: 'app1', moduleId: 'module1' });
  const tools = createLocodeRuntimeToolRegistry({
    chatMode: 'design',
    locodeArtifactService: service,
  }).createTools({ planMode: { enabled: true } } as never);
  for (const suffix of ['read_module_context', 'read_assignment_context']) {
    const tool = tools.find((candidate) => candidate.name === `mcp__locode_flow__${suffix}`);
    assert.ok(tool, suffix);
    assert.deepEqual(tool.effects, { workspace: 'none', external: 'read' });
  }
  for (const suffix of ['update_module_context', 'update_organization_dictionary'])
    assert.equal(
      tools.some((tool) => tool.name === `mcp__locode_flow__${suffix}`),
      false,
      suffix,
    );
});

test('assistant and design registries expose the shared pure approval constructor', async () => {
  const service = new LocodeArtifactService({
    applicationId: 'unused',
    fetchImpl: async () => {
      throw new Error('Pure construction must not read application data');
    },
  });
  for (const chatMode of ['assistant', 'design'] as const) {
    const tool = createLocodeRuntimeToolRegistry({ chatMode, locodeArtifactService: service })
      .createTools({ planMode: { enabled: chatMode === 'design' } } as never)
      .find((tool) => tool.name === 'mcp__locode_flow__build_approval_fragment');
    assert.ok(tool, chatMode);
    assert.deepEqual(tool.effects, { workspace: 'none', external: 'none' });
    const execution = tool.execute({ mode: 'S', nodeCode: 'REVIEW' }, {
      services: { sessionId: 'pure-approval', currentDirectory: '/workspace' },
    } as never);
    let result = await execution.next();
    while (!result.done) result = await execution.next();
    assert.equal(JSON.parse(result.value.content).resultVariable, '_approveResult_REVIEW');
  }
});

test('design mode exposes ontology discovery and diagnostics without enabling business writes', () => {
  const service = new LocodeArtifactService({ applicationId: 'app1', moduleId: 'module1' });
  for (const chatMode of ['design', 'assistant'] as const) {
    const tools = createLocodeRuntimeToolRegistry({
      chatMode,
      locodeArtifactService: service,
    }).createTools({ planMode: { enabled: false } } as never);
    for (const suffix of [
      'schema',
      'scope',
      'summary',
      'full',
      'neighborhood',
      'validate',
      'drift',
      'candidates',
      'transition_draft',
      'approval_draft',
      'query_draft',
    ]) {
      const name = `mcp__locode_ontology__${suffix}`;
      const tool = tools.find((candidate) => candidate.name === name);
      assert.ok(tool, `${chatMode}: ${name}`);
      assert.deepEqual(tool.effects, { workspace: 'none', external: 'read' });
    }
    if (chatMode === 'design') {
      for (const name of [
        'mcp__locode_ontology__publish',
        'mcp__locode_ontology__execute',
        'mcp__locode_dictionary__create',
        'mcp__locode_dictionary__update',
      ]) {
        assert.equal(
          tools.some((tool) => tool.name === name),
          false,
          name,
        );
      }
    }
  }
});

test('embedded candidate discovery preserves server denial without retrying another scope', async () => {
  const paths: string[] = [];
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    moduleId: 'module1',
    baseUrl: 'https://example.test',
    fetchImpl: async (url) => {
      paths.push(new URL(String(url)).pathname);
      return new Response(JSON.stringify({ code: 403, message: 'developer access denied' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  const tool = createLocodeRuntimeToolRegistry({
    chatMode: 'design',
    locodeArtifactService: service,
  })
    .createTools({ planMode: { enabled: false } } as never)
    .find((item) => item.name === 'mcp__locode_ontology__candidates')!;
  const iterator = tool.execute({}, {
    toolUseId: 'denied',
    services: {
      sessionId: 'denied',
      currentDirectory: '',
    },
  } as never);
  let step = await iterator.next();
  while (!step.done) step = await iterator.next();
  assert.equal(step.value.isError, true);
  assert.equal(paths.length, 1);
  assert.ok(paths[0]?.endsWith('/candidates/app1/module1'));
});

test('embedded design tools forward scoped requests and preserve non-executing results', async () => {
  const requests: Array<{ path: string; method: string; body: unknown }> = [];
  const source = { kind: 'table', serviceId: 'db', tableId: 'table' };
  const definition = {
    $schema: 'locode.business-ontology/v1',
    displayName: 'Fixture',
    scope: { topUnit: 'tenant', applicationId: 'app1', moduleId: 'module1' },
    version: { number: 1, baseVersion: 0, state: 'draft' },
    ontologyId: 'model',
    'x-design-review': { status: 'approved', reviewId: 'review', contentHash: 'hash' },
    objects: [
      {
        id: 'record',
        displayName: 'Record',
        key: { properties: ['id'], source },
        properties: [
          {
            id: 'id',
            displayName: 'id',
            type: 'string',
            source: { ...source, kind: 'column', column: 'id' },
          },
          {
            id: 'state',
            displayName: 'state',
            type: 'string',
            source: { ...source, kind: 'column', column: 'state' },
          },
          {
            id: 'owner',
            displayName: 'owner',
            type: 'string',
            source: { ...source, kind: 'column', column: 'owner' },
          },
          {
            id: 'createdAt',
            displayName: 'createdAt',
            type: 'string',
            source: { ...source, kind: 'column', column: 'created_at' },
          },
        ],
      },
    ],
    lifecycles: [
      {
        id: 'lifecycle',
        object: 'record',
        stateProperty: 'state',
        states: ['pending', 'done'],
        transitions: [{ id: 'finish', action: 'finish', from: ['pending'], to: 'done' }],
      },
    ],
    actions: [
      {
        id: 'finish',
        displayName: 'Finish',
        target: 'record',
        kind: 'command',
        effects: [{ kind: 'state', property: 'state', to: 'done' }],
      },
    ],
  };
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    moduleId: 'module1',
    baseUrl: 'https://example.test',
    apiPrefix: '/apis',
    fetchImpl: async (url, init) => {
      const path = new URL(String(url)).pathname;
      requests.push({
        path,
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      const data = path.includes('/generation-context/')
        ? {
            kind: 'ontology-design-generation-context',
            runnable: false,
            scope: { applicationId: 'app1', moduleId: 'module1', topUnit: 'tenant' },
            sourceDocuments: { '': definition },
            definition,
            contentHash: 'hash',
            draftRevisions: { '': 1 },
          }
        : { candidates: [], total: 0, hasMore: false };
      return new Response(JSON.stringify({ code: 0, data }), {
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  const tools = createLocodeRuntimeToolRegistry({
    chatMode: 'design',
    locodeArtifactService: service,
  }).createTools({ planMode: { enabled: false } } as never);
  const run = async <T>(suffix: string, input: unknown): Promise<T> => {
    const tool = tools.find((item) => item.name === `mcp__locode_ontology__${suffix}`)!;
    const iterator = tool.execute(input, {
      toolUseId: 'embedded-test',
      services: {
        sessionId: 'embedded-test',
        currentDirectory: '',
        permissionChannel: {
          // eslint-disable-next-line require-yield -- Adapter requires an AsyncGenerator; this assertion only throws.
          async *request() {
            throw new Error('These tools must not request write approval');
          },
        },
      },
    } as never);
    let step = await iterator.next();
    while (!step.done) step = await iterator.next();
    assert.equal(step.value.isError, undefined);
    return step.value.data as T;
  };
  assert.equal((await run<{ total: number }>('candidates', {})).total, 0);
  assert.equal(requests[0]?.path, '/apis/app/ontology/candidates/app1/module1');
  const draft = await run<
    Awaited<ReturnType<LocodeArtifactService['generateOntologyTransition']>>
  >('transition_draft', {
    moduleId: 'module1',
    lifecycleId: 'lifecycle',
    transitionId: 'finish',
    binding: { serviceId: source.serviceId, tableId: source.tableId, tableName: 'test_record' },
    storedKeyExpression: '${loaded.id}',
  });
  assert.equal(draft.runnable, false);
  assert.equal(draft.designContentHash, 'hash');
  assert.equal(Object.hasOwn(draft, 'designReviewId'), false);
  assert.equal(draft.config.runParams.targetState, 'done');
  assert.equal(requests.length, 3);
  assert.deepEqual(
    requests.map((item) => item.method),
    ['GET', 'GET', 'GET'],
  );
  const query = await run<
    Extract<
      Awaited<ReturnType<LocodeArtifactService['generateOntologyQuery']>>,
      { kind: 'sql-query' }
    >
  >('query_draft', {
    moduleId: 'module1',
    options: {
      objectId: 'record',
      binding: { serviceId: source.serviceId, tableId: source.tableId, tableName: 'test_record' },
      properties: ['id', 'state'],
      ownerProperty: 'owner',
      timeProperty: 'createdAt',
      pageSize: 20,
    },
  });
  assert.equal(query.runnable, false);
  assert.equal(query.designContentHash, 'hash');
  assert.equal(Object.hasOwn(query, 'designReviewId'), false);
  assert.equal(query.config.queryParams.queryOwner.value, '__session_user.userCode');
  assert.deepEqual(
    requests.slice(3).map((item) => item.path),
    [
      '/apis/app/ontology/draft/generation-context/app1/module1',
      '/apis/app/ontology/draft/generation-context/app1/module1',
    ],
  );
});
