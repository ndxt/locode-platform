import { describe, expect, it } from 'vitest';
import {
  createDatabaseSchemaBundle,
  createDatabaseSchemaApplyRequest,
  normalizeDatabaseSchemaReadResponseDto,
  syncDocumentWithSchemaBundle,
  toRemoteDatabaseSnapshot,
} from './adapters';
import { buildDisplayNodes, compareDatabaseSchemas, createMockRemoteSnapshot } from './compare';
import { createEmptyDatabaseDocument } from './document';

describe('database schema adapters', () => {
  it('projects complete table properties and uppercase field codes without rewriting source values', () => {
    const table = {
      id: 'draft',
      resourceId: 'db',
      tableName: 'external',
      tableLabelName: '外部MiXeD',
      tableComment: '描述MiXeD',
      deleteTagField: 'isValid=MiXeD',
      checkVersionField: 'versionId',
      fulltextSearch: 'T',
      writeOptLog: 'T',
      position: { x: 0, y: 0 },
      columns: [
        {
          name: 'item_code',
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
    expect(bundle.draft.tables[0]?.columns[0]?.name).toBe('item_code');
  });

  it('normalizes different wire payload styles into the same remote snapshot', () => {
    const camelPayload = {
      id: 'remote-1',
      name: '订单库',
      databaseType: 'mysql',
      tables: [
        {
          id: 'table-1',
          tableName: 'CUSTOMER',
          groupIds: ['group-trade'],
          position: { x: 10, y: 20 },
          columns: [
            {
              name: 'CUSTOMER_ID',
              type: 'INT',
              isPrimaryKey: true,
              notNull: true,
              autoIncrement: true,
              comment: '客户主键',
            },
          ],
        },
      ],
    };

    const snakePayload = {
      schema_id: 'remote-1',
      schema_name: '订单库',
      db_type: 'mysql',
      table_list: [
        {
          table_id: 'table-1',
          table_name: 'CUSTOMER',
          group_ids: ['group-trade'],
          pos_x: 10,
          pos_y: 20,
          fields: [
            {
              column_name: 'CUSTOMER_ID',
              column_type: 'INT',
              is_primary_key: 1,
              is_not_null: 'Y',
              is_auto_increment: 'true',
              column_comment: '客户主键',
            },
          ],
        },
      ],
    };

    const camelSnapshot = toRemoteDatabaseSnapshot(
      normalizeDatabaseSchemaReadResponseDto(camelPayload),
    );
    const snakeSnapshot = toRemoteDatabaseSnapshot(
      normalizeDatabaseSchemaReadResponseDto(snakePayload),
    );

    const stripRaw = (value: unknown): unknown => {
      if (Array.isArray(value)) {
        return value.map(stripRaw);
      }
      if (value && typeof value === 'object') {
        return Object.fromEntries(
          Object.entries(value)
            .filter(([key]) => key !== 'raw')
            .map(([key, entry]) => [key, stripRaw(entry)]),
        );
      }
      return value;
    };

    expect(stripRaw(camelSnapshot)).toEqual(stripRaw(snakeSnapshot));
    expect(camelSnapshot.tables[0]?.columns[0]?.raw).toEqual(camelPayload.tables[0]?.columns[0]);
    expect(snakeSnapshot.tables[0]?.columns[0]?.raw).toEqual(snakePayload.table_list[0]?.fields[0]);
  });

  it('builds a stable apply request from the persistent document and compare result', () => {
    const document = createEmptyDatabaseDocument('demo');
    document.nodes = [
      {
        id: 'table-users',
        type: 'table',
        position: { x: 0, y: 0 },
        data: {
          tableName: 'USERS',
          columns: [{ name: 'ID', type: 'BIGINT', isPrimaryKey: true }],
        },
      },
    ];
    const compareResult = compareDatabaseSchemas(document, createMockRemoteSnapshot(document));
    const applyRequest = createDatabaseSchemaApplyRequest(document, compareResult);

    expect(applyRequest.id).toBe(document.id);
    expect(applyRequest.name).toBe(document.name);
    expect(applyRequest.tables.length).toBeGreaterThan(0);
    expect(
      applyRequest.tables.every((table) =>
        table.columns.every((column) => !('displayStatus' in column)),
      ),
    ).toBe(true);
    expect(applyRequest.pushPreview).toEqual(compareResult.pushPreview);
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
