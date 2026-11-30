import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveRuntimeNavigation } from '../src/runtimeNavigation.ts';
import { preparePageParameters } from '../src/runtimePageParameters.ts';

const scope = { applicationId: 'app', topUnit: 'tenant' };
const schema = {
  kind: 'object',
  properties: {
    projectId: { kind: 'string', description: 'Project ID', required: true },
    view: { kind: 'string', enum: ['summary', 'full'] },
  },
};

test('published page discovery is independent of menus and revalidates publication before opening', async () => {
  let digest = 'a'.repeat(64);
  let application = 'app';
  const options = {
    baseUrl: 'https://local.invalid',
    fetch: (async (url: unknown) => {
      const path = new URL(String(url));
      assert.equal(path.pathname, '/page/meta/entries/project-details');
      assert.equal(path.searchParams.get('applicationId'), 'app');
      return Response.json({
        code: 0,
        data: {
          pageId: 'project-details',
          applicationId: application,
          topUnit: 'tenant',
          title: 'Project details',
          definitionDigest: digest,
          paramsSchema: schema,
          params: { view: 'summary' },
        },
      });
    }) as typeof fetch,
  };
  const input = {
    reference: { source: 'page' as const, id: 'project-details' },
    scope,
    userId: 'A',
    headers: new Headers(),
  };
  const proposed = await resolveRuntimeNavigation(input, options);
  assert.deepEqual(proposed.parameterValues, { view: 'summary' });
  await assert.rejects(
    resolveRuntimeNavigation({ ...input, expectedDigest: digest, requireComplete: true }, options),
    { status: 409 },
  );
  const opened = await resolveRuntimeNavigation(
    { ...input, expectedDigest: digest, requireComplete: true, params: { projectId: 'P123' } },
    options,
  );
  assert.deepEqual(opened.params, { projectId: 'P123', view: 'summary' });
  digest = 'b'.repeat(64);
  await assert.rejects(
    resolveRuntimeNavigation({ ...input, expectedDigest: proposed.definitionDigest }, options),
    { status: 409 },
  );
  application = 'other';
  await assert.rejects(resolveRuntimeNavigation(input, options), { status: 403 });
});

test('page parameters accept only declared scalar values and never inject router or task identity', () => {
  assert.deepEqual(
    preparePageParameters(
      { paramsSchema: schema.properties },
      { projectId: 'P', view: 'full' },
      true,
    ).params,
    { projectId: 'P', view: 'full' },
  );
  for (const values of [
    { projectId: 123 },
    { projectId: 'P', view: 'made-up' },
    { projectId: 'P', token: 'bad' },
    { flowInstId: 'forged' },
  ])
    assert.throws(() => preparePageParameters({ paramsSchema: schema }, values, true));
  assert.deepEqual(preparePageParameters({}, {}, true).params, {});
  assert.deepEqual(
    preparePageParameters(
      {
        paramsSchema: {
          kind: 'object',
          properties: { page: { kind: 'number' }, enabled: { kind: 'boolean' } },
        },
      },
      { page: 2, enabled: false },
      true,
    ).params,
    { page: '2', enabled: 'false' },
  );
});

test('unresolved type references, untyped objects and missing parameter contracts are diagnosed without guessing', () => {
  for (const metadata of [
    { params: { projectId: 'P' } },
    { paramsSchema: { kind: 'object', typeRef: { kind: 'custom', id: 'unknown' } } },
    { paramsSchema: { kind: 'object', properties: { filter: { kind: 'object' } } } },
    { paramsSchema: { kind: 'object', properties: { token: { kind: 'string' } } } },
    { paramsSchema: { accessToken: { kind: 'string' } } },
  ]) {
    const result = preparePageParameters(metadata, {});
    assert.ok(result.parameterIssue);
    assert.deepEqual(result.params, {});
    assert.throws(() => preparePageParameters(metadata, {}, true));
  }
});

test('business view values can select a page view without switching the host presentation', () => {
  const metadata = { paramsSchema: { view: { kind: 'string', enum: ['summary', 'standalone'] } } };
  assert.deepEqual(preparePageParameters(metadata, {}).params, {});
  assert.deepEqual(preparePageParameters(metadata, { view: 'summary' }, true).params, {
    view: 'summary',
  });
  assert.throws(() => preparePageParameters(metadata, { view: 'standalone' }), { status: 409 });
  const invalidDefault = { ...metadata, params: { view: 'standalone' } };
  assert.ok(preparePageParameters(invalidDefault, undefined).parameterIssue);
  assert.throws(() => preparePageParameters(invalidDefault, {}, true), { status: 409 });
  assert.deepEqual(preparePageParameters(invalidDefault, { view: 'summary' }, true).params, {
    view: 'summary',
  });
  const nullable = { paramsSchema: { view: { kind: 'string', nullable: true } } };
  assert.deepEqual(preparePageParameters(nullable, { view: 'standalone' }, true).params, {
    view: '"standalone"',
  });
});

test('declared nested parameters serialize without losing falsy values or nullable strings', () => {
  const metadata = {
    paramsSchema: {
      filter: {
        kind: 'object',
        required: true,
        properties: { ids: { kind: 'array', items: { kind: 'number' }, required: true } },
      },
      label: { kind: 'string', nullable: true },
      enabled: { kind: 'boolean' },
    },
  };
  const values = { filter: { ids: [0, 2] }, label: 'null', enabled: false };
  const target = preparePageParameters(metadata, values, true);
  assert.deepEqual(target.parameterValues, values);
  assert.deepEqual(target.params, { filter: '{"ids":[0,2]}', label: '"null"', enabled: 'false' });
  assert.throws(() => preparePageParameters(metadata, { filter: { ids: ['invalid'] } }, true));
});

test('published static choices carry labels and aliases while navigation accepts only stable values', () => {
  const options = [
    { value: 'C', label: 'Compact layout', aliases: ['condensed'] },
    { value: 'F', label: 'Full layout' },
  ];
  const metadata = {
    paramsSchema: { layout: { kind: 'string', enum: ['C', 'F'], enumOptions: options } },
  };
  const prepared = preparePageParameters(metadata, { layout: 'C' }, true);
  assert.deepEqual(prepared.parameterOptions, { layout: options });
  assert.deepEqual(prepared.parameterValues, { layout: 'C' });
  assert.deepEqual(prepared.params, { layout: 'C' });
  for (const layout of ['Compact layout', 'condensed', 'X']) {
    assert.throws(() => preparePageParameters(metadata, { layout }, true), { status: 409 });
  }
});

test('unresolved or inconsistent static choices cannot become unrestricted navigation parameters', () => {
  for (const field of [
    { kind: 'string', enumFromState: 'layouts' },
    { kind: 'string', enumOptions: [{ value: 'C', label: 'Compact layout' }] },
    { kind: 'string', enum: ['C'], enumOptions: [{ value: 'X', label: 'Compact layout' }] },
  ]) {
    const metadata = { paramsSchema: { layout: field } };
    const candidate = preparePageParameters(metadata, {});
    assert.ok(candidate.parameterIssue);
    assert.deepEqual(candidate.params, {});
    assert.throws(() => preparePageParameters(metadata, { layout: 'X' }), { status: 409 });
    assert.throws(() => preparePageParameters(metadata, {}, true), { status: 409 });
  }
});

test('empty generated required-string defaults become missing card fields instead of rejecting discovery', () => {
  const metadata = {
    params: { recordId: '', count: 0, enabled: false },
    paramsSchema: {
      recordId: { kind: 'string', required: true },
      count: { kind: 'number' },
      enabled: { kind: 'boolean' },
    },
  };
  assert.deepEqual(preparePageParameters(metadata, {}).parameterValues, {
    count: 0,
    enabled: false,
  });
  assert.throws(() => preparePageParameters(metadata, {}, true));
  assert.deepEqual(preparePageParameters(metadata, { recordId: 'selected' }, true).params, {
    recordId: 'selected',
    count: '0',
    enabled: 'false',
  });
});

test('only published projections admit bounded query mappings and pin authorized synchronous GET sources', async () => {
  const { publishedPageActions, bindPageGateways, pageQueryValues } =
    await import('../src/runtimePageActions.ts');
  const { parseRuntimePolicy } = await import('../src/runtimePolicy.ts');
  const action = {
    label: 'Search records',
    effect: 'query',
    inputs: ['filter'],
    gateways: [{ gatewayFileId: 'source', bindings: { q: 'filter' } }],
  };
  assert.deepEqual(publishedPageActions({ search: action }), { search: action });
  for (const gateways of [
    [],
    [...action.gateways, ...action.gateways],
    [{ gatewayFileId: 'source', bindings: { q: 'unpublished' } }],
  ])
    assert.deepEqual(publishedPageActions({ search: { ...action, gateways } }), {});
  const policy = parseRuntimePolicy({});
  const current = {
    applicationId: 'app',
    optApiId: 'source',
    definitionDigest: 'a'.repeat(64),
    httpMethod: 'GET',
    execution: { effect: 'read' },
    inputBindings: { q: { in: 'query', name: 'q' } },
    asyncRun: false,
  };
  const opts = {
    baseUrl: 'https://host.test',
    fetch: (async (raw: string | URL | Request) => {
      const path = new URL(String(raw)).pathname;
      assert.notEqual(path, '/dde/run/source');
      return Response.json({
        code: 0,
        data:
          path === '/app/info/app'
            ? { applicationId: 'app', topUnit: 'tenant' }
            : path === '/dde/meta/mcp-tools'
              ? { tools: [{}] }
              : { _meta: current, annotations: { readOnlyHint: true } },
      });
    }) as typeof fetch,
  };
  const declared = publishedPageActions({ search: action }).search!;
  const bind = (expected?: Awaited<ReturnType<typeof bindPageGateways>>) =>
    bindPageGateways(declared, scope, policy.digest, new Headers(), opts, expected);
  const pinned = await bind();
  assert.deepEqual(pageQueryValues(pinned[0]!, { filter: false, irrelevant: 'other' }), {
    q: false,
  });
  current.definitionDigest = 'b'.repeat(64);
  await assert.rejects(bind(pinned), { status: 409 });
  current.execution.effect = 'write';
  await assert.rejects(bind(), { status: 403 });
  current.execution.effect = 'read';
  current.asyncRun = true;
  await assert.rejects(bind(), { status: 403 });
  current.asyncRun = false;
  current.httpMethod = 'POST';
  await assert.rejects(bind(), { status: 403 });
  current.httpMethod = 'GET';
  current.inputBindings.q.in = 'body';
  await assert.rejects(bind(), { status: 409 });
});
