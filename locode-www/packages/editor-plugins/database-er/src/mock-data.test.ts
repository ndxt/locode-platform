import { describe, expect, it } from 'vitest';
import { createEmptyDatabaseDocument } from './document';
import { isMockDatabaseDocument, rehydrateMockDatabaseDocument } from './mock-data';

describe('mock database resources', () => {
  it('rehydrates mock documents back to the blank code baseline while preserving file identity', () => {
    const mutatedDocument = {
      ...createEmptyDatabaseDocument('本地 PostgreSQL', 'postgresql'),
      id: 'mock-file-id',
      name: '本地 PostgreSQL',
      groups: [{ id: 'legacy-group', name: '业务分组', order: 1 }],
      edges: [],
    };

    const hydratedDocument = rehydrateMockDatabaseDocument(mutatedDocument);

    expect(hydratedDocument.id).toBe('mock-file-id');
    expect(hydratedDocument.name).toBe('本地 PostgreSQL');
    expect(hydratedDocument.groups).toEqual([]);
    expect(hydratedDocument.nodes).toEqual([]);
    expect(hydratedDocument.edges).toEqual([]);
  });

  it('rehydrates legacy production mysql documents into an empty test mysql baseline', () => {
    const hydratedDocument = rehydrateMockDatabaseDocument({
      ...createEmptyDatabaseDocument('生产 MySQL', 'mysql'),
      id: 'mock-mysql-id',
      name: '生产 MySQL',
      mockResourceKey: undefined,
      mockResourceVersion: undefined,
      groups: [{ id: 'legacy-group', name: '组织架构', order: 10 }],
      nodes: [
        {
          id: 'legacy-table',
          type: 'table',
          position: { x: 100, y: 100 },
          data: {
            tableName: 'LEGACY_TABLE',
            groupIds: ['legacy-group'],
            columns: [],
          },
        },
      ],
      edges: [
        {
          id: 'legacy-edge',
          type: 'relation',
          source: 'legacy-table',
          target: 'legacy-table',
        },
      ],
    });

    expect(hydratedDocument.id).toBe('mock-mysql-id');
    expect(hydratedDocument.name).toBe('测试 MySQL');
    expect(hydratedDocument.mockResourceKey).toBe('production-mysql');
    expect(hydratedDocument.mockResourceVersion).toBe('mock-db-v2');
    expect(hydratedDocument.groups).toEqual([]);
    expect(hydratedDocument.nodes).toEqual([]);
    expect(hydratedDocument.edges).toEqual([]);
  });

  it('recognizes legacy mock documents by name and type even before mock metadata existed', () => {
    const legacyDocument = {
      ...createEmptyDatabaseDocument('生产 MySQL', 'mysql'),
      name: '生产 MySQL',
      mockResourceKey: undefined,
      mockResourceVersion: undefined,
    };

    expect(isMockDatabaseDocument(legacyDocument)).toBe(true);
    expect(rehydrateMockDatabaseDocument(legacyDocument).mockResourceKey).toBeDefined();
  });
});
