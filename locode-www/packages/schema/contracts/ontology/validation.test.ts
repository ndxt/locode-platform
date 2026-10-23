import { describe, expect, it } from 'vitest';
import { ONTOLOGY_RULES_VERSION, validateOntologySources } from './validation';
import minimal from './fixtures/ontology-minimal.json';
import typical from './fixtures/ontology-typical.json';
import invalid from './fixtures/ontology-error.json';

// These fixtures intentionally mutate fields to shapes rejected by the contract.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const base = (): Record<string, any> => ({
  $schema: 'locode.business-ontology/v1',
  ontologyId: 'test',
  displayName: 'Test',
  scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'module' },
  version: { number: 1, baseVersion: 0, state: 'draft' },
  objects: [
    {
      id: 'application',
      displayName: '申请',
      properties: [{ id: 'state', displayName: '状态', type: 'string' }],
    },
    { id: 'record', displayName: '审批记录' },
  ],
  actions: [{ id: 'recordApproval', displayName: '审批留痕', kind: 'command', target: 'record' }],
});
const source = (definition: unknown, fileId = 'root', group = '') => ({
  fileId,
  name: fileId,
  group,
  definition,
});
const check = (definition: unknown, locale: 'zh-CN' | 'en-US' = 'zh-CN') =>
  validateOntologySources([source(definition)], { locale });
const byCode = (definition: unknown, code: string) =>
  check(definition).diagnostics.filter((d) => d.code === code);

describe('shared ontology document validation', () => {
  it('preserves the former canonical minimum, typical and invalid fixture coverage', () => {
    expect(check(minimal).diagnostics).toEqual([]);
    expect(check(typical).diagnostics.filter((d) => d.code === 'ONT-SCH-101')).toEqual([]);
    // The former structure-only fixture also declares an effect on a missing property.
    expect(check(typical).diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'ONT-REF-202',
          path: 'actions.order.approveWithItems.effects[1].property',
        }),
      ]),
    );
    const errors = check(invalid).diagnostics;
    expect(errors.some((d) => d.code === 'ONT-SCH-101' && d.severity === 'error')).toBe(true);
    expect(errors.some((d) => d.code === 'ONT-IMPL-407' && d.severity === 'warning')).toBe(true);
  });
  it('accepts requirements-only models without implementation or technical policies', () => {
    const result = check(base());
    expect(result.rulesVersion).toBe(ONTOLOGY_RULES_VERSION);
    expect(result.diagnostics).toEqual([]);
  });
  it('preserves unknown implementation metadata and groups its concrete reasons into one 407', () => {
    const model = base();
    model.actions[0].implementation = {
      kind: 'gateway-node',
      gatewayFileId: 'f',
      nodeId: 'n',
      parameters: { result: 'agreed' },
    };
    const before = JSON.stringify(model);
    const result = check(model);
    expect(JSON.stringify(model)).toBe(before);
    expect(result.definition).toEqual(model);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]).toMatchObject({
      severity: 'warning',
      code: 'ONT-IMPL-407',
      fileId: 'root',
      localPath: '$.actions[0].implementation',
    });
    expect(result.diagnostics[0]!.message).toContain('实现关联待核实');
    expect(result.diagnostics[0]!.message).toContain('不表示动作未实现');
    expect(result.diagnostics[0]!.source!.details!.join('\n')).toContain('gatewayFileId');
  });
  it.each(['bad', [], null])(
    'retains invalid technical container as a structural error: %j',
    (implementation) => {
      const model = base();
      model.actions[0].implementation = implementation;
      const result = check(model);
      expect(
        result.diagnostics.some((d) => d.code === 'ONT-SCH-101' && d.severity === 'error'),
      ).toBe(true);
      expect(result.diagnostics.some((d) => d.code === 'ONT-IMPL-407')).toBe(false);
    },
  );
  it('accepts canonical node tracking without requiring an existing API', () => {
    const model = base();
    model.actions[0].implementation = {
      kind: 'dde-api',
      optApiId: 'api-id',
      nodeId: 'record-node',
    };
    expect(check(model).diagnostics).toEqual([]);
  });
  it('uses full JSON Schema date-time format validation', () => {
    const model = base();
    model.objects[0].key = {
      properties: ['state'],
      source: { kind: 'table', tableId: 'table', verifiedAt: '2026-02-30T00:00:00Z' },
    };
    expect(byCode(model, 'ONT-SCH-101')).toHaveLength(1);
    model.objects[0].key.source.verifiedAt = '2026-02-28T00:00:00Z';
    expect(check(model).diagnostics).toEqual([]);
  });
  it('reports concrete cross-object policy targets in both languages without blocking', () => {
    const model = base();
    model.policies = [{ id: 'approverExecute', object: 'application' }];
    model.actions[0].security = { policy: 'approverExecute' };
    for (const locale of ['zh-CN', 'en-US'] as const) {
      const [d] = check(model, locale).diagnostics;
      expect(d).toMatchObject({
        code: 'ONT-SEM-109',
        severity: 'warning',
        fileId: 'root',
        localPath: 'actions[0].security.policy',
      });
      expect(d!.message).toContain('审批记录 (record)');
      expect(d!.message).toContain('申请 (application)');
      expect(d!.message).toContain('approverExecute');
      expect(d!.message).toContain(
        locale === 'zh-CN'
          ? '合理的跨对象关联可以保留'
          : 'cross-object association may be retained',
      );
    }
  });
  it('reports duplicate global and nested semantic identities', () => {
    const model = base();
    model.objects.push(structuredClone(model.objects[0]));
    model.objects[0].properties.push(structuredClone(model.objects[0].properties[0]));
    const diagnostics = byCode(model, 'ONT-SEM-001');
    expect(diagnostics.map((d) => d.path)).toEqual(
      expect.arrayContaining(['objects[2].id', 'objects[0].properties[1].id']),
    );
  });
  it('does not let a duplicate identity resolve an explicit reference', () => {
    const model = base();
    model.objects.push(structuredClone(model.objects[1]));
    expect(
      byCode(model, 'ONT-REF-202').some((d) => d.path === 'actions.recordApproval.target'),
    ).toBe(true);
  });
  it('detects overlapping display names and aliases once per object identity', () => {
    const model = base();
    model.objects[1].aliases = ['申请'];
    expect(byCode(model, 'ONT-SEM-108')).toHaveLength(1);
  });
  it('checks explicit object, property, policy, function, group and value type references', () => {
    const model = base();
    model.objects[0].key = { properties: ['missingProperty'] };
    model.objects[0].group = 'missingGroup';
    model.objects[0].properties[0].enumRef = 'missingEnum';
    model.objects[0].properties[0].computed = { functionRef: 'missingFunction' };
    model.actions[0].security = { policy: 'missingPolicy' };
    model.actions[0].implementation = { kind: 'function', functionRef: 'missingFunction' };
    model.links = [{ id: 'missingLink', from: 'missingObject', to: 'record' }];
    const refs = byCode(model, 'ONT-REF-202');
    expect(refs).toHaveLength(7);
    expect(refs.every((d) => d.severity === 'error')).toBe(true);
  });
  it('checks lifecycle states, action target and declared state/property/link effects', () => {
    const model = base();
    model.actions[0].effects = [
      { kind: 'state', property: 'other', to: 'approved' },
      { kind: 'property', property: 'missing' },
      { kind: 'link', link: 'missing' },
    ];
    model.lifecycles = [
      {
        id: 'recordFlow',
        object: 'record',
        stateProperty: 'state',
        initial: 'unknown',
        states: ['pending'],
        transitions: [
          { id: 'approve', from: ['unknown'], to: 'unknown', action: 'recordApproval' },
        ],
      },
    ];
    const codes = check(model).diagnostics.map((d) => d.code);
    expect(codes).toContain('ONT-SEM-003');
    expect(codes).toContain('ONT-SEM-106');
    expect(codes).toContain('ONT-REF-202');
    model.lifecycles[0].object = 'application';
    expect(byCode(model, 'ONT-SEM-107')).toHaveLength(1);
  });
  it('checks query/write effects and incomplete function implementations without external reads', () => {
    const model = base();
    model.actions[0].kind = 'query';
    model.actions[0].effects = [{ kind: 'property', property: 'application.state' }];
    model.functions = [
      {
        id: 'calculate',
        displayName: 'Calculate',
        returns: 'string',
        implementation: { kind: 'expression' },
      },
    ];
    const codes = check(model).diagnostics.map((d) => d.code);
    expect(codes).toContain('ONT-IMPL-403');
    expect(codes).toContain('ONT-IMPL-405');
    expect(
      check(model)
        .diagnostics.filter((d) => d.code.startsWith('ONT-IMPL'))
        .every((d) => d.severity === 'warning'),
    ).toBe(true);
  });
  it('checks credential literals inside arbitrary preserved tracking fields', () => {
    const model = base();
    model.actions[0].implementation = {
      kind: 'gateway-node',
      extra: { expression: 'secret="unsafe"' },
    };
    expect(byCode(model, 'ONT-SEC-501')).toMatchObject([
      {
        severity: 'error',
        fileId: 'root',
        localPath: 'actions[0].implementation.extra.expression',
      },
    ]);
  });
  it('accepts JSON text, reports malformed text, and runs independent checks after bad collections', () => {
    expect(check(JSON.stringify(base())).diagnostics).toEqual([]);
    expect(check('{ bad').diagnostics).toMatchObject([{ code: 'ONT-SCH-101', fileId: 'root' }]);
    const model = base();
    model.objects = 'bad';
    model.actions[0].security = { policy: 'missing' };
    const diagnostics = check(model).diagnostics;
    expect(diagnostics.some((d) => d.code === 'ONT-SCH-101')).toBe(true);
    expect(
      diagnostics.some((d) => d.code === 'ONT-REF-202' && d.path.endsWith('.security.policy')),
    ).toBe(true);
    expect(diagnostics.some((d) => d.code === 'ONT-REF-202' && d.path.endsWith('.target'))).toBe(
      false,
    );
  });
  it('validates grouped fragments before merging and attributes local references correctly', () => {
    const model = base();
    model.groups = [{ id: 'sales', label: 'Sales' }];
    model.actions = [];
    const fragment = {
      version: { number: 2 },
      'x-ontology-group': 'sales',
      actions: [
        { id: 'ship', displayName: 'Ship', kind: 'command', target: 'missing', group: 'sales' },
      ],
      unknown: true,
    };
    const report = validateOntologySources([
      source(model),
      source(fragment, 'sales-file', 'sales'),
    ]);
    expect(
      report.diagnostics.some(
        (d) =>
          d.code === 'ONT-SCH-101' && d.fileId === 'sales-file' && d.message.includes('unknown'),
      ),
    ).toBe(true);
    expect(report.diagnostics.find((d) => d.code === 'ONT-REF-202')).toMatchObject({
      fileId: 'sales-file',
      localPath: 'actions[0].target',
    });
    expect(report.definition.actions).toHaveLength(1);
  });
  it('attributes duplicate IDs to all contributing files and preserves metadata', () => {
    const model = base();
    model['x-private'] = { evidence: 'keep' };
    const fragment = { objects: [{ id: 'record', displayName: 'Other record' }] };
    const report = validateOntologySources([source(fragment, 'group-file', 'b'), source(model)]);
    const duplicate = report.diagnostics.find((d) => d.code === 'ONT-SEM-001');
    expect(duplicate).toMatchObject({ fileId: 'group-file', localPath: 'objects[0].id' });
    expect(duplicate!.related!.map((r) => r.id)).toEqual(['root', 'group-file']);
    expect(report.definition['x-private']).toEqual({ evidence: 'keep' });
  });
  it('retains independent good fragment collections when another original collection is malformed', () => {
    const model = base();
    model.actions = 'bad';
    const fragment = {
      actions: [{ id: 'ship', displayName: 'Ship', kind: 'command', target: 'record' }],
    };
    const report = validateOntologySources([source(model), source(fragment, 'group-file', 'b')]);
    expect(report.definition.actions).toHaveLength(1);
    expect(report.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(1);
  });
});
