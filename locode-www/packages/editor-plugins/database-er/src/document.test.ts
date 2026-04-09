import { describe, expect, it } from 'vitest';
import {
  ALL_DATABASE_GROUP_ID,
  createEmptyDatabaseDocument,
  getVisibleDatabaseGraph,
  normalizeDatabaseDocument,
} from './document';

describe('database document helpers', () => {
  it('injects demo content for legacy empty documents', () => {
    const document = normalizeDatabaseDocument({
      id: 'db-1',
      name: 'demo',
      nodes: [],
      edges: [],
    });

    expect(document.id).toBe('db-1');
    expect(document.name).toBe('demo');
    expect(document.databaseType).toBe('generic');
    expect(document.templateVersion).toBe('demo-v1');
    expect(document.groups.map((group) => group.name)).toEqual(['组织架构', '交易订单']);
    expect(document.nodes.length).toBeGreaterThan(0);
    expect(document.edges.length).toBeGreaterThan(0);
  });

  it('preserves existing document content without forcing demo seed', () => {
    const document = normalizeDatabaseDocument({
      id: 'db-2',
      name: 'custom',
      nodes: [
        {
          id: 'table-a',
          type: 'table',
          position: { x: 0, y: 0 },
          data: { tableName: 'A', columns: [] },
        },
      ],
      edges: [],
      databaseType: 'oracle',
    });

    expect(document.id).toBe('db-2');
    expect(document.name).toBe('custom');
    expect(document.databaseType).toBe('oracle');
    expect(document.templateVersion).toBeUndefined();
    expect(document.nodes.map((node) => node.id)).toEqual(['table-a']);
  });

  it('infers database type from legacy names when explicit metadata is missing', () => {
    const document = normalizeDatabaseDocument({
      id: 'db-3',
      name: 'PostgreSQL 订单库',
      nodes: [
        {
          id: 'table-a',
          type: 'table',
          position: { x: 0, y: 0 },
          data: { tableName: 'A', columns: [] },
        },
      ],
      edges: [],
    });

    expect(document.databaseType).toBe('postgresql');
  });

  it('returns the full graph for the virtual all group', () => {
    const document = createEmptyDatabaseDocument('demo');
    document.nodes = [
      {
        id: 'table-a',
        type: 'table',
        position: { x: 0, y: 0 },
        data: { tableName: 'A', columns: [], groupId: 'g-1' },
      },
      {
        id: 'table-b',
        type: 'table',
        position: { x: 0, y: 0 },
        data: { tableName: 'B', columns: [], groupId: 'g-2' },
      },
    ];
    document.edges = [
      {
        id: 'edge-a-b',
        type: 'relation',
        source: 'table-a',
        target: 'table-b',
      },
    ];

    const graph = getVisibleDatabaseGraph(document, ALL_DATABASE_GROUP_ID);
    expect(graph.nodes).toHaveLength(2);
    expect(graph.edges).toHaveLength(1);
  });

  it('filters nodes and edges by group membership', () => {
    const document = createEmptyDatabaseDocument('demo');
    document.nodes = [
      {
        id: 'table-a',
        type: 'table',
        position: { x: 0, y: 0 },
        data: { tableName: 'A', columns: [], groupId: 'g-1' },
      },
      {
        id: 'table-b',
        type: 'table',
        position: { x: 0, y: 0 },
        data: { tableName: 'B', columns: [], groupId: 'g-1' },
      },
      {
        id: 'table-c',
        type: 'table',
        position: { x: 0, y: 0 },
        data: { tableName: 'C', columns: [], groupId: 'g-2' },
      },
    ];
    document.edges = [
      {
        id: 'edge-a-b',
        type: 'relation',
        source: 'table-a',
        target: 'table-b',
      },
      {
        id: 'edge-a-c',
        type: 'relation',
        source: 'table-a',
        target: 'table-c',
      },
    ];

    const graph = getVisibleDatabaseGraph(document, 'g-1');
    expect(graph.nodes.map((node) => node.id)).toEqual(['table-a', 'table-b']);
    expect(graph.edges.map((edge) => edge.id)).toEqual(['edge-a-b']);
  });
});
