import { describe, expect, it } from 'vitest';
import {
  applyPullToDocument,
  applyPushToRemoteSnapshot,
  buildDisplayNodes,
  compareDatabaseSchemas,
  createMockRemoteSnapshot,
} from './compare';
import { createEmptyDatabaseDocument } from './document';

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
      node.data.tableName === 'LOCATION' && node.data.schemaStatus === 'remote_only'
    ))).toBe(true);
  });

  it('projects remote only fields into different tables for display', () => {
    const document = createEmptyDatabaseDocument('demo');
    const compareResult = compareDatabaseSchemas(document, createMockRemoteSnapshot(document));
    const displayNodes = buildDisplayNodes(document, compareResult);
    const salesOrder = displayNodes.find((node) => node.data.tableName === 'SALES_ORDER');
    const employee = displayNodes.find((node) => node.data.tableName === 'EMPLOYEE');

    const orderStatus = salesOrder?.data.columns.find((column) => column.name === 'ORDER_STATUS');
    const phoneExt = employee?.data.columns.find((column) => column.name === 'PHONE_EXT');

    expect(orderStatus).toBeDefined();
    expect(orderStatus?.schemaStatus).toBe('remote_only');
    expect(orderStatus?.isProjected).toBe(true);
    expect(phoneExt).toBeDefined();
    expect(phoneExt?.schemaStatus).toBe('remote_only');
    expect(phoneExt?.isProjected).toBe(true);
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
    const pushedSnapshot = applyPushToRemoteSnapshot(document, compareResult.remoteSnapshot, compareResult);
    const orderItem = pushedSnapshot.tables.find((table) => table.tableName === 'ORDER_ITEM');
    const salesOrder = pushedSnapshot.tables.find((table) => table.tableName === 'SALES_ORDER');

    expect(orderItem).toBeDefined();
    expect(salesOrder?.columns.some((column) => column.name === 'SALES_ID')).toBe(true);
    expect(salesOrder?.columns.find((column) => column.name === 'ORDER_AMOUNT')?.type).toBe('DECIMAL(10,2)');
  });
});
