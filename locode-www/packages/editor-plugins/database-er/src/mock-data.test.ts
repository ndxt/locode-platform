import { describe, expect, it } from 'vitest';
import {
  createMockDatabaseResources,
  isMockDatabaseDocument,
  rehydrateMockDatabaseDocument,
} from './mock-data';

describe('mock database resources', () => {
  it('marks built-in resources as code-backed mock documents', () => {
    const resources = createMockDatabaseResources();

    expect(resources).toHaveLength(3);
    expect(resources.every((resource) => isMockDatabaseDocument(resource.content))).toBe(true);
    expect(
      resources.every((resource) => resource.content.mockResourceVersion === 'mock-db-v2'),
    ).toBe(true);
    expect(resources.every((resource) => resource.content.groups.length === 0)).toBe(true);
    expect(resources.every((resource) => resource.content.nodes.length === 0)).toBe(true);
    expect(resources.every((resource) => resource.content.edges.length === 0)).toBe(true);
  });

  it('rehydrates mock documents back to the blank code baseline while preserving file identity', () => {
    const resource = createMockDatabaseResources().find((item) => item.key === 'local-postgresql')!;
    const mutatedDocument = {
      ...resource.content,
      id: 'mock-file-id',
      name: '本地 PostgreSQL',
      nodes: resource.content.nodes.slice(0, 2),
      groups: resource.content.groups.slice(0, 1),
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
    const resource = createMockDatabaseResources().find((item) => item.key === 'production-mysql')!;
    const hydratedDocument = rehydrateMockDatabaseDocument({
      ...resource.content,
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
    const resource = createMockDatabaseResources().find((item) => item.key === 'production-mysql')!;
    const legacyDocument = {
      ...resource.content,
      name: '生产 MySQL',
      mockResourceKey: undefined,
      mockResourceVersion: undefined,
    };

    expect(isMockDatabaseDocument(legacyDocument)).toBe(true);
    expect(rehydrateMockDatabaseDocument(legacyDocument).mockResourceKey).toBeDefined();
  });
});
