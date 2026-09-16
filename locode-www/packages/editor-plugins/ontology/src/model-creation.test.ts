import { describe, expect, it } from 'vitest';
import { createModelDraft, missingDefinitionFields, positionKey } from './model-creation';
import {
  deleteDefinitions,
  definitionReferences,
  externalReferences,
  pasteDefinitions,
  remapDefinitions,
  renameDefinition,
  selectedDefinitions,
} from './model-selection';
import { unifiedGraph } from './unified-graph';
const base = {
  objects: [{ id: 'order', displayName: '订单', properties: [] }],
  'x-keep': { raw: true },
};
describe('contextual model creation', () => {
  it('creates incomplete action and policy drafts without guessed risk, operations or model flags', () => {
    const action = createModelDraft(base, { kind: 'action', object: 0 });
    const entry = (action.model.actions as Record<string, unknown>[])[0]!;
    expect(entry).toEqual({ id: expect.stringMatching(/^action_[a-z0-9]+/), target: 'order' });
    expect(missingDefinitionFields('actions', entry)).toEqual(['名称', '动作类型', '风险等级']);
    const policy = createModelDraft(action.model, { kind: 'policy', object: 0 });
    expect((policy.model.policies as object[])[0]).toEqual({
      id: expect.any(String),
      object: 'order',
    });
    expect(policy.model['x-keep']).toEqual(base['x-keep']);
    expect(unifiedGraph(policy.model).nodes).toHaveLength(3);
  });
  it('creates a related object and relationship atomically, with stable distinct position keys', () => {
    const result = createModelDraft(base, { kind: 'related-object', object: 0 });
    const object = (result.model.objects as Record<string, unknown>[])[1]!;
    expect(result.added).toEqual(['objects:1', 'links:0']);
    expect(result.model.links).toEqual([{ id: expect.any(String), from: 'order', to: object.id }]);
    expect(base.objects).toHaveLength(1);
    expect(positionKey(result.model, result.target)).toBe(`objects:${object.id}`);
  });
  it('preserves malformed and unknown data instead of replacing it during creation', () => {
    expect(() =>
      createModelDraft({ ...base, actions: [null] }, { kind: 'action', object: 0 }),
    ).toThrow('JSON');
    expect(() =>
      createModelDraft({ ...base, objects: [null, ...base.objects] }, { kind: 'field', object: 0 }),
    ).toThrow('JSON');
    expect(() =>
      createModelDraft(
        { ...base, objects: [...base.objects, ...base.objects] },
        { kind: 'action', object: 0 },
      ),
    ).toThrow('所属对象');
    expect(() => createModelDraft(base, { kind: 'relation', object: 0, to: 'missing' })).toThrow(
      '终点',
    );
  });
});
it('derives completion from primary keys and declared references without persisting flags', () => {
  expect(missingDefinitionFields('objects', base.objects[0]!, base)).toContain('主键字段');
  expect(
    missingDefinitionFields(
      'policies',
      { id: 'p', object: 'missing', operations: ['instanceReadable'] },
      base,
    ),
  ).toContain('引用待核对（含跨分组引用）');
});

describe('semantic reference protection and clipboard mapping', () => {
  const model = {
    ...base,
    policies: [{ id: 'owner', object: 'order' }],
    actions: [{ id: 'submit', target: 'order', security: { policy: 'owner' } }],
    lifecycles: [{ id: 'life', transitions: [{ action: 'submit' }] }],
  };
  it('protects policy bindings and lifecycle actions; renames only declared local references', () => {
    expect(definitionReferences(model, ['policies:0'])).toContainEqual(
      expect.objectContaining({ path: '$.actions[0].security.policy', kind: 'reference' }),
    );
    expect(() => deleteDefinitions(model, ['actions:0'])).toThrow('transitions');
    const renamed = renameDefinition(model, 'policies:0', 'owner2');
    expect((renamed.actions as typeof model.actions)[0]!.security.policy).toBe('owner2');
    expect(() => renameDefinition({ ...model, 'x-note': 'owner' }, 'policies:0', 'owner2')).toThrow(
      '文本',
    );
    expect(
      externalReferences(model, ['actions:0'], { projections: [{ actions: ['submit'] }] }),
    ).toContainEqual(
      expect.objectContaining({ path: '$.projections[0].actions[0]', kind: 'reference' }),
    );
  });
  it('copies only explicitly selected semantic definitions and remaps typed references', () => {
    expect(selectedDefinitions(model, ['objects:0']).actions).toBeUndefined();
    const fragment = selectedDefinitions(model, ['objects:0', 'actions:0', 'policies:0']);
    const remapped = remapDefinitions(
      fragment,
      [{ id: 'order2', displayName: '副本' }],
      [],
      [{ ...model.actions[0], id: 'submit2', 'x-target': 'order' }],
      [{ ...model.policies[0], id: 'owner2' }],
    );
    const result = pasteDefinitions(model, JSON.stringify(remapped));
    expect((result.actions as Record<string, unknown>[])[1]).toMatchObject({
      target: 'order2',
      security: { policy: 'owner2' },
      'x-target': 'order',
    });
    expect(() => pasteDefinitions(model, JSON.stringify(fragment))).toThrow('重复');
  });
});
