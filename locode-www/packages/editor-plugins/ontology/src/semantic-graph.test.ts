import { describe, expect, it } from 'vitest';
import { semanticGraph } from './semantic-graph';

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
  it('rejects cross-object and duplicate policy links', () => {
    const model = {
      objects: [{ id: 'a' }, { id: 'b' }],
      policies: [{ id: 'p', object: 'a' }],
      actions: [{ id: 'run', target: 'b', security: { policy: 'p' } }],
    };
    expect(semanticGraph(model, 'policies').issues).toHaveLength(1);
    expect(semanticGraph(model, 'policies').edges).toHaveLength(1);
    expect(
      semanticGraph(
        {
          ...model,
          policies: [...model.policies, model.policies[0]],
          actions: [{ id: 'run', target: 'a', security: { policy: 'p' } }],
        },
        'policies',
      ).issues,
    ).toHaveLength(1);
  });
});
