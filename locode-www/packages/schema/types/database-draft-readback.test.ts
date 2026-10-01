import { describe, expect, it } from 'vitest';
import { assertDatabaseDraftReadback } from './database-draft-readback';

describe('database draft readback', () => {
  const expected = {
    tableId: 'draft',
    serviceId: 'db',
    tableName: 'test_table',
    metadataJson: {
      columns: [{ columnName: 'id', fieldType: 'long', mandatory: true }],
      indexes: [{ indexName: 'idx_id', indexFields: ['id'] }],
    },
  };
  const actual = {
    ...expected,
    tableName: 'TEST_TABLE',
    metadataJson: {
      columns: [{ columnName: 'ID', fieldType: 'long', mandatory: true }],
      indexes: [{ indexName: 'IDX_ID', indexFields: ['ID'] }],
    },
  };
  it('accepts backend identifier normalization while still checking the saved structure', () => {
    expect(() => assertDatabaseDraftReadback(expected, actual)).not.toThrow();
    expect(() =>
      assertDatabaseDraftReadback(expected, {
        ...actual,
        metadataJson: {
          ...actual.metadataJson,
          columns: [{ columnName: 'ID', fieldType: 'string', mandatory: true }],
        },
      }),
    ).toThrow();
  });
  it('rejects wrong database/table identity and lost columns', () => {
    expect(() =>
      assertDatabaseDraftReadback(expected, { ...actual, serviceId: 'other' }),
    ).toThrow();
    expect(() =>
      assertDatabaseDraftReadback(expected, { ...actual, tableName: 'OTHER' }),
    ).toThrow();
    expect(() =>
      assertDatabaseDraftReadback(expected, { ...actual, metadataJson: { columns: [] } }),
    ).toThrow();
  });
});
