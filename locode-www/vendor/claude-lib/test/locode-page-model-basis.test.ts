import { describe, expect, it } from 'vitest';
import {
  resolveLocodePageModelBasis,
  validateLocodePageModelBasis,
  type ModelBasis,
} from '../packages/locode-bridge/src/locodePageModelBasis.js';

function fixture() {
  const basis: ModelBasis = {
    moduleId: 'app_common',
    reviewId: 'review-5',
    contentHash: 'hash-5',
    draftRevisions: { '': 5, details: 2 },
    objectIds: ['line'],
    actionIds: ['save'],
  };
  const context = {
    kind: 'reviewed-design-generation-context',
    runnable: false,
    contentHash: basis.contentHash,
    draftRevisions: { ...basis.draftRevisions },
    remainingChecks: ['execution-acceptance'],
    definition: {
      ontologyId: 'sample',
      scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'app_common' },
      version: { number: 1, state: 'approved' },
      'x-design-review': {
        status: 'approved',
        reviewId: basis.reviewId,
        contentHash: basis.contentHash,
        draftRevisions: { ...basis.draftRevisions },
      },
      objects: [
        {
          id: 'line',
          key: { properties: ['id'] },
          properties: [
            {
              id: 'quantity',
              type: 'number',
              required: true,
              scale: 2,
              unit: '升',
              constraints: [{ rule: 'gt', value: 0 }],
              source: { kind: 'column', column: 'quantity' },
            },
            { id: 'state', type: 'enum', enumRef: 'state' },
          ],
        },
        { id: 'unrelated', properties: [{ id: 'other', type: 'string' }] },
      ],
      actions: [{ id: 'save', target: 'line', kind: 'create' }],
      links: [{ id: 'lines', source: 'header', target: 'line' }],
      lifecycles: [{ id: 'review', object: 'line', transitions: [] }],
      policies: [{ id: 'author', target: 'line' }],
      valueTypes: [
        { id: 'state', type: 'enum', values: [{ id: 'draft', label: '草稿' }] },
        { id: 'other', type: 'enum', values: [{ id: 'x', label: '无关' }] },
      ],
      provenance: {
        objects: {
          line: { status: 'inferred', source: 'llm-inferred' },
          unrelated: { status: 'inferred' },
        },
        properties: {
          'line.quantity': {
            status: 'inferred',
            requirementRef: { docId: 'req', hash: 'source-hash' },
          },
        },
      },
      'x-open-questions': ['后续规则待澄清'],
      'x-source-evidence': { file: 'source.json' },
      'x-unrelated-payload': 'do not copy',
    },
  };
  const options = {
    applicationId: 'app',
    moduleId: 'app_common',
    fields: [
      {
        name: 'lines[].quantity',
        type: 'number',
        required: true,
        modelElementRef: 'line.quantity',
      },
    ],
  };
  return { basis, context, options };
}

describe('Locode page model basis', () => {
  it('projects approved rules, enums, scoped provenance and global evidence without requiring an API binding', () => {
    const { basis, context, options } = fixture();
    options.fields.push({
      name: 'state',
      type: 'enum',
      required: false,
      modelElementRef: 'line.state',
    });
    const original = structuredClone({ basis, context, options });
    const result = resolveLocodePageModelBasis(basis, context, options);
    expect(result.model.objects).toEqual([
      { id: 'line', properties: context.definition.objects[0]!.properties },
    ]);
    expect(result.model.actions).toEqual(context.definition.actions);
    expect(JSON.stringify(result.model)).toContain('"scale":2');
    expect(JSON.stringify(result.model)).toContain('升');
    expect(result.model.valueTypes).toEqual([context.definition.valueTypes[0]]);
    expect(result.model.provenance).toMatchObject({ objects: { line: { status: 'inferred' } } });
    expect(JSON.stringify(result)).not.toContain('unrelated');
    expect(result.globalNotes['x-open-questions']).toEqual(['后续规则待澄清']);
    expect(result.globalNotes['x-source-evidence']).toEqual({ file: 'source.json' });
    expect(result.evidence.draftRevisions).toEqual(basis.draftRevisions);
    expect(result.fieldMappings).toEqual(
      options.fields.map(({ name, modelElementRef }) => ({ name, modelElementRef })),
    );
    expect({ basis, context, options }).toEqual(original);
    (result.model.objects as Array<{ id: string }>)[0]!.id = 'changed';
    result.evidence.draftRevisions[''] = 99;
    expect({ basis, context, options }).toEqual(original);
  });

  it('does not invent missing scale, unit or requiredness', () => {
    const { basis, context, options } = fixture();
    const property = context.definition.objects[0]!.properties[0]!;
    delete property.scale;
    delete property.unit;
    delete property.required;
    options.fields[0]!.required = false;
    const result = resolveLocodePageModelBasis(basis, context, options);
    expect(JSON.stringify(result.model)).not.toContain('"scale"');
    expect(JSON.stringify(result.model)).not.toContain('"unit"');
    expect(
      (result.model.objects as typeof context.definition.objects)[0]!.properties[0],
    ).not.toHaveProperty('required');
    options.fields[0]!.required = true;
    expect(() => resolveLocodePageModelBasis(basis, context, options)).toThrow(/required/);
  });

  it.each([
    'scopeApp',
    'scopeModule',
    'basisModule',
    'hash',
    'reviewHash',
    'reviewId',
    'status',
    'revisions',
    'reviewRevisions',
    'kind',
    'runnable',
  ])('rejects stale or wrong %s', (change) => {
    const { basis, context, options } = fixture();
    switch (change) {
      case 'scopeApp':
        context.definition.scope.applicationId = 'other';
        break;
      case 'scopeModule':
        context.definition.scope.moduleId = 'other';
        break;
      case 'basisModule':
        basis.moduleId = 'other';
        break;
      case 'hash':
        context.contentHash = 'old';
        break;
      case 'reviewHash':
        context.definition['x-design-review'].contentHash = 'old';
        break;
      case 'reviewId':
        context.definition['x-design-review'].reviewId = 'old';
        break;
      case 'status':
        context.definition['x-design-review'].status = 'staged';
        break;
      case 'revisions':
        context.draftRevisions.details++;
        break;
      case 'reviewRevisions':
        context.definition['x-design-review'].draftRevisions.details++;
        break;
      case 'kind':
        context.kind = 'published';
        break;
      case 'runnable':
        context.runnable = true;
        break;
    }
    expect(() => resolveLocodePageModelBasis(basis, context, options)).toThrow();
  });

  it('compares all revision keys independent of order and refuses extra keys or string revisions', () => {
    const { basis, context, options } = fixture();
    context.draftRevisions = { details: 2, '': 5 };
    expect(() => resolveLocodePageModelBasis(basis, context, options)).not.toThrow();
    expect(() =>
      resolveLocodePageModelBasis(basis, { ...context, draftRevisions: { '': 5 } }, options),
    ).toThrow(/draftRevisions/);
    expect(() =>
      resolveLocodePageModelBasis(
        basis,
        { ...context, draftRevisions: { '': '5', details: 2 } },
        options,
      ),
    ).toThrow(/draftRevisions/);
    expect(() =>
      resolveLocodePageModelBasis(
        basis,
        { ...context, draftRevisions: { ...context.draftRevisions, extra: 1 } },
        options,
      ),
    ).toThrow(/draftRevisions/);
  });

  it.each(['type', 'required', 'unknown', 'unselected', 'hide', 'mask'])(
    'rejects invalid field mapping: %s',
    (change) => {
      const { basis, context, options } = fixture();
      if (change === 'type') options.fields[0]!.type = 'string';
      if (change === 'required') options.fields[0]!.required = false;
      if (change === 'unknown') options.fields[0]!.modelElementRef = 'line.missing';
      if (change === 'unselected') options.fields[0]!.modelElementRef = 'unrelated.other';
      if (change === 'hide' || change === 'mask')
        Object.assign(context.definition.objects[0]!.properties[0]!, { sensitive: change });
      expect(() => resolveLocodePageModelBasis(basis, context, options)).toThrow();
    },
  );

  it('indexes complete dotted refs across all objects and rejects ambiguous concatenations', () => {
    const { basis, context, options } = fixture();
    context.definition.objects[0]!.id = 'a.b';
    context.definition.objects[0]!.properties[0]!.id = 'c';
    basis.objectIds = ['a.b'];
    options.fields[0]!.modelElementRef = 'a.b.c';
    expect(() => resolveLocodePageModelBasis(basis, context, options)).not.toThrow();
    context.definition.objects[1]!.id = 'a';
    context.definition.objects[1]!.properties[0]!.id = 'b.c';
    expect(() => resolveLocodePageModelBasis(basis, context, options)).toThrow(/ambiguous/i);
  });

  it('validates bounded explicit selection and revisions without accepting forged approval flags', () => {
    const { basis } = fixture();
    expect(() => validateLocodePageModelBasis(basis)).not.toThrow();
    for (const bad of [
      null,
      {},
      { ...basis, objectIds: [] },
      { ...basis, objectIds: ['line', 'line'] },
      { ...basis, objectIds: Array.from({ length: 21 }, (_, i) => `o${i}`) },
      { ...basis, actionIds: ['save', 'save'] },
      { ...basis, draftRevisions: {} },
      { ...basis, draftRevisions: { '': -1 } },
      { ...basis, draftRevisions: { '': '5' } },
      { ...basis, approved: true },
    ])
      expect(() => validateLocodePageModelBasis(bad)).toThrow();
  });

  it.each(['actionIds', 'linkIds', 'lifecycleIds', 'policyIds'] as const)(
    'selects only explicit existing %s',
    (key) => {
      const { basis, context, options } = fixture();
      const ids = {
        actionIds: 'save',
        linkIds: 'lines',
        lifecycleIds: 'review',
        policyIds: 'author',
      };
      basis[key] = [ids[key]];
      expect(() => resolveLocodePageModelBasis(basis, context, options)).not.toThrow();
      basis[key] = ['missing'];
      expect(() => resolveLocodePageModelBasis(basis, context, options)).toThrow(/Unknown/);
    },
  );

  it('rejects empty models, duplicate identities and missing enum values', () => {
    for (const change of ['empty', 'duplicate', 'enum']) {
      const { basis, context, options } = fixture();
      if (change === 'empty') context.definition.objects = [];
      if (change === 'duplicate') context.definition.objects.push(context.definition.objects[0]!);
      if (change === 'enum') {
        context.definition.valueTypes = [];
        options.fields.push({
          name: 'state',
          type: 'enum',
          required: false,
          modelElementRef: 'line.state',
        });
      }
      expect(() => resolveLocodePageModelBasis(basis, context, options)).toThrow();
    }
  });

  it('leaves the combined budget to the caller without truncating open questions', () => {
    const { basis, context, options } = fixture();
    context.definition['x-open-questions'] = ['x'.repeat(24_001)];
    expect(
      resolveLocodePageModelBasis(basis, context, options).globalNotes['x-open-questions'],
    ).toEqual(context.definition['x-open-questions']);
  });

  it('omits unmapped properties/enums and evidence bodies while preserving mapped rules', () => {
    const { basis, context, options } = fixture();
    Object.assign(context.definition['x-source-evidence'], { body: 'unrelated document body' });
    const result = resolveLocodePageModelBasis(basis, context, options);
    expect(result.model.objects).toEqual([
      { id: 'line', properties: [context.definition.objects[0]!.properties[0]] },
    ]);
    expect(result.model.valueTypes).toEqual([]);
    expect(JSON.stringify(result)).not.toContain('unrelated document body');
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });
});
