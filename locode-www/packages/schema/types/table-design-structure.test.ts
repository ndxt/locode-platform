import { describe, expect, it } from 'vitest';
import {
  collectDraftTableDefinitionIssues,
  collectTableDesignStructureIssues,
} from './table-design-structure';

const envelope = () => ({
  type: 'database-er-module-table-design',
  version: 2,
  format: 'unified',
  resources: [{ resourceId: 'TestOnt01:H2' }],
  tables: [
    {
      id: 'local-canvas',
      resourceId: 'TestOnt01:H2',
      tableName: 'PROBE',
      sources: {
        draft: {
          id: 'actual-draft',
          draftFingerprint: 'actual-fingerprint',
          columns: [
            { name: 'ID', type: 'string', length: 32, isPrimaryKey: true, notNull: true },
            { name: 'NAME', type: 'string', length: 100 },
          ],
        },
      },
    },
  ],
  graph: {
    tables: [{ id: 'local-canvas', position: { x: 80, y: 80 } }],
    tableIds: ['local-canvas'],
  },
  extension: { untouched: true },
});

describe('draft table definition diagnostics', () => {
  it('distinguishes confirmed empty tables from views and unread column collections', () => {
    expect(collectDraftTableDefinitionIssues({ columns: [] })).toEqual([{ code: 'no_columns' }]);
    expect(collectDraftTableDefinitionIssues({ columns: [], tableType: 'V' })).toEqual([]);
    expect(collectDraftTableDefinitionIssues({ columns: [], complete: false })).toEqual([]);
    for (const columns of [undefined, null, {}])
      expect(collectDraftTableDefinitionIssues({ columns })).toEqual([]);
  });

  it('accepts composite primary keys but does not infer a primary key from identity generation', () => {
    expect(
      collectDraftTableDefinitionIssues({
        columns: [
          { name: 'TENANT', type: 'string', isPrimaryKey: true },
          { name: 'ID', type: 'integer', isPrimaryKey: true },
        ],
      }),
    ).toEqual([]);
    const columns = [{ name: 'ID', type: 'integer', autoIncrement: true }];
    expect(collectDraftTableDefinitionIssues({ columns })).toEqual([
      { code: 'missing_primary_key' },
    ]);
    expect(collectDraftTableDefinitionIssues({ columns, tableType: 'V' })).toEqual([]);
    expect(collectDraftTableDefinitionIssues({ columns, complete: false })).toEqual([]);
  });

  it('retains individual malformed row facts and normalized duplicates without rewriting input', () => {
    const columns = [
      { name: 'ID', type: 'string', isPrimaryKey: true },
      { name: ' ', type: 'string' },
      { name: 'MISSING_TYPE' },
      { name: 'id', type: 'string' },
      null,
    ];
    const before = JSON.stringify(columns);
    const expected = [
      { code: 'missing_column_name', columnIndex: 1 },
      { code: 'missing_column_type', columnIndex: 2, columnName: 'MISSING_TYPE' },
      { code: 'duplicate_column_name', columnIndex: 3, columnName: 'id' },
      { code: 'missing_column_name', columnIndex: 4 },
      { code: 'missing_column_type', columnIndex: 4 },
    ];
    expect(collectDraftTableDefinitionIssues({ columns })).toEqual(expected);
    expect(collectDraftTableDefinitionIssues({ columns, complete: false, tableType: 'V' })).toEqual(
      expected,
    );
    expect(JSON.stringify(columns)).toBe(before);
  });

  it('leaves the existing save gate and its canonical-column diagnostics unchanged', () => {
    const value = envelope();
    value.tables[0]!.sources.draft.columns = [];
    expect(collectTableDesignStructureIssues(value)).toEqual([]);
    value.tables[0]!.sources.draft.columns = [
      { name: 'ID' },
      { name: 'id', type: 'string' },
      { name: 'ID', type: 'integer' },
    ] as never;
    expect(collectTableDesignStructureIssues(value)).toEqual([
      {
        code: 'TABLE_DESIGN_STRUCTURE_INVALID',
        target: 'tables[0].sources.draft.columns[0]',
        message:
          'Source columns use canonical ColumnDef name/type; live input aliases are not snapshots.',
      },
      {
        code: 'TABLE_DESIGN_STRUCTURE_INVALID',
        target: 'tables[0].sources.draft.columns[2]',
        message: 'Normalized column names must be unique.',
      },
    ]);
    value.tables[0]!.sources.draft.columns = [{ name: 'ID', type: 'string' }] as never;
    expect(collectTableDesignStructureIssues(value)).toEqual([]);
  });
});

describe('current tableDesign source structure', () => {
  it.each(['draft', 'metadata', 'physical'])(
    'preserves signed native numeric scales in %s sources',
    (kind) => {
      const value = envelope();
      const columns = [
        {
          name: 'UNSPECIFIED_NUMBER',
          type: 'NUMBER',
          length: 0,
          scale: -127,
          raw: { scale: -127 },
        },
        { name: 'ROUNDED_NUMBER', type: 'NUMBER', length: 10, scale: -2, raw: { scale: -2 } },
      ];
      value.tables[0]!.sources = { [kind]: { id: 'native-source', columns } } as never;
      const before = JSON.stringify(value);
      expect(collectTableDesignStructureIssues(value)).toEqual([]);
      expect(JSON.stringify(value)).toBe(before);
    },
  );
  it('still rejects negative lengths and non-integer or unsafe source sizing', () => {
    for (const [field, amount] of [
      ['length', -1],
      ['scale', -1.5],
      ['scale', '-127'],
      ['scale', Number.MIN_SAFE_INTEGER - 1],
      ['scale', Number.POSITIVE_INFINITY],
    ] as const) {
      const value = envelope();
      Object.assign(value.tables[0]!.sources.draft.columns[0]!, { [field]: amount });
      expect(collectTableDesignStructureIssues(value).map((issue) => issue.target)).toContain(
        `tables[0].sources.draft.columns[0].${field}`,
      );
    }
  });
  it('preserves complete canonical source bytes and declares no native existence proof', () => {
    const value = envelope();
    const before = JSON.stringify(value);
    expect(collectTableDesignStructureIssues(value)).toEqual([]);
    expect(JSON.stringify(value)).toBe(before);
    value.tables[0]!.sources.draft.id = 'not-a-real-native-id';
    // Only the independently reading native gate may decide existence.
    expect(collectTableDesignStructureIssues(value)).toEqual([]);
  });
  it('rejects the observed misplaced columns and graph substitute', () => {
    const value = envelope();
    Object.assign(value.tables[0]!, { columns: [{ columnName: 'ID', fieldType: 'string' }] });
    Object.assign(value.graph.tables[0]!, { data: { columns: [] } });
    expect(collectTableDesignStructureIssues(value).map((i) => i.target)).toEqual(
      expect.arrayContaining(['tables[0].columns', 'graph.tables[0].data.columns']),
    );
  });
  it('rejects native input aliases that would be silently dropped by rendering', () => {
    const value = envelope();
    value.tables[0]!.sources.draft.columns = [{ columnName: 'ID', fieldType: 'string' }] as never;
    expect(collectTableDesignStructureIssues(value)).not.toEqual([]);
  });
  it('rejects normalized duplicates and malformed constraints without rewriting either value', () => {
    const value = envelope();
    value.tables[0]!.sources.draft.columns[1]!.name = 'id';
    Object.assign(value.tables[0]!.sources.draft.columns[0]!, { notNull: 'true' });
    const before = JSON.stringify(value);
    expect(collectTableDesignStructureIssues(value)).not.toEqual([]);
    expect(JSON.stringify(value)).toBe(before);
  });
  it('rejects a present non-array graph table list consistently with the native guard', () => {
    const value = envelope();
    Object.assign(value.graph, { tables: {} });
    expect(collectTableDesignStructureIssues(value).map((i) => i.target)).toContain('graph.tables');
  });
  it('distinguishes offline local nodes from a current live V2 envelope', () => {
    expect(collectTableDesignStructureIssues({ id: 'offline', nodes: [], edges: [] })).not.toEqual(
      [],
    );
  });
  it('allows an unchanged thin historical source to reach the native delta gate', () => {
    const value = envelope();
    delete (value.tables[0]!.sources.draft as Record<string, unknown>).columns;
    expect(collectTableDesignStructureIssues(value)).toEqual([]);
    // New/changed thin snapshots are rejected by the native identity/columns/fingerprint gate,
    // while old exact snapshots remain comparison baselines. This is not a live-proof assertion.
  });
});
