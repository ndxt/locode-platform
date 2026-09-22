import { describe, expect, it } from 'vitest';
import { compareDatabaseSchemas, computePhysicalDrift } from '../compare';
import type { DatabaseERDocument, MetadataDatabaseSnapshot } from '../types';
import { resolveTableDataSource } from './er-table-data-source';

const document: DatabaseERDocument = { id: 'db', name: 'DB', nodes: [], edges: [], groups: [] };
const table = {
  id: 'published-1',
  tableName: 'apply_userinfo',
  columns: [],
  position: { x: 0, y: 0 },
};
const metadata: MetadataDatabaseSnapshot = { id: 'db', name: 'DB', tables: [table] };
const result = () =>
  compareDatabaseSchemas(document, metadata, {
    physicalDrift: computePhysicalDrift(metadata, { tables: [{ ...table, id: 'physical-id' }] }),
  });

describe('resolveTableDataSource', () => {
  it('uses published metadata even without a compare row or with different casing', () => {
    const comparison = result();
    comparison.tables = [];
    expect(resolveTableDataSource(comparison, ' APPLY_USERINFO ').tableId).toBe('published-1');
  });
  it('never substitutes a physical or draft identity for missing metadata', () => {
    const comparison = result();
    comparison.metadataSnapshot.tables = [];
    expect(resolveTableDataSource(comparison, 'APPLY_USERINFO')).toMatchObject({
      reason: expect.stringContaining('不代表表内没有数据'),
    });
    expect(resolveTableDataSource(comparison, 'APPLY_USERINFO').tableId).toBeUndefined();
  });
  it('rejects ambiguous metadata names', () => {
    const comparison = result();
    comparison.metadataSnapshot.tables.push({
      ...table,
      id: 'another',
      tableName: 'APPLY_USERINFO',
    });
    expect(resolveTableDataSource(comparison, 'APPLY_USERINFO').reason).toContain('多份');
  });
  it('reports a missing physical table separately from empty data', () => {
    const comparison = result();
    comparison.physicalDrift = computePhysicalDrift(metadata, { tables: [] });
    expect(resolveTableDataSource(comparison, 'APPLY_USERINFO').reason).toContain(
      '未找到对应的物理表',
    );
  });
});
