import { describe, expect, it } from 'vitest';
import {
  inferContextValueSchemaFromValue,
  isContextSchemaPathValid,
  isContextSchemaTypeCompatible,
  mergeContextValueSchema,
  resolveContextSchemaPath,
  type ContextValueSchema,
} from './context';

describe('ContextValueSchema utilities', () => {
  it('infers nested schema from default values', () => {
    const schema = inferContextValueSchemaFromValue({
      user: {
        id: 1,
        name: 'Alice',
        active: true,
      },
      tags: ['a'],
    });

    expect(schema.kind).toBe('object');
    expect(schema.properties?.user?.kind).toBe('object');
    expect(schema.properties?.user?.properties?.id?.kind).toBe('number');
    expect(schema.properties?.user?.properties?.active?.kind).toBe('boolean');
    expect(schema.properties?.tags?.kind).toBe('array');
    expect(schema.properties?.tags?.items?.kind).toBe('string');
  });

  it('merges manual object schema with inferred child properties', () => {
    const manual: ContextValueSchema = {
      kind: 'object',
      properties: {
        id: { kind: 'string' },
      },
    };
    const inferred = inferContextValueSchemaFromValue({
      id: 1,
      name: 'Alice',
    });

    const merged = mergeContextValueSchema(manual, inferred);

    expect(merged.properties?.id?.kind).toBe('string');
    expect(merged.properties?.name?.kind).toBe('string');
  });

  it('validates object and array paths', () => {
    const roots: Record<string, ContextValueSchema> = {
      params: {
        kind: 'object',
        properties: {
          rows: {
            kind: 'array',
            items: {
              kind: 'object',
              properties: {
                id: { kind: 'number' },
              },
            },
          },
        },
      },
    };

    expect(isContextSchemaPathValid(roots, 'params.rows.0.id')).toBe(true);
    expect(isContextSchemaPathValid(roots, 'params.rows.id')).toBe(true);
    expect(resolveContextSchemaPath(roots, 'params.rows.missing')).toEqual(
      expect.objectContaining({ valid: false, missingSegment: 'missing' }),
    );
  });

  it('treats any as compatible and void as incompatible with values', () => {
    expect(isContextSchemaTypeCompatible({ kind: 'number' }, { kind: 'any' })).toBe(true);
    expect(isContextSchemaTypeCompatible({ kind: 'void' }, { kind: 'string' })).toBe(false);
    expect(isContextSchemaTypeCompatible(
      { kind: 'array', items: { kind: 'number' } },
      { kind: 'array', items: { kind: 'boolean' } },
    )).toBe(false);
  });
});
