import { describe, expect, it } from 'vitest';
import { jsonPointerRange } from './json-pointer-location';

describe('JSON problem location', () => {
  it('selects the correct array member even when IDs and values repeat', () => {
    const source = JSON.stringify(
      {
        nodes: [
          { id: 'same', config: { text: 'same' } },
          { id: 'same', config: { text: 'same' } },
        ],
      },
      null,
      2,
    );
    const [start, end] = jsonPointerRange(source, '/nodes/1/config/text');
    expect(source.slice(start, end)).toBe('"same"');
    expect(start).toBe(source.lastIndexOf('"same"'));
  });
  it('decodes escaped property names and selects an existing parent of an absent field', () => {
    const source = JSON.stringify({ 'a/b': { '~key': { value: 1 } } }, null, 2);
    const [start, end] = jsonPointerRange(source, '/a~1b/~0key/missing');
    expect(JSON.parse(source.slice(start, end))).toEqual({ value: 1 });
  });
  it('opens malformed author text without replacing it', () => {
    const source = '{unfinished';
    expect(jsonPointerRange(source, '/body')).toEqual([0, source.length]);
  });
});
