import { describe, expect, it } from 'vitest';
import { migrateTableDesign } from './table-design-migration';
import { tableIdentityKey } from './table-identity';

const legacy = {
  type: 'database-er-module-table-design',
  format: 'unified',
  version: 1,
  resourceId: 'db-a',
  resourceName: '数据库 A',
  extra: { retain: true },
  graph: {
    id: 'document',
    viewport: { zoom: 0.6 },
    tables: [{ id: 'canvas', tableName: 'ORDERS', position: { x: 17, y: 23 }, groupId: 'group' }],
    relations: [{ source: 'canvas', target: 'other' }],
  },
  tables: [
    {
      id: 'canvas',
      tableName: 'ORDERS',
      extension: 'kept',
      sources: { draft: { id: 'draft-a' }, metadata: { id: 'meta-a' } },
    },
  ],
};

describe('table design V2 migration', () => {
  it('preserves independent identities, graph, snapshots and extensions without mutating the old file', () => {
    const before = JSON.stringify(legacy);
    const migrated = migrateTableDesign(legacy);
    expect(migrated.version).toBe(2);
    expect(migrated.tables[0]).toMatchObject({
      id: 'canvas',
      resourceId: 'db-a',
      extension: 'kept',
      sources: legacy.tables[0]!.sources,
    });
    expect(migrated.graph).toMatchObject(legacy.graph);
    expect(migrated.extra).toEqual({ retain: true });
    expect(JSON.stringify(legacy)).toBe(before);
    expect(migrateTableDesign(migrated)).toEqual(migrated);
  });
  it('upgrades the empty automatic binding file without inventing tables', () => {
    const result = migrateTableDesign({
      type: 'database-er-module-table-design',
      version: 1,
      managedBy: 'resource-binding',
      resourceId: 'db',
      tables: [],
      views: [],
      graph: { nodes: [], edges: [] },
    });
    expect(result.resources).toEqual([{ resourceId: 'db', resourceName: 'db' }]);
    expect(result.tables).toEqual([]);
    expect(result.managedBy).toBe('resource-binding');
  });
  it('allows two databases with the same table name while preserving separate canvas IDs', () => {
    const doc = migrateTableDesign(legacy);
    doc.resources.push({ resourceId: 'db-b', resourceName: '数据库 B' });
    doc.tables.push({ ...doc.tables[0]!, id: 'canvas-b', resourceId: 'db-b' });
    expect(migrateTableDesign(doc).tables).toHaveLength(2);
    expect(tableIdentityKey('db-a', 'orders')).not.toBe(tableIdentityKey('db-b', 'orders'));
  });
  it('refuses ambiguous resource identity and future formats', () => {
    expect(() => migrateTableDesign({ ...legacy, resourceId: '' })).toThrow('缺少数据库关联');
    expect(() => migrateTableDesign({ ...legacy, version: 3 })).toThrow('版本');
  });
});
