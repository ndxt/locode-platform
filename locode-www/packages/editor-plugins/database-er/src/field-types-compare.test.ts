import { describe, expect, it } from 'vitest';
import { DATABASE_FIELD_TYPES } from '@shenbi/schema';
import { compareDatabaseSchemas, computePhysicalDrift } from './compare';
import { createEmptyDatabaseDocument } from './document';
import type { ColumnDef, DatabaseType } from './types';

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

function compare(
  draftColumn: ColumnDef,
  physicalColumn: ColumnDef,
  databaseType: DatabaseType = 'h2',
) {
  const doc = {
    ...createEmptyDatabaseDocument('field-types', databaseType),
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
    databaseType,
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
    databaseType,
    tables: metadata.tables,
  });
  return { doc, result: compareDatabaseSchemas(doc, metadata, { physicalDrift }), physicalDrift };
}

describe('logical field types compared with current physical definitions', () => {
  it('converges identity metadata with a native BIGINT type without losing real identity drift', () => {
    const draft = {
      name: 'ID',
      type: 'identity',
      fieldType: 'identity',
      isPrimaryKey: true,
      notNull: true,
    };
    const published = {
      ...draft,
      type: 'BIGINT',
      length: 19,
    };
    expect(compare(draft, published, 'mysql').result.tables[0]?.compareKind).toBe('synced');
    const metadata = {
      databaseType: 'mysql' as const,
      tables: [{ id: 'meta', tableName: 'T', position: { x: 0, y: 0 }, columns: [published] }],
    };
    expect(
      computePhysicalDrift(metadata, {
        databaseType: 'mysql',
        tables: [
          {
            id: 'native',
            tableName: 'T',
            position: { x: 0, y: 0 },
            columns: [{ ...published, autoIncrement: true }],
          },
        ],
      }).matchedCount,
    ).toBe(1);
    expect(
      computePhysicalDrift(metadata, {
        databaseType: 'mysql',
        tables: [
          {
            id: 'native',
            tableName: 'T',
            position: { x: 0, y: 0 },
            columns: [{ ...published, fieldType: 'long' }],
          },
        ],
      }).matchedCount,
    ).toBe(0);
  });

  it.each([
    ['true', '1'],
    ['FALSE', '0'],
  ])('compares MySQL boolean constant %s with the native character default %s', (sql, value) => {
    expect(
      compare(
        { name: 'FLAG', type: 'boolean', fieldType: 'boolean', defaultValue: sql },
        { name: 'FLAG', type: 'VARCHAR', length: 1, defaultValue: value },
        'mysql',
      ).result.tables[0]?.compareKind,
    ).toBe('synced');
    expect(
      compare(
        { name: 'FLAG', type: 'boolean', fieldType: 'boolean', defaultValue: `'${sql}'` },
        { name: 'FLAG', type: 'VARCHAR', length: 1, defaultValue: value },
        'mysql',
      ).result.tables[0]?.compareKind,
    ).toBe('different');
  });

  it('compares PostgreSQL money with fixed decimal capacity instead of locale-dependent MONEY', () => {
    const draft = { name: 'VALUE', type: 'money', fieldType: 'money' };
    expect(
      compare(draft, { name: 'VALUE', type: 'NUMERIC', length: 24, scale: 4 }, 'postgresql').result
        .tables[0]?.compareKind,
    ).toBe('synced');
    expect(
      compare(draft, { name: 'VALUE', type: 'MONEY' }, 'postgresql').result.tables[0]?.compareKind,
    ).toBe('different');
    expect(
      compare(draft, { name: 'VALUE', type: 'NUMERIC', length: 24, scale: 2 }, 'postgresql').result
        .tables[0]?.compareKind,
    ).toBe('different');
  });

  it.each(['long', 'identity'] as const)(
    'compares Oracle %s with full signed-long precision',
    (fieldType) => {
      const identity = fieldType === 'identity';
      const draft = {
        name: 'VALUE',
        type: fieldType,
        fieldType,
        ...(identity ? { autoIncrement: true, notNull: true } : {}),
      };
      const physical = {
        name: 'VALUE',
        type: 'NUMBER',
        length: 19,
        scale: 0,
        ...(identity ? { autoIncrement: true, notNull: true } : {}),
      };
      expect(compare(draft, physical, 'oracle').result.tables[0]?.compareKind).toBe('synced');
      expect(
        compare(draft, { ...physical, length: 18 }, 'oracle').result.tables[0]?.compareKind,
      ).toBe('different');
    },
  );

  it('detects external bounded binary capacity changes while preserving BLOB semantics', () => {
    const metadata = {
      id: 'db',
      name: 'db',
      databaseType: 'h2' as const,
      tables: [
        {
          id: 'meta',
          tableName: 'T',
          position: { x: 0, y: 0 },
          columns: [{ name: 'VALUE', type: 'VARBINARY', fieldType: 'bytes', length: 16 }],
        },
      ],
    };
    const physical = {
      databaseType: 'h2' as const,
      tables: [
        {
          id: 'physical',
          tableName: 'T',
          position: { x: 0, y: 0 },
          columns: [{ name: 'VALUE', type: 'BINARY VARYING', fieldType: 'bytes', length: 64 }],
        },
      ],
    };
    expect(computePhysicalDrift(metadata, physical)).toMatchObject({
      driftedTableCount: 1,
      driftedColumnCount: 1,
    });
    expect(
      compare(
        { name: 'VALUE', type: 'bytes', fieldType: 'bytes' },
        { name: 'VALUE', type: 'VARBINARY', fieldType: 'bytes', length: 16 },
      ).result.tables[0]?.compareKind,
    ).toBe('different');
    expect(
      compare(
        { name: 'VALUE', type: 'bytes', fieldType: 'bytes' },
        { name: 'VALUE', type: 'BINARY LARGE OBJECT', fieldType: 'bytes', length: 2147483647 },
      ).result.tables[0]?.compareKind,
    ).toBe('synced');
  });

  it.each(['bytes', 'file'] as const)(
    'compares SQL Server %s with unbounded binary without hiding bounded capacity',
    (fieldType) => {
      const draft = { name: 'VALUE', type: fieldType, fieldType };
      expect(
        compare(draft, { name: 'VALUE', type: 'VARBINARY(MAX)' }, 'sqlserver').result.tables[0]
          ?.compareKind,
      ).toBe('synced');
      expect(
        compare(draft, { name: 'VALUE', type: 'VARBINARY', length: 2147483647 }, 'sqlserver').result
          .tables[0]?.compareKind,
      ).toBe('synced');
      expect(
        compare(draft, { name: 'VALUE', type: 'VARBINARY', length: 64 }, 'sqlserver').result
          .tables[0]?.compareKind,
      ).toBe('different');
    },
  );

  it.each(['bytes', 'file'] as const)('converges PostgreSQL %s with BYTEA', (fieldType) => {
    expect(
      compare(
        { name: 'VALUE', type: fieldType, fieldType },
        { name: 'VALUE', type: 'BYTEA' },
        'postgresql',
      ).result.tables[0]?.compareKind,
    ).toBe('synced');
  });

  it('converges SQL Server timestamp with datetime2 and distinguishes rowversion', () => {
    const draft = { name: 'VALUE', type: 'timestamp', fieldType: 'timestamp' };
    expect(
      compare(draft, { name: 'VALUE', type: 'datetime2' }, 'sqlserver').result.tables[0]
        ?.compareKind,
    ).toBe('synced');
    expect(
      compare(draft, { name: 'VALUE', type: 'BINARY', length: 8 }, 'sqlserver').result.tables[0]
        ?.compareKind,
    ).toBe('different');
  });

  it('compares PostgreSQL boolean with its current CHAR(1) definition without hiding varchar drift', () => {
    const draft = { name: 'VALUE', type: 'boolean', fieldType: 'boolean' };
    expect(
      compare(draft, { name: 'VALUE', type: 'CHAR', length: 1 }, 'postgresql').result.tables[0]
        ?.compareKind,
    ).toBe('synced');
    expect(
      compare(draft, { name: 'VALUE', type: 'VARCHAR', length: 1 }, 'postgresql').result.tables[0]
        ?.compareKind,
    ).toBe('different');
  });
  it.each(DATABASE_FIELD_TYPES)(
    'converges the published H2 %s column without changing the design code',
    (fieldType) => {
      const [type, length, scale] = h2Types[fieldType];
      const identity = fieldType === 'identity';
      const draft = {
        name: 'VALUE',
        type: fieldType,
        fieldType,
        ...(identity ? { isPrimaryKey: true, notNull: true } : {}),
      };
      const physical = {
        name: 'VALUE',
        type,
        length,
        scale,
        ...(identity ? { isPrimaryKey: true, notNull: true, autoIncrement: true } : {}),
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
