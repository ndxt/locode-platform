import { describe, expect, it } from 'vitest';
import { DATABASE_FIELD_TYPES } from '@shenbi/schema';
import { compareDatabaseSchemas, computePhysicalDrift } from './compare';
import { createEmptyDatabaseDocument } from './document';
import type { ColumnDef } from './types';

const h2Types = {
  identity: ['BIGINT', 64, 0],
  string: ['CHARACTER VARYING', 64, 0],
  integer: ['INTEGER', 32, 0],
  decimal: ['DECIMAL', 24, 0],
  float: ['DOUBLE PRECISION', 53, 0],
  money: ['DECIMAL', 24, 4],
  double: ['DOUBLE PRECISION', 53, 0],
  long: ['BIGINT', 64, 0],
  boolean: ['CHARACTER VARYING', 1, 0],
  date: ['DATE', 10, 0],
  datetime: ['TIMESTAMP', 26, 6],
  timestamp: ['TIMESTAMP', 26, 6],
  fileId: ['CHARACTER VARYING', 64, 0],
  enum: ['CHARACTER VARYING', 64, 0],
  text: ['CHARACTER LARGE OBJECT', 2147483647, 0],
  bytes: ['BINARY LARGE OBJECT', 2147483647, 0],
  file: ['BINARY LARGE OBJECT', 2147483647, 0],
  object: ['CHARACTER LARGE OBJECT', 2147483647, 0],
} as const;

function compare(draftColumn: ColumnDef, physicalColumn: ColumnDef) {
  const doc = {
    ...createEmptyDatabaseDocument('field-types', 'field-types', 'h2'),
    nodes: [
      {
        id: 'T',
        type: 'table' as const,
        position: { x: 0, y: 0 },
        data: { tableName: 'T', columns: [draftColumn] },
      },
    ],
  };
  const metadata = {
    id: 'db',
    name: 'db',
    databaseType: 'h2' as const,
    tables: [
      {
        id: 'meta',
        tableName: 'T',
        position: { x: 0, y: 0 },
        columns: [physicalColumn],
      },
    ],
  };
  const physicalDrift = computePhysicalDrift(metadata, {
    databaseType: 'h2',
    tables: metadata.tables,
  });
  return { doc, result: compareDatabaseSchemas(doc, metadata, { physicalDrift }), physicalDrift };
}

describe('logical field types compared with current physical definitions', () => {
  it.each(DATABASE_FIELD_TYPES)(
    'converges the published H2 %s column without changing the design code',
    (fieldType) => {
      const [type, length, scale] = h2Types[fieldType];
      const identity = fieldType === 'identity';
      const draft = {
        name: 'VALUE',
        type: fieldType,
        fieldType,
        ...(identity ? { isPrimaryKey: true } : {}),
      };
      const physical = {
        name: 'VALUE',
        type,
        length,
        scale,
        ...(identity ? { isPrimaryKey: true, autoIncrement: true } : {}),
      };
      const { doc, result, physicalDrift } = compare(draft, physical);
      expect(result.tables[0]?.compareKind).toBe('synced');
      expect(physicalDrift.matchedCount).toBe(1);
      expect(doc.nodes[0]!.data.columns[0]).toEqual(draft);
    },
  );

  it('compares decimal precision and money fixed precision without hiding real differences', () => {
    const decimal = { name: 'VALUE', type: 'decimal', fieldType: 'decimal', length: 20, scale: 5 };
    expect(
      compare(decimal, { name: 'VALUE', type: 'DECIMAL', length: 20, scale: 5 }).result.tables[0]
        ?.compareKind,
    ).toBe('synced');
    expect(
      compare(decimal, { name: 'VALUE', type: 'DECIMAL', length: 20, scale: 4 }).result.tables[0]
        ?.columns[0]?.changedFields,
    ).toContain('scale');
    const money = { name: 'VALUE', type: 'money', fieldType: 'money' };
    expect(
      compare(money, { name: 'VALUE', type: 'DECIMAL', length: 20, scale: 2 }).result.tables[0]
        ?.compareKind,
    ).toBe('different');
  });
});
