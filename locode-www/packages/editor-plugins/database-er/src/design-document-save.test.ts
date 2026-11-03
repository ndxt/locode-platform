import { it, expect } from 'vitest';
import {
  applyWrittenSchemaBundle,
  serializeDesignDocument,
  serializeTableDesignSource,
  workingDesignContent,
} from './design-document-save';
import { normalizeDatabaseDocument } from './document';
import { createDatabaseSchemaBundle, syncDocumentWithSchemaBundle } from './adapters';
import { buildDisplayNodes, compareDatabaseSchemas } from './compare';
import { toTablePropertyValues } from './table-properties';
import type { DatabaseERDocument } from './types';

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
        ...(resourceId === 'b' ? { metadata: { id: `meta-${resourceId}`, columns: [] } } : {}),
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
  doc.nodes[0]!.data.metadataTableId = 'new-runtime-metadata';
  const saved = serializeDesignDocument(doc);
  expect(saved.version).toBe(2);
  expect(saved.tables[0]).toMatchObject({
    id: 'node-a',
    extension: 'keep',
    sources: {
      draft: {
        id: 'draft-a',
      },
    },
  });
  expect(saved.tables[0]!.sources).toEqual(source.tables[0]!.sources);
  expect((saved.graph.tables as object[])[0]).toMatchObject({
    position: { x: 200, y: 300 },
    extra: true,
  });
  expect((saved.graph.relations as object[])[0]).toMatchObject({
    source: 'node-a',
    target: 'node-b',
  });
  expect(source.graph.tables[0]!.position).toEqual({ x: 1, y: 2 });
  expect(normalizeDatabaseDocument(saved).nodes[0]?.data.draftFingerprint).toBeUndefined();
  expect(normalizeDatabaseDocument(saved).nodes[0]?.data.indexes).toBeUndefined();
  expect(normalizeDatabaseDocument(saved).nodes[0]?.data.viewSql).toBeUndefined();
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

  expect(serializeDesignDocument(synced).tables[0]!.sources.draft).toEqual(originalDraft);
  const written = applyWrittenSchemaBundle(synced, bundle, [
    { resourceId: 'db', tableName: 'users' },
  ]);
  const serialized = serializeDesignDocument(written);
  expect(serialized.tables[0]!.sources.draft).toMatchObject({
    id: savedDraft.id,
    ...toTablePropertyValues(savedDraft),
    columns,
    extension: { keep: true },
  });
  expect(serialized.tables[0]!.sources.metadata).toEqual({
    id: metadata.id,
    tableName: metadata.tableName,
    columns: metadata.columns,
  });
  expect(serialized.tables[0]!.sources.physical).toEqual({
    id: physical.id,
    tableName: physical.tableName,
    columns: physical.columns,
  });
  expect(normalizeDatabaseDocument(serialized).nodes[0]!.data).toMatchObject({
    ...toTablePropertyValues(savedDraft),
    columns,
  });
  expect(originalDraft.columns).toEqual([{ name: 'ID', type: 'BIGINT' }]);
  expect(originalDraft.tableLabelName).toBe('旧表名');
});

it('adopts only explicitly written identities, including new source layers', () => {
  const source = {
    type: 'database-er-module-table-design',
    format: 'unified',
    version: 2,
    resources: ['a', 'b'].map((resourceId) => ({ resourceId, resourceName: resourceId })),
    tables: ['a', 'b'].map((resourceId) => ({
      id: `node-${resourceId}`,
      resourceId,
      tableName: 'USERS',
      extension: { member: resourceId },
      sources: {
        extension: { sources: resourceId },
        draft: {
          id: `draft-${resourceId}`,
          extension: { draft: resourceId },
          columns: [{ name: 'OLD', type: 'INT' }],
        },
      },
    })),
    graph: { id: 'file', name: '设计', tables: [], relations: [], groups: [] },
  };
  const document = normalizeDatabaseDocument(source);
  document.docId = 'file';
  const parts = Object.fromEntries(
    ['a', 'b'].map((resourceId) => {
      const table = {
        id: `draft-${resourceId}`,
        tableName: 'USERS',
        draftFingerprint: `new-${resourceId}`,
        position: { x: 0, y: 0 },
        columns: [{ name: 'NEW', type: 'VARCHAR' }],
      };
      return [
        resourceId,
        createDatabaseSchemaBundle({
          draft: {
            id: resourceId,
            name: resourceId,
            tables: [table, { ...table, id: 'not-member', tableName: 'NOT_MEMBER' }],
          },
          metadata: {
            id: resourceId,
            name: resourceId,
            tables: [{ ...table, id: `metadata-${resourceId}` }],
          },
          physical: {
            id: resourceId,
            name: resourceId,
            tables: [{ ...table, id: `physical-${resourceId}` }],
          },
        }),
      ];
    }),
  );
  const bundle = { ...parts.a!, byResource: parts };
  const hydrated = syncDocumentWithSchemaBundle(document, bundle);
  expect(serializeDesignDocument(hydrated).tables.map((table) => table.sources)).toEqual(
    source.tables.map((table) => table.sources),
  );
  const written = applyWrittenSchemaBundle(hydrated, bundle, [
    { resourceId: 'a', tableName: 'users' },
  ]);
  const serialized = serializeDesignDocument(written);
  expect(serialized.tables).toHaveLength(2);
  expect(serialized.tables[0]).toMatchObject({
    extension: { member: 'a' },
    sources: {
      extension: { sources: 'a' },
      draft: {
        extension: { draft: 'a' },
        draftFingerprint: 'new-a',
        columns: [{ name: 'NEW', type: 'VARCHAR' }],
      },
      metadata: { id: 'metadata-a' },
      physical: { id: 'physical-a' },
    },
  });
  expect(serialized.tables[1]!.sources).toEqual(source.tables[1]!.sources);
  expect(document.tableDesignSource).toEqual(source);
});

it('keeps member and source extensions when a write changes a table identity', () => {
  const source = {
    type: 'database-er-module-table-design',
    format: 'unified',
    version: 2,
    resources: ['a', 'b'].map((resourceId) => ({ resourceId, resourceName: resourceId })),
    tables: [
      {
        id: 'node',
        resourceId: 'a',
        tableName: 'OLD_NAME',
        extension: { keep: true },
        sources: {
          extension: { keep: true },
          draft: {
            id: 'draft-table',
            extension: { keep: true },
            columns: [{ name: 'OLD', type: 'INT' }],
          },
        },
      },
    ],
    graph: { id: 'file', name: '设计', tables: [], relations: [], groups: [] },
  };
  const document = normalizeDatabaseDocument(source);
  document.docId = 'file';
  document.nodes[0]!.data.resourceId = 'b';
  document.nodes[0]!.data.tableName = 'NEW_NAME';
  const bundle = createDatabaseSchemaBundle({
    draft: {
      id: 'b',
      name: 'b',
      tables: [
        {
          id: 'draft-table',
          tableName: 'NEW_NAME',
          draftFingerprint: 'renamed',
          position: { x: 0, y: 0 },
          columns: [{ name: 'NEW', type: 'INT' }],
        },
      ],
    },
    metadata: { id: 'b', name: 'b', tables: [] },
    physical: { id: 'b', name: 'b', tables: [] },
  });
  const saved = serializeDesignDocument(
    applyWrittenSchemaBundle(document, bundle, [{ resourceId: 'b', tableName: 'NEW_NAME' }]),
  );
  expect(saved.tables).toMatchObject([
    {
      id: 'node',
      resourceId: 'b',
      tableName: 'NEW_NAME',
      extension: { keep: true },
      sources: {
        extension: { keep: true },
        draft: {
          id: 'draft-table',
          draftFingerprint: 'renamed',
          extension: { keep: true },
          tableName: 'NEW_NAME',
          columns: [{ name: 'NEW', type: 'INT' }],
        },
      },
    },
  ]);
});

it('serializes new members and offline node structure without a persisted source baseline', () => {
  const document: DatabaseERDocument = {
    id: 'offline',
    name: '离线设计',
    resources: [{ resourceId: 'db', resourceName: '数据库' }],
    nodes: [
      {
        id: 'new-node',
        type: 'table',
        position: { x: 10, y: 20 },
        data: {
          resourceId: 'db',
          draftTableId: 'draft-new',
          tableName: 'NEW_TABLE',
          columns: [{ name: 'ID', type: 'INT' }],
        },
      },
    ],
    edges: [],
    groups: [],
  };
  expect(workingDesignContent(document)).toBe(document);
  expect(serializeDesignDocument(document).tables[0]).toMatchObject({
    resourceId: 'db',
    sources: { draft: { id: 'draft-new', columns: [{ name: 'ID', type: 'INT' }] } },
  });
  document.docId = 'new-file';
  document.tableDesignSource = serializeDesignDocument({ ...document, nodes: [] });
  expect(serializeDesignDocument(document).tables[0]).toMatchObject({
    tableName: 'NEW_TABLE',
    sources: { draft: { id: 'draft-new', columns: [{ name: 'ID', type: 'INT' }] } },
  });
});

it.each([undefined, 'incomplete', 'complete'] as const)(
  'removes a missing written source only after a complete targeted read (%s)',
  (readStatus) => {
    const source = {
      type: 'database-er-module-table-design',
      version: 2,
      format: 'unified',
      resources: [{ resourceId: 'db', resourceName: '数据库' }],
      tables: [
        {
          id: 'node',
          resourceId: 'db',
          tableName: 'USERS',
          sources: {
            draft: { id: 'draft-users', tableName: 'USERS', columns: [] },
            metadata: { id: 'metadata-users', tableName: 'USERS', columns: [] },
          },
        },
      ],
      graph: { id: 'file', name: '设计', tables: [], relations: [], groups: [] },
    };
    const document = normalizeDatabaseDocument(source);
    document.docId = 'file';
    const bundle = createDatabaseSchemaBundle({
      draft: {
        id: 'db',
        name: '数据库',
        tables: [],
        ...(readStatus ? { tableReadStatus: { USERS: readStatus } } : {}),
      },
      metadata: { id: 'db', name: '数据库', tables: [] },
      physical: { id: 'db', name: '数据库', tables: [] },
    });
    const saved = serializeDesignDocument(
      applyWrittenSchemaBundle(document, bundle, [{ resourceId: 'db', tableName: 'USERS' }]),
    );
    expect(saved.tables[0]!.sources.draft).toEqual(
      readStatus === 'complete' ? undefined : source.tables[0]!.sources.draft,
    );
    expect(saved.tables[0]!.sources.metadata).toEqual(source.tables[0]!.sources.metadata);
  },
);

it('shares canonical source serialization without runtime diagnostics or native column aliases', () => {
  const source = serializeTableDesignSource({
    id: 'metadata',
    tableName: 'USERS',
    position: { x: 10, y: 20 },
    groupIds: ['group'],
    definitionIssues: [{ code: 'missing_primary_key' as const }],
    readStatus: 'incomplete' as const,
    publishStatusCheckError: 'read failed',
    columns: [
      {
        name: 'ID',
        type: 'VARCHAR',
        maxLength: 20,
        columnName: 'NATIVE_ID',
        isProjected: true,
        autoCreateRule: 'C' as const,
        autoCreateCondition: 'A' as const,
        autoCreateParam: 'uuid',
        referenceType: '1' as const,
        referenceData: 'CATALOG',
        reference: { kind: 'dictionary' as const, type: '1' as const, catalogCode: 'CATALOG' },
        raw: { columnName: 'NATIVE_ID', sensitiveType: 'P' },
      },
    ],
  });
  expect(source).toEqual({
    id: 'metadata',
    tableName: 'USERS',
    columns: [
      {
        name: 'ID',
        type: 'VARCHAR',
        autoCreateRule: 'C',
        autoCreateCondition: 'A',
        autoCreateParam: 'uuid',
        referenceType: '1',
        referenceData: 'CATALOG',
        reference: { kind: 'dictionary', type: '1', catalogCode: 'CATALOG' },
        raw: { columnName: 'NATIVE_ID', sensitiveType: 'P' },
      },
    ],
  });
});
