import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PluginFileSystemService, PluginPersistenceService } from '@shenbi/editor-plugin-api';
import { useBackgroundTaskStore } from '@shenbi/editor-ui';
import {
  assertWorkspaceWritable,
  DocumentSessionManager,
  readWorkspaceProtection,
  sameFileContent,
  withWorkspaceMaintenance,
} from '@shenbi/editor-core';
import {
  aggregateResourceBundles,
  applyWrittenSchemaBundle,
  computePhysicalDrift,
  createDatabaseSchemaBundle,
  createEmptyDraftDatabaseSnapshot,
  createEmptyMetadataDatabaseSnapshot,
  normalizeDatabaseDocument,
  serializeDesignDocument,
  tableIdentityKey,
  type ColumnDef,
  type DatabaseSchemaBundle,
  type DatabaseERDocument,
  type PhysicalDatabaseSnapshot,
  type MetadataRelationSnapshot,
} from '@shenbi/editor-plugin-database-er';
import {
  createLocodeDatabaseModuleTableDesignContent,
  type LocodeDatabaseModuleTableDesignSnapshot,
  type LocodeDatabaseResourceApi,
  type LocodeDatabaseSingleTableSchemaResult,
} from './database-resources';
import {
  enqueueLocodeDatabaseDiffScan,
  getLocodeDatabaseMetadataTableSchema,
  listLocodeBoundDatabaseResourceOptions,
  listLocodeDatabaseMetadataTableOptions,
  listLocodeDatabaseResourceList,
  listLocodeTableDesignDocumentList,
  listLocodePhysicalTables,
  createLocodeDatabaseDraftTable,
  createLocodeDatabaseResourceEntry,
  createLocodeTableDesignDocumentEntry,
  openLocodeDatabaseResourceDraft,
  openLocodeTableDesignDocumentDraft,
  openLocodeTableDesignNode,
  persistLocodeDatabaseResourceTableDesign,
  persistLocodeDatabaseSchemaProjectionPositions,
  publishLocodeDatabaseDraftTable,
  readCachedLocodeDatabaseSchemaBundle,
  refreshLocodeDatabaseTables,
  saveLocodeDatabaseDraftTableColumns,
  previewLocodeTableDeletion,
  deleteLocodeTableDefinition,
  saveLocodeDatabaseTableProperties,
  saveLocodeDatabaseMetadataRelation,
  syncLocodeDatabaseSingleTableMetadata,
  syncLocodeDatabaseMetadataTables,
  testLocodeDatabaseResourceConnection,
  updateLocodeDatabaseMetadataColumnBehavior,
  updateLocodeDatabaseResource,
  type LocodeDatabaseCommandContext,
} from './database-resource-host';
import {
  getLocodeDatabaseAiContextFileName,
  getLocodeDatabaseAiTableContextFileName,
  listLocodeDatabaseDraftBindings,
  upsertLocodeDatabaseDraftBinding,
} from './database-draft-bindings';

type AiContextTableForTest = Record<string, unknown> & { tableName?: string };

describe('explicit table definition removal', () => {
  const resource = { serviceId: 'removal-resource', serviceName: 'Removal DB' };
  const input = {
    fileId: 'local-file',
    documentId: 'remote-design',
    resourceId: resource.serviceId,
    tableName: 'TEST_TABLE',
    draftTableId: 'draft',
    expectedFingerprint: 'reviewed',
  };
  function removalFixture() {
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      previewTableDeletion: vi.fn(async () => ({ canDelete: true, fingerprint: 'reviewed' })),
      deleteTableDefinition: vi.fn(async () => ({ deleted: true })),
    });
    return {
      api,
      context: {
        applicationId: 'removal-app',
        filesystem: {
          ...createMemoryFilesystem(),
          queryFileOptions: () => [
            { label: 'Design', rawValue: 'local-file', remoteId: 'remote-design' },
          ],
        },
      },
    };
  }
  it('uses only the selected target preview and delete without structure scans or readbacks', async () => {
    const { api, context } = removalFixture();
    await expect(previewLocodeTableDeletion(context, api, input)).resolves.toMatchObject({
      canDelete: true,
    });
    await deleteLocodeTableDefinition(context, api, input);
    expect(api.previewTableDeletion).toHaveBeenCalledExactlyOnceWith({
      ...input,
      applicationId: context.applicationId,
    });
    expect(api.deleteTableDefinition).toHaveBeenCalledExactlyOnceWith({
      ...input,
      applicationId: context.applicationId,
    });
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(api.readSingleTableSchema).not.toHaveBeenCalled();
    expect(api.readPhysicalSchema).not.toHaveBeenCalled();
  });
  it('rejects unbound resources and missing confirmation before any delete request', async () => {
    const { api, context } = removalFixture();
    await expect(
      deleteLocodeTableDefinition(context, api, { ...input, resourceId: 'not-bound' }),
    ).rejects.toThrow();
    await expect(
      deleteLocodeTableDefinition(context, api, { ...input, expectedFingerprint: '' }),
    ).rejects.toThrow();
    expect(api.deleteTableDefinition).not.toHaveBeenCalled();
  });
  it('resolves the native design from the file tree instead of trusting the renderer ID', async () => {
    const { api, context } = removalFixture();
    await previewLocodeTableDeletion(context, api, { ...input, documentId: 'local-file' });
    await deleteLocodeTableDefinition(context, api, { ...input, documentId: 'wrong-document' });
    expect(api.previewTableDeletion).toHaveBeenCalledExactlyOnceWith({
      ...input,
      applicationId: context.applicationId,
    });
    expect(api.deleteTableDefinition).toHaveBeenCalledExactlyOnceWith({
      ...input,
      applicationId: context.applicationId,
    });
    context.filesystem.queryFileOptions = () => [];
    await expect(previewLocodeTableDeletion(context, api, input)).rejects.toThrow('保存并同步');
    expect(api.previewTableDeletion).toHaveBeenCalledOnce();
  });
  it('honors protected table buffers and does not replay uncertain mutations', async () => {
    const { api, context } = removalFixture();
    const guarded: LocodeDatabaseCommandContext = {
      ...context,
      withDatabaseProtection: async (_targets, work) =>
        work({ [tableIdentityKey(resource.serviceId, input.tableName)]: 'unsaved draft' }),
    };
    await expect(deleteLocodeTableDefinition(guarded, api, input)).rejects.toThrow('unsaved draft');
    expect(api.deleteTableDefinition).not.toHaveBeenCalled();
    vi.mocked(api.deleteTableDefinition!).mockRejectedValue(new Error('transport timeout'));
    await expect(deleteLocodeTableDefinition(context, api, input)).rejects.toThrow(
      'transport timeout',
    );
    expect(api.deleteTableDefinition).toHaveBeenCalledOnce();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
  });

  it('deletes under the existing maintenance lock without rejecting its own table protection', async () => {
    const { api, context } = removalFixture();
    const scope = 'table-removal-maintenance-owner';
    const key = `dbtable:${tableIdentityKey(resource.serviceId, input.tableName)}`;
    const protectedContext: LocodeDatabaseCommandContext = {
      ...context,
      protectionScope: scope,
      withDatabaseProtection: (targets, work) =>
        withWorkspaceMaintenance(
          scope,
          targets.map(
            (target) => `dbtable:${tableIdentityKey(target.resourceId, target.tableName)}`,
          ),
          () => work({}),
        ),
    };
    vi.mocked(api.deleteTableDefinition!).mockImplementation(async () => {
      expect(() => assertWorkspaceWritable(scope, key)).toThrow('正在核对目录');
      return { deleted: true };
    });
    await expect(
      deleteLocodeTableDefinition(protectedContext, api, input),
    ).resolves.toBeUndefined();
    expect(api.deleteTableDefinition).toHaveBeenCalledExactlyOnceWith({
      ...input,
      applicationId: context.applicationId,
    });
    expect(() => assertWorkspaceWritable(scope, key)).not.toThrow();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(api.readSingleTableSchema).not.toHaveBeenCalled();
  });

  it('keeps the lightweight lease when full protection is absent and blocks another maintenance owner', async () => {
    const { api, context } = removalFixture();
    const scope = 'table-removal-lightweight-lease';
    const key = `dbtable:${tableIdentityKey(resource.serviceId, input.tableName)}`;
    const scopedContext = { ...context, protectionScope: scope };
    await withWorkspaceMaintenance(scope, [key], async () => {
      await expect(deleteLocodeTableDefinition(scopedContext, api, input)).rejects.toThrow(
        '正在核对目录',
      );
    });
    expect(api.deleteTableDefinition).not.toHaveBeenCalled();
    vi.mocked(api.deleteTableDefinition!).mockImplementation(async () => {
      expect(await readWorkspaceProtection(scope)).toMatchObject({ [key]: expect.any(String) });
      return { deleted: true };
    });
    await deleteLocodeTableDefinition(scopedContext, api, input);
    expect(api.deleteTableDefinition).toHaveBeenCalledOnce();
    expect(await readWorkspaceProtection(scope)).toEqual({});
  });
});

describe('table identity and business properties', () => {
  it('publishes the same relation from two documents without creating a duplicate', async () => {
    const resource = { serviceId: 'relation-repeat-db', serviceName: '关联测试库' };
    const tables = ['PARENT', 'CHILD'].map((tableName) => ({
      id: `meta-${tableName}`,
      tableName,
      position: { x: 0, y: 0 },
      columns: [{ name: 'ID', type: 'BIGINT' }],
    }));
    const relations: MetadataRelationSnapshot[] = [];
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () =>
        createModuleTableDesignSnapshot(
          resource,
          createSchemaBundle(resource, { metadataTables: tables }),
        ),
      ),
      listMetadataRelations: vi.fn(async () => [...relations]),
      createMetadataRelation: vi.fn(async (input) => {
        const relation = { ...input, relationId: 'shared-relation' };
        relations.push(relation);
        return relation;
      }),
      updateMetadataRelation: vi.fn(async (input) => ({ ...input, relationId: 'shared-relation' })),
    });
    const context = {
      applicationId: 'relation-repeat-app',
      filesystem: createMemoryFilesystem(),
      persistence: createMemoryPersistence(),
    };
    const input = {
      resourceId: resource.serviceId,
      relationName: 'DETAILS',
      parentTableId: 'meta-PARENT',
      childTableId: 'meta-CHILD',
      relationDetail: { ID: 'ID' },
    };
    const first = await saveLocodeDatabaseMetadataRelation(context, api, input);
    const second = await saveLocodeDatabaseMetadataRelation(context, api, {
      ...input,
      relationId: 'unpublished-local-edge',
    });
    expect(first.relation.relationId).toBe('shared-relation');
    expect(second.relation.relationId).toBe('shared-relation');
    expect(api.createMetadataRelation).toHaveBeenCalledTimes(1);
    expect(api.updateMetadataRelation).toHaveBeenCalledTimes(1);
    expect(second.schemaBundle.metadata.relations).toHaveLength(1);
    expect(
      [...context.filesystem.files.values()].filter(
        (file) => file.content.type === 'database-er-module-table-design',
      ),
    ).toHaveLength(0);
  });
  it('moves an unpublished draft with the same ID and keeps its business settings', async () => {
    const source = { serviceId: 'props-source', serviceName: '原库' };
    const destination = { serviceId: 'props-destination', serviceName: '目标库' };
    const draft = {
      id: 'props-draft',
      tableName: 'OLD',
      publishStatus: 'N' as const,
      columns: [{ name: 'ID', type: 'BIGINT' }],
      position: { x: 80, y: 90 },
    };
    const sourceBundle = createSchemaBundle(source, { draftTables: [draft] });
    const targetBundle = createSchemaBundle(destination);
    const api = createApi({
      listResources: vi.fn(async () => [source, destination]),
      readSingleTableSchema: vi.fn(async () => ({ draft })),
      readResourceSchemaSnapshot: vi.fn(async ({ resource }) =>
        createModuleTableDesignSnapshot(
          resource,
          resource.serviceId === source.serviceId ? sourceBundle : targetBundle,
        ),
      ),
      saveDraftTableProperties: vi.fn(async ({ values }) => ({
        ...draft,
        ...values,
        tableName: 'NEW',
        resourceId: destination.serviceId,
      })),
      batchPatch: vi.fn(),
    });
    const context = {
      applicationId: 'props-app',
      filesystem: createMemoryFilesystem(),
      persistence: createMemoryPersistence(),
    };
    const result = await saveLocodeDatabaseTableProperties(context, api, {
      resourceId: source.serviceId,
      tableName: 'OLD',
      draftTableId: draft.id,
      expectedFingerprint: 'props-edit-start',
      values: {
        resourceId: destination.serviceId,
        tableName: 'NEW',
        tableLabelName: '新表',
        tableComment: '',
        deleteTagField: 'IS_VALID=0',
        checkVersionField: 'VERSION',
        writeOptLog: 'T',
      },
    });
    expect(result.byResource?.[source.serviceId]?.draft.tables).toEqual([]);
    expect(result.byResource?.[destination.serviceId]?.draft.tables[0]).toMatchObject({
      id: draft.id,
      tableName: 'NEW',
      deleteTagField: 'IS_VALID=0',
      checkVersionField: 'VERSION',
      writeOptLog: 'T',
      columns: draft.columns,
    });
    expect(api.batchPatch).not.toHaveBeenCalled();
    expect(api.saveDraftTableProperties).toHaveBeenCalledWith(
      expect.objectContaining({ expectedFingerprint: 'props-edit-start' }),
    );
  });

  it('rejects moving a previously published table even when its physical table is missing', async () => {
    const resource = { serviceId: 'props-published', serviceName: '正式库' };
    const target = { serviceId: 'props-target', serviceName: '其他库' };
    const metadata = {
      id: 'props-meta',
      tableName: 'ORDERS',
      columns: [],
      position: { x: 0, y: 0 },
    };
    const api = createApi({
      listResources: vi.fn(async () => [resource, target]),
      readSingleTableSchema: vi.fn(async () => ({
        metadata,
        draft: { ...metadata, id: 'props-w', publishStatus: 'W' as const },
      })),
      readResourceSchemaSnapshot: vi.fn(async () =>
        createModuleTableDesignSnapshot(
          resource,
          createSchemaBundle(resource, { metadataTables: [metadata] }),
        ),
      ),
      saveDraftTableProperties: vi.fn(),
      batchPatch: vi.fn(),
    });
    await expect(
      saveLocodeDatabaseTableProperties(
        {
          applicationId: 'props-published-app',
          filesystem: createMemoryFilesystem(),
          persistence: createMemoryPersistence(),
        },
        api,
        {
          resourceId: resource.serviceId,
          tableName: 'ORDERS',
          metadataTableId: metadata.id,
          values: {
            resourceId: target.serviceId,
            tableName: 'ORDERS',
            tableLabelName: '',
            tableComment: '',
          },
        },
      ),
    ).rejects.toThrow('只有新建且未发布');
    expect(api.saveDraftTableProperties).not.toHaveBeenCalled();
    expect(api.batchPatch).not.toHaveBeenCalled();
  });
});
type AiContextContentForTest = Record<string, unknown> & {
  type?: unknown;
  tables: AiContextTableForTest[];
};
type AiTableContextContentForTest = Record<string, unknown> & {
  type?: unknown;
  tableName?: string;
  columns?: Array<Record<string, unknown>>;
};

function createMemoryPersistence(): PluginPersistenceService {
  const storage = new Map<string, unknown>();
  return {
    getJSON: async <T>(namespace: string, key: string): Promise<T | undefined> =>
      storage.get(`${namespace}:${key}`) as T | undefined,
    setJSON: vi.fn(async (namespace, key, value) => {
      storage.set(`${namespace}:${key}`, value);
    }),
    remove: vi.fn(async (namespace, key) => {
      storage.delete(`${namespace}:${key}`);
    }),
  };
}

function createMemoryFilesystem(): PluginFileSystemService & {
  files: Map<string, { name: string; content: Record<string, unknown> }>;
} {
  const files = new Map<string, { name: string; content: Record<string, unknown> }>();
  let counter = 0;

  return {
    files,
    createFile: vi.fn(async (name, _docType, content, _parentId, options) => {
      if (options?.id && files.has(options.id)) {
        throw new Error(`File id already exists: ${options.id}`);
      }
      counter += 1;
      const fileId = `file-${counter}`;
      files.set(fileId, { name, content });
      return fileId;
    }),
    readFile: vi.fn(async (fileId) => {
      const file = files.get(fileId);
      if (!file) {
        throw new Error(`missing file: ${fileId}`);
      }
      return file.content;
    }),
    writeFile: vi.fn(async (fileId, content) => {
      const file = files.get(fileId);
      if (!file) {
        throw new Error(`missing file: ${fileId}`);
      }
      files.set(fileId, {
        ...file,
        content,
      });
    }),
    deleteFile: vi.fn(async (fileId) => {
      files.delete(fileId);
    }),
    queryFileOptions: vi.fn(() =>
      Array.from(files.entries()).map(([rawValue, file]) => ({
        label: file.name,
        rawValue,
      })),
    ),
  };
}

function getAiTableContext(
  filesystem: ReturnType<typeof createMemoryFilesystem>,
  aiContext: AiContextContentForTest,
  tableName: string,
): AiTableContextContentForTest | undefined {
  const table = aiContext.tables.find((item) => item.tableName === tableName);
  const tableContextFileId =
    typeof table?.tableContextFileId === 'string' ? table.tableContextFileId : undefined;
  return tableContextFileId
    ? (filesystem.files.get(tableContextFileId)?.content as AiTableContextContentForTest)
    : undefined;
}

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((innerResolve, innerReject) => {
    resolve = innerResolve;
    reject = innerReject;
  });
  return { promise, resolve, reject };
}

function createPhysicalSnapshot(
  resource: { serviceId: string; serviceName: string },
  tables: PhysicalDatabaseSnapshot['tables'] = [],
): PhysicalDatabaseSnapshot {
  return {
    id: resource.serviceId,
    name: resource.serviceName,
    databaseType: 'postgresql',
    tables,
  };
}

function createSchemaBundle(
  resource: { serviceId: string; serviceName: string },
  options?: {
    draftTables?: DatabaseSchemaBundle['draft']['tables'];
    metadataTables?: DatabaseSchemaBundle['metadata']['tables'];
    metadataRelations?: DatabaseSchemaBundle['metadata']['relations'];
    physicalTables?: PhysicalDatabaseSnapshot['tables'];
  },
): DatabaseSchemaBundle {
  const draftTables = options?.draftTables ?? [];
  const metadataTables = options?.metadataTables ?? [];
  const physicalTables = options?.physicalTables ?? [];
  const metadataByName = new Map(
    metadataTables.map((table) => [table.tableName.toUpperCase(), table]),
  );
  const physicalByName = new Map(
    physicalTables.map((table) => [table.tableName.toUpperCase(), table]),
  );

  return createDatabaseSchemaBundle({
    draft: {
      ...createEmptyDraftDatabaseSnapshot({
        id: resource.serviceId,
        name: resource.serviceName,
        databaseType: 'postgresql',
      }),
      tables: draftTables,
    },
    metadata: {
      ...createEmptyMetadataDatabaseSnapshot({
        id: resource.serviceId,
        name: resource.serviceName,
        databaseType: 'postgresql',
      }),
      tables: metadataTables,
      ...(options?.metadataRelations ? { relations: options.metadataRelations } : {}),
    },
    physical: createPhysicalSnapshot(resource, physicalTables),
    physicalDrift: {
      tables: [
        ...metadataTables.map((table) => {
          const physicalTable = physicalByName.get(table.tableName.toUpperCase());
          return physicalTable
            ? {
                tableName: table.tableName,
                status: 'matched' as const,
                metadataTable: table,
                physicalTable,
                columns: [],
                columnDriftCount: 0,
              }
            : {
                tableName: table.tableName,
                status: 'metadata_missing_in_physical' as const,
                metadataTable: table,
                columns: table.columns.map((column) => ({
                  columnName: column.name,
                  status: 'metadata_missing_in_physical' as const,
                  metadataColumn: column,
                })),
                columnDriftCount: table.columns.length,
              };
        }),
        ...physicalTables
          .filter((table) => !metadataByName.has(table.tableName.toUpperCase()))
          .map((table) => ({
            tableName: table.tableName,
            status: 'physical_only' as const,
            physicalTable: table,
            columns: table.columns.map((column) => ({
              columnName: column.name,
              status: 'physical_only' as const,
              physicalColumn: column,
            })),
            columnDriftCount: table.columns.length,
          })),
      ],
      matchedCount: metadataTables.filter((table) =>
        physicalByName.has(table.tableName.toUpperCase()),
      ).length,
      metadataMissingCount: metadataTables.filter(
        (table) => !physicalByName.has(table.tableName.toUpperCase()),
      ).length,
      physicalOnlyCount: physicalTables.filter(
        (table) => !metadataByName.has(table.tableName.toUpperCase()),
      ).length,
      driftedTableCount:
        metadataTables.filter((table) => !physicalByName.has(table.tableName.toUpperCase()))
          .length +
        physicalTables.filter((table) => !metadataByName.has(table.tableName.toUpperCase())).length,
      driftedColumnCount:
        metadataTables
          .filter((table) => !physicalByName.has(table.tableName.toUpperCase()))
          .reduce((sum, table) => sum + table.columns.length, 0) +
        physicalTables
          .filter((table) => !metadataByName.has(table.tableName.toUpperCase()))
          .reduce((sum, table) => sum + table.columns.length, 0),
    },
  });
}

function createModuleTableDesignSnapshot(
  resource: { serviceId: string; serviceName: string },
  schemaBundle: DatabaseSchemaBundle,
  options?: {
    metadataRelations?: Array<{
      id: string;
      source: string;
      target: string;
      relationType?: '1:1' | '1:N' | 'N:1' | 'N:N';
      metadataRelationId?: string;
      relationName?: string;
      relationComment?: string;
      relationDetail?: Record<string, string>;
    }>;
    metadataGroups?: Array<{ id: string; name: string; order: number }>;
  },
) {
  const toTableKey = (tableId: string) => {
    const table =
      schemaBundle.metadata.tables.find((item) => item.id === tableId) ??
      schemaBundle.physical.tables.find((item) => item.id === tableId) ??
      schemaBundle.draft.tables.find((item) => item.id === tableId);
    return table ? `table:${table.tableName.trim().toUpperCase()}` : tableId;
  };
  return createUnifiedModuleTableDesignSnapshot(resource, schemaBundle, {
    ...(options?.metadataGroups ? { groups: options.metadataGroups } : {}),
    ...(options?.metadataRelations
      ? {
          relations: options.metadataRelations.map((relation) => ({
            ...relation,
            source: toTableKey(relation.source),
            target: toTableKey(relation.target),
          })),
        }
      : {}),
  });
}

function createUnifiedModuleTableDesignSnapshot(
  resource: { serviceId: string; serviceName: string },
  schemaBundle: DatabaseSchemaBundle,
  options?: {
    relations?: Array<{
      id: string;
      source: string;
      target: string;
      relationType?: '1:1' | '1:N' | 'N:1' | 'N:N';
      metadataRelationId?: string;
      relationName?: string;
      relationComment?: string;
      relationDetail?: Record<string, string>;
    }>;
    groups?: Array<{ id: string; name: string; order: number }>;
  },
): LocodeDatabaseModuleTableDesignSnapshot {
  const normalizeName = (name: string) => name.trim().toUpperCase();
  const tableKey = (name: string) => `table:${normalizeName(name)}`;
  const physicalByName = new Map(
    schemaBundle.physical.tables.map((table) => [normalizeName(table.tableName), table]),
  );
  const metadataByName = new Map(
    schemaBundle.metadata.tables.map((table) => [normalizeName(table.tableName), table]),
  );
  const draftByName = new Map(
    schemaBundle.draft.tables.map((table) => [normalizeName(table.tableName), table]),
  );
  const names: string[] = [];
  const append = (tableName: string) => {
    const normalizedName = normalizeName(tableName);
    if (!names.some((name) => normalizeName(name) === normalizedName)) {
      names.push(tableName);
    }
  };
  schemaBundle.metadata.tables.forEach((table) => append(table.tableName));
  schemaBundle.physical.tables.forEach((table) => append(table.tableName));
  schemaBundle.draft.tables.forEach((table) => append(table.tableName));

  const graph = {
    id: resource.serviceId,
    name: resource.serviceName,
    databaseType: 'postgresql' as const,
    tableIds: names.map(tableKey),
    tables: names.map((tableName, index) => {
      const normalizedName = normalizeName(tableName);
      const metadataTable = metadataByName.get(normalizedName);
      const physicalTable = physicalByName.get(normalizedName);
      const draftTable = draftByName.get(normalizedName);
      const position = metadataTable?.position ??
        physicalTable?.position ??
        draftTable?.position ?? { x: 80 + index * 320, y: 120 };
      const groupIds = metadataTable?.groupIds ?? draftTable?.groupIds;
      const layout = {
        id: tableKey(tableName),
        tableName,
        position: { ...position },
      };
      return groupIds ? { ...layout, groupIds } : layout;
    }),
    relations: options?.relations ?? [],
    groups: options?.groups ?? [],
  };

  const raw = createLocodeDatabaseModuleTableDesignContent(resource, schemaBundle);
  raw.graph = graph;
  raw.tables = raw.tables.map((table) => ({ ...table, id: tableKey(table.tableName) }));
  return {
    resources: [{ resourceId: resource.serviceId, resourceName: resource.serviceName }],
    byResource: { [resource.serviceId]: schemaBundle },
    resourceId: resource.serviceId,
    resourceName: resource.serviceName,
    scannedAt: schemaBundle.scannedAt,
    draft: schemaBundle.draft,
    physical: schemaBundle.physical,
    metadata: schemaBundle.metadata,
    graph,
    physicalGraph: graph,
    metadataGraph: graph,
    format: 'unified',
    raw: { ...raw },
  };
}

function createApi(overrides: Partial<LocodeDatabaseResourceApi> = {}): LocodeDatabaseResourceApi {
  return {
    listResources: vi.fn(async () => []),
    listMetadataTableOptions: vi.fn(async () => []),
    getResourceDetail: vi.fn(async () => ({
      serviceId: 'svc-1',
      serviceName: '本地 PostgreSQL',
      dbtype: 'postgresql' as const,
    })),
    testConnection: vi.fn(async () => undefined),
    createResource: vi.fn(async (input) => ({
      serviceId: 'svc-created-1',
      serviceName: input.serviceName,
      dbtype: input.dbtype,
      serviceUrl: input.serviceUrl,
    })),
    updateResource: vi.fn(async () => {
      throw new Error('not implemented');
    }),
    deleteResource: vi.fn(async () => undefined),
    readTableData: vi.fn(async () => ({
      rows: [],
      pageNo: 1,
      pageSize: 20,
    })),
    calculateExpression: vi.fn(async (input) => input.value),
    syncTables: vi.fn(async (input) => ({ databaseId: input.databaseId, tables: [] })),
    publishTable: vi.fn(async () => undefined),
    readSingleTableSchema: vi.fn(async () => ({})),
    readPhysicalSchema: vi.fn(async (resource) => ({
      ...createPhysicalSnapshot(resource),
    })),
    scanSchemaBundle: vi.fn(async (resource, options) => {
      options?.onProgress?.({ stage: 'physical', current: 0, total: 0, message: '读取真实表' });
      options?.onProgress?.({ stage: 'draft', current: 0, total: 0, message: '读取草稿 0/0' });
      options?.onProgress?.({
        stage: 'metadata',
        current: 0,
        total: 0,
        message: '读取已发布元数据 0/0',
      });
      options?.onProgress?.({ stage: 'compare', current: 0, total: 0, message: '计算差异' });
      return createSchemaBundle(resource);
    }),
    ...overrides,
  };
}

function createSharedDesignScenario(applicationId: string) {
  const resources = [
    { serviceId: `${applicationId}-a`, serviceName: '数据库 A' },
    { serviceId: `${applicationId}-b`, serviceName: '数据库 B' },
  ];
  const state = new Map<string, DatabaseSchemaBundle>();
  for (const [index, resource] of resources.entries()) {
    const drafts = (index === 0 ? ['ORDERS', 'DETAIL'] : ['ORDERS']).map((tableName) => ({
      id: `${resource.serviceId}-${tableName}`,
      tableName,
      draftFingerprint: `${resource.serviceId}-${tableName}-initial`,
      publishStatus: 'W' as const,
      position: { x: 0, y: 0 },
      columns: [
        { name: 'ID', type: 'BIGINT' },
        { name: 'NAME', type: 'VARCHAR', length: 100 },
      ],
    }));
    state.set(
      resource.serviceId,
      createSchemaBundle(resource, {
        draftTables: drafts,
        metadataTables: drafts.map((draft) => ({
          ...draft,
          id: `meta-${draft.id}`,
          writeOptLog: 'T',
        })),
        physicalTables: drafts.map((draft) => ({ ...draft, id: `physical-${draft.id}` })),
      }),
    );
  }
  const filesystem = createMemoryFilesystem();
  const persistence = createMemoryPersistence();
  const revisions = new Map<string, number>();
  const documents = ['design-a', 'design-b'].map((fileId, fileIndex): DatabaseERDocument => {
    const document: DatabaseERDocument = {
      id: fileId,
      name: `${fileId}.db.json`,
      docId: fileId,
      localRevision: 1,
      resources: resources.map((resource) => ({
        resourceId: resource.serviceId,
        resourceName: resource.serviceName,
      })),
      nodes: resources.flatMap((resource) =>
        state.get(resource.serviceId)!.draft.tables.map((draft, index) => ({
          id: `${fileId}-${draft.id}`,
          type: 'table' as const,
          position: { x: 100 + fileIndex * 900 + index * 350, y: 200 + fileIndex * 500 },
          data: {
            resourceId: resource.serviceId,
            tableName: draft.tableName,
            draftTableId: draft.id,
            metadataTableId: `meta-${draft.id}`,
            draftFingerprint: draft.draftFingerprint!,
            columns: draft.columns,
            groupIds:
              fileIndex === 0
                ? draft.tableName === 'ORDERS'
                  ? ['mixed', 'shared']
                  : ['detail']
                : ['report'],
          },
        })),
      ),
      edges: [],
      groups:
        fileIndex === 0
          ? [
              { id: 'mixed', name: '混合库', order: 0 },
              { id: 'shared', name: '共享', order: 1 },
              { id: 'detail', name: '明细', order: 2 },
            ]
          : [{ id: 'report', name: '报表', order: 0 }],
    };
    document.edges = [
      {
        id: `${fileId}-edge`,
        type: 'relation',
        source: document.nodes[0]!.id,
        target: document.nodes[1]!.id,
        data: { relationType: '1:N', relationDetail: { ID: 'ID' } },
      },
    ];
    const body = createLocodeDatabaseModuleTableDesignContent(
      { serviceId: '', serviceName: document.name },
      aggregateResourceBundles(fileId, document.name, Object.fromEntries(state)),
      document,
    );
    filesystem.files.set(fileId, { name: document.name, content: { ...body } });
    revisions.set(fileId, 1);
    return document;
  });
  const context: LocodeDatabaseCommandContext = {
    applicationId,
    filesystem,
    persistence,
    readDesignFile: vi.fn(async (fileId) => ({
      content: await filesystem.readFile(fileId),
      localRevision: revisions.get(fileId)!,
    })),
    writeDesignFile: vi.fn(async (fileId, content, expected) => {
      if (revisions.get(fileId) !== expected) throw new Error('设计文件版本冲突');
      await filesystem.writeFile(fileId, content);
      revisions.set(fileId, expected + 1);
      return { localRevision: expected + 1, content };
    }),
  };
  const single = (resourceId: string, tableName: string) => {
    const bundle = state.get(resourceId)!;
    const draft = bundle.draft.tables.find((table) => table.tableName === tableName);
    const metadata = bundle.metadata.tables.find((table) => table.tableName === tableName);
    const physical = bundle.physical.tables.find((table) => table.tableName === tableName);
    return {
      ...(draft ? { draft } : {}),
      ...(metadata ? { metadata } : {}),
      ...(physical ? { physical } : {}),
    };
  };
  const api = createApi({
    listResources: vi.fn(async () => resources),
    readSingleTableSchema: vi.fn(async (resource, input) =>
      single(resource.serviceId, input.tableName),
    ),
    readDraftTableById: vi.fn(async ({ tableId }) => {
      for (const [resourceId, bundle] of state) {
        const draft = bundle.draft.tables.find((table) => table.id === tableId);
        if (draft) return { resourceId, draft };
      }
      return undefined;
    }),
    scanSchemaBundle: vi.fn(async (resource) => {
      const bundle = state.get(resource.serviceId)!;
      return createDatabaseSchemaBundle({
        ...bundle,
        physicalDrift: computePhysicalDrift(bundle.metadata, bundle.physical),
      });
    }),
    saveDraftTableColumns: vi.fn(async ({ tableId, expectedFingerprint, columns }) => {
      const bundle = [...state.values()].find((part) =>
        part.draft.tables.some((table) => table.id === tableId),
      )!;
      const index = bundle.draft.tables.findIndex((table) => table.id === tableId);
      const previous = bundle.draft.tables[index]!;
      if (previous.draftFingerprint !== expectedFingerprint) throw new Error('表结构草稿版本冲突');
      const saved = {
        ...previous,
        columns,
        draftFingerprint: `${expectedFingerprint}-saved`,
        publishStatus: 'W' as const,
      };
      bundle.draft.tables[index] = saved;
      return saved;
    }),
    publishTable: vi.fn(async ({ databaseId, tableId }) => {
      const bundle = state.get(databaseId!)!;
      const draft = bundle.draft.tables.find((table) => table.id === tableId)!;
      if (!draft) throw new Error('发布数据库或表身份错误');
      draft.publishStatus = 'S';
      bundle.metadata.tables = bundle.metadata.tables.map((table) =>
        table.tableName === draft.tableName
          ? { ...table, columns: draft.columns.map((column) => ({ ...column })) }
          : table,
      );
      bundle.physical.tables = bundle.physical.tables.map((table) =>
        table.tableName === draft.tableName
          ? { ...table, columns: draft.columns.map((column) => ({ ...column })) }
          : table,
      );
    }),
    syncTables: vi.fn(async ({ databaseId, tableNames }) => {
      const bundle = state.get(databaseId)!;
      for (const tableName of tableNames ?? []) {
        const physical = bundle.physical.tables.find((table) => table.tableName === tableName);
        if (physical)
          bundle.metadata.tables = bundle.metadata.tables.map((table) =>
            table.tableName === tableName ? { ...table, columns: physical.columns } : table,
          );
      }
      return {
        databaseId,
        tables: (tableNames ?? []).map((tableName: string) => ({
          tableName,
          ...single(databaseId, tableName),
        })),
      };
    }),
  });
  return { resources, state, filesystem, persistence, context, api, documents };
}

describe('shared design workflows through the database host', () => {
  it('refreshes only frozen targets while retaining other tables and databases', async () => {
    const { resources, state, context, api } = createSharedDesignScenario('targeted-refresh');
    const opened = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'design-a',
      openTab: false,
    });
    const before = opened!.schemaBundle!;
    const target = state.get(resources[0]!.serviceId)!.draft.tables[0]!;
    target.columns = [...target.columns, { name: 'TARGET_ONLY', type: 'VARCHAR' }];
    vi.mocked(api.readSingleTableSchema).mockClear();
    vi.mocked(api.listResources).mockClear();
    const bundle = await refreshLocodeDatabaseTables(context, api, {
      fileId: 'design-a',
      targets: [
        { resourceId: resources[0]!.serviceId, tableName: target.tableName },
        { resourceId: resources[0]!.serviceId, tableName: target.tableName.toLowerCase() },
      ],
    });
    expect(api.readSingleTableSchema).toHaveBeenCalledOnce();
    expect(api.readSingleTableSchema).toHaveBeenCalledWith(resources[0], {
      tableName: target.tableName,
    });
    expect(api.listResources).toHaveBeenCalledOnce();
    expect(bundle.byResource![resources[0]!.serviceId]!.draft.tables[0]!.columns).toEqual(
      target.columns,
    );
    expect(bundle.byResource![resources[0]!.serviceId]!.draft.tables[1]).toEqual(
      before.byResource![resources[0]!.serviceId]!.draft.tables[1],
    );
    expect(bundle.byResource![resources[1]!.serviceId]).toEqual(
      before.byResource![resources[1]!.serviceId],
    );
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(api.readPhysicalSchema).not.toHaveBeenCalled();
    expect(context.writeDesignFile).not.toHaveBeenCalled();
  });

  it('returns the existing design sources for an empty target set without remote reads', async () => {
    const { context, api } = createSharedDesignScenario('empty-target-refresh');
    const bundle = await refreshLocodeDatabaseTables(context, api, {
      fileId: 'design-a',
      targets: [],
    });
    expect(bundle.byResource && Object.keys(bundle.byResource)).toHaveLength(2);
    expect(api.listResources).not.toHaveBeenCalled();
    expect(api.readSingleTableSchema).not.toHaveBeenCalled();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(api.readPhysicalSchema).not.toHaveBeenCalled();
  });

  it('retains cached sources for an extra database referenced only by the unsaved document', async () => {
    const { resources, filesystem, context, api } = createSharedDesignScenario('dirty-extra-db');
    const opened = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'design-a',
      openTab: false,
    });
    const onlyA = {
      ...opened!.document,
      resources: opened!.document.resources!.filter(
        (ref) => ref.resourceId === resources[0]!.serviceId,
      ),
      nodes: opened!.document.nodes.filter(
        (node) => node.data.resourceId === resources[0]!.serviceId,
      ),
    };
    const saved = createLocodeDatabaseModuleTableDesignContent(
      resources[0]!,
      opened!.schemaBundle!.byResource![resources[0]!.serviceId]!,
      onlyA,
    );
    filesystem.files.set('design-a', { name: 'design-a.db.json', content: { ...saved } });
    vi.mocked(api.readSingleTableSchema).mockClear();
    const bundle = await refreshLocodeDatabaseTables(context, api, {
      fileId: 'design-a',
      resourceIds: resources.map((resource) => resource.serviceId),
      targets: [{ resourceId: resources[0]!.serviceId, tableName: 'ORDERS' }],
    });
    expect(bundle.byResource![resources[1]!.serviceId]).toEqual(
      opened!.schemaBundle!.byResource![resources[1]!.serviceId],
    );
    expect(api.readSingleTableSchema).toHaveBeenCalledExactlyOnceWith(resources[0], {
      tableName: 'ORDERS',
    });
    expect(api.readPhysicalSchema).not.toHaveBeenCalled();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
  });

  it('uses the latest unrelated database cache when targeted read results arrive later', async () => {
    const { resources, state, context, api } = createSharedDesignScenario('other-db-updated');
    const opened = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'design-a',
      openTab: false,
    });
    const entered = createDeferred();
    const pending = createDeferred<LocodeDatabaseSingleTableSchemaResult>();
    vi.mocked(api.readSingleTableSchema).mockClear();
    vi.mocked(api.readSingleTableSchema).mockImplementationOnce(async () => {
      entered.resolve();
      return pending.promise;
    });
    const first = refreshLocodeDatabaseTables(context, api, {
      fileId: 'design-a',
      targets: [{ resourceId: resources[0]!.serviceId, tableName: 'ORDERS' }],
    });
    await entered.promise;
    const otherDraft = state.get(resources[1]!.serviceId)!.draft.tables[0]!;
    otherDraft.columns = [...otherDraft.columns, { name: 'OTHER_DB_CHANGE', type: 'VARCHAR' }];
    const other = await refreshLocodeDatabaseTables(context, api, {
      fileId: 'design-a',
      targets: [{ resourceId: resources[1]!.serviceId, tableName: 'ORDERS' }],
    });
    const firstSources = opened!.schemaBundle!.byResource![resources[0]!.serviceId]!;
    pending.resolve({
      draft: firstSources.draft.tables[0]!,
      metadata: firstSources.metadata.tables[0]!,
      physical: firstSources.physical.tables[0]!,
    });
    const bundle = await first;
    expect(bundle.byResource![resources[1]!.serviceId]).toEqual(
      other.byResource![resources[1]!.serviceId],
    );
    expect(bundle.byResource![resources[1]!.serviceId]!.draft.tables[0]!.columns).toEqual(
      otherDraft.columns,
    );
    expect(api.readSingleTableSchema).toHaveBeenCalledTimes(2);
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
  });

  it('does not read or replace any table while the workspace has global edit protection', async () => {
    const { resources, context, api } = createSharedDesignScenario('global-refresh-protection');
    await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'design-a',
      openTab: false,
    });
    vi.mocked(api.readSingleTableSchema).mockClear();
    const before = await refreshLocodeDatabaseTables(context, api, {
      fileId: 'design-a',
      targets: [],
    });
    const result = await refreshLocodeDatabaseTables(
      {
        ...context,
        withDatabaseProtection: async (_targets, work) => work({ '*': 'workspace maintenance' }),
      },
      api,
      {
        fileId: 'design-a',
        targets: [{ resourceId: resources[0]!.serviceId, tableName: 'ORDERS' }],
      },
    );
    const targetResourceId = resources[0]!.serviceId;
    for (const source of ['draft', 'metadata', 'physical'] as const) {
      expect(result.byResource![targetResourceId]![source].tableReadStatus?.ORDERS).toBe(
        'incomplete',
      );
      expect(result.byResource![targetResourceId]![source].tables[0]!.columns).toEqual(
        before.byResource![targetResourceId]![source].tables[0]!.columns,
      );
    }
    expect(result.byResource![resources[1]!.serviceId]).toEqual(
      before.byResource![resources[1]!.serviceId],
    );
    const cached = await readCachedLocodeDatabaseSchemaBundle(context, api, {
      resourceId: targetResourceId,
    });
    expect(cached).toEqual(before.byResource![targetResourceId]);
    expect(api.readSingleTableSchema).not.toHaveBeenCalled();
    expect(api.readPhysicalSchema).not.toHaveBeenCalled();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
  });

  it('rejects unbound targets before reading any table and skips protected edits', async () => {
    const { resources, state, context, api } = createSharedDesignScenario('guarded-refresh');
    await expect(
      refreshLocodeDatabaseTables(context, api, {
        fileId: 'design-a',
        targets: [{ resourceId: 'unbound', tableName: 'ORDERS' }],
      }),
    ).rejects.toThrow('数据库不属于当前应用或已解绑');
    expect(api.readSingleTableSchema).not.toHaveBeenCalled();
    const guarded: LocodeDatabaseCommandContext = {
      ...context,
      withDatabaseProtection: async (_targets, work) =>
        work({ [tableIdentityKey(resources[0]!.serviceId, 'ORDERS')]: 'unsaved draft' }),
    };
    const before = await refreshLocodeDatabaseTables(context, api, {
      fileId: 'design-a',
      targets: [],
    });
    state.get(resources[0]!.serviceId)!.draft.tables[0]!.columns = [];
    const bundle = await refreshLocodeDatabaseTables(guarded, api, {
      fileId: 'design-a',
      targets: ['ORDERS', 'DETAIL'].map((tableName) => ({
        resourceId: resources[0]!.serviceId,
        tableName,
      })),
    });
    expect(api.readSingleTableSchema).toHaveBeenCalledExactlyOnceWith(resources[0], {
      tableName: 'DETAIL',
    });
    for (const source of ['draft', 'metadata', 'physical'] as const) {
      expect(bundle.byResource![resources[0]!.serviceId]![source].tableReadStatus?.ORDERS).toBe(
        'incomplete',
      );
      expect(bundle.byResource![resources[0]!.serviceId]![source].tables[0]!.columns).toEqual(
        before.byResource![resources[0]!.serviceId]![source].tables[0]!.columns,
      );
    }
    const cached = await readCachedLocodeDatabaseSchemaBundle(context, api, {
      resourceId: resources[0]!.serviceId,
    });
    expect(cached!.draft.tableReadStatus?.ORDERS).not.toBe('incomplete');
    expect(cached!.draft.tables[0]!.readStatus).not.toBe('incomplete');
  });

  it('rejects late target results after a newer resource refresh and retains its result', async () => {
    const { resources, context, api } = createSharedDesignScenario('late-target-refresh');
    const entered = createDeferred();
    const oldRead = createDeferred<LocodeDatabaseSingleTableSchemaResult>();
    vi.mocked(api.readSingleTableSchema).mockImplementationOnce(async () => {
      entered.resolve();
      return oldRead.promise;
    });
    const older = refreshLocodeDatabaseTables(context, api, {
      fileId: 'design-a',
      targets: [{ resourceId: resources[0]!.serviceId, tableName: 'ORDERS' }],
    });
    const rejected = expect(older).rejects.toThrow('数据库结构读取结果已失效');
    await entered.promise;
    const current = await refreshLocodeDatabaseTables(context, api, {
      fileId: 'design-a',
      targets: [{ resourceId: resources[0]!.serviceId, tableName: 'DETAIL' }],
    });
    oldRead.resolve({});
    await rejected;
    const cached = await readCachedLocodeDatabaseSchemaBundle(context, api, {
      resourceId: resources[0]!.serviceId,
    });
    expect(cached).toEqual(current.byResource![resources[0]!.serviceId]);
    expect(cached!.draft.tables.map((table) => table.tableName)).toEqual(['ORDERS', 'DETAIL']);
  });

  it('limits targeted reads to eight and stops dispatching after the workspace changes', async () => {
    const { resources, context, api } = createSharedDesignScenario('bounded-target-refresh');
    let active = true;
    const entered = createDeferred();
    const pending = createDeferred<LocodeDatabaseSingleTableSchemaResult>();
    vi.mocked(api.readSingleTableSchema).mockImplementation(async () => {
      if (vi.mocked(api.readSingleTableSchema).mock.calls.length === 8) entered.resolve();
      return pending.promise;
    });
    const refresh = refreshLocodeDatabaseTables({ ...context, isActive: () => active }, api, {
      fileId: 'design-a',
      targets: Array.from({ length: 12 }, (_, index) => ({
        resourceId: resources[0]!.serviceId,
        tableName: `TABLE_${index}`,
      })),
    });
    const rejected = expect(refresh).rejects.toThrow('工作区已切换');
    await entered.promise;
    expect(api.readSingleTableSchema).toHaveBeenCalledTimes(8);
    active = false;
    pending.resolve({});
    await rejected;
    expect(api.readSingleTableSchema).toHaveBeenCalledTimes(8);
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
  });

  it('saves groups and layout without merging newer database caches into unrelated file sources', async () => {
    const { resources, state, filesystem, context, api } =
      createSharedDesignScenario('layout-sources');
    const opened = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'design-a',
      openTab: false,
    });
    const document: DatabaseERDocument = {
      ...opened!.document,
      groups: [...opened!.document.groups, { id: 'empty', name: '空分组', order: 20 }],
      nodes: opened!.document.nodes.map((node) => ({ ...node, position: { x: 700, y: 900 } })),
    };
    const working = serializeDesignDocument(document);
    const untouched = structuredClone(await filesystem.readFile('design-b'));
    for (const part of state.values()) {
      for (const source of ['metadata', 'physical'] as const) {
        part[source].tables = part[source].tables.map((table) => ({
          ...table,
          tableComment: 'cache is newer than the file snapshot',
          columns: [...table.columns, { name: 'CACHE_ONLY', type: 'VARCHAR', length: 20 }],
        }));
      }
    }
    const refreshed = await refreshLocodeDatabaseTables(context, api, {
      fileId: 'design-a',
      targets: document.nodes.map((node) => ({
        resourceId: node.data.resourceId!,
        tableName: node.data.tableName,
      })),
    });
    expect(refreshed.metadata.tables[0]!.columns.at(-1)?.name).toBe('CACHE_ONLY');
    vi.mocked(api.readSingleTableSchema).mockClear();
    vi.mocked(api.readDraftTableById!).mockClear();
    vi.mocked(api.listResources).mockClear();

    const saved = await persistLocodeDatabaseResourceTableDesign(context, api, {
      fileId: 'design-a',
      document,
    });

    expect(saved?.content).toEqual(working);
    expect(await filesystem.readFile('design-a')).toEqual(working);
    expect(await filesystem.readFile('design-b')).toEqual(untouched);
    expect(api.readSingleTableSchema).not.toHaveBeenCalled();
    expect(api.readDraftTableById).not.toHaveBeenCalled();
    expect(api.listResources).not.toHaveBeenCalled();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(api.publishTable).not.toHaveBeenCalled();
    expect(api.syncTables).not.toHaveBeenCalled();
    expect(resources).toHaveLength(2);
  });

  it('returns the actual atomic write receipt rather than the submitted table design', async () => {
    const { context, api } = createSharedDesignScenario('saved-source-receipt');
    const opened = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'design-a',
      openTab: false,
    });
    const document = {
      ...opened!.document,
      groups: [{ id: 'receipt-group', name: '回执分组', order: 0 }],
    };
    const receipt = {
      ...serializeDesignDocument(document),
      receiptExtension: 'canonical native body',
    };
    context.writeDesignFile = vi.fn(async () => ({ localRevision: 20, content: receipt }));

    const result = await persistLocodeDatabaseResourceTableDesign(context, api, {
      fileId: 'design-a',
      document,
    });

    expect(result).toEqual({ localRevision: 20, content: receipt });
    expect(result?.content).toBe(receipt);
  });

  it('saves an imported design after editing and publishing shared tables without conflicting with its own baseline', async () => {
    const { resources, filesystem, context, api } = createSharedDesignScenario('published-save');
    const fileId = 'design-a';
    const original = structuredClone(await filesystem.readFile(fileId));
    const untouched = structuredClone(await filesystem.readFile('design-b'));
    const sessions = new DocumentSessionManager();
    sessions.ensureSession({ fileId, docType: 'tableDesign', content: original });
    const read = context.readDesignFile!;
    const write = context.writeDesignFile!;
    // Use the same session acknowledgement as the App database command context,
    // rather than treating the runtime document's revision as the saved baseline.
    context.readDesignFile = async (id) => {
      const session = sessions.getSession(id);
      return {
        ...(await read(id)),
        editorBaseline: session?.persistedContent,
        editorWorkingContent: session?.workingContent,
      };
    };
    context.writeDesignFile = vi.fn(async (id, content, expected, submitted = content) => {
      const session = sessions.getSession(id)!;
      const revision = session.revision;
      const localRevision = await write(id, content, expected, submitted);
      sessions.acknowledgeSavedContent(
        id,
        await filesystem.readFile(id),
        sameFileContent(session.workingContent, submitted) ? revision : revision - 1,
        submitted,
      );
      return localRevision;
    });
    context.onSaveConflict = vi.fn();
    const opened = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: fileId,
      openTab: false,
    });
    let document = opened!.document;
    for (let round = 1; round <= 2; round++) {
      const savedBefore = structuredClone(await filesystem.readFile(fileId));
      const table = document.nodes[0]!;
      const columns = [
        ...table.data.columns,
        { name: `MANUAL_${round}`, type: 'VARCHAR', length: 40 },
      ];
      await saveLocodeDatabaseDraftTableColumns(context, api, {
        fileId,
        resourceId: resources[0]!.serviceId,
        tableName: table.data.tableName,
        expectedFingerprint: table.data.draftFingerprint!,
        columns,
      });
      await publishLocodeDatabaseDraftTable(context, api, {
        fileId,
        resourceId: resources[0]!.serviceId,
        tableName: table.data.tableName,
        tableId: table.data.draftTableId!,
        fingerprint: 'review',
      });
      const bundle = await readCachedLocodeDatabaseSchemaBundle(context, api, {
        fileId,
        resourceIds: document.resources!.map((resource) => resource.resourceId),
      });
      document = applyWrittenSchemaBundle(document, bundle!, [
        { resourceId: resources[0]!.serviceId, tableName: table.data.tableName },
      ]);
      // Publication updates the displayed source snapshots, not this file's saved body.
      sessions.updateWorkingContent(fileId, serializeDesignDocument(document), false);
      expect(await filesystem.readFile(fileId)).toEqual(savedBefore);
      expect(sessions.getSession(fileId)?.persistedContent).toEqual(savedBefore);
      document = {
        ...document,
        nodes: document.nodes.map((node, index) =>
          index === 0 ? { ...node, position: { x: 500 + round * 20, y: 300 } } : node,
        ),
      };
      sessions.updateWorkingContent(fileId, serializeDesignDocument(document), true);
      const saved = await persistLocodeDatabaseResourceTableDesign(context, api, {
        fileId,
        document,
      });
      expect(saved?.localRevision).toBe(1 + round);
      expect(context.onSaveConflict).not.toHaveBeenCalled();
      const stored = await filesystem.readFile(fileId);
      expect(sessions.getSession(fileId)).toMatchObject({
        persistedContent: stored,
        workingContent: stored,
        dirty: false,
      });
      document = {
        ...document,
        ...(saved?.localRevision !== undefined ? { localRevision: saved.localRevision } : {}),
        ...(saved?.content ? { tableDesignSource: saved.content } : {}),
      };
      const persisted = normalizeDatabaseDocument(stored);
      expect(persisted.nodes[0]!.data.columns).toMatchObject(columns);
      expect(persisted.nodes[0]!.position).toEqual(document.nodes[0]!.position);
    }
    expect(context.writeDesignFile).toHaveBeenCalledTimes(2);
    expect(api.publishTable).toHaveBeenCalledTimes(2);
    expect(await filesystem.readFile('design-b')).toEqual(untouched);
  });

  it('publishes and reverse-engineers the two same-name tables in one mixed group, preserving the other group', async () => {
    const { resources, state, context, api } = createSharedDesignScenario('mixed-host');
    const opened = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'design-a',
      openTab: false,
    });
    const targets = opened!.document.nodes.filter((node) => node.data.groupIds?.includes('mixed'));
    expect(targets).toHaveLength(2);
    for (const node of targets) {
      await publishLocodeDatabaseDraftTable(context, api, {
        fileId: 'design-a',
        resourceId: node.data.resourceId!,
        tableName: node.data.tableName,
        tableId: node.data.draftTableId!,
        fingerprint: 'review',
      });
    }
    expect(api.publishTable).toHaveBeenCalledTimes(2);
    expect(api.publishTable).toHaveBeenCalledWith({
      databaseId: resources[0]!.serviceId,
      tableId: `${resources[0]!.serviceId}-ORDERS`,
      fingerprint: 'review',
    });
    expect(api.publishTable).toHaveBeenCalledWith({
      databaseId: resources[1]!.serviceId,
      tableId: `${resources[1]!.serviceId}-ORDERS`,
      fingerprint: 'review',
    });
    for (const resource of resources) {
      state.get(resource.serviceId)!.physical.tables[0]!.columns.push({
        name: `EXTERNAL_${resource.serviceId.endsWith('-a') ? 'A' : 'B'}`,
        type: 'INTEGER',
      });
    }
    for (const node of targets) {
      await syncLocodeDatabaseSingleTableMetadata(context, api, {
        fileId: 'design-a',
        resourceId: node.data.resourceId!,
        tableName: node.data.tableName,
      });
    }
    expect(api.syncTables).toHaveBeenCalledTimes(2);
    for (const resource of resources) {
      const bundle = await readCachedLocodeDatabaseSchemaBundle(context, api, { resource });
      expect(
        bundle?.metadata.tables.find((table) => table.tableName === 'ORDERS')?.columns,
      ).toHaveLength(3);
      expect(
        bundle?.draft.tables.find((table) => table.tableName === 'ORDERS')?.columns,
      ).toHaveLength(2);
    }
    expect(state.get(resources[0]!.serviceId)!.draft.tables[1]!.publishStatus).toBe('W');
    expect(state.get(resources[0]!.serviceId)!.metadata.tables[1]!.columns).toHaveLength(2);
    const reopened = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'design-a',
      openTab: false,
    });
    expect(
      reopened?.document.nodes.map((node) => ({ id: node.id, groupIds: node.data.groupIds })),
    ).toEqual(
      opened!.document.nodes.map((node) => ({ id: node.id, groupIds: node.data.groupIds })),
    );
  });

  it('reads a shared draft saved from another file and page while keeping each file membership, layout and edges', async () => {
    const { resources, filesystem, context, api } = createSharedDesignScenario('shared-files-host');
    const openedA = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'design-a',
      openTab: false,
    });
    const pageB = { ...context, persistence: createMemoryPersistence() };
    const openedB = await openLocodeTableDesignDocumentDraft(pageB, api, {
      docId: 'design-b',
      openTab: false,
    });
    const beforeB = JSON.stringify(filesystem.files.get('design-b'));
    const sharedA = openedA!.document.nodes[0]!;
    const sharedB = openedB!.document.nodes[0]!;
    const columns = [...sharedA.data.columns, { name: 'LOCAL_NOTE', type: 'VARCHAR', length: 200 }];
    await saveLocodeDatabaseDraftTableColumns(context, api, {
      fileId: 'design-a',
      resourceId: resources[0]!.serviceId,
      tableName: sharedA.data.tableName,
      expectedFingerprint: sharedA.data.draftFingerprint!,
      columns,
    });
    await expect(
      saveLocodeDatabaseDraftTableColumns(pageB, api, {
        fileId: 'design-b',
        resourceId: resources[0]!.serviceId,
        tableName: sharedB.data.tableName,
        expectedFingerprint: sharedB.data.draftFingerprint!,
        columns: [...sharedB.data.columns, { name: 'OTHER_LOCAL', type: 'INTEGER' }],
      }),
    ).rejects.toThrow('表结构草稿版本冲突');
    const nextA = {
      ...openedA!.document,
      nodes: openedA!.document.nodes
        .filter((node) => node.data.tableName !== 'DETAIL')
        .map((node) => ({
          ...node,
          position: { x: node.position.x + 200, y: node.position.y + 100 },
        })),
      edges: [],
    };
    await persistLocodeDatabaseResourceTableDesign(context, api, {
      fileId: 'design-a',
      document: nextA,
    });
    expect(JSON.stringify(filesystem.files.get('design-b'))).toBe(beforeB);
    const reopenedB = await openLocodeTableDesignDocumentDraft(pageB, api, {
      docId: 'design-b',
      openTab: false,
    });
    expect(reopenedB?.document.nodes).toHaveLength(3);
    expect(reopenedB?.document.nodes[0]?.data.columns).toMatchObject(columns);
    expect(reopenedB?.document.nodes[0]?.data.draftTableId).toBe(sharedA.data.draftTableId);
    expect(
      reopenedB?.document.nodes.map((node) => ({
        id: node.id,
        position: node.position,
        groupIds: node.data.groupIds,
      })),
    ).toEqual(
      openedB!.document.nodes.map((node) => ({
        id: node.id,
        position: node.position,
        groupIds: node.data.groupIds,
      })),
    );
    expect(reopenedB?.document.edges).toEqual(openedB!.document.edges);
    const reopenedA = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'design-a',
      openTab: false,
    });
    expect(reopenedA?.document.nodes).toHaveLength(2);
    expect(reopenedA?.document.nodes[0]?.position).toEqual(nextA.nodes[0]!.position);
    expect(reopenedA?.document.nodes[0]?.data.groupIds).toEqual(['mixed', 'shared']);
    expect(api.saveDraftTableColumns).toHaveBeenCalledWith(
      expect.objectContaining({ expectedFingerprint: sharedA.data.draftFingerprint }),
    );
  });

  it('rejects an older file-open member read after another page saves the same shared draft', async () => {
    const { resources, state, context, api } = createSharedDesignScenario('late-open-host');
    const openedA = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'design-a',
      openTab: false,
    });
    const draft = state.get(resources[0]!.serviceId)!.draft.tables[0]!;
    const entered = createDeferred();
    const read =
      createDeferred<Awaited<ReturnType<LocodeDatabaseResourceApi['readSingleTableSchema']>>>();
    vi.mocked(api.readSingleTableSchema).mockImplementationOnce(async () => {
      entered.resolve();
      return read.promise;
    });
    const oldOpen = openLocodeTableDesignDocumentDraft(
      { ...context, persistence: createMemoryPersistence() },
      api,
      { docId: 'design-b', openTab: false },
    );
    await entered.promise;
    await saveLocodeDatabaseDraftTableColumns(context, api, {
      fileId: 'design-a',
      resourceId: resources[0]!.serviceId,
      tableName: draft.tableName,
      expectedFingerprint: openedA!.document.nodes[0]!.data.draftFingerprint!,
      columns: [...draft.columns, { name: 'CURRENT_NOTE', type: 'VARCHAR' }],
    });
    read.resolve({ draft });
    await expect(oldOpen).rejects.toThrow('数据库结构读取结果已失效');
    const current = await readCachedLocodeDatabaseSchemaBundle(context, api, {
      resourceId: resources[0]!.serviceId,
    });
    expect(current?.draft.tables[0]?.columns.map((column) => column.name)).toEqual([
      'ID',
      'NAME',
      'CURRENT_NOTE',
    ]);
  });

  it('combines external table deletion, column deletion, type changes and additions across two files, groups and databases', async () => {
    const { resources, state, filesystem, context, api } =
      createSharedDesignScenario('combined-host');
    const openedA = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'design-a',
      openTab: false,
    });
    const openedB = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'design-b',
      openTab: false,
    });
    const savedFiles = ['design-a', 'design-b'].map((fileId) =>
      JSON.stringify(filesystem.files.get(fileId)),
    );
    const a = state.get(resources[0]!.serviceId)!;
    const b = state.get(resources[1]!.serviceId)!;
    a.physical.tables = a.physical.tables.filter((table) => table.tableName !== 'ORDERS');
    b.physical.tables[0]!.columns = [
      { name: 'ID', type: 'DECIMAL', length: 12, scale: 2 },
      { name: 'NEW_FLAG', type: 'INTEGER' },
    ];
    const scan = await enqueueLocodeDatabaseDiffScan(context, api, {
      fileId: 'design-a',
      force: true,
    });
    expect(scan?.status).toBe('success');
    let bundle = await readCachedLocodeDatabaseSchemaBundle(context, api, { fileId: 'design-a' });
    expect(
      bundle?.byResource?.[resources[0]!.serviceId]?.physicalDrift.tables.find(
        (table) => table.tableName === 'ORDERS',
      )?.status,
    ).toBe('metadata_missing_in_physical');
    expect(bundle?.byResource?.[resources[1]!.serviceId]?.physicalDrift.tables[0]?.status).toBe(
      'different',
    );
    for (const resource of resources)
      await syncLocodeDatabaseSingleTableMetadata(context, api, {
        fileId: 'design-a',
        resourceId: resource.serviceId,
        tableName: 'ORDERS',
      });
    await enqueueLocodeDatabaseDiffScan(context, api, { fileId: 'design-b', force: true });
    bundle = await readCachedLocodeDatabaseSchemaBundle(context, api, { fileId: 'design-b' });
    const importedB = bundle?.byResource?.[resources[1]!.serviceId];
    expect(importedB?.metadata.tables[0]?.columns).toEqual(b.physical.tables[0]!.columns);
    expect(importedB?.metadata.tables[0]?.writeOptLog).toBe('T');
    expect(importedB?.draft.tables[0]?.columns.map((column) => column.name)).toEqual([
      'ID',
      'NAME',
    ]);
    expect(importedB?.draft.tables[0]?.id).toBe(`${resources[1]!.serviceId}-ORDERS`);
    expect(
      bundle?.byResource?.[resources[0]!.serviceId]?.physicalDrift.tables.find(
        (table) => table.tableName === 'ORDERS',
      )?.status,
    ).toBe('metadata_missing_in_physical');
    expect(api.publishTable).not.toHaveBeenCalled();
    expect(
      ['design-a', 'design-b'].map((fileId) => JSON.stringify(filesystem.files.get(fileId))),
    ).toEqual(savedFiles);
    for (const [index, fileId] of ['design-a', 'design-b'].entries()) {
      const reopened = await openLocodeTableDesignDocumentDraft(context, api, {
        docId: fileId,
        openTab: false,
      });
      const original = index === 0 ? openedA!.document : openedB!.document;
      expect(
        reopened?.document.nodes.map((node) => ({
          id: node.id,
          position: node.position,
          groupIds: node.data.groupIds,
          draftTableId: node.data.draftTableId,
        })),
      ).toEqual(
        original.nodes.map((node) => ({
          id: node.id,
          position: node.position,
          groupIds: node.data.groupIds,
          draftTableId: node.data.draftTableId,
        })),
      );
      expect(reopened?.document.edges).toEqual(original.edges);
    }
  });
});

describe('database resource host helpers', () => {
  it('lists document summaries and local files without requiring document body readers', async () => {
    const filesystem = createMemoryFilesystem();
    filesystem.files.set('remote-doc', { name: '数据库设计.db.json', content: {} });
    filesystem.files.set('local-doc', { name: '本地设计.db.json', content: {} });
    const summary = {
      docId: 'remote-doc',
      applicationId: 'summary-app',
      moduleId: 'summary-app',
      docType: 'tableDesign' as const,
      docName: '数据库设计.db.json',
    };
    const api = createApi({ listTableDesignDocuments: vi.fn(async () => [summary]) });
    const result = await listLocodeTableDesignDocumentList(
      {
        applicationId: 'summary-app',
        topUnit: 'test-unit',
        filesystem,
        persistence: createMemoryPersistence(),
      },
      api,
    );
    expect(result.documents).toEqual([
      { ...summary, draftFileId: 'remote-doc' },
      expect.objectContaining({ docId: 'local-doc', draftFileId: 'local-doc' }),
    ]);
    expect(result.canCreate).toBe(true);
    expect(filesystem.readFile).not.toHaveBeenCalled();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
  });

  it('tracks a renamed and moved shared draft by ID when opening another design, preserving node, groups and edges', async () => {
    const oldResource = { serviceId: 'tracked-old-db', serviceName: '旧库' };
    const targetResource = { serviceId: 'tracked-target-db', serviceName: '目标库' };
    const oldDraft = {
      id: 'tracked-shared-draft',
      tableName: 'OLD_ORDERS',
      publishStatus: 'N' as const,
      position: { x: 20, y: 40 },
      columns: [{ name: 'ID', type: 'BIGINT' }],
    };
    const movedDraft = { ...oldDraft, tableName: 'NEW_ORDERS' };
    const document: DatabaseERDocument = {
      id: 'tracked-document',
      name: '共享表设计',
      resources: [{ resourceId: oldResource.serviceId, resourceName: oldResource.serviceName }],
      nodes: [
        {
          id: 'tracked-node',
          type: 'table',
          position: { x: 300, y: 500 },
          data: {
            resourceId: oldResource.serviceId,
            tableName: oldDraft.tableName,
            draftTableId: oldDraft.id,
            columns: oldDraft.columns,
            groupIds: ['group-a', 'group-b'],
          },
        },
        {
          id: 'partner-node',
          type: 'table',
          position: { x: 700, y: 500 },
          data: { resourceId: oldResource.serviceId, tableName: 'PARTNER', columns: [] },
        },
      ],
      groups: [
        { id: 'group-a', name: '组 A', order: 0 },
        { id: 'group-b', name: '组 B', order: 1 },
      ],
      edges: [
        {
          id: 'tracked-edge',
          type: 'relation',
          source: 'tracked-node',
          target: 'partner-node',
          data: {
            relationName: 'orders_partner',
            relationType: '1:N',
            relationDetail: { ID: 'ORDER_ID' },
          },
        },
      ],
    };
    const filesystem = createMemoryFilesystem();
    const raw = createLocodeDatabaseModuleTableDesignContent(
      oldResource,
      createSchemaBundle(oldResource, {
        draftTables: [oldDraft],
        metadataTables: [
          {
            id: 'tracked-partner-meta',
            tableName: 'PARTNER',
            position: { x: 700, y: 500 },
            columns: [],
          },
        ],
      }),
      document,
    );
    filesystem.files.set('tracked-file', { name: '共享表设计.db.json', content: { ...raw } });
    const before = JSON.stringify(filesystem.files.get('tracked-file'));
    const api = createApi({
      listResources: vi.fn(async () => [oldResource, targetResource]),
      readDraftTableById: vi.fn(async () => ({
        resourceId: targetResource.serviceId,
        draft: movedDraft,
      })),
      readSingleTableSchema: vi.fn(async (resource) =>
        resource.serviceId === targetResource.serviceId
          ? { draft: movedDraft }
          : {
              metadata: {
                id: 'tracked-partner-meta',
                tableName: 'PARTNER',
                position: { x: 700, y: 500 },
                columns: [],
              },
            },
      ),
    });
    const opened = await openLocodeTableDesignDocumentDraft(
      { applicationId: 'app-tracked-draft', filesystem, persistence: createMemoryPersistence() },
      api,
      { docId: 'tracked-file', openTab: false },
    );
    expect(api.readDraftTableById).toHaveBeenCalledWith({ tableId: oldDraft.id });
    expect(api.readSingleTableSchema).toHaveBeenCalledWith(targetResource, {
      tableName: movedDraft.tableName,
      verifiedDraft: movedDraft,
    });
    expect(opened?.document.nodes.find((node) => node.id === 'tracked-node')).toMatchObject({
      id: 'tracked-node',
      position: { x: 300, y: 500 },
      data: {
        resourceId: targetResource.serviceId,
        tableName: movedDraft.tableName,
        draftTableId: oldDraft.id,
        groupIds: ['group-a', 'group-b'],
      },
    });
    expect(opened?.document.edges).toEqual(document.edges);
    expect(opened?.schemaBundle?.byResource?.[targetResource.serviceId]?.draft.tables[0]?.id).toBe(
      oldDraft.id,
    );
    expect(opened?.schemaBundle?.byResource?.[oldResource.serviceId]?.draft.tables).toEqual([]);
    expect(JSON.stringify(filesystem.files.get('tracked-file'))).toBe(before);
    expect(filesystem.writeFile).not.toHaveBeenCalled();
  });

  it('retains the saved draft reference and reports identity read failure instead of treating it as missing', async () => {
    const resource = { serviceId: 'identity-read-fail-db', serviceName: '业务库' };
    const draft = {
      id: 'identity-read-fail-draft',
      tableName: 'ORDERS',
      publishStatus: 'N' as const,
      position: { x: 10, y: 20 },
      columns: [],
    };
    const filesystem = createMemoryFilesystem();
    const raw = createLocodeDatabaseModuleTableDesignContent(
      resource,
      createSchemaBundle(resource, { draftTables: [draft] }),
    );
    filesystem.files.set('identity-fail-file', { name: '读取失败.db.json', content: { ...raw } });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readDraftTableById: vi.fn(async () => {
        throw new Error('数据库连接失败');
      }),
      readSingleTableSchema: vi.fn(async () => ({ draft })),
    });
    const opened = await openLocodeTableDesignDocumentDraft(
      {
        applicationId: 'app-identity-read-fail',
        filesystem,
        persistence: createMemoryPersistence(),
      },
      api,
      { docId: 'identity-fail-file', openTab: false },
    );
    expect(opened?.document.nodes[0]?.data).toMatchObject({
      resourceId: resource.serviceId,
      tableName: draft.tableName,
      draftTableId: draft.id,
    });
    expect(opened?.scanError).toContain('数据库连接失败');
  });
  it('reads live physical table lists for bound resources without a document or diff cache', async () => {
    const resources = [
      { serviceId: 'live-db-a', serviceName: '库 A' },
      { serviceId: 'live-db-b', serviceName: '库 B' },
    ];
    let names = ['ORDERS'];
    const api = createApi({
      listResources: vi.fn(async () => resources),
      readPhysicalSchema: vi.fn(async (resource) =>
        createPhysicalSnapshot(
          resource,
          names.map((tableName) => ({
            id: `${resource.serviceId}:${tableName}`,
            tableName,
            position: { x: 0, y: 0 },
            columns: [],
          })),
        ),
      ),
    });
    const context = { applicationId: 'app-live-list' };
    expect(await listLocodePhysicalTables(context, api, { resourceId: 'live-db-a' })).toEqual([
      { tableName: 'ORDERS' },
    ]);
    names = ['ORDERS', 'NEW_PHYSICAL_TABLE'];
    expect(await listLocodePhysicalTables(context, api, { resourceId: 'live-db-a' })).toEqual([
      { tableName: 'ORDERS' },
      { tableName: 'NEW_PHYSICAL_TABLE' },
    ]);
    await listLocodePhysicalTables(context, api, { resourceId: 'live-db-b' });
    expect(api.readPhysicalSchema).toHaveBeenLastCalledWith(resources[1], {
      includeColumns: false,
    });
    expect(api.readPhysicalSchema).toHaveBeenCalledTimes(3);
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    await expect(listLocodePhysicalTables(context, api, { resourceId: 'unbound' })).rejects.toThrow(
      '数据库不属于当前应用或已解绑',
    );
  });

  it('excludes metadata-only missing-table placeholders from physical reverse-engineering candidates', async () => {
    const resource = { serviceId: 'physical-candidates', serviceName: 'Candidate DB' };
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readPhysicalSchema: vi.fn(async () =>
        createPhysicalSnapshot(
          resource,
          [
            ['EXISTING_TABLE', 'T'],
            ['EXISTING_VIEW', 'V'],
            ['MISSING_TABLE', 'Z'],
          ].map(([tableName, tableType]) => ({
            id: tableName!,
            tableName: tableName!,
            tableType: tableType!,
            position: { x: 0, y: 0 },
            columns: [],
          })),
        ),
      ),
    });
    await expect(
      listLocodePhysicalTables({ applicationId: 'candidate-app' }, api, {
        resourceId: resource.serviceId,
      }),
    ).resolves.toEqual([{ tableName: 'EXISTING_TABLE' }, { tableName: 'EXISTING_VIEW' }]);
    expect(api.readPhysicalSchema).toHaveBeenCalledExactlyOnceWith(resource, {
      includeColumns: false,
    });
    expect(api.readSingleTableSchema).not.toHaveBeenCalled();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
  });

  it('imports aligned metadata by reusing a shared draft without sync, restore or file writes', async () => {
    const resource = { serviceId: 'import-reuse-db', serviceName: '复用库' };
    const table = {
      tableName: 'ORDERS',
      position: { x: 0, y: 0 },
      columns: [{ name: 'ID', type: 'BIGINT' }],
    };
    const draft = {
      ...table,
      id: 'shared-draft',
      publishStatus: 'W' as const,
      columns: [...table.columns, { name: 'LOCAL_NOTE', type: 'VARCHAR' }],
    };
    const filesystem = createMemoryFilesystem();
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readSingleTableSchema: vi.fn(async () => ({
        physical: { ...table, id: 'real' },
        metadata: { ...table, id: 'meta' },
        draft,
      })),
      previewRevert: vi.fn(),
      revertTable: vi.fn(),
    });
    const result = await syncLocodeDatabaseSingleTableMetadata(
      { applicationId: 'app-import-reuse', filesystem, persistence: createMemoryPersistence() },
      api,
      { resourceId: resource.serviceId, tableName: 'ORDERS', ensureDraft: true },
    );
    expect(result?.draft.tables[0]).toMatchObject(draft);
    expect(api.syncTables).not.toHaveBeenCalled();
    expect(api.previewRevert).not.toHaveBeenCalled();
    expect(api.revertTable).not.toHaveBeenCalled();
    expect(filesystem.createFile).not.toHaveBeenCalled();
    expect(filesystem.writeFile).not.toHaveBeenCalled();
  });

  it('creates only a missing shared draft from freshly aligned metadata during physical import', async () => {
    const resource = { serviceId: 'import-create-db', serviceName: '导入库' };
    const table = {
      tableName: 'ORDERS',
      position: { x: 0, y: 0 },
      columns: [{ name: 'ID', type: 'BIGINT' }],
    };
    let restored = false;
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readSingleTableSchema: vi.fn(async () => ({
        physical: { ...table, id: 'real' },
        metadata: { ...table, id: 'meta' },
        ...(restored
          ? {
              draft: {
                ...table,
                id: 'created-shared-draft',
                publishStatus: 'S' as const,
              },
            }
          : {}),
      })),
      previewRevert: vi.fn(async () => ({ fingerprint: 'live-baseline', sql: [] })),
      revertTable: vi.fn(async () => {
        restored = true;
      }),
    });
    const result = await syncLocodeDatabaseSingleTableMetadata(
      { applicationId: 'app-import-create', persistence: createMemoryPersistence() },
      api,
      { resourceId: resource.serviceId, tableName: 'ORDERS', ensureDraft: true },
    );
    expect(result?.draft.tables).toHaveLength(1);
    expect(result?.draft.tables[0]?.id).toBe('created-shared-draft');
    expect(api.syncTables).not.toHaveBeenCalled();
    expect(api.revertTable).toHaveBeenCalledExactlyOnceWith({
      resourceId: resource.serviceId,
      tableName: 'ORDERS',
      metadataTableId: 'meta',
      fingerprint: 'live-baseline',
    });
  });

  it('preserves an existing draft when reverse-engineering responses omit the unchanged draft body', async () => {
    const resource = { serviceId: 'import-partial-response-db', serviceName: '部分返回库' };
    const table = {
      tableName: 'ORDERS',
      position: { x: 0, y: 0 },
      columns: [{ name: 'ID', type: 'BIGINT' }],
    };
    const draft = {
      ...table,
      id: 'existing-draft',
      publishStatus: 'W' as const,
      columns: [...table.columns, { name: 'UNPUBLISHED', type: 'VARCHAR' }],
    };
    let synced = false;
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readSingleTableSchema: vi.fn(async () => ({
        physical: { ...table, id: 'real' },
        draft,
        metadata: {
          ...table,
          id: 'meta',
          columns: [{ name: 'ID', type: synced ? 'BIGINT' : 'VARCHAR' }],
        },
      })),
      syncTables: vi.fn(async () => {
        synced = true;
        return {
          databaseId: resource.serviceId,
          tables: [
            {
              databaseId: resource.serviceId,
              tableName: table.tableName,
              physical: { ...table, id: 'real' },
              metadata: { ...table, id: 'meta' },
            },
          ],
        };
      }),
      previewRevert: vi.fn(),
      revertTable: vi.fn(),
    });
    const result = await syncLocodeDatabaseSingleTableMetadata(
      { applicationId: 'app-import-partial-response', persistence: createMemoryPersistence() },
      api,
      { resourceId: resource.serviceId, tableName: table.tableName, ensureDraft: true },
    );
    expect(result?.draft.tables[0]).toMatchObject(draft);
    expect(api.syncTables).toHaveBeenCalledOnce();
    expect(api.revertTable).not.toHaveBeenCalled();
  });

  it('keeps physical import incomplete when draft creation fails after metadata was synchronized', async () => {
    const resource = { serviceId: 'import-fail-db', serviceName: '失败库' };
    const table = { tableName: 'ORDERS', position: { x: 0, y: 0 }, columns: [] };
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readSingleTableSchema: vi.fn(async () => ({ physical: { ...table, id: 'real' } })),
      syncTables: vi.fn(async () => ({
        databaseId: resource.serviceId,
        tables: [
          {
            ...table,
            databaseId: resource.serviceId,
            physical: { ...table, id: 'real' },
            metadata: { ...table, id: 'meta' },
          },
        ],
      })),
      previewRevert: vi.fn(async () => {
        throw new Error('草稿初始化失败');
      }),
      revertTable: vi.fn(),
    });
    await expect(
      syncLocodeDatabaseSingleTableMetadata(
        { applicationId: 'app-import-fail', persistence: createMemoryPersistence() },
        api,
        { resourceId: resource.serviceId, tableName: 'ORDERS', ensureDraft: true },
      ),
    ).rejects.toMatchObject({ code: 'DATABASE_IMPORT_INCOMPLETE' });
    expect(api.syncTables).toHaveBeenCalledOnce();
    expect(api.revertTable).not.toHaveBeenCalled();
  });

  it('retries an import refresh failure without recreating the shared draft that already committed', async () => {
    const resource = { serviceId: 'import-retry-db', serviceName: '重试库' };
    const table = { tableName: 'ORDERS', position: { x: 0, y: 0 }, columns: [] };
    let restored = false;
    let failRefresh = true;
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readSingleTableSchema: vi.fn(async () => {
        if (restored && failRefresh) {
          failRefresh = false;
          throw new Error('刷新超时');
        }
        return {
          physical: { ...table, id: 'real' },
          metadata: { ...table, id: 'meta' },
          ...(restored
            ? { draft: { ...table, id: 'committed-draft', publishStatus: 'S' as const } }
            : {}),
        };
      }),
      previewRevert: vi.fn(async () => ({ fingerprint: 'baseline', sql: [] })),
      revertTable: vi.fn(async () => {
        restored = true;
      }),
    });
    const context = { applicationId: 'app-import-retry', persistence: createMemoryPersistence() };
    const input = { resourceId: resource.serviceId, tableName: table.tableName, ensureDraft: true };
    await expect(syncLocodeDatabaseSingleTableMetadata(context, api, input)).rejects.toMatchObject({
      code: 'DATABASE_IMPORT_INCOMPLETE',
    });
    const retried = await syncLocodeDatabaseSingleTableMetadata(context, api, input);
    expect(retried?.draft.tables[0]?.id).toBe('committed-draft');
    expect(api.revertTable).toHaveBeenCalledOnce();
    expect(api.previewRevert).toHaveBeenCalledOnce();
    expect(api.syncTables).not.toHaveBeenCalled();
  });
  it.each(['remoteId', 'runtimeId'] as const)(
    'creates a draft using a database document %s when its workspace node id differs',
    async (identityField) => {
      const filesystem = createMemoryFilesystem();
      const resource = { serviceId: `svc-alias-${identityField}`, serviceName: 'Shared DB' };
      const content = {
        ...createLocodeDatabaseModuleTableDesignContent(resource, createSchemaBundle(resource)),
      };
      filesystem.files.set('local-db-node', { name: 'Shared DB', content });
      const queryOptions = filesystem.queryFileOptions!;
      filesystem.queryFileOptions = vi.fn((type) =>
        queryOptions(type).map((option) => ({
          ...option,
          ...(option.rawValue === 'local-db-node' ? { [identityField]: 'remote-db-doc' } : {}),
        })),
      );
      const createDraftTable = vi.fn(
        async (
          input: Parameters<NonNullable<LocodeDatabaseResourceApi['createDraftTable']>>[0],
        ) => ({
          id: `draft-alias-${identityField}`,
          position: { x: 0, y: 0 },
          tableName: input.tableName,
          tableLabelName: input.tableLabelName,
          columns: input.columns,
          publishStatus: 'N' as const,
        }),
      );
      const api = createApi({
        listResources: vi.fn(async () => [resource]),
        createDraftTable,
      });
      const result = await createLocodeDatabaseDraftTable(
        {
          applicationId: `app-alias-${identityField}`,
          filesystem,
          persistence: createMemoryPersistence(),
        },
        api,
        {
          fileId: 'remote-db-doc',
          tableName: 'orders',
          tableLabelName: 'Orders',
          columns: [{ name: 'id', type: 'string', isPrimaryKey: true, notNull: true }],
        },
      );
      expect(createDraftTable).toHaveBeenCalledOnce();
      expect(createDraftTable).toHaveBeenCalledWith(
        expect.objectContaining({ databaseId: resource.serviceId, tableName: 'orders' }),
      );
      expect(
        result?.draft.tables.some((table) => table.id === `draft-alias-${identityField}`),
      ).toBe(true);
      expect(filesystem.readFile).toHaveBeenCalledWith('local-db-node');
      expect(filesystem.readFile).not.toHaveBeenCalledWith('remote-db-doc');
      expect(filesystem.files.get('local-db-node')?.content).toEqual(content);
    },
  );

  it('rejects ambiguous remote database identities before creating a draft', async () => {
    const filesystem = createMemoryFilesystem();
    filesystem.queryFileOptions = vi.fn(() => [
      { label: 'One', rawValue: 'local-one', remoteId: 'shared-remote' },
      { label: 'Two', rawValue: 'local-two', remoteId: 'shared-remote' },
    ]);
    const createDraftTable = vi.fn();
    const api = createApi({ createDraftTable });
    await expect(
      createLocodeDatabaseDraftTable(
        { applicationId: 'app-ambiguous', filesystem, persistence: createMemoryPersistence() },
        api,
        {
          fileId: 'shared-remote',
          tableName: 'orders',
          tableLabelName: 'Orders',
          columns: [{ name: 'id', type: 'string' }],
        },
      ),
    ).rejects.toThrow('多个工作区文件');
    expect(createDraftTable).not.toHaveBeenCalled();
  });

  it('retains readable hidden DB contexts across picker refresh and draft creation', async () => {
    const filesystem = createMemoryFilesystem();
    const persistence = createMemoryPersistence();
    const context = { applicationId: 'hidden-db-app', topUnit: 'unit-1', filesystem, persistence };
    const resource = { serviceId: 'hidden-db-resource', serviceName: 'Hidden resource' };
    const createDraftTable = vi.fn(
      async (input: Parameters<NonNullable<LocodeDatabaseResourceApi['createDraftTable']>>[0]) => ({
        id: 'hidden-draft-orders',
        position: { x: 0, y: 0 },
        tableName: input.tableName,
        tableLabelName: input.tableLabelName,
        columns: input.columns,
        publishStatus: 'N' as const,
      }),
    );
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      createDraftTable,
    });
    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    expect(opened?.fileId).toBeTruthy();
    filesystem.queryFileOptions = vi.fn(() => []);
    const listed = await listLocodeDatabaseResourceList(context, api);
    expect(listed.resources[0]?.draftFileId).toBe(opened!.fileId);
    expect(await listLocodeDatabaseDraftBindings(persistence, context.applicationId)).toHaveLength(
      1,
    );
    const reopened = await openLocodeDatabaseResourceDraft(context, api, {
      fileId: opened!.fileId,
      openTab: false,
    });
    expect(reopened?.fileId).toBe(opened!.fileId);
    const result = await createLocodeDatabaseDraftTable(context, api, {
      fileId: opened!.fileId,
      tableName: 'orders',
      tableLabelName: 'Orders',
      columns: [{ name: 'id', type: 'string', isPrimaryKey: true, notNull: true }],
    });
    expect(result?.draft.tables.some((t) => t.id === 'hidden-draft-orders')).toBe(true);
    expect(createDraftTable).toHaveBeenCalledOnce();
  });

  beforeEach(() => {
    useBackgroundTaskStore.getState().reset();
  });

  it('reads metadata table schema through the command api and caches the result', async () => {
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-1',
    };
    const resource = {
      serviceId: 'svc-1',
      serviceName: '元数据资源',
      dbtype: 'postgresql' as const,
    };
    const readMetadataTableSchema = vi.fn(async () => ({
      kind: 'object' as const,
      properties: {
        orderId: { kind: 'number' as const },
      },
      source: { type: 'metadata-table' as const, id: 'meta_order' },
    }));
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      listMetadataTableOptions: vi.fn(async () => [{ tableId: 'meta_order', tableName: 'ORDER' }]),
      readMetadataTableSchema,
    });

    const first = await getLocodeDatabaseMetadataTableSchema(context, api, {
      tableId: 'meta_order',
    });
    const second = await getLocodeDatabaseMetadataTableSchema(context, api, {
      tableId: 'meta_order',
    });

    expect(first.properties?.orderId?.kind).toBe('number');
    expect(second.properties?.orderId?.kind).toBe('number');
    expect(readMetadataTableSchema).toHaveBeenCalledTimes(1);
  });

  it('opens a design by its VFS node and never substitutes a resource context tab', async () => {
    const filesystem = createMemoryFilesystem();
    const persistence = createMemoryPersistence();
    const resource = { serviceId: 'db-design-open', serviceName: '业务库' };
    const raw = createLocodeDatabaseModuleTableDesignContent(
      resource,
      createSchemaBundle(resource),
    );
    filesystem.files.set('node-design-a', { name: '设计 A.db.json', content: { ...raw } });
    const originalOptions = filesystem.queryFileOptions!;
    filesystem.queryFileOptions = (type) =>
      originalOptions(type).map((option) => ({ ...option, remoteId: 'doc-design-a' }));
    const openTab = vi.fn(async () => undefined);
    const context = { applicationId: 'app-design-a', filesystem, persistence, openTab };
    const api = createApi({ listResources: vi.fn(async () => [resource]) });
    const opened = await openLocodeTableDesignNode(context, api, { docId: 'doc-design-a' });
    expect(opened?.fileId).toBe('node-design-a');
    expect(opened?.document.docId).toBe('doc-design-a');
    expect(openTab).toHaveBeenCalledWith('node-design-a');
    expect(filesystem.files.size).toBe(1);
    expect(await listLocodeDatabaseDraftBindings(persistence, context.applicationId)).toEqual([]);
  });

  it('opens a canonical file by its authoritative version even when the file picker has not advertised it', async () => {
    const filesystem = createMemoryFilesystem();
    const resource = { serviceId: 'picker-loading-db', serviceName: '内置数据库' };
    const draft = {
      id: 'picker-shared-draft',
      tableName: 'ORDERS',
      publishStatus: 'N' as const,
      position: { x: 240, y: 300 },
      columns: [],
    };
    const body = createLocodeDatabaseModuleTableDesignContent(
      resource,
      createSchemaBundle(resource, { draftTables: [draft] }),
    );
    filesystem.files.set('canonical-file', { name: '表设计.db.json', content: { ...body } });
    filesystem.queryFileOptions = vi.fn(() => []);
    const readDesignFile = vi.fn(async () => ({ content: body, localRevision: 11 }));
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readSingleTableSchema: vi.fn(async () => ({ draft })),
      readResourceSchemaSnapshot: vi.fn(),
    });
    const result = await openLocodeDatabaseResourceDraft(
      {
        applicationId: 'picker-loading-app',
        filesystem,
        persistence: createMemoryPersistence(),
        readDesignFile,
      },
      api,
      { fileId: 'canonical-file', openTab: false },
    );
    expect(readDesignFile).toHaveBeenCalledWith('canonical-file');
    expect(result?.document).toMatchObject({ docId: 'canonical-file', localRevision: 11 });
    expect(result?.document.nodes[0]?.data.draftTableId).toBe(draft.id);
    expect(api.readResourceSchemaSnapshot).not.toHaveBeenCalled();
    expect(filesystem.createFile).not.toHaveBeenCalled();
  });

  it('hydrates current shared columns and keeps stable database identity when a bound file graph has no id or name', async () => {
    const filesystem = createMemoryFilesystem();
    const resource = { serviceId: 'bound-no-graph-name', serviceName: '测试表结构设计' };
    const currentDraft = {
      id: 'shared-child',
      tableName: 'CHILD',
      publishStatus: 'S' as const,
      position: { x: 0, y: 0 },
      columns: [
        { name: 'ID', type: 'BIGINT' },
        { name: 'PARENT_ID', type: 'BIGINT' },
      ],
    };
    const body = createLocodeDatabaseModuleTableDesignContent(
      resource,
      createSchemaBundle(resource, {
        draftTables: [{ ...currentDraft, columns: currentDraft.columns.slice(0, 1) }],
      }),
    );
    const graph = body.graph as unknown as Record<string, unknown>;
    delete graph.id;
    delete graph.name;
    body.graph.tables[0]!.position = { x: 320, y: 480 };
    body.graph.tables[0]!.groupIds = ['business-group'];
    filesystem.files.set('bound-design-file', { name: resource.serviceName, content: { ...body } });
    const readDesignFile = vi.fn(async () => ({
      content: filesystem.files.get('bound-design-file')!.content,
      editorBaseline: body,
      localRevision: 4,
    }));
    const writeDesignFile = vi.fn(
      async (fileId: string, content: Record<string, unknown>, revision: number) => {
        expect(revision).toBe(4);
        await filesystem.writeFile(fileId, content);
        return { localRevision: 5, content };
      },
    );
    const context = {
      applicationId: 'bound-identity-app',
      filesystem,
      persistence: createMemoryPersistence(),
      readDesignFile,
      writeDesignFile,
    };
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readSingleTableSchema: vi.fn(async () => ({ draft: currentDraft })),
    });
    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      fileId: 'bound-design-file',
      openTab: false,
    });
    expect(opened?.document).toMatchObject({
      id: resource.serviceId,
      name: resource.serviceName,
      docId: 'bound-design-file',
      localRevision: 4,
      nodes: [
        {
          position: { x: 320, y: 480 },
          data: { draftTableId: 'shared-child', groupIds: ['business-group'] },
        },
      ],
    });
    expect(opened?.document.nodes[0]?.data.columns.map((column) => column.name)).toEqual([
      'ID',
      'PARENT_ID',
    ]);
    await persistLocodeDatabaseResourceTableDesign(context, api, {
      fileId: 'bound-design-file',
      document: opened!.document,
    });
    expect(filesystem.files.get('bound-design-file')).toMatchObject({
      name: resource.serviceName,
      content: {
        resourceId: resource.serviceId,
        resourceName: resource.serviceName,
        resources: [{ resourceId: resource.serviceId, resourceName: resource.serviceName }],
        graph: { id: resource.serviceId, name: resource.serviceName },
      },
    });
    expect(writeDesignFile).toHaveBeenCalledOnce();
  });

  it.each([undefined, 10])(
    'uses the latest CAS revision when the held design body is unchanged (runtime revision %s)',
    async (runtimeVersion) => {
      const filesystem = createMemoryFilesystem();
      const resource = {
        serviceId: `version-save-db-${runtimeVersion ?? 'missing'}`,
        serviceName: '业务库',
      };
      const draft = {
        id: 'version-shared-draft',
        tableName: 'ORDERS',
        publishStatus: 'N' as const,
        position: { x: 0, y: 0 },
        columns: [],
      };
      const body = createLocodeDatabaseModuleTableDesignContent(
        resource,
        createSchemaBundle(resource, { draftTables: [draft] }),
      );
      filesystem.files.set('versioned-file', { name: '表设计.db.json', content: { ...body } });
      const document = {
        ...normalizeDatabaseDocument(body),
        ...(runtimeVersion !== undefined ? { localRevision: runtimeVersion } : {}),
      };
      document.nodes[0]!.position = { x: 500, y: 600 };
      const readDesignFile = vi.fn(async () => ({ content: body, localRevision: 11 }));
      const writeDesignFile = vi.fn(
        async (fileId: string, content: Record<string, unknown>, expectedVersion: number) => {
          if (expectedVersion !== 11)
            throw Object.assign(new Error('File revision changed'), {
              code: 'WORKSPACE_LOCAL_REVISION_CHANGED',
            });
          await filesystem.writeFile(fileId, content);
          return { localRevision: 12, content };
        },
      );
      const context = {
        applicationId: 'version-save-app',
        filesystem,
        persistence: createMemoryPersistence(),
        readDesignFile,
        writeDesignFile,
      };
      const save = persistLocodeDatabaseResourceTableDesign(context, createApi(), {
        fileId: 'versioned-file',
        document,
      });
      expect(await save).toMatchObject({ localRevision: 12 });
      expect(
        normalizeDatabaseDocument(filesystem.files.get('versioned-file')!.content).nodes[0]
          ?.position,
      ).toEqual({ x: 500, y: 600 });
      expect(writeDesignFile).toHaveBeenCalledWith(
        'versioned-file',
        expect.anything(),
        11,
        expect.any(Object),
      );
      expect(readDesignFile).toHaveBeenCalledWith('versioned-file');
    },
  );

  it.each([
    'unchanged',
    'converged',
    'divergent',
    'normalization',
    'imported-working-copy',
  ] as const)(
    'checks the design body before advancing a stale runtime revision: %s',
    async (change) => {
      const filesystem = createMemoryFilesystem();
      const resource = { serviceId: 'body-save-db', serviceName: '业务库' };
      const body = createLocodeDatabaseModuleTableDesignContent(
        resource,
        createSchemaBundle(resource, {
          draftTables: [
            {
              id: 'body-shared-draft',
              tableName: 'ORDERS',
              publishStatus: 'N',
              position: { x: 0, y: 0 },
              columns: [],
            },
          ],
        }),
      );
      const document = { ...normalizeDatabaseDocument(body), localRevision: 3 };
      const latest = structuredClone(body);
      if (change !== 'imported-working-copy') latest.graph.tables[0]!.position = { x: 40, y: 50 };
      if (change === 'converged') document.nodes[0]!.position = { x: 40, y: 50 };
      if (change === 'divergent') document.nodes[0]!.position = { x: 500, y: 600 };
      if (change === 'imported-working-copy') {
        const imported = structuredClone(body);
        imported.graph.tables[0]!.position = { x: 500, y: 600 };
        Object.assign(document, normalizeDatabaseDocument(imported));
      }
      filesystem.files.set('body-file', { name: '表设计.db.json', content: { ...latest } });
      const writeDesignFile = vi.fn(async (_fileId: string, content: Record<string, unknown>) => ({
        localRevision: 5,
        content,
      }));
      const acceptDesignFile = vi.fn();
      const onSaveConflict = vi.fn();
      const context = {
        applicationId: 'body-save-app',
        filesystem,
        persistence: createMemoryPersistence(),
        readDesignFile: vi.fn(async () => ({
          content: latest,
          localRevision: 4,
          ...(change === 'imported-working-copy' ? { editorBaseline: body } : {}),
          ...(change === 'normalization'
            ? { acknowledgedNormalization: { submittedContent: body } }
            : {}),
        })),
        writeDesignFile,
        acceptDesignFile,
        onSaveConflict,
      };
      const saving = persistLocodeDatabaseResourceTableDesign(context, createApi(), {
        fileId: 'body-file',
        document,
      });
      if (change === 'divergent') {
        await expect(saving).rejects.toMatchObject({
          code: 'WORKSPACE_SESSION_STALE',
          fileId: 'body-file',
        });
        expect(onSaveConflict).toHaveBeenCalledTimes(1);
        expect(acceptDesignFile).not.toHaveBeenCalled();
      } else if (change === 'imported-working-copy') {
        await expect(saving).resolves.toMatchObject({ localRevision: 5 });
        expect(writeDesignFile).toHaveBeenCalledTimes(1);
        expect(acceptDesignFile).not.toHaveBeenCalled();
        expect(onSaveConflict).not.toHaveBeenCalled();
      } else {
        await expect(saving).resolves.toMatchObject({
          localRevision: 4,
          content: latest,
          adoptedCurrent: true,
        });
        expect(acceptDesignFile).toHaveBeenCalledWith('body-file', latest, expect.any(Object), {
          acknowledgedSubmission: change === 'normalization' || change === 'converged',
        });
        expect(onSaveConflict).not.toHaveBeenCalled();
      }
      if (change !== 'imported-working-copy') expect(writeDesignFile).not.toHaveBeenCalled();
      expect(filesystem.files.get('body-file')!.content).toEqual(latest);
    },
  );

  it('saves layout only to the selected VFS document when two designs share one database', async () => {
    const filesystem = createMemoryFilesystem();
    const resource = { serviceId: 'db-design-shared', serviceName: '业务库' };
    const raw = createLocodeDatabaseModuleTableDesignContent(
      resource,
      createSchemaBundle(resource),
    );
    filesystem.files.set('design-a', { name: '设计 A.db.json', content: { ...raw } });
    filesystem.files.set('design-b', { name: '设计 B.db.json', content: { ...raw } });
    const context = {
      applicationId: 'app-shared',
      filesystem,
      persistence: createMemoryPersistence(),
    };
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
    });
    const opened = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'design-a',
      openTab: false,
    });
    const untouched = JSON.stringify(filesystem.files.get('design-b'));
    await persistLocodeDatabaseResourceTableDesign(context, api, {
      fileId: 'design-a',
      document: { ...opened!.document, name: '新名称', nodes: [] },
    });
    expect(JSON.stringify(filesystem.files.get('design-b'))).toBe(untouched);
    expect(filesystem.files.get('design-a')?.content.tables).toEqual([]);
    expect(api.publishTable).not.toHaveBeenCalled();
  });

  it('persists and reopens shared members in an automatic design even while its runtime docId is missing', async () => {
    const resource = { serviceId: 'reload-design-db', serviceName: '内置数据库' };
    const filesystem = createMemoryFilesystem();
    const empty = createLocodeDatabaseModuleTableDesignContent(
      resource,
      createSchemaBundle(resource),
    );
    filesystem.files.set('auto-design-file', {
      name: '自动表设计.db.json',
      content: { ...empty, managedBy: 'resource-binding' },
    });
    filesystem.files.set('other-design-file', {
      name: '另一个设计.db.json',
      content: { ...empty },
    });
    const drafts = ['PARENT', 'EXTERNAL', 'NOT_MEMBER'].map((tableName) => ({
      id: `shared-${tableName}`,
      tableName,
      publishStatus: 'N' as const,
      position: { x: 0, y: 0 },
      columns: [{ name: 'ID', type: 'BIGINT' }],
    }));
    const bundle = createSchemaBundle(resource, { draftTables: drafts });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      scanSchemaBundle: vi.fn(async () => bundle),
      readSingleTableSchema: vi.fn(async (_resource, input) => ({
        draft: drafts.find((draft) => draft.tableName === input.tableName)!,
      })),
    });
    let localRevision = 7;
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'reload-design-app',
      filesystem,
      persistence: createMemoryPersistence(),
      readDesignFile: vi.fn(async (fileId) => ({
        content: filesystem.files.get(fileId)!.content,
        editorBaseline: filesystem.files.get(fileId)!.content,
        localRevision,
      })),
      writeDesignFile: vi.fn(async (fileId, content, revision) => {
        expect(revision).toBe(localRevision);
        await filesystem.writeFile(fileId, content);
        return { localRevision: ++localRevision, content };
      }),
    };
    await enqueueLocodeDatabaseDiffScan(context, api, { resource, force: true });
    const document: DatabaseERDocument = {
      id: 'auto-graph',
      name: '自动表设计',
      localRevision: 7,
      viewport: { x: 31.5, y: -92, zoom: 0.88 },
      resources: [{ resourceId: resource.serviceId, resourceName: resource.serviceName }],
      tableDesignSource: empty as unknown as Record<string, unknown>,
      nodes: drafts.slice(0, 2).map((draft, index) => ({
        id: `canvas-${index}`,
        type: 'table',
        position: { x: 100 + index * 400, y: 250 },
        data: {
          resourceId: resource.serviceId,
          tableName: draft.tableName,
          draftTableId: draft.id,
          columns: draft.columns,
          groupIds: ['group-a', 'group-b'],
        },
      })),
      edges: [
        {
          id: 'local-edge',
          type: 'relation',
          source: 'canvas-0',
          target: 'canvas-1',
          data: { relationType: '1:N', relationDetail: { ID: 'ID' } },
        },
      ],
      groups: [
        { id: 'group-a', name: '组 A', order: 0 },
        { id: 'group-b', name: '组 B', order: 1 },
      ],
    };
    const untouched = JSON.stringify(filesystem.files.get('other-design-file'));
    const saved = await persistLocodeDatabaseResourceTableDesign(context, api, {
      fileId: 'auto-design-file',
      document,
    });
    expect(saved).toMatchObject({
      localRevision: 8,
      content: {
        graph: { viewport: document.viewport },
        tables: [
          { tableName: 'PARENT', sources: { draft: { id: 'shared-PARENT' } } },
          { tableName: 'EXTERNAL', sources: { draft: { id: 'shared-EXTERNAL' } } },
        ],
      },
    });
    expect(JSON.stringify(filesystem.files.get('other-design-file'))).toBe(untouched);
    const reopened = await openLocodeDatabaseResourceDraft(context, api, {
      fileId: 'auto-design-file',
      openTab: false,
    });
    expect(reopened?.document.nodes).toHaveLength(2);
    expect(reopened?.document.nodes.map((node) => node.data.draftTableId)).toEqual([
      'shared-PARENT',
      'shared-EXTERNAL',
    ]);
    expect(reopened?.document.nodes[0]).toMatchObject({
      id: 'canvas-0',
      position: { x: 100, y: 250 },
      data: { groupIds: ['group-a', 'group-b'] },
    });
    expect(reopened?.document.edges).toEqual(document.edges);
    expect(reopened?.document.viewport).toEqual(document.viewport);
    const savedAgain = await persistLocodeDatabaseResourceTableDesign(context, api, {
      fileId: 'auto-design-file',
      document: reopened!.document,
    });
    expect(savedAgain).toMatchObject({
      localRevision: 9,
      content: { graph: { viewport: document.viewport } },
    });
    expect(context.writeDesignFile).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(filesystem.files.get('other-design-file'))).toBe(untouched);
    expect(api.publishTable).not.toHaveBeenCalled();
  });

  it.each(['新建表结构', '新建表结构.db.json'])(
    'creates an empty design file %s in the selected directory without selecting a database',
    async (docName) => {
      const filesystem = createMemoryFilesystem();
      const openTab = vi.fn();
      const result = await createLocodeTableDesignDocumentEntry(
        { applicationId: 'app-new-design', filesystem, openTab },
        { docName, parentId: 'design-folder' },
      );
      expect(filesystem.createFile).toHaveBeenCalledExactlyOnceWith(
        '新建表结构.db.json',
        'tableDesign',
        expect.objectContaining({
          resources: [],
          tables: [],
          graph: expect.objectContaining({
            name: docName,
            tables: [],
            tableIds: [],
            relations: [],
            groups: [{ id: 'default', name: '默认分组', order: 10 }],
          }),
        }),
        'design-folder',
      );
      expect(openTab).toHaveBeenCalledExactlyOnceWith(result.docId);
      const content = filesystem.files.get(result.docId)!.content;
      const document = normalizeDatabaseDocument(content);
      expect(document.resources).toEqual([]);
      expect(document.nodes).toEqual([]);
      expect(document.groups).toEqual([{ id: 'default', name: '默认分组', order: 10 }]);
    },
  );

  it('opens an empty document without pretending its docId is a database ID', async () => {
    const filesystem = createMemoryFilesystem();
    filesystem.files.set('blank-node', {
      name: '空白.db.json',
      content: {
        type: 'database-er-module-table-design',
        version: 2,
        format: 'unified',
        resources: [],
        tables: [],
        graph: {
          id: 'blank-graph',
          name: '空白',
          tables: [],
          tableIds: [],
          relations: [],
          groups: [],
        },
      },
    });
    const api = createApi();
    const opened = await openLocodeTableDesignNode(
      { applicationId: 'app-blank', filesystem },
      api,
      { docId: 'blank-node', openTab: false },
    );
    expect(opened?.document.resources).toEqual([]);
    expect(opened?.resource.serviceId).toBe('');
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
  });

  it('rejects opening an unavailable VFS document without creating a replacement', async () => {
    const filesystem = createMemoryFilesystem();
    await expect(
      openLocodeTableDesignNode({ applicationId: 'app-missing', filesystem }, createApi(), {
        docId: 'missing',
      }),
    ).rejects.toThrow('尚未同步');
    expect(filesystem.files.size).toBe(0);
  });

  it('creates a database resource through the command api with the context topUnit', async () => {
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-create-1',
      topUnit: 'unit-1',
    };
    const createResource = vi.fn(
      async (input: Parameters<LocodeDatabaseResourceApi['createResource']>[0]) => ({
        serviceId: 'svc-created-1',
        serviceName: input.serviceName,
        dbtype: input.dbtype,
        serviceUrl: input.serviceUrl,
      }),
    );
    const api = createApi({ createResource });

    const created = await createLocodeDatabaseResourceEntry(context, api, {
      serviceName: '新库',
      serviceUrl: 'jdbc:postgresql://127.0.0.1:5432/demo',
      username: 'postgres',
      password: 'secret',
      dbtype: 'postgresql',
    });

    expect(createResource).toHaveBeenCalledWith(
      expect.objectContaining({
        serviceName: '新库',
        topUnit: 'unit-1',
        username: 'postgres',
        dbtype: 'postgresql',
      }),
    );
    expect(created).toMatchObject({
      serviceId: 'svc-created-1',
      serviceName: '新库',
      dbtype: 'postgresql',
    });
  });

  it('does not cache an inflight metadata table schema after a forced Diff invalidates it', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-schema-race-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'app-schema-race-1:H2',
      serviceName: '字段缓存竞态库',
      dbtype: 'h2' as const,
    };
    const staleSchema = createDeferred<{
      kind: 'object';
      properties: { oldField: { kind: 'string' } };
    }>();
    const readMetadataTableSchema = vi
      .fn()
      .mockImplementationOnce(async () => await staleSchema.promise)
      .mockResolvedValueOnce({
        kind: 'object' as const,
        properties: { newField: { kind: 'number' as const } },
      });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readMetadataTableSchema,
      scanSchemaBundle: vi.fn(async () => createSchemaBundle(resource)),
    });

    const staleRequest = getLocodeDatabaseMetadataTableSchema(context, api, {
      resourceId: resource.serviceId,
      tableId: 'meta-race-1',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await enqueueLocodeDatabaseDiffScan(context, api, {
      resource,
      force: true,
    });
    staleSchema.resolve({
      kind: 'object',
      properties: { oldField: { kind: 'string' } },
    });
    await staleRequest;

    const refreshed = await getLocodeDatabaseMetadataTableSchema(context, api, {
      resourceId: resource.serviceId,
      tableId: 'meta-race-1',
    });

    expect(refreshed.properties?.newField?.kind).toBe('number');
    expect(refreshed.properties?.oldField).toBeUndefined();
    expect(readMetadataTableSchema).toHaveBeenCalledTimes(2);
  });

  it('opens a resource draft, creates the hidden db file once, and reuses it later', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const openTab = vi.fn(async () => undefined);
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
      openTab,
    };
    const resource = {
      serviceId: 'svc-1',
      serviceName: '本地 PostgreSQL',
      dbtype: 'postgresql' as const,
    };
    const api = createApi({ listResources: vi.fn(async () => [resource]) });

    const firstOpen = await openLocodeDatabaseResourceDraft(context, api, { resource });
    const secondOpen = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });

    expect(firstOpen?.fileId).toBe('file-1');
    expect(firstOpen?.document.name).toBe('本地 PostgreSQL');
    expect(firstOpen?.document.databaseType).toBe('postgresql');
    expect(firstOpen?.schemaBundle).toBeUndefined();
    expect(firstOpen?.schemaBundleSource).toBeUndefined();
    expect(secondOpen?.fileId).toBe('file-1');
    expect(filesystem.createFile).toHaveBeenCalledTimes(1);
    expect(api.readPhysicalSchema).not.toHaveBeenCalled();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(openTab).toHaveBeenCalledTimes(1);
  });

  it('can open an existing db draft without reading schema bundle', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const api = createApi({ listResources: vi.fn(async () => [resource]) });
    const resource = {
      serviceId: 'svc-quiet-1',
      serviceName: '免自动 Diff 资源',
      dbtype: 'postgresql' as const,
    };

    const firstOpen = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
      includeSchemaBundle: false,
    });
    const reopened = await openLocodeDatabaseResourceDraft(context, api, {
      fileId: firstOpen!.fileId,
      openTab: false,
      includeSchemaBundle: false,
    });

    expect(firstOpen?.fileId).toBe('file-1');
    expect(firstOpen?.document.name).toBe('免自动 Diff 资源');
    expect(firstOpen?.schemaBundle).toBeUndefined();
    expect(reopened?.fileId).toBe('file-1');
    expect(reopened?.schemaBundle).toBeUndefined();
    expect(filesystem.createFile).toHaveBeenCalledTimes(1);
    expect(api.readPhysicalSchema).not.toHaveBeenCalled();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
  });

  it('reopens a bound draft by fileId without reloading the application resource list', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const api = createApi({
      listResources: vi.fn(async () => [
        {
          serviceId: 'svc-bound-1',
          serviceName: '后端已改名的 PostgreSQL',
          dbtype: 'postgresql' as const,
        },
      ]),
    });
    const resource = {
      serviceId: 'svc-bound-1',
      serviceName: '本地 PostgreSQL',
      dbtype: 'postgresql' as const,
      serviceUrl: 'jdbc:postgresql://127.0.0.1:5432/demo',
    };

    const firstOpen = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    vi.mocked(api.listResources).mockClear();
    const reopened = await openLocodeDatabaseResourceDraft(context, api, {
      fileId: firstOpen!.fileId,
      openTab: false,
    });

    expect(reopened?.resource).toMatchObject({ serviceId: resource.serviceId });
    expect(api.listResources).not.toHaveBeenCalled();
    expect(api.readPhysicalSchema).not.toHaveBeenCalled();
  });

  it('does not refresh schema snapshots while opening a draft', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const api = createApi({ listResources: vi.fn(async () => [resource]) });
    const resource = {
      serviceId: 'svc-success-1',
      serviceName: '成功资源',
      dbtype: 'postgresql' as const,
    };

    const firstOpen = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    const secondOpen = await openLocodeDatabaseResourceDraft(context, api, {
      fileId: firstOpen!.fileId,
      openTab: false,
    });
    const refreshedOpen = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
      refreshSchemaBundle: true,
    });

    expect(firstOpen?.schemaBundle).toBeUndefined();
    expect(secondOpen?.schemaBundle).toBeUndefined();
    expect(refreshedOpen?.schemaBundle).toBeUndefined();
    expect(api.readPhysicalSchema).not.toHaveBeenCalled();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
  });

  it('does not surface stale scan errors from opening a draft', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readPhysicalSchema: vi.fn(async () => {
        throw new Error('后端500');
      }),
    });
    const resource = {
      serviceId: 'svc-failed-1',
      serviceName: '异常资源',
      dbtype: 'postgresql' as const,
    };

    const firstOpen = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    const secondOpen = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    const refreshedOpen = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
      refreshSchemaBundle: true,
    });

    expect(firstOpen?.scanError).toBeUndefined();
    expect(secondOpen?.scanError).toBeUndefined();
    expect(refreshedOpen?.scanError).toBeUndefined();
    expect(api.readPhysicalSchema).not.toHaveBeenCalled();
  });

  it('opens a resource from module tableDesign before local sidecars or full scans', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-module-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-module-1',
      serviceName: '模块权威库',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [],
        },
      ],
      physicalTables: [
        {
          id: 'physical-users',
          tableName: 'USERS',
          position: { x: 160, y: 240 },
          columns: [],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () =>
        createModuleTableDesignSnapshot(resource, schemaBundle),
      ),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });

    expect(opened?.schemaBundleSource).toBe('module');
    expect(opened?.schemaBundle?.metadata.tables[0]?.tableName).toBe('USERS');
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(filesystem.files.get(opened!.fileId)?.name).toBe(
      getLocodeDatabaseAiContextFileName(resource.serviceId),
    );
    const aiContext = filesystem.files.get(opened!.fileId)?.content as AiContextContentForTest;
    expect(aiContext).toEqual(
      expect.objectContaining({
        type: 'database-er-ai-context',
        resourceId: resource.serviceId,
        tables: [
          expect.objectContaining({
            tableName: 'USERS',
            classification: 'metadata_backed',
            metadataTableId: 'metadata-users',
            tableContextFileId: expect.any(String),
            tableContextFileName: expect.stringContaining('__table__'),
          }),
        ],
      }),
    );
    expect(aiContext.tables[0]).not.toHaveProperty('physicalTableId');
    expect(aiContext.tables[0]).not.toHaveProperty('columnsSource');
    expect(getAiTableContext(filesystem, aiContext, 'USERS')).toEqual(
      expect.objectContaining({
        type: 'database-er-ai-table-context',
        tableName: 'USERS',
        metadataTableId: 'metadata-users',
        physicalTableId: 'physical-users',
        columnsSource: 'metadata',
      }),
    );
    expect(filesystem.files.size).toBe(2);
  });

  it('bypasses metadata caches when explicitly refreshing a module-backed resource', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-refresh-open-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'app-refresh-open-1:H2',
      serviceName: '显式刷新库',
      dbtype: 'h2' as const,
    };
    const scanSchemaBundle = vi.fn(async () => createSchemaBundle(resource));
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () => undefined),
      scanSchemaBundle,
    });

    await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
      refreshSchemaBundle: true,
    });

    expect(scanSchemaBundle).toHaveBeenCalledWith(resource, {
      concurrency: 4,
      refreshMetadata: true,
    });
    expect(api.readResourceSchemaSnapshot).not.toHaveBeenCalled();
  });

  it('queues a second forced resource refresh instead of reusing the stale inflight result', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-refresh-race-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'app-refresh-race-1:H2',
      serviceName: '连续刷新库',
      dbtype: 'h2' as const,
    };
    const staleBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-before-publish',
          tableName: 'BEFORE_PUBLISH',
          position: { x: 80, y: 120 },
          columns: [],
        },
      ],
    });
    const latestBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-after-publish',
          tableName: 'AFTER_PUBLISH',
          position: { x: 160, y: 240 },
          columns: [],
        },
      ],
    });
    const firstScan = createDeferred<DatabaseSchemaBundle>();
    const secondScan = createDeferred<DatabaseSchemaBundle>();
    const scanSchemaBundle = vi
      .fn<LocodeDatabaseResourceApi['scanSchemaBundle']>()
      .mockImplementationOnce(async () => await firstScan.promise)
      .mockImplementationOnce(async () => await secondScan.promise);
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () => undefined),
      scanSchemaBundle,
    });

    const staleOpenPromise = openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
      refreshSchemaBundle: true,
    });
    await vi.waitFor(() => {
      expect(scanSchemaBundle).toHaveBeenCalledTimes(1);
    });

    const latestOpenPromise = openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
      refreshSchemaBundle: true,
    });
    expect(scanSchemaBundle).toHaveBeenCalledTimes(1);

    firstScan.resolve(staleBundle);
    const staleOpen = await staleOpenPromise;
    await vi.waitFor(() => {
      expect(scanSchemaBundle).toHaveBeenCalledTimes(2);
    });

    secondScan.resolve(latestBundle);
    const latestOpen = await latestOpenPromise;

    expect(staleOpen?.schemaBundle?.metadata.tables.map((table) => table.tableName)).toEqual([
      'BEFORE_PUBLISH',
    ]);
    expect(latestOpen?.schemaBundle?.metadata.tables.map((table) => table.tableName)).toEqual([
      'AFTER_PUBLISH',
    ]);
    expect(scanSchemaBundle).toHaveBeenNthCalledWith(1, resource, {
      concurrency: 4,
      refreshMetadata: true,
    });
    expect(scanSchemaBundle).toHaveBeenNthCalledWith(2, resource, {
      concurrency: 4,
      refreshMetadata: true,
    });
  });

  it('deduplicates concurrent resource draft opens and preserves each openTab request', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const openTab = vi.fn(async () => undefined);
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-module-dedupe-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
      openTab,
    };
    const resource = {
      serviceId: 'svc-module-dedupe-1',
      serviceName: '并发打开库',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [],
        },
      ],
    });
    const tableDesignDeferred = createDeferred<LocodeDatabaseModuleTableDesignSnapshot>();
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () => tableDesignDeferred.promise),
    });

    const openWithTab = openLocodeDatabaseResourceDraft(context, api, { resource });
    const openWithoutTab = openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });

    await vi.waitFor(() => {
      expect(api.readResourceSchemaSnapshot).toHaveBeenCalledTimes(1);
    });

    tableDesignDeferred.resolve(createModuleTableDesignSnapshot(resource, schemaBundle));
    const [firstOpen, secondOpen] = await Promise.all([openWithTab, openWithoutTab]);

    expect(firstOpen?.fileId).toBe(secondOpen?.fileId);
    expect(firstOpen?.schemaBundleSource).toBe('module');
    expect(secondOpen?.schemaBundleSource).toBe('module');
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(openTab).toHaveBeenCalledTimes(1);
    expect(openTab).toHaveBeenCalledWith(firstOpen!.fileId);
  });

  it('deduplicates concurrent module misses so scan and tableDesign write run once', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-module-dedupe-miss-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-module-dedupe-miss-1',
      serviceName: '并发初始化库',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      physicalTables: [
        {
          id: 'physical-users',
          tableName: 'USERS',
          position: { x: 160, y: 240 },
          columns: [],
        },
      ],
    });
    const tableDesignDeferred = createDeferred<
      LocodeDatabaseModuleTableDesignSnapshot | undefined
    >();
    const scanDeferred = createDeferred<DatabaseSchemaBundle>();
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () => tableDesignDeferred.promise),
      scanSchemaBundle: vi.fn(async () => scanDeferred.promise),
    });

    const firstOpenPromise = openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    const secondOpenPromise = openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });

    await vi.waitFor(() => {
      expect(api.readResourceSchemaSnapshot).toHaveBeenCalledTimes(1);
    });

    tableDesignDeferred.resolve(undefined);
    await vi.waitFor(() => {
      expect(api.scanSchemaBundle).toHaveBeenCalledTimes(1);
    });

    scanDeferred.resolve(schemaBundle);
    const [firstOpen, secondOpen] = await Promise.all([firstOpenPromise, secondOpenPromise]);

    expect(firstOpen?.fileId).toBe(secondOpen?.fileId);
    expect(firstOpen?.schemaBundleSource).toBe('module');
    expect(secondOpen?.schemaBundleSource).toBe('module');
  });

  it('opens unified module tableDesign with remote draft source and table keys', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-module-unified-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-module-unified-1',
      serviceName: '统一结构库',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      draftTables: [
        {
          id: 'draft-users',
          tableName: 'USERS',
          publishStatus: 'W',
          position: { x: 500, y: 600 },
          columns: [{ name: 'DRAFT_ID', type: 'VARCHAR' }],
        },
      ],
      metadataTables: [
        {
          id: 'metadata-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [{ name: 'ID', type: 'BIGINT' }],
        },
      ],
      physicalTables: [
        {
          id: 'physical-users',
          tableName: 'USERS',
          position: { x: 160, y: 240 },
          columns: [{ name: 'ID', type: 'BIGINT' }],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () =>
        createUnifiedModuleTableDesignSnapshot(resource, schemaBundle),
      ),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });

    expect(opened?.schemaBundleSource).toBe('module');
    expect(opened?.schemaBundle?.draft.tables[0]).toEqual(
      expect.objectContaining({
        id: 'draft-users',
        publishStatus: 'W',
        columns: [{ name: 'DRAFT_ID', type: 'VARCHAR' }],
      }),
    );
    expect(opened?.document.nodes[0]).toEqual(
      expect.objectContaining({
        id: 'table:USERS',
        position: { x: 80, y: 120 },
      }),
    );
    const aiContext = filesystem.files.get(opened!.fileId)?.content as AiContextContentForTest;
    expect(aiContext).toEqual(
      expect.objectContaining({
        type: 'database-er-ai-context',
        tables: [
          expect.objectContaining({
            tableName: 'USERS',
            classification: 'metadata_backed',
            metadataTableId: 'metadata-users',
            tableContextFileId: expect.any(String),
          }),
        ],
      }),
    );
    expect(filesystem.files.get(opened!.fileId)?.content).not.toHaveProperty('nodes');
    expect(getAiTableContext(filesystem, aiContext, 'USERS')).toEqual(
      expect.objectContaining({
        type: 'database-er-ai-table-context',
        tableName: 'USERS',
        metadataTableId: 'metadata-users',
        physicalTableId: 'physical-users',
        draftTableId: 'draft-users',
      }),
    );
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();

    await persistLocodeDatabaseResourceTableDesign(context, api, {
      fileId: opened!.fileId,
    });
  });

  it('backfills metadata relations into module tableDesign when opening a stale resource snapshot', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-module-relation-backfill-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-module-relation-backfill-1',
      serviceName: '关系回填库',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-warehouse',
          tableName: 'oil_warehouse',
          position: { x: 80, y: 120 },
          columns: [{ name: 'id', type: 'BIGINT', isPrimaryKey: true }],
        },
        {
          id: 'metadata-shelf',
          tableName: 'oil_shelf',
          position: { x: 360, y: 120 },
          columns: [{ name: 'warehouse_id', type: 'BIGINT' }],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () =>
        createUnifiedModuleTableDesignSnapshot(resource, schemaBundle),
      ),
      listMetadataRelations: vi.fn(async ({ tableId }) =>
        tableId === 'metadata-warehouse'
          ? [
              {
                relationId: 'relation-warehouse-shelf',
                relationName: 'fk_shelf_warehouse',
                relationComment: '货架所属仓库',
                parentTableId: 'metadata-warehouse',
                childTableId: 'metadata-shelf',
                relationDetail: { id: 'warehouse_id' },
              },
            ]
          : [],
      ),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });

    expect(opened?.document.edges).toEqual([
      expect.objectContaining({
        id: 'relation-warehouse-shelf',
        source: 'table:OIL_WAREHOUSE',
        target: 'table:OIL_SHELF',
        data: expect.objectContaining({
          metadataRelationId: 'relation-warehouse-shelf',
          relationName: 'fk_shelf_warehouse',
          relationDetail: { id: 'warehouse_id' },
        }),
      }),
    ]);
    expect(opened?.schemaBundle?.metadata.relations).toEqual([
      expect.objectContaining({
        relationId: 'relation-warehouse-shelf',
        parentTableId: 'metadata-warehouse',
        parentTableName: 'oil_warehouse',
        childTableId: 'metadata-shelf',
        childTableName: 'oil_shelf',
        relationDetail: { id: 'warehouse_id' },
      }),
    ]);
  });

  it('restores groups and relations from unified module tableDesign', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-module-graph-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-module-graph-1',
      serviceName: '模块图形库',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-users',
          tableName: 'USERS',
          groupIds: ['group-core'],
          position: { x: 80, y: 120 },
          columns: [{ name: 'ID', type: 'BIGINT' }],
        },
        {
          id: 'metadata-orders',
          tableName: 'ORDERS',
          groupIds: ['group-core'],
          position: { x: 360, y: 120 },
          columns: [{ name: 'ID', type: 'BIGINT' }],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () =>
        createModuleTableDesignSnapshot(resource, schemaBundle, {
          metadataGroups: [{ id: 'group-core', name: '核心表', order: 1 }],
          metadataRelations: [
            {
              id: 'relation-users-orders',
              source: 'metadata-users',
              target: 'metadata-orders',
              relationType: '1:N',
            },
          ],
        }),
      ),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });

    expect(opened?.document.groups).toEqual([{ id: 'group-core', name: '核心表', order: 1 }]);
    expect(opened?.document.nodes.map((node) => node.id)).toEqual(['table:USERS', 'table:ORDERS']);
    expect(opened?.document.nodes.map((node) => node.data.groupIds)).toEqual([
      ['group-core'],
      ['group-core'],
    ]);
    expect(opened?.document.edges).toEqual([
      expect.objectContaining({
        id: 'relation-users-orders',
        source: 'table:USERS',
        target: 'table:ORDERS',
        data: { relationType: '1:N' },
      }),
    ]);
    const aiContext = filesystem.files.get(opened!.fileId)?.content;
    expect(aiContext).toEqual(
      expect.objectContaining({
        type: 'database-er-ai-context',
        resourceId: resource.serviceId,
      }),
    );
    expect(aiContext).not.toHaveProperty('nodes');
    expect(aiContext).not.toHaveProperty('edges');
    expect(aiContext).not.toHaveProperty('groups');
    expect(aiContext).not.toHaveProperty('graph');
    expect(aiContext).not.toHaveProperty('raw');
    expect(aiContext).not.toHaveProperty('sources');
    const aiContextTables = (aiContext as AiContextContentForTest).tables;
    expect(aiContextTables[0]).not.toHaveProperty('columns');
    expect(aiContextTables[0]).not.toHaveProperty('position');
    expect(aiContextTables[0]).not.toHaveProperty('sources');
    const tableContext = getAiTableContext(
      filesystem,
      aiContext as AiContextContentForTest,
      'USERS',
    );
    expect(tableContext).toEqual(
      expect.objectContaining({
        type: 'database-er-ai-table-context',
        tableName: 'USERS',
        columns: [expect.objectContaining({ name: 'ID', type: 'BIGINT' })],
      }),
    );
    expect(tableContext).not.toHaveProperty('nodes');
    expect(tableContext).not.toHaveProperty('edges');
    expect(tableContext).not.toHaveProperty('graph');
    expect(tableContext).not.toHaveProperty('raw');
    expect(tableContext).not.toHaveProperty('sources');
    expect(tableContext).not.toHaveProperty('position');
    expect(tableContext).not.toHaveProperty('groupId');
  });

  it('creates metadata relations for metadata-backed tables and refreshes tableDesign context', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-save-relation-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-save-relation-1',
      serviceName: '关系测试库',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-users',
          tableName: 'users',
          position: { x: 80, y: 120 },
          columns: [{ name: 'id', type: 'BIGINT', isPrimaryKey: true }],
        },
        {
          id: 'metadata-orders',
          tableName: 'orders',
          position: { x: 360, y: 120 },
          columns: [{ name: 'user_id', type: 'BIGINT' }],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () =>
        createModuleTableDesignSnapshot(resource, schemaBundle),
      ),
      listMetadataRelations: vi.fn(async () => []),
      createMetadataRelation: vi.fn(async (input) => ({
        ...input,
        relationId: 'metadata-relation-users-orders',
        parentTableName: 'users',
        childTableName: 'orders',
      })),
    });

    const result = await saveLocodeDatabaseMetadataRelation(context, api, {
      resource,
      relationName: 'users_orders',
      relationComment: '用户订单',
      parentTableName: 'users',
      childTableName: 'orders',
      referenceColumns: [{ parentColumn: 'id', childColumn: 'user_id' }],
    });

    expect(api.listMetadataRelations).toHaveBeenCalledWith({ tableId: 'metadata-users' });
    expect(api.createMetadataRelation).toHaveBeenCalledWith({
      parentTableId: 'metadata-users',
      childTableId: 'metadata-orders',
      relationName: 'users_orders',
      relationComment: '用户订单',
      relationDetail: { id: 'user_id' },
    });
    expect(result.relation).toEqual(
      expect.objectContaining({
        relationId: 'metadata-relation-users-orders',
        relationName: 'users_orders',
        relationDetail: { id: 'user_id' },
      }),
    );

    expect(result.schemaBundle.metadata.relations).toEqual([
      expect.objectContaining({
        relationId: 'metadata-relation-users-orders',
        parentTableId: 'metadata-users',
        childTableId: 'metadata-orders',
        relationDetail: { id: 'user_id' },
      }),
    ]);
    const aiContext = Array.from(filesystem.files.values()).find(
      (file) => file.content.type === 'database-er-ai-context',
    )?.content;
    expect(aiContext).toEqual(
      expect.objectContaining({
        relations: [
          expect.objectContaining({
            relationId: 'metadata-relation-users-orders',
            relationName: 'users_orders',
            parentTableName: 'users',
            childTableName: 'orders',
            relationDetail: { id: 'user_id' },
          }),
        ],
      }),
    );
    expect(aiContext).not.toHaveProperty('graph');
  });

  it('deduplicates equivalent referenceColumns and relationDetail when saving metadata relations', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-relation-dedup-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-relation-dedup-1',
      serviceName: '关系去重库',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-users',
          tableName: 'users',
          position: { x: 80, y: 120 },
          columns: [{ name: 'id', type: 'BIGINT', isPrimaryKey: true }],
        },
        {
          id: 'metadata-orders',
          tableName: 'orders',
          position: { x: 360, y: 120 },
          columns: [{ name: 'user_id', type: 'BIGINT' }],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () =>
        createModuleTableDesignSnapshot(resource, schemaBundle),
      ),
      listMetadataRelations: vi.fn(async () => []),
      createMetadataRelation: vi.fn(async (input) => ({
        ...input,
        relationId: 'metadata-relation-users-orders',
        parentTableName: 'users',
        childTableName: 'orders',
      })),
    });

    await saveLocodeDatabaseMetadataRelation(context, api, {
      resource,
      relationName: 'users_orders',
      parentTableName: 'users',
      childTableName: 'orders',
      referenceColumns: [{ parentColumn: 'id', childColumn: 'user_id' }],
      relationDetail: { id: 'user_id' },
    });

    expect(api.createMetadataRelation).toHaveBeenCalledWith(
      expect.objectContaining({
        relationDetail: { id: 'user_id' },
      }),
    );
  });

  it('rejects conflicting metadata relation field mappings', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-relation-conflict-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-relation-conflict-1',
      serviceName: '关系冲突库',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-users',
          tableName: 'users',
          position: { x: 80, y: 120 },
          columns: [
            { name: 'id', type: 'BIGINT' },
            { name: 'created_by', type: 'BIGINT' },
          ],
        },
        {
          id: 'metadata-orders',
          tableName: 'orders',
          position: { x: 360, y: 120 },
          columns: [
            { name: 'user_id', type: 'BIGINT' },
            { name: 'buyer_id', type: 'BIGINT' },
          ],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () =>
        createModuleTableDesignSnapshot(resource, schemaBundle),
      ),
      listMetadataRelations: vi.fn(async () => []),
      createMetadataRelation: vi.fn(async () => {
        throw new Error('should reject before backend save');
      }),
    });

    await expect(
      saveLocodeDatabaseMetadataRelation(context, api, {
        resource,
        relationName: 'users_orders',
        parentTableName: 'users',
        childTableName: 'orders',
        referenceColumns: [{ parentColumn: 'id', childColumn: 'user_id' }],
        relationDetail: { id: 'buyer_id' },
      }),
    ).rejects.toThrow('父表字段重复：id');

    await expect(
      saveLocodeDatabaseMetadataRelation(context, api, {
        resource,
        relationName: 'users_orders',
        parentTableName: 'users',
        childTableName: 'orders',
        referenceColumns: [
          { parentColumn: 'id', childColumn: 'user_id' },
          { parentColumn: 'created_by', childColumn: 'user_id' },
        ],
      }),
    ).rejects.toThrow('子表字段重复：user_id');
    expect(api.createMetadataRelation).not.toHaveBeenCalled();
  });

  it('updates an existing metadata relation when relationId or same child relation exists', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-update-relation-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-update-relation-1',
      serviceName: '关系更新库',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-users',
          tableName: 'users',
          position: { x: 80, y: 120 },
          columns: [{ name: 'id', type: 'BIGINT' }],
        },
        {
          id: 'metadata-orders',
          tableName: 'orders',
          position: { x: 360, y: 120 },
          columns: [{ name: 'user_id', type: 'BIGINT' }],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () =>
        createModuleTableDesignSnapshot(resource, schemaBundle),
      ),
      listMetadataRelations: vi.fn(async () => [
        {
          relationId: 'existing-relation',
          relationName: 'users_orders',
          parentTableId: 'metadata-users',
          parentTableName: 'users',
          childTableId: 'metadata-orders',
          childTableName: 'orders',
          relationDetail: { id: 'old_user_id' },
        },
      ]),
      createMetadataRelation: vi.fn(async () => {
        throw new Error('should update existing relation');
      }),
      updateMetadataRelation: vi.fn(async (input) => ({
        ...input,
        relationId: 'existing-relation',
        parentTableName: 'users',
        childTableName: 'orders',
      })),
    });

    await saveLocodeDatabaseMetadataRelation(context, api, {
      resource,
      relationName: 'users_orders',
      parentTableName: 'users',
      childTableName: 'orders',
      referenceColumns: [{ parentColumn: 'id', childColumn: 'user_id' }],
    });

    expect(api.createMetadataRelation).not.toHaveBeenCalled();
    expect(api.updateMetadataRelation).toHaveBeenCalledWith({
      relationId: 'existing-relation',
      parentTableId: 'metadata-users',
      childTableId: 'metadata-orders',
      relationName: 'users_orders',
      relationDetail: { id: 'user_id' },
    });
  });

  it('rejects relation saves when either table is not metadata-backed', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-reject-relation-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-reject-relation-1',
      serviceName: '关系拒绝库',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-users',
          tableName: 'users',
          position: { x: 80, y: 120 },
          columns: [{ name: 'id', type: 'BIGINT' }],
        },
      ],
      draftTables: [
        {
          id: 'draft-orders',
          tableName: 'orders',
          position: { x: 360, y: 120 },
          columns: [{ name: 'user_id', type: 'BIGINT' }],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () =>
        createModuleTableDesignSnapshot(resource, schemaBundle),
      ),
      listMetadataRelations: vi.fn(async () => []),
      createMetadataRelation: vi.fn(async () => {
        throw new Error('should reject before backend save');
      }),
    });

    await expect(
      saveLocodeDatabaseMetadataRelation(context, api, {
        resource,
        relationName: 'users_orders',
        parentTableName: 'users',
        childTableName: 'orders',
        referenceColumns: [{ parentColumn: 'id', childColumn: 'user_id' }],
      }),
    ).rejects.toThrow('请先发布或同步到元数据');
    expect(api.createMetadataRelation).not.toHaveBeenCalled();
  });

  it('runs a full scan and writes module tableDesign when the module has no value', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-module-empty-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-module-empty-1',
      serviceName: '空模块库',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      physicalTables: [
        {
          id: 'physical-orders',
          tableName: 'ORDERS',
          position: { x: 100, y: 100 },
          columns: [],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () => undefined),
      scanSchemaBundle: vi.fn(async () => schemaBundle),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });

    expect(opened?.schemaBundleSource).toBe('module');
    expect(api.scanSchemaBundle).toHaveBeenCalledTimes(1);
    expect(filesystem.files.get(opened!.fileId)?.content.type).toBe('database-er-ai-context');
    expect(filesystem.files.size).toBe(2);
  });

  it('does not silently fall back to stale local files when module tableDesign fails', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-module-error-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-module-error-1',
      serviceName: '模块失败库',
      dbtype: 'postgresql' as const,
    };
    const opened = await openLocodeDatabaseResourceDraft(
      context,
      createApi({ listResources: vi.fn(async () => [resource]) }),
      {
        resource,
        openTab: false,
      },
    );
    await upsertLocodeDatabaseDraftBinding(persistence, {
      applicationId: 'app-module-error-1',
      fileId: opened!.fileId,
      contextSnapshotFileId: opened!.fileId,
      ...resource,
      updatedAt: '2026-05-20T00:00:00.000Z',
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () => {
        throw new Error('tableDesign 读取失败');
      }),
    });

    await expect(
      openLocodeDatabaseResourceDraft(context, api, {
        fileId: opened!.fileId,
        openTab: false,
      }),
    ).rejects.toThrow('tableDesign 读取失败');
  });

  it('enqueues a background diff scan once per resource and reuses the inflight task', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    let resolveScan: ((value: DatabaseSchemaBundle) => void) | undefined;
    const scanSchemaBundle = vi.fn(
      async () =>
        await new Promise<DatabaseSchemaBundle>((resolve) => {
          resolveScan = resolve;
        }),
    );
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      scanSchemaBundle,
    });
    const resource = {
      serviceId: 'svc-scan-1',
      serviceName: '权威扫描',
      dbtype: 'postgresql' as const,
    };

    await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });

    const firstRequest = enqueueLocodeDatabaseDiffScan(context, api, {
      resource,
      force: true,
    });
    const secondRequest = enqueueLocodeDatabaseDiffScan(context, api, {
      fileId: 'file-1',
    });

    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(scanSchemaBundle).toHaveBeenCalledTimes(1);
    resolveScan?.(createSchemaBundle(resource));

    await expect(firstRequest).resolves.toEqual({
      taskId: 'database-diff:svc-scan-1',
      status: 'success',
      message: '数据库 Diff 完成 0/0',
    });
    await expect(secondRequest).resolves.toEqual({
      taskId: 'database-diff:svc-scan-1',
      status: 'success',
      message: '数据库 Diff 完成 0/0',
    });
  });

  it('queues a forced Diff after a non-forced scan is already inflight', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-force-queue-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-force-queue-1',
      serviceName: '强制排队库',
      dbtype: 'postgresql' as const,
    };
    const firstScan = createDeferred<DatabaseSchemaBundle>();
    const firstBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'meta-old',
          tableName: 'OLD_TABLE',
          position: { x: 80, y: 80 },
          columns: [],
        },
      ],
    });
    const refreshedBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'meta-new',
          tableName: 'NEW_TABLE',
          position: { x: 80, y: 80 },
          columns: [],
        },
      ],
    });
    const scanSchemaBundle = vi
      .fn()
      .mockImplementationOnce(async () => await firstScan.promise)
      .mockResolvedValueOnce(refreshedBundle);
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      scanSchemaBundle,
    });

    const initialRequest = enqueueLocodeDatabaseDiffScan(context, api, { resource });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const forcedRequest = enqueueLocodeDatabaseDiffScan(context, api, {
      resource,
      force: true,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(scanSchemaBundle).toHaveBeenCalledTimes(1);

    firstScan.resolve(firstBundle);
    await initialRequest;
    await forcedRequest;

    expect(scanSchemaBundle).toHaveBeenCalledTimes(2);
    expect(scanSchemaBundle.mock.calls[1]?.[1]).toEqual(
      expect.objectContaining({
        concurrency: 4,
        refreshMetadata: true,
      }),
    );
    const cached = await readCachedLocodeDatabaseSchemaBundle(context, api, { resource });
    expect(cached?.metadata.tables.map((table) => table.tableName)).toEqual(['NEW_TABLE']);
  });

  it.each(['binding-read', 'snapshot-write'] as const)(
    'rejects an old Diff after a newer publish while its AI writer awaits %s',
    async (stage) => {
      const resource = { serviceId: `writer-race-${stage}`, serviceName: '缓存并发库' };
      const filesystem = createMemoryFilesystem();
      const persistence = createMemoryPersistence();
      const context = { applicationId: `writer-race-app-${stage}`, filesystem, persistence };
      const table = {
        id: 'race-shared',
        tableName: 'ORDERS',
        position: { x: 0, y: 0 },
        columns: [{ name: 'ID', type: 'BIGINT' }],
      };
      const initial = createSchemaBundle(resource, {
        draftTables: [{ ...table, publishStatus: 'W' }],
        metadataTables: [{ ...table, id: 'race-formal' }],
        physicalTables: [{ ...table, id: 'race-physical' }],
      });
      const latestTable = {
        ...table,
        columns: [...table.columns, { name: 'LATEST', type: 'VARCHAR', length: 80 }],
      };
      const entered = createDeferred();
      const resume = createDeferred();
      let pauseWriter = false;
      let writerStarted = false;
      let published = false;
      const readBinding = persistence.getJSON;
      persistence.getJSON = async <T>(namespace: string, key: string): Promise<T | undefined> => {
        if (
          pauseWriter &&
          writerStarted &&
          stage === 'binding-read' &&
          namespace === 'locode.database'
        ) {
          pauseWriter = false;
          entered.resolve();
          await resume.promise;
        }
        return readBinding<T>(namespace, key);
      };
      const writeFile = filesystem.writeFile;
      filesystem.writeFile = vi.fn(async (fileId, content) => {
        await writeFile(fileId, content);
        if (
          pauseWriter &&
          stage === 'snapshot-write' &&
          content.type === 'database-er-ai-table-context'
        ) {
          pauseWriter = false;
          entered.resolve();
          await resume.promise;
        }
      });
      const api = createApi({
        listResources: vi.fn(async () => [resource]),
        scanSchemaBundle: vi.fn(async () => {
          writerStarted = true;
          return published
            ? createSchemaBundle(resource, {
                draftTables: [{ ...latestTable, publishStatus: 'S' }],
                metadataTables: [{ ...latestTable, id: 'race-formal' }],
                physicalTables: [{ ...latestTable, id: 'race-physical' }],
              })
            : initial;
        }),
        publishTable: vi.fn(async () => {
          published = true;
        }),
        readSingleTableSchema: vi.fn(async () => ({
          draft: { ...latestTable, publishStatus: 'S' as const },
          metadata: { ...latestTable, id: 'race-formal' },
          physical: { ...latestTable, id: 'race-physical' },
        })),
      });
      await enqueueLocodeDatabaseDiffScan(context, api, { resource, force: true });
      writerStarted = false;
      pauseWriter = true;
      const oldDiff = enqueueLocodeDatabaseDiffScan(context, api, { resource, force: true });
      await entered.promise;
      await publishLocodeDatabaseDraftTable(context, api, {
        resourceId: resource.serviceId,
        tableId: table.id,
        tableName: table.tableName,
        fingerprint: 'review-current',
      });
      await enqueueLocodeDatabaseDiffScan(context, api, { resource, force: true });
      const currentBinding = await listLocodeDatabaseDraftBindings(
        persistence,
        context.applicationId,
      );
      const currentContext = filesystem.files.get(
        currentBinding[0]!.contextSnapshotFileId!,
      )!.content;
      resume.resolve();
      await expect(oldDiff).resolves.toMatchObject({
        status: 'error',
        message: '数据库 Diff 结果已失效',
      });
      const cached = await readCachedLocodeDatabaseSchemaBundle(context, api, { resource });
      expect(cached?.draft.tables[0]?.columns).toEqual(latestTable.columns);
      expect(cached?.metadata.tables[0]?.columns).toEqual(latestTable.columns);
      expect(
        useBackgroundTaskStore.getState().tasks[`database-diff:${resource.serviceId}`]?.status,
      ).toBe('success');
      expect(filesystem.files.get(currentBinding[0]!.contextSnapshotFileId!)!.content).toEqual(
        currentContext,
      );
      const aiTable = getAiTableContext(
        filesystem,
        currentContext as AiContextContentForTest,
        'ORDERS',
      );
      expect(aiTable?.columns?.map((column) => column.name)).toEqual(['ID', 'LATEST']);
    },
  );

  it('reads the cached authoritative remote snapshot after a diff scan completes', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-cache-scan-1',
      serviceName: '缓存扫描',
      dbtype: 'postgresql' as const,
    };
    const cachedBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'table-1',
          tableName: 'CUSTOMER',
          position: { x: 80, y: 80 },
          columns: [],
        },
      ],
      physicalTables: [
        {
          id: 'svc-cache-scan-1:CUSTOMER',
          tableName: 'CUSTOMER',
          position: { x: 80, y: 80 },
          columns: [],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      scanSchemaBundle: vi.fn(async () => cachedBundle),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    await enqueueLocodeDatabaseDiffScan(context, api, {
      fileId: opened!.fileId,
      force: true,
    });

    const cached = await readCachedLocodeDatabaseSchemaBundle(context, api, {
      fileId: opened!.fileId,
    });
    expect(cached?.metadata.tables.map((table) => table.tableName)).toEqual(['CUSTOMER']);
    expect(cached?.physical.tables.map((table) => table.tableName)).toEqual(['CUSTOMER']);
    expect(filesystem.files.get(opened!.fileId)?.name).toBe(
      getLocodeDatabaseAiContextFileName('svc-cache-scan-1'),
    );
    expect(filesystem.files.get(opened!.fileId)?.content.type).toBe('database-er-ai-context');
    expect(filesystem.files.size).toBe(2);
  });

  it('writes module tableDesign after a successful diff scan', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-diff-write-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-diff-write-1',
      serviceName: 'Diff 写入库',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource);
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      scanSchemaBundle: vi.fn(async () => schemaBundle),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    await enqueueLocodeDatabaseDiffScan(context, api, {
      fileId: opened!.fileId,
      force: true,
    });
  });

  it('cleans stale single-table AI context files after table removal', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-table-cleanup-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-table-cleanup-1',
      serviceName: '单表清理库',
      dbtype: 'postgresql' as const,
    };
    const firstBundle = createSchemaBundle(resource, {
      physicalTables: [
        { id: 'physical-users', tableName: 'USERS', position: { x: 10, y: 10 }, columns: [] },
        { id: 'physical-logs', tableName: 'AI_LOGS', position: { x: 20, y: 20 }, columns: [] },
      ],
    });
    const secondBundle = createSchemaBundle(resource, {
      physicalTables: [
        { id: 'physical-users', tableName: 'USERS', position: { x: 10, y: 10 }, columns: [] },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      scanSchemaBundle: vi.fn(async () => firstBundle),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    await enqueueLocodeDatabaseDiffScan(context, api, {
      fileId: opened!.fileId,
      force: true,
    });

    const firstAiContext = filesystem.files.get(opened!.fileId)?.content as AiContextContentForTest;
    const staleFileId = firstAiContext.tables.find((table) => table.tableName === 'AI_LOGS')
      ?.tableContextFileId as string;
    expect(staleFileId).toBeTruthy();
    expect(filesystem.files.has(staleFileId)).toBe(true);
    expect(filesystem.files.size).toBe(3);

    vi.mocked(api.scanSchemaBundle).mockResolvedValueOnce(secondBundle);
    await enqueueLocodeDatabaseDiffScan(context, api, {
      fileId: opened!.fileId,
      force: true,
    });

    const nextAiContext = filesystem.files.get(opened!.fileId)?.content as AiContextContentForTest;
    expect(nextAiContext.tables.map((table) => table.tableName)).toEqual(['USERS']);
    expect(filesystem.files.has(staleFileId)).toBe(false);
    expect(filesystem.files.size).toBe(2);
    expect(filesystem.deleteFile).toHaveBeenCalledWith(staleFileId, {
      suppressFileTreeRefresh: true,
    });
  });

  it('suppresses visible tree refreshes while writing hidden AI context files for table bundles', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-hidden-context-batch-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-hidden-context-batch-1',
      serviceName: '批量上下文库',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      physicalTables: [
        { id: 'physical-users', tableName: 'USERS', position: { x: 10, y: 10 }, columns: [] },
        { id: 'physical-orders', tableName: 'ORDERS', position: { x: 20, y: 20 }, columns: [] },
        { id: 'physical-logs', tableName: 'AI_LOGS', position: { x: 30, y: 30 }, columns: [] },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      scanSchemaBundle: vi.fn(async () => schemaBundle),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    vi.mocked(filesystem.createFile).mockClear();

    await enqueueLocodeDatabaseDiffScan(context, api, {
      fileId: opened!.fileId,
      force: true,
    });

    const createCalls = vi.mocked(filesystem.createFile).mock.calls;
    const tableContextCreateCalls = createCalls.filter(([name]) =>
      String(name).includes('__table__'),
    );
    const contextCreateCalls = createCalls.filter(([name]) => String(name).includes('__context'));

    expect(tableContextCreateCalls).toHaveLength(3);
    expect(contextCreateCalls.length).toBeGreaterThan(0);
    expect(tableContextCreateCalls.every((call) => call[4]?.suppressFileTreeRefresh)).toBe(true);
    expect(contextCreateCalls.every((call) => call[4]?.suppressFileTreeRefresh)).toBe(true);
  });

  it('reuses hidden AI context files from draft binding when file options hide them', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const contextFileName = getLocodeDatabaseAiContextFileName('svc-hidden-1');
    filesystem.files.set('hidden-context-id', {
      name: contextFileName,
      content: {
        type: 'database-er-ai-context',
        version: 1,
        resourceId: 'svc-hidden-1',
        resourceName: '隐藏资源',
        scannedAt: '2026-05-21T07:00:00.000Z',
        tables: [],
      },
    });
    filesystem.queryFileOptions = vi.fn(() => []);
    await upsertLocodeDatabaseDraftBinding(persistence, {
      applicationId: 'app-hidden-1',
      fileId: 'hidden-context-id',
      contextSnapshotFileId: 'hidden-context-id',
      serviceId: 'svc-hidden-1',
      serviceName: '隐藏资源',
      dbtype: 'postgresql',
      updatedAt: '2026-05-21T07:00:00.000Z',
    });

    const opened = await openLocodeDatabaseResourceDraft(
      {
        applicationId: 'app-hidden-1',
        topUnit: 'unit-1',
        filesystem,
        persistence,
      },
      createApi({
        listResources: vi.fn(async () => [
          { serviceId: 'svc-hidden-1', serviceName: '隐藏资源', dbtype: 'postgresql' as const },
        ]),
      }),
      {
        resource: {
          serviceId: 'svc-hidden-1',
          serviceName: '隐藏资源',
          dbtype: 'postgresql',
        },
        openTab: false,
      },
    );

    expect(opened?.fileId).toBe('hidden-context-id');
    expect(filesystem.createFile).toHaveBeenCalledWith(
      contextFileName,
      'tableDesign',
      expect.objectContaining({ type: 'database-er-ai-context' }),
      undefined,
      { id: 'hidden-context-id', suppressFileTreeRefresh: true },
    );
    expect(filesystem.writeFile).toHaveBeenCalledWith(
      'hidden-context-id',
      expect.objectContaining({ type: 'database-er-ai-context' }),
    );
  });

  it('does not hydrate schema bundle from local AI context alone', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-sidecar-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const api = createApi({ listResources: vi.fn(async () => [resource]) });
    const resource = {
      serviceId: 'svc-sidecar-1',
      serviceName: '本地缓存库',
      dbtype: 'postgresql' as const,
    };

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
      includeSchemaBundle: false,
    });
    await upsertLocodeDatabaseDraftBinding(persistence, {
      applicationId: 'app-sidecar-1',
      fileId: opened!.fileId,
      contextSnapshotFileId: opened!.fileId,
      ...resource,
      updatedAt: '2026-05-20T00:00:00.000Z',
    });

    const reopened = await openLocodeDatabaseResourceDraft(context, api, {
      fileId: opened!.fileId,
      openTab: false,
      includeSchemaBundle: false,
    });

    expect(reopened?.schemaBundleSource).toBeUndefined();
    expect(reopened?.schemaBundle).toBeUndefined();
    expect(api.readPhysicalSchema).not.toHaveBeenCalled();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
  });

  it('persists projected table positions into module tableDesign and AI context', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-position-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-position-1',
      serviceName: '位置缓存',
      dbtype: 'postgresql' as const,
    };
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      scanSchemaBundle: vi.fn(async () =>
        createSchemaBundle(resource, {
          metadataTables: [
            {
              id: 'metadata-users',
              tableName: 'USERS',
              position: { x: 80, y: 120 },
              columns: [{ name: 'ID', type: 'BIGINT' }],
            },
          ],
          physicalTables: [
            {
              id: 'physical-users',
              tableName: 'USERS',
              position: { x: 160, y: 240 },
              columns: [{ name: 'ID', type: 'BIGINT' }],
            },
          ],
        }),
      ),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    await enqueueLocodeDatabaseDiffScan(context, api, {
      fileId: opened!.fileId,
      force: true,
    });
    await persistLocodeDatabaseSchemaProjectionPositions(context, api, {
      fileId: opened!.fileId,
      positions: [
        {
          tableName: 'USERS',
          source: 'physical',
          position: { x: 700, y: 800 },
        },
        {
          tableName: 'USERS',
          source: 'metadata',
          position: { x: 300, y: 400 },
        },
      ],
    });

    const aiContext = filesystem.files.get(opened!.fileId)?.content as AiContextContentForTest;
    expect(aiContext.type).toBe('database-er-ai-context');
    expect(aiContext).not.toHaveProperty('nodes');
    expect(aiContext).not.toHaveProperty('edges');
    expect(aiContext.tables[0]).toEqual(
      expect.objectContaining({
        tableName: 'USERS',
        classification: 'metadata_backed',
        metadataTableId: 'metadata-users',
        tableContextFileId: expect.any(String),
      }),
    );
    expect(getAiTableContext(filesystem, aiContext, 'USERS')).toEqual(
      expect.objectContaining({
        type: 'database-er-ai-table-context',
        tableName: 'USERS',
        metadataTableId: 'metadata-users',
        physicalTableId: 'physical-users',
      }),
    );
  });

  it('persists module tableDesign on explicit save without reading ER raw from local context', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-save-position-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-save-position-1',
      serviceName: '保存位置',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [{ name: 'ID', type: 'BIGINT' }],
        },
      ],
      physicalTables: [
        {
          id: 'physical-users',
          tableName: 'USERS',
          position: { x: 160, y: 240 },
          columns: [{ name: 'ID', type: 'BIGINT' }],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () => undefined),
      scanSchemaBundle: vi.fn(async () => schemaBundle),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    vi.mocked(api.scanSchemaBundle!).mockClear();
    vi.mocked(api.readResourceSchemaSnapshot!).mockClear();
    const movedDocument = {
      ...opened!.document,
      nodes: opened!.document.nodes.map((node) =>
        node.data.tableName === 'USERS'
          ? {
              ...node,
              position: { x: 360, y: 480 },
            }
          : node,
      ),
    };

    await persistLocodeDatabaseResourceTableDesign(context, api, {
      fileId: opened!.fileId,
      document: movedDocument,
    });

    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(api.readResourceSchemaSnapshot).not.toHaveBeenCalled();
    expect(filesystem.files.get(opened!.fileId)?.content.type).toBe('database-er-ai-context');
    expect(filesystem.files.get(opened!.fileId)?.content).not.toHaveProperty('nodes');
  });

  it('lets explicit save positions override document layout before writing tableDesign', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-save-position-override-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-save-position-override-1',
      serviceName: '保存位置覆盖',
      dbtype: 'postgresql' as const,
    };
    const schemaBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-users',
          tableName: 'USERS',
          position: { x: 80, y: 120 },
          columns: [{ name: 'ID', type: 'BIGINT' }],
        },
      ],
      physicalTables: [
        {
          id: 'physical-users',
          tableName: 'USERS',
          position: { x: 160, y: 240 },
          columns: [{ name: 'ID', type: 'BIGINT' }],
        },
        {
          id: 'physical-inventory',
          tableName: 'INVENTORY',
          position: { x: 260, y: 340 },
          columns: [{ name: 'ID', type: 'BIGINT' }],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readResourceSchemaSnapshot: vi.fn(async () => undefined),
      scanSchemaBundle: vi.fn(async () => schemaBundle),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    const movedDocument = {
      ...opened!.document,
      nodes: opened!.document.nodes.map((node) => ({
        ...node,
        position:
          node.data.tableName === 'USERS'
            ? { x: 360, y: 480 }
            : node.data.tableName === 'INVENTORY'
              ? { x: 500, y: 600 }
              : node.position,
      })),
    };

    await persistLocodeDatabaseResourceTableDesign(context, api, {
      fileId: opened!.fileId,
      document: movedDocument,
      positions: [
        {
          tableName: 'USERS',
          source: 'metadata',
          position: { x: 300, y: 400 },
        },
        {
          tableName: 'INVENTORY',
          source: 'physical',
          position: { x: 700, y: 800 },
        },
      ],
    });

    const cached = await readCachedLocodeDatabaseSchemaBundle(context, api, {
      fileId: opened!.fileId,
    });
    expect(cached?.metadata.tables).toEqual([
      expect.objectContaining({ tableName: 'USERS', position: { x: 300, y: 400 } }),
    ]);
    expect(cached?.physical.tables).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ tableName: 'INVENTORY', position: { x: 700, y: 800 } }),
      ]),
    );
  });

  it('syncs metadata tables through the resolved draft binding', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-sync-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const api = createApi({ listResources: vi.fn(async () => [resource]) });
    const resource = {
      serviceId: 'svc-sync-1',
      serviceName: '同步资源',
      dbtype: 'postgresql' as const,
    };

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    await syncLocodeDatabaseMetadataTables(context, api, {
      fileId: opened!.fileId,
      tableNames: ['users', 'users', ' orders '],
    });

    expect(api.syncTables).toHaveBeenCalledWith({
      databaseId: 'svc-sync-1',
      tableNames: ['users', 'orders'],
    });
  });

  it('syncs one metadata table and refreshes only that table sources', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-sync-single-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-sync-single-1',
      serviceName: '局部同步资源',
      dbtype: 'postgresql' as const,
    };
    const initialBundle = createSchemaBundle(resource, {
      physicalTables: [
        {
          id: 'physical-users',
          tableName: 'users',
          position: { x: 80, y: 120 },
          columns: [{ name: 'id', type: 'VARCHAR(32)' }],
        },
        {
          id: 'physical-orders',
          tableName: 'orders',
          position: { x: 420, y: 120 },
          columns: [{ name: 'order_id', type: 'VARCHAR(32)' }],
        },
      ],
      metadataTables: [
        {
          id: 'metadata-users-old',
          tableName: 'users',
          position: { x: 90, y: 130 },
          columns: [{ name: 'id', type: 'VARCHAR' }],
        },
        {
          id: 'metadata-orders',
          tableName: 'orders',
          position: { x: 430, y: 130 },
          columns: [{ name: 'order_id', type: 'VARCHAR' }],
        },
      ],
      draftTables: [
        {
          id: 'draft-users',
          tableName: 'users',
          position: { x: 95, y: 135 },
          columns: [{ name: 'id', type: 'VARCHAR' }],
          publishStatus: 'W',
        },
        {
          id: 'draft-orders',
          tableName: 'orders',
          position: { x: 440, y: 140 },
          columns: [{ name: 'order_id', type: 'VARCHAR' }],
          publishStatus: 'S',
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      scanSchemaBundle: vi.fn(async () => initialBundle),
      syncTables: vi.fn(async (input) => ({
        databaseId: input.databaseId,
        tables: [
          {
            databaseId: input.databaseId,
            tableName: 'users',
            physical: {
              id: 'physical-users-new',
              tableName: 'users',
              position: { x: 1, y: 2 },
              columns: [{ name: 'id', type: 'BIGINT' }],
            },
            metadata: {
              id: 'metadata-users-new',
              tableName: 'users',
              position: { x: 3, y: 4 },
              columns: [{ name: 'id', type: 'BIGINT' }],
            },
          },
        ],
      })),
      readSingleTableSchema: vi.fn(async () => {
        throw new Error('should not read table sources after syncTables returns them');
      }),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    await enqueueLocodeDatabaseDiffScan(context, api, {
      fileId: opened!.fileId,
      force: true,
    });
    vi.mocked(api.scanSchemaBundle).mockClear();

    const result = await syncLocodeDatabaseSingleTableMetadata(context, api, {
      fileId: opened!.fileId,
      tableName: 'users',
      position: { x: 700, y: 800 },
    });

    expect(api.syncTables).toHaveBeenCalledWith({
      databaseId: 'svc-sync-single-1',
      tableNames: ['users'],
    });
    expect(api.readSingleTableSchema).not.toHaveBeenCalled();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(result?.physical.tables).toEqual([
      expect.objectContaining({
        id: 'physical-users-new',
        tableName: 'users',
        position: { x: 80, y: 120 },
        columns: [expect.objectContaining({ name: 'id', type: 'BIGINT' })],
      }),
      expect.objectContaining({ id: 'physical-orders', tableName: 'orders' }),
    ]);
    expect(result?.metadata.tables).toEqual([
      expect.objectContaining({
        id: 'metadata-users-new',
        tableName: 'users',
        position: { x: 700, y: 800 },
        columns: [expect.objectContaining({ name: 'id', type: 'BIGINT' })],
      }),
      expect.objectContaining({ id: 'metadata-orders', tableName: 'orders' }),
    ]);
    expect(result?.draft.tables).toEqual([
      expect.objectContaining({ id: 'draft-orders', tableName: 'orders' }),
    ]);

    const aiContext = filesystem.files.get(opened!.fileId)?.content as AiContextContentForTest;
    expect(aiContext.type).toBe('database-er-ai-context');
    expect(aiContext.tables.find((table) => table.tableName === 'users')).toEqual(
      expect.objectContaining({
        classification: 'metadata_backed',
        metadataTableId: 'metadata-users-new',
        tableContextFileId: expect.any(String),
      }),
    );
    expect(getAiTableContext(filesystem, aiContext, 'users')).toEqual(
      expect.objectContaining({
        type: 'database-er-ai-table-context',
        metadataTableId: 'metadata-users-new',
        physicalTableId: 'physical-users-new',
        columns: [expect.objectContaining({ type: 'BIGINT' })],
      }),
    );
    expect(aiContext.tables.find((table) => table.tableName === 'orders')).toEqual(
      expect.objectContaining({ metadataTableId: 'metadata-orders' }),
    );
    expect(aiContext).not.toHaveProperty('nodes');
  });

  it('creates a draft table and merges only that table into the cached schema bundle', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-create-draft-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-create-draft-1',
      serviceName: '创建草稿资源',
      dbtype: 'postgresql' as const,
    };
    const initialBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-users',
          tableName: 'users',
          tableLabelName: '用户表',
          position: { x: 80, y: 120 },
          columns: [{ name: 'id', type: 'BIGINT', label: 'ID' }],
        },
      ],
      physicalTables: [
        {
          id: 'physical-users',
          tableName: 'users',
          position: { x: 80, y: 120 },
          columns: [{ name: 'id', type: 'BIGINT', label: 'ID' }],
        },
      ],
    });
    const createDraftTable = vi.fn(
      async (input: Parameters<NonNullable<LocodeDatabaseResourceApi['createDraftTable']>>[0]) => ({
        id: 'draft-orders',
        tableName: input.tableName,
        tableLabelName: input.tableLabelName,
        tableComment: input.tableComment ?? '',
        position: input.position ?? { x: 320, y: 240 },
        columns: input.columns,
        publishStatus: 'N' as const,
      }),
    );
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      scanSchemaBundle: vi.fn(async () => initialBundle),
      createDraftTable,
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    await enqueueLocodeDatabaseDiffScan(context, api, {
      fileId: opened!.fileId,
      force: true,
    });
    vi.mocked(api.scanSchemaBundle).mockClear();

    const result = await createLocodeDatabaseDraftTable(context, api, {
      fileId: opened!.fileId,
      tableName: 'orders',
      tableLabelName: '订单表',
      tableComment: '订单草稿',
      position: { x: 500, y: 600 },
      columns: [
        {
          columnName: 'id',
          fieldType: 'long',
          fieldLabelName: 'ID',
          columnComment: 'ID',
          maxLength: 18,
          primaryKey: true,
          mandatory: true,
          isAutoIncrement: false,
        },
      ] as unknown as ColumnDef[],
    });

    expect(createDraftTable).toHaveBeenCalledWith({
      databaseId: 'svc-create-draft-1',
      tableName: 'orders',
      tableLabelName: '订单表',
      tableComment: '订单草稿',
      position: { x: 500, y: 600 },
      columns: [
        expect.objectContaining({
          name: 'id',
          type: 'long',
          fieldType: 'long',
          label: 'ID',
          length: 18,
          isPrimaryKey: true,
          notNull: true,
          autoIncrement: false,
        }),
      ],
    });
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(result?.draft.tables).toEqual([
      expect.objectContaining({
        id: 'draft-orders',
        tableName: 'orders',
        tableLabelName: '订单表',
        position: { x: 500, y: 600 },
        publishStatus: 'N',
        columns: [
          expect.objectContaining({
            name: 'id',
            type: 'long',
            fieldType: 'long',
            length: 18,
            isPrimaryKey: true,
            notNull: true,
          }),
        ],
      }),
    ]);
    expect(result?.metadata.tables).toEqual([
      expect.objectContaining({ id: 'metadata-users', tableName: 'users' }),
    ]);
    expect(result?.physical.tables).toEqual([
      expect.objectContaining({ id: 'physical-users', tableName: 'users' }),
    ]);

    const aiContext = filesystem.files.get(opened!.fileId)?.content as AiContextContentForTest;
    expect(aiContext.tables.find((table) => table.tableName === 'orders')).toEqual(
      expect.objectContaining({
        tableName: 'orders',
        classification: 'draft_only',
        hasDraft: true,
        tableContextFileId: expect.any(String),
      }),
    );
  });

  it.each(['draft', 'metadata', 'physical'] as const)(
    'refuses missing-reference creation when latest %s identity already exists',
    async (source) => {
      const resource = { serviceId: `latest-create-${source}`, serviceName: '当前数据库' };
      const table = {
        id: `existing-${source}`,
        tableName: 'REFRESH',
        position: { x: 10, y: 20 },
        columns: [{ name: 'ID', type: 'BIGINT' }],
      };
      const createDraftTable = vi.fn(
        async (
          input: Parameters<NonNullable<LocodeDatabaseResourceApi['createDraftTable']>>[0],
        ) => ({
          ...table,
          id: 'must-not-create',
          tableName: input.tableName,
        }),
      );
      const api = createApi({
        listResources: vi.fn(async () => [resource]),
        readSingleTableSchema: vi.fn(async () => ({ [source]: table })),
        createDraftTable,
      });
      const context = {
        applicationId: `latest-create-app-${source}`,
        persistence: createMemoryPersistence(),
      };
      await expect(
        createLocodeDatabaseDraftTable(context, api, {
          resourceId: resource.serviceId,
          tableName: 'refresh',
          tableLabelName: '原文件引用',
          columns: [{ name: 'ID', type: 'long' }],
        }),
      ).rejects.toThrow('已存在');
      expect(api.readSingleTableSchema).toHaveBeenCalledExactlyOnceWith(resource, {
        tableName: 'refresh',
      });
      expect(createDraftTable).not.toHaveBeenCalled();
      expect(api.syncTables).not.toHaveBeenCalled();
      expect(api.publishTable).not.toHaveBeenCalled();
    },
  );

  it('creates a missing reference only after current target lookup clears retired cached identity', async () => {
    const resource = { serviceId: 'missing-reference-a', serviceName: '目标数据库' };
    const other = { serviceId: 'missing-reference-b', serviceName: '同名表的另一数据库' };
    const retired = {
      id: 'retired-draft-id',
      tableName: 'REFRESH',
      position: { x: 352, y: 352 },
      columns: [{ name: 'ID', type: 'long' }],
      publishStatus: 'N' as const,
    };
    const unrelated = { ...retired, id: 'unrelated-draft-id', tableName: 'OTHER_TABLE' };
    const cached = createSchemaBundle(resource, {
      draftTables: [retired, unrelated],
      metadataTables: [{ ...retired, id: 'retired-metadata-id' }],
      physicalTables: [{ ...retired, id: 'retired-physical-id' }],
    });
    const businessProperties = {
      deleteTagField: 'DELETED',
      checkVersionField: '',
      fulltextSearch: 'F',
      writeOptLog: 'T',
    };
    const createDraftTable = vi.fn(
      async (input: Parameters<NonNullable<LocodeDatabaseResourceApi['createDraftTable']>>[0]) => ({
        ...retired,
        id: 'new-shared-draft-id',
        tableName: input.tableName,
        tableLabelName: input.tableLabelName,
        draftFingerprint: 'new-shared-fingerprint',
        columns: input.columns,
        ...businessProperties,
      }),
    );
    const calls: string[] = [];
    const api = createApi({
      listResources: vi.fn(async () => [resource, other]),
      scanSchemaBundle: vi.fn(async () => cached),
      readSingleTableSchema: vi.fn(async (owner, input) => {
        calls.push(`read:${owner.serviceId}:${input.tableName}`);
        return owner.serviceId === other.serviceId ? { draft: retired } : {};
      }),
      createDraftTable: vi.fn(async (input) => {
        calls.push(`create:${input.databaseId}:${input.tableName}`);
        return createDraftTable(input);
      }),
    });
    const filesystem = createMemoryFilesystem();
    const context = {
      applicationId: 'missing-reference-create-app',
      filesystem,
      persistence: createMemoryPersistence(),
    };
    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    await enqueueLocodeDatabaseDiffScan(context, api, { fileId: opened!.fileId, force: true });
    const originalFile = {
      ...createLocodeDatabaseModuleTableDesignContent(resource, cached),
    };
    const designFileId = 'orphan-reference-design-file';
    filesystem.files.set(designFileId, { name: '用户设计文件', content: originalFile });
    const result = await createLocodeDatabaseDraftTable(context, api, {
      fileId: designFileId,
      resourceId: resource.serviceId,
      tableName: 'REFRESH',
      tableLabelName: '显式创建草稿',
      position: retired.position,
      columns: retired.columns,
      ...businessProperties,
    });
    expect(calls).toEqual([
      'read:missing-reference-a:REFRESH',
      'create:missing-reference-a:REFRESH',
    ]);
    expect(createDraftTable).toHaveBeenCalledExactlyOnceWith({
      databaseId: resource.serviceId,
      tableName: 'REFRESH',
      tableLabelName: '显式创建草稿',
      position: retired.position,
      columns: expect.any(Array),
      ...businessProperties,
    });
    expect(result?.draft.tables).toEqual([
      expect.objectContaining({
        id: 'new-shared-draft-id',
        draftFingerprint: 'new-shared-fingerprint',
        ...businessProperties,
      }),
      expect.objectContaining({ id: unrelated.id }),
    ]);
    expect(result?.metadata.tables).toEqual([]);
    expect(result?.physical.tables).toEqual([]);
    expect(filesystem.files.get(designFileId)?.content).toEqual(originalFile);
    expect(api.syncTables).not.toHaveBeenCalled();
    expect(api.publishTable).not.toHaveBeenCalled();
  });

  it('does not create a missing reference when current identity lookup fails', async () => {
    const resource = { serviceId: 'failed-lookup-db', serviceName: '读取失败数据库' };
    const createDraftTable = vi.fn();
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readSingleTableSchema: vi.fn(async () => {
        throw new Error('读取失败，不能确定表身份');
      }),
      createDraftTable,
    });
    await expect(
      createLocodeDatabaseDraftTable(
        { applicationId: 'failed-lookup-app', persistence: createMemoryPersistence() },
        api,
        {
          resourceId: resource.serviceId,
          tableName: 'REFRESH',
          tableLabelName: '缺失引用',
          columns: [],
        },
      ),
    ).rejects.toThrow('读取失败，不能确定表身份');
    expect(createDraftTable).not.toHaveBeenCalled();
  });

  it('does not create a missing reference after the workspace changes during identity lookup', async () => {
    const resource = { serviceId: 'changed-lookup-db', serviceName: '切换数据库' };
    const reading = createDeferred<void>();
    const lookup = createDeferred<LocodeDatabaseSingleTableSchemaResult>();
    let active = true;
    const createDraftTable = vi.fn();
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readSingleTableSchema: vi.fn(() => {
        reading.resolve();
        return lookup.promise;
      }),
      createDraftTable,
    });
    const creating = createLocodeDatabaseDraftTable(
      {
        applicationId: 'changed-lookup-app',
        persistence: createMemoryPersistence(),
        isActive: () => active,
      },
      api,
      {
        resourceId: resource.serviceId,
        tableName: 'REFRESH',
        tableLabelName: '缺失引用',
        columns: [],
      },
    );
    const rejected = expect(creating).rejects.toThrow('工作区已切换');
    await reading.promise;
    active = false;
    lookup.resolve({});
    await rejected;
    expect(createDraftTable).not.toHaveBeenCalled();
  });

  it('saves draft table columns without rescanning the whole schema bundle', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-save-draft-columns-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-save-draft-columns-1',
      serviceName: '保存草稿资源',
      dbtype: 'postgresql' as const,
    };
    const initialBundle = createSchemaBundle(resource, {
      draftTables: [
        {
          id: 'draft-users',
          tableName: 'users',
          tableLabelName: '用户表',
          position: { x: 80, y: 120 },
          columns: [{ name: 'id', type: 'long', fieldType: 'long', label: 'ID' }],
          publishStatus: 'W',
        },
        {
          id: 'draft-orders',
          tableName: 'orders',
          tableLabelName: '订单表',
          position: { x: 420, y: 120 },
          columns: [{ name: 'order_id', type: 'long', fieldType: 'long', label: '订单ID' }],
          publishStatus: 'S',
        },
      ],
      metadataTables: [
        {
          id: 'metadata-orders',
          tableName: 'orders',
          tableLabelName: '订单表',
          position: { x: 420, y: 120 },
          columns: [{ name: 'order_id', type: 'BIGINT', label: '订单ID' }],
        },
      ],
      physicalTables: [
        {
          id: 'physical-orders',
          tableName: 'orders',
          tableLabelName: '订单表',
          position: { x: 420, y: 120 },
          columns: [{ name: 'order_id', type: 'BIGINT', label: '订单ID' }],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      scanSchemaBundle: vi.fn(async () => initialBundle),
      saveDraftTableColumns: vi.fn(async (input) => ({
        id: input.tableId,
        tableName: 'users',
        tableLabelName: '用户表',
        position: { x: 80, y: 120 },
        columns: input.columns,
        publishStatus: 'W' as const,
      })),
      readSingleTableSchema: vi.fn(async () => {
        throw new Error('save draft columns should not read single table schema');
      }),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    await enqueueLocodeDatabaseDiffScan(context, api, {
      fileId: opened!.fileId,
      force: true,
    });
    vi.mocked(api.scanSchemaBundle).mockClear();

    const result = await saveLocodeDatabaseDraftTableColumns(context, api, {
      fileId: opened!.fileId,
      tableName: 'users',
      expectedFingerprint: 'users-edit-start',
      indexes: [{ indexName: 'uq_user_name', indexType: 'UNIQUE', indexFields: ['user_name'] }],
      columns: [
        {
          columnName: 'id',
          fieldType: 'long',
          fieldLabelName: 'ID',
          primaryKey: true,
          mandatory: true,
        },
        {
          columnName: 'user_name',
          fieldType: 'string',
          fieldLabelName: '用户姓名',
          maxLength: 100,
          mandatory: true,
        },
      ] as unknown as ColumnDef[],
    });

    expect(api.saveDraftTableColumns).toHaveBeenCalledWith({
      tableId: 'draft-users',
      expectedFingerprint: 'users-edit-start',
      indexes: [{ indexName: 'uq_user_name', indexType: 'UNIQUE', indexFields: ['user_name'] }],
      columns: [
        expect.objectContaining({
          name: 'id',
          type: 'long',
          fieldType: 'long',
          isPrimaryKey: true,
          notNull: true,
        }),
        expect.objectContaining({
          name: 'user_name',
          type: 'string',
          fieldType: 'string',
          label: '用户姓名',
          length: 100,
          notNull: true,
        }),
      ],
    });
    expect(api.readSingleTableSchema).not.toHaveBeenCalled();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(result?.draft.tables).toEqual([
      expect.objectContaining({
        id: 'draft-users',
        tableName: 'users',
        columns: [
          expect.objectContaining({ name: 'id', isPrimaryKey: true, notNull: true }),
          expect.objectContaining({ name: 'user_name', length: 100, notNull: true }),
        ],
      }),
      expect.objectContaining({ id: 'draft-orders', tableName: 'orders' }),
    ]);
    expect(result?.metadata.tables).toEqual([
      expect.objectContaining({ id: 'metadata-orders', tableName: 'orders' }),
    ]);
    expect(result?.physical.tables).toEqual([
      expect.objectContaining({ id: 'physical-orders', tableName: 'orders' }),
    ]);

    const aiContext = filesystem.files.get(opened!.fileId)?.content as AiContextContentForTest;
    const usersTableContext = getAiTableContext(filesystem, aiContext, 'users');
    expect(usersTableContext).toEqual(
      expect.objectContaining({
        tableName: 'users',
        classification: 'draft_only',
        draftTableId: 'draft-users',
        draftPublishStatus: 'W',
        columnsSource: 'draft',
        draftColumns: [
          expect.objectContaining({ name: 'id', fieldType: 'long' }),
          expect.objectContaining({ name: 'user_name', fieldType: 'string', length: 100 }),
        ],
      }),
    );
  });

  it('preserves the complete metadata column row when updating behavior fields', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-update-column-behavior-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-update-column-behavior-1',
      serviceName: '字段配置资源',
      dbtype: 'postgresql' as const,
    };
    const originalColumn = {
      tableId: 'metadata-orders',
      columnName: 'status',
      propertyName: 'status',
      columnType: 'VARCHAR',
      fieldType: 'string',
      columnLength: 32,
      scale: 0,
      accessType: 'public',
      primaryKey: false,
      mandatory: true,
      defaultValue: 'N',
      columnOrder: 2,
      fieldLabelName: '状态',
      columnComment: '订单状态',
      sensitiveType: 'N',
      checkRuleId: 'statusRule',
      checkRuleParams: { strict: true },
      lazyFetch: true,
      autoCreateRule: 'N',
      autoCreateCondition: 'N',
      autoCreateParam: '',
      referenceType: '0',
      referenceData: '',
    };
    const initialBundle = createSchemaBundle(resource, {
      metadataTables: [
        {
          id: 'metadata-orders',
          tableName: 'orders',
          position: { x: 80, y: 120 },
          columns: [
            {
              name: 'status',
              type: 'VARCHAR',
              fieldType: 'string',
              length: 32,
              notNull: true,
              defaultValue: 'N',
              raw: originalColumn,
            },
          ],
        },
      ],
    });
    const updateMetadataColumn = vi.fn(async () => undefined);
    const saveDraftTableColumns = vi.fn(async () => undefined);
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      scanSchemaBundle: vi.fn(async () => initialBundle),
      updateMetadataColumn,
      saveDraftTableColumns,
      readSingleTableSchema: vi.fn(async () => ({
        metadata: initialBundle.metadata.tables[0]!,
      })),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    await enqueueLocodeDatabaseDiffScan(context, api, {
      fileId: opened!.fileId,
      force: true,
    });

    await updateLocodeDatabaseMetadataColumnBehavior(context, api, {
      fileId: opened!.fileId,
      tableName: 'orders',
      tableId: 'metadata-orders',
      columnName: 'status',
      original: originalColumn,
      values: {
        autoCreateRule: 'U',
        referenceType: '1',
        referenceData: 'orderStatus',
        fieldLabelName: null,
        columnComment: null,
        checkRuleId: null,
        checkRuleParams: null,
        lazyFetch: false,
        mandatory: false,
      },
    });

    expect(updateMetadataColumn).toHaveBeenCalledWith({
      tableId: 'metadata-orders',
      columnName: 'status',
      record: {
        ...originalColumn,
        autoCreateRule: 'U',
        referenceType: '1',
        referenceData: 'orderStatus',
        fieldLabelName: null,
        columnComment: null,
        checkRuleId: null,
        checkRuleParams: null,
        lazyFetch: false,
        mandatory: false,
      },
    });
    expect(saveDraftTableColumns).not.toHaveBeenCalled();
  });

  it('publishes a draft table through the resolved draft binding', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-publish-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-publish-1',
      serviceName: '发布资源',
      dbtype: 'postgresql' as const,
    };
    const initialBundle = createSchemaBundle(resource, {
      draftTables: [
        {
          id: 'draft-users',
          tableName: 'users',
          tableLabelName: '用户表',
          position: { x: 80, y: 120 },
          columns: [{ name: 'id', type: 'long', fieldType: 'long', label: 'ID' }],
          publishStatus: 'W',
        },
        {
          id: 'draft-orders',
          tableName: 'orders',
          tableLabelName: '订单表',
          position: { x: 420, y: 120 },
          columns: [{ name: 'order_id', type: 'long', fieldType: 'long', label: '订单ID' }],
          publishStatus: 'S',
        },
      ],
      metadataTables: [
        {
          id: 'metadata-orders',
          tableName: 'orders',
          tableLabelName: '订单表',
          position: { x: 420, y: 120 },
          columns: [{ name: 'order_id', type: 'BIGINT', label: '订单ID' }],
        },
      ],
      physicalTables: [
        {
          id: 'physical-orders',
          tableName: 'orders',
          tableLabelName: '订单表',
          position: { x: 420, y: 120 },
          columns: [{ name: 'order_id', type: 'BIGINT', label: '订单ID' }],
        },
      ],
    });
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      scanSchemaBundle: vi.fn(async () => initialBundle),
      publishTable: vi.fn(async () => undefined),
      readSingleTableSchema: vi.fn(async () => ({
        physical: {
          id: 'physical-users',
          tableName: 'users',
          tableLabelName: '用户表',
          position: { x: 80, y: 120 },
          columns: [{ name: 'id', type: 'BIGINT', label: 'ID' }],
        },
        metadata: {
          id: 'metadata-users',
          tableName: 'users',
          tableLabelName: '用户表',
          position: { x: 80, y: 120 },
          columns: [{ name: 'id', type: 'BIGINT', label: 'ID' }],
        },
      })),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    await enqueueLocodeDatabaseDiffScan(context, api, {
      fileId: opened!.fileId,
      force: true,
    });
    vi.mocked(api.scanSchemaBundle).mockClear();

    const result = await publishLocodeDatabaseDraftTable(context, api, {
      fileId: opened!.fileId,
      tableId: 'draft-users',
      fingerprint: 'review',
      tableName: 'users',
    });

    expect(api.publishTable).toHaveBeenCalledWith({
      databaseId: 'svc-publish-1',
      tableId: 'draft-users',
      fingerprint: 'review',
    });
    expect(api.readSingleTableSchema).toHaveBeenCalledWith(resource, { tableName: 'users' });
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(result?.physical.tables).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'physical-users', tableName: 'users' }),
        expect.objectContaining({ id: 'physical-orders', tableName: 'orders' }),
      ]),
    );
    expect(result?.metadata.tables).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'metadata-users', tableName: 'users' }),
        expect.objectContaining({ id: 'metadata-orders', tableName: 'orders' }),
      ]),
    );
    expect(result?.draft.tables).toEqual([
      expect.objectContaining({ id: 'draft-orders', tableName: 'orders' }),
    ]);
  });

  it('writes locode resource identity into the derived AI context file', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-identity-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'svc-identity-1',
      serviceName: '身份资源',
      dbtype: 'mysql' as const,
    };

    const opened = await openLocodeDatabaseResourceDraft(
      context,
      createApi({ listResources: vi.fn(async () => [resource]) }),
      {
        resource,
        openTab: false,
      },
    );

    expect(filesystem.files.get(opened!.fileId)?.content).toEqual(
      expect.objectContaining({
        type: 'database-er-ai-context',
        resourceId: 'svc-identity-1',
        resourceName: '身份资源',
        databaseType: 'mysql',
      }),
    );
    expect(filesystem.files.get(opened!.fileId)?.content).not.toHaveProperty('locodeResource');
    expect(filesystem.files.get(opened!.fileId)?.content).not.toHaveProperty('nodes');
  });

  it('merges persisted draft bindings into the resource list and disables create without runtime context', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    await filesystem.createFile('__db_resource__svc-1', 'tableDesign', {
      id: 'db-1',
      name: '本地 PostgreSQL',
      databaseType: 'postgresql',
      nodes: [],
      edges: [],
      groups: [],
      templateVersion: 'blank-v1',
      viewport: { x: 0, y: 0, zoom: 1 },
    });
    const api = createApi({
      listResources: vi.fn(async () => [
        {
          serviceId: 'svc-1',
          serviceName: '本地 PostgreSQL',
          dbtype: 'postgresql' as const,
        },
      ]),
    });

    await openLocodeDatabaseResourceDraft(
      {
        applicationId: 'app-1',
        topUnit: 'unit-1',
        filesystem,
        persistence,
      },
      api,
      {
        resource: {
          serviceId: 'svc-1',
          serviceName: '本地 PostgreSQL',
          dbtype: 'postgresql' as const,
        },
        openTab: false,
      },
    );

    await expect(
      listLocodeDatabaseResourceList(
        {
          applicationId: 'app-1',
          filesystem,
          persistence,
        },
        api,
      ),
    ).resolves.toEqual({
      resources: [
        {
          serviceId: 'svc-1',
          serviceName: '本地 PostgreSQL',
          dbtype: 'postgresql',
          draftFileId: 'file-2',
        },
      ],
      canCreate: false,
      disabledReason: '当前登录态缺少 topUnit，暂时无法创建数据库资源',
    });
  });

  it('cleans unbound local DB AI files when resource list refreshes', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const contextFileName = getLocodeDatabaseAiContextFileName('svc-stale-1');
    const tableFileName = getLocodeDatabaseAiTableContextFileName('svc-stale-1', 'users_abc1234');
    filesystem.files.set(contextFileName, {
      name: contextFileName,
      content: {
        type: 'database-er-ai-context',
        version: 1,
        resourceId: 'svc-stale-1',
        resourceName: '旧资源',
        scannedAt: '2026-05-21T07:00:00.000Z',
        tables: [],
      },
    });
    filesystem.files.set(tableFileName, {
      name: tableFileName,
      content: {
        type: 'database-er-ai-table-context',
        version: 1,
        resourceId: 'svc-stale-1',
        resourceName: '旧资源',
        scannedAt: '2026-05-21T07:00:00.000Z',
        tableKey: 'users_abc1234',
        tableName: 'users',
        classification: 'physical_only',
        hasMetadata: false,
        hasPhysical: true,
        hasDraft: false,
        columnsSource: 'physical',
        columns: [],
      },
    });
    await upsertLocodeDatabaseDraftBinding(persistence, {
      applicationId: 'app-stale-1',
      fileId: contextFileName,
      contextSnapshotFileId: contextFileName,
      tableContextFileIds: { users_abc1234: tableFileName },
      serviceId: 'svc-stale-1',
      serviceName: '旧资源',
      dbtype: 'postgresql',
      updatedAt: '2026-05-21T07:00:00.000Z',
    });

    await expect(
      listLocodeDatabaseResourceList(
        {
          applicationId: 'app-stale-1',
          topUnit: 'unit-1',
          filesystem,
          persistence,
        },
        createApi({
          listResources: vi.fn(async () => []),
        }),
      ),
    ).resolves.toEqual({
      resources: [],
      canCreate: true,
    });

    expect(filesystem.files.size).toBe(0);
    await expect(listLocodeDatabaseDraftBindings(persistence, 'app-stale-1')).resolves.toEqual([]);
  });

  it('does not expose stale bound draft file ids when the hidden file is missing', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const staleContextFileName = getLocodeDatabaseAiContextFileName('svc-missing-1');
    await upsertLocodeDatabaseDraftBinding(persistence, {
      applicationId: 'app-missing-1',
      fileId: staleContextFileName,
      contextSnapshotFileId: staleContextFileName,
      serviceId: 'svc-missing-1',
      serviceName: '缺失资源',
      dbtype: 'postgresql',
      updatedAt: '2026-05-21T07:00:00.000Z',
    });

    await expect(
      listLocodeDatabaseResourceList(
        {
          applicationId: 'app-missing-1',
          topUnit: 'unit-1',
          filesystem,
          persistence,
        },
        createApi({
          listResources: vi.fn(async () => [
            {
              serviceId: 'svc-missing-1',
              serviceName: '缺失资源',
              dbtype: 'postgresql' as const,
            },
          ]),
        }),
      ),
    ).resolves.toEqual({
      resources: [
        {
          serviceId: 'svc-missing-1',
          serviceName: '缺失资源',
          dbtype: 'postgresql',
        },
      ],
      canCreate: true,
    });

    await expect(listLocodeDatabaseDraftBindings(persistence, 'app-missing-1')).resolves.toEqual(
      [],
    );
  });

  it('prefers the real hidden file node when a stored stable id only has stale content', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const contextFileName = getLocodeDatabaseAiContextFileName('svc-path-conflict-1');
    filesystem.files.set('legacy-context-node', {
      name: contextFileName,
      content: {
        type: 'database-er-ai-context',
        version: 1,
        resourceId: 'svc-path-conflict-1',
        resourceName: '路径冲突资源',
        scannedAt: '2026-05-21T07:00:00.000Z',
        tables: [],
      },
    });
    await upsertLocodeDatabaseDraftBinding(persistence, {
      applicationId: 'app-path-conflict-1',
      fileId: contextFileName,
      contextSnapshotFileId: contextFileName,
      serviceId: 'svc-path-conflict-1',
      serviceName: '路径冲突资源',
      dbtype: 'postgresql',
      updatedAt: '2026-05-21T07:00:00.000Z',
    });

    await expect(
      listLocodeDatabaseResourceList(
        {
          applicationId: 'app-path-conflict-1',
          topUnit: 'unit-1',
          filesystem,
          persistence,
        },
        createApi({
          listResources: vi.fn(async () => [
            {
              serviceId: 'svc-path-conflict-1',
              serviceName: '路径冲突资源',
              dbtype: 'postgresql' as const,
            },
          ]),
        }),
      ),
    ).resolves.toEqual({
      resources: [
        {
          serviceId: 'svc-path-conflict-1',
          serviceName: '路径冲突资源',
          dbtype: 'postgresql',
          draftFileId: 'legacy-context-node',
        },
      ],
      canCreate: true,
    });

    const opened = await openLocodeDatabaseResourceDraft(
      {
        applicationId: 'app-path-conflict-1',
        topUnit: 'unit-1',
        filesystem,
        persistence,
      },
      createApi({
        listResources: vi.fn(async () => [
          {
            serviceId: 'svc-path-conflict-1',
            serviceName: '路径冲突资源',
            dbtype: 'postgresql' as const,
          },
        ]),
      }),
      {
        resource: {
          serviceId: 'svc-path-conflict-1',
          serviceName: '路径冲突资源',
          dbtype: 'postgresql',
        },
        openTab: false,
      },
    );

    expect(opened?.fileId).toBe('legacy-context-node');
    await expect(
      listLocodeDatabaseDraftBindings(persistence, 'app-path-conflict-1'),
    ).resolves.toEqual([
      expect.objectContaining({
        serviceId: 'svc-path-conflict-1',
        contextSnapshotFileId: 'legacy-context-node',
      }),
    ]);
  });

  it('does not use raw document locode resource identity as draft ids', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    filesystem.files.set('local-db-1', {
      name: 'AI测试库',
      content: {
        id: 'db-1',
        name: 'AI测试库',
        databaseType: 'mysql',
        locodeResource: {
          applicationId: 'app-1',
          serviceId: 'svc-1',
          moduleId: 'app-1_svc-1',
          serviceName: 'AI测试库',
        },
        nodes: [],
        edges: [],
        groups: [],
      },
    });
    const api = createApi({
      listResources: vi.fn(async () => [
        {
          serviceId: 'svc-1',
          serviceName: 'AI测试库',
          dbtype: 'mysql' as const,
        },
      ]),
    });

    await expect(
      listLocodeDatabaseResourceList(
        {
          applicationId: 'app-1',
          filesystem,
          persistence,
        },
        api,
      ),
    ).resolves.toEqual({
      resources: [
        {
          serviceId: 'svc-1',
          serviceName: 'AI测试库',
          dbtype: 'mysql',
        },
      ],
      canCreate: false,
      disabledReason: '当前登录态缺少 topUnit，暂时无法创建数据库资源',
    });
  });

  it('does not open a resource draft by raw document identity when the binding is missing', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    filesystem.files.set('random-db-file', {
      name: 'AI测试库',
      content: {
        id: 'db-1',
        name: 'AI测试库',
        databaseType: 'mysql',
        locodeResource: {
          applicationId: 'app-1',
          serviceId: 'svc-1',
          moduleId: 'app-1_svc-1',
          serviceName: 'AI测试库',
        },
        nodes: [],
        edges: [],
        groups: [],
      },
    });

    const opened = await openLocodeDatabaseResourceDraft(
      {
        applicationId: 'app-1',
        topUnit: 'unit-1',
        filesystem,
        persistence,
      },
      createApi(),
      {
        fileId: 'random-db-file',
        openTab: false,
      },
    );

    expect(opened).toBeUndefined();
    expect(filesystem.createFile).not.toHaveBeenCalled();
  });

  it.each(['unified', 'canvas', 'ai-context', 'ai-table-context'] as const)(
    'scans a shared %s database document without rebinding or replacing its working copy',
    async (format) => {
      const persistence = createMemoryPersistence();
      const filesystem = createMemoryFilesystem();
      const applicationId = `app-shared-${format}`;
      const fileId = `shared-doc-${format}`;
      const resource = {
        serviceId: `svc-shared-${format}`,
        serviceName: '后台资源名称',
        dbtype: 'postgresql' as const,
      };
      const content: Record<string, unknown> =
        format === 'unified'
          ? {
              ...createLocodeDatabaseModuleTableDesignContent(
                { ...resource, serviceName: '本地旧名称' },
                createSchemaBundle(resource),
              ),
            }
          : format === 'ai-context' || format === 'ai-table-context'
            ? {
                type: `database-er-${format}`,
                version: 1,
                resourceId: resource.serviceId,
                resourceName: '本地旧名称',
                ...(format === 'ai-context'
                  ? { tables: [] }
                  : { tableKey: 'BLANK_CERT', tableName: 'BLANK_CERT', columns: [] }),
              }
            : {
                id: fileId,
                name: '本地旧名称',
                nodes: [],
                edges: [],
                groups: [],
                viewport: { x: 123, y: 456, zoom: 1.5 },
                locodeResource: { applicationId, ...resource, serviceName: '本地旧名称' },
              };
      const original = structuredClone(content);
      filesystem.files.set(fileId, { name: '共享目录设计', content });
      const scannedBundle = createSchemaBundle(resource);
      const api = createApi({
        listResources: vi.fn(async () => [resource]),
        scanSchemaBundle: vi.fn(async () => scannedBundle),
      });
      const context = { applicationId, filesystem, persistence };

      await expect(
        enqueueLocodeDatabaseDiffScan(context, api, { fileId, force: true }),
      ).resolves.toMatchObject({ status: 'success' });
      expect(api.listResources).toHaveBeenCalledWith({ applicationId });
      expect(api.scanSchemaBundle).toHaveBeenCalledWith(
        resource,
        expect.objectContaining({ refreshMetadata: true }),
      );
      await expect(readCachedLocodeDatabaseSchemaBundle(context, api, { fileId })).resolves.toEqual(
        format === 'unified'
          ? expect.objectContaining({ byResource: { [resource.serviceId]: scannedBundle } })
          : scannedBundle,
      );
      expect(filesystem.files.get(fileId)?.content).toEqual(original);
      expect(vi.mocked(filesystem.writeFile).mock.calls.some(([id]) => id === fileId)).toBe(false);
      expect(vi.mocked(filesystem.deleteFile).mock.calls.some(([id]) => id === fileId)).toBe(false);
      const bindings = await listLocodeDatabaseDraftBindings(persistence, applicationId);
      expect(bindings.every((binding) => binding.fileId !== fileId)).toBe(true);
    },
  );

  it.each(['other-application', 'unbound-resource', 'invalid-document', 'not-db-file'] as const)(
    'does not scan a shared database reference with %s',
    async (scenario) => {
      const persistence = createMemoryPersistence();
      const filesystem = createMemoryFilesystem();
      const resource = { serviceId: `svc-rejected-${scenario}`, serviceName: '绑定资源' };
      const content = {
        id: 'shared-rejected',
        name: '共享设计',
        nodes: [],
        edges: [],
        ...(scenario === 'invalid-document' ? {} : { groups: [] }),
        locodeResource: {
          applicationId: scenario === 'other-application' ? 'other-app' : 'current-app',
          serviceId: resource.serviceId,
        },
      };
      filesystem.files.set('shared-rejected', { name: '共享设计', content });
      if (scenario === 'not-db-file') filesystem.queryFileOptions = vi.fn(() => []);
      const api = createApi({
        listResources: vi.fn(async () => (scenario === 'unbound-resource' ? [] : [resource])),
      });

      await expect(
        enqueueLocodeDatabaseDiffScan(
          { applicationId: 'current-app', filesystem, persistence },
          api,
          { fileId: 'shared-rejected', force: true },
        ),
      ).resolves.toBeUndefined();
      expect(api.scanSchemaBundle).not.toHaveBeenCalled();
      expect(filesystem.writeFile).not.toHaveBeenCalled();
      expect(filesystem.createFile).not.toHaveBeenCalled();
      expect(persistence.setJSON).not.toHaveBeenCalled();
    },
  );

  it('surfaces bound-resource permission failures instead of silently ignoring a shared design', async () => {
    const filesystem = createMemoryFilesystem();
    const resource = { serviceId: 'svc-shared-denied', serviceName: '共享设计' };
    filesystem.files.set('shared-denied', {
      name: '共享设计',
      content: {
        ...createLocodeDatabaseModuleTableDesignContent(resource, createSchemaBundle(resource)),
      },
    });
    const api = createApi({
      listResources: vi.fn(async () => {
        throw new Error('资源访问被拒绝');
      }),
    });
    await expect(
      enqueueLocodeDatabaseDiffScan(
        { applicationId: 'shared-denied-app', filesystem, persistence: createMemoryPersistence() },
        api,
        { fileId: 'shared-denied', force: true },
      ),
    ).rejects.toThrow('资源访问被拒绝');
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(filesystem.writeFile).not.toHaveBeenCalled();
  });

  it.each([
    ['ai-context', 'unbound'],
    ['ai-context', 'invalid-version'],
    ['ai-table-context', 'unbound'],
    ['ai-table-context', 'invalid-version'],
  ] as const)('rejects friendly-name %s files with %s', async (format, scenario) => {
    const filesystem = createMemoryFilesystem();
    const persistence = createMemoryPersistence();
    const resource = { serviceId: `svc-friendly-${format}-${scenario}`, serviceName: '资源' };
    filesystem.files.set('friendly-context', {
      name: '商务厅行政审批库',
      content: {
        type: `database-er-${format}`,
        version: scenario === 'invalid-version' ? 2 : 1,
        resourceId: resource.serviceId,
        resourceName: '商务厅行政审批库',
        ...(format === 'ai-context'
          ? { tables: [] }
          : { tableKey: 'BLANK_CERT', tableName: 'BLANK_CERT', columns: [] }),
      },
    });
    const api = createApi({
      listResources: vi.fn(async () => (scenario === 'unbound' ? [] : [resource])),
    });

    await expect(
      enqueueLocodeDatabaseDiffScan(
        { applicationId: 'friendly-context-app', filesystem, persistence },
        api,
        { fileId: 'friendly-context', force: true },
      ),
    ).resolves.toBeUndefined();
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(filesystem.writeFile).not.toHaveBeenCalled();
    expect(filesystem.createFile).not.toHaveBeenCalled();
    expect(persistence.setJSON).not.toHaveBeenCalled();
  });

  it('does not keep legacy __db_resource__ raw path fallback', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    filesystem.files.set('legacy-db-file', {
      name: 'AI测试库',
      content: {
        id: 'db-1',
        name: 'AI测试库',
        databaseType: 'postgresql',
        nodes: [],
        edges: [],
        groups: [],
      },
    });
    filesystem.queryFileOptions = vi.fn(() => [
      {
        label: 'AI测试库',
        rawValue: 'legacy-db-file',
        filePath: '/__db_resource__svc-legacy.db.json',
      },
    ]);

    const opened = await openLocodeDatabaseResourceDraft(
      {
        applicationId: 'app-1',
        topUnit: 'unit-1',
        filesystem,
        persistence,
      },
      createApi(),
      {
        fileId: 'legacy-db-file',
        openTab: false,
      },
    );

    expect(opened).toBeUndefined();
    expect(filesystem.files.get('legacy-db-file')?.content).not.toHaveProperty('locodeResource');
  });

  it('opens generated AI context files as resource-backed db files', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    filesystem.files.set('context-file', {
      name: getLocodeDatabaseAiContextFileName('svc-context'),
      content: {
        type: 'database-er-ai-context',
        version: 1,
        resourceId: 'svc-context',
        resourceName: 'AI上下文库',
        scannedAt: '2026-05-21T07:00:00.000Z',
        tables: [],
      },
    });
    filesystem.queryFileOptions = vi.fn(() => [
      {
        label: getLocodeDatabaseAiContextFileName('svc-context'),
        rawValue: 'context-file',
        filePath: `/${getLocodeDatabaseAiContextFileName('svc-context')}.db.json`,
      },
    ]);

    const opened = await openLocodeDatabaseResourceDraft(
      {
        applicationId: 'app-1',
        topUnit: 'unit-1',
        filesystem,
        persistence,
      },
      createApi(),
      {
        fileId: 'context-file',
        openTab: false,
      },
    );

    expect(opened).toEqual(
      expect.objectContaining({
        fileId: 'context-file',
        resource: expect.objectContaining({
          serviceId: 'svc-context',
          serviceName: 'AI上下文库',
        }),
      }),
    );
  });

  it('does not treat resource module ids as stable local draft ids by themselves', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    filesystem.files.set('app-1_svc-1', {
      name: 'AI测试库',
      content: {
        id: 'db-1',
        name: 'AI测试库',
        nodes: [],
        edges: [],
        groups: [],
      },
    });
    const api = createApi({
      listResources: vi.fn(async () => [
        {
          serviceId: 'svc-1',
          serviceName: 'AI测试库',
          dbtype: 'mysql' as const,
        },
      ]),
    });

    await expect(
      listLocodeDatabaseResourceList(
        {
          applicationId: 'app-1',
          filesystem,
          persistence,
        },
        api,
      ),
    ).resolves.toEqual({
      resources: [
        {
          serviceId: 'svc-1',
          serviceName: 'AI测试库',
          dbtype: 'mysql',
        },
      ],
      canCreate: false,
      disabledReason: '当前登录态缺少 topUnit，暂时无法创建数据库资源',
    });
  });

  it('builds bound database resource options and invalidates the host cache after update', async () => {
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-options-1',
      topUnit: 'unit-1',
    };
    const listResources = vi
      .fn()
      .mockResolvedValueOnce([
        {
          serviceId: 'svc-options-1',
          serviceName: '主库',
          dbtype: 'postgresql' as const,
        },
      ])
      .mockResolvedValueOnce([
        {
          serviceId: 'svc-options-1',
          serviceName: '更新后的主库',
          dbtype: 'postgresql' as const,
        },
      ]);
    const api = createApi({
      listResources,
      updateResource: vi.fn(async () => ({
        serviceId: 'svc-options-1',
        serviceName: '更新后的主库',
        dbtype: 'postgresql' as const,
      })),
    });

    const first = await listLocodeBoundDatabaseResourceOptions(context, api);
    const second = await listLocodeBoundDatabaseResourceOptions(context, api);

    expect(first).toEqual({
      options: [
        {
          value: 'svc-options-1',
          label: '主库 (postgresql)',
        },
      ],
    });
    expect(second).toEqual(first);
    expect(listResources).toHaveBeenCalledTimes(1);

    await updateLocodeDatabaseResource(context, api, {
      serviceId: 'svc-options-1',
      serviceName: '更新后的主库',
      serviceUrl: 'jdbc:postgresql://127.0.0.1:5432/demo',
      username: 'postgres',
      password: 'secret',
      dbtype: 'postgresql',
    });
    const refreshed = await listLocodeBoundDatabaseResourceOptions(context, api);

    expect(refreshed).toEqual({
      options: [
        {
          value: 'svc-options-1',
          label: '更新后的主库 (postgresql)',
        },
      ],
    });
    expect(listResources).toHaveBeenCalledTimes(2);
  });

  it('builds grouped metadata table options and deduplicates inflight reads', async () => {
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-metadata-1',
    };
    let resolveTables:
      | ((value: Array<{ tableId: string; tableName: string; tableLabelName?: string }>) => void)
      | undefined;
    const listResources = vi.fn(async () => [
      {
        serviceId: 'svc-metadata-1',
        serviceName: '主库',
        dbtype: 'postgresql' as const,
      },
    ]);
    const listMetadataTableOptions = vi.fn(
      async () =>
        await new Promise<Array<{ tableId: string; tableName: string; tableLabelName?: string }>>(
          (resolve) => {
            resolveTables = resolve;
          },
        ),
    );
    const api = createApi({
      listResources,
      listMetadataTableOptions,
    });

    const firstRequest = listLocodeDatabaseMetadataTableOptions(context, api, {
      resourceId: 'svc-metadata-1',
    });
    const secondRequest = listLocodeDatabaseMetadataTableOptions(context, api, {
      resourceId: 'svc-metadata-1',
    });

    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(listResources).toHaveBeenCalledTimes(1);
    expect(listMetadataTableOptions).toHaveBeenCalledTimes(1);

    resolveTables?.([
      {
        tableId: 'meta-1',
        tableName: 'CUSTOMER',
        tableLabelName: '客户',
      },
    ]);

    await expect(firstRequest).resolves.toEqual({
      options: [
        {
          value: 'meta-1',
          label: '客户 (CUSTOMER)',
          groupLabel: '主库 (postgresql)',
        },
      ],
    });
    await expect(secondRequest).resolves.toEqual({
      options: [
        {
          value: 'meta-1',
          label: '客户 (CUSTOMER)',
          groupLabel: '主库 (postgresql)',
        },
      ],
    });

    const cached = await listLocodeDatabaseMetadataTableOptions(context, api, {
      resourceId: 'svc-metadata-1',
    });
    expect(cached.options).toHaveLength(1);
    expect(listResources).toHaveBeenCalledTimes(1);
    expect(listMetadataTableOptions).toHaveBeenCalledTimes(1);
  });

  it('invalidates colon-delimited resource metadata options before a forced Diff scan', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-force-refresh-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'app-force-refresh-1:H2',
      serviceName: '强制刷新库',
      dbtype: 'h2' as const,
    };
    const listMetadataTableOptions = vi
      .fn()
      .mockResolvedValueOnce([{ tableId: 'meta-old', tableName: 'OLD_TABLE' }])
      .mockResolvedValueOnce([{ tableId: 'meta-new', tableName: 'NEW_TABLE' }]);
    const scanSchemaBundle = vi.fn(async () => createSchemaBundle(resource));
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      listMetadataTableOptions,
      scanSchemaBundle,
    });

    const initial = await listLocodeDatabaseMetadataTableOptions(context, api, {
      resourceId: resource.serviceId,
    });
    await enqueueLocodeDatabaseDiffScan(context, api, {
      resource,
      force: true,
    });
    const refreshed = await listLocodeDatabaseMetadataTableOptions(context, api, {
      resourceId: resource.serviceId,
    });

    expect(initial.options.map((option) => option.value)).toEqual(['meta-old']);
    expect(refreshed.options.map((option) => option.value)).toEqual(['meta-new']);
    expect(listMetadataTableOptions).toHaveBeenCalledTimes(2);
    expect(scanSchemaBundle).toHaveBeenCalledWith(
      resource,
      expect.objectContaining({
        concurrency: 4,
        refreshMetadata: true,
      }),
    );
  });

  it('does not cache inflight metadata options after a forced Diff invalidates them', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-options-race-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const resource = {
      serviceId: 'app-options-race-1:H2',
      serviceName: '清单缓存竞态库',
      dbtype: 'h2' as const,
    };
    const staleTables =
      createDeferred<Array<{ tableId: string; tableName: string; tableLabelName?: string }>>();
    const listMetadataTableOptions = vi
      .fn()
      .mockImplementationOnce(async () => await staleTables.promise)
      .mockResolvedValueOnce([{ tableId: 'meta-new', tableName: 'NEW_TABLE' }]);
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      listMetadataTableOptions,
      scanSchemaBundle: vi.fn(async () => createSchemaBundle(resource)),
    });

    const staleRequest = listLocodeDatabaseMetadataTableOptions(context, api, {
      resourceId: resource.serviceId,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await enqueueLocodeDatabaseDiffScan(context, api, {
      resource,
      force: true,
    });
    staleTables.resolve([{ tableId: 'meta-old', tableName: 'OLD_TABLE' }]);
    await staleRequest;

    const refreshed = await listLocodeDatabaseMetadataTableOptions(context, api, {
      resourceId: resource.serviceId,
    });

    expect(refreshed.options.map((option) => option.value)).toEqual(['meta-new']);
    expect(listMetadataTableOptions).toHaveBeenCalledTimes(2);
  });

  it('tests a connection with the current topUnit injected by the host context', async () => {
    const api = createApi();

    await testLocodeDatabaseResourceConnection(
      {
        topUnit: 'unit-1',
      },
      api,
      {
        serviceName: '本地 PostgreSQL',
        serviceUrl: 'jdbc:postgresql://127.0.0.1:5432/demo',
        username: 'postgres',
        password: 'secret',
        dbtype: 'postgresql',
      },
    );

    expect(api.testConnection).toHaveBeenCalledWith({
      serviceName: '本地 PostgreSQL',
      topUnit: 'unit-1',
      serviceUrl: 'jdbc:postgresql://127.0.0.1:5432/demo',
      username: 'postgres',
      password: 'secret',
      dbtype: 'postgresql',
    });
  });
});

it('returns protected reverse targets explicitly and refreshes only executed tables', async () => {
  const resource = { serviceId: 'protected-db', serviceName: 'Protected' };
  const context: LocodeDatabaseCommandContext = {
    applicationId: 'app-protected-scan',
    filesystem: createMemoryFilesystem(),
    persistence: createMemoryPersistence(),
    withDatabaseProtection: async (_targets, work) =>
      work({ '["protected-db","USERS"]': '未保存' }),
  };
  const api = createApi({ listResources: vi.fn(async () => [resource]) });
  const result = await syncLocodeDatabaseMetadataTables(context, api, {
    resourceId: resource.serviceId,
    tableNames: ['USERS', 'ORDERS'],
  });
  expect(api.syncTables).toHaveBeenCalledWith({
    databaseId: resource.serviceId,
    tableNames: ['ORDERS'],
  });
  expect(result).toEqual({
    tables: ['ORDERS'],
    skipped: [{ resourceId: resource.serviceId, tableName: 'USERS', reason: '未保存' }],
  });
  expect(api.readSingleTableSchema).not.toHaveBeenCalledWith(resource, { tableName: 'USERS' });
});

it('does not overwrite a created draft with a late resource read before opening an empty multi-database file', async () => {
  const resources = [
    { serviceId: 'late-empty-source', serviceName: 'Empty source' },
    { serviceId: 'late-empty-target', serviceName: 'Empty target' },
  ];
  const source = resources[0]!,
    target = resources[1]!;
  const emptySource = createSchemaBundle(source),
    emptyTarget = createSchemaBundle(target);
  const filesystem = createMemoryFilesystem(),
    persistence = createMemoryPersistence();
  const document: DatabaseERDocument = {
    id: 'empty-automatic-design',
    name: 'Empty automatic design',
    nodes: [],
    edges: [],
    groups: [],
    resources: resources.map((resource) => ({
      resourceId: resource.serviceId,
      resourceName: resource.serviceName,
    })),
  };
  const content = createLocodeDatabaseModuleTableDesignContent(
    source,
    aggregateResourceBundles(document.id, document.name, {
      [source.serviceId]: emptySource,
      [target.serviceId]: emptyTarget,
    }),
    document,
  );
  filesystem.files.set('empty-file', {
    name: 'empty.db.json',
    content: content as unknown as Record<string, unknown>,
  });
  const snapshotBeforeCreate = createModuleTableDesignSnapshot(target, emptyTarget);
  const pendingRead = createDeferred<LocodeDatabaseModuleTableDesignSnapshot | undefined>();
  let readCount = 0;
  const api = createApi({
    listResources: vi.fn(async () => resources),
    readResourceSchemaSnapshot: vi.fn(async () =>
      readCount++ === 0 ? pendingRead.promise : snapshotBeforeCreate,
    ),
    createDraftTable: vi.fn(async (input) => ({
      id: 'created-after-read-start',
      tableName: input.tableName,
      tableLabelName: input.tableLabelName,
      columns: input.columns,
      position: { x: 100, y: 200 },
      publishStatus: 'N' as const,
      draftFingerprint: 'created-start',
    })),
  });
  const context = { applicationId: 'late-empty-design-app', filesystem, persistence };
  const staleRead = readCachedLocodeDatabaseSchemaBundle(context, api, {
    resourceId: target.serviceId,
  }).catch((error: unknown) => error);
  await vi.waitFor(() => expect(api.readResourceSchemaSnapshot).toHaveBeenCalledTimes(1));
  const created = await createLocodeDatabaseDraftTable(context, api, {
    resourceId: target.serviceId,
    tableName: 'REFRESH',
    tableLabelName: 'Refresh',
    columns: [{ name: 'ID', type: 'long' }],
  });
  expect(created!.draft.tables[0]!.id).toBe('created-after-read-start');
  pendingRead.resolve(snapshotBeforeCreate);
  expect(await staleRead).toEqual(
    expect.objectContaining({ message: '数据库结构读取结果已失效，请刷新后重试' }),
  );
  const opened = await openLocodeDatabaseResourceDraft(context, api, {
    fileId: 'empty-file',
    openTab: false,
  });
  expect(Object.keys(opened!.schemaBundle!.byResource!)).toEqual(
    resources.map((resource) => resource.serviceId),
  );
  expect(opened!.schemaBundle!.byResource![target.serviceId]!.draft.tables).toEqual([
    expect.objectContaining({
      id: 'created-after-read-start',
      tableName: 'REFRESH',
      draftFingerprint: 'created-start',
    }),
  ]);
  expect(opened!.document.nodes).toHaveLength(0);
  expect(filesystem.files.get('empty-file')!.content).toBe(content);
});

describe('bounded table reads when opening a design', () => {
  function fixture() {
    const resource = { serviceId: crypto.randomUUID(), serviceName: 'Concurrent design' };
    const tables = Array.from({ length: 20 }, (_, index) => ({
      id: `draft-${index}`,
      tableName: `TABLE_${index}`,
      position: { x: index * 100, y: 0 },
      columns: [{ name: 'ID', type: 'long' }],
    }));
    const document = normalizeDatabaseDocument({
      id: 'bounded-design',
      name: 'Bounded design',
      resources: [{ resourceId: resource.serviceId, resourceName: resource.serviceName }],
      nodes: tables.map((table, index) => ({
        id: `node-${index}`,
        type: 'table',
        position: table.position,
        data: {
          tableName: table.tableName,
          resourceId: resource.serviceId,
          draftTableId: table.id,
          columns: table.columns,
        },
      })),
      edges: [],
      groups: [],
    });
    const content = createLocodeDatabaseModuleTableDesignContent(
      resource,
      createSchemaBundle(resource, { draftTables: tables }),
      document,
    );
    const filesystem = createMemoryFilesystem();
    filesystem.files.set('bounded-file', { name: 'Bounded.db.json', content: { ...content } });
    const context = {
      applicationId: resource.serviceId,
      filesystem,
      persistence: createMemoryPersistence(),
    };
    return { resource, tables, document, filesystem, context };
  }

  it('caps both read phases at eight and applies out-of-order responses in document order', async () => {
    const f = fixture();
    const identityGates = f.tables.map(() => createDeferred());
    const schemaGates = f.tables.map(() => createDeferred());
    let identityActive = 0,
      identityMax = 0,
      schemaActive = 0,
      schemaMax = 0;
    const api = createApi({
      listResources: vi.fn(async () => [f.resource]),
      readDraftTableById: vi.fn(async ({ tableId }) => {
        const index = f.tables.findIndex((table) => table.id === tableId);
        identityMax = Math.max(identityMax, ++identityActive);
        await identityGates[index]!.promise;
        identityActive--;
        return { resourceId: f.resource.serviceId, draft: f.tables[index]! };
      }),
      readSingleTableSchema: vi.fn(async (_resource, { tableName }) => {
        const index = f.tables.findIndex((table) => table.tableName === tableName);
        schemaMax = Math.max(schemaMax, ++schemaActive);
        await schemaGates[index]!.promise;
        schemaActive--;
        return {
          draft: { ...f.tables[index]!, draftFingerprint: `live-${index}` },
        };
      }),
    });
    const opening = openLocodeTableDesignDocumentDraft(f.context, api, {
      docId: 'bounded-file',
      openTab: false,
    });
    await vi.waitFor(() => expect(api.readDraftTableById).toHaveBeenCalledTimes(8));
    expect(api.readSingleTableSchema).not.toHaveBeenCalled();
    [...identityGates].reverse().forEach((gate) => gate.resolve());
    await vi.waitFor(() => expect(api.readSingleTableSchema).toHaveBeenCalledTimes(8));
    [...schemaGates].reverse().forEach((gate) => gate.resolve());
    const result = await opening;
    expect(identityMax).toBe(8);
    expect(schemaMax).toBe(8);
    expect(api.readDraftTableById).toHaveBeenCalledTimes(20);
    expect(api.readSingleTableSchema).toHaveBeenCalledTimes(20);
    expect(result?.document.nodes.map((node) => node.id)).toEqual(
      f.document.nodes.map((node) => node.id),
    );
    expect(result?.schemaBundle?.draft.tables.map((table) => table.draftFingerprint)).toEqual(
      f.tables.map((_table, index) => `live-${index}`),
    );
    expect(f.filesystem.writeFile).not.toHaveBeenCalled();
    expect(f.filesystem.createFile).not.toHaveBeenCalled();
  });

  it('rejects late responses and stops scheduling members after switching workspaces', async () => {
    const f = fixture();
    const pending = createDeferred();
    let active = true;
    const api = createApi({
      listResources: vi.fn(async () => [f.resource]),
      readSingleTableSchema: vi.fn(async () => {
        await pending.promise;
        return { draft: f.tables[0]! };
      }),
    });
    const before = JSON.stringify(f.filesystem.files.get('bounded-file'));
    const opening = openLocodeTableDesignDocumentDraft(
      { ...f.context, isActive: () => active },
      api,
      { docId: 'bounded-file', openTab: false },
    );
    const rejected = expect(opening).rejects.toThrow('工作区');
    await vi.waitFor(() => expect(api.readSingleTableSchema).toHaveBeenCalledTimes(8));
    active = false;
    pending.resolve();
    await rejected;
    expect(api.readSingleTableSchema).toHaveBeenCalledTimes(8);
    expect(JSON.stringify(f.filesystem.files.get('bounded-file'))).toBe(before);
    expect(f.filesystem.writeFile).not.toHaveBeenCalled();
    expect(f.filesystem.createFile).not.toHaveBeenCalled();
  });

  it('does not retry failed members or widen reads and recovers on explicitly reopening the same design', async () => {
    const f = fixture();
    let failMember = true;
    const api = createApi({
      listResources: vi.fn(async () => [
        f.resource,
        { serviceId: `${f.resource.serviceId}-outside`, serviceName: 'Outside this design' },
      ]),
      readSingleTableSchema: vi.fn(async (_resource, { tableName }) => {
        if (failMember && tableName === 'TABLE_3') throw new Error('member detail failed');
        return { draft: f.tables.find((table) => table.tableName === tableName)! };
      }),
    });
    const result = await openLocodeTableDesignDocumentDraft(f.context, api, {
      docId: 'bounded-file',
      openTab: false,
    });
    expect(result?.scanError).toBe(
      `${f.resource.serviceName}/TABLE_3: Error: member detail failed`,
    );
    expect(
      result?.schemaBundle?.draft.tables.find((table) => table.tableName === 'TABLE_3'),
    ).toMatchObject({ id: 'draft-3', readStatus: 'incomplete' });
    expect(
      result?.schemaBundle?.draft.tables.find((table) => table.tableName === 'TABLE_2')?.readStatus,
    ).not.toBe('incomplete');
    expect(result?.schemaBundle?.metadata.tables).toEqual([]);
    expect(result?.schemaBundle?.physical.tables).toEqual([]);
    expect(result?.schemaBundle?.metadata.tableReadStatus?.TABLE_3).toBe('incomplete');
    expect(result?.schemaBundle?.physical.tableReadStatus?.TABLE_3).toBe('incomplete');
    expect(result?.schemaBundle?.metadata.readStatus).not.toBe('incomplete');
    expect(result?.schemaBundle?.physical.readStatus).not.toBe('incomplete');
    expect(api.readSingleTableSchema).toHaveBeenCalledTimes(20);
    const initialReads = [...vi.mocked(api.readSingleTableSchema).mock.calls];
    expect(initialReads).toEqual(
      f.tables.map((table) => [f.resource, { tableName: table.tableName }]),
    );
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(api.syncTables).not.toHaveBeenCalled();
    expect(api.publishTable).not.toHaveBeenCalled();
    expect(f.filesystem.writeFile).not.toHaveBeenCalled();
    expect(f.filesystem.createFile).not.toHaveBeenCalled();

    failMember = false;
    const reopened = await openLocodeTableDesignDocumentDraft(f.context, api, {
      docId: 'bounded-file',
      openTab: false,
    });
    expect(reopened?.scanError).toBeUndefined();
    expect(
      reopened?.schemaBundle?.draft.tables.find((table) => table.tableName === 'TABLE_3')
        ?.readStatus,
    ).not.toBe('incomplete');
    expect(reopened?.schemaBundle?.metadata.readStatus).not.toBe('incomplete');
    expect(reopened?.schemaBundle?.physical.readStatus).not.toBe('incomplete');
    expect(reopened?.schemaBundle?.metadata.tableReadStatus?.TABLE_3).toBe('complete');
    expect(reopened?.schemaBundle?.physical.tableReadStatus?.TABLE_3).toBe('complete');
    expect(api.readSingleTableSchema).toHaveBeenCalledTimes(40);
    expect(vi.mocked(api.readSingleTableSchema).mock.calls.slice(20)).toEqual(initialReads);
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(api.syncTables).not.toHaveBeenCalled();
    expect(api.publishTable).not.toHaveBeenCalled();
    expect(f.filesystem.writeFile).not.toHaveBeenCalled();
    expect(f.filesystem.createFile).not.toHaveBeenCalled();
  });

  it('keeps cached resource truncation after successful member reads and verifies only those names', async () => {
    const f = fixture();
    const partial = createSchemaBundle(f.resource, { draftTables: f.tables });
    partial.draft.readStatus = 'incomplete';
    partial.metadata.readStatus = 'incomplete';
    partial.physical.readStatus = 'incomplete';
    const api = createApi({
      listResources: vi.fn(async () => [f.resource]),
      scanSchemaBundle: vi.fn(async () => partial),
      readSingleTableSchema: vi.fn(async (_resource, { tableName }) => ({
        draft: f.tables.find((table) => table.tableName === tableName)!,
      })),
    });
    await enqueueLocodeDatabaseDiffScan(f.context, api, {
      resourceId: f.resource.serviceId,
      force: true,
    });
    const result = await openLocodeTableDesignDocumentDraft(f.context, api, {
      docId: 'bounded-file',
      openTab: false,
    });
    expect(result?.scanError).toBeUndefined();
    for (const source of ['draft', 'metadata', 'physical'] as const) {
      expect(result?.schemaBundle?.[source].readStatus).toBe('incomplete');
      expect(result?.schemaBundle?.[source].tableReadStatus?.TABLE_0).toBe('complete');
      expect(result?.schemaBundle?.[source].tableReadStatus?.UNREAD_TABLE).toBeUndefined();
    }
    expect(api.readSingleTableSchema).toHaveBeenCalledTimes(20);
    expect(api.scanSchemaBundle).toHaveBeenCalledTimes(1);
    expect(api.syncTables).not.toHaveBeenCalled();
    expect(api.publishTable).not.toHaveBeenCalled();
  });
});

it('acknowledges a persisted V2 after interrupted migration without rewriting either document', async () => {
  const filesystem = createMemoryFilesystem(),
    persistence = createMemoryPersistence();
  const resource = { serviceId: 'db-migration', serviceName: 'Migration' };
  const content = createLocodeDatabaseModuleTableDesignContent(
    resource,
    createSchemaBundle(resource),
  );
  filesystem.files.set('node-migration', {
    name: '迁移.db.json',
    content: content as unknown as Record<string, unknown>,
  });
  await persistence.setJSON('database-design-migrations', 'app-migration:node-migration', {
    status: 'prepared',
    before: { version: 1 },
  });
  const before = JSON.stringify(filesystem.files.get('node-migration'));
  const api = createApi({ listResources: vi.fn(async () => []) });
  const result = await openLocodeTableDesignDocumentDraft(
    { applicationId: 'app-migration', filesystem, persistence },
    api,
    { docId: 'node-migration', openTab: false },
  );
  expect(
    await persistence.getJSON('database-design-migrations', 'app-migration:node-migration'),
  ).toMatchObject({ status: 'complete', recovered: true });
  expect(result?.document.resources?.[0]?.available).toBe(false);
  expect(JSON.stringify(filesystem.files.get('node-migration'))).toBe(before);
  expect(filesystem.writeFile).not.toHaveBeenCalled();
});
