import { describe, expect, it } from 'vitest';
import { normalizeDatabaseDocument } from './document';
import { migrateTableDesign } from './table-design-migration';
import { aggregateResourceBundles } from './resource-partitions';
import { syncDocumentWithSchemaBundle } from './adapters';
import { compareDatabaseSchemas, buildDisplayNodes, computePhysicalDrift } from './compare';
import { buildTableOperationRows } from './table-operations';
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
