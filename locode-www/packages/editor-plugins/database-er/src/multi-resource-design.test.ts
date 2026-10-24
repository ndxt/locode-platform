import { describe, expect, it } from 'vitest';
import { createEmptyDatabaseDocument, normalizeDatabaseDocument } from './document';
import { migrateTableDesign } from './table-design-migration';
import { aggregateResourceBundles } from './resource-partitions';
import { syncDocumentWithSchemaBundle } from './adapters';
import { compareDatabaseSchemas, buildDisplayNodes, computePhysicalDrift } from './compare';
import { buildTableOperationRows } from './table-operations';
import { addDesignMembers } from './design-members';
import { serializeDesignDocument } from './design-document-save';
import type { DatabaseSchemaBundle } from './types';

function bundle(id: string): DatabaseSchemaBundle {
  const table = {
    tableName: 'ORDERS',
    position: { x: 0, y: 0 },
    columns: [{ name: 'ID', type: 'INT' }],
  };
  const metadata = { id, name: id, tables: [{ ...table, id: `meta-${id}` }] };
  const physical = { id, name: id, tables: [{ ...table, id: `physical-${id}` }] };
  return {
    scannedAt: 'now',
    draft: { id, name: id, tables: [{ ...table, id: `draft-${id}`, publishStatus: 'W' }] },
    metadata,
    physical,
    physicalDrift: computePhysicalDrift(metadata, physical),
  };
}
const raw = {
  type: 'database-er-module-table-design',
  format: 'unified',
  version: 2,
  extension: { keep: true },
  resources: ['east', 'west'].map((resourceId) => ({ resourceId, resourceName: resourceId })),
  graph: {
    id: 'design',
    name: 'design',
    groups: [],
    tables: ['east', 'west'].map((resourceId, i) => ({
      id: `node-${resourceId}`,
      resourceId,
      tableName: 'ORDERS',
      position: { x: i * 400, y: 50 },
    })),
    relations: [{ id: 'display-only', source: 'node-east', target: 'node-west' }],
  },
  tables: ['east', 'west'].map((resourceId) => ({
    id: `node-${resourceId}`,
    resourceId,
    tableName: 'ORDERS',
    sources: {
      draft: bundle(resourceId).draft.tables[0],
      metadata: bundle(resourceId).metadata.tables[0],
    },
  })),
};
describe('multi-resource designs', () => {
  it('keeps the live dialect when comparing a single aggregated resource', () => {
    const live = bundle('mysql-db');
    const draftColumns = [
      { name: 'ID', type: 'identity', fieldType: 'identity', isPrimaryKey: true, notNull: true },
      { name: 'TITLE', type: 'string', fieldType: 'string', length: 160, defaultValue: "'seed'" },
      { name: 'FLAG', type: 'boolean', fieldType: 'boolean', defaultValue: 'true' },
    ];
    const metadataColumns = [
      { name: 'ID', type: 'BIGINT', fieldType: 'identity', isPrimaryKey: true, notNull: true },
      { name: 'TITLE', type: 'VARCHAR', fieldType: 'string', length: 160, defaultValue: 'seed' },
      { name: 'FLAG', type: 'VARCHAR', fieldType: 'boolean', length: 1, defaultValue: '1' },
    ];
    live.draft.databaseType = 'mysql';
    live.metadata.databaseType = 'mysql';
    live.physical.databaseType = 'mysql';
    live.draft.tables[0]!.columns = draftColumns;
    live.metadata.tables[0]!.columns = metadataColumns;
    live.physical.tables[0]!.columns = metadataColumns;
    live.physicalDrift = computePhysicalDrift(live.metadata, live.physical);
    const document = {
      ...createEmptyDatabaseDocument('mysql-design'),
      resources: [{ resourceId: 'mysql-db', resourceName: 'MySQL', databaseType: 'postgresql' }],
    };
    const combined = aggregateResourceBundles(document.id, document.name, { 'mysql-db': live });
    const result = compareDatabaseSchemas(document, combined.metadata, {
      draftSnapshot: combined.draft,
      physicalDrift: combined.physicalDrift,
    });
    expect(result.tables[0]?.compareKind).toBe('synced');
    expect(combined.draft.databaseType).toBe('mysql');
    expect(combined.metadata.databaseType).toBe('mysql');
    expect(combined.physical.databaseType).toBe('mysql');
    combined.draft.tables[0]!.columns[2]!.defaultValue = "'true'";
    expect(
      compareDatabaseSchemas(document, combined.metadata, {
        draftSnapshot: combined.draft,
        physicalDrift: combined.physicalDrift,
      }).tables[0]?.columns.find((column) => column.columnName === 'FLAG')?.changedFields,
    ).toContain('defaultValue');
  });

  it('uses the current live resource dialects for logical fields without hiding comment or index differences', () => {
    const definitions = [
      {
        resourceId: 'TestDB:H2',
        tableName: 'TD_20261002_TYPES_ALL',
        draftColumns: [
          { name: 'ID', type: 'identity', notNull: true, isPrimaryKey: true },
          {
            name: 'STRING_VALUE',
            type: 'string',
            length: 100,
            comment: 'string字段类型验收',
            defaultValue: "'类型验证'",
          },
          { name: 'DECIMAL_VALUE', type: 'decimal', length: 20, scale: 4 },
        ],
        metadataColumns: [
          { name: 'ID', type: 'BIGINT', notNull: true, isPrimaryKey: true, autoIncrement: true },
          {
            name: 'STRING_VALUE',
            type: 'VARCHAR',
            length: 100,
            comment: 'string字段类型验收',
            defaultValue: "U&'\\7c7b\\578b\\9a8c\\8bc1'",
          },
          { name: 'DECIMAL_VALUE', type: 'DECIMAL', length: 20, scale: 4 },
        ],
        indexes: [
          { indexName: 'IX_TYPES_STRING', indexType: 'NORMAL', indexFields: ['STRING_VALUE'] },
        ],
      },
      {
        resourceId: 'TestDB2:H2',
        tableName: 'TD_20261002_TYPES_GUARD',
        draftColumns: [
          { name: 'ID', type: 'identity', notNull: true, isPrimaryKey: true },
          { name: 'CODE', type: 'string', length: 80 },
        ],
        metadataColumns: [
          { name: 'ID', type: 'BIGINT', notNull: true, isPrimaryKey: true, autoIncrement: true },
          { name: 'CODE', type: 'VARCHAR', length: 80 },
        ],
        indexes: [{ indexName: 'UX_TYPES_CODE', indexType: 'UNIQUE', indexFields: ['CODE'] }],
      },
    ];
    const document = {
      ...createEmptyDatabaseDocument('types'),
      docId: 'types-design',
      resources: definitions.map((definition, index) => ({
        resourceId: definition.resourceId,
        resourceName: definition.resourceId,
        // A valid file may omit the dialect or hold an older connection value.
        ...(index === 1 ? { databaseType: 'postgresql' } : {}),
      })),
      nodes: definitions.map((definition) => ({
        id: `node-${definition.resourceId}`,
        type: 'table' as const,
        position: { x: 0, y: 0 },
        data: {
          resourceId: definition.resourceId,
          tableName: definition.tableName,
          columns: definition.draftColumns,
        },
      })),
    };
    const combined = aggregateResourceBundles(
      document.id,
      document.name,
      Object.fromEntries(
        definitions.map((definition) => {
          const draftTable = {
            id: `draft-${definition.resourceId}`,
            tableName: definition.tableName,
            position: { x: 0, y: 0 },
            columns: definition.draftColumns,
            indexes: definition.indexes,
            publishStatus: 'S' as const,
          };
          const metadata = {
            id: definition.resourceId,
            name: definition.resourceId,
            databaseType: 'h2' as const,
            tables: [
              {
                ...draftTable,
                id: `meta-${definition.resourceId}`,
                columns: definition.metadataColumns,
              },
            ],
          };
          const physical = {
            ...metadata,
            tables: [{ ...metadata.tables[0]!, id: `physical-${definition.resourceId}` }],
          };
          return [
            definition.resourceId,
            {
              scannedAt: 'fresh-live-read',
              draft: { ...metadata, tables: [draftTable] },
              metadata,
              physical,
              physicalDrift: computePhysicalDrift(metadata, physical),
            },
          ];
        }),
      ),
    );
    const refreshed = syncDocumentWithSchemaBundle(document, combined);
    const compare = compareDatabaseSchemas(refreshed, combined.metadata, {
      draftSnapshot: combined.draft,
      physicalDrift: combined.physicalDrift,
    });
    expect(compare.tables.map((table) => table.compareKind)).toEqual(['synced', 'synced']);
    expect(refreshed.resources?.map((resource) => resource.databaseType)).toEqual(['h2', 'h2']);
    expect(document.resources.map((resource) => resource.databaseType)).toEqual([
      undefined,
      'postgresql',
    ]);

    const changedMetadata = {
      ...combined.metadata,
      tables: combined.metadata.tables.map((table) => ({
        ...table,
        columns: table.columns.map((column) =>
          column.name === 'STRING_VALUE'
            ? { ...column, length: 140, comment: '外部更新的备注' }
            : column,
        ),
      })),
    };
    const changedPhysicalDrift = {
      ...combined.physicalDrift,
      tables: combined.physicalDrift.tables.map((table) =>
        table.resourceId === 'TestDB2:H2'
          ? {
              ...table,
              physicalTable: {
                ...table.physicalTable!,
                indexes: [
                  { indexName: 'UX_TYPES_CODE', indexType: 'NORMAL', indexFields: ['CODE'] },
                ],
              },
            }
          : table,
      ),
    };
    const differences = compareDatabaseSchemas(refreshed, changedMetadata, {
      draftSnapshot: combined.draft,
      physicalDrift: changedPhysicalDrift,
    });
    expect(
      differences.byResource?.['TestDB:H2']?.tables[0]?.columns.find(
        (column) => column.columnName === 'STRING_VALUE',
      )?.changedFields,
    ).toEqual(['length', 'comment']);
    expect(differences.byResource?.['TestDB2:H2']?.tables[0]?.changedFields).toEqual(['indexes']);
  });

  it('keeps unsaved members and layouts when creating another draft returns a partial shared bundle', () => {
    const document = { ...normalizeDatabaseDocument(raw), docId: 'doc' };
    document.nodes[1]!.data.groupIds = ['existing-group'];
    const west = bundle('west');
    const created = {
      ...west,
      draft: {
        ...west.draft,
        tables: [
          {
            ...west.draft.tables[0]!,
            id: 'draft-new-west',
            tableName: 'NEW_DRAFT',
            publishStatus: 'N' as const,
            draftFingerprint: 'new-fingerprint',
          },
        ],
      },
      metadata: { ...west.metadata, tables: [] },
      physical: { ...west.physical, tables: [] },
      physicalDrift: computePhysicalDrift(
        { ...west.metadata, tables: [] },
        { ...west.physical, tables: [] },
      ),
    };
    const withNewMember = addDesignMembers(
      document,
      { serviceId: 'west', serviceName: 'west' },
      ['NEW_DRAFT'],
      created,
      'new-group',
    );
    const newNodeId = withNewMember.nodes[2]!.id;
    const partial = aggregateResourceBundles('doc', 'design', {
      east: bundle('east'),
      west: created,
    });
    const refreshed = syncDocumentWithSchemaBundle(withNewMember, partial);
    expect(refreshed.nodes.map((node) => node.id)).toEqual(['node-east', 'node-west', newNodeId]);
    expect(refreshed.nodes[1]).toEqual(document.nodes[1]);
    expect(refreshed.nodes[2]?.data).toMatchObject({
      draftTableId: 'draft-new-west',
      draftFingerprint: 'new-fingerprint',
      groupIds: ['new-group'],
    });
    expect(refreshed.edges).toEqual(document.edges);
    const reopened = normalizeDatabaseDocument(serializeDesignDocument(refreshed));
    expect(reopened.nodes.map((node) => [node.id, node.position, node.data.groupIds])).toEqual(
      refreshed.nodes.map((node) => [node.id, node.position, node.data.groupIds]),
    );
    const comparison = compareDatabaseSchemas(refreshed, partial.metadata, {
      draftSnapshot: partial.draft,
      physicalDrift: partial.physicalDrift,
    });
    // Keeping a file reference does not turn its stale source into an authoritative shared draft.
    expect(
      comparison.byResource?.west?.tables.find((table) => table.tableName === 'ORDERS'),
    ).toMatchObject({ structureStatus: 'reference_missing', hasDraftTable: false });
    expect(
      buildTableOperationRows(comparison, 'publish').find(
        (row) => row.resourceId === 'west' && row.tableName === 'ORDERS',
      ),
    ).toMatchObject({ structureStatus: 'reference_missing', eligible: false });
    const complete = aggregateResourceBundles('doc', 'design', {
      east: bundle('east'),
      west: {
        ...west,
        draft: {
          ...west.draft,
          tables: [
            { ...west.draft.tables[0]!, draftFingerprint: 'old-refreshed' },
            ...created.draft.tables,
          ],
        },
      },
    });
    const rehydrated = syncDocumentWithSchemaBundle(refreshed, complete);
    expect(rehydrated.nodes.map((node) => node.id)).toEqual(refreshed.nodes.map((node) => node.id));
    expect(rehydrated.nodes[1]?.data.draftFingerprint).toBe('old-refreshed');
    expect(rehydrated.nodes[1]?.position).toEqual(document.nodes[1]?.position);
    expect(rehydrated.nodes[1]?.data.groupIds).toEqual(['existing-group']);
  });

  it('keeps node, draft and metadata identities separate for same-name tables', () => {
    const document = { ...normalizeDatabaseDocument(raw), docId: 'doc' };
    const combined = aggregateResourceBundles('doc', 'design', {
      east: bundle('east'),
      west: bundle('west'),
    });
    const refreshed = syncDocumentWithSchemaBundle(document, combined);
    expect(
      refreshed.nodes.map((node) => [
        node.id,
        node.data.draftTableId,
        node.data.metadataTableId,
        node.position.x,
      ]),
    ).toEqual([
      ['node-east', 'draft-east', 'meta-east', 0],
      ['node-west', 'draft-west', 'meta-west', 400],
    ]);
    const compare = compareDatabaseSchemas(refreshed, combined.metadata, {
      draftSnapshot: combined.draft,
      physicalDrift: combined.physicalDrift,
    });
    const rows = buildTableOperationRows(compare, 'publish');
    expect(rows.map((row) => [row.resourceId, row.tableId, row.metadataTableId])).toEqual([
      ['east', 'draft-east', 'meta-east'],
      ['west', 'draft-west', 'meta-west'],
    ]);
    expect(new Set(rows.map((row) => row.key)).size).toBe(2);
    expect(buildDisplayNodes(refreshed, compare)).toHaveLength(2);
    expect(refreshed.edges[0]?.id).toBe('display-only');
    expect(migrateTableDesign(raw).extension).toEqual({ keep: true });
  });
  it('refreshes a shared table without changing each document membership and layout', () => {
    const document = { ...normalizeDatabaseDocument(raw), docId: 'doc' };
    const eastOnly = { ...document, nodes: document.nodes.slice(0, 1), edges: [] };
    const combined = aggregateResourceBundles('doc', 'design', {
      east: bundle('east'),
      west: bundle('west'),
    });
    expect(syncDocumentWithSchemaBundle(eastOnly, combined).nodes.map((node) => node.id)).toEqual([
      'node-east',
    ]);
    expect(syncDocumentWithSchemaBundle(document, bundle('west')).nodes).toHaveLength(2);
  });
});
