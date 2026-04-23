import { describe, expect, it } from 'vitest';
import {
  collectContextSchemaTypeMismatches,
  contextSchemaToTypeScript,
  generateContextDeclarationFromRoots,
  inferContextValueSchemaFromValue,
  isContextSchemaAssignable,
  isContextSchemaPathValid,
  isContextSchemaAssignableWithRefs,
  isContextSchemaTypeCompatible,
  mergeContextValueSchema,
  resolveContextSchemaPath,
  resolveContextSchemaPathWithRefs,
  resolveContextSchemaWithRefs,
  type ContextValueSchema,
} from './context';
import { ContextTypeRegistry } from './context-type-registry';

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
    expect(
      isContextSchemaTypeCompatible(
        { kind: 'array', items: { kind: 'number' } },
        { kind: 'array', items: { kind: 'boolean' } },
      ),
    ).toBe(false);
  });

  it('checks required object properties recursively', () => {
    const source: ContextValueSchema = {
      kind: 'object',
      properties: {
        user: {
          kind: 'object',
          properties: {
            id: { kind: 'string' },
          },
        },
      },
    };
    const target: ContextValueSchema = {
      kind: 'object',
      properties: {
        user: {
          kind: 'object',
          required: true,
          properties: {
            id: { kind: 'number', required: true },
            name: { kind: 'string', required: true },
          },
        },
      },
    };

    const mismatches = collectContextSchemaTypeMismatches(source, target);

    expect(isContextSchemaAssignable(source, target)).toBe(false);
    expect(mismatches.map((item) => item.path)).toEqual(['user.id', 'user.name']);
  });

  it('handles oneOf, nullable, enum, and dict custom types', () => {
    expect(
      isContextSchemaAssignable(
        { kind: 'string', enum: ['M'] },
        { kind: 'string', customType: 'dict:sex', enum: ['M', 'F'] },
      ),
    ).toBe(false);
    expect(
      isContextSchemaAssignable(
        { kind: 'string', customType: 'dict:sex', enum: ['M', 'F'] },
        { kind: 'string' },
      ),
    ).toBe(true);
    expect(isContextSchemaAssignable({ kind: 'string', nullable: true }, { kind: 'string' })).toBe(
      false,
    );
    expect(
      isContextSchemaAssignable(
        { kind: 'number' },
        { kind: 'string', oneOf: [{ kind: 'number' }, { kind: 'boolean' }] },
      ),
    ).toBe(true);
  });

  it('generates TypeScript declarations from context schemas', () => {
    const declaration = contextSchemaToTypeScript('state', {
      kind: 'object',
      properties: {
        users: {
          kind: 'array',
          items: {
            kind: 'object',
            properties: {
              id: { kind: 'number' },
              name: { kind: 'string' },
              sex: { kind: 'string', customType: 'dict:sex', enum: ['M', 'F'] },
            },
          },
        },
        selected: { kind: 'string', nullable: true },
      },
    });

    expect(declaration).toContain('declare const state:');
    expect(declaration).toContain('Array<{ id: number; name: string; sex: "M" | "F"; }>');
    expect(declaration).toContain('selected: string | null');
    expect(generateContextDeclarationFromRoots({ state: { kind: 'any' } })).toBe(
      'declare const state: any;',
    );
  });

  it('resolves typeRef schemas before validating paths and assignments', async () => {
    const registry = new ContextTypeRegistry();
    registry.registerType({
      ref: { kind: 'metadata-table', id: 'employee', label: 'Employee' },
      label: 'Employee',
      schema: {
        kind: 'object',
        properties: {
          id: { kind: 'number' },
          name: { kind: 'string' },
        },
      },
    });
    registry.registerType({
      ref: { kind: 'metadata-table', id: 'department', label: 'Department' },
      label: 'Department',
      schema: {
        kind: 'object',
        properties: {
          code: { kind: 'string' },
          title: { kind: 'string' },
        },
      },
    });

    const roots: Record<string, ContextValueSchema> = {
      state: {
        kind: 'object',
        properties: {
          employee: {
            kind: 'object',
            typeRef: { kind: 'metadata-table', id: 'employee', fields: ['id', 'oldName'] },
            properties: {
              id: { kind: 'number' },
              oldName: { kind: 'string' },
              note: { kind: 'string', source: { type: 'manual', id: 'employee.note' } },
              department: {
                kind: 'object',
                source: { type: 'manual', id: 'employee.department' },
                typeRef: { kind: 'metadata-table', id: 'department', fields: ['code'] },
                properties: {
                  code: { kind: 'string' },
                },
              },
            },
          },
        },
      },
    };
    const employeeIdSchema = (
      (roots.state as ContextValueSchema).properties?.employee as ContextValueSchema
    ).properties?.id;

    expect(
      (await resolveContextSchemaPathWithRefs(roots, 'state.employee.id', registry)).valid,
    ).toBe(true);
    expect(
      (await resolveContextSchemaPathWithRefs(roots, 'state.employee.oldName', registry)).valid,
    ).toBe(false);
    expect(
      (await resolveContextSchemaPathWithRefs(roots, 'state.employee.note', registry)).valid,
    ).toBe(true);
    expect(
      (await resolveContextSchemaPathWithRefs(roots, 'state.employee.department.code', registry))
        .valid,
    ).toBe(true);
    expect(
      await isContextSchemaAssignableWithRefs({ kind: 'number' }, employeeIdSchema, registry),
    ).toBe(true);
  });

  it('keeps referenced fields ahead of conflicting local snapshot fields', async () => {
    const registry = new ContextTypeRegistry();
    registry.registerType({
      ref: { kind: 'metadata-table', id: 'employee', label: 'Employee' },
      label: 'Employee',
      schema: {
        kind: 'object',
        properties: {
          id: { kind: 'number' },
        },
      },
    });

    const resolved = await resolveContextSchemaWithRefs(
      {
        kind: 'object',
        typeRef: { kind: 'metadata-table', id: 'employee', fields: ['id'] },
        properties: {
          id: { kind: 'string', source: { type: 'manual', id: 'employee.id' } },
          note: { kind: 'string', source: { type: 'manual', id: 'employee.note' } },
        },
      },
      registry,
    );

    expect(resolved).toMatchObject({
      kind: 'object',
      properties: {
        id: { kind: 'number' },
        note: { kind: 'string' },
      },
    });
  });
});
