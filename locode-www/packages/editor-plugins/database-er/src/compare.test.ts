import { describe, expect, it } from 'vitest';
import {
  applyPullToDocument,
  applyPushToRemoteSnapshot,
  buildDisplayNodes,
  compareDatabaseSchemas,
  computePhysicalDrift,
  createMockRemoteSnapshot,
} from './compare';
import {
  ALL_DATABASE_GROUP_ID,
  createBlankDatabaseDocument,
  createEmptyDatabaseDocument,
  getVisibleDatabaseGraph,
} from './document';

describe('database compare helpers', () => {
  it('builds mock compare result with all schema states', () => {
    const document = createEmptyDatabaseDocument('demo');
    const compareResult = compareDatabaseSchemas(document, createMockRemoteSnapshot(document));

    expect(compareResult.tables.some((table) => table.status === 'synced')).toBe(true);
    expect(compareResult.tables.some((table) => table.status === 'remote_only')).toBe(true);
    expect(compareResult.tables.some((table) => table.status === 'local_only')).toBe(true);
    expect(compareResult.tables.some((table) => table.status === 'different')).toBe(true);
  });

  it('projects remote only tables into display nodes', () => {
    const document = createEmptyDatabaseDocument('demo');
    const compareResult = compareDatabaseSchemas(document, createMockRemoteSnapshot(document));
    const displayNodes = buildDisplayNodes(document, compareResult);

    expect(displayNodes.some((node) => (
      node.data.tableName === 'LOCATION'
      && node.data.schemaStatus === 'remote_only'
      && node.data.displayStatus === 'remote_missing'
    ))).toBe(true);
    expect(displayNodes.some((node) => (
      node.data.tableName === 'ARCHIVE_LOG'
      && node.data.schemaStatus === 'remote_only'
      && node.data.displayStatus === 'deleted_intent'
    ))).toBe(true);
  });

  it('places remote only projection next to nodes in the same group', () => {
    const document = createEmptyDatabaseDocument('demo');
    const compareResult = compareDatabaseSchemas(document, createMockRemoteSnapshot(document));
    const displayNodes = buildDisplayNodes(document, compareResult);
    const remoteLocation = displayNodes.find((node) => node.data.tableName === 'LOCATION');
    const tradeNodes = document.nodes.filter((node) => node.data.groupId === 'group-trade');
    const maxTradeX = Math.max(...tradeNodes.map((node) => node.position.x));
    const maxTradeY = Math.max(...tradeNodes.map((node) => node.position.y));

    expect(remoteLocation).toBeDefined();
    expect(remoteLocation?.position).toEqual({
      x: maxTradeX + 360,
      y: maxTradeY,
    });
  });

  it('keeps remote only tables visible in the all-group graph', () => {
    const document = createEmptyDatabaseDocument('demo');
    const compareResult = compareDatabaseSchemas(document, createMockRemoteSnapshot(document));
    const displayDocument = {
      ...document,
      nodes: buildDisplayNodes(document, compareResult),
    };
    const visibleGraph = getVisibleDatabaseGraph(displayDocument, ALL_DATABASE_GROUP_ID);

    expect(visibleGraph.nodes.some((node) => node.data.tableName === 'LOCATION')).toBe(true);
  });

  it('projects remote only fields into different tables for display', () => {
    const document = createEmptyDatabaseDocument('demo');
    const compareResult = compareDatabaseSchemas(document, createMockRemoteSnapshot(document));
    const displayNodes = buildDisplayNodes(document, compareResult);
    const salesOrder = displayNodes.find((node) => node.data.tableName === 'SALES_ORDER');
    const employee = displayNodes.find((node) => node.data.tableName === 'EMPLOYEE');
    const archiveLog = displayNodes.find((node) => node.data.tableName === 'ARCHIVE_LOG');

    const orderStatus = salesOrder?.data.columns.find((column) => column.name === 'ORDER_STATUS');
    const paymentChannel = salesOrder?.data.columns.find((column) => column.name === 'PAYMENT_CHANNEL');
    const phoneExt = employee?.data.columns.find((column) => column.name === 'PHONE_EXT');
    const legacyEmpNo = employee?.data.columns.find((column) => column.name === 'LEGACY_EMP_NO');

    expect(orderStatus).toBeDefined();
    expect(orderStatus?.schemaStatus).toBe('remote_only');
    expect(orderStatus?.displayStatus).toBe('deleted_intent');
    expect(orderStatus?.isProjected).toBe(true);
    expect(paymentChannel?.displayStatus).toBe('remote_missing');
    expect(phoneExt).toBeDefined();
    expect(phoneExt?.schemaStatus).toBe('remote_only');
    expect(phoneExt?.displayStatus).toBe('remote_missing');
    expect(phoneExt?.isProjected).toBe(true);
    expect(legacyEmpNo?.displayStatus).toBe('deleted_intent');
    expect(archiveLog?.data.displayStatus).toBe('deleted_intent');
    expect(archiveLog?.data.columns.every((column) => column.displayStatus === 'deleted_intent')).toBe(true);
  });

  it('keeps display-only status fields out of the source document', () => {
    const document = createEmptyDatabaseDocument('demo');
    const compareResult = compareDatabaseSchemas(document, createMockRemoteSnapshot(document));

    void buildDisplayNodes(document, compareResult);

    expect(document.nodes.every((node) => !('displayStatus' in node.data))).toBe(true);
    expect(document.nodes.every((node) => node.data.columns.every((column) => !('displayStatus' in column)))).toBe(true);
  });

  it('pull merges remote-only fields while keeping local-only fields', () => {
    const document = createEmptyDatabaseDocument('demo');
    const compareResult = compareDatabaseSchemas(document, createMockRemoteSnapshot(document));
    const pulledDocument = applyPullToDocument(document, compareResult);
    const employee = pulledDocument.nodes.find((node) => node.data.tableName === 'EMPLOYEE');

    expect(employee?.data.columns.some((column) => column.name === 'PHONE_EXT')).toBe(true);
    expect(employee?.data.columns.some((column) => column.name === 'EMAIL')).toBe(true);
    expect(employee?.data.columns.find((column) => column.name === 'EMPLOYEE_NAME')?.type).toBe('VARCHAR(120)');
  });

  it('push writes local-only and different changes into remote snapshot', () => {
    const document = createEmptyDatabaseDocument('demo');
    const compareResult = compareDatabaseSchemas(document, createMockRemoteSnapshot(document));
    const pushedSnapshot = applyPushToRemoteSnapshot(document, compareResult.metadataSnapshot, compareResult);
    const orderItem = pushedSnapshot.tables.find((table) => table.tableName === 'ORDER_ITEM');
    const salesOrder = pushedSnapshot.tables.find((table) => table.tableName === 'SALES_ORDER');

    expect(orderItem).toBeDefined();
    expect(salesOrder?.columns.some((column) => column.name === 'SALES_ID')).toBe(true);
    expect(salesOrder?.columns.find((column) => column.name === 'ORDER_AMOUNT')?.type).toBe('DECIMAL(10,2)');
  });

  it('keeps the test mysql mock remote snapshot empty for a blank baseline', () => {
    const document = {
      ...createBlankDatabaseDocument('测试 MySQL', 'mysql'),
      mockResourceKey: 'production-mysql' as const,
      mockResourceVersion: 'mock-db-v2',
    };

    const remoteSnapshot = createMockRemoteSnapshot(document);
    const compareResult = compareDatabaseSchemas(document, remoteSnapshot);

    expect(remoteSnapshot.tables).toEqual([]);
    expect(compareResult.tables).toEqual([]);
    expect(compareResult.pullPreview).toEqual([]);
    expect(compareResult.pushPreview).toEqual([]);
  });

  it('computes physical drift with case-insensitive table matching and column-level differences', () => {
    const drift = computePhysicalDrift(
      {
        id: 'meta-1',
        name: 'metadata',
        tables: [
          {
            id: 'table-1',
            tableName: 'AI_LOGS',
            position: { x: 0, y: 0 },
            columns: [
              { name: 'ID', type: 'string(100)', isPrimaryKey: true, notNull: true },
              { name: 'LOG_TYPE', type: 'string(100)', notNull: true },
            ],
          },
        ],
      },
      {
        tables: [
          {
            id: 'svc-1:ai_logs',
            tableName: 'ai_logs',
            position: { x: 0, y: 0 },
            columns: [
              {
                name: 'id',
                type: 'string(100)',
                fieldType: 'string',
                columnType: 'VARCHAR',
                maxLength: 100,
                isPrimaryKey: true,
                notNull: true,
              },
              {
                name: 'physical_only_column',
                type: 'string(50)',
                fieldType: 'string',
                columnType: 'VARCHAR',
                maxLength: 50,
              },
            ],
          },
        ],
      },
    );

    expect(drift.matchedCount).toBe(0);
    expect(drift.driftedTableCount).toBe(1);
    expect(drift.driftedColumnCount).toBe(2);
    expect(drift.tables[0]?.tableName).toBe('AI_LOGS');
    expect(drift.tables[0]?.status).toBe('different');
    expect(drift.tables[0]?.columns.map((column) => `${column.columnName}:${column.status}`)).toEqual([
      'ID:matched',
      'LOG_TYPE:metadata_missing_in_physical',
      'physical_only_column:physical_only',
    ]);
  });
});
