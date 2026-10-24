import { describe, expect, it } from 'vitest';
import {
  cloneDraftDatabaseSnapshot,
  createDatabaseSchemaBundle,
  syncDocumentWithSchemaBundle,
} from './adapters';
import { buildDisplayNodes, compareDatabaseSchemas } from './compare';
import { createEmptyDatabaseDocument } from './document';

describe('database schema adapters', () => {
  it('isolates runtime draft definition facts when cloning a snapshot', () => {
    const source = {
      id: 'db',
      name: 'db',
      tables: [
        {
          id: 'draft',
          tableName: 'BROKEN',
          position: { x: 0, y: 0 },
          columns: [],
          definitionIssues: [{ code: 'missing_column_name' as const, columnIndex: 1 }],
        },
      ],
    };
    const snapshot = cloneDraftDatabaseSnapshot(source);
    snapshot.tables[0]!.definitionIssues![0]!.columnIndex = 9;
    expect(source.tables[0]!.definitionIssues[0]!.columnIndex).toBe(1);
  });

  it('projects complete table properties and uppercase field codes without rewriting source values', () => {
    const table = {
      id: 'draft',
      draftFingerprint: 'opened',
      indexes: [{ indexName: 'IDX', indexType: 'NORMAL', indexFields: ['ITEM_CODE'] }],
      viewSql: 'select ITEM_CODE from SOURCE',
      resourceId: 'db',
      tableName: ' external ',
      tableLabelName: '外部MiXeD',
      tableComment: '描述MiXeD',
      deleteTagField: 'isValid=MiXeD',
      checkVersionField: 'versionId',
      fulltextSearch: 'T',
      writeOptLog: 'T',
      position: { x: 0, y: 0 },
      columns: [
        {
          name: ' item_code ',
          type: 'VARCHAR',
          propertyName: 'itemCode',
          label: '字段MiXeD',
          defaultValue: "'MiXeD'",
          raw: { columnName: 'item_code' },
        },
      ],
    };
    const bundle = createDatabaseSchemaBundle({
      draft: { id: 'db', name: 'db', tables: [table] },
      metadata: { id: 'db', name: 'db', tables: [] },
      physical: { id: 'db', name: 'db', tables: [] },
    });
    const document = syncDocumentWithSchemaBundle(createEmptyDatabaseDocument('file'), bundle);
    expect(document.nodes[0]?.data).toMatchObject({
      tableName: 'EXTERNAL',
      draftFingerprint: 'opened',
      indexes: [{ indexName: 'IDX', indexType: 'NORMAL', indexFields: ['ITEM_CODE'] }],
      viewSql: 'select ITEM_CODE from SOURCE',
      tableLabelName: '外部MiXeD',
      tableComment: '描述MiXeD',
      deleteTagField: 'isValid=MiXeD',
      checkVersionField: 'versionId',
      fulltextSearch: 'T',
      writeOptLog: 'T',
      columns: [
        {
          name: 'ITEM_CODE',
          propertyName: 'itemCode',
          label: '字段MiXeD',
          defaultValue: "'MiXeD'",
          raw: { columnName: 'item_code' },
        },
      ],
    });
    const displayed = buildDisplayNodes(
      document,
      compareDatabaseSchemas(document, bundle.metadata, { draftSnapshot: bundle.draft }),
    );
    expect(displayed[0]?.data.columns[0]).toMatchObject({
      name: 'ITEM_CODE',
      displayName: 'itemCode',
    });
    document.nodes[0]!.data.columns[0]!.raw!.columnName = 'runtime-only';
    expect(bundle.draft.tables[0]?.columns[0]?.name).toBe(' item_code ');
    expect(bundle.draft.tables[0]?.columns[0]?.raw?.columnName).toBe('item_code');
  });

  it('syncs document nodes from the union of metadata, draft and physical tables', () => {
    const document = createEmptyDatabaseDocument('demo');
    const bundle = createDatabaseSchemaBundle({
      draft: {
        id: 'draft',
        name: 'draft',
        tables: [
          {
            id: 'draft-meta-new',
            tableName: 'META_NEW',
            position: { x: 320, y: 120 },
            columns: [{ name: 'ID', type: 'VARCHAR' }],
          },
        ],
      },
      metadata: {
        id: 'metadata',
        name: 'metadata',
        tables: [
          {
            id: 'metadata-users',
            tableName: 'USERS',
            position: { x: 80, y: 120 },
            columns: [{ name: 'ID', type: 'BIGINT' }],
          },
        ],
      },
      physical: {
        id: 'physical',
        name: 'physical',
        tables: [
          {
            id: 'physical-users',
            tableName: 'USERS',
            position: { x: 160, y: 240 },
            columns: [{ name: 'ID', type: 'BIGINT' }],
          },
          {
            id: 'physical-ai-log',
            tableName: 'AI_LOG',
            position: { x: 640, y: 120 },
            columns: [{ name: 'ID', type: 'BIGINT' }],
          },
        ],
      },
    });

    const syncedDocument = syncDocumentWithSchemaBundle(document, bundle);

    expect(syncedDocument.nodes.map((node) => node.data.tableName)).toEqual([
      'USERS',
      'META_NEW',
      'AI_LOG',
    ]);
    expect(syncedDocument.nodes.map((node) => node.id)).toEqual([
      'metadata-users',
      'draft-meta-new',
      'physical-ai-log',
    ]);
  });
});
