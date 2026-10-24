import { describe, expect, it } from 'vitest';
import { createEmptyDatabaseDocument } from './document';
import { isMockDatabaseDocument, rehydrateMockDatabaseDocument } from './mock-data';
import { compareDatabaseSchemas, createMockRemoteSnapshot } from './compare';
import type { DatabaseERDocument } from './types';

function populatedDocument(name = '本地 PostgreSQL'): DatabaseERDocument {
  return {
    ...createEmptyDatabaseDocument(name, 'postgresql'),
    id: 'file-id',
    groups: [{ id: 'business', name: '业务分组', order: 1 }],
    nodes: [
      {
        id: 'table',
        type: 'table',
        position: { x: 100, y: 100 },
        data: { tableName: 'USERS', columns: [{ name: 'ID', type: 'BIGINT' }] },
      },
    ],
    edges: [{ id: 'relation', type: 'relation', source: 'table', target: 'table' }],
  };
}

describe('mock database resources', () => {
  it('rehydrates explicitly marked local mocks while preserving file identity', () => {
    const document = { ...populatedDocument(), mockResourceKey: 'local-postgresql' };
    const hydrated = rehydrateMockDatabaseDocument(document);

    expect(isMockDatabaseDocument(document)).toBe(true);
    expect(hydrated.id).toBe('file-id');
    expect(hydrated.mockResourceKey).toBe('local-postgresql');
    expect(hydrated.groups).toEqual([]);
    expect(hydrated.nodes).toEqual([]);
    expect(hydrated.edges).toEqual([]);
    expect(document.nodes).toHaveLength(1);
  });

  it.each([
    ['本地 PostgreSQL', 'postgresql'],
    ['测试 MySQL', 'mysql'],
    ['生产 MySQL', 'mysql'],
    ['集成 Oracle', 'oracle'],
  ] as const)(
    'preserves a document named %s without an explicit mock marker',
    (name, databaseType) => {
      const document = { ...populatedDocument(name), databaseType };
      expect(isMockDatabaseDocument(document)).toBe(false);
      expect(rehydrateMockDatabaseDocument(document)).toBe(document);
    },
  );

  const bindings: Array<[string, Partial<DatabaseERDocument>]> = [
    ['design identity', { docId: 'design' }],
    ['resource identity', { locodeResource: { applicationId: 'app', serviceId: 'database' } }],
    ['resource membership', { resources: [{ resourceId: 'database', resourceName: '数据库' }] }],
    ['persisted design source', { tableDesignSource: { type: 'database-er-module-table-design' } }],
    ...(['resourceId', 'draftTableId', 'metadataTableId'] as const).map(
      (key): [string, Partial<DatabaseERDocument>] => [
        `table ${key}`,
        {
          nodes: populatedDocument().nodes.map((node) => ({
            ...node,
            data: { ...node.data, [key]: 'server-identity' },
          })),
        },
      ],
    ),
  ];

  it.each(bindings)('preserves a bound document with %s even with a mock marker', (_, binding) => {
    const document = {
      ...populatedDocument(),
      mockResourceKey: 'local-postgresql',
      ...binding,
    };
    expect(isMockDatabaseDocument(document)).toBe(false);
    expect(rehydrateMockDatabaseDocument(document)).toBe(document);
    const comparison = compareDatabaseSchemas(document, createMockRemoteSnapshot(document));
    expect(comparison.draftSnapshot.source).toBe('document');
    expect(comparison.physicalDrift.source).toBe('unverified');
    expect(comparison.tables.every((table) => table.structureStatus === 'unverified')).toBe(true);
  });

  it('allows an explicitly created non-bound comparison fixture without a preset marker', () => {
    const document = populatedDocument('comparison fixture');
    const comparison = compareDatabaseSchemas(document, createMockRemoteSnapshot(document));
    expect(comparison.draftSnapshot.source).toBe('mock');
    expect(comparison.physicalDrift.source).toBe('mock');
    expect(comparison.tables[0]?.structureStatus).toBe('synced');
  });

  it('preserves an unrecognized mock marker without falling back to its name', () => {
    const document = { ...populatedDocument(), mockResourceKey: 'unknown-preset' };
    expect(isMockDatabaseDocument(document)).toBe(false);
    expect(rehydrateMockDatabaseDocument(document)).toBe(document);
  });
});
