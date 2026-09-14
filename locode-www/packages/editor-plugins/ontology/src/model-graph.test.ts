import { describe, expect, it } from 'vitest';
import { modelGraph, objectSemantics } from './model-graph';

describe('business graph projection', () => {
  it('preserves document identities and never guesses an ambiguous relationship', () => {
    const model = {
      objects: [{ id: 'a' }, { id: 'a' }, { id: 'b' }],
      links: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    const before = JSON.stringify(model);
    const graph = modelGraph(model);
    expect(graph.edges).toEqual([]);
    expect(graph.issues).toHaveLength(2);
    expect(JSON.stringify(model)).toBe(before);
  });

  it('does not filter malformed rows and shift source diagnostic indexes', () => {
    const graph = modelGraph({ objects: [{ id: 'a' }], links: [null, { from: 'a', to: 'a' }] });
    expect(graph.objects).toEqual([]);
    expect(graph.edges).toEqual([]);
    expect(graph.issues[0]).toContain('原文已保留');
  });

  it('projects exact relationship endpoints and cardinality', () => {
    const graph = modelGraph({
      objects: [{ id: 'a' }, { id: 'b' }],
      links: [{ id: 'ab', from: 'a', to: 'b', cardinality: 'one-to-many' }],
    });
    expect(graph.edges[0]).toMatchObject({
      id: 'links:0',
      source: 'objects:0',
      target: 'objects:1',
      label: 'ab · one-to-many',
    });
  });

  it('keeps proposed actions separate from formal actions and other objects', () => {
    const action = { id: 'submit', target: 'a' };
    const intent = { id: 'approve', target: 'a' };
    const semantics = objectSemantics(
      {
        actions: [action, { target: 'b' }],
        'x-action-intents': [intent],
        policies: [{ object: 'b' }],
      },
      'a',
    );
    expect(semantics.actions).toEqual([action]);
    expect(semantics.intents).toEqual([intent]);
    expect(semantics.policies).toEqual([]);
  });
});
