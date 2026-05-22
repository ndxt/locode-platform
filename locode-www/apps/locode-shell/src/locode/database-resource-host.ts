import type { PluginFileSystemService, PluginPersistenceService } from '@shenbi/editor-plugin-api';
import { useBackgroundTaskStore } from '@shenbi/editor-ui';
import type {
  ContextValueSchema,
  ContractCommandEnumOption,
  ContractCommandEnumResult,
} from '@shenbi/schema';
import {
  cloneDatabaseSchemaBundle,
  cloneDraftDatabaseSnapshot,
  cloneMetadataDatabaseSnapshot,
  clonePhysicalDatabaseSnapshot,
  computePhysicalDrift,
  createBlankDatabaseDocument,
  createDatabaseSchemaBundle,
  createEmptyDraftDatabaseSnapshot,
  createEmptyMetadataDatabaseSnapshot,
  createEmptyPhysicalDatabaseSnapshot,
  type DatabaseResourceBindInput,
  type DatabaseDiffScanEnqueueInput,
  type DatabaseDiffScanResult,
  type DatabaseTableDataReadInput,
  type DatabaseTableDataReadResult,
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
  normalizeDatabaseDocument,
  syncDocumentWithSchemaBundle,
  type DatabaseResourceCreateInput,
  type DatabaseResourceDetail,
  type DatabaseResourceListItem,
  type DatabaseResourceListResult,
  type DatabaseResourceReferenceListResult,
  type DatabaseResourceSummary,
  type DatabaseResourceUnbindInput,
  type DatabaseResourceUpdateInput,
  type DraftTableSnapshot,
  type MetadataDatabaseSnapshot,
  type MetadataTableSnapshot,
  type PhysicalDatabaseSnapshot,
  type PhysicalDriftResult,
  type DraftDatabaseSnapshot,
  type PhysicalTableSnapshot,
} from '@shenbi/editor-plugin-database-er';
import {
  bindExistingLocodeDatabaseResourceWorkflow,
  createAndBindLocodeDatabaseResourceWorkflow,
  getLocodeDatabaseResourceModuleId,
  type LocodeDatabaseModuleTableDesignGraph,
  type LocodeDatabaseModuleTableDesignSnapshot,
  type LocodeDatabaseMetadataTableSchemaInput,
  type LocodeDatabaseMetadataTableOption,
  type LocodeDatabaseSingleTableSchemaResult,
  updateLocodeDatabaseResourceWorkflow,
  type LocodeDatabaseResourceApi,
} from './database-resources';
import {
  findLocodeDatabaseDraftBindingByFileId,
  findLocodeDatabaseDraftBindingByServiceId,
  getLocodeDatabaseDbSnapshotFileName,
  getLocodeDatabaseDraftFileName,
  getLocodeDatabaseMetaSnapshotFileName,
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
const METADATA_TABLE_SCHEMA_CACHE_VERSION = 'property-key-v2';
const DB_SNAPSHOT_SIDECAR_TYPE = 'database-er-db-snapshot';
const META_SNAPSHOT_SIDECAR_TYPE = 'database-er-meta-snapshot';
const SCHEMA_SNAPSHOT_SIDECAR_VERSION = 1;

interface DbSnapshotSidecarContent {
  type: typeof DB_SNAPSHOT_SIDECAR_TYPE;
  version: typeof SCHEMA_SNAPSHOT_SIDECAR_VERSION;
  resourceId: string;
  resourceName: string;
  scannedAt: string;
  snapshot: PhysicalDatabaseSnapshot;
}

interface MetaSnapshotSidecarContent {
  type: typeof META_SNAPSHOT_SIDECAR_TYPE;
  version: typeof SCHEMA_SNAPSHOT_SIDECAR_VERSION;
  resourceId: string;
  resourceName: string;
  scannedAt: string;
  snapshot: MetadataDatabaseSnapshot;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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
  return `${applicationId}:${resourceId?.trim() || '__all__'}`;
}

function getMetadataTableSchemaCacheKey(
  applicationId: string,
  tableId: string,
  resourceId?: string,
): string {
  return `${applicationId}:${resourceId?.trim() || '__all__'}:${tableId}:${METADATA_TABLE_SCHEMA_CACHE_VERSION}`;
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
      const [keyApplicationId, keyResourceId] = key.split(':', 2);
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
    moduleId: getLocodeDatabaseResourceModuleId(applicationId, serviceId),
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
    document.locodeResource?.moduleId === locodeResource.moduleId &&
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
    dbSnapshotFileId?: string;
    metaSnapshotFileId?: string;
  },
): LocodeDatabaseDraftBinding {
  return {
    applicationId,
    fileId,
    ...(options?.dbSnapshotFileId ? { dbSnapshotFileId: options.dbSnapshotFileId } : {}),
    ...(options?.metaSnapshotFileId ? { metaSnapshotFileId: options.metaSnapshotFileId } : {}),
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

function isDatabaseSnapshotFileOption(option: FileOptionLike): boolean {
  return getFileOptionNameCandidates(option)
    .map((candidate) => getFileOptionBaseName(candidate))
    .some((candidate) => isLocodeDatabaseSnapshotFileName(candidate));
}

function findLegacyDraftFileId(
  fileOptions: readonly FileOptionLike[],
  serviceId: string,
): string | undefined {
  const expectedName = getLocodeDatabaseDraftFileName(serviceId);
  return fileOptions.find((option) =>
    getFileOptionNameCandidates(option)
      .map((candidate) => getFileOptionBaseName(candidate))
      .some((candidate) => candidate === expectedName),
  )?.rawValue;
}

function extractLegacyDraftServiceId(option: FileOptionLike): string | undefined {
  if (isDatabaseSnapshotFileOption(option)) {
    return undefined;
  }
  const prefix = getLocodeDatabaseDraftFileName('');
  for (const candidate of getFileOptionNameCandidates(option)) {
    const baseName = getFileOptionBaseName(candidate);
    if (baseName.startsWith(prefix) && baseName.length > prefix.length) {
      return baseName.slice(prefix.length);
    }
  }
  return undefined;
}

async function readNormalizedDatabaseDocument(
  filesystem: PluginFileSystemService,
  fileId: string,
  fallbackName: string,
): Promise<DatabaseERDocument | undefined> {
  const content = await filesystem.readFile(fileId).catch(() => undefined);
  return content ? normalizeDatabaseDocument(content, fallbackName) : undefined;
}

async function collectDocumentResourceDraftFileIds(
  filesystem: PluginFileSystemService,
  applicationId: string,
  fileOptions: readonly FileOptionLike[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  for (const option of fileOptions) {
    if (isDatabaseSnapshotFileOption(option)) {
      continue;
    }
    const document = await readNormalizedDatabaseDocument(filesystem, option.rawValue, option.label);
    const locodeResource = document?.locodeResource;
    if (
      locodeResource?.applicationId === applicationId &&
      locodeResource.serviceId &&
      !result.has(locodeResource.serviceId)
    ) {
      result.set(locodeResource.serviceId, option.rawValue);
    }
  }
  return result;
}

async function findDraftFileIdByDocumentResource(
  filesystem: PluginFileSystemService,
  applicationId: string,
  serviceId: string,
  fileOptions: readonly FileOptionLike[],
): Promise<string | undefined> {
  const fileIdsByServiceId = await collectDocumentResourceDraftFileIds(
    filesystem,
    applicationId,
    fileOptions,
  );
  return fileIdsByServiceId.get(serviceId);
}

function buildResourceSummaryFromDocument(
  document: DatabaseERDocument,
  fallbackServiceId: string,
): DatabaseResourceSummary {
  const locodeResource = document.locodeResource;
  const serviceId = locodeResource?.serviceId || fallbackServiceId;
  const serviceName = locodeResource?.serviceName || document.name || serviceId;
  const dbtype = mapDocumentDatabaseTypeToBackendDatabaseType(document.databaseType);
  return {
    serviceId,
    serviceName,
    ...(dbtype ? { dbtype } : {}),
  };
}

function cloneValidPhysicalSnapshot(value: unknown): PhysicalDatabaseSnapshot | undefined {
  if (!isRecord(value) || !Array.isArray(value.tables)) {
    return undefined;
  }
  try {
    return clonePhysicalDatabaseSnapshot(value as unknown as PhysicalDatabaseSnapshot);
  } catch {
    return undefined;
  }
}

function cloneValidMetadataSnapshot(value: unknown): MetadataDatabaseSnapshot | undefined {
  if (!isRecord(value) || !Array.isArray(value.tables)) {
    return undefined;
  }
  try {
    return cloneMetadataDatabaseSnapshot(value as unknown as MetadataDatabaseSnapshot);
  } catch {
    return undefined;
  }
}

function parseDbSnapshotSidecarContent(content: unknown): DbSnapshotSidecarContent | undefined {
  if (
    !isRecord(content) ||
    content.type !== DB_SNAPSHOT_SIDECAR_TYPE ||
    content.version !== SCHEMA_SNAPSHOT_SIDECAR_VERSION
  ) {
    return undefined;
  }

  const snapshot = cloneValidPhysicalSnapshot(content.snapshot);
  if (!snapshot) {
    return undefined;
  }

  return {
    type: DB_SNAPSHOT_SIDECAR_TYPE,
    version: SCHEMA_SNAPSHOT_SIDECAR_VERSION,
    resourceId: typeof content.resourceId === 'string' ? content.resourceId : snapshot.id,
    resourceName: typeof content.resourceName === 'string' ? content.resourceName : snapshot.name,
    scannedAt:
      typeof content.scannedAt === 'string' && content.scannedAt.trim()
        ? content.scannedAt.trim()
        : new Date(0).toISOString(),
    snapshot,
  };
}

function parseMetaSnapshotSidecarContent(content: unknown): MetaSnapshotSidecarContent | undefined {
  if (
    !isRecord(content) ||
    content.type !== META_SNAPSHOT_SIDECAR_TYPE ||
    content.version !== SCHEMA_SNAPSHOT_SIDECAR_VERSION
  ) {
    return undefined;
  }

  const snapshot = cloneValidMetadataSnapshot(content.snapshot);
  if (!snapshot) {
    return undefined;
  }

  return {
    type: META_SNAPSHOT_SIDECAR_TYPE,
    version: SCHEMA_SNAPSHOT_SIDECAR_VERSION,
    resourceId: typeof content.resourceId === 'string' ? content.resourceId : snapshot.id,
    resourceName: typeof content.resourceName === 'string' ? content.resourceName : snapshot.name,
    scannedAt:
      typeof content.scannedAt === 'string' && content.scannedAt.trim()
        ? content.scannedAt.trim()
        : new Date(0).toISOString(),
    snapshot,
  };
}

function buildDbSnapshotSidecarContent(
  resource: DatabaseResourceSummary,
  snapshot: PhysicalDatabaseSnapshot,
  scannedAt: string,
): DbSnapshotSidecarContent {
  return {
    type: DB_SNAPSHOT_SIDECAR_TYPE,
    version: SCHEMA_SNAPSHOT_SIDECAR_VERSION,
    resourceId: resource.serviceId,
    resourceName: resource.serviceName,
    scannedAt,
    snapshot: clonePhysicalDatabaseSnapshot(snapshot),
  };
}

function buildMetaSnapshotSidecarContent(
  resource: DatabaseResourceSummary,
  snapshot: MetadataDatabaseSnapshot,
  scannedAt: string,
): MetaSnapshotSidecarContent {
  return {
    type: META_SNAPSHOT_SIDECAR_TYPE,
    version: SCHEMA_SNAPSHOT_SIDECAR_VERSION,
    resourceId: resource.serviceId,
    resourceName: resource.serviceName,
    scannedAt,
    snapshot: cloneMetadataDatabaseSnapshot(snapshot),
  };
}

function buildSchemaBundleFromSidecarSnapshots(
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
  const schemaBundle = buildSchemaBundleFromSidecarSnapshots(resource, document, {
    ...(tableDesign.format === 'unified' ? { draft: tableDesign.draft } : {}),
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
  if (tableDesign.format === 'unified') {
    return tableDesign.graph;
  }
  return tableDesign.metadata.tables.length > 0
    ? tableDesign.metadataGraph
    : tableDesign.physicalGraph;
}

function buildDocumentFromModuleTableDesign(
  document: DatabaseERDocument,
  schemaBundle: DatabaseSchemaBundle,
  tableDesign: LocodeDatabaseModuleTableDesignSnapshot,
): DatabaseERDocument {
  if (tableDesign.format === 'legacy') {
    return document;
  }

  const graph = selectModuleTableDesignGraph(tableDesign);
  const useGraphNodeIds = tableDesign.format === 'unified';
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
      ...(relation.relationType ? { data: { relationType: relation.relationType } } : {}),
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
      const { groupId: _groupId, ...tableWithoutGroup } = nextTable;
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

async function readSchemaBundleFromSidecars(
  context: LocodeDatabaseCommandContext,
  resource: DatabaseResourceSummary,
  document: DatabaseERDocument,
): Promise<DatabaseSchemaBundle | undefined> {
  if (!context.applicationId || !context.persistence || !context.filesystem) {
    return undefined;
  }

  const binding = await findLocodeDatabaseDraftBindingByServiceId(
    context.persistence,
    context.applicationId,
    resource.serviceId,
  );
  if (!binding?.dbSnapshotFileId && !binding?.metaSnapshotFileId) {
    return undefined;
  }

  const [dbSidecar, metaSidecar] = await Promise.all([
    binding.dbSnapshotFileId
      ? context.filesystem
          .readFile(binding.dbSnapshotFileId)
          .then(parseDbSnapshotSidecarContent)
          .catch(() => undefined)
      : Promise.resolve(undefined),
    binding.metaSnapshotFileId
      ? context.filesystem
          .readFile(binding.metaSnapshotFileId)
          .then(parseMetaSnapshotSidecarContent)
          .catch(() => undefined)
      : Promise.resolve(undefined),
  ]);

  if (!dbSidecar && !metaSidecar) {
    return undefined;
  }

  const sidecarOptions: {
    physical?: PhysicalDatabaseSnapshot;
    metadata?: MetadataDatabaseSnapshot;
    scannedAt?: string;
  } = {};
  if (dbSidecar) {
    sidecarOptions.physical = dbSidecar.snapshot;
  }
  if (metaSidecar) {
    sidecarOptions.metadata = metaSidecar.snapshot;
  }
  const scannedAt = dbSidecar?.scannedAt ?? metaSidecar?.scannedAt;
  if (scannedAt) {
    sidecarOptions.scannedAt = scannedAt;
  }

  const schemaBundle = buildSchemaBundleFromSidecarSnapshots(resource, document, sidecarOptions);
  cacheSchemaBundle(resource, schemaBundle);
  return schemaBundle;
}

async function writeOrCreateSnapshotFile(
  filesystem: PluginFileSystemService,
  fileId: string | undefined,
  fileName: string,
  content: DbSnapshotSidecarContent | MetaSnapshotSidecarContent,
): Promise<string> {
  if (fileId) {
    try {
      await filesystem.writeFile(fileId, content as unknown as Record<string, unknown>);
      return fileId;
    } catch {
      // fall through and recreate the hidden sidecar if the stored id is stale
    }
  }
  return await filesystem.createFile(fileName, 'db', content as unknown as Record<string, unknown>);
}

async function writeSchemaBundleSidecars(
  context: LocodeDatabaseCommandContext,
  resource: DatabaseResourceSummary,
  schemaBundle: DatabaseSchemaBundle,
): Promise<DatabaseSchemaBundle> {
  const applicationId = requireApplicationId(context);
  const filesystem = requireFilesystem(context);
  const persistence = requirePersistence(context);
  const { fileId, document } = await ensureLocodeDatabaseResourceDraft(context, resource);
  const binding = await findLocodeDatabaseDraftBindingByServiceId(
    persistence,
    applicationId,
    resource.serviceId,
  );

  const scannedAt = schemaBundle.scannedAt;
  const dbSnapshotFileId = await writeOrCreateSnapshotFile(
    filesystem,
    binding?.dbSnapshotFileId,
    getLocodeDatabaseDbSnapshotFileName(resource.serviceId),
    buildDbSnapshotSidecarContent(resource, schemaBundle.physical, scannedAt),
  );
  const metaSnapshotFileId = await writeOrCreateSnapshotFile(
    filesystem,
    binding?.metaSnapshotFileId,
    getLocodeDatabaseMetaSnapshotFileName(resource.serviceId),
    buildMetaSnapshotSidecarContent(resource, schemaBundle.metadata, scannedAt),
  );

  await upsertLocodeDatabaseDraftBinding(
    persistence,
    buildDraftBinding(applicationId, fileId, resource, {
      dbSnapshotFileId,
      metaSnapshotFileId,
    }),
  );

  const persistedBundle = buildSchemaBundleFromSidecarSnapshots(resource, document, {
    draft: schemaBundle.draft,
    physical: schemaBundle.physical,
    metadata: schemaBundle.metadata,
    scannedAt,
  });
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
  const { document: storedDocument } = await ensureLocodeDatabaseResourceDraft(context, resource);
  const document = options?.document ?? storedDocument;
  await api.writeResourceTableDesign?.({
    applicationId,
    resource,
    schemaBundle,
    document,
  });
  return await writeSchemaBundleSidecars(context, resource, schemaBundle);
}

async function readSchemaBundleFromModuleTableDesign(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  resource: DatabaseResourceSummary,
  draft: { fileId: string; document: DatabaseERDocument },
): Promise<{ schemaBundle: DatabaseSchemaBundle; document: DatabaseERDocument } | undefined> {
  if (!context.applicationId || !api.readResourceTableDesign) {
    return undefined;
  }
  await api.ensureResourceModule?.({
    applicationId: context.applicationId,
    ...(context.topUnit ? { topUnit: context.topUnit } : {}),
    resource,
  });
  const tableDesign = await api.readResourceTableDesign({
    applicationId: context.applicationId,
    resource,
  });
  if (!tableDesign) {
    return undefined;
  }
  let document = draft.document;
  let schemaBundle = buildSchemaBundleFromModuleTableDesign(resource, document, tableDesign);
  if (tableDesign.format !== 'legacy') {
    document = buildDocumentFromModuleTableDesign(document, schemaBundle, tableDesign);
    await requireFilesystem(context).writeFile(
      draft.fileId,
      document as unknown as Record<string, unknown>,
    );
    schemaBundle = buildSchemaBundleFromModuleTableDesign(resource, document, tableDesign);
  }
  return {
    schemaBundle: await writeSchemaBundleSidecars(context, resource, schemaBundle),
    document,
  };
}

function getScanErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return '物理表读取失败，可稍后重试';
}

function createPhysicalOnlyDrift(physical: PhysicalDatabaseSnapshot): PhysicalDriftResult {
  return {
    tables: physical.tables.map((table) => ({
      tableName: table.tableName,
      status: 'physical_only' as const,
      physicalTable: {
        ...table,
        position: { ...table.position },
        columns: table.columns.map((column) => ({ ...column })),
      },
      columns: table.columns.map((column) => ({
        columnName: column.name,
        status: 'physical_only' as const,
        physicalColumn: { ...column },
      })),
      columnDriftCount: table.columns.length,
    })),
    matchedCount: 0,
    metadataMissingCount: 0,
    physicalOnlyCount: physical.tables.length,
    driftedTableCount: physical.tables.length,
    driftedColumnCount: physical.tables.reduce((sum, table) => sum + table.columns.length, 0),
  };
}

function createShallowSchemaBundle(
  resource: DatabaseResourceSummary,
  physical: PhysicalDatabaseSnapshot,
) {
  const databaseType = mapBackendDatabaseTypeToDatabaseType(resource.dbtype);
  return createDatabaseSchemaBundle({
    draft: createEmptyDraftDatabaseSnapshot({
      id: resource.serviceId,
      name: resource.serviceName,
      databaseType,
    }),
    metadata: createEmptyMetadataDatabaseSnapshot({
      id: resource.serviceId,
      name: resource.serviceName,
      databaseType,
    }),
    physical,
    physicalDrift: createPhysicalOnlyDrift(physical),
  });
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
  let fileId = binding && existingFileIds.has(binding.fileId) ? binding.fileId : undefined;
  if (!fileId) {
    fileId = await findDraftFileIdByDocumentResource(
      filesystem,
      applicationId,
      resource.serviceId,
      fileOptions,
    );
  }
  if (!fileId) {
    fileId = findLegacyDraftFileId(fileOptions, resource.serviceId);
  }

  const blankDocument = syncDraftDocumentMetadata(
    createBlankDatabaseDocument(
      resource.serviceName,
      mapBackendDatabaseTypeToDatabaseType(resource.dbtype),
    ),
    applicationId,
    resource,
  );

  let document = blankDocument;
  let shouldWriteDocument = false;
  if (fileId) {
    const content = await filesystem.readFile(fileId).catch(() => undefined);
    if (content) {
      const normalizedDocument = normalizeDatabaseDocument(content, resource.serviceName);
      document = syncDraftDocumentMetadata(normalizedDocument, applicationId, resource);
      shouldWriteDocument = document !== normalizedDocument;
    } else {
      document = blankDocument;
      shouldWriteDocument = true;
    }
  } else {
    fileId = await filesystem.createFile(
      getLocodeDatabaseDraftFileName(resource.serviceId),
      'db',
      blankDocument as unknown as Record<string, unknown>,
    );
  }

  if (shouldWriteDocument) {
    await filesystem.writeFile(fileId, document as unknown as Record<string, unknown>);
  }

  await upsertLocodeDatabaseDraftBinding(
    persistence,
    buildDraftBinding(applicationId, fileId, resource, {
      ...(binding?.dbSnapshotFileId ? { dbSnapshotFileId: binding.dbSnapshotFileId } : {}),
      ...(binding?.metaSnapshotFileId ? { metaSnapshotFileId: binding.metaSnapshotFileId } : {}),
    }),
  );

  return {
    fileId,
    document,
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

  const applicationId = requireApplicationId(context);
  const persistence = requirePersistence(context);
  const binding = await findLocodeDatabaseDraftBindingByFileId(
    persistence,
    applicationId,
    input.fileId,
  );
  if (binding) {
    return buildStoredResourceSummary(binding);
  }

  const filesystem = context.filesystem;
  if (!filesystem) {
    return undefined;
  }

  const fileOptions = getAvailableDatabaseFileOptions(filesystem);
  const matchedOption = fileOptions.find((option) => option.rawValue === input.fileId);
  const document = await readNormalizedDatabaseDocument(
    filesystem,
    input.fileId,
    matchedOption?.label ?? input.fileId,
  );
  if (document?.locodeResource?.applicationId === applicationId) {
    return buildResourceSummaryFromDocument(document, document.locodeResource.serviceId);
  }

  if (matchedOption) {
    const legacyServiceId = extractLegacyDraftServiceId(matchedOption);
    if (legacyServiceId) {
      return buildResourceSummaryFromDocument(
        document ?? createBlankDatabaseDocument(legacyServiceId),
        legacyServiceId,
      );
    }
  }

  return undefined;
}

async function resolveDraftFileId(
  context: LocodeDatabaseCommandContext,
  resource: DatabaseResourceSummary,
  fileId?: string,
): Promise<string | undefined> {
  if (fileId) {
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
  if (binding?.fileId) {
    return binding.fileId;
  }
  if (!context.filesystem) {
    return undefined;
  }
  const fileOptions = getAvailableDatabaseFileOptions(context.filesystem);
  return (
    (await findDraftFileIdByDocumentResource(
      context.filesystem,
      context.applicationId,
      resource.serviceId,
      fileOptions,
    )) ?? findLegacyDraftFileId(fileOptions, resource.serviceId)
  );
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

  if (!schemaBundle && !options?.scanError) {
    schemaBundle = await readSchemaBundleFromSidecars(context, resource, document);
    if (schemaBundle) {
      schemaBundleSource = 'sidecar';
    }
  }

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

  const resources = await api.listResources({ applicationId: context.applicationId });
  if (context.topUnit) {
    await api.syncResourceModules?.({
      applicationId: context.applicationId,
      topUnit: context.topUnit,
      resources,
    });
  }
  const items: DatabaseResourceListItem[] =
    context.persistence && context.filesystem
      ? await (async () => {
          const bindings = await listLocodeDatabaseDraftBindings(
            context.persistence!,
            context.applicationId!,
          );
          const fileOptions = getAvailableDatabaseFileOptions(context.filesystem!);
          const existingFileIds = new Set(fileOptions.map((item) => item.rawValue));
          const bindingByServiceId = new Map(
            bindings.map((binding) => [binding.serviceId, binding]),
          );
          const documentFileIdsByServiceId = await collectDocumentResourceDraftFileIds(
            context.filesystem!,
            context.applicationId!,
            fileOptions,
          );

          return resources.map((resource) => {
            const binding = bindingByServiceId.get(resource.serviceId);
            const draftFileId =
              binding && existingFileIds.has(binding.fileId)
                ? binding.fileId
                : (documentFileIdsByServiceId.get(resource.serviceId) ??
                  findLegacyDraftFileId(fileOptions, resource.serviceId));
            return {
              ...resource,
              ...(draftFileId ? { draftFileId } : {}),
            };
          });
        })()
      : resources;

  return {
    resources: items,
    canCreate: !disabledReason,
    ...(disabledReason ? { disabledReason } : {}),
  };
}

export async function listLocodeReferenceableDatabaseResources(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
): Promise<DatabaseResourceReferenceListResult> {
  const disabledReason = buildDisabledReason(context);
  if (!context.applicationId || !context.topUnit) {
    return {
      resources: [],
      canBind: false,
      ...(disabledReason ? { disabledReason } : {}),
    };
  }

  const [allResources, boundResources] = await Promise.all([
    api.listAllResources({ topUnit: context.topUnit }),
    api.listResources({ applicationId: context.applicationId }),
  ]);
  const boundIds = new Set(boundResources.map((resource) => resource.serviceId));

  return {
    resources: allResources.filter((resource) => !boundIds.has(resource.serviceId)),
    canBind: !disabledReason,
    ...(disabledReason ? { disabledReason } : {}),
  };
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
    metadataTableOptionSuccessReads.set(cacheKey, result);
    return result;
  })();

  metadataTableOptionInflightReads.set(cacheKey, request);
  try {
    return cloneCommandEnumResult(await request);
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
    metadataTableSchemaSuccessReads.set(cacheKey, schema);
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

  const draft = await ensureLocodeDatabaseResourceDraft(context, resource);
  if (!input.refreshSchemaBundle && api.readResourceTableDesign) {
    const moduleResult = await readSchemaBundleFromModuleTableDesign(context, api, resource, draft);
    if (moduleResult) {
      return await finalizeDraftOpen(context, resource, {
        ...(input.openTab !== undefined ? { openTab: input.openTab } : {}),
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
        ...(input.openTab !== undefined ? { openTab: input.openTab } : {}),
        schemaBundle: cachedSchemaBundle,
        schemaBundleSource: authoritativeSchemaSuccessReads.has(resource.serviceId)
          ? 'cached'
          : 'shallow',
      });
    }
  }

  if (api.readResourceTableDesign && api.writeResourceTableDesign) {
    try {
      const schemaBundle = await api.scanSchemaBundle(resource, { concurrency: 4 });
      const persistedSchemaBundle = await writeSchemaBundlePersistence(
        context,
        api,
        resource,
        schemaBundle,
      );
      return await finalizeDraftOpen(context, resource, {
        ...(input.openTab !== undefined ? { openTab: input.openTab } : {}),
        schemaBundle: persistedSchemaBundle,
        schemaBundleSource: 'module',
      });
    } catch (error) {
      return await finalizeDraftOpen(context, resource, {
        ...(input.openTab !== undefined ? { openTab: input.openTab } : {}),
        scanError: getScanErrorMessage(error),
      });
    }
  }

  return await finalizeDraftOpen(context, resource, {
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
    return await existingRequest;
  }

  if (input.force) {
    authoritativeSchemaSuccessReads.delete(serviceId);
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

  const draft = await ensureLocodeDatabaseResourceDraft(context, resource);
  const moduleResult = await readSchemaBundleFromModuleTableDesign(context, api, resource, draft);
  if (moduleResult) {
    return moduleResult.schemaBundle;
  }
  return await readSchemaBundleFromSidecars(context, resource, draft.document);
}

export async function persistLocodeDatabaseResourceTableDesign(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseSchemaBundleReadInput,
): Promise<void> {
  const resource = await resolveResourceForDraft(context, api, input);
  if (!resource?.serviceId || !api.writeResourceTableDesign) {
    return;
  }

  const applicationId = requireApplicationId(context);
  const draft = await ensureLocodeDatabaseResourceDraft(context, resource);
  const schemaBundle =
    readCachedSchemaBundle(resource) ??
    (await readSchemaBundleFromSidecars(context, resource, draft.document));
  if (!schemaBundle) {
    return;
  }

  const nextSchemaBundle = applyDocumentLayoutToSchemaBundle(schemaBundle, draft.document);
  const persistedSchemaBundle = await writeSchemaBundleSidecars(
    context,
    resource,
    nextSchemaBundle,
  );
  await api.ensureResourceModule?.({
    applicationId,
    ...(context.topUnit ? { topUnit: context.topUnit } : {}),
    resource,
  });
  await api.writeResourceTableDesign({
    applicationId,
    resource,
    schemaBundle: persistedSchemaBundle,
    document: draft.document,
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

  const positions = (Array.isArray(input.positions) ? input.positions : []).filter(
    (item) =>
      typeof item.tableName === 'string' &&
      item.tableName.trim() &&
      (item.source === 'metadata' || item.source === 'physical') &&
      isValidProjectionPosition(item.position),
  );
  if (positions.length === 0) {
    return;
  }

  const applicationId = requireApplicationId(context);
  const filesystem = requireFilesystem(context);
  const persistence = requirePersistence(context);
  const binding = await findLocodeDatabaseDraftBindingByServiceId(
    persistence,
    applicationId,
    resource.serviceId,
  );
  if (!binding?.dbSnapshotFileId && !binding?.metaSnapshotFileId) {
    return;
  }

  const physicalPositions = new Map(
    positions
      .filter((item) => item.source === 'physical')
      .map((item) => [normalizeTableLookupName(item.tableName), item.position]),
  );
  const metadataPositions = new Map(
    positions
      .filter((item) => item.source === 'metadata')
      .map((item) => [normalizeTableLookupName(item.tableName), item.position]),
  );
  let hasChanges = false;

  if (binding.dbSnapshotFileId && physicalPositions.size > 0) {
    const dbSidecar = await filesystem
      .readFile(binding.dbSnapshotFileId)
      .then(parseDbSnapshotSidecarContent)
      .catch(() => undefined);
    if (dbSidecar) {
      let hasDbPositionChange = false;
      const physicalSnapshot: PhysicalDatabaseSnapshot = {
        ...dbSidecar.snapshot,
        tables: dbSidecar.snapshot.tables.map((table) => {
          const position = physicalPositions.get(normalizeTableLookupName(table.tableName));
          if (!position || (table.position.x === position.x && table.position.y === position.y)) {
            return table;
          }
          hasDbPositionChange = true;
          return {
            ...table,
            position: { ...position },
          };
        }),
      };
      if (hasDbPositionChange) {
        hasChanges = true;
        await filesystem.writeFile(binding.dbSnapshotFileId, {
          ...dbSidecar,
          snapshot: clonePhysicalDatabaseSnapshot(physicalSnapshot),
        } as unknown as Record<string, unknown>);
      }
    }
  }

  if (binding.metaSnapshotFileId && metadataPositions.size > 0) {
    const metaSidecar = await filesystem
      .readFile(binding.metaSnapshotFileId)
      .then(parseMetaSnapshotSidecarContent)
      .catch(() => undefined);
    if (metaSidecar) {
      let hasMetaPositionChange = false;
      const metadataSnapshot: MetadataDatabaseSnapshot = {
        ...metaSidecar.snapshot,
        tables: metaSidecar.snapshot.tables.map((table) => {
          const position = metadataPositions.get(normalizeTableLookupName(table.tableName));
          if (!position || (table.position.x === position.x && table.position.y === position.y)) {
            return table;
          }
          hasMetaPositionChange = true;
          return {
            ...table,
            position: { ...position },
          };
        }),
      };
      if (hasMetaPositionChange) {
        hasChanges = true;
        await filesystem.writeFile(binding.metaSnapshotFileId, {
          ...metaSidecar,
          snapshot: cloneMetadataDatabaseSnapshot(metadataSnapshot),
        } as unknown as Record<string, unknown>);
      }
    }
  }

  if (!hasChanges) {
    return;
  }

  const { document } = await ensureLocodeDatabaseResourceDraft(context, resource);
  const schemaBundle = await readSchemaBundleFromSidecars(context, resource, document);
  if (schemaBundle) {
    await api.writeResourceTableDesign?.({
      applicationId,
      resource,
      schemaBundle,
      document,
    });
  }
}

export async function readLocodeDatabaseTableData(
  _context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseTableDataReadInput,
): Promise<DatabaseTableDataReadResult> {
  const tableId = input.tableId.trim();
  if (!tableId) {
    throw new Error('缺少元数据表ID');
  }

  return api.readTableData({
    tableId,
    ...(typeof input.pageNo === 'number' ? { pageNo: input.pageNo } : {}),
    ...(typeof input.pageSize === 'number' ? { pageSize: input.pageSize } : {}),
  });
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

  const draft = await ensureLocodeDatabaseResourceDraft(context, resource);
  const baseSchemaBundle =
    readCachedSchemaBundle(resource) ??
    (await readSchemaBundleFromModuleTableDesign(context, api, resource, draft))?.schemaBundle ??
    (await readSchemaBundleFromSidecars(context, resource, draft.document)) ??
    buildSchemaBundleFromSidecarSnapshots(resource, draft.document);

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
  const document = applySingleTablePositionToDocument(draft.document, tableName, input.position);
  if (document !== draft.document) {
    await requireFilesystem(context).writeFile(
      draft.fileId,
      document as unknown as Record<string, unknown>,
    );
  }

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

  await api.syncTables({
    databaseId: resource.serviceId,
    tableNames,
  });
  clearPhysicalSchemaCache(resource.serviceId);
  clearMetadataTableOptionCache({
    ...(context.applicationId ? { applicationId: context.applicationId } : {}),
    resourceId: resource.serviceId,
  });
}

export async function publishLocodeDatabaseDraftTable(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseTablePublishInput,
): Promise<void> {
  const tableId = input.tableId?.trim();
  if (!tableId) {
    throw new Error('缺少需要发布的表ID');
  }

  const resource = await resolveResourceForDraft(context, api, input);
  await api.publishTable({
    tableId,
    ...(resource?.serviceId ? { databaseId: resource.serviceId } : {}),
  });
  if (resource?.serviceId) {
    clearPhysicalSchemaCache(resource.serviceId);
    clearMetadataTableOptionCache({
      ...(context.applicationId ? { applicationId: context.applicationId } : {}),
      resourceId: resource.serviceId,
    });
  }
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

export async function bindLocodeDatabaseResource(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceBindInput,
): Promise<DatabaseResourceDraftOpenResult> {
  const applicationId = requireApplicationId(context);
  const topUnit = requireTopUnit(context);

  const workflowResult = await bindExistingLocodeDatabaseResourceWorkflow(api, {
    applicationId,
    topUnit,
    resource: input.resource,
  });

  clearPhysicalSchemaCache(workflowResult.resource.serviceId);
  clearBoundResourceOptionCache(context.applicationId);
  clearMetadataTableOptionCache({
    ...(context.applicationId ? { applicationId: context.applicationId } : {}),
    resourceId: workflowResult.resource.serviceId,
  });
  if (workflowResult.physicalSnapshot && workflowResult.resource.serviceId) {
    shallowSchemaSuccessReads.set(
      workflowResult.resource.serviceId,
      createShallowSchemaBundle(workflowResult.resource, workflowResult.physicalSnapshot),
    );
    shallowSchemaFailedReads.delete(workflowResult.resource.serviceId);
  }

  return await finalizeDraftOpen(context, workflowResult.resource, {
    openTab: input.openTab ?? true,
    ...(workflowResult.physicalSnapshot
      ? {
          schemaBundle: createShallowSchemaBundle(
            workflowResult.resource,
            workflowResult.physicalSnapshot,
          ),
        }
      : {}),
    ...(workflowResult.physicalSnapshot ? { schemaBundleSource: 'shallow' as const } : {}),
    ...(workflowResult.scanError ? { scanError: workflowResult.scanError } : {}),
  });
}

export async function createAndBindLocodeDatabaseResource(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceCreateInput,
): Promise<DatabaseResourceDraftOpenResult> {
  const applicationId = requireApplicationId(context);
  const topUnit = requireTopUnit(context);
  const workflowResult = await createAndBindLocodeDatabaseResourceWorkflow(api, {
    applicationId,
    topUnit,
    ...(context.userCode ? { userCode: context.userCode } : {}),
    resource: {
      ...input,
      topUnit,
    },
  });
  clearBoundResourceOptionCache(applicationId);
  clearMetadataTableOptionCache({
    applicationId,
    resourceId: workflowResult.resource.serviceId,
  });
  if (workflowResult.physicalSnapshot && workflowResult.resource.serviceId) {
    shallowSchemaSuccessReads.set(
      workflowResult.resource.serviceId,
      createShallowSchemaBundle(workflowResult.resource, workflowResult.physicalSnapshot),
    );
    shallowSchemaFailedReads.delete(workflowResult.resource.serviceId);
  }

  return await finalizeDraftOpen(context, workflowResult.resource, {
    openTab: true,
    ...(workflowResult.physicalSnapshot
      ? {
          schemaBundle: createShallowSchemaBundle(
            workflowResult.resource,
            workflowResult.physicalSnapshot,
          ),
        }
      : {}),
    ...(workflowResult.physicalSnapshot ? { schemaBundleSource: 'shallow' as const } : {}),
    ...(workflowResult.scanError ? { scanError: workflowResult.scanError } : {}),
  });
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

export async function unbindLocodeDatabaseResource(
  context: LocodeDatabaseCommandContext,
  api: LocodeDatabaseResourceApi,
  input: DatabaseResourceUnbindInput,
): Promise<void> {
  const applicationId = requireApplicationId(context);
  const persistence = requirePersistence(context);

  await api.unbindResource({
    applicationId,
    resourceId: input.resourceId,
  });
  await api.deleteResourceModule?.({
    applicationId,
    resourceId: input.resourceId,
  });
  await removeLocodeDatabaseDraftBindingByServiceId(persistence, applicationId, input.resourceId);
  clearPhysicalSchemaCache(input.resourceId);
  clearBoundResourceOptionCache(applicationId);
  clearMetadataTableOptionCache({
    applicationId,
    resourceId: input.resourceId,
  });
}
