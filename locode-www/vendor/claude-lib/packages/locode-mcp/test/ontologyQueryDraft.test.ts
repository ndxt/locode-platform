import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGateway } from '@shenbi/schema';
import { generateOntologyQueryDraft } from '../src/ontologyQueryDraft.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { validateLocodeToolInput } from '../src/toolInputValidation.js';
import {
  LOCODE_ONTOLOGY_QUERY_DRAFT_TOOL_NAME as QUERY,
  resolveLocodeToolWireName,
} from '../src/toolDefinitions.js';

type ReviewedQueryDraft = Awaited<ReturnType<LocodeArtifactService['generateOntologyQuery']>>;

const source = { kind: 'table', serviceId: 'db', tableId: 'expense-table' };
function model() {
  return {
    ...{
      $schema: 'locode.business-ontology/v1',
      displayName: 'Fixture',
      scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'm' },
      version: { number: 1, baseVersion: 0, state: 'draft' },
    },
    ontologyId: 'expense',
    objects: [
      {
        id: 'expense',
        displayName: 'Expense',
        key: { properties: ['id'], source },
        properties: ['id', 'owner', 'createdAt', 'amount', 'privateNote'].map((id) => ({
          id,
          displayName: id,
          type: 'string',
          source: { ...source, kind: 'column', column: id === 'createdAt' ? 'created_at' : id },
        })),
      },
    ],
  };
}
const options = {
  objectId: 'expense',
  binding: { serviceId: source.serviceId, tableId: source.tableId, tableName: 'expense_record' },
  properties: ['id', 'amount'],
  ownerProperty: 'owner',
  timeProperty: 'createdAt',
  pageSize: 20,
};

test('owner query omits unselected fields, binds session identity and bounds the first page', () => {
  const result = generateOntologyQueryDraft(model(), options);
  assert.equal(result.runnable, false);
  assert.equal(
    result.config.querySql,
    'select id as ontocol0, amount as ontocol1 from expense_record where owner = :queryOwner and created_at >= :fromTime and created_at < :toTime order by created_at desc, id desc',
  );
  assert.ok(!JSON.stringify(result).includes('privateNote'));
  assert.deepEqual(result.config.queryParams.queryOwner, {
    __type__: 'variable',
    value: '__session_user.userCode',
  });
  assert.equal(result.config.isAppendRequestParams, false);
  assert.equal(result.config.isReturnPageInfo, false);
  assert.equal(result.config.limit, 20);
});

test('query refuses implicit columns, cross-resource fields and unsafe identifiers', () => {
  for (const properties of [[], ['*'], ['id', 'id'], ['missing'], ['id;drop']])
    assert.throws(() => generateOntologyQueryDraft(model(), { ...options, properties }));
  const changed = model();
  changed.objects[0]!.properties[1]!.source.serviceId = 'other-db';
  assert.throws(() => generateOntologyQueryDraft(changed, options));
  assert.throws(() =>
    generateOntologyQueryDraft(model(), {
      ...options,
      binding: { ...options.binding, tableName: 'x;drop' },
    }),
  );
  const aliased = model();
  aliased.objects[0]!.properties[1]!.source.column = 'id';
  assert.throws(() => generateOntologyQueryDraft(aliased, options));
});

test('query refuses unbounded paging, composite identities and ambiguous filter roles', () => {
  for (const pageSize of [0, -1, 1.5, NaN, Infinity])
    assert.throws(() => generateOntologyQueryDraft(model(), { ...options, pageSize }));
  const composite = model();
  composite.objects[0]!.key.properties.push('owner');
  assert.throws(() => generateOntologyQueryDraft(composite, options));
  assert.throws(() => generateOntologyQueryDraft(model(), { ...options, timeProperty: 'owner' }));
});

test('query generation preserves an explicit larger projection and page size', () => {
  const definition = model();
  const properties = Array.from({ length: 101 }, (_, index) => `field${index}`);
  definition.objects[0]!.properties.push(
    ...properties.map((id) => ({
      id,
      displayName: id,
      type: 'string',
      source: { ...source, kind: 'column', column: id },
    })),
  );
  const result = generateOntologyQueryDraft(definition, { ...options, properties, pageSize: 201 });
  assert.equal(result.config.limit, 201);
  assert.ok(result.config.querySql.includes('field100 as ontocol100'));
});

test('both query tool names load auxiliary definitions twice and reject malformed options before IO', async () => {
  let reads = 0;
  let changeRevision = false;
  const service = new LocodeArtifactService({
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async (url, init) => {
      reads++;
      assert.ok(new URL(String(url)).pathname.endsWith('/draft/generation-context/app/m'));
      assert.equal(init?.method ?? 'GET', 'GET');
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            kind: 'ontology-design-generation-context',
            scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'm' },
            sourceDocuments: { '': model() },
            runnable: false,
            contentHash: 'h',
            draftRevisions: { '': changeRevision ? reads : 1 },
            definition: {
              ...model(),
            },
          },
        }),
        { headers: { 'Content-Type': 'application/json' } },
      );
    },
  });
  for (const name of [QUERY, resolveLocodeToolWireName(QUERY)]) {
    const result = (await executeLocodeArtifactTool(service, name, {
      moduleId: 'm',
      options,
    })) as ReviewedQueryDraft;
    assert.equal('designReviewId' in result, false);
    assert.equal(result.runnable, false);
    assert.equal(result.trace.dataScope, 'session-owner-only');
  }
  assert.equal(reads, 4);
  const complete = (await executeLocodeArtifactTool(service, QUERY, {
    moduleId: 'm',
    options: {
      ...options,
      api: {
        apiId: 'expenseQuery',
        routeUrl: '/expense/query',
        timeContract: 'server-local-calendar-date',
      },
    },
  })) as ReviewedQueryDraft;
  assert.equal(complete.runnable, false);
  assert.equal('designReviewId' in complete, false);
  assert.ok('document' in complete);
  assert.equal(!validateGateway(complete.document).some((issue) => issue.level === 'error'), true);
  assert.equal(reads, 6);
  for (const invalid of [{}, { ...options, pageSize: 0 }, { ...options, properties: ['id', 'id'] }])
    await assert.rejects(
      executeLocodeArtifactTool(service, QUERY, { moduleId: 'm', options: invalid }),
    );
  assert.equal(reads, 6);
  for (const name of [QUERY, resolveLocodeToolWireName(QUERY)]) {
    assert.doesNotThrow(() => validateLocodeToolInput(name, { moduleId: 'm', options }));
    for (const candidateIds of [[], ['accepted-action']]) {
      const input = { moduleId: 'm', options, candidateIds };
      assert.throws(() => validateLocodeToolInput(name, input), /candidateIds/);
      await assert.rejects(executeLocodeArtifactTool(service, name, input), /omit candidateIds/);
    }
  }
  assert.equal(reads, 6, 'unsupported candidates must fail before backend access');
  changeRevision = true;
  await assert.rejects(executeLocodeArtifactTool(service, QUERY, { moduleId: 'm', options }));
  assert.equal(reads, 8);
});
