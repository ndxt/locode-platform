import type { PluginFileSystemService, PluginPersistenceService } from '@shenbi/editor-plugin-api';
import { useBackgroundTaskStore } from '@shenbi/editor-ui';
import {
  pickMetadataColumnBehaviorPersistenceFields,
  type ContextValueSchema,
  type ContractCommandEnumOption,
  type ContractCommandEnumResult,
} from '@shenbi/schema';
import {
  cloneDatabaseSchemaBundle,
  cloneDraftDatabaseSnapshot,
  computePhysicalDrift,
  createBlankDatabaseDocument,
  createDatabaseSchemaBundle,
  createEmptyDraftDatabaseSnapshot,
  createEmptyMetadataDatabaseSnapshot,
  createEmptyPhysicalDatabaseSnapshot,
  type DatabaseDiffScanEnqueueInput,
  type DatabaseDiffScanResult,
  type DatabaseDraftTableCreateInput,
  type DatabaseDraftTableColumnsSaveInput,
  type DatabaseMetadataRelationSaveInput,
  type DatabaseMetadataColumnBehaviorUpdateInput,
  type DatabaseResourceTableDesignPersistInput,
  type DatabaseTableDataReadInput,
  type DatabaseTableDataReadResult,
  type DatabaseTableDataCreateInput,
  type DatabaseTableDataUpdateInput,
  type DatabaseTableDataDeleteInput,
  type DatabaseTableDataSourceInput,
  type DatabaseTablePublishInput,
  type DatabaseMetadataSyncInput,
  type DatabaseSingleTableMetadataSyncInput,
  type DatabaseSchemaBundle,
  type DatabaseSchemaBundleReadInput,
  type DatabaseSchemaProjectionPositionPersistInput,
  type DatabaseResourceDraftOpenInput,
  type DatabaseResourceDraftOpenResult,
  type DatabaseERDocument,
  mapBackendDatabaseTypeToDatabaseType,
  syncDocumentWithSchemaBundle,
  type DatabaseResourceCreateInput,
  type DatabaseResourceDetail,
  type DatabaseResourceListItem,
  type DatabaseResourceListResult,
  type DatabaseTableDesignDocumentItem,
  type DatabaseTableDesignDocumentListResult,
  type DatabaseResourceSummary,
  type DatabaseResourceUpdateInput,
  type ColumnDef,
  type DraftTableSnapshot,
  type MetadataDatabaseSnapshot,
  type MetadataRelationSnapshot,
  type MetadataTableSnapshot,
  type PhysicalDatabaseSnapshot,
  type DraftDatabaseSnapshot,
  type PhysicalTableSnapshot,
} from '@shenbi/editor-plugin-database-er';
import {
  createLocodeDatabaseAiContextContent,
  createLocodeDatabaseAiTableContextContents,
  parseLocodeDatabaseModuleTableDesignContent,
  type LocodeDatabaseAiContextContent,
  type LocodeDatabaseAiTableContextContent,
  type LocodeDatabaseModuleTableDesignGraph,
  type LocodeDatabaseModuleTableDesignSnapshot,
  type LocodeDatabaseMetadataTableSchemaInput,
  type LocodeDatabaseMetadataTableOption,
  type LocodeDatabaseMetadataRelationSaveInput,
  type LocodeDatabaseSingleTableSchemaResult,
  type LocodeTableDesignDocumentSummary,
  updateLocodeDatabaseResourceWorkflow,
  type LocodeDatabaseResourceApi,
} from './database-resources';
import {
  findLocodeDatabaseDraftBindingByFileId,
  findLocodeDatabaseDraftBindingByServiceId,
  getLocodeDatabaseAiContextFileName,
  getLocodeDatabaseAiTableContextFileName,
  isLocodeDatabaseSnapshotFileName,
  listLocodeDatabaseDraftBindings,
  removeLocodeDatabaseDraftBindingByServiceId,
  upsertLocodeDatabaseDraftBinding,
  type LocodeDatabaseDraftBinding,
} from './database-draft-bindings';

// 数据库加载读侧维护文档见 README.database-resource-loading.md。
interface FileOptionLike {
  label: string;
  rawValue: string;
  remoteId?: string;
  runtimeId?: string;
  fileName?: string;
  filePath?: string;
  path?: string;
}

export interface LocodeDatabaseCommandContext {
  applicationId?: string;
  topUnit?: string;
  userCode?: string;
  filesystem?: PluginFileSystemService;
  persistence?: PluginPersistenceService;
  openTab?: (fileId: string) => Promise<void>;
}

const shallowSchemaInflightReads = new Map<
  string,
  Promise<
    | { schemaBundle: DatabaseSchemaBundle; scanError?: undefined }
    | { schemaBundle?: undefined; scanError: string }
  >
>();
const shallowSchemaSuccessReads = new Map<string, DatabaseSchemaBundle>();
const shallowSchemaFailedReads = new Map<string, string>();
const authoritativeSchemaInflightReads = new Map<string, Promise<DatabaseDiffScanResult>>();
const authoritativeSchemaSuccessReads = new Map<string, DatabaseSchemaBundle>();
const authoritativeSchemaVersions = new Map<string, number>();
const boundResourceOptionInflightReads = new Map<string, Promise<ContractCommandEnumResult>>();
const boundResourceOptionSuccessReads = new Map<string, ContractCommandEnumResult>();
const metadataTableOptionInflightReads = new Map<string, Promise<ContractCommandEnumResult>>();
const metadataTableOptionSuccessReads = new Map<string, ContractCommandEnumResult>();
const metadataTableSchemaInflightReads = new Map<string, Promise<ContextValueSchema>>();
const metadataTableSchemaSuccessReads = new Map<string, ContextValueSchema>();
const resourceDraftOpenInflightReads = new Map<string, Promise<DatabaseResourceDraftOpenResult>>();

const METADATA_TABLE_SCHEMA_CACHE_VERSION = 'metadata-behavior-v3';
const METADATA_CACHE_KEY_SEPARATOR = '\u001f';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

type DraftColumnInput = ColumnDef & { index?: number };

function normalizeDraftTableColumnsInput(columns: readonly ColumnDef[]): ColumnDef[] {
  return columns.map((column) => {
    const record = column as unknown as Record<string, unknown>;
    const name = pickColumnString(record, ['name', 'columnName', 'propertyName', 'fieldName']);
    const type = pickColumnString(record, ['type', 'fieldType', 'columnType']);
    if (!name || !type) {
      throw new Error('表结构草稿字段缺少字段名或字段类型');
    }

    const fieldType = pickColumnString(record, ['fieldType', 'type', 'columnType']) ?? type;
    const label = pickColumnString(record, ['label', 'fieldLabelName']);
    const comment = pickColumnString(record, ['comment', 'columnComment']);
    const length = pickColumnNumber(record, [
      'length',
      'maxLength',
      'columnLength',
      'column_length',
    ]);
    const scale = pickColumnNumber(record, ['scale']);
    const isPrimaryKey = pickColumnBoolean(record, ['isPrimaryKey', 'primaryKey']);
    const isForeignKey = pickColumnBoolean(record, ['isForeignKey', 'foreignKey']);
    const notNull = pickColumnBoolean(record, ['notNull', 'mandatory', 'isNotNull']);
    const autoIncrement = pickColumnBoolean(record, ['autoIncrement', 'isAutoIncrement']);
    const defaultValue = normalizeColumnDefaultValue(record.defaultValue);
    const propertyName = pickColumnString(record, ['propertyName']);
    const index = pickColumnNumber(record, ['index']);
    const raw = isRecord(record.raw) ? { ...record.raw } : undefined;

    const normalized: DraftColumnInput = {
      name,
      type,
      fieldType,
      ...(label ? { label } : {}),
      ...(comment ? { comment } : {}),
      ...(length !== undefined ? { length } : {}),
      ...(scale !== undefined ? { scale } : {}),
      ...(isPrimaryKey !== undefined ? { isPrimaryKey } : {}),
      ...(isForeignKey !== undefined ? { isForeignKey } : {}),
      ...(notNull !== undefined ? { notNull } : {}),
      ...(autoIncrement !== undefined ? { autoIncrement } : {}),
      ...(defaultValue !== undefined ? { defaultValue } : {}),
      ...(propertyName ? { propertyName } : {}),
      ...(raw ? { raw } : {}),
      ...(index !== undefined ? { index } : {}),
    };
    return normalized;
  });
}

function pickColumnString(
  record: Record<string, unknown>,
  keys: readonly string[],
): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value !== 'string') continue;
    const normalized = value.trim();
    if (normalized) return normalized;
  }
  return undefined;
}

function pickColumnNumber(
  record: Record<string, unknown>,
  keys: readonly string[],
): number | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

function pickColumnBoolean(
  record: Record<string, unknown>,
  keys: readonly string[],
): boolean | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') {
      if (value === 1) return true;
      if (value === 0) return false;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (['true', 't', 'yes', 'y', '1'].includes(normalized)) return true;
      if (['false', 'f', 'no', 'n', '0'].includes(normalized)) return false;
    }
  }
  return undefined;
}

function normalizeColumnDefaultValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'boolean') return String(value);
  return undefined;
}

function getDatabaseDiffTaskId(serviceId: string) {
  return `database-diff:${serviceId}`;
}

function getSchemaVersion(serviceId: string): number {
  return authoritativeSchemaVersions.get(serviceId) ?? 0;
}

function bumpSchemaVersion(serviceId: string): void {
  authoritativeSchemaVersions.set(serviceId, getSchemaVersion(serviceId) + 1);
}

function getAvailableDatabaseFileOptions(filesystem: PluginFileSystemService): FileOptionLike[] {
  return (filesystem.queryFileOptions?.('db') ?? []).filter(
    (item): item is FileOptionLike =>
      Boolean(item) && typeof item.label === 'string' && typeof item.rawValue === 'string',
  );
}

function resolveDatabaseWorkspaceFileId(
  filesystem: PluginFileSystemService | undefined,
  fileId: string,
): string {
  if (!filesystem) return fileId;
  // MCP file discovery returns remote document IDs; VFS reads and draft bindings use node IDs.
  // Resolve only advertised DB identities, never a name or a database service ID.
  const matches = getAvailableDatabaseFileOptions(filesystem).filter(
    (option) =>
      option.rawValue === fileId || option.remoteId === fileId || option.runtimeId === fileId,
  );
  const nodeIds = [...new Set(matches.map((option) => option.rawValue))];
  if (nodeIds.length > 1) {
    throw new Error(`数据库文档标识 ${fileId} 对应多个工作区文件，请使用明确的工作区节点 ID。`);
  }
  // Hidden context files may be absent from the picker; their persisted bindings still apply.
  return nodeIds[0] ?? fileId;
}

function requireFilesystem(context: LocodeDatabaseCommandContext): PluginFileSystemService {
  if (!context.filesystem) {
    throw new Error('当前工作区文件系统不可用');
  }
  return context.filesystem;
}

function requirePersistence(context: LocodeDatabaseCommandContext): PluginPersistenceService {
  if (!context.persistence) {
    throw new Error('当前工作区持久化服务不可用');
  }
  return context.persistence;
}

function requireApplicationId(context: LocodeDatabaseCommandContext): string {
  if (!context.applicationId) {
    throw new Error('当前应用未初始化，暂时无法创建数据库资源');
  }
  return context.applicationId;
}

function requireTopUnit(context: LocodeDatabaseCommandContext): string {
  if (!context.topUnit) {
    throw new Error('当前登录态缺少 topUnit，暂时无法创建数据库资源');
  }
  return context.topUnit;
}

function buildDisabledReason(context: LocodeDatabaseCommandContext): string | undefined {
  if (!context.applicationId) {
    return '当前应用未初始化，暂时无法创建数据库资源';
  }
  if (!context.topUnit) {
    return '当前登录态缺少 topUnit，暂时无法创建数据库资源';
  }
  if (!context.filesystem || !context.persistence) {
    return '当前工作区尚未初始化完成，请稍后再试';
  }
  return undefined;
}

function cloneCommandEnumOption(option: ContractCommandEnumOption): ContractCommandEnumOption {
  return { ...option };
}

function cloneCommandEnumResult(result: ContractCommandEnumResult): ContractCommandEnumResult {
  return {
    options: result.options.map((option) => cloneCommandEnumOption(option)),
  };
}

function getBoundResourceOptionCacheKey(applicationId: string): string {
  return applicationId;
}

function getMetadataTableOptionCacheKey(applicationId: string, resourceId?: string): string {
  return [applicationId, resourceId?.trim() || '__all__'].join(METADATA_CACHE_KEY_SEPARATOR);
}

function getMetadataTableSchemaCacheKey(
  applicationId: string,
  tableId: string,
  resourceId?: string,
): string {
  return [
    applicationId,
    resourceId?.trim() || '__all__',
    tableId,
    METADATA_TABLE_SCHEMA_CACHE_VERSION,
  ].join(METADATA_CACHE_KEY_SEPARATOR);
}

function cloneContextValueSchema(schema: ContextValueSchema): ContextValueSchema {
  return {
    ...schema,
    ...(schema.source ? { source: { ...schema.source } } : {}),
    ...(schema.properties
      ? {
          properties: Object.fromEntries(
            Object.entries(schema.properties).map(([key, value]) => [
              key,
              cloneContextValueSchema(value),
            ]),
          ),
        }
      : {}),
    ...(schema.items ? { items: cloneContextValueSchema(schema.items) } : {}),
    ...(schema.oneOf ? { oneOf: schema.oneOf.map((item) => cloneContextValueSchema(item)) } : {}),
    ...(schema.enum ? { enum: [...schema.enum] } : {}),
  };
}

function clearBoundResourceOptionCache(applicationId?: string): void {
  if (applicationId) {
    const key = getBoundResourceOptionCacheKey(applicationId);
    boundResourceOptionInflightReads.delete(key);
    boundResourceOptionSuccessReads.delete(key);
    return;
  }

  boundResourceOptionInflightReads.clear();
  boundResourceOptionSuccessReads.clear();
}

function clearMetadataTableOptionCache(options?: {
  applicationId?: string;
  resourceId?: string;
}): void {
  const applicationId = options?.applicationId?.trim();
  const resourceId = options?.resourceId?.trim();
  if (!applicationId && !resourceId) {
    metadataTableOptionInflightReads.clear();
    metadataTableOptionSuccessReads.clear();
    return;
  }

  const clearMatching = <T>(cache: Map<string, T>) => {
    for (const key of cache.keys()) {
      const [keyApplicationId, keyResourceId] = key.split(METADATA_CACHE_KEY_SEPARATOR, 2);
      if (applicationId && keyApplicationId !== applicationId) {
        continue;
      }
      if (resourceId && keyResourceId !== resourceId && keyResourceId !== '__all__') {
        continue;
      }
      cache.delete(key);
    }
  };

  clearMatching(metadataTableOptionInflightReads);
  clearMatching(metadataTableOptionSuccessReads);
  clearMatching(metadataTableSchemaInflightReads);
  clearMatching(metadataTableSchemaSuccessReads);
}

function buildDatabaseResourceOptionLabel(resource: DatabaseResourceSummary): string {
  const typeLabel = resource.dbtype?.trim();
  if (!typeLabel) {
    return resource.serviceName;
  }
  return `${resource.serviceName} (${typeLabel})`;
}

function buildMetadataTableOptionLabel(option: LocodeDatabaseMetadataTableOption): string {
  if (
    option.tableLabelName &&
    option.tableLabelName.trim() &&
    option.tableLabelName.trim() !== option.tableName
  ) {
    return `${option.tableLabelName.trim()} (${option.tableName})`;
  }
  return option.tableLabelName?.trim() || option.tableName;
}

function buildLocodeResourceDocumentRef(
  applicationId: string,
  resource: DatabaseResourceSummary,
): NonNullable<DatabaseERDocument['locodeResource']> {
  const serviceId = resource.serviceId.trim();
  return {
    applicationId,
    serviceId,
    serviceName: resource.serviceName,
  };
}

function syncDraftDocumentMetadata(
  document: DatabaseERDocument,
  applicationId: string,
  resource: DatabaseResourceSummary,
): DatabaseERDocument {
  const nextDatabaseType = mapBackendDatabaseTypeToDatabaseType(resource.dbtype);
  const locodeResource = buildLocodeResourceDocumentRef(applicationId, resource);
  if (
    document.name === resource.serviceName &&
    document.databaseType === nextDatabaseType &&
    document.locodeResource?.applicationId === locodeResource.applicationId &&
    document.locodeResource?.serviceId === locodeResource.serviceId &&
    document.locodeResource?.serviceName === locodeResource.serviceName
  ) {
    return document;
  }
  return {
    ...document,
    name: resource.serviceName,
    databaseType: nextDatabaseType,
    locodeResource,
  };
}

function buildStoredResourceSummary(binding: {
  serviceId: string;
  serviceName: string;
  dbtype?: DatabaseResourceSummary['dbtype'];
  serviceUrl?: string;
  serviceDesc?: string;
  asDefault?: string;
}): DatabaseResourceSummary {
  return {
    serviceId: binding.serviceId,
    serviceName: binding.serviceName,
    ...(binding.dbtype ? { dbtype: binding.dbtype } : {}),
    ...(binding.serviceUrl ? { serviceUrl: binding.serviceUrl } : {}),
    ...(binding.serviceDesc ? { serviceDesc: binding.serviceDesc } : {}),
    ...(binding.asDefault ? { asDefault: binding.asDefault } : {}),
  };
}

function buildDraftBinding(
  applicationId: string,
  fileId: string,
  resource: DatabaseResourceSummary,
  options?: {
    contextSnapshotFileId?: string;
    tableContextFileIds?: Record<string, string>;
  },
): LocodeDatabaseDraftBinding {
  return {
    applicationId,
    fileId,
    ...(options?.contextSnapshotFileId
      ? { contextSnapshotFileId: options.contextSnapshotFileId }
      : {}),
    ...(options?.tableContextFileIds ? { tableContextFileIds: options.tableContextFileIds } : {}),
    serviceId: resource.serviceId,
    serviceName: resource.serviceName,
    ...(resource.dbtype ? { dbtype: resource.dbtype } : {}),
    ...(resource.serviceUrl ? { serviceUrl: resource.serviceUrl } : {}),
    ...(resource.serviceDesc ? { serviceDesc: resource.serviceDesc } : {}),
    ...(resource.asDefault ? { asDefault: resource.asDefault } : {}),
    updatedAt: new Date().toISOString(),
  };
}

function mapDocumentDatabaseTypeToBackendDatabaseType(
  databaseType: DatabaseERDocument['databaseType'],
): DatabaseResourceSummary['dbtype'] | undefined {
  switch (databaseType) {
    case 'mysql':
    case 'oracle':
    case 'postgresql':
    case 'sqlserver':
      return databaseType;
    default:
      return undefined;
  }
}

function getFileOptionNameCandidates(option: FileOptionLike): string[] {
  return [option.label, option.fileName, option.filePath, option.path]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .map((value) => value.trim());
}

function getFileOptionBaseName(value: string): string {
  const normalized = value.replace(/\\/g, '/');
  const baseName = normalized.slice(normalized.lastIndexOf('/') + 1);
  return baseName.endsWith('.db.json') ? baseName.slice(0, -'.db.json'.length) : baseName;
}

function isDatabaseAiContextFileOption(option: FileOptionLike): boolean {
  return getFileOptionNameCandidates(option)
    .map((candidate) => getFileOptionBaseName(candidate))
    .some(
      (candidate) => isLocodeDatabaseSnapshotFileName(candidate) && candidate.endsWith('__context'),
    );
}

function isDatabaseAiTableContextFileOption(option: FileOptionLike, serviceId?: string): boolean {
  const prefix = serviceId ? getLocodeDatabaseAiTableContextFileName(serviceId, '') : undefined;
  return getFileOptionNameCandidates(option)
    .map((candidate) => getFileOptionBaseName(candidate))
    .some(
      (candidate) =>
        isLocodeDatabaseSnapshotFileName(candidate) &&
        candidate.includes('__table__') &&
        (!prefix || candidate.startsWith(prefix)),
    );
}

function findAiContextFileId(
  fileOptions: readonly FileOptionLike[],
  serviceId: string,
): string | undefined {
  const expectedName = getLocodeDatabaseAiContextFileName(serviceId);
  return fileOptions.find((option) =>
    getFileOptionNameCandidates(option)
      .map((candidate) => getFileOptionBaseName(candidate))
      .some((candidate) => candidate === expectedName),
  )?.rawValue;
}

function findAiTableContextFileId(
  fileOptions: readonly FileOptionLike[],
  serviceId: string,
  tableKey: string,
): string | undefined {
  const expectedName = getLocodeDatabaseAiTableContextFileName(serviceId, tableKey);
  return fileOptions.find((option) =>
    getFileOptionNameCandidates(option)
      .map((candidate) => getFileOptionBaseName(candidate))
      .some((candidate) => candidate === expectedName),
  )?.rawValue;
}

function parseAiContextContent(content: unknown): LocodeDatabaseAiContextContent | undefined {
  if (
    !isRecord(content) ||
    content.type !== 'database-er-ai-context' ||
    content.version !== 1 ||
    typeof content.resourceId !== 'string' ||
    !content.resourceId.trim() ||
    typeof content.resourceName !== 'string' ||
    !content.resourceName.trim() ||
    !Array.isArray(content.tables)
  ) {
    return undefined;
  }
  return content as unknown as LocodeDatabaseAiContextContent;
}

function parseAiTableContextContent(
  content: unknown,
): LocodeDatabaseAiTableContextContent | undefined {
  if (
    !isRecord(content) ||
    content.type !== 'database-er-ai-table-context' ||
    content.version !== 1 ||
    typeof content.resourceId !== 'string' ||
    !content.resourceId.trim() ||
    typeof content.resourceName !== 'string' ||
    !content.resourceName.trim() ||
    typeof content.tableKey !== 'string' ||
    !content.tableKey.trim() ||
    typeof content.tableName !== 'string' ||
    !content.tableName.trim() ||
    !Array.isArray(content.columns)
  ) {
    return undefined;
  }
  return content as unknown as LocodeDatabaseAiTableContextContent;
}

function buildResourceSummaryFromAiContext(
  content: LocodeDatabaseAiContextContent | LocodeDatabaseAiTableContextContent,
): DatabaseResourceSummary {
  const dbtype = content.databaseType
    ? mapDocumentDatabaseTypeToBackendDatabaseType(content.databaseType)
    : undefined;
  return {
    serviceId: content.resourceId,
    serviceName: content.resourceName,
    ...(dbtype ? { dbtype } : {}),
  };
}

function buildSchemaBundleFromSnapshots(
  resource: DatabaseResourceSummary,
  document: DatabaseERDocument,
  options?: {
    draft?: DraftDatabaseSnapshot;
    physical?: PhysicalDatabaseSnapshot;
    metadata?: MetadataDatabaseSnapshot;
    scannedAt?: string;
  },
): DatabaseSchemaBundle {
  const databaseType =
    document.databaseType ?? mapBackendDatabaseTypeToDatabaseType(resource.dbtype);
  const metadata =
    options?.metadata ??
    createEmptyMetadataDatabaseSnapshot({
      id: resource.serviceId,
      name: resource.serviceName,
      ...(databaseType ? { databaseType } : {}),
    });
  const physical =
    options?.physical ??
    createEmptyPhysicalDatabaseSnapshot({
      id: resource.serviceId,
      name: resource.serviceName,
      ...(databaseType ? { databaseType } : {}),
    });

  return createDatabaseSchemaBundle({
    ...(options?.scannedAt ? { scannedAt: options.scannedAt } : {}),
    draft:
      options?.draft ??
      createEmptyDraftDatabaseSnapshot({
        id: resource.serviceId,
        name: resource.serviceName,
        ...(databaseType ? { databaseType } : {}),
      }),
    metadata,
    physical,
    physicalDrift: computePhysicalDrift(metadata, physical),
  });
}

function buildSchemaBundleFromModuleTableDesign(
  resource: DatabaseResourceSummary,
  document: DatabaseERDocument,
  tableDesign: LocodeDatabaseModuleTableDesignSnapshot,
): DatabaseSchemaBundle {
  const schemaBundle = buildSchemaBundleFromSnapshots(resource, document, {
    draft: tableDesign.draft,
    physical: tableDesign.physical,
    metadata: tableDesign.metadata,
    scannedAt: tableDesign.scannedAt,
  });
  cacheSchemaBundle(resource, schemaBundle);
  return schemaBundle;
}

function selectModuleTableDesignGraph(
  tableDesign: LocodeDatabaseModuleTableDesignSnapshot,
): LocodeDatabaseModuleTableDesignGraph {
  return tableDesign.graph;
}

function buildDocumentFromModuleTableDesign(
  document: DatabaseERDocument,
  schemaBundle: DatabaseSchemaBundle,
  tableDesign: LocodeDatabaseModuleTableDesignSnapshot,
): DatabaseERDocument {
  const graph = selectModuleTableDesignGraph(tableDesign);
  const useGraphNodeIds = true;
  const syncedDocument = syncDocumentWithSchemaBundle(
    {
      ...document,
      nodes: [],
      edges: [],
      groups: graph.groups.map((group) => ({ ...group })),
    },
    schemaBundle,
  );
  const layoutById = new Map(graph.tables.map((table) => [table.id, table]));
  const layoutByName = new Map(
    graph.tables.map((table) => [normalizeTableLookupName(table.tableName), table]),
  );
  const nodes = syncedDocument.nodes.map((node) => {
    const layout =
      layoutById.get(node.id) ?? layoutByName.get(normalizeTableLookupName(node.data.tableName));
    const data = { ...node.data };
    if (layout?.groupId) {
      data.groupId = layout.groupId;
    } else {
      delete data.groupId;
    }
    return {
      ...node,
      ...(useGraphNodeIds && layout ? { id: layout.id } : {}),
      ...(layout ? { position: { ...layout.position } } : {}),
      data,
    };
  });
  const validNodeIds = new Set(nodes.map((node) => node.id));
  const edges = graph.relations.reduce<DatabaseERDocument['edges']>((result, relation, index) => {
    if (!validNodeIds.has(relation.source) || !validNodeIds.has(relation.target)) {
      return result;
    }
    result.push({
      id: relation.id || `relation_${index + 1}`,
      type: 'relation',
      source: relation.source,
      target: relation.target,
      ...(relation.sourceHandle ? { sourceHandle: relation.sourceHandle } : {}),
      ...(relation.targetHandle ? { targetHandle: relation.targetHandle } : {}),
      data: {
        ...(relation.relationType ? { relationType: relation.relationType } : {}),
        ...(relation.metadataRelationId ? { metadataRelationId: relation.metadataRelationId } : {}),
        ...(relation.relationName ? { relationName: relation.relationName } : {}),
        ...(relation.relationComment ? { relationComment: relation.relationComment } : {}),
        ...(relation.relationDetail ? { relationDetail: { ...relation.relationDetail } } : {}),
      },
    });
    return result;
  }, []);

  return {
    ...syncedDocument,
    nodes,
    edges,
    groups: graph.groups.map((group) => ({ ...group })),
  };
}

function cacheSchemaBundle(resource: DatabaseResourceSummary, schemaBundle: DatabaseSchemaBundle) {
  authoritativeSchemaSuccessReads.set(resource.serviceId, cloneDatabaseSchemaBundle(schemaBundle));
  shallowSchemaSuccessReads.set(resource.serviceId, cloneDatabaseSchemaBundle(schemaBundle));
  shallowSchemaFailedReads.delete(resource.serviceId);
}

function normalizeTableLookupName(value: string): string {
  return value.trim().toUpperCase();
}

function isSamePosition(
  first: { x: number; y: number } | undefined,
  second: { x: number; y: number } | undefined,
): boolean {
  return Boolean(first && second && first.x === second.x && first.y === second.y);
}

function isValidProjectionPosition(value: unknown): value is { x: number; y: number } {
  return (
    isRecord(value) &&
    typeof value.x === 'number' &&
    Number.isFinite(value.x) &&
    typeof value.y === 'number' &&
    Number.isFinite(value.y)
  );
}

function normalizeProjectionPositionPersistItems(
  positions: DatabaseSchemaProjectionPositionPersistInput['positions'] | undefined,
): DatabaseSchemaProjectionPositionPersistInput['positions'] {
  return (Array.isArray(positions) ? positions : [])
    .filter(
      (item) =>
        typeof item.tableName === 'string' &&
        item.tableName.trim() &&
        (item.source === 'metadata' || item.source === 'physical') &&
        isValidProjectionPosition(item.position),
    )
    .map((item) => ({
      tableName: item.tableName,
      source: item.source,
      position: { x: item.position.x, y: item.position.y },
    }));
}

function applyDocumentLayoutToSchemaBundle(
  schemaBundle: DatabaseSchemaBundle,
  document: DatabaseERDocument,
): DatabaseSchemaBundle {
  const bundle = cloneDatabaseSchemaBundle(schemaBundle);
  const documentNodeByTableName = new Map(
    document.nodes.map((node) => [normalizeTableLookupName(node.data.tableName), node]),
  );
  const metadataTableNames = new Set(
    bundle.metadata.tables.map((table) => normalizeTableLookupName(table.tableName)),
  );

  const metadata = {
    ...bundle.metadata,
    tables: bundle.metadata.tables.map((table) => {
      const documentNode = documentNodeByTableName.get(normalizeTableLookupName(table.tableName));
      if (!documentNode) {
        return table;
      }
      const groupId = documentNode.data.groupId ?? table.groupId;
      const hasGroupChange = groupId !== table.groupId;
      if (!hasGroupChange && isSamePosition(table.position, documentNode.position)) {
        return table;
      }
      const nextTable = {
        ...table,
        position: { ...documentNode.position },
      };
      if (groupId) {
        return {
          ...nextTable,
          groupId,
        };
      }
      const tableWithoutGroup = { ...nextTable };
      delete tableWithoutGroup.groupId;
      return tableWithoutGroup;
    }),
  };

  const physical = {
    ...bundle.physical,
    tables: bundle.physical.tables.map((table) => {
      const tableName = normalizeTableLookupName(table.tableName);
      if (metadataTableNames.has(tableName)) {
        return table;
      }
      const documentNode = documentNodeByTableName.get(tableName);
      if (!documentNode || isSamePosition(table.position, documentNode.position)) {
        return table;
      }
      return {
        ...table,
        position: { ...documentNode.position },
      };
    }),
  };

  return createDatabaseSchemaBundle({
    scannedAt: bundle.scannedAt,
    draft:
      bundle.draft.tables.length > 0
        ? cloneDraftDatabaseSnapshot({
            ...bundle.draft,
            tables: bundle.draft.tables.map((table) => {
              const documentNode = documentNodeByTableName.get(
                normalizeTableLookupName(table.tableName),
              );
              if (!documentNode) {
                return table;
              }
              return {
                ...table,
                ...(documentNode.data.groupId ? { groupId: documentNode.data.groupId } : {}),
                position: { ...documentNode.position },
              };
            }),
          })
        : cloneDraftDatabaseSnapshot(bundle.draft),
    metadata,
    physical,
    physicalDrift: computePhysicalDrift(metadata, physical),
  });
}

function applyProjectionPositionsToSchemaBundle(
  schemaBundle: DatabaseSchemaBundle,
  positions: DatabaseSchemaProjectionPositionPersistInput['positions'],
): DatabaseSchemaBundle | undefined {
  if (positions.length === 0) {
    return undefined;
  }

  const nextSchemaBundle = cloneDatabaseSchemaBundle(schemaBundle);
  let hasChanges = false;
  for (const item of positions) {
    const targetTables =
      item.source === 'metadata'
        ? nextSchemaBundle.metadata.tables
        : nextSchemaBundle.physical.tables;
    const table = targetTables.find(
      (candidate) =>
        normalizeTableLookupName(candidate.tableName) === normalizeTableLookupName(item.tableName),
    );
    if (table && !isSamePosition(table.position, item.position)) {
      table.position = { ...item.position };
      hasChanges = true;
    }
  }

  if (!hasChanges) {
    return undefined;
  }

  return createDatabaseSchemaBundle({
    scannedAt: nextSchemaBundle.scannedAt,
    draft: nextSchemaBundle.draft,
    metadata: nextSchemaBundle.metadata,
    physical: nextSchemaBundle.physical,
    physicalDrift: computePhysicalDrift(nextSchemaBundle.metadata, nextSchemaBundle.physical),
  });
}

function applyProjectionPositionsToDocument(
  document: DatabaseERDocument,
  positions: DatabaseSchemaProjectionPositionPersistInput['positions'],
): DatabaseERDocument {
  if (positions.length === 0) {
    return document;
  }

  const metadataPositionByTableName = new Map<string, { x: number; y: number }>();
  const physicalPositionByTableName = new Map<string, { x: number; y: number }>();
  for (const item of positions) {
    const key = normalizeTableLookupName(item.tableName);
    if (item.source === 'metadata') {
      metadataPositionByTableName.set(key, item.position);
    } else {
      physicalPositionByTableName.set(key, item.position);
    }
  }

  let hasChanges = false;
  const nodes = document.nodes.map((node) => {
    const key = normalizeTableLookupName(node.data.tableName);
    const position = metadataPositionByTableName.get(key) ?? physicalPositionByTableName.get(key);
    if (!position || isSamePosition(node.position, position)) {
      return node;
    }
    hasChanges = true;
    return {
      ...node,
      position: { ...position },
    };
  });

  return hasChanges ? { ...document, nodes } : document;
}

async function writeOrCreateSnapshotFile(
  filesystem: PluginFileSystemService,
  fileId: string | undefined,
  fileName: string,
  content: LocodeDatabaseAiContextContent | LocodeDatabaseAiTableContextContent,
): Promise<string> {
  const createSnapshotFile = (requestedFileId: string) =>
    filesystem.createFile(
      fileName,
      'db',
      content as unknown as Record<string, unknown>,
      undefined,
      { id: requestedFileId, suppressFileTreeRefresh: true },
    );

  if (fileId) {
    try {
      return await createSnapshotFile(fileId);
    } catch {
      try {
        await filesystem.writeFile(fileId, content as unknown as Record<string, unknown>);
        return fileId;
      } catch {
        // fall through and recreate the hidden context if the stored id is stale
      }
    }
  }
  try {
    return await createSnapshotFile(fileName);
  } catch (error) {
    try {
      await filesystem.writeFile(fileName, content as unknown as Record<string, unknown>);
      return fileName;
    } catch {
      throw error;
    }
  }
}

async function fileExists(filesystem: PluginFileSystemService, fileId: string): Promise<boolean> {
  try {
    await filesystem.readFile(fileId);
    return true;
  } catch {
    return false;
  }
}

async function deleteLocalDatabaseAiContextFiles(
  filesystem: PluginFileSystemService | undefined,
  binding: LocodeDatabaseDraftBinding | undefined,
  resourceId: string,
): Promise<void> {
  if (!filesystem?.deleteFile) {
    return;
  }

  const fileIds = new Set<string>();
  if (binding?.fileId) {
    fileIds.add(binding.fileId);
  }
  if (binding?.contextSnapshotFileId) {
    fileIds.add(binding.contextSnapshotFileId);
  }
  fileIds.add(getLocodeDatabaseAiContextFileName(resourceId));
  Object.values(binding?.tableContextFileIds ?? {}).forEach((fileId) => fileIds.add(fileId));

  const fileOptions = getAvailableDatabaseFileOptions(filesystem);
  const contextFileId = findAiContextFileId(fileOptions, resourceId);
  if (contextFileId) {
    fileIds.add(contextFileId);
  }
  fileOptions
    .filter((option) => isDatabaseAiTableContextFileOption(option, resourceId))
    .forEach((option) => fileIds.add(option.rawValue));

  await Promise.all(
    Array.from(fileIds).map((fileId) =>
      filesystem.deleteFile(fileId, { suppressFileTreeRefresh: true }).catch(() => undefined),
    ),
  );
}

async function cleanupUnboundDatabaseDraftArtifacts(
  context: Pick<LocodeDatabaseCommandContext, 'applicationId' | 'filesystem' | 'persistence'>,
  resources: readonly DatabaseResourceSummary[],
  options?: {
    /** 按文档打开的画布以 docId 为草稿定位键，这些 binding 不属于绑定资源，不能当孤儿清理 */
    preserveServiceIds?: ReadonlySet<string>;
  },
): Promise<LocodeDatabaseDraftBinding[]> {
  if (!context.applicationId || !context.persistence) {
    return [];
  }

  const bindings = await listLocodeDatabaseDraftBindings(
    context.persistence,
    context.applicationId,
  );
  const boundServiceIds = new Set(resources.map((resource) => resource.serviceId));
  const activeBindings: LocodeDatabaseDraftBinding[] = [];

  for (const binding of bindings) {
    if (
      boundServiceIds.has(binding.serviceId) ||
      options?.preserveServiceIds?.has(binding.serviceId)
    ) {
      activeBindings.push(binding);
      continue;
    }
    await deleteLocalDatabaseAiContextFiles(context.filesystem, binding, binding.serviceId);
    await removeLocodeDatabaseDraftBindingByServiceId(
      context.persistence,
      context.applicationId,
      binding.serviceId,
    );
  }

  return activeBindings;
}

async function removeLocalDatabaseDraftBinding(
  context: Pick<LocodeDatabaseCommandContext, 'applicationId' | 'filesystem' | 'persistence'>,
  binding: LocodeDatabaseDraftBinding,
): Promise<void> {
  if (!context.applicationId || !context.persistence) {
    return;
  }
  await deleteLocalDatabaseAiContextFiles(context.filesystem, binding, binding.serviceId);
  await removeLocodeDatabaseDraftBindingByServiceId(
    context.persistence,
    context.applicationId,
    binding.serviceId,
  );
}

function createResourceBlankDocument(
  applicationId: string,
  resource: DatabaseResourceSummary,
): DatabaseERDocument {
  return syncDraftDocumentMetadata(
    createBlankDatabaseDocument(
      resource.serviceName,
      mapBackendDatabaseTypeToDatabaseType(resource.dbtype),
    ),
    applicationId,
    resource,
  );
}

function buildResourceDocumentFromSchemaBundle(
  applicationId: string,
  resource: DatabaseResourceSummary,
  schemaBundle: DatabaseSchemaBundle,
  baseDocument?: DatabaseERDocument,
): DatabaseERDocument {
  return syncDraftDocumentMetadata(
    syncDocumentWithSchemaBundle(
      baseDocument ?? createResourceBlankDocument(applicationId, resource),
      schemaBundle,
    ),
    applicationId,
    resource,
  );
}

async function writeSchemaBundleContext(
  context: LocodeDatabaseCommandContext,
  resource: DatabaseResourceSummary,
  schemaBundle: DatabaseSchemaBundle,
): Promise<DatabaseSchemaBundle> {
  const applicationId = requireApplicationId(context);
  const filesystem = requireFilesystem(context);
  const persistence = requirePersistence(context);
  const binding = await findLocodeDatabaseDraftBindingByServiceId(
    persistence,
    applicationId,
    resource.serviceId,
  );
  const fileOptions = getAvailableDatabaseFileOptions(filesystem);
  const existingFileIds = new Set(fileOptions.map((option) => option.rawValue));
  const contextFileIdByName = findAiContextFileId(fileOptions, resource.serviceId);
  const existingContextFileId =
    binding?.contextSnapshotFileId && existingFileIds.has(binding.contextSnapshotFileId)
      ? binding.contextSnapshotFileId
      : (contextFileIdByName ?? binding?.contextSnapshotFileId);
  const persistedBundle = cloneDatabaseSchemaBundle(schemaBundle);
  const tableContexts = createLocodeDatabaseAiTableContextContents(resource, persistedBundle);
  const staleTableFileIds = new Set<string>();
  Object.values(binding?.tableContextFileIds ?? {}).forEach((fileId) => {
    staleTableFileIds.add(fileId);
  });
  fileOptions
    .filter((option) => isDatabaseAiTableContextFileOption(option, resource.serviceId))
    .forEach((option) => staleTableFileIds.add(option.rawValue));

  const tableContextFileIds: Record<string, string> = {};
  const tableContextReferences: Record<string, { fileId: string; fileName: string }> = {};
  for (const tableContext of tableContexts) {
    const boundTableContextFileId = binding?.tableContextFileIds?.[tableContext.tableKey];
    const tableContextFileName = getLocodeDatabaseAiTableContextFileName(
      resource.serviceId,
      tableContext.tableKey,
    );
    const tableContextFileIdByName = findAiTableContextFileId(
      fileOptions,
      resource.serviceId,
      tableContext.tableKey,
    );
    const existingTableFileId =
      boundTableContextFileId && existingFileIds.has(boundTableContextFileId)
        ? boundTableContextFileId
        : (tableContextFileIdByName ?? boundTableContextFileId);
    const tableContextFileId = await writeOrCreateSnapshotFile(
      filesystem,
      existingTableFileId,
      tableContextFileName,
      tableContext,
    );
    tableContextFileIds[tableContext.tableKey] = tableContextFileId;
    tableContextReferences[tableContext.tableKey] = {
      fileId: tableContextFileId,
      fileName: tableContextFileName,
    };
    staleTableFileIds.delete(tableContextFileId);
  }

  if (filesystem.deleteFile) {
    await Promise.all(
      Array.from(staleTableFileIds).map((fileId) =>
        filesystem.deleteFile!(fileId, { suppressFileTreeRefresh: true }).catch(() => undefined),
      ),
    );
  }

  const contextSnapshotFileId = await writeOrCreateSnapshotFile(
    filesystem,
    existingContextFileId,
    getLocodeDatabaseAiContextFileName(resource.serviceId),
    createLocodeDatabaseAiContextContent(resource, persistedBundle, tableContextReferences),
  );

  await upsertLocodeDatabaseDraftBinding(
    persistence,
    buildDraftBinding(applicationId, contextSnapshotFileId, resource, {
      contextSnapshotFileId,
      tableContextFileIds,
    }),
  );

  cacheSchemaBundle(resource, persistedBundle);
  return persistedBundle;
}

async function writeSchemaBundlePersistence(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  resource: DatabaseResourceSummary,
  schemaBundle: DatabaseSchemaBundle,
  options?: {
    document?: DatabaseERDocument;
  },
): Promise<DatabaseSchemaBundle> {
  const applicationId = requireApplicationId(context);
  const document =
    options?.document ??
    buildResourceDocumentFromSchemaBundle(applicationId, resource, schemaBundle);
  await api.writeResourceTableDesign?.({
    applicationId,
    resource,
    schemaBundle,
    document,
  });
  return await writeSchemaBundleContext(context, resource, schemaBundle);
}

async function readSchemaBundleFromModuleTableDesign(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  resource: DatabaseResourceSummary,
): Promise<{ schemaBundle: DatabaseSchemaBundle; document: DatabaseERDocument } | undefined> {
  if (!context.applicationId || !api.readResourceTableDesign) {
    return undefined;
  }
  const tableDesign = await api.readResourceTableDesign({
    applicationId: context.applicationId,
    resource,
  });
  if (!tableDesign) {
    return undefined;
  }
  let document = createResourceBlankDocument(context.applicationId, resource);
  let schemaBundle = buildSchemaBundleFromModuleTableDesign(resource, document, tableDesign);
  document = buildDocumentFromModuleTableDesign(document, schemaBundle, tableDesign);
  schemaBundle = buildSchemaBundleFromModuleTableDesign(resource, document, tableDesign);
  const backfilled = await backfillMetadataRelationsFromBackend(
    context,
    api,
    resource,
    schemaBundle,
    document,
  );
  if (backfilled) {
    schemaBundle = backfilled.schemaBundle;
    document = backfilled.document;
  }
  return {
    schemaBundle: await writeSchemaBundleContext(context, resource, schemaBundle),
    document,
  };
}

function getScanErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return '物理表读取失败，可稍后重试';
}

function clearPhysicalSchemaCache(serviceId: string | undefined) {
  if (!serviceId) {
    return;
  }
  shallowSchemaInflightReads.delete(serviceId);
  shallowSchemaSuccessReads.delete(serviceId);
  shallowSchemaFailedReads.delete(serviceId);
  authoritativeSchemaInflightReads.delete(serviceId);
  authoritativeSchemaSuccessReads.delete(serviceId);
  bumpSchemaVersion(serviceId);
  useBackgroundTaskStore.getState().removeTask(getDatabaseDiffTaskId(serviceId));
}

function readCachedSchemaBundle(
  resource: DatabaseResourceSummary,
): DatabaseSchemaBundle | undefined {
  const serviceId = resource.serviceId;
  if (!serviceId) {
    return undefined;
  }
  const cachedBundle =
    authoritativeSchemaSuccessReads.get(serviceId) ?? shallowSchemaSuccessReads.get(serviceId);
  return cachedBundle ? cloneDatabaseSchemaBundle(cachedBundle) : undefined;
}

function cloneProjectionPosition(position: { x: number; y: number }): { x: number; y: number } {
  return {
    x: position.x,
    y: position.y,
  };
}

function findSnapshotTableByName<T extends { tableName: string }>(
  tables: T[],
  tableName: string,
): T | undefined {
  const normalizedName = normalizeTableLookupName(tableName);
  return tables.find((table) => normalizeTableLookupName(table.tableName) === normalizedName);
}

function findSnapshotTableById<T extends { id: string; tableName: string }>(
  tables: T[],
  tableId: string,
): T | undefined {
  const normalizedId = tableId.trim();
  return tables.find((table) => table.id === normalizedId);
}

function replaceSnapshotTable<T extends { tableName: string }>(
  tables: T[],
  tableName: string,
  table: T | undefined,
  cloneTable: (table: T, existing?: T) => T,
): T[] {
  const targetNames = new Set([normalizeTableLookupName(tableName)]);
  if (table) {
    targetNames.add(normalizeTableLookupName(table.tableName));
  }

  let inserted = false;
  const nextTables: T[] = [];
  for (const currentTable of tables) {
    if (!targetNames.has(normalizeTableLookupName(currentTable.tableName))) {
      nextTables.push(currentTable);
      continue;
    }
    if (table && !inserted) {
      nextTables.push(cloneTable(table, currentTable));
      inserted = true;
    }
  }

  if (table && !inserted) {
    nextTables.push(cloneTable(table));
  }

  return nextTables;
}

function clonePhysicalTableForMerge(
  table: PhysicalTableSnapshot,
  existing: PhysicalTableSnapshot | undefined,
  preferredPosition?: { x: number; y: number },
): PhysicalTableSnapshot {
  return {
    ...table,
    position: cloneProjectionPosition(preferredPosition ?? existing?.position ?? table.position),
    columns: table.columns.map((column) => ({ ...column })),
  };
}

function cloneMetadataTableForMerge(
  table: MetadataTableSnapshot,
  existing: MetadataTableSnapshot | undefined,
  options?: {
    preferredPosition?: { x: number; y: number };
    fallbackPosition?: { x: number; y: number };
    fallbackGroupId?: string;
  },
): MetadataTableSnapshot {
  const groupId = existing?.groupId ?? table.groupId ?? options?.fallbackGroupId;
  const nextTable: MetadataTableSnapshot = {
    ...table,
    position: cloneProjectionPosition(
      options?.preferredPosition ??
        existing?.position ??
        options?.fallbackPosition ??
        table.position,
    ),
    columns: table.columns.map((column) => ({ ...column })),
  };
  return groupId ? { ...nextTable, groupId } : nextTable;
}

function cloneDraftTableForMerge(
  table: DraftTableSnapshot,
  existing: DraftTableSnapshot | undefined,
  options?: {
    fallbackPosition?: { x: number; y: number };
    fallbackGroupId?: string;
  },
): DraftTableSnapshot {
  const groupId = existing?.groupId ?? table.groupId ?? options?.fallbackGroupId;
  const nextTable: DraftTableSnapshot = {
    ...table,
    position: cloneProjectionPosition(
      existing?.position ?? options?.fallbackPosition ?? table.position,
    ),
    columns: table.columns.map((column) => ({ ...column })),
  };
  return groupId ? { ...nextTable, groupId } : nextTable;
}

function applySingleTableSchemaToBundle(
  resource: DatabaseResourceSummary,
  schemaBundle: DatabaseSchemaBundle,
  tableName: string,
  tableSchema: LocodeDatabaseSingleTableSchemaResult,
  preferredPosition?: { x: number; y: number },
): DatabaseSchemaBundle {
  const bundle = cloneDatabaseSchemaBundle(schemaBundle);
  const existingPhysicalTable = findSnapshotTableByName(bundle.physical.tables, tableName);
  const existingMetadataTable = findSnapshotTableByName(bundle.metadata.tables, tableName);
  const existingDraftTable = findSnapshotTableByName(bundle.draft.tables, tableName);
  const fallbackPosition =
    preferredPosition ??
    existingMetadataTable?.position ??
    existingPhysicalTable?.position ??
    existingDraftTable?.position;
  const fallbackGroupId = existingMetadataTable?.groupId ?? existingDraftTable?.groupId;

  const physical: PhysicalDatabaseSnapshot = {
    ...bundle.physical,
    id: bundle.physical.id || resource.serviceId,
    name: bundle.physical.name || resource.serviceName,
    tables: replaceSnapshotTable(
      bundle.physical.tables,
      tableName,
      tableSchema.physical,
      (table, existing) => clonePhysicalTableForMerge(table, existing, existing?.position),
    ),
  };

  const metadata: MetadataDatabaseSnapshot = {
    ...bundle.metadata,
    id: bundle.metadata.id || resource.serviceId,
    name: bundle.metadata.name || resource.serviceName,
    tables: replaceSnapshotTable(
      bundle.metadata.tables,
      tableName,
      tableSchema.metadata,
      (table, existing) =>
        cloneMetadataTableForMerge(table, existing, {
          ...(preferredPosition ? { preferredPosition } : {}),
          ...(fallbackPosition ? { fallbackPosition } : {}),
          ...(fallbackGroupId ? { fallbackGroupId } : {}),
        }),
    ),
  };

  const draft: DraftDatabaseSnapshot = {
    ...bundle.draft,
    id: bundle.draft.id || resource.serviceId,
    name: bundle.draft.name || resource.serviceName,
    tables: replaceSnapshotTable(
      bundle.draft.tables,
      tableName,
      tableSchema.draft,
      (table, existing) => {
        const metadataTable = findSnapshotTableByName(metadata.tables, table.tableName);
        return cloneDraftTableForMerge(table, existing, {
          ...(metadataTable?.position
            ? { fallbackPosition: metadataTable.position }
            : fallbackPosition
              ? { fallbackPosition }
              : {}),
          ...(fallbackGroupId ? { fallbackGroupId } : {}),
        });
      },
    ),
  };

  return createDatabaseSchemaBundle({
    scannedAt: new Date().toISOString(),
    draft,
    metadata,
    physical,
    physicalDrift: computePhysicalDrift(metadata, physical),
  });
}

function applyDraftTableToSchemaBundle(
  resource: DatabaseResourceSummary,
  schemaBundle: DatabaseSchemaBundle,
  tableName: string,
  draftTable: DraftTableSnapshot,
): DatabaseSchemaBundle {
  const bundle = cloneDatabaseSchemaBundle(schemaBundle);
  const existingPhysicalTable = findSnapshotTableByName(bundle.physical.tables, tableName);
  const existingMetadataTable = findSnapshotTableByName(bundle.metadata.tables, tableName);
  const existingDraftTable = findSnapshotTableByName(bundle.draft.tables, tableName);
  const fallbackPosition =
    existingDraftTable?.position ??
    existingMetadataTable?.position ??
    existingPhysicalTable?.position ??
    draftTable.position;
  const fallbackGroupId = existingDraftTable?.groupId ?? existingMetadataTable?.groupId;
  const draft: DraftDatabaseSnapshot = {
    ...bundle.draft,
    id: bundle.draft.id || resource.serviceId,
    name: bundle.draft.name || resource.serviceName,
    tables: replaceSnapshotTable(bundle.draft.tables, tableName, draftTable, (table, existing) =>
      cloneDraftTableForMerge(table, existing, {
        ...(fallbackPosition ? { fallbackPosition } : {}),
        ...(fallbackGroupId ? { fallbackGroupId } : {}),
      }),
    ),
  };

  return createDatabaseSchemaBundle({
    scannedAt: new Date().toISOString(),
    draft,
    metadata: bundle.metadata,
    physical: bundle.physical,
    physicalDrift: computePhysicalDrift(bundle.metadata, bundle.physical),
  });
}

function findSingleTableSchemaResult(
  tables: Array<LocodeDatabaseSingleTableSchemaResult & { tableName: string }>,
  tableName: string,
): LocodeDatabaseSingleTableSchemaResult | undefined {
  const normalizedName = normalizeTableLookupName(tableName);
  const table = tables.find((item) => normalizeTableLookupName(item.tableName) === normalizedName);
  if (!table || (!table.physical && !table.metadata && !table.draft)) {
    return undefined;
  }
  return {
    ...(table.physical ? { physical: table.physical } : {}),
    ...(table.metadata ? { metadata: table.metadata } : {}),
    ...(table.draft ? { draft: table.draft } : {}),
  };
}

function applySingleTablePositionToDocument(
  document: DatabaseERDocument,
  tableName: string,
  position: { x: number; y: number } | undefined,
): DatabaseERDocument {
  if (!position) {
    return document;
  }

  let hasChanges = false;
  const nodes = document.nodes.map((node) => {
    if (
      !isSamePosition(node.position, position) &&
      normalizeTableLookupName(node.data.tableName) === normalizeTableLookupName(tableName)
    ) {
      hasChanges = true;
      return {
        ...node,
        position: cloneProjectionPosition(position),
      };
    }
    return node;
  });

  return hasChanges ? { ...document, nodes } : document;
}

async function ensureLocodeDatabaseResourceDraft(
  context: LocodeDatabaseCommandContext,
  resource: DatabaseResourceSummary,
  content?: LocodeDatabaseAiContextContent,
): Promise<{ fileId: string; document: DatabaseERDocument }> {
  const applicationId = requireApplicationId(context);
  const filesystem = requireFilesystem(context);
  const persistence = requirePersistence(context);
  const fileOptions = getAvailableDatabaseFileOptions(filesystem);
  const existingFileIds = new Set(fileOptions.map((item) => item.rawValue));
  const binding = await findLocodeDatabaseDraftBindingByServiceId(
    persistence,
    applicationId,
    resource.serviceId,
  );
  const contextFileIdByName = findAiContextFileId(fileOptions, resource.serviceId);

  let fileId = binding?.contextSnapshotFileId ?? undefined;
  if (fileId && !existingFileIds.has(fileId) && contextFileIdByName) {
    fileId = contextFileIdByName;
  }
  if (!fileId && contextFileIdByName && binding?.fileId === contextFileIdByName) {
    fileId = binding && existingFileIds.has(binding.fileId) ? binding.fileId : undefined;
  }
  if (!fileId) {
    fileId = contextFileIdByName;
  }
  if (fileId && !(await fileExists(filesystem, fileId))) {
    fileId = undefined;
  }

  const existingAiContextContent =
    !content && fileId
      ? await filesystem
          .readFile(fileId)
          .then(parseAiContextContent)
          .catch(() => undefined)
      : undefined;
  const aiContextContent =
    content ??
    existingAiContextContent ??
    createLocodeDatabaseAiContextContent(
      resource,
      buildSchemaBundleFromSnapshots(
        resource,
        createResourceBlankDocument(applicationId, resource),
      ),
    );

  const contextFileName = getLocodeDatabaseAiContextFileName(resource.serviceId);
  if (fileId && existingFileIds.has(fileId)) {
    try {
      await filesystem.writeFile(fileId, aiContextContent as unknown as Record<string, unknown>);
    } catch {
      fileId = await writeOrCreateSnapshotFile(
        filesystem,
        fileId,
        contextFileName,
        aiContextContent,
      );
    }
  } else {
    fileId = await writeOrCreateSnapshotFile(filesystem, fileId, contextFileName, aiContextContent);
  }

  await upsertLocodeDatabaseDraftBinding(
    persistence,
    buildDraftBinding(applicationId, fileId, resource, {
      contextSnapshotFileId: fileId,
      ...(binding?.tableContextFileIds ? { tableContextFileIds: binding.tableContextFileIds } : {}),
    }),
  );

  return {
    fileId,
    document: createResourceBlankDocument(applicationId, resource),
  };
}

async function resolveResourceForDraft(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceDraftOpenInput,
): Promise<DatabaseResourceSummary | undefined> {
  if (input.resource) {
    return input.resource;
  }

  if (!input.fileId) {
    return undefined;
  }

  const fileId = resolveDatabaseWorkspaceFileId(context.filesystem, input.fileId);
  const applicationId = requireApplicationId(context);
  const persistence = requirePersistence(context);
  const binding = await findLocodeDatabaseDraftBindingByFileId(persistence, applicationId, fileId);

  const filesystem = context.filesystem;
  if (
    binding &&
    (binding.contextSnapshotFileId === fileId ||
      Object.values(binding.tableContextFileIds ?? {}).includes(fileId))
  ) {
    return buildStoredResourceSummary(binding);
  }
  if (!filesystem) {
    return undefined;
  }

  const fileOptions = getAvailableDatabaseFileOptions(filesystem);
  const matchedOption = fileOptions.find((option) => option.rawValue === fileId);
  if (
    binding &&
    matchedOption &&
    (isDatabaseAiContextFileOption(matchedOption) ||
      isDatabaseAiTableContextFileOption(matchedOption, binding.serviceId))
  ) {
    return buildStoredResourceSummary(binding);
  }
  if (!matchedOption) {
    return undefined;
  }
  if (isDatabaseAiTableContextFileOption(matchedOption)) {
    const tableContext = await filesystem
      .readFile(fileId)
      .then(parseAiTableContextContent)
      .catch(() => undefined);
    return tableContext ? buildResourceSummaryFromAiContext(tableContext) : undefined;
  }
  if (!isDatabaseAiContextFileOption(matchedOption)) {
    // Shared tableDesign nodes keep their real document IDs and do not have
    // the private AI-context binding used by the original resource tabs.
    const content = await filesystem.readFile(fileId);
    if (!isRecord(content)) return undefined;

    let serviceId: string | undefined;
    if (
      (content.type === undefined || content.type === 'database-er') &&
      typeof content.id === 'string' &&
      typeof content.name === 'string' &&
      Array.isArray(content.nodes) &&
      Array.isArray(content.edges) &&
      Array.isArray(content.groups) &&
      isRecord(content.locodeResource) &&
      content.locodeResource.applicationId === applicationId &&
      typeof content.locodeResource.serviceId === 'string'
    ) {
      serviceId = content.locodeResource.serviceId.trim();
    } else {
      // Tree labels may use the resource's friendly name instead of the
      // internal __context path. The typed payload still identifies the file.
      serviceId = (
        parseAiContextContent(content) ??
        parseAiTableContextContent(content) ??
        parseLocodeDatabaseModuleTableDesignContent(content)
      )?.resourceId.trim();
    }
    if (!serviceId) return undefined;

    // A document reference is only a lookup hint. Resolve the authoritative
    // resource within this application without rebinding or rewriting the file.
    const resources = await api.listResources({ applicationId });
    return resources.find((resource) => resource.serviceId === serviceId);
  }
  const aiContext = await filesystem
    .readFile(fileId)
    .then(parseAiContextContent)
    .catch(() => undefined);
  return aiContext ? buildResourceSummaryFromAiContext(aiContext) : undefined;
}

async function resolveDraftFileId(
  context: LocodeDatabaseCommandContext,
  resource: DatabaseResourceSummary,
  fileId?: string,
): Promise<string | undefined> {
  if (fileId) {
    fileId = resolveDatabaseWorkspaceFileId(context.filesystem, fileId);
    if (context.applicationId && context.persistence && context.filesystem) {
      const binding = await findLocodeDatabaseDraftBindingByFileId(
        context.persistence,
        context.applicationId,
        fileId,
      );
      const fileOptions = getAvailableDatabaseFileOptions(context.filesystem);
      const contextFileId = findAiContextFileId(fileOptions, resource.serviceId);
      if (binding?.serviceId === resource.serviceId && binding.contextSnapshotFileId) {
        if (await fileExists(context.filesystem, binding.contextSnapshotFileId)) {
          return binding.contextSnapshotFileId;
        }
        if (contextFileId && (await fileExists(context.filesystem, contextFileId))) {
          return contextFileId;
        }
        await removeLocalDatabaseDraftBinding(context, binding);
        return undefined;
      }
    }
    if (context.filesystem && !(await fileExists(context.filesystem, fileId))) {
      return undefined;
    }
    return fileId;
  }

  if (!context.applicationId || !context.persistence) {
    return undefined;
  }

  const binding = await findLocodeDatabaseDraftBindingByServiceId(
    context.persistence,
    context.applicationId,
    resource.serviceId,
  );
  if (!context.filesystem) {
    return binding?.contextSnapshotFileId;
  }
  const fileOptions = getAvailableDatabaseFileOptions(context.filesystem);
  const contextFileId = findAiContextFileId(fileOptions, resource.serviceId);
  if (binding?.contextSnapshotFileId) {
    if (await fileExists(context.filesystem, binding.contextSnapshotFileId)) {
      return binding.contextSnapshotFileId;
    }
    if (contextFileId && (await fileExists(context.filesystem, contextFileId))) {
      return contextFileId;
    }
    if (!contextFileId) {
      await removeLocalDatabaseDraftBinding(context, binding);
    }
  }
  if (
    binding?.fileId &&
    binding.fileId === contextFileId &&
    (await fileExists(context.filesystem, binding.fileId))
  ) {
    return binding.fileId;
  }
  if (contextFileId && (await fileExists(context.filesystem, contextFileId))) {
    return contextFileId;
  }
  return undefined;
}

async function finalizeDraftOpen(
  context: LocodeDatabaseCommandContext,
  resource: DatabaseResourceSummary,
  options?: {
    openTab?: boolean;
    schemaBundle?: DatabaseSchemaBundle;
    schemaBundleSource?: DatabaseResourceDraftOpenResult['schemaBundleSource'];
    document?: DatabaseERDocument;
    scanError?: string;
  },
): Promise<DatabaseResourceDraftOpenResult> {
  const { fileId, document: storedDocument } = await ensureLocodeDatabaseResourceDraft(
    context,
    resource,
  );
  const document = options?.document ?? storedDocument;
  let schemaBundle = options?.schemaBundle;
  let schemaBundleSource = options?.schemaBundleSource;

  if (options?.openTab !== false) {
    await context.openTab?.(fileId);
  }

  return {
    resource,
    fileId,
    document,
    ...(schemaBundle ? { schemaBundle } : {}),
    ...(schemaBundleSource ? { schemaBundleSource } : {}),
    ...(options?.scanError ? { scanError: options.scanError } : {}),
  };
}

function getResourceDraftOpenInflightKey(
  context: LocodeDatabaseCommandContext,
  resource: DatabaseResourceSummary,
  input: DatabaseResourceDraftOpenInput,
): string {
  return [
    context.applicationId?.trim() || '__missing_application__',
    resource.serviceId.trim(),
    input.refreshSchemaBundle ? 'refresh' : 'cached',
  ].join(':');
}

async function loadLocodeDatabaseResourceDraft(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  resource: DatabaseResourceSummary,
  input: DatabaseResourceDraftOpenInput,
): Promise<DatabaseResourceDraftOpenResult> {
  if (input.refreshSchemaBundle) {
    clearMetadataTableOptionCache({
      ...(context.applicationId ? { applicationId: context.applicationId } : {}),
      resourceId: resource.serviceId,
    });
  }

  if (!input.refreshSchemaBundle && api.readResourceTableDesign) {
    const moduleResult = await readSchemaBundleFromModuleTableDesign(context, api, resource);
    if (moduleResult) {
      return await finalizeDraftOpen(context, resource, {
        openTab: false,
        schemaBundle: moduleResult.schemaBundle,
        schemaBundleSource: 'module',
        document: moduleResult.document,
      });
    }
  } else if (!api.readResourceTableDesign) {
    const cachedSchemaBundle = input.refreshSchemaBundle
      ? undefined
      : readCachedSchemaBundle(resource);
    if (cachedSchemaBundle) {
      return await finalizeDraftOpen(context, resource, {
        openTab: false,
        schemaBundle: cachedSchemaBundle,
        schemaBundleSource: authoritativeSchemaSuccessReads.has(resource.serviceId)
          ? 'cached'
          : 'shallow',
      });
    }
  }

  if (api.readResourceTableDesign && api.writeResourceTableDesign) {
    try {
      const schemaBundle = await api.scanSchemaBundle(resource, {
        concurrency: 4,
        ...(input.refreshSchemaBundle ? { refreshMetadata: true } : {}),
      });
      const persistedSchemaBundle = await writeSchemaBundlePersistence(
        context,
        api,
        resource,
        schemaBundle,
      );
      const document = buildResourceDocumentFromSchemaBundle(
        requireApplicationId(context),
        resource,
        persistedSchemaBundle,
      );
      return await finalizeDraftOpen(context, resource, {
        openTab: false,
        schemaBundle: persistedSchemaBundle,
        schemaBundleSource: 'module',
        document,
      });
    } catch (error) {
      return await finalizeDraftOpen(context, resource, {
        openTab: false,
        scanError: getScanErrorMessage(error),
      });
    }
  }

  return await finalizeDraftOpen(context, resource, {
    openTab: false,
  });
}

/**
 * 资源列表项构造：清理已解绑草稿 + 附加本地 AI context 草稿文件 ID
 */
async function buildDatabaseResourceListItems(
  context: LocodeDatabaseCommandContext,
  resources: readonly DatabaseResourceSummary[],
  options?: {
    preserveServiceIds?: ReadonlySet<string>;
  },
): Promise<DatabaseResourceListItem[]> {
  if (!context.persistence || !context.filesystem) {
    return [...resources];
  }
  const bindings = await cleanupUnboundDatabaseDraftArtifacts(context, resources, options);
  const fileOptions = getAvailableDatabaseFileOptions(context.filesystem);
  const bindingByServiceId = new Map(bindings.map((binding) => [binding.serviceId, binding]));

  return Promise.all(
    resources.map(async (resource) => {
      const binding = bindingByServiceId.get(resource.serviceId);
      const contextFileId = findAiContextFileId(fileOptions, resource.serviceId);
      let draftFileId: string | undefined;
      if (binding?.contextSnapshotFileId) {
        if (await fileExists(context.filesystem!, binding.contextSnapshotFileId)) {
          draftFileId = binding.contextSnapshotFileId;
        } else if (!contextFileId) {
          await removeLocalDatabaseDraftBinding(context, binding);
        }
      }
      if (!draftFileId && contextFileId && (await fileExists(context.filesystem!, contextFileId))) {
        draftFileId = contextFileId;
      }
      return {
        ...resource,
        ...(draftFileId ? { draftFileId } : {}),
      };
    }),
  );
}

export async function listLocodeDatabaseResourceList(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
): Promise<DatabaseResourceListResult> {
  const disabledReason = buildDisabledReason(context);
  if (!context.applicationId) {
    return {
      resources: [],
      canCreate: false,
      ...(disabledReason ? { disabledReason } : {}),
    };
  }

  // 按文档打开的画布草稿以 docId 为定位键，清理孤儿 binding 前先取保留集（一次摘要请求，无逐份读取）
  let preserveServiceIds: ReadonlySet<string> | undefined;
  if (api.listTableDesignDocuments) {
    const summaries = await api
      .listTableDesignDocuments({ applicationId: context.applicationId })
      .catch(() => []);
    if (summaries.length > 0) {
      preserveServiceIds = new Set(summaries.map((summary) => summary.docId));
    }
  }

  const resources = await api.listResources({ applicationId: context.applicationId });
  const items = await buildDatabaseResourceListItems(context, resources, {
    ...(preserveServiceIds ? { preserveServiceIds } : {}),
  });

  return {
    resources: items,
    canCreate: !disabledReason,
    ...(disabledReason ? { disabledReason } : {}),
  };
}

/**
 * 数据库面板文档列表：应用下全部 tableDesign 文档。
 * 逐份读取 docContent.resourceId 并关联绑定资源；模块字段不参与文档分类。
 * 无资源关联的文档按 docId 组织本地草稿，打开时以 docId 为定位键
 */
export async function listLocodeTableDesignDocumentList(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
): Promise<DatabaseTableDesignDocumentListResult> {
  const disabledReason = buildDisabledReason(context);
  const applicationId = context.applicationId?.trim();
  if (!applicationId || !api.listTableDesignDocuments || !api.readTableDesignDocument) {
    return {
      documents: [],
      canCreate: false,
      ...(disabledReason ? { disabledReason } : {}),
    };
  }

  const summaries = await api.listTableDesignDocuments({ applicationId });
  const resources = await api.listResources({ applicationId });
  // 按文档打开的草稿 binding 以 docId 为定位键，不能被当孤儿清理
  const preserveServiceIds = new Set(summaries.map((summary) => summary.docId));
  const resourceItems = await buildDatabaseResourceListItems(context, resources, {
    preserveServiceIds,
  });
  const resourceByServiceId = new Map(resourceItems.map((item) => [item.serviceId, item]));
  const bindingByServiceId = context.persistence
    ? new Map(
        (await listLocodeDatabaseDraftBindings(context.persistence, applicationId)).map(
          (binding) => [binding.serviceId, binding],
        ),
      )
    : new Map<string, LocodeDatabaseDraftBinding>();

  const documents: DatabaseTableDesignDocumentItem[] = [];
  for (const summary of summaries) {
    // 列表端点不含文档内容，逐份读取解析资源关联（文档数与绑定库数同量级，量小）
    const content = await api
      .readTableDesignDocument({ docId: summary.docId })
      .catch(() => undefined);
    const resourceId = content?.resourceId?.trim() || undefined;
    const resource = resourceId ? resourceByServiceId.get(resourceId) : undefined;
    const binding = bindingByServiceId.get(summary.docId);
    const draftFileId = resource?.draftFileId ?? binding?.contextSnapshotFileId;
    documents.push({
      docId: summary.docId,
      docName: summary.docName,
      moduleId: summary.moduleId,
      ...(resourceId ? { resourceId } : {}),
      ...(resource ? { resource: { ...resource } } : {}),
      ...(draftFileId ? { draftFileId } : {}),
      ...(summary.lastUpdator ? { lastUpdator: summary.lastUpdator } : {}),
      ...(summary.lastUpdateTime ? { lastUpdateTime: summary.lastUpdateTime } : {}),
    });
  }

  return {
    documents,
    canCreate: !disabledReason,
    ...(disabledReason ? { disabledReason } : {}),
  };
}

/**
 * 新建应用级空白设计文档（无资源关联的纯 ER 设计）
 */
export async function createLocodeTableDesignDocumentEntry(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: { docName: string },
): Promise<DatabaseTableDesignDocumentItem> {
  const applicationId = requireApplicationId(context);
  if (!api.createTableDesignDocument) {
    throw new Error('当前环境不支持创建设计文档');
  }
  const summary: LocodeTableDesignDocumentSummary = await api.createTableDesignDocument({
    applicationId,
    docName: input.docName,
  });
  return {
    docId: summary.docId,
    docName: summary.docName,
    moduleId: summary.moduleId,
  };
}

export async function deleteLocodeTableDesignDocumentEntry(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: { docId: string },
): Promise<void> {
  if (!api.deleteTableDesignDocument) {
    throw new Error('当前环境不支持删除设计文档');
  }
  await api.deleteTableDesignDocument(input);
}

export async function listLocodeDatabaseFieldTypeLabels(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
): Promise<Record<string, string>> {
  if (!context.topUnit || !api.listFieldTypeLabels) {
    return {};
  }
  return api.listFieldTypeLabels({ topUnit: context.topUnit });
}

export async function listLocodeBoundDatabaseResourceOptions(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
): Promise<ContractCommandEnumResult> {
  const applicationId = context.applicationId?.trim();
  if (!applicationId) {
    return { options: [] };
  }

  const cacheKey = getBoundResourceOptionCacheKey(applicationId);
  const cached = boundResourceOptionSuccessReads.get(cacheKey);
  if (cached) {
    return cloneCommandEnumResult(cached);
  }

  const inflight = boundResourceOptionInflightReads.get(cacheKey);
  if (inflight) {
    return cloneCommandEnumResult(await inflight);
  }

  const request = (async () => {
    const resources = await api.listResources({ applicationId });
    const result: ContractCommandEnumResult = {
      options: resources.map((resource) => ({
        value: resource.serviceId,
        label: buildDatabaseResourceOptionLabel(resource),
      })),
    };
    boundResourceOptionSuccessReads.set(cacheKey, result);
    return result;
  })();

  boundResourceOptionInflightReads.set(cacheKey, request);
  try {
    return cloneCommandEnumResult(await request);
  } finally {
    if (boundResourceOptionInflightReads.get(cacheKey) === request) {
      boundResourceOptionInflightReads.delete(cacheKey);
    }
  }
}

export async function listLocodeDatabaseMetadataTableOptions(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input?: { resourceId?: string },
): Promise<ContractCommandEnumResult> {
  const applicationId = context.applicationId?.trim();
  if (!applicationId) {
    return { options: [] };
  }

  const resourceId = input?.resourceId?.trim();
  const cacheKey = getMetadataTableOptionCacheKey(applicationId, resourceId);
  const cached = metadataTableOptionSuccessReads.get(cacheKey);
  if (cached) {
    return cloneCommandEnumResult(cached);
  }

  const inflight = metadataTableOptionInflightReads.get(cacheKey);
  if (inflight) {
    return cloneCommandEnumResult(await inflight);
  }

  const request = (async () => {
    const resources = await api.listResources({ applicationId });
    const selectedResources = resourceId
      ? resources.filter((resource) => resource.serviceId === resourceId)
      : resources;
    const groups = await Promise.all(
      selectedResources.map(async (resource) => ({
        resource,
        tables: await api.listMetadataTableOptions(resource),
      })),
    );
    const result: ContractCommandEnumResult = {
      options: groups.flatMap(({ resource, tables }) =>
        tables.map((table) => ({
          value: table.tableId,
          label: buildMetadataTableOptionLabel(table),
          groupLabel: buildDatabaseResourceOptionLabel(resource),
        })),
      ),
    };
    return result;
  })();

  metadataTableOptionInflightReads.set(cacheKey, request);
  try {
    const result = await request;
    if (metadataTableOptionInflightReads.get(cacheKey) === request) {
      metadataTableOptionSuccessReads.set(cacheKey, result);
    }
    return cloneCommandEnumResult(result);
  } finally {
    if (metadataTableOptionInflightReads.get(cacheKey) === request) {
      metadataTableOptionInflightReads.delete(cacheKey);
    }
  }
}

export async function getLocodeDatabaseMetadataTableSchema(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: LocodeDatabaseMetadataTableSchemaInput,
): Promise<ContextValueSchema> {
  const applicationId = context.applicationId?.trim();
  const tableId = input.tableId?.trim();
  if (!applicationId || !tableId) {
    return {
      kind: 'object',
      properties: {},
      allowUnknownChildren: true,
      description: '未选择元数据表',
    };
  }

  const resourceId = input.resourceId?.trim();
  const cacheKey = getMetadataTableSchemaCacheKey(applicationId, tableId, resourceId);
  const cached = metadataTableSchemaSuccessReads.get(cacheKey);
  if (cached) {
    return cloneContextValueSchema(cached);
  }
  const inflight = metadataTableSchemaInflightReads.get(cacheKey);
  if (inflight) {
    return cloneContextValueSchema(await inflight);
  }

  const request = (async () => {
    const resources = await api.listResources({ applicationId });
    const selectedResources = resourceId
      ? resources.filter((resource) => resource.serviceId === resourceId)
      : resources;
    let selectedResource = selectedResources[0];

    if (!resourceId && selectedResources.length > 1) {
      for (const resource of selectedResources) {
        const tables = await api.listMetadataTableOptions(resource);
        if (tables.some((table) => table.tableId === tableId)) {
          selectedResource = resource;
          break;
        }
      }
    }

    if (!selectedResource) {
      return {
        kind: 'object',
        properties: {},
        allowUnknownChildren: true,
        source: { type: 'metadata-table', id: tableId, label: tableId },
        description: '元数据资源不存在，已退化为宽松对象',
      } satisfies ContextValueSchema;
    }

    if (!api.readMetadataTableSchema) {
      return {
        kind: 'object',
        properties: {},
        allowUnknownChildren: true,
        source: { type: 'metadata-table', id: tableId, label: tableId },
        description: '元数据表 schema 命令不可用，已退化为宽松对象',
      } satisfies ContextValueSchema;
    }

    return api.readMetadataTableSchema(selectedResource, {
      tableId,
      ...(resourceId ? { resourceId } : {}),
    });
  })();

  metadataTableSchemaInflightReads.set(cacheKey, request);
  try {
    const schema = await request;
    if (metadataTableSchemaInflightReads.get(cacheKey) === request) {
      metadataTableSchemaSuccessReads.set(cacheKey, schema);
    }
    return cloneContextValueSchema(schema);
  } finally {
    if (metadataTableSchemaInflightReads.get(cacheKey) === request) {
      metadataTableSchemaInflightReads.delete(cacheKey);
    }
  }
}

export async function openLocodeDatabaseResourceDraft(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceDraftOpenInput,
): Promise<DatabaseResourceDraftOpenResult | undefined> {
  const resource = await resolveResourceForDraft(context, api, input);
  if (!resource) {
    return undefined;
  }

  const inflightKey = getResourceDraftOpenInflightKey(context, resource, input);
  const existingRequest = resourceDraftOpenInflightReads.get(inflightKey);
  if (existingRequest && input.refreshSchemaBundle) {
    try {
      await existingRequest;
    } catch {
      // A forced refresh must retry after the prior read settles, even when that read failed.
    }
    return await openLocodeDatabaseResourceDraft(context, api, input);
  }

  let request = existingRequest;
  if (!request) {
    request = loadLocodeDatabaseResourceDraft(context, api, resource, input);
    resourceDraftOpenInflightReads.set(inflightKey, request);
    void request
      .finally(() => {
        if (resourceDraftOpenInflightReads.get(inflightKey) === request) {
          resourceDraftOpenInflightReads.delete(inflightKey);
        }
      })
      .catch(() => undefined);
  }

  const result = await request;
  if (input.openTab !== false) {
    await context.openTab?.(result.fileId);
  }
  return result;
}

/**
 * 按 docId 打开 tableDesign 文档画布（模块级文档 / 无资源关联的空白设计文档）。
 * 文档不依赖数据库资源：以 docId 作为草稿定位键（binding、AI context 文件、
 * 保存回写均按 docId 寻址，writeResourceTableDesign 的 resolve 兜底直配该文档）。
 */
export async function openLocodeTableDesignDocumentDraft(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: { docId: string; openTab?: boolean },
): Promise<DatabaseResourceDraftOpenResult | undefined> {
  const applicationId = requireApplicationId(context);
  const docId = input.docId.trim();
  if (!docId || !api.readTableDesignDocument) {
    return undefined;
  }

  const tableDesign = await api.readTableDesignDocument({ docId });
  if (!tableDesign) {
    return undefined;
  }

  const resource: DatabaseResourceSummary = {
    serviceId: docId,
    serviceName: tableDesign.resourceName?.trim() || docId,
  };
  let document = createResourceBlankDocument(applicationId, resource);
  let schemaBundle = buildSchemaBundleFromModuleTableDesign(resource, document, tableDesign);
  document = buildDocumentFromModuleTableDesign(document, schemaBundle, tableDesign);
  schemaBundle = buildSchemaBundleFromModuleTableDesign(resource, document, tableDesign);

  return await finalizeDraftOpen(context, resource, {
    openTab: input.openTab !== false,
    schemaBundle: await writeSchemaBundleContext(context, resource, schemaBundle),
    schemaBundleSource: 'module',
    document,
  });
}

/**
 * 数据库面板设计文档节点统一打开入口：按 docId 读取 tableDesign 文档并解析
 * docContent.resourceId——绑定资源时打开资源画布，否则按文档画布打开。
 * 合并侧栏 doc.resource ? openResourceDraft : openTableDesignDocument 的分发逻辑。
 * 文档不存在或后端读取失败时抛出带 docId 的错误，不静默吞掉。
 */
export async function openLocodeTableDesignNode(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: { docId: string; openTab?: boolean },
): Promise<DatabaseResourceDraftOpenResult | undefined> {
  const applicationId = requireApplicationId(context);
  const docId = input.docId.trim();
  if (!docId) {
    throw new Error('缺少设计文档 ID，无法打开设计画布');
  }
  if (!api.readTableDesignDocument) {
    throw new Error(`当前环境不支持读取设计文档（docId=${docId}）`);
  }

  let tableDesign: LocodeDatabaseModuleTableDesignSnapshot | undefined;
  try {
    tableDesign = await api.readTableDesignDocument({ docId });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`读取设计文档失败（docId=${docId}）：${reason}`, { cause: error });
  }
  if (!tableDesign) {
    throw new Error(`设计文档不存在或已被删除（docId=${docId}）`);
  }

  const resourceId = tableDesign.resourceId?.trim();
  const resources = resourceId ? await api.listResources({ applicationId }) : [];
  const boundResource = resourceId
    ? resources.find((item) => item.serviceId === resourceId)
    : undefined;

  if (!boundResource) {
    return await openLocodeTableDesignDocumentDraft(context, api, {
      docId,
      ...(input.openTab !== undefined ? { openTab: input.openTab } : {}),
    });
  }

  return await openLocodeDatabaseResourceDraft(context, api, {
    resource: boundResource,
    ...(input.openTab !== undefined ? { openTab: input.openTab } : {}),
  });
}

export async function enqueueLocodeDatabaseDiffScan(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseDiffScanEnqueueInput,
): Promise<DatabaseDiffScanResult | undefined> {
  const resource = await resolveResourceForDraft(context, api, input);
  if (!resource?.serviceId) {
    return undefined;
  }

  const serviceId = resource.serviceId;
  const taskId = getDatabaseDiffTaskId(serviceId);
  const existingRequest = authoritativeSchemaInflightReads.get(serviceId);
  if (existingRequest) {
    if (!input.force) {
      return await existingRequest;
    }
    await existingRequest;
    return await enqueueLocodeDatabaseDiffScan(context, api, input);
  }

  if (input.force) {
    authoritativeSchemaSuccessReads.delete(serviceId);
    clearMetadataTableOptionCache({
      ...(context.applicationId ? { applicationId: context.applicationId } : {}),
      resourceId: serviceId,
    });
  } else {
    const cachedSchemaBundle = authoritativeSchemaSuccessReads.get(serviceId);
    if (cachedSchemaBundle) {
      const total =
        cachedSchemaBundle.physical.tables.length +
        cachedSchemaBundle.draft.tables.length +
        cachedSchemaBundle.metadata.tables.length;
      return {
        taskId,
        status: 'success',
        message: `数据库 Diff 完成 ${total}/${total}`,
      };
    }
  }

  let request!: Promise<DatabaseDiffScanResult>;
  request = (async () => {
    const draftFileId = await resolveDraftFileId(context, resource, input.fileId);
    const taskStore = useBackgroundTaskStore.getState();
    const version = getSchemaVersion(serviceId);
    const startedAt = Date.now();
    taskStore.upsertTask({
      taskId,
      kind: 'database-diff',
      title: `数据库 Diff · ${resource.serviceName}`,
      status: 'running',
      current: 0,
      total: 0,
      ...(draftFileId ? { fileId: draftFileId } : {}),
      resourceId: serviceId,
      message: '读取真实表',
      startedAt,
    });

    try {
      const schemaBundle = await api.scanSchemaBundle(resource, {
        concurrency: 4,
        ...(input.force ? { refreshMetadata: true } : {}),
        onProgress: ({ current, total, message }) => {
          if (getSchemaVersion(serviceId) !== version) {
            return;
          }
          taskStore.upsertTask({
            taskId,
            kind: 'database-diff',
            title: `数据库 Diff · ${resource.serviceName}`,
            status: 'running',
            current,
            total,
            ...(draftFileId ? { fileId: draftFileId } : {}),
            resourceId: serviceId,
            message: message ?? `数据库 Diff ${current}/${total}`,
            startedAt,
          });
        },
      });

      if (getSchemaVersion(serviceId) !== version) {
        taskStore.removeTask(taskId);
        return {
          taskId,
          status: 'error' as const,
          message: '数据库 Diff 结果已失效',
        };
      }

      const persistedSchemaBundle = await writeSchemaBundlePersistence(
        context,
        api,
        resource,
        schemaBundle,
      );
      const total =
        persistedSchemaBundle.physical.tables.length +
        persistedSchemaBundle.draft.tables.length +
        persistedSchemaBundle.metadata.tables.length;
      const summaryMessage = `数据库 Diff 完成 ${total}/${total}`;
      taskStore.upsertTask({
        taskId,
        kind: 'database-diff',
        title: `数据库 Diff · ${resource.serviceName}`,
        status: 'success',
        current: total,
        total,
        ...(draftFileId ? { fileId: draftFileId } : {}),
        resourceId: serviceId,
        message: summaryMessage,
        startedAt,
      });
      return {
        taskId,
        status: 'success' as const,
        message: summaryMessage,
      };
    } catch (error) {
      if (getSchemaVersion(serviceId) !== version) {
        taskStore.removeTask(taskId);
        return {
          taskId,
          status: 'error' as const,
          message: '数据库 Diff 结果已失效',
        };
      }

      const task = useBackgroundTaskStore.getState().tasks[taskId];
      const current = task?.current ?? 0;
      const total = task?.total ?? 0;
      const message = getScanErrorMessage(error);
      taskStore.upsertTask({
        taskId,
        kind: 'database-diff',
        title: `数据库 Diff · ${resource.serviceName}`,
        status: 'error',
        current,
        total,
        ...(draftFileId ? { fileId: draftFileId } : {}),
        resourceId: serviceId,
        message,
        startedAt: task?.startedAt ?? startedAt,
      });
      return {
        taskId,
        status: 'error' as const,
        message,
      };
    } finally {
      if (authoritativeSchemaInflightReads.get(serviceId) === request) {
        authoritativeSchemaInflightReads.delete(serviceId);
      }
    }
  })();

  authoritativeSchemaInflightReads.set(serviceId, request);
  return await request;
}

export async function readCachedLocodeDatabaseSchemaBundle(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseSchemaBundleReadInput,
): Promise<DatabaseSchemaBundle | undefined> {
  const resource = await resolveResourceForDraft(context, api, input);
  if (!resource) {
    return undefined;
  }

  const cachedSchemaBundle = readCachedSchemaBundle(resource);
  if (cachedSchemaBundle) {
    return cachedSchemaBundle;
  }

  const moduleResult = await readSchemaBundleFromModuleTableDesign(context, api, resource);
  if (moduleResult) {
    return moduleResult.schemaBundle;
  }
  return undefined;
}

function normalizeRelationDetailInput(
  input: DatabaseMetadataRelationSaveInput,
): Record<string, string> {
  const entries: Array<{ parentColumn: string; childColumn: string }> = [];
  if (Array.isArray(input.referenceColumns)) {
    for (const item of input.referenceColumns) {
      const parentColumn = item?.parentColumn?.trim();
      const childColumn = item?.childColumn?.trim();
      if (!parentColumn || !childColumn) {
        continue;
      }
      entries.push({ parentColumn, childColumn });
    }
  }
  if (input.relationDetail && isRecord(input.relationDetail)) {
    for (const [parentColumn, childColumn] of Object.entries(input.relationDetail)) {
      const parent = parentColumn.trim();
      const child = typeof childColumn === 'string' ? childColumn.trim() : '';
      if (parent && child) {
        entries.push({ parentColumn: parent, childColumn: child });
      }
    }
  }

  if (entries.length === 0) {
    throw new Error('缺少关联字段映射 referenceColumns');
  }

  const parentColumns = new Map<string, { parentColumn: string; childKey: string }>();
  const childColumns = new Map<string, { childColumn: string; parentKey: string }>();
  const relationDetail: Record<string, string> = {};
  for (const entry of entries) {
    const parentKey = entry.parentColumn.toUpperCase();
    const childKey = entry.childColumn.toUpperCase();
    const existingParent = parentColumns.get(parentKey);
    if (existingParent) {
      if (existingParent.childKey === childKey) {
        continue;
      }
      throw new Error(`父表字段重复：${entry.parentColumn}`);
    }
    const existingChild = childColumns.get(childKey);
    if (existingChild) {
      throw new Error(`子表字段重复：${entry.childColumn}`);
    }
    parentColumns.set(parentKey, { parentColumn: entry.parentColumn, childKey });
    childColumns.set(childKey, { childColumn: entry.childColumn, parentKey });
    relationDetail[entry.parentColumn] = entry.childColumn;
  }
  return relationDetail;
}

function findMetadataTableForRelation(
  tables: MetadataTableSnapshot[],
  input: { tableId?: string; tableName?: string },
): MetadataTableSnapshot | undefined {
  const tableId = input.tableId?.trim();
  if (tableId) {
    const byId = findSnapshotTableById(tables, tableId);
    if (byId) {
      return byId;
    }
  }
  const tableName = input.tableName?.trim() ?? tableId;
  return tableName ? findSnapshotTableByName(tables, tableName) : undefined;
}

function fillMetadataRelationSnapshot(
  relation: MetadataRelationSnapshot | undefined,
  input: LocodeDatabaseMetadataRelationSaveInput,
  parentTable: MetadataTableSnapshot,
  childTable: MetadataTableSnapshot,
): MetadataRelationSnapshot {
  return {
    relationId:
      relation?.relationId ??
      input.relationId ??
      `${parentTable.id}:${childTable.id}:${input.relationName}`,
    relationName: relation?.relationName ?? input.relationName,
    ...((relation?.relationComment ?? input.relationComment)
      ? { relationComment: relation?.relationComment ?? input.relationComment }
      : {}),
    parentTableId: relation?.parentTableId ?? parentTable.id,
    parentTableName: relation?.parentTableName ?? parentTable.tableName,
    childTableId: relation?.childTableId ?? childTable.id,
    childTableName: relation?.childTableName ?? childTable.tableName,
    relationDetail: { ...(relation?.relationDetail ?? input.relationDetail) },
  };
}

function upsertMetadataRelationInSchemaBundle(
  schemaBundle: DatabaseSchemaBundle,
  relation: MetadataRelationSnapshot,
): DatabaseSchemaBundle {
  const nextBundle = cloneDatabaseSchemaBundle(schemaBundle);
  const relations = nextBundle.metadata.relations ?? [];
  const nextRelations = relations.filter(
    (item) =>
      item.relationId !== relation.relationId &&
      !(
        item.parentTableId === relation.parentTableId &&
        item.childTableId === relation.childTableId &&
        item.relationName === relation.relationName
      ),
  );
  nextBundle.metadata.relations = [
    ...nextRelations,
    { ...relation, relationDetail: { ...relation.relationDetail } },
  ];
  return nextBundle;
}

function upsertMetadataRelationEdge(
  document: DatabaseERDocument,
  relation: MetadataRelationSnapshot,
): DatabaseERDocument {
  const parentNode = document.nodes.find(
    (node) =>
      normalizeTableLookupName(node.data.tableName) ===
      normalizeTableLookupName(relation.parentTableName ?? ''),
  );
  const childNode = document.nodes.find(
    (node) =>
      normalizeTableLookupName(node.data.tableName) ===
      normalizeTableLookupName(relation.childTableName ?? ''),
  );
  if (!parentNode || !childNode) {
    return document;
  }

  const edgeId = relation.relationId;
  const edge = {
    id: edgeId,
    type: 'relation' as const,
    source: parentNode.id,
    target: childNode.id,
    data: {
      relationType: '1:N' as const,
      metadataRelationId: relation.relationId,
      relationName: relation.relationName,
      ...(relation.relationComment ? { relationComment: relation.relationComment } : {}),
      relationDetail: { ...relation.relationDetail },
    },
  };
  const edges = document.edges.filter((item) => {
    const sameMetadataRelation =
      item.data?.metadataRelationId && item.data.metadataRelationId === relation.relationId;
    const sameNameAndTables =
      item.source === parentNode.id &&
      item.target === childNode.id &&
      item.data?.relationName === relation.relationName;
    return item.id !== edgeId && !sameMetadataRelation && !sameNameAndTables;
  });
  return {
    ...document,
    edges: [...edges, edge],
  };
}

function normalizeBackendMetadataRelationForBackfill(
  relation: MetadataRelationSnapshot,
  parentTable: MetadataTableSnapshot,
  tableById: Map<string, MetadataTableSnapshot>,
): MetadataRelationSnapshot | undefined {
  const relationId = relation.relationId?.trim();
  const relationName = relation.relationName?.trim();
  const parentTableId = relation.parentTableId?.trim() || parentTable.id;
  const childTableId = relation.childTableId?.trim();
  const relationDetail =
    relation.relationDetail && Object.keys(relation.relationDetail).length > 0
      ? { ...relation.relationDetail }
      : undefined;
  if (!relationId || !relationName || !childTableId || !relationDetail) {
    return undefined;
  }
  const resolvedParent = tableById.get(parentTableId) ?? parentTable;
  const resolvedChild = tableById.get(childTableId);
  if (!resolvedChild) {
    return undefined;
  }
  return {
    relationId,
    relationName,
    ...(relation.relationComment ? { relationComment: relation.relationComment } : {}),
    parentTableId: resolvedParent.id,
    parentTableName: relation.parentTableName ?? resolvedParent.tableName,
    childTableId: resolvedChild.id,
    childTableName: relation.childTableName ?? resolvedChild.tableName,
    relationDetail,
  };
}

async function readBackendMetadataRelationsForBackfill(
  api: LocodeDatabaseResourceApi,
  tables: MetadataTableSnapshot[],
): Promise<MetadataRelationSnapshot[]> {
  if (!api.listMetadataRelations || tables.length === 0) {
    return [];
  }
  const tableById = new Map(tables.map((table) => [table.id, table]));
  const relationByKey = new Map<string, MetadataRelationSnapshot>();
  for (const table of tables) {
    const relations = await api.listMetadataRelations({ tableId: table.id });
    for (const relation of relations) {
      const normalized = normalizeBackendMetadataRelationForBackfill(relation, table, tableById);
      if (!normalized) {
        continue;
      }
      relationByKey.set(normalized.relationId, normalized);
    }
  }
  return Array.from(relationByKey.values());
}

async function backfillMetadataRelationsFromBackend(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  resource: DatabaseResourceSummary,
  schemaBundle: DatabaseSchemaBundle,
  document: DatabaseERDocument,
): Promise<{ schemaBundle: DatabaseSchemaBundle; document: DatabaseERDocument } | undefined> {
  if (
    !api.listMetadataRelations ||
    !api.writeResourceTableDesign ||
    schemaBundle.metadata.tables.length === 0 ||
    (schemaBundle.metadata.relations?.length ?? 0) > 0
  ) {
    return undefined;
  }

  let relations: MetadataRelationSnapshot[];
  try {
    relations = await readBackendMetadataRelationsForBackfill(api, schemaBundle.metadata.tables);
  } catch {
    return undefined;
  }
  if (relations.length === 0) {
    return undefined;
  }

  let nextSchemaBundle = cloneDatabaseSchemaBundle(schemaBundle);
  let nextDocument = document;
  for (const relation of relations) {
    nextSchemaBundle = upsertMetadataRelationInSchemaBundle(nextSchemaBundle, relation);
    nextDocument = upsertMetadataRelationEdge(nextDocument, relation);
  }
  const persistedBundle = await writeSchemaBundlePersistence(
    context,
    api,
    resource,
    nextSchemaBundle,
    { document: nextDocument },
  );
  cacheSchemaBundle(resource, persistedBundle);
  return {
    schemaBundle: persistedBundle,
    document: nextDocument,
  };
}

export interface SaveLocodeDatabaseMetadataRelationResult {
  relation: MetadataRelationSnapshot;
  schemaBundle: DatabaseSchemaBundle;
}

export async function saveLocodeDatabaseMetadataRelation(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseMetadataRelationSaveInput,
): Promise<SaveLocodeDatabaseMetadataRelationResult> {
  const resource = await resolveResourceForDraft(context, api, input);
  if (!resource?.serviceId) {
    throw new Error('缺少数据库资源');
  }
  const relationName = input.relationName?.trim();
  if (!relationName) {
    throw new Error('缺少关联关系名称');
  }
  const relationDetail = normalizeRelationDetailInput(input);
  const applicationId = requireApplicationId(context);
  const cachedSchemaBundle = readCachedSchemaBundle(resource);
  const moduleResult = cachedSchemaBundle
    ? undefined
    : await readSchemaBundleFromModuleTableDesign(context, api, resource);
  const baseSchemaBundle = cachedSchemaBundle ?? moduleResult?.schemaBundle;
  if (!baseSchemaBundle) {
    throw new Error('请先打开数据库资源后再保存元数据关联关系');
  }

  const parentTable = findMetadataTableForRelation(baseSchemaBundle.metadata.tables, {
    ...(input.parentTableId ? { tableId: input.parentTableId } : {}),
    ...(input.parentTableName ? { tableName: input.parentTableName } : {}),
  });
  const childTable = findMetadataTableForRelation(baseSchemaBundle.metadata.tables, {
    ...(input.childTableId ? { tableId: input.childTableId } : {}),
    ...(input.childTableName ? { tableName: input.childTableName } : {}),
  });
  if (!parentTable || !childTable) {
    throw new Error('请先发布或同步到元数据后再建立关联关系');
  }
  if (!api.listMetadataRelations) {
    throw new Error('当前环境不支持元数据关联关系保存');
  }

  const existingRelations = await api.listMetadataRelations({ tableId: parentTable.id });
  const relationId = input.relationId?.trim();
  const existingRelation = relationId
    ? existingRelations.find((relation) => relation.relationId === relationId)
    : existingRelations.find(
        (relation) =>
          relation.relationName === relationName && relation.childTableId === childTable.id,
      );
  const relationIdForSave = relationId ?? existingRelation?.relationId;
  const saveInput: LocodeDatabaseMetadataRelationSaveInput = {
    ...(relationIdForSave ? { relationId: relationIdForSave } : {}),
    parentTableId: parentTable.id,
    childTableId: childTable.id,
    relationName,
    relationDetail,
    ...(input.relationComment?.trim() ? { relationComment: input.relationComment.trim() } : {}),
  };
  if (saveInput.relationId && !api.updateMetadataRelation) {
    throw new Error('当前环境不支持元数据关联关系更新');
  }
  if (!saveInput.relationId && !api.createMetadataRelation) {
    throw new Error('当前环境不支持元数据关联关系创建');
  }
  const savedRelation = saveInput.relationId
    ? await api.updateMetadataRelation!(saveInput)
    : await api.createMetadataRelation!(saveInput);
  const relation = fillMetadataRelationSnapshot(savedRelation, saveInput, parentTable, childTable);
  const nextSchemaBundle = upsertMetadataRelationInSchemaBundle(baseSchemaBundle, relation);
  const baseDocument =
    moduleResult?.document ??
    buildResourceDocumentFromSchemaBundle(applicationId, resource, nextSchemaBundle);
  const document = upsertMetadataRelationEdge(
    buildResourceDocumentFromSchemaBundle(applicationId, resource, nextSchemaBundle, baseDocument),
    relation,
  );
  const persistedBundle = await writeSchemaBundlePersistence(
    context,
    api,
    resource,
    nextSchemaBundle,
    { document },
  );
  cacheSchemaBundle(resource, persistedBundle);
  return {
    relation,
    schemaBundle: persistedBundle,
  };
}

export async function persistLocodeDatabaseResourceTableDesign(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceTableDesignPersistInput,
): Promise<void> {
  const resource = await resolveResourceForDraft(context, api, input);
  if (!resource?.serviceId || !api.writeResourceTableDesign) {
    return;
  }

  const applicationId = requireApplicationId(context);
  const currentDocument = input.document;
  const cachedSchemaBundle = readCachedSchemaBundle(resource);
  const moduleResult =
    cachedSchemaBundle && currentDocument
      ? undefined
      : await readSchemaBundleFromModuleTableDesign(context, api, resource);
  const schemaBundle = moduleResult?.schemaBundle ?? cachedSchemaBundle;
  if (!schemaBundle) {
    return;
  }

  const document =
    currentDocument ??
    moduleResult?.document ??
    buildResourceDocumentFromSchemaBundle(applicationId, resource, schemaBundle);
  const positions = normalizeProjectionPositionPersistItems(input.positions);
  const documentLayoutSchemaBundle = applyDocumentLayoutToSchemaBundle(schemaBundle, document);
  const nextSchemaBundle =
    applyProjectionPositionsToSchemaBundle(documentLayoutSchemaBundle, positions) ??
    documentLayoutSchemaBundle;
  const documentForPersist = applyProjectionPositionsToDocument(document, positions);
  const persistedSchemaBundle = await writeSchemaBundleContext(context, resource, nextSchemaBundle);
  await api.writeResourceTableDesign({
    applicationId,
    resource,
    schemaBundle: persistedSchemaBundle,
    document: documentForPersist,
  });
}

export async function persistLocodeDatabaseSchemaProjectionPositions(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseSchemaProjectionPositionPersistInput,
): Promise<void> {
  const resource = await resolveResourceForDraft(context, api, input);
  if (!resource?.serviceId) {
    return;
  }

  const positions = normalizeProjectionPositionPersistItems(input.positions);
  if (positions.length === 0) {
    return;
  }

  const applicationId = requireApplicationId(context);
  const cachedSchemaBundle = readCachedSchemaBundle(resource);
  const moduleResult = cachedSchemaBundle
    ? undefined
    : await readSchemaBundleFromModuleTableDesign(context, api, resource);
  const baseSchemaBundle = cachedSchemaBundle ?? moduleResult?.schemaBundle;
  if (!baseSchemaBundle) {
    return;
  }

  const positionedSchemaBundle = applyProjectionPositionsToSchemaBundle(
    baseSchemaBundle,
    positions,
  );
  if (!positionedSchemaBundle) {
    return;
  }
  const document = applyProjectionPositionsToDocument(
    buildResourceDocumentFromSchemaBundle(
      applicationId,
      resource,
      positionedSchemaBundle,
      moduleResult?.document,
    ),
    positions,
  );
  const persistedSchemaBundle = await writeSchemaBundlePersistence(
    context,
    api,
    resource,
    positionedSchemaBundle,
    { document },
  );
  cacheSchemaBundle(resource, persistedSchemaBundle);
}

export async function readLocodeDatabaseTableData(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseTableDataReadInput,
): Promise<DatabaseTableDataReadResult> {
  const tableId = input.tableId.trim();
  if (!tableId) {
    throw new Error('缺少元数据表ID');
  }

  if (input.resourceId !== undefined || input.tableName !== undefined) {
    const table = await requireTableDataMetadata(context, api, {
      tableId,
      resourceId: input.resourceId ?? '',
      tableName: input.tableName ?? '',
    });
    const fields = new Set(table.columns.map((column) => column.propertyName || column.name));
    for (const key of Object.keys(input.filters ?? {})) {
      if (!fields.has(key) && !fields.has(key.replace(/_(lk|nv|nn)$/, ''))) {
        throw new Error(`查询字段不在当前表元数据中：${key}`);
      }
    }
  }

  return api.readTableData({
    tableId,
    ...(typeof input.pageNo === 'number' ? { pageNo: input.pageNo } : {}),
    ...(typeof input.pageSize === 'number' ? { pageSize: input.pageSize } : {}),
    ...(input.filters ? { filters: input.filters } : {}),
  });
}

export async function resolveLocodeDatabaseTableDataSource(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseTableDataSourceInput,
): Promise<MetadataTableSnapshot | null> {
  const applicationId = requireApplicationId(context);
  const resourceId = input.resourceId?.trim();
  const tableName = input.tableName?.trim();
  if (!resourceId || !tableName) throw new Error('缺少数据库资源或表名');
  const resources = await api.listResources({ applicationId });
  const resource = resources.find((item) => item.serviceId === resourceId);
  if (!resource) throw new Error('数据库资源不属于当前应用');
  // Resolve from the server directory rather than a persisted/cached ER bundle.
  const tables = await api.listMetadataTableOptions(resource, { forceRefresh: true });
  const matches = tables.filter(
    (table) => table.tableName.trim().toUpperCase() === tableName.toUpperCase(),
  );
  if (matches.length === 0) return null;
  if (matches.length > 1) throw new Error('数据库中有多个同名元数据表，无法确定数据来源');
  const match = matches[0]!;
  if (!api.readTableDataMetadata) throw new Error('当前环境不支持读取表数据元信息');
  const table = await api.readTableDataMetadata({ resourceId, tableId: match.tableId });
  if (
    !table ||
    table.id !== match.tableId ||
    table.tableName.trim().toUpperCase() !== tableName.toUpperCase()
  ) {
    throw new Error('元数据表在读取期间发生变化，请刷新后重试');
  }
  return table;
}

async function requireTableDataMetadata(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: { resourceId: string; tableId: string; tableName: string },
): Promise<MetadataTableSnapshot> {
  const applicationId = requireApplicationId(context);
  if (!input.resourceId?.trim() || !input.tableId?.trim() || !input.tableName?.trim()) {
    throw new Error('缺少数据库资源、表名或元数据表ID');
  }
  const resources = await api.listResources({ applicationId });
  const resource = resources.find((item) => item.serviceId === input.resourceId.trim());
  if (!resource) throw new Error('数据库资源不属于当前应用');
  const table = api.readTableDataMetadata
    ? await api.readTableDataMetadata({
        resourceId: resource.serviceId,
        tableId: input.tableId.trim(),
      })
    : (await api.readSingleTableSchema(resource, { tableName: input.tableName.trim() })).metadata;
  if (
    !table ||
    table.id !== input.tableId.trim() ||
    table.tableName.trim().toUpperCase() !== input.tableName.trim().toUpperCase()
  ) {
    throw new Error('元数据表与当前资源不匹配，请刷新表结构');
  }
  return table;
}

function validateTableDataValues(
  table: MetadataTableSnapshot,
  values: Record<string, unknown>,
): Record<string, unknown> {
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    throw new Error('数据内容必须是字段对象');
  }
  const columns = new Map(
    table.columns.map((column) => [column.propertyName || column.name, column]),
  );
  const normalized: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(values)) {
    if (value === undefined) continue;
    const column = columns.get(field);
    if (!column) throw new Error(`字段不在当前表元数据中：${field}`);
    if (value === null) {
      if (column.notNull) throw new Error(`字段不允许为 NULL：${field}`);
    } else if (
      typeof value !== 'string' &&
      typeof value !== 'boolean' &&
      !(typeof value === 'number' && Number.isFinite(value))
    ) {
      throw new Error(`字段值格式不受支持：${field}`);
    }
    if (typeof value === 'number' && Number.isInteger(value) && !Number.isSafeInteger(value)) {
      throw new Error(`大整数必须使用文本：${field}`);
    }
    normalized[field] = value;
  }
  return normalized;
}

function assertWritableTableData(table: MetadataTableSnapshot): void {
  if (
    ['R', 'S'].includes(table.accessType?.toUpperCase() ?? '') ||
    (table.tableType && !['T', 'TABLE'].includes(table.tableType.toUpperCase()))
  ) {
    throw new Error('当前元数据表为系统表、只读表或视图，不支持写入数据');
  }
}

function validateTableDataPrimaryKey(
  table: MetadataTableSnapshot,
  primaryKey: DatabaseTableDataDeleteInput['primaryKey'],
): void {
  const fields = table.columns
    .filter((column) => column.isPrimaryKey)
    .map((column) => column.propertyName || column.name);
  if (fields.length === 0) throw new Error('当前表没有主键，不支持修改或删除数据');
  if (
    !primaryKey ||
    typeof primaryKey !== 'object' ||
    Array.isArray(primaryKey) ||
    Object.keys(primaryKey).length !== fields.length ||
    fields.some(
      (field) =>
        !Object.hasOwn(primaryKey, field) ||
        primaryKey[field] === '' ||
        !['string', 'number', 'boolean'].includes(typeof primaryKey[field]) ||
        (typeof primaryKey[field] === 'number' && !Number.isSafeInteger(primaryKey[field])),
    )
  ) {
    throw new Error('必须提供当前表全部主键，且主键值有效；大整数主键请使用文本');
  }
}

export async function createLocodeDatabaseTableData(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseTableDataCreateInput,
): Promise<Record<string, unknown>> {
  if (!api.createTableData) throw new Error('当前环境不支持新增表数据');
  const table = await requireTableDataMetadata(context, api, input);
  assertWritableTableData(table);
  const values = validateTableDataValues(table, input.values);
  return api.createTableData({ ...input, values });
}

export async function updateLocodeDatabaseTableData(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseTableDataUpdateInput,
): Promise<void> {
  if (!api.updateTableData) throw new Error('当前环境不支持修改表数据');
  const table = await requireTableDataMetadata(context, api, input);
  assertWritableTableData(table);
  validateTableDataPrimaryKey(table, input.primaryKey);
  const values = validateTableDataValues(table, input.values);
  for (const column of table.columns.filter((item) => item.isPrimaryKey)) {
    const field = column.propertyName || column.name;
    if (
      Object.hasOwn(values, field) ||
      (column.autoCreateCondition === 'A' &&
        ['C', 'U', 'S', 'W', 'F', 'O'].includes(column.autoCreateRule ?? ''))
    ) {
      throw new Error('不允许修改主键或使用始终自动生成的主键更新数据');
    }
  }
  if (Object.keys(values).length === 0) throw new Error('没有需要更新的字段');
  await api.updateTableData({ ...input, values });
}

export async function deleteLocodeDatabaseTableData(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseTableDataDeleteInput,
): Promise<void> {
  if (!api.deleteTableData) throw new Error('当前环境不支持删除表数据');
  const table = await requireTableDataMetadata(context, api, input);
  assertWritableTableData(table);
  validateTableDataPrimaryKey(table, input.primaryKey);
  await api.deleteTableData(input);
}

export async function syncLocodeDatabaseSingleTableMetadata(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseSingleTableMetadataSyncInput,
): Promise<DatabaseSchemaBundle | undefined> {
  const tableName = input.tableName.trim();
  if (!tableName) {
    throw new Error('缺少需要同步的表名');
  }

  const resource = await resolveResourceForDraft(context, api, input);
  if (!resource?.serviceId) {
    return undefined;
  }

  const applicationId = requireApplicationId(context);
  const cachedSchemaBundle = readCachedSchemaBundle(resource);
  const moduleResult = cachedSchemaBundle
    ? undefined
    : await readSchemaBundleFromModuleTableDesign(context, api, resource);
  const baseDocument =
    moduleResult?.document ?? createResourceBlankDocument(applicationId, resource);
  const baseSchemaBundle =
    cachedSchemaBundle ??
    moduleResult?.schemaBundle ??
    buildSchemaBundleFromSnapshots(resource, baseDocument);

  bumpSchemaVersion(resource.serviceId);
  useBackgroundTaskStore.getState().removeTask(getDatabaseDiffTaskId(resource.serviceId));

  const syncResult = await api.syncTables({
    databaseId: resource.serviceId,
    tableNames: [tableName],
  });
  clearMetadataTableOptionCache({
    ...(context.applicationId ? { applicationId: context.applicationId } : {}),
    resourceId: resource.serviceId,
  });

  const tableSchema =
    findSingleTableSchemaResult(syncResult.tables, tableName) ??
    (await api.readSingleTableSchema(resource, { tableName }));
  const document = applySingleTablePositionToDocument(baseDocument, tableName, input.position);

  const mergedSchemaBundle = applySingleTableSchemaToBundle(
    resource,
    baseSchemaBundle,
    tableName,
    tableSchema,
    input.position,
  );
  const layoutSchemaBundle = applyDocumentLayoutToSchemaBundle(mergedSchemaBundle, document);

  return await writeSchemaBundlePersistence(context, api, resource, layoutSchemaBundle, {
    document,
  });
}

export async function syncLocodeDatabaseMetadataTables(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseMetadataSyncInput,
): Promise<void> {
  const resource = await resolveResourceForDraft(context, api, input);
  if (!resource?.serviceId) {
    return;
  }

  const tableNames = Array.from(
    new Set(
      input.tableNames
        .map((tableName) => tableName.trim())
        .filter((tableName) => tableName.length > 0),
    ),
  );
  if (tableNames.length === 0) {
    throw new Error('缺少需要同步的表名');
  }

  const syncResult = await api.syncTables({
    databaseId: resource.serviceId,
    tableNames,
  });
  clearPhysicalSchemaCache(resource.serviceId);
  clearMetadataTableOptionCache({
    ...(context.applicationId ? { applicationId: context.applicationId } : {}),
    resourceId: resource.serviceId,
  });

  try {
    const applicationId = requireApplicationId(context);
    const cachedSchemaBundle = readCachedSchemaBundle(resource);
    const moduleResult = cachedSchemaBundle
      ? undefined
      : await readSchemaBundleFromModuleTableDesign(context, api, resource);
    const document = moduleResult?.document ?? createResourceBlankDocument(applicationId, resource);
    const baseSchemaBundle =
      cachedSchemaBundle ??
      moduleResult?.schemaBundle ??
      buildSchemaBundleFromSnapshots(resource, document);
    let mergedSchemaBundle = baseSchemaBundle;

    for (const tableName of tableNames) {
      const tableSchema =
        findSingleTableSchemaResult(syncResult.tables, tableName) ??
        (await api.readSingleTableSchema(resource, { tableName }));
      mergedSchemaBundle = applySingleTableSchemaToBundle(
        resource,
        mergedSchemaBundle,
        tableName,
        tableSchema,
      );
    }

    const layoutSchemaBundle = applyDocumentLayoutToSchemaBundle(mergedSchemaBundle, document);
    await writeSchemaBundlePersistence(context, api, resource, layoutSchemaBundle, {
      document,
    });
  } catch {
    // Metadata sync already succeeded; the next resource open or diff scan will rebuild local context.
  }
}

export async function createLocodeDatabaseDraftTable(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseDraftTableCreateInput,
): Promise<DatabaseSchemaBundle | undefined> {
  const tableName = input.tableName.trim();
  const tableLabelName = input.tableLabelName.trim();
  if (!tableName) {
    throw new Error('缺少表名');
  }
  if (!tableLabelName) {
    throw new Error('缺少表中文名');
  }

  const resource = await resolveResourceForDraft(context, api, input);
  if (!resource?.serviceId) {
    return undefined;
  }
  if (!api.createDraftTable) {
    throw new Error('当前后台资源 API 不支持创建表结构草稿');
  }
  const columns = normalizeDraftTableColumnsInput(input.columns);

  const cachedSchemaBundle = readCachedSchemaBundle(resource);
  const moduleResult = cachedSchemaBundle
    ? undefined
    : await readSchemaBundleFromModuleTableDesign(context, api, resource);
  const applicationId = requireApplicationId(context);
  const baseDocument =
    moduleResult?.document ?? createResourceBlankDocument(applicationId, resource);
  const baseSchemaBundle =
    cachedSchemaBundle ??
    moduleResult?.schemaBundle ??
    buildSchemaBundleFromSnapshots(resource, baseDocument);
  const normalizedTableName = normalizeTableLookupName(tableName);
  const hasDuplicateTable = [
    baseSchemaBundle.draft.tables,
    baseSchemaBundle.metadata.tables,
    baseSchemaBundle.physical.tables,
  ].some((tables) =>
    tables.some((table) => normalizeTableLookupName(table.tableName) === normalizedTableName),
  );
  if (hasDuplicateTable) {
    throw new Error(`表「${tableName}」已存在`);
  }

  const createdDraftTable = await api.createDraftTable({
    databaseId: resource.serviceId,
    tableName,
    tableLabelName,
    ...(input.tableComment?.trim() ? { tableComment: input.tableComment.trim() } : {}),
    columns,
    ...(input.indexes !== undefined ? { indexes: input.indexes } : {}),
    ...(input.position ? { position: input.position } : {}),
  });
  if (!createdDraftTable) {
    throw new Error('表结构草稿创建成功，但差异结果刷新失败，请手动重新 Diff。');
  }

  bumpSchemaVersion(resource.serviceId);
  useBackgroundTaskStore.getState().removeTask(getDatabaseDiffTaskId(resource.serviceId));

  const draftTable = {
    ...createdDraftTable,
    ...(input.position ? { position: input.position } : {}),
  };
  const mergedSchemaBundle = applyDraftTableToSchemaBundle(
    resource,
    baseSchemaBundle,
    tableName,
    draftTable,
  );
  const document = buildResourceDocumentFromSchemaBundle(
    applicationId,
    resource,
    mergedSchemaBundle,
    moduleResult?.document ?? baseDocument,
  );
  const layoutSchemaBundle = applyDocumentLayoutToSchemaBundle(mergedSchemaBundle, document);
  const persistedSchemaBundle = await writeSchemaBundlePersistence(
    context,
    api,
    resource,
    layoutSchemaBundle,
    { document },
  );
  cacheSchemaBundle(resource, persistedSchemaBundle);
  return persistedSchemaBundle;
}

export async function saveLocodeDatabaseDraftTableColumns(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseDraftTableColumnsSaveInput,
): Promise<DatabaseSchemaBundle | undefined> {
  const tableName = input.tableName.trim();
  if (!tableName) {
    throw new Error('缺少需要保存的表名');
  }

  const resource = await resolveResourceForDraft(context, api, input);
  if (!resource?.serviceId) {
    return undefined;
  }
  if (!api.saveDraftTableColumns) {
    throw new Error('当前后台资源 API 不支持保存表结构草稿');
  }
  const columns = normalizeDraftTableColumnsInput(input.columns);

  const cachedSchemaBundle = readCachedSchemaBundle(resource);
  const moduleResult = cachedSchemaBundle
    ? undefined
    : await readSchemaBundleFromModuleTableDesign(context, api, resource);
  const applicationId = requireApplicationId(context);
  const baseDocument =
    moduleResult?.document ?? createResourceBlankDocument(applicationId, resource);
  const baseSchemaBundle =
    cachedSchemaBundle ??
    moduleResult?.schemaBundle ??
    buildSchemaBundleFromSnapshots(resource, baseDocument);
  const draftTable = baseSchemaBundle.draft.tables.find(
    (table) => normalizeTableLookupName(table.tableName) === normalizeTableLookupName(tableName),
  );
  if (!draftTable?.id) {
    throw new Error(`表「${tableName}」没有表结构草稿，请先同步到元数据或创建草稿表。`);
  }

  const savedDraftTable = await api.saveDraftTableColumns({
    tableId: draftTable.id,
    columns,
    ...(input.indexes !== undefined ? { indexes: input.indexes } : {}),
  });

  bumpSchemaVersion(resource.serviceId);
  useBackgroundTaskStore.getState().removeTask(getDatabaseDiffTaskId(resource.serviceId));

  if (!savedDraftTable) {
    const schemaBundle = await api.scanSchemaBundle(resource, { concurrency: 4 });
    const persistedSchemaBundle = await writeSchemaBundlePersistence(
      context,
      api,
      resource,
      schemaBundle,
    );
    cacheSchemaBundle(resource, persistedSchemaBundle);
    return persistedSchemaBundle;
  }

  const mergedSchemaBundle = applyDraftTableToSchemaBundle(
    resource,
    baseSchemaBundle,
    tableName,
    savedDraftTable,
  );
  const document = buildResourceDocumentFromSchemaBundle(
    applicationId,
    resource,
    mergedSchemaBundle,
    moduleResult?.document ?? baseDocument,
  );
  const layoutSchemaBundle = applyDocumentLayoutToSchemaBundle(mergedSchemaBundle, document);
  const persistedSchemaBundle = await writeSchemaBundlePersistence(
    context,
    api,
    resource,
    layoutSchemaBundle,
    { document },
  );
  cacheSchemaBundle(resource, persistedSchemaBundle);
  return persistedSchemaBundle;
}

export async function updateLocodeDatabaseMetadataColumnBehavior(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseMetadataColumnBehaviorUpdateInput,
): Promise<DatabaseSchemaBundle | undefined> {
  const tableName = input.tableName.trim();
  const tableId = input.tableId.trim();
  const columnName = input.columnName.trim();
  if (!tableName || !tableId || !columnName) {
    throw new Error('缺少需要配置的元数据表或字段标识');
  }
  if (!api.updateMetadataColumn) {
    throw new Error('当前后台资源 API 不支持更新元数据字段配置');
  }
  const resource = await resolveResourceForDraft(context, api, input);
  if (!resource?.serviceId) {
    throw new Error('无法定位字段所属数据库资源');
  }

  const cachedSchemaBundle = readCachedSchemaBundle(resource);
  const moduleResult = cachedSchemaBundle
    ? undefined
    : await readSchemaBundleFromModuleTableDesign(context, api, resource);
  const applicationId = requireApplicationId(context);
  const baseDocument =
    moduleResult?.document ?? createResourceBlankDocument(applicationId, resource);
  const baseSchemaBundle =
    cachedSchemaBundle ??
    moduleResult?.schemaBundle ??
    buildSchemaBundleFromSnapshots(resource, baseDocument);
  const record = {
    // The backend updates a complete MetaColumn entity, including null fields. Preserve the
    // complete row returned by metadata reads and only whitelist the caller-editable behavior
    // fields below; otherwise structural values such as length/scale/primaryKey are erased.
    ...(isRecord(input.original) ? input.original : {}),
    ...pickMetadataColumnBehaviorPersistenceFields(input.values),
    tableId,
    columnName,
  };

  await api.updateMetadataColumn({ tableId, columnName, record });
  bumpSchemaVersion(resource.serviceId);
  useBackgroundTaskStore.getState().removeTask(getDatabaseDiffTaskId(resource.serviceId));
  clearMetadataTableOptionCache({
    ...(context.applicationId ? { applicationId: context.applicationId } : {}),
    resourceId: resource.serviceId,
  });

  const tableSchema = await api.readSingleTableSchema(resource, { tableName });
  const mergedSchemaBundle = applySingleTableSchemaToBundle(
    resource,
    baseSchemaBundle,
    tableName,
    tableSchema,
  );
  const document = buildResourceDocumentFromSchemaBundle(
    applicationId,
    resource,
    mergedSchemaBundle,
    moduleResult?.document ?? baseDocument,
  );
  const layoutSchemaBundle = applyDocumentLayoutToSchemaBundle(mergedSchemaBundle, document);
  const persistedSchemaBundle = await writeSchemaBundlePersistence(
    context,
    api,
    resource,
    layoutSchemaBundle,
    { document },
  );
  cacheSchemaBundle(resource, persistedSchemaBundle);
  return persistedSchemaBundle;
}

export async function previewLocodeDatabaseDraftTablePublishSql(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseTablePublishInput,
): Promise<string[]> {
  const tableId = input.tableId?.trim();
  if (!tableId) {
    throw new Error('缺少需要预览发布SQL的表ID');
  }
  if (!api.previewPublishTableSql) {
    throw new Error('当前后台资源 API 不支持预览发布SQL');
  }

  const resource = await resolveResourceForDraft(context, api, input);
  return api.previewPublishTableSql({
    tableId,
    ...(resource?.serviceId ? { databaseId: resource.serviceId } : {}),
  });
}

export async function publishLocodeDatabaseDraftTable(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseTablePublishInput,
): Promise<DatabaseSchemaBundle | undefined> {
  const tableId = input.tableId?.trim();
  if (!tableId) {
    throw new Error('缺少需要发布的表ID');
  }

  const resource = await resolveResourceForDraft(context, api, input);
  if (!resource?.serviceId) {
    await api.publishTable({
      tableId,
    });
    return undefined;
  }

  const applicationId = requireApplicationId(context);
  const cachedSchemaBundle = readCachedSchemaBundle(resource);
  const moduleResult = cachedSchemaBundle
    ? undefined
    : await readSchemaBundleFromModuleTableDesign(context, api, resource);
  const baseDocument =
    moduleResult?.document ?? createResourceBlankDocument(applicationId, resource);
  const baseSchemaBundle =
    cachedSchemaBundle ??
    moduleResult?.schemaBundle ??
    buildSchemaBundleFromSnapshots(resource, baseDocument);
  const tableName =
    input.tableName?.trim() ||
    findSnapshotTableById(baseSchemaBundle.draft.tables, tableId)?.tableName ||
    findSnapshotTableById(baseSchemaBundle.metadata.tables, tableId)?.tableName ||
    findSnapshotTableById(baseSchemaBundle.physical.tables, tableId)?.tableName;
  if (!tableName) {
    throw new Error('缺少需要发布的表名，无法刷新当前表结构。');
  }

  await api.publishTable({
    tableId,
    databaseId: resource.serviceId,
  });

  bumpSchemaVersion(resource.serviceId);
  useBackgroundTaskStore.getState().removeTask(getDatabaseDiffTaskId(resource.serviceId));
  clearMetadataTableOptionCache({
    ...(context.applicationId ? { applicationId: context.applicationId } : {}),
    resourceId: resource.serviceId,
  });

  const tableSchema = await api.readSingleTableSchema(resource, { tableName });
  const mergedSchemaBundle = applySingleTableSchemaToBundle(
    resource,
    baseSchemaBundle,
    tableName,
    tableSchema,
  );
  const document = buildResourceDocumentFromSchemaBundle(
    applicationId,
    resource,
    mergedSchemaBundle,
    moduleResult?.document ?? baseDocument,
  );
  const layoutSchemaBundle = applyDocumentLayoutToSchemaBundle(mergedSchemaBundle, document);
  const persistedSchemaBundle = await writeSchemaBundlePersistence(
    context,
    api,
    resource,
    layoutSchemaBundle,
    { document },
  );
  cacheSchemaBundle(resource, persistedSchemaBundle);
  return persistedSchemaBundle;
}

export async function getLocodeDatabaseResourceDetail(
  _context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: { resourceId: string },
): Promise<DatabaseResourceDetail> {
  return await api.getResourceDetail(input);
}

export async function testLocodeDatabaseResourceConnection(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceCreateInput,
): Promise<void> {
  const topUnit = requireTopUnit(context);
  await api.testConnection({
    ...input,
    topUnit,
  });
}

/**
 * 新建数据库资源。后端创建成功后会自动创建应用级 tableDesign 设计文档，
 * 前端无需额外落草稿；此处仅失效绑定资源选项缓存。
 */
export async function createLocodeDatabaseResourceEntry(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceCreateInput,
): Promise<DatabaseResourceSummary> {
  const topUnit = requireTopUnit(context);
  const createdResource = await api.createResource({
    ...input,
    topUnit,
  });
  clearBoundResourceOptionCache(context.applicationId);
  return createdResource;
}

export async function updateLocodeDatabaseResource(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceUpdateInput,
): Promise<DatabaseResourceSummary> {
  const topUnit = requireTopUnit(context);
  const updatedResource = await updateLocodeDatabaseResourceWorkflow(api, {
    topUnit,
    resource: input,
  });
  clearPhysicalSchemaCache(updatedResource.serviceId);
  clearBoundResourceOptionCache(context.applicationId);
  clearMetadataTableOptionCache({
    ...(context.applicationId ? { applicationId: context.applicationId } : {}),
    resourceId: updatedResource.serviceId,
  });
  return updatedResource;
}
