import { describe, expect, it } from 'vitest';
import {
  DATABASE_FIELD_TYPES,
  DATABASE_FIELD_TYPE_OPTIONS,
  getDatabaseFieldTypeSizing,
} from './database-field-type';

describe('database field type contract', () => {
  it('uses the complete FieldType codes without unsupported list or stream duplicates', () => {
    expect(DATABASE_FIELD_TYPES).toEqual([
      'identity',
      'string',
      'integer',
      'decimal',
      'float',
      'money',
      'double',
      'long',
      'boolean',
      'date',
      'datetime',
      'timestamp',
      'fileId',
      'enum',
      'text',
      'bytes',
      'file',
      'object',
    ]);
    expect(DATABASE_FIELD_TYPE_OPTIONS.map(({ value }) => value)).toEqual(DATABASE_FIELD_TYPES);
    expect(DATABASE_FIELD_TYPE_OPTIONS.every(({ label }) => label.length > 0)).toBe(true);
  });

  it('matches the editable and fixed sizes in FieldType DDL mapping', () => {
    expect(getDatabaseFieldTypeSizing('string')).toEqual({ length: true, scale: false });
    expect(getDatabaseFieldTypeSizing('decimal')).toEqual({ length: true, scale: true });
    expect(getDatabaseFieldTypeSizing('money')).toEqual({
      length: false,
      scale: false,
      fixedLength: 24,
      fixedScale: 4,
    });
    for (const value of ['fileId', 'enum'])
      expect(getDatabaseFieldTypeSizing(value)).toEqual({
        length: false,
        scale: false,
        fixedLength: 64,
      });
    for (const value of DATABASE_FIELD_TYPES.filter(
      (value) => !['string', 'decimal', 'money', 'fileId', 'enum'].includes(value),
    ))
      expect(getDatabaseFieldTypeSizing(value)).toEqual({ length: false, scale: false });
  });
});
