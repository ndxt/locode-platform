import { describe, expect, it } from 'vitest';
import { semanticGraph } from './semantic-graph';

it('filters the selected object neighborhood without renumbering source indexes', () => {
  const model = {
    objects: [{ id: 'a' }, { id: 'b' }],
    policies: [{ id: 'p', object: 'b' }],
    actions: [{ id: 'act', target: 'b', security: { policy: 'p' } }],
  };
  const graph = semanticGraph(model, 'policies', 'b');
  expect(graph.nodes.map((node) => node.id)).toEqual(['objects:1', 'policies:0', 'actions:0']);
  expect(graph.edges).toHaveLength(2);
});

describe('semantic layers', () => {
  it('links only explicit object-policy-action associations', () => {
    const model = {
      objects: [{ id: 'a' }],
      policies: [{ id: 'p', object: 'a' }],
      actions: [{ id: 'run', target: 'a', security: { policy: 'p' } }],
    };
    const before = JSON.stringify(model);
    expect(semanticGraph(model, 'policies').edges).toHaveLength(2);
    expect(semanticGraph(model, 'actions').edges).toHaveLength(1);
    expect(JSON.stringify(model)).toBe(before);
  });
  it('projects an explicit cross-object policy and skips only ambiguous policy identities', () => {
    const model = {
      objects: [{ id: 'a' }, { id: 'b' }],
      policies: [{ id: 'p', object: 'a' }],
      actions: [{ id: 'run', target: 'b', security: { policy: 'p' } }],
    };
    expect(semanticGraph(model, 'policies').edges).toHaveLength(2);
    expect(
      semanticGraph({ ...model, policies: [...model.policies, model.policies[0]] }, 'policies')
        .edges,
    ).toHaveLength(2);
  });
  it('keeps invalid collection indexes out of the projection without changing the document', () => {
    const model = { objects: [{ id: 'a' }], actions: [null, { id: 'act', target: 'a' }] };
    const before = JSON.stringify(model);
    expect(semanticGraph(model, 'actions')).toEqual({ nodes: [], edges: [] });
    expect(JSON.stringify(model)).toBe(before);
  });
});
