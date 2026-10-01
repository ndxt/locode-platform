import { it, expect } from 'vitest';
import { serializeDesignDocument } from './design-document-save';
import { normalizeDatabaseDocument } from './document';
import { createDatabaseSchemaBundle, syncDocumentWithSchemaBundle } from './adapters';
import { buildDisplayNodes, compareDatabaseSchemas } from './compare';
import { toTablePropertyValues } from './table-properties';

it('saves inactive multi-database layouts as V2 while preserving independent identities and source data', () => {
  const source = {
    type: 'database-er-module-table-design',
    format: 'unified',
    version: 2,
    resources: [
      { resourceId: 'a', resourceName: 'A' },
      { resourceId: 'b', resourceName: 'B' },
    ],
    tables: ['a', 'b'].map((resourceId) => ({
      id: `node-${resourceId}`,
      resourceId,
      tableName: 'USERS',
      extension: 'keep',
      sources: {
        draft: { id: `draft-${resourceId}`, columns: [] },
        metadata: { id: `meta-${resourceId}`, columns: [] },
      },
    })),
    graph: {
      id: 'file',
      name: 'shared',
      tables: [{ id: 'node-a', position: { x: 1, y: 2 }, extra: true }],
      relations: [{ id: 'cross', source: 'node-a', target: 'node-b' }],
      groups: [],
    },
  };
  const doc = normalizeDatabaseDocument(source);
  doc.docId = 'remote-file';
  doc.nodes[0]!.position = { x: 200, y: 300 };
  doc.nodes[0]!.data.draftFingerprint = 'fresh-read';
  doc.nodes[0]!.data.indexes = [{ indexName: 'IDX', indexType: 'NORMAL', indexFields: ['ID'] }];
  doc.nodes[0]!.data.viewSql = 'select ID from SOURCE';
  const saved = serializeDesignDocument(doc);
  expect(saved.version).toBe(2);
  expect(saved.tables[0]).toMatchObject({
    id: 'node-a',
    extension: 'keep',
    sources: {
      draft: {
        id: 'draft-a',
        draftFingerprint: 'fresh-read',
        indexes: [{ indexName: 'IDX', indexType: 'NORMAL', indexFields: ['ID'] }],
        viewSql: 'select ID from SOURCE',
      },
      metadata: { id: 'meta-a' },
    },
  });
  expect((saved.graph.tables as object[])[0]).toMatchObject({
    position: { x: 200, y: 300 },
    extra: true,
  });
  expect((saved.graph.relations as object[])[0]).toMatchObject({
    source: 'node-a',
    target: 'node-b',
  });
  expect(source.graph.tables[0]!.position).toEqual({ x: 1, y: 2 });
  expect(normalizeDatabaseDocument(saved).nodes[0]?.data).toMatchObject({
    draftFingerprint: 'fresh-read',
    indexes: doc.nodes[0]!.data.indexes,
    viewSql: 'select ID from SOURCE',
  });
});

it.each([
  {
    description: 'saved pending columns',
    columns: [
      { name: 'ID', type: 'BIGINT' },
      { name: 'VERSION', type: 'VARCHAR', propertyName: 'versionId', label: '字段MiXeD' },
    ],
  },
  { description: 'an explicitly empty saved draft', columns: [] },
])('roundtrips $description without restoring old draft or projected columns', ({ columns }) => {
  const originalDraft = {
    id: 'draft-users',
    tableName: 'USERS',
    tableLabelName: '旧表名',
    tableComment: '旧描述',
    writeOptLog: 'F',
    extension: { keep: true },
    columns: [{ name: 'ID', type: 'BIGINT' }],
  };
  const metadata = {
    id: 'meta-users',
    tableName: 'USERS',
    position: { x: 0, y: 0 },
    columns: [
      { name: 'ID', type: 'BIGINT' },
      { name: 'META_ONLY', type: 'INT' },
    ],
  };
  const physical = {
    id: 'physical-users',
    tableName: 'USERS',
    position: { x: 0, y: 0 },
    columns: [
      { name: 'ID', type: 'BIGINT' },
      { name: 'PHYSICAL_ONLY', type: 'INT' },
    ],
  };
  const source = {
    type: 'database-er-module-table-design',
    version: 2,
    format: 'unified',
    resources: [{ resourceId: 'db', resourceName: '数据库' }],
    tables: [
      {
        id: 'node-users',
        resourceId: 'db',
        tableName: 'USERS',
        sources: { draft: originalDraft, metadata, physical },
      },
    ],
    graph: { id: 'file', name: '设计', tables: [], relations: [], groups: [] },
  };
  const document = normalizeDatabaseDocument(source);
  document.docId = 'file';
  const savedDraft = {
    id: 'draft-users',
    tableName: 'USERS',
    position: { x: 0, y: 0 },
    tableLabelName: '新表MiXeD',
    tableComment: '描述MiXeD',
    deleteTagField: 'isValid=MiXeD',
    checkVersionField: 'versionId',
    fulltextSearch: 'T',
    writeOptLog: 'T',
    columns,
  };
  const bundle = createDatabaseSchemaBundle({
    draft: {
      id: 'db',
      name: '数据库',
      tables: [savedDraft, { ...savedDraft, id: 'draft-other', tableName: 'NOT_MEMBER' }],
    },
    metadata: { id: 'db', name: '数据库', tables: [metadata] },
    physical: { id: 'db', name: '数据库', tables: [physical] },
  });
  const synced = syncDocumentWithSchemaBundle(document, bundle);
  expect(synced.nodes.map((node) => node.data.tableName)).toEqual(['USERS']);
  expect(synced.nodes[0]!.data.columns).toEqual(columns);
  const displayed = buildDisplayNodes(
    synced,
    compareDatabaseSchemas(synced, bundle.metadata, { draftSnapshot: bundle.draft }),
  );
  expect(displayed[0]!.data.columns.some((column) => column.isProjected)).toBe(true);

  const serialized = serializeDesignDocument(synced);
  expect(serialized.tables[0]!.sources.draft).toMatchObject({
    id: savedDraft.id,
    ...toTablePropertyValues(savedDraft),
    columns,
    extension: { keep: true },
  });
  expect(serialized.tables[0]!.sources.metadata).toEqual(metadata);
  expect(serialized.tables[0]!.sources.physical).toEqual(physical);
  expect(normalizeDatabaseDocument(serialized).nodes[0]!.data).toMatchObject({
    ...toTablePropertyValues(savedDraft),
    columns,
  });
  expect(originalDraft.columns).toEqual([{ name: 'ID', type: 'BIGINT' }]);
  expect(originalDraft.tableLabelName).toBe('旧表名');
});
