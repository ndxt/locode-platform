import { describe, expect, it } from 'vitest';
import { deleteDefinitions, pasteDefinitions, selectedDefinitions } from './model-selection';

describe('graph structural commands', () => {
  const model = {
    objects: [{ id: 'order', properties: [{ id: 'quantity', scale: 2 }] }, { id: 'line' }],
    links: [{ id: 'items', from: 'order', to: 'line' }],
    actions: [{ id: 'submit', target: 'order' }],
    'x-extra': { keep: true },
  };
  it('copies only selected definitions and requires new identities on paste', () => {
    const copied = selectedDefinitions(model, ['objects:0']);
    expect(copied).toEqual({ objects: [model.objects[0]], links: [] });
    expect(() => pasteDefinitions(model, JSON.stringify(copied))).toThrow(/语义 ID/);
    const next = pasteDefinitions(
      model,
      JSON.stringify({ objects: [{ ...model.objects[0], id: 'anotherOrder' }] }),
    );
    expect(next.actions).toEqual(model.actions);
    expect(next['x-extra']).toEqual(model['x-extra']);
    expect(next.objects as object[]).toHaveLength(3);
  });
  it('rejects dangling pasted links and malformed collections atomically', () => {
    expect(() =>
      pasteDefinitions(
        model,
        JSON.stringify({ links: [{ id: 'missing', from: 'order', to: 'absent' }] }),
      ),
    ).toThrow(/端点/);
    expect(() => pasteDefinitions(model, '{"objects":[null]}')).toThrow(/格式/);
    expect(model.objects).toHaveLength(2);
  });
  it('blocks referenced deletion including extension expressions and does not cascade', () => {
    expect(() => deleteDefinitions(model, ['objects:0', 'links:0'])).toThrow(/引用/);
    const withoutLink = deleteDefinitions(model, ['links:0']);
    expect(withoutLink.links).toEqual([]);
    expect(withoutLink.objects).toEqual(model.objects);
    expect(() =>
      deleteDefinitions({ objects: [{ id: 'order' }], 'x-expression': 'order.amount > 0' }, [
        'objects:0',
      ]),
    ).toThrow(/引用/);
    expect(deleteDefinitions({ objects: [{ id: 'unused' }] }, ['objects:0']).objects).toEqual([]);
  });
});
