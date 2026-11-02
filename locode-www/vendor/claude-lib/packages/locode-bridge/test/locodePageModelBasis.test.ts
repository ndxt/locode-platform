import assert from 'node:assert/strict';
import test from 'node:test';
import {
  resolveLocodePageModelBasis,
  validateLocodePageModelBasis,
} from '../src/locodePageModelBasis.js';
import {
  createLocodePageRuntimeToolFactory,
  LOCODE_PAGE_DELEGATE_TOOL_NAME,
  parseLocodePageWorkOrder,
} from '../src/locodePageRuntimeTools.js';

function fixture() {
  const basis = { moduleId: 'module', contentHash: 'source-hash', draftRevisions: { '': 4 } };
  const definition = {
    scope: { applicationId: 'body-is-not-authority', moduleId: 'other' },
    objects: [
      { id: 'unfinished', properties: [{ id: 'hidden', sensitive: 'hide', type: 'enum' }] },
    ],
    'x-design-review': { status: 'draft' },
    'x-source-evidence': { file: 'requirements.md', completeOriginalEvidence: ['unmodified'] },
    unknownExtension: { incomplete: true },
  };
  const context = {
    kind: 'ontology-design-generation-context',
    runnable: false,
    scope: { applicationId: 'app', moduleId: 'module', topUnit: 'tenant' },
    contentHash: basis.contentHash,
    draftRevisions: basis.draftRevisions,
    definition,
    sourceDocuments: { '': definition, group: { unfinished: 'auxiliary source' } },
    remainingChecks: ['Unfinished business design'],
  };
  const options = {
    applicationId: 'app',
    moduleId: 'module',
    fields: [
      { name: 'anyType', type: 'number', required: true, modelElementRef: 'unfinished.hidden' },
      { name: 'unknown', type: 'string', required: false, modelElementRef: 'missing.property' },
    ],
  };
  return { basis, context, options };
}

test('incomplete unapproved source JSON is preserved without business constraints or clipping', () => {
  const { basis, context, options } = fixture();
  const original = JSON.stringify(context);
  const result = resolveLocodePageModelBasis(
    { ...basis, objectIds: ['missing'] },
    context,
    options,
  );
  assert.deepEqual(result.model, context.definition);
  assert.deepEqual(result.sourceDocuments, context.sourceDocuments);
  assert.deepEqual(result.scope, context.scope);
  assert.deepEqual(
    result.fieldMappings,
    options.fields.map(({ name, modelElementRef }) => ({ name, modelElementRef })),
  );
  assert.equal(JSON.stringify(context), original);
  assert.equal(result.evidence.kind, 'ontology-design-generation-context');
  assert.equal(result.evidence.runnable, false);
});

test('empty definitions and optional or empty element hints do not require review evidence', () => {
  const { basis, context, options } = fixture();
  context.definition = {} as typeof context.definition;
  context.sourceDocuments[''] = context.definition;
  assert.doesNotThrow(() => validateLocodePageModelBasis(basis));
  assert.deepEqual(
    resolveLocodePageModelBasis({ ...basis, objectIds: [] }, context, options).model,
    {},
  );
  assert.throws(
    () => validateLocodePageModelBasis({ ...basis, reviewId: 'obsolete' }),
    /Invalid modelBasis/,
  );
});

test('native scope is mandatory and cannot be supplied by a model body', () => {
  const { basis, context, options } = fixture();
  context.definition.scope = { applicationId: 'app', moduleId: 'module' };
  assert.throws(
    () => resolveLocodePageModelBasis(basis, { ...context, scope: undefined }, options),
    /native generation scope/,
  );
  assert.throws(
    () =>
      resolveLocodePageModelBasis(
        basis,
        { ...context, scope: { applicationId: 'foreign', moduleId: 'module' } },
        options,
      ),
    /application\/module/,
  );
  assert.throws(
    () => resolveLocodePageModelBasis(basis, context, { ...options, moduleId: 'foreign' }),
    /application\/module/,
  );
});

test('source content and revision changes still reject stale generation input', () => {
  const { basis, context, options } = fixture();
  for (const changed of [{ contentHash: 'new-hash' }, { draftRevisions: { '': 5 } }]) {
    assert.throws(
      () => resolveLocodePageModelBasis(basis, { ...context, ...changed }, options),
      /changed/,
    );
  }
  assert.throws(
    () =>
      resolveLocodePageModelBasis(
        basis,
        { ...context, kind: 'reviewed-design-generation-context' },
        options,
      ),
    /ontology-design-generation-context/,
  );
});

test('the active page tool accepts optional model hints without an approval or mandatory element selection', () => {
  const workOrder = {
    applicationId: 'app',
    page: {
      fileId: 'page',
      moduleId: 'module',
      name: 'Page',
      path: 'page.page.json',
      kind: 'custom',
      mode: 'create',
      components: [],
    },
    fields: [
      {
        name: 'value',
        label: 'Value',
        type: 'string',
        required: false,
        usage: 'display',
        modelElementRef: 'missing.property',
      },
    ],
    apis: [],
    features: [],
    actions: [],
    referencedPages: [],
    acceptanceCriteria: ['Native page format remains valid'],
  };
  assert.equal(parseLocodePageWorkOrder(workOrder).ok, true);
  assert.equal(parseLocodePageWorkOrder({ ...workOrder, modelBasis: fixture().basis }).ok, true);
  const tool = createLocodePageRuntimeToolFactory()
    .createTools(undefined)
    .find((item) => item.name === LOCODE_PAGE_DELEGATE_TOOL_NAME)!;
  const schema = tool.inputSchema as {
    properties: {
      work_order: {
        properties: { modelBasis: { required: string[]; properties: Record<string, unknown> } };
      };
    };
  };
  const model = schema.properties.work_order.properties.modelBasis;
  assert.deepEqual(model.required, ['moduleId', 'contentHash', 'draftRevisions']);
  assert.equal(Object.hasOwn(model.properties, 'reviewId'), false);
});
