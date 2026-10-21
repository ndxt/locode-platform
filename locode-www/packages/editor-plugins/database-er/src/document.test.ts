import { describe, expect, it } from 'vitest';
import { serializeDesignDocument } from './design-document-save';
import {
  ALL_DATABASE_GROUP_ID,
  createEmptyDatabaseDocument,
  getVisibleDatabaseGraph,
  normalizeDatabaseDocument,
} from './document';

describe('database document helpers', () => {
  it('opens and serializes Oracle numeric source scales without changing the stored snapshot or layout', () => {
    const physical = {
      id: 'oracle-db:ORDERS',
      columns: [{ name: 'ID', type: 'NUMBER', length: 0, scale: -127, raw: { scale: -127 } }],
    };
    const stored = {
      type: 'database-er-module-table-design',
      format: 'unified',
      version: 1,
      docId: 'existing-oracle-doc',
      resourceId: 'oracle-db',
      resourceName: 'Oracle',
      tables: [{ id: 'orders-node', tableName: 'ORDERS', sources: { physical } }],
      graph: { tables: [{ id: 'orders-node', position: { x: 123, y: 456 } }], relations: [] },
    };
    const before = JSON.stringify(stored);
    const opened = normalizeDatabaseDocument(stored);
    expect(opened.docId).toBe(stored.docId);
    expect(opened.nodes[0]!.position).toEqual({ x: 123, y: 456 });
    expect(opened.nodes[0]!.data.columns[0]).toMatchObject({ name: 'ID', scale: -127 });
    expect(serializeDesignDocument(opened).tables[0]!.sources.physical).toEqual(physical);
    expect(JSON.stringify(stored)).toBe(before);
  });
  it('opens the current empty V1 native document without creating or changing its identity', () => {
    const stored = {
      type: 'database-er-module-table-design',
      version: 1,
      docId: 'existing-native-doc',
      resourceId: 'db-a',
      resourceName: 'Existing database',
      tables: [],
      views: [],
      relations: [],
      graph: { nodes: [], edges: [], viewport: { x: 3, y: 5, zoom: 0.8 } },
      extension: { keep: true },
    };
    const before = JSON.stringify(stored);
    const document = normalizeDatabaseDocument(stored, 'Existing design');
    expect(document.docId).toBe('existing-native-doc');
    expect(document.nodes).toEqual([]);
    expect(document.resources).toEqual([{ resourceId: 'db-a', resourceName: 'Existing database' }]);
    const canonical = serializeDesignDocument(document);
    expect(canonical.version).toBe(2);
    expect(canonical.extension).toEqual({ keep: true });
    expect(canonical.graph.viewport).toEqual({ x: 3, y: 5, zoom: 0.8 });
    expect(JSON.stringify(stored)).toBe(before);
  });

  it('preserves a V1 member and layout when saving the same document with a second database', () => {
    const snapshot = { id: 'real-draft', columns: [{ name: 'ID', type: 'string' }] };
    const document = normalizeDatabaseDocument({
      type: 'database-er-module-table-design',
      format: 'unified',
      version: 1,
      docId: 'same-doc',
      resourceId: 'db-a',
      resourceName: 'Database A',
      tables: [{ id: 'node-a', tableName: 'EXISTING', sources: { draft: snapshot } }],
      graph: {
        tables: [{ id: 'node-a', position: { x: 12, y: 34 }, groupIds: ['group-a'] }],
        groups: [{ id: 'group-a', label: 'Kept' }],
        relations: [],
      },
      extension: { keep: 'business data' },
    });
    document.resources!.push({ resourceId: 'db-b', resourceName: 'Database B' });
    const canonical = serializeDesignDocument(document);
    expect(document.docId).toBe('same-doc');
    expect(canonical.resources.map((resource) => resource.resourceId)).toEqual(['db-a', 'db-b']);
    expect(canonical.tables[0]).toMatchObject({
      id: 'node-a',
      resourceId: 'db-a',
      sources: { draft: snapshot },
    });
    expect(canonical.graph.tables).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'node-a',
          position: { x: 12, y: 34 },
          groupIds: ['group-a'],
        }),
      ]),
    );
    expect(canonical.extension).toEqual({ keep: 'business data' });
  });

  it('does not sanitize malformed canonical V2 or discard unmapped V1 content', () => {
    expect(() =>
      normalizeDatabaseDocument({
        type: 'database-er-module-table-design',
        format: 'unified',
        version: 2,
        resources: [],
        tables: [],
        graph: { tables: 'invalid' },
      }),
    ).toThrow();
    expect(() =>
      normalizeDatabaseDocument({
        type: 'database-er-module-table-design',
        version: 1,
        resourceId: 'db',
        tables: [],
        graph: { nodes: [{ id: 'unmapped' }], edges: [] },
      }),
    ).toThrow();
  });

  it('projects source properties and uppercases codes without changing business text or source snapshots', () => {
    const snapshot = {
      id: 'draft-source',
      draftFingerprint: 'opened',
      indexes: [{ indexName: 'IDX', indexType: 'NORMAL', indexFields: ['ITEM_CODE'] }],
      viewSql: 'select ITEM_CODE from SOURCE',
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
      draftFingerprint: 'opened',
      indexes: [{ indexName: 'IDX', indexType: 'NORMAL', indexFields: ['ITEM_CODE'] }],
      viewSql: 'select ITEM_CODE from SOURCE',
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
    const document = createEmptyDatabaseDocument('测试 MySQL', 'mysql');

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

  it.each([
    { format: 'runtime', templateVersion: undefined },
    { format: 'runtime', templateVersion: 'demo-v1' },
    { format: 'unified-v2', templateVersion: 'demo-v2' },
    { format: 'unified-v2', templateVersion: 'demo-v3' },
  ])(
    'preserves user content with sample-like identities in $format ($templateVersion)',
    ({ format, templateVersion }) => {
      const groups = [
        { id: 'group-organization', name: '员工业务', order: 10 },
        { id: 'group-trade', name: '客户业务', order: 20 },
      ];
      const nodes = [
        {
          id: 'table-customer',
          type: 'table',
          position: { x: 80, y: 120 },
          data: {
            resourceId: 'db',
            tableName: 'CUSTOMER',
            tableLabelName: '真实客户',
            tableComment: 'Customer MiXeD',
            checkVersionField: 'versionId',
            writeOptLog: 'T',
            groupIds: ['group-trade'],
            columns: [{ name: 'ID', type: 'BIGINT', isPrimaryKey: true }],
          },
        },
        {
          id: 'table-employee',
          type: 'table',
          position: { x: 400, y: 120 },
          data: {
            resourceId: 'db',
            tableName: 'EMPLOYEE',
            groupIds: ['group-organization', 'group-trade'],
            columns: [{ name: 'CUSTOMER_ID', type: 'BIGINT' }],
          },
        },
      ];
      const edges = [
        {
          id: 'edge-sales-order-customer',
          type: 'relation',
          source: 'table-customer',
          target: 'table-employee',
          sourceHandle: 'source-ID',
          targetHandle: 'target-CUSTOMER_ID',
          data: { relationName: '实际客户关联', relationDetail: { ID: 'CUSTOMER_ID' } },
        },
      ];
      const graph = {
        id: 'user-design',
        name: '用户设计',
        groups,
        templateVersion,
        viewport: { x: 12, y: 24, zoom: 0.8 },
      };
      const extension = { businessOwner: 'Customer MiXeD' };
      const content =
        format === 'runtime'
          ? { ...graph, nodes, edges, extension }
          : {
              type: 'database-er-module-table-design',
              format: 'unified',
              version: 2,
              resourceId: 'db',
              resourceName: '业务数据库',
              resources: [{ resourceId: 'db', resourceName: '业务数据库' }],
              extension,
              tables: nodes.map((node) => ({
                id: node.id,
                resourceId: 'db',
                tableName: node.data.tableName,
                sources: { draft: { ...node.data, id: `draft-${node.id}` } },
              })),
              graph: {
                ...graph,
                tables: nodes.map((node) => ({
                  id: node.id,
                  tableName: node.data.tableName,
                  position: node.position,
                  groupIds: node.data.groupIds,
                })),
                relations: edges,
              },
            };
      const document = normalizeDatabaseDocument(content);

      expect(document.nodes.map((node) => node.id)).toEqual(nodes.map((node) => node.id));
      expect(document.nodes[0]).toMatchObject(nodes[0]);
      expect(document.nodes[1]).toMatchObject(nodes[1]);
      expect(document.groups).toEqual(groups);
      expect(document.edges).toEqual(edges);
      expect(document.templateVersion).toBe(templateVersion);
      expect(document.viewport).toEqual(graph.viewport);
      expect((document.tableDesignSource ?? document).extension).toEqual(extension);
      expect(content).toMatchObject({ extension });
    },
  );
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
