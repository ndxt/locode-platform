import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PluginFileSystemService, PluginPersistenceService } from '@shenbi/editor-plugin-api';
import { useBackgroundTaskStore } from '@shenbi/editor-ui';
import {
  createDatabaseSchemaBundle,
  createEmptyDraftDatabaseSnapshot,
  createEmptyMetadataDatabaseSnapshot,
  type ColumnDef,
  type DatabaseSchemaBundle,
  type PhysicalDatabaseSnapshot,
} from '@shenbi/editor-plugin-database-er';
import {
  createLocodeDatabaseModuleTableDesignContent,
  type LocodeDatabaseModuleTableDesignSnapshot,
  type LocodeDatabaseResourceApi,
} from './database-resources';
import {
  enqueueLocodeDatabaseDiffScan,
  getLocodeDatabaseMetadataTableSchema,
  listLocodeBoundDatabaseResourceOptions,
  listLocodeDatabaseMetadataTableOptions,
  listLocodeDatabaseResourceList,
  createLocodeDatabaseDraftTable,
  createLocodeDatabaseResourceEntry,
  openLocodeDatabaseResourceDraft,
  openLocodeTableDesignDocumentDraft,
  openLocodeTableDesignNode,
  persistLocodeDatabaseResourceTableDesign,
  persistLocodeDatabaseSchemaProjectionPositions,
  publishLocodeDatabaseDraftTable,
  readCachedLocodeDatabaseSchemaBundle,
  saveLocodeDatabaseDraftTableColumns,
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
    createFile: vi.fn(async (name, _fileType, content, _parentId, options) => {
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
      const groupId = metadataTable?.groupId ?? draftTable?.groupId;
      const layout = {
        id: tableKey(tableName),
        tableName,
        position: { ...position },
      };
      return groupId ? { ...layout, groupId } : layout;
    }),
    relations: options?.relations ?? [],
    groups: options?.groups ?? [],
  };

  return {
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
    raw: { format: 'unified' },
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

describe('database resource host helpers', () => {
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
        writeResourceTableDesign: vi.fn(async () => undefined),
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
      writeResourceTableDesign: vi.fn(async () => undefined),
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

  it('opens a tableDesign document draft by docId without a bound resource', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-doc-open-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const docResource = { serviceId: 'svc-doc-1', serviceName: '模块设计库' };
    const tableDesign = createModuleTableDesignSnapshot(
      docResource,
      createSchemaBundle(docResource, {
        metadataTables: [
          {
            id: 'meta-orders',
            tableName: 'orders',
            position: { x: 10, y: 20 },
            columns: [],
          },
        ],
      }),
    );
    const readTableDesignDocument = vi.fn(async () => tableDesign);
    const api = createApi({ readTableDesignDocument });

    const result = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'doc-module-1',
    });

    expect(readTableDesignDocument).toHaveBeenCalledWith({ docId: 'doc-module-1' });
    expect(result?.resource).toMatchObject({ serviceId: 'doc-module-1' });
    expect(result?.schemaBundleSource).toBe('module');
    expect(result?.schemaBundle?.metadata.tables[0]?.tableName).toBe('orders');
    expect(result?.document.nodes.length).toBeGreaterThan(0);
    // 本地草稿按 docId 组织（binding + AI context 文件）
    const bindings = await listLocodeDatabaseDraftBindings(persistence, 'app-doc-open-1');
    expect(bindings.some((binding) => binding.serviceId === 'doc-module-1')).toBe(true);
    expect(filesystem.files.get(result!.fileId)?.name).toBe(
      getLocodeDatabaseAiContextFileName('doc-module-1'),
    );
  });

  it('persists a docId-opened document draft back to its own docId', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-doc-save-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const docResource = { serviceId: 'svc-doc-1', serviceName: '模块设计库' };
    const tableDesign = createModuleTableDesignSnapshot(
      docResource,
      createSchemaBundle(docResource),
    );
    const writeResourceTableDesign = vi.fn(async () => undefined);
    const api = createApi({
      readTableDesignDocument: vi.fn(async () => tableDesign),
      readResourceTableDesign: vi.fn(async () => undefined),
      writeResourceTableDesign,
    });

    const opened = await openLocodeTableDesignDocumentDraft(context, api, {
      docId: 'doc-module-1',
    });
    expect(opened).toBeDefined();

    await persistLocodeDatabaseResourceTableDesign(context, api, {
      fileId: opened!.fileId,
    });

    expect(writeResourceTableDesign).toHaveBeenCalledWith(
      expect.objectContaining({
        applicationId: 'app-doc-save-1',
        resource: expect.objectContaining({ serviceId: 'doc-module-1' }),
      }),
    );
  });

  it('openTableDesignNode routes to the resource draft when the document binds a resource', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const openTab = vi.fn(async () => undefined);
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-node-1',
      topUnit: 'unit-1',
      filesystem,
      persistence,
      openTab,
    };
    const resource = {
      serviceId: 'svc-node-1',
      serviceName: '业务库',
      dbtype: 'postgresql' as const,
    };
    const tableDesign = createModuleTableDesignSnapshot(resource, createSchemaBundle(resource));
    const readTableDesignDocument = vi.fn(async () => tableDesign);
    const api = createApi({
      listResources: vi.fn(async () => [resource]),
      readTableDesignDocument,
    });

    const result = await openLocodeTableDesignNode(context, api, { docId: 'doc-node-1' });

    expect(readTableDesignDocument).toHaveBeenCalledWith({ docId: 'doc-node-1' });
    // 走资源草稿路径：快照文件 + binding 均按资源 serviceId 组织
    expect(result?.resource).toMatchObject({ serviceId: 'svc-node-1' });
    expect(result?.fileId).toBeTruthy();
    expect(openTab).toHaveBeenCalledWith(result!.fileId);
    const bindings = await listLocodeDatabaseDraftBindings(persistence, 'app-node-1');
    expect(bindings.some((binding) => binding.serviceId === 'svc-node-1')).toBe(true);
    expect(filesystem.files.get(result!.fileId)?.name).toBe(
      getLocodeDatabaseAiContextFileName('svc-node-1'),
    );
  });

  it('openTableDesignNode falls back to the document draft when no resource is bound', async () => {
    const persistence = createMemoryPersistence();
    const filesystem = createMemoryFilesystem();
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-node-2',
      topUnit: 'unit-1',
      filesystem,
      persistence,
    };
    const docResource = { serviceId: 'svc-unbound-1', serviceName: '空白设计库' };
    const tableDesign = {
      ...createModuleTableDesignSnapshot(docResource, createSchemaBundle(docResource)),
      // 无资源关联的文档 docContent.resourceId 为空
      resourceId: '',
    };
    const api = createApi({
      readTableDesignDocument: vi.fn(async () => tableDesign),
    });

    const result = await openLocodeTableDesignNode(context, api, {
      docId: 'doc-blank-1',
      openTab: false,
    });

    // 走文档草稿路径：以 docId 为定位键
    expect(api.listResources).not.toHaveBeenCalled();
    expect(result?.resource).toMatchObject({ serviceId: 'doc-blank-1' });
    expect(result?.schemaBundleSource).toBe('module');
    const bindings = await listLocodeDatabaseDraftBindings(persistence, 'app-node-2');
    expect(bindings.some((binding) => binding.serviceId === 'doc-blank-1')).toBe(true);
  });

  it('openTableDesignNode throws a descriptive error for an unknown docId', async () => {
    const context: LocodeDatabaseCommandContext = {
      applicationId: 'app-node-3',
      topUnit: 'unit-1',
    };
    const api = createApi({
      readTableDesignDocument: vi.fn(async () => undefined),
    });

    await expect(
      openLocodeTableDesignNode(context, api, { docId: 'doc-missing-1' }),
    ).rejects.toThrow(/doc-missing-1/);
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
    const api = createApi();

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
    const api = createApi();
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

    expect(reopened?.resource).toEqual(resource);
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
    const api = createApi();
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
      readResourceTableDesign: vi.fn(async () =>
        createModuleTableDesignSnapshot(resource, schemaBundle),
      ),
      writeResourceTableDesign: vi.fn(async () => undefined),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });

    expect(opened?.schemaBundleSource).toBe('module');
    expect(opened?.schemaBundle?.metadata.tables[0]?.tableName).toBe('USERS');
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(api.writeResourceTableDesign).not.toHaveBeenCalled();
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
      readResourceTableDesign: vi.fn(async () => undefined),
      writeResourceTableDesign: vi.fn(async () => undefined),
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
    expect(api.readResourceTableDesign).not.toHaveBeenCalled();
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
      readResourceTableDesign: vi.fn(async () => undefined),
      writeResourceTableDesign: vi.fn(async () => undefined),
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
      readResourceTableDesign: vi.fn(async () => tableDesignDeferred.promise),
      writeResourceTableDesign: vi.fn(async () => undefined),
    });

    const openWithTab = openLocodeDatabaseResourceDraft(context, api, { resource });
    const openWithoutTab = openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });

    await vi.waitFor(() => {
      expect(api.readResourceTableDesign).toHaveBeenCalledTimes(1);
    });

    tableDesignDeferred.resolve(createModuleTableDesignSnapshot(resource, schemaBundle));
    const [firstOpen, secondOpen] = await Promise.all([openWithTab, openWithoutTab]);

    expect(firstOpen?.fileId).toBe(secondOpen?.fileId);
    expect(firstOpen?.schemaBundleSource).toBe('module');
    expect(secondOpen?.schemaBundleSource).toBe('module');
    expect(api.scanSchemaBundle).not.toHaveBeenCalled();
    expect(api.writeResourceTableDesign).not.toHaveBeenCalled();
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
      readResourceTableDesign: vi.fn(async () => tableDesignDeferred.promise),
      scanSchemaBundle: vi.fn(async () => scanDeferred.promise),
      writeResourceTableDesign: vi.fn(async () => undefined),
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
      expect(api.readResourceTableDesign).toHaveBeenCalledTimes(1);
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
    expect(api.writeResourceTableDesign).toHaveBeenCalledTimes(1);
    expect(api.writeResourceTableDesign).toHaveBeenCalledWith(
      expect.objectContaining({
        applicationId: 'app-module-dedupe-miss-1',
        resource,
      }),
    );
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
      readResourceTableDesign: vi.fn(async () =>
        createUnifiedModuleTableDesignSnapshot(resource, schemaBundle),
      ),
      writeResourceTableDesign: vi.fn(async () => undefined),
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
    expect(api.writeResourceTableDesign).not.toHaveBeenCalled();

    await persistLocodeDatabaseResourceTableDesign(context, api, {
      fileId: opened!.fileId,
    });

    expect(api.writeResourceTableDesign).toHaveBeenCalledWith({
      applicationId: 'app-module-unified-1',
      resource,
      schemaBundle: expect.objectContaining({
        draft: expect.objectContaining({
          tables: [expect.objectContaining({ id: 'draft-users', publishStatus: 'W' })],
        }),
      }),
      document: expect.objectContaining({
        nodes: [expect.objectContaining({ id: 'table:USERS' })],
      }),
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
      readResourceTableDesign: vi.fn(async () =>
        createUnifiedModuleTableDesignSnapshot(resource, schemaBundle),
      ),
      writeResourceTableDesign: vi.fn(async () => undefined),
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
    expect(api.writeResourceTableDesign).toHaveBeenCalledWith(
      expect.objectContaining({
        applicationId: 'app-module-relation-backfill-1',
        resource,
        document: expect.objectContaining({
          edges: [
            expect.objectContaining({
              id: 'relation-warehouse-shelf',
              source: 'table:OIL_WAREHOUSE',
              target: 'table:OIL_SHELF',
            }),
          ],
        }),
      }),
    );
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
          groupId: 'group-core',
          position: { x: 80, y: 120 },
          columns: [{ name: 'ID', type: 'BIGINT' }],
        },
        {
          id: 'metadata-orders',
          tableName: 'ORDERS',
          groupId: 'group-core',
          position: { x: 360, y: 120 },
          columns: [{ name: 'ID', type: 'BIGINT' }],
        },
      ],
    });
    const api = createApi({
      readResourceTableDesign: vi.fn(async () =>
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
      writeResourceTableDesign: vi.fn(async () => undefined),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });

    expect(opened?.document.groups).toEqual([{ id: 'group-core', name: '核心表', order: 1 }]);
    expect(opened?.document.nodes.map((node) => node.id)).toEqual(['table:USERS', 'table:ORDERS']);
    expect(opened?.document.nodes.map((node) => node.data.groupId)).toEqual([
      'group-core',
      'group-core',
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
      readResourceTableDesign: vi.fn(async () =>
        createModuleTableDesignSnapshot(resource, schemaBundle),
      ),
      writeResourceTableDesign: vi.fn(async () => undefined),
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

    const writeInput = vi.mocked(api.writeResourceTableDesign!).mock.calls[0]?.[0];
    expect(writeInput).toBeDefined();
    const persistedDocument = writeInput?.document;
    expect(persistedDocument).toBeDefined();
    expect(persistedDocument!.edges).toEqual([
      expect.objectContaining({
        id: 'metadata-relation-users-orders',
        source: 'table:USERS',
        target: 'table:ORDERS',
        data: expect.objectContaining({
          relationType: '1:N',
          metadataRelationId: 'metadata-relation-users-orders',
          relationName: 'users_orders',
          relationComment: '用户订单',
          relationDetail: { id: 'user_id' },
        }),
      }),
    ]);
    expect(writeInput?.schemaBundle.metadata.relations).toEqual([
      expect.objectContaining({
        relationId: 'metadata-relation-users-orders',
        parentTableId: 'metadata-users',
        parentTableName: 'users',
        childTableId: 'metadata-orders',
        childTableName: 'orders',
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
      readResourceTableDesign: vi.fn(async () =>
        createModuleTableDesignSnapshot(resource, schemaBundle),
      ),
      writeResourceTableDesign: vi.fn(async () => undefined),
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
      readResourceTableDesign: vi.fn(async () =>
        createModuleTableDesignSnapshot(resource, schemaBundle),
      ),
      writeResourceTableDesign: vi.fn(async () => undefined),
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
      readResourceTableDesign: vi.fn(async () =>
        createModuleTableDesignSnapshot(resource, schemaBundle),
      ),
      writeResourceTableDesign: vi.fn(async () => undefined),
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
      readResourceTableDesign: vi.fn(async () =>
        createModuleTableDesignSnapshot(resource, schemaBundle),
      ),
      writeResourceTableDesign: vi.fn(async () => undefined),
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
    expect(api.writeResourceTableDesign).not.toHaveBeenCalled();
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
      readResourceTableDesign: vi.fn(async () => undefined),
      writeResourceTableDesign: vi.fn(async () => undefined),
      scanSchemaBundle: vi.fn(async () => schemaBundle),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });

    expect(opened?.schemaBundleSource).toBe('module');
    expect(api.scanSchemaBundle).toHaveBeenCalledTimes(1);
    expect(api.writeResourceTableDesign).toHaveBeenCalledWith({
      applicationId: 'app-module-empty-1',
      resource,
      schemaBundle,
      document: expect.any(Object),
    });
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
    const opened = await openLocodeDatabaseResourceDraft(context, createApi(), {
      resource,
      openTab: false,
    });
    await upsertLocodeDatabaseDraftBinding(persistence, {
      applicationId: 'app-module-error-1',
      fileId: opened!.fileId,
      contextSnapshotFileId: opened!.fileId,
      ...resource,
      updatedAt: '2026-05-20T00:00:00.000Z',
    });
    const api = createApi({
      readResourceTableDesign: vi.fn(async () => {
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
    const api = createApi({ scanSchemaBundle });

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
      scanSchemaBundle: vi.fn(async () => schemaBundle),
      writeResourceTableDesign: vi.fn(async () => undefined),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    await enqueueLocodeDatabaseDiffScan(context, api, {
      fileId: opened!.fileId,
      force: true,
    });

    expect(api.writeResourceTableDesign).toHaveBeenCalledWith({
      applicationId: 'app-diff-write-1',
      resource,
      schemaBundle,
      document: expect.any(Object),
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
      createApi(),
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
      'db',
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
    const api = createApi();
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
      writeResourceTableDesign: vi.fn(async () => undefined),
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
    expect(api.writeResourceTableDesign).toHaveBeenLastCalledWith({
      applicationId: 'app-position-1',
      resource,
      schemaBundle: expect.objectContaining({
        physical: expect.objectContaining({
          tables: [expect.objectContaining({ position: { x: 700, y: 800 } })],
        }),
        metadata: expect.objectContaining({
          tables: [expect.objectContaining({ position: { x: 300, y: 400 } })],
        }),
      }),
      document: expect.any(Object),
    });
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
      readResourceTableDesign: vi.fn(async () => undefined),
      writeResourceTableDesign: vi.fn(async () => undefined),
      scanSchemaBundle: vi.fn(async () => schemaBundle),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    vi.mocked(api.scanSchemaBundle!).mockClear();
    vi.mocked(api.readResourceTableDesign!).mockClear();
    vi.mocked(api.writeResourceTableDesign!).mockClear();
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
    expect(api.readResourceTableDesign).not.toHaveBeenCalled();
    expect(api.writeResourceTableDesign).toHaveBeenCalledWith({
      applicationId: 'app-save-position-1',
      resource,
      schemaBundle: expect.objectContaining({
        draft: expect.objectContaining({
          tables: [],
        }),
        metadata: expect.objectContaining({
          tables: [expect.objectContaining({ position: { x: 360, y: 480 } })],
        }),
        physical: expect.objectContaining({
          tables: [expect.objectContaining({ position: { x: 160, y: 240 } })],
        }),
      }),
      document: expect.objectContaining({
        nodes: [expect.objectContaining({ position: { x: 360, y: 480 } })],
      }),
    });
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
      readResourceTableDesign: vi.fn(async () => undefined),
      writeResourceTableDesign: vi.fn(async () => undefined),
      scanSchemaBundle: vi.fn(async () => schemaBundle),
    });

    const opened = await openLocodeDatabaseResourceDraft(context, api, {
      resource,
      openTab: false,
    });
    vi.mocked(api.writeResourceTableDesign!).mockClear();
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

    const writeInput = vi.mocked(api.writeResourceTableDesign!).mock.calls[0]?.[0];
    expect(writeInput).toBeDefined();
    expect(writeInput?.document).toBeDefined();
    const writtenDocument = writeInput!.document!;
    expect(writeInput!.schemaBundle.metadata.tables).toEqual([
      expect.objectContaining({ tableName: 'USERS', position: { x: 300, y: 400 } }),
    ]);
    expect(writeInput!.schemaBundle.physical.tables).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ tableName: 'INVENTORY', position: { x: 700, y: 800 } }),
      ]),
    );
    expect(writtenDocument.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          data: expect.objectContaining({ tableName: 'USERS' }),
          position: { x: 300, y: 400 },
        }),
        expect.objectContaining({
          data: expect.objectContaining({ tableName: 'INVENTORY' }),
          position: { x: 700, y: 800 },
        }),
      ]),
    );

    const tableDesignContent = createLocodeDatabaseModuleTableDesignContent(
      resource,
      writeInput!.schemaBundle,
      writtenDocument,
    ) as { graph: { tables: Array<{ tableName: string; position: { x: number; y: number } }> } };
    expect(tableDesignContent.graph.tables).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ tableName: 'USERS', position: { x: 300, y: 400 } }),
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
    const api = createApi();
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
      writeResourceTableDesign: vi.fn(async () => undefined),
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
    vi.mocked(api.writeResourceTableDesign!).mockClear();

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
    expect(api.writeResourceTableDesign).toHaveBeenCalledWith({
      applicationId: 'app-sync-single-1',
      resource,
      schemaBundle: expect.objectContaining({
        metadata: expect.objectContaining({
          tables: [
            expect.objectContaining({ tableName: 'users', position: { x: 700, y: 800 } }),
            expect.objectContaining({ tableName: 'orders' }),
          ],
        }),
        draft: expect.objectContaining({
          tables: [expect.objectContaining({ tableName: 'orders' })],
        }),
      }),
      document: expect.any(Object),
    });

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
      scanSchemaBundle: vi.fn(async () => initialBundle),
      writeResourceTableDesign: vi.fn(async () => undefined),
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
    vi.mocked(api.writeResourceTableDesign!).mockClear();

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
    expect(api.writeResourceTableDesign).toHaveBeenCalledWith({
      applicationId: 'app-create-draft-1',
      resource,
      schemaBundle: expect.objectContaining({
        draft: expect.objectContaining({
          tables: [expect.objectContaining({ tableName: 'orders', publishStatus: 'N' })],
        }),
        metadata: expect.objectContaining({
          tables: [expect.objectContaining({ tableName: 'users' })],
        }),
        physical: expect.objectContaining({
          tables: [expect.objectContaining({ tableName: 'users' })],
        }),
      }),
      document: expect.any(Object),
    });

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
      scanSchemaBundle: vi.fn(async () => initialBundle),
      writeResourceTableDesign: vi.fn(async () => undefined),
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
    vi.mocked(api.writeResourceTableDesign!).mockClear();

    const result = await saveLocodeDatabaseDraftTableColumns(context, api, {
      fileId: opened!.fileId,
      tableName: 'users',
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
    expect(api.writeResourceTableDesign).toHaveBeenCalledWith({
      applicationId: 'app-save-draft-columns-1',
      resource,
      schemaBundle: expect.objectContaining({
        draft: expect.objectContaining({
          tables: [
            expect.objectContaining({ tableName: 'users' }),
            expect.objectContaining({ tableName: 'orders' }),
          ],
        }),
      }),
      document: expect.any(Object),
    });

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
      scanSchemaBundle: vi.fn(async () => initialBundle),
      writeResourceTableDesign: vi.fn(async () => undefined),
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
    vi.mocked(api.writeResourceTableDesign!).mockClear();

    const result = await publishLocodeDatabaseDraftTable(context, api, {
      fileId: opened!.fileId,
      tableId: 'draft-users',
      tableName: 'users',
    });

    expect(api.publishTable).toHaveBeenCalledWith({
      databaseId: 'svc-publish-1',
      tableId: 'draft-users',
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

    const opened = await openLocodeDatabaseResourceDraft(context, createApi(), {
      resource,
      openTab: false,
    });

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
    await filesystem.createFile('__db_resource__svc-1', 'db', {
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
      createApi(),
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
        writeResourceTableDesign: vi.fn(async () => undefined),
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
        scannedBundle,
      );
      expect(api.writeResourceTableDesign).toHaveBeenCalledWith(
        expect.objectContaining({ applicationId, resource, schemaBundle: scannedBundle }),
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
