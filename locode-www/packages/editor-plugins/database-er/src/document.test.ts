import { describe, expect, it } from 'vitest';
import {
  ALL_DATABASE_GROUP_ID,
  createEmptyDatabaseDocument,
  getVisibleDatabaseGraph,
  normalizeDatabaseDocument,
} from './document';

describe('database document helpers', () => {
  it('normalizes legacy content and injects groups array', () => {
    const document = normalizeDatabaseDocument({
      id: 'db-1',
      name: 'demo',
      nodes: [],
      edges: [],
    });

    expect(document).toMatchObject({
      id: 'db-1',
      name: 'demo',
      groups: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });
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
