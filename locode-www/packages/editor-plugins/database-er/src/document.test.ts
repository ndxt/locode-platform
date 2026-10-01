import { describe, expect, it } from 'vitest';
import {
  ALL_DATABASE_GROUP_ID,
  createBlankDatabaseDocument,
  createEmptyDatabaseDocument,
  getVisibleDatabaseGraph,
  normalizeDatabaseDocument,
} from './document';

describe('database document helpers', () => {
  it('projects source properties and uppercases codes without changing business text or source snapshots', () => {
    const snapshot = {
      id: 'draft-source',
      tableName: 'external',
      tableLabelName: '外部MiXeD',
      tableComment: '描述MiXeD',
      deleteTagField: 'isValid=MiXeD',
      checkVersionField: 'versionId',
      fulltextSearch: 'T',
      writeOptLog: 'T',
      columns: [
        { name: 'item_code', type: 'VARCHAR', propertyName: 'itemCode', defaultValue: "'MiXeD'" },
      ],
    };
    const document = normalizeDatabaseDocument({
      type: 'database-er-module-table-design',
      format: 'unified',
      version: 2,
      resources: [{ resourceId: 'db' }],
      tables: [
        { id: 'node', resourceId: 'db', tableName: 'external', sources: { draft: snapshot } },
      ],
      graph: { tables: [{ id: 'node', position: { x: 0, y: 0 } }], groups: [], relations: [] },
    });
    expect(document.nodes[0]?.data).toMatchObject({
      tableName: 'EXTERNAL',
      tableLabelName: '外部MiXeD',
      tableComment: '描述MiXeD',
      deleteTagField: 'isValid=MiXeD',
      checkVersionField: 'versionId',
      fulltextSearch: 'T',
      writeOptLog: 'T',
      columns: [{ name: 'ITEM_CODE', propertyName: 'itemCode', defaultValue: "'MiXeD'" }],
    });
    expect(snapshot.tableName).toBe('external');
    expect(snapshot.columns[0]?.name).toBe('item_code');
  });

  it('keeps legacy empty documents blank without injecting demo content', () => {
    const document = normalizeDatabaseDocument({
      id: 'db-1',
      name: 'demo',
      nodes: [],
      edges: [],
    });

    expect(document.id).toBe('db-1');
    expect(document.name).toBe('demo');
    expect(document.databaseType).toBe('generic');
    expect(document.templateVersion).toBeUndefined();
    expect(document.groups).toEqual([]);
    expect(document.nodes).toEqual([]);
    expect(document.edges).toEqual([]);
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

  it('preserves metadata relation payload when normalizing relation edges', () => {
    const document = normalizeDatabaseDocument({
      id: 'db-relation',
      name: 'relation db',
      nodes: [
        {
          id: 'table-parent',
          type: 'table',
          position: { x: 0, y: 0 },
          data: { tableName: 'PARENT', columns: [] },
        },
        {
          id: 'table-child',
          type: 'table',
          position: { x: 320, y: 0 },
          data: { tableName: 'CHILD', columns: [] },
        },
      ],
      edges: [
        {
          id: 'edge-parent-child',
          type: 'relation',
          source: 'table-parent',
          target: 'table-child',
          data: {
            relationType: '1:N',
            metadataRelationId: 'rel-1',
            relationName: 'fk_child_parent',
            relationComment: 'child belongs to parent',
            relationDetail: { id: 'parent_id' },
          },
        },
      ],
    });

    expect(document.edges[0]?.data).toEqual({
      relationType: '1:N',
      metadataRelationId: 'rel-1',
      relationName: 'fk_child_parent',
      relationComment: 'child belongs to parent',
      relationDetail: { id: 'parent_id' },
    });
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
        data: { tableName: 'A', columns: [], groupIds: ['g-1'] },
      },
      {
        id: 'table-b',
        type: 'table',
        position: { x: 0, y: 0 },
        data: { tableName: 'B', columns: [], groupIds: ['g-2'] },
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
        data: { tableName: 'A', columns: [], groupIds: ['g-1'] },
      },
      {
        id: 'table-b',
        type: 'table',
        position: { x: 0, y: 0 },
        data: { tableName: 'B', columns: [], groupIds: ['g-1'] },
      },
      {
        id: 'table-c',
        type: 'table',
        position: { x: 0, y: 0 },
        data: { tableName: 'C', columns: [], groupIds: ['g-2'] },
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

  it('strips legacy demo-v1 seed content instead of migrating sample tables', () => {
    const document = normalizeDatabaseDocument({
      id: 'db-4',
      name: 'demo',
      templateVersion: 'demo-v1',
      groups: [{ id: 'group-organization', name: '组织架构', order: 10 }],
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

    expect(document.templateVersion).toBeUndefined();
    expect(document.groups).toEqual([]);
    expect(document.nodes).toEqual([]);
    expect(document.edges).toEqual([]);
  });

  it('strips legacy demo-v2 seed content instead of keeping sample handles', () => {
    const document = normalizeDatabaseDocument({
      id: 'db-5',
      name: 'demo',
      templateVersion: 'demo-v2',
      groups: [{ id: 'group-organization', name: '组织架构', order: 10 }],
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

    expect(document.templateVersion).toBeUndefined();
    expect(document.groups).toEqual([]);
    expect(document.nodes).toEqual([]);
    expect(document.edges).toEqual([]);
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
            groupIds: ['g-1'],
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
