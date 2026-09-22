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
  ]) {
    const result = preparePageParameters(metadata, {});
    assert.ok(result.parameterIssue);
    assert.deepEqual(result.params, {});
    assert.throws(() => preparePageParameters(metadata, {}, true));
  }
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

test('empty generated required-string defaults become missing card fields instead of rejecting discovery', () => {
  const metadata = { params: { recordId: '', count: 0, enabled: false }, paramsSchema: {
    recordId: { kind: 'string', required: true }, count: { kind: 'number' }, enabled: { kind: 'boolean' },
  } };
  assert.deepEqual(preparePageParameters(metadata, {}).parameterValues, { count: 0, enabled: false });
  assert.throws(() => preparePageParameters(metadata, {}, true));
  assert.deepEqual(preparePageParameters(metadata, { recordId: 'selected' }, true).params, { recordId: 'selected', count: '0', enabled: 'false' });
});
