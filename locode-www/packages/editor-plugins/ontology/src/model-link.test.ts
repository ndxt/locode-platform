import { describe, expect, it } from 'vitest';
import { addModelLink } from './model-link';
const model = { objects: [{ id: 'a' }, { id: 'b' }], actions: [{ id: 'keep' }], links: [] };
const link = {
  id: 'contains',
  displayName: '包含',
  from: 'a',
  to: 'b',
  cardinality: 'one-to-many',
};
describe('canvas relationship confirmation', () => {
  it('adds only the confirmed relationship and preserves unrelated semantics', () => {
    expect(addModelLink(model, link)).toEqual({
      ...model,
      links: [{ ...link, source: { kind: 'manual' } }],
    });
    expect(model.links).toEqual([]);
  });
  it('rejects missing cardinality, duplicate identities and ambiguous endpoints', () => {
    expect(() => addModelLink(model, { ...link, cardinality: '' })).toThrow('基数');
    expect(() => addModelLink({ ...model, links: [link] }, link)).toThrow('已存在');
    expect(() =>
      addModelLink({ ...model, objects: [{ id: 'a' }, { id: 'a' }, { id: 'b' }] }, link),
    ).toThrow('不唯一');
    expect(() => addModelLink(model, { ...link, id: 'Uppercase' })).toThrow('有效关系');
  });
});
