import { describe, expect, it } from 'vitest';
import { missingContractProps, pointer, valueAtPointer } from './shared';

describe('shared validation primitives', () => {
  it('keeps zero, false and effective defaults as filled values', () => {
    expect(
      missingContractProps(
        {
          props: {
            a: { type: 'boolean', required: true },
            b: { type: 'number', required: true },
            c: { type: 'string', required: true, default: 'value' },
          },
        },
        { a: false, b: 0 },
      ),
    ).toEqual([]);
  });
  it('does not infer conditional required fields from a dynamic dependency', () => {
    const props = {
      value: {
        type: 'string' as const,
        required: true,
        dependsOn: { field: 'mode', op: 'notEquals' as const, value: 'off' },
      },
    };
    expect(missingContractProps({ props }, { mode: '{{ state.mode }}' })).toEqual([]);
    expect(missingContractProps({ props }, { mode: 'on' })).toEqual(['value']);
  });
  it('uses one JSON pointer escaping and lookup', () => {
    expect(valueAtPointer({ 'a/b': { '~key': 0 } }, pointer(pointer('', 'a/b'), '~key'))).toBe(0);
  });
});
