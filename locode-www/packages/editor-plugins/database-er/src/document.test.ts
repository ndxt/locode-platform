import { describe, expect, it } from 'vitest';
import {
  ALL_DATABASE_GROUP_ID,
  createBlankDatabaseDocument,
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
    expect(document.templateVersion).toBe('demo-v3');
    expect(document.groups.map((group) => group.name)).toEqual(['组织架构', '交易订单']);
    expect(document.nodes.length).toBeGreaterThan(0);
    expect(document.edges.length).toBeGreaterThan(0);
    expect(document.edges).toContainEqual(
      expect.objectContaining({
        id: 'edge-employee-department',
        source: 'table-department',
        target: 'table-employee',
        sourceHandle: 'source-DEPARTMENT_ID',
        targetHandle: 'target-DEPARTMENT_ID',
      }),
    );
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

  it('creates blank database documents without demo groups or tables', () => {
    const document = createBlankDatabaseDocument('测试 MySQL', 'mysql');

    expect(document.name).toBe('测试 MySQL');
    expect(document.databaseType).toBe('mysql');
    expect(document.templateVersion).toBe('blank-v1');
    expect(document.groups).toEqual([]);
    expect(document.nodes).toEqual([]);
    expect(document.edges).toEqual([]);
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

  it('migrates demo-v1 relations to field-level parent-to-child edges', () => {
    const document = normalizeDatabaseDocument({
      id: 'db-4',
      name: 'demo',
      templateVersion: 'demo-v1',
      groups: [
        { id: 'group-organization', name: '组织架构', order: 10 },
      ],
      nodes: [
        {
          id: 'table-department',
          type: 'table',
          position: { x: 0, y: 0 },
          data: { tableName: 'DEPARTMENT', columns: [] },
        },
        {
          id: 'table-employee',
          type: 'table',
          position: { x: 0, y: 0 },
          data: { tableName: 'EMPLOYEE', columns: [] },
        },
      ],
      edges: [
        {
          id: 'edge-employee-department',
          type: 'relation',
          source: 'table-employee',
          target: 'table-department',
          data: { relationType: '1:N' },
        },
      ],
    });

    expect(document.templateVersion).toBe('demo-v3');
    expect(document.edges).toEqual([
      expect.objectContaining({
        id: 'edge-employee-department',
        source: 'table-department',
        target: 'table-employee',
        sourceHandle: 'source-DEPARTMENT_ID',
        targetHandle: 'target-DEPARTMENT_ID',
        data: expect.objectContaining({ relationType: '1:N' }),
      }),
    ]);
  });

  it('migrates demo-v2 relations to field-level handles without changing semantics', () => {
    const document = normalizeDatabaseDocument({
      id: 'db-5',
      name: 'demo',
      templateVersion: 'demo-v2',
      groups: [
        { id: 'group-organization', name: '组织架构', order: 10 },
      ],
      nodes: [
        {
          id: 'table-job',
          type: 'table',
          position: { x: 0, y: 0 },
          data: { tableName: 'JOB', columns: [] },
        },
        {
          id: 'table-employee',
          type: 'table',
          position: { x: 0, y: 0 },
          data: { tableName: 'EMPLOYEE', columns: [] },
        },
      ],
      edges: [
        {
          id: 'edge-employee-job',
          type: 'relation',
          source: 'table-job',
          target: 'table-employee',
          data: { relationType: '1:N' },
        },
      ],
    });

    expect(document.templateVersion).toBe('demo-v3');
    expect(document.edges).toEqual([
      expect.objectContaining({
        id: 'edge-employee-job',
        source: 'table-job',
        target: 'table-employee',
        sourceHandle: 'source-JOB_ID',
        targetHandle: 'target-JOB_ID',
        data: expect.objectContaining({ relationType: '1:N' }),
      }),
    ]);
  });

  it('strips display and runtime fields from persisted document content', () => {
    const hoverColumn = () => {};
    const document = normalizeDatabaseDocument({
      id: 'db-runtime',
      name: 'runtime-fields',
      databaseType: 'mysql',
      nodes: [
        {
          id: 'table-runtime',
          type: 'table',
          width: 320,
          selected: true,
          position: { x: 10, y: 20 },
          data: {
            tableName: 'RUNTIME_TABLE',
            groupId: 'g-1',
            schemaStatus: 'different',
            displayStatus: 'local_only',
            highlightedColumnName: 'ID',
            onHoverColumn: hoverColumn,
            columns: [
              {
                name: 'ID',
                type: 'INT',
                isPrimaryKey: true,
                displayStatus: 'local_only',
                isProjected: true,
              },
            ],
          },
        },
      ],
      edges: [
        {
          id: 'edge-runtime',
          type: 'relation',
          source: 'table-runtime',
          target: 'table-runtime',
          data: {
            relationType: '1:N',
            isEmphasized: true,
          },
        },
      ],
    });

    expect(document.nodes[0]?.data).not.toHaveProperty('schemaStatus');
    expect(document.nodes[0]?.data).not.toHaveProperty('displayStatus');
    expect(document.nodes[0]?.data).not.toHaveProperty('highlightedColumnName');
    expect(document.nodes[0]?.data).not.toHaveProperty('onHoverColumn');
    expect(document.nodes[0]?.data.columns[0]).not.toHaveProperty('displayStatus');
    expect(document.nodes[0]?.data.columns[0]).not.toHaveProperty('isProjected');
    expect(document.edges[0]?.data).toEqual({ relationType: '1:N' });
    expect(document.nodes[0]).not.toHaveProperty('width');
    expect(document.nodes[0]).not.toHaveProperty('selected');
  });
});
