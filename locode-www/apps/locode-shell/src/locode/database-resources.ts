import { shellText, shellError } from './i18n';
import type { DatabaseDraftIndex } from '@shenbi/schema';
import {
  normalizeDatabaseDraftIndexes,
  assertDatabaseDraftReadback,
  collectDraftTableDefinitionIssues,
  DATABASE_FIELD_TYPES,
} from '@shenbi/schema';
import {
  computePhysicalDrift,
  cloneDatabaseSchemaBundle,
  migrateTableDesign,
  normalizeDatabaseDocument,
  serializeDesignDocument,
  tableIdentityKey,
  normalizeDatabaseIdentifier,
  aggregateResourceBundles,
  type DatabaseTablePublishPreview,
  type DatabaseTablePublishReceipt,
  type DatabaseTableRemovalInput,
  type DatabaseTableRemovalPreview,
  type DatabaseTableRevertInput,
  type DatabaseTableBatchInput,
  readTableBusinessProperties,
  type TableBusinessProperties,
  type TablePropertyValues,
  type DatabaseDesignResource,
  cloneDraftDatabaseSnapshot,
  cloneMetadataDatabaseSnapshot,
  clonePhysicalDatabaseSnapshot,
  createDatabaseSchemaBundle,
  mapBackendDatabaseTypeToDatabaseType,
  resolveDatabaseResourceBackendType,
  type DatabaseResourceDetail,
  type DatabaseResourceUpdateInput,
  type DatabaseTableDataReadInput,
  type DatabaseTableDataReadResult,
  type DatabaseTableDataCreateInput,
  type DatabaseTableDataUpdateInput,
  type DatabaseTableDataDeleteInput,
  type ColumnDef,
  normalizeDatabaseResourceSummary,
  type BackendDatabaseType,
  type DatabaseERDocument,
  type DatabaseGroup,
  type DatabaseResourceSummary,
  type DatabaseSchemaBundle,
  type DraftColumnSnapshot,
  type DraftDatabaseSnapshot,
  type DraftPublishStatus,
  type DraftTableSnapshot,
  type MetadataColumnSnapshot,
  type MetadataDatabaseSnapshot,
  type MetadataRelationSnapshot,
  type MetadataTableSnapshot,
  type PhysicalColumnSnapshot,
  type PhysicalDatabaseSnapshot,
  type PhysicalTableSnapshot,
  type RelationType,
  type SchemaColumnSnapshot,
} from '@shenbi/editor-plugin-database-er';
import {
  normalizeMetadataColumnBehavior,
  type ContextValueSchema,
  type ContextValueSchemaKind,
  type MetadataColumnAutoCreateCondition,
  type MetadataColumnAutoCreateRule,
  type MetadataColumnReferenceBehavior,
  type MetadataColumnReferenceType,
} from '@shenbi/schema';
import {
  getLocodeErrorDetails,
  resolveLocodeRequestTimeoutMs,
  type LocodeApiClient,
} from './client';
import { encodeLocodeSecret } from './security';

const clientIdentities = new WeakMap<LocodeApiClient, number>();
let nextClientIdentity = 0;
function clientCacheKey(client: LocodeApiClient, identity: string): string {
  let id = clientIdentities.get(client);
  if (!id) {
    id = ++nextClientIdentity;
    clientIdentities.set(client, id);
  }
  return `${identity}\u001f${id}`;
}

// 数据库加载读侧维护文档见 README.database-resource-loading.md。
let boundResourceCacheEpoch = 0;
const boundResourceListInflight = new Map<string, Promise<DatabaseResourceSummary[]>>();
const boundResourceListSuccess = new Map<string, DatabaseResourceSummary[]>();
interface MetadataTableListRead {
  tables: LocodeDatabaseMetadataTableOption[];
  incomplete: boolean;
}
const metadataTableListInflight = new Map<string, Promise<MetadataTableListRead>>();
const metadataTableListSuccess = new Map<string, MetadataTableListRead>();
const metadataTableSchemaInflight = new Map<string, Promise<ContextValueSchema>>();
const metadataTableSchemaSuccess = new Map<string, ContextValueSchema>();
let metadataTableCacheEpoch = 0;
const metadataTableResourceCacheVersions = new Map<string, number>();
const fieldTypeLabelInflight = new Map<string, Promise<Record<string, string>>>();
const fieldTypeLabelSuccess = new Map<string, Record<string, string>>();
const METADATA_TABLE_SCHEMA_CACHE_VERSION = 'metadata-behavior-v3';
const METADATA_TABLE_CACHE_KEY_SEPARATOR = '\u001f';
const MODULE_TABLE_DESIGN_TYPE = 'database-er-module-table-design';
const MODULE_TABLE_DESIGN_VERSION = 2;
export const LOCODE_DATABASE_AI_CONTEXT_TYPE = 'database-er-ai-context';
export const LOCODE_DATABASE_AI_TABLE_CONTEXT_TYPE = 'database-er-ai-table-context';
export const LOCODE_DATABASE_AI_CONTEXT_VERSION = 1;
const TABLE_DESIGN_RELATION_TYPES = new Set<RelationType>(['1:1', '1:N', 'N:1', 'N:N']);

export interface LocodeDatabaseModuleTableDesignTableLayout {
  resourceId?: string;
  id: string;
  tableName: string;
  position: { x: number; y: number };
  groupIds?: string[];
}

export interface LocodeDatabaseModuleTableDesignRelation {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  relationType?: RelationType;
  metadataRelationId?: string;
  relationName?: string;
  relationComment?: string;
  relationDetail?: Record<string, string>;
}

export interface LocodeDatabaseModuleTableDesignGraph {
  viewport?: DatabaseERDocument['viewport'];
  id: string;
  name: string;
  databaseType?: PhysicalDatabaseSnapshot['databaseType'];
  tableIds: string[];
  tables: LocodeDatabaseModuleTableDesignTableLayout[];
  relations: LocodeDatabaseModuleTableDesignRelation[];
  groups: DatabaseGroup[];
}

export type LocodeDatabaseModulePhysicalTableContent = Omit<PhysicalTableSnapshot, 'position'>;
export type LocodeDatabaseModuleMetadataTableContent = Omit<
  MetadataTableSnapshot,
  'position' | 'groupIds'
>;
export type LocodeDatabaseModuleDraftTableContent = Omit<
  DraftTableSnapshot,
  'position' | 'groupIds'
>;

export interface LocodeDatabaseModuleUnifiedTableSources {
  physical?: LocodeDatabaseModulePhysicalTableContent;
  metadata?: LocodeDatabaseModuleMetadataTableContent;
  draft?: LocodeDatabaseModuleDraftTableContent;
}

export interface LocodeDatabaseModuleUnifiedTableContent {
  resourceId: string;
  id: string;
  tableName: string;
  tableLabelName?: string;
  tableComment?: string;
  sources: LocodeDatabaseModuleUnifiedTableSources;
}

export interface LocodeDatabaseModuleTableDesignSnapshot {
  resources: DatabaseDesignResource[];
  byResource: Record<string, DatabaseSchemaBundle>;
  resourceId: string;
  resourceName: string;
  scannedAt: string;
  draft: DraftDatabaseSnapshot;
  physical: PhysicalDatabaseSnapshot;
  metadata: MetadataDatabaseSnapshot;
  graph: LocodeDatabaseModuleTableDesignGraph;
  physicalGraph: LocodeDatabaseModuleTableDesignGraph;
  metadataGraph: LocodeDatabaseModuleTableDesignGraph;
  format: 'unified';
  raw: Record<string, unknown>;
}

export interface LocodeDatabaseModuleTableDesignContent {
  resources: DatabaseDesignResource[];
  type: typeof MODULE_TABLE_DESIGN_TYPE;
  version: typeof MODULE_TABLE_DESIGN_VERSION;
  resourceId: string;
  resourceName: string;
  scannedAt: string;
  format: 'unified';
  graph: LocodeDatabaseModuleTableDesignGraph;
  tables: LocodeDatabaseModuleUnifiedTableContent[];
}

export type LocodeDatabaseAiTableClassification =
  | 'metadata_backed'
  | 'physical_only'
  | 'draft_only';
export type LocodeDatabaseAiColumnSource = 'metadata' | 'physical' | 'draft';

export interface LocodeDatabaseAiColumnContext {
  name: string;
  type: string;
  propertyName?: string;
  label?: string;
  comment?: string;
  fieldType?: string;
  length?: number;
  scale?: number;
  isPrimaryKey?: boolean;
  isForeignKey?: boolean;
  notNull?: boolean;
  autoIncrement?: boolean;
  defaultValue?: string;
  autoCreateRule?: MetadataColumnAutoCreateRule;
  autoCreateCondition?: MetadataColumnAutoCreateCondition;
  autoCreateParam?: string;
  referenceType?: MetadataColumnReferenceType;
  referenceData?: string;
  reference?: MetadataColumnReferenceBehavior;
}

export interface LocodeDatabaseAiTableIndexContext {
  tableKey: string;
  tableName: string;
  tableLabelName?: string;
  tableComment?: string;
  classification: LocodeDatabaseAiTableClassification;
  hasMetadata: boolean;
  hasPhysical: boolean;
  hasDraft: boolean;
  metadataTableId?: string;
  tableContextFileId?: string;
  tableContextFileName?: string;
}

export interface LocodeDatabaseAiRelationContext {
  relationId: string;
  relationName: string;
  parentTableId: string;
  parentTableName?: string;
  childTableId: string;
  childTableName?: string;
  relationDetail: Record<string, string>;
  relationComment?: string;
}

export interface LocodeDatabaseAiTableContextContent {
  type: typeof LOCODE_DATABASE_AI_TABLE_CONTEXT_TYPE;
  version: typeof LOCODE_DATABASE_AI_CONTEXT_VERSION;
  resourceId: string;
  resourceName: string;
  scannedAt: string;
  databaseType?: PhysicalDatabaseSnapshot['databaseType'];
  tableKey: string;
  tableName: string;
  tableLabelName?: string;
  tableComment?: string;
  classification: LocodeDatabaseAiTableClassification;
  hasMetadata: boolean;
  hasPhysical: boolean;
  hasDraft: boolean;
  metadataTableId?: string;
  physicalTableId?: string;
  draftTableId?: string;
  draftPublishStatus?: DraftPublishStatus;
  columnsSource: LocodeDatabaseAiColumnSource;
  columns: LocodeDatabaseAiColumnContext[];
  metadataColumns?: LocodeDatabaseAiColumnContext[];
  physicalColumns?: LocodeDatabaseAiColumnContext[];
  draftColumns?: LocodeDatabaseAiColumnContext[];
}

export interface LocodeDatabaseAiContextContent {
  type: typeof LOCODE_DATABASE_AI_CONTEXT_TYPE;
  version: typeof LOCODE_DATABASE_AI_CONTEXT_VERSION;
  resourceId: string;
  resourceName: string;
  scannedAt: string;
  databaseType?: PhysicalDatabaseSnapshot['databaseType'];
  tables: LocodeDatabaseAiTableIndexContext[];
  relations?: LocodeDatabaseAiRelationContext[];
}

export interface LocodeDatabaseAiTableContextReference {
  fileId?: string;
  fileName?: string;
}

function cloneDatabaseResourceSummary(resource: DatabaseResourceSummary): DatabaseResourceSummary {
  return { ...resource };
}

function resolveSnapshotDatabaseType(
  ...values: unknown[]
): PhysicalDatabaseSnapshot['databaseType'] {
  const types = values
    .filter((value) => typeof value === 'string' && value.trim())
    .map(mapBackendDatabaseTypeToDatabaseType);
  return types.find((type) => type !== 'generic') ?? (types.length ? 'generic' : undefined);
}

function cloneDatabaseResourceSummaryList(
  resources: DatabaseResourceSummary[],
): DatabaseResourceSummary[] {
  return resources.map((resource) => cloneDatabaseResourceSummary(resource));
}

function cloneMetadataTableOption(
  option: LocodeDatabaseMetadataTableOption,
): LocodeDatabaseMetadataTableOption {
  return { ...option };
}

function cloneMetadataTableOptionList(
  options: LocodeDatabaseMetadataTableOption[],
): LocodeDatabaseMetadataTableOption[] {
  return options.map((option) => cloneMetadataTableOption(option));
}

function cloneStringRecord(record: Record<string, string>): Record<string, string> {
  return { ...record };
}

function normalizeStringRecord(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const entries = Object.entries(value)
    .map(([key, item]) => [key.trim(), typeof item === 'string' ? item.trim() : ''] as const)
    .filter(([key, item]) => key.length > 0 && item.length > 0);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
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

export function clearLocodeDatabaseReadCaches(): void {
  clearBoundResourceListCache();
  clearMetadataTableListCache();
  fieldTypeLabelInflight.clear();
  fieldTypeLabelSuccess.clear();
}

function clearBoundResourceListCache(applicationId?: string): void {
  boundResourceCacheEpoch++;
  if (applicationId) {
    for (const cache of [boundResourceListInflight, boundResourceListSuccess])
      for (const key of cache.keys())
        if (key.startsWith(`${applicationId}\u001f`)) cache.delete(key);
    return;
  }

  boundResourceListInflight.clear();
  boundResourceListSuccess.clear();
}

function clearMetadataTableListCache(resourceId?: string): void {
  if (resourceId) {
    metadataTableResourceCacheVersions.set(
      resourceId,
      (metadataTableResourceCacheVersions.get(resourceId) ?? 0) + 1,
    );
    for (const cache of [metadataTableListInflight, metadataTableListSuccess])
      for (const key of cache.keys()) if (key.startsWith(`${resourceId}\u001f`)) cache.delete(key);
    for (const key of metadataTableSchemaInflight.keys()) {
      if (key.startsWith(`${resourceId}${METADATA_TABLE_CACHE_KEY_SEPARATOR}`)) {
        metadataTableSchemaInflight.delete(key);
      }
    }
    for (const key of metadataTableSchemaSuccess.keys()) {
      if (key.startsWith(`${resourceId}${METADATA_TABLE_CACHE_KEY_SEPARATOR}`)) {
        metadataTableSchemaSuccess.delete(key);
      }
    }
    return;
  }

  metadataTableListInflight.clear();
  metadataTableListSuccess.clear();
  metadataTableSchemaInflight.clear();
  metadataTableSchemaSuccess.clear();
  metadataTableCacheEpoch += 1;
  metadataTableResourceCacheVersions.clear();
}

function getMetadataTableCacheVersion(resourceId: string): string {
  return `${metadataTableCacheEpoch}:${metadataTableResourceCacheVersions.get(resourceId) ?? 0}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function extractList<T>(value: unknown): T[] {
  if (Array.isArray(value)) {
    return value as T[];
  }
  if (!isRecord(value)) {
    return [];
  }
  if (Array.isArray(value.list)) {
    return value.list as T[];
  }
  if (Array.isArray(value.objList)) {
    return value.objList as T[];
  }
  if (Array.isArray(value.records)) {
    return value.records as T[];
  }
  return [];
}

/** Carry the quality of the existing response; never fetch another page to complete a scan. */
function isSchemaListIncomplete(
  payload: unknown,
  normalizedCount: number,
  requestedPageSize?: number,
): boolean {
  const hasList =
    Array.isArray(payload) ||
    (isRecord(payload) &&
      ['list', 'objList', 'records'].some((key) => Array.isArray(payload[key])));
  if (!hasList) return true;
  const rows = extractList<unknown>(payload);
  if (normalizedCount !== rows.length) return true;
  const page = isRecord(payload) ? pickRecord(payload, ['pageDesc']) : undefined;
  const total =
    (page && pickNumber(page, ['totalRows', 'totalCount', 'total', 'recordCount', 'rowsCount'])) ??
    (isRecord(payload) ? pickNumber(payload, ['totalRows', 'totalCount', 'total']) : undefined);
  if (page && (pickNumber(page, ['pageNo', 'currentPage', 'pageIndex']) ?? 1) !== 1) return true;
  if (total !== undefined) return total !== rows.length;
  return (
    requestedPageSize !== undefined && requestedPageSize > 0 && rows.length >= requestedPageSize
  );
}

function pickString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }
  return undefined;
}

function toLowerCamelIdentifier(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return trimmed;
  }
  if (/^[a-z$][a-zA-Z0-9$]*$/.test(trimmed)) {
    return trimmed;
  }

  const parts = trimmed
    .split(/[^a-zA-Z0-9]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return trimmed;
  }

  const [first = '', ...rest] = parts;
  return [
    first.toLowerCase(),
    ...rest.map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1).toLowerCase()}`),
  ].join('');
}

function pickColumnPropertyName(record: Record<string, unknown>): string | undefined {
  return pickString(record, [
    'propertyName',
    'propName',
    'fieldName',
    'fieldCode',
    'javaFieldName',
    'javaName',
    'attrName',
    'attributeName',
    'entityField',
    'entityFieldName',
  ]);
}

function pickNumber(record: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim().length > 0) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return undefined;
}

function pickBoolean(record: Record<string, unknown>, keys: string[]): boolean | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'number') {
      return value !== 0;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (
        normalized === 'true' ||
        normalized === '1' ||
        normalized === 'y' ||
        normalized === 'yes'
      ) {
        return true;
      }
      if (
        normalized === 'false' ||
        normalized === '0' ||
        normalized === 'n' ||
        normalized === 'no'
      ) {
        return false;
      }
    }
  }
  return undefined;
}

function pickRecord(
  record: Record<string, unknown>,
  keys: string[],
): Record<string, unknown> | undefined {
  for (const key of keys) {
    const value = record[key];
    if (isRecord(value)) {
      return value;
    }
  }
  return undefined;
}

function cloneRawRecord(value: Record<string, unknown>): Record<string, unknown> {
  return { ...value };
}

function normalizeColumnTypeAlias(type: string) {
  const match = /^([a-zA-Z0-9_ ]+)(?:\(([^)]+)\))?$/u.exec(type.trim());
  if (!match) {
    return type.trim().toUpperCase();
  }

  const alias = new Map<string, string>([
    ['STRING', 'VARCHAR'],
    ['VARCHAR2', 'VARCHAR'],
    ['INTEGER', 'INT'],
    ['LONG', 'BIGINT'],
    ['BOOL', 'BOOLEAN'],
    ['CLOB', 'TEXT'],
  ]);
  const base = alias.get(match[1]!.trim().toUpperCase()) ?? match[1]!.trim().toUpperCase();
  return base;
}

const PRECISION_COLUMN_TYPES = new Set(['DECIMAL', 'NUMERIC', 'NUMBER']);

function isPrecisionColumnType(type: string | undefined): boolean {
  if (!type) {
    return false;
  }
  return PRECISION_COLUMN_TYPES.has(normalizeColumnTypeAlias(type));
}

function parseColumnTypeArgs(
  type: string | undefined,
  options: { allowZero?: boolean } = {},
): number[] {
  if (!type) {
    return [];
  }
  const match = /\(([^)]*)\)/u.exec(type);
  if (!match) {
    return [];
  }
  return match[1]!
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isFinite(value) && (options.allowZero ? value >= 0 : value > 0));
}

function formatColumnType(
  column: Record<string, unknown>,
  options: {
    preferFieldType?: boolean;
  } = {},
): string | undefined {
  const explicitType = options.preferFieldType
    ? pickString(column, ['fieldType', 'type', 'columnType'])
    : pickString(column, ['columnType', 'fieldType', 'type']);
  if (!explicitType) {
    return undefined;
  }

  const normalizedType = normalizeColumnTypeAlias(explicitType);

  return normalizedType;
}

function formatLogicalColumnType(column: Record<string, unknown>): string | undefined {
  const columnType = pickString(column, ['columnType', 'type', 'fieldType']);
  return columnType ? normalizeColumnTypeAlias(columnType) : formatColumnType(column);
}

function normalizeColumnLength(
  value: Record<string, unknown>,
  source: 'physical' | 'metadata' | 'draft',
  type?: string,
): number | undefined {
  const explicitLength =
    source === 'draft'
      ? pickNumber(value, ['maxLength', 'length', 'columnLength', 'column_length'])
      : pickNumber(value, [
          'columnLength',
          'column_length',
          'length',
          'maxLength',
          'precision',
          'numericPrecision',
          'dataPrecision',
          'columnPrecision',
        ]);
  if (explicitLength !== undefined) {
    if (source === 'metadata' && explicitLength === 0 && isPrecisionColumnType(type)) {
      return undefined;
    }
    return explicitLength;
  }
  return parseColumnTypeArgs(pickString(value, ['columnType', 'type', 'fieldType']))[0];
}

function readSourceColumnDefinition(
  value: Record<string, unknown>,
  source: 'physical' | 'metadata' | 'draft',
  includeBackendAliases = true,
) {
  const name = pickString(
    value,
    includeBackendAliases ? ['columnName', 'name', 'propertyName', 'fieldName'] : ['name'],
  );
  const logicalFieldType = pickString(value, ['fieldType']);
  const type =
    source === 'draft' && DATABASE_FIELD_TYPES.some((fieldType) => fieldType === logicalFieldType)
      ? logicalFieldType
      : includeBackendAliases
        ? formatLogicalColumnType(value)
        : pickString(value, ['type']);
  return { name, type };
}

function normalizeSourceColumnBase(
  value: Record<string, unknown>,
  source: 'physical' | 'metadata' | 'draft',
  options: { includeBackendAliases?: boolean } = {},
) {
  const includeBackendAliases = options.includeBackendAliases !== false;
  const { name, type } = readSourceColumnDefinition(value, source, includeBackendAliases);
  if (!name || !type) {
    return undefined;
  }

  const label = pickString(value, includeBackendAliases ? ['label', 'fieldLabelName'] : ['label']);
  const comment = pickString(
    value,
    includeBackendAliases ? ['comment', 'columnComment'] : ['comment'],
  );
  const length = normalizeColumnLength(value, source, type);
  const scale =
    pickNumber(value, ['scale', 'numericScale', 'dataScale', 'decimalDigits']) ??
    parseColumnTypeArgs(pickString(value, ['columnType', 'type', 'fieldType']), {
      allowZero: true,
    })[1];
  const fieldType = pickString(value, ['fieldType']);
  const defaultValue = typeof value.defaultValue === 'string' ? value.defaultValue : undefined;
  const propertyName = pickColumnPropertyName(value);
  const behavior =
    source === 'metadata'
      ? normalizeMetadataColumnBehavior(value, {
          ...(propertyName ? { propertyName } : {}),
          columnName: name,
        })
      : undefined;
  const dictCode =
    pickString(value, ['dictCode', 'dictionaryCode', 'dictionary', 'dataCode']) ??
    behavior?.reference.catalogCode;
  const entityRef = pickString(value, ['entityRef', 'referenceEntity', 'refEntity']);
  const format = pickString(value, ['format', 'fieldFormat', 'displayFormat']);
  const notNull = pickBoolean(value, ['mandatory', 'notNull', 'isNotNull']);

  return {
    name,
    type,
    ...(pickBoolean(value, ['primaryKey', 'isPrimaryKey']) ? { isPrimaryKey: true } : {}),
    ...(pickBoolean(value, ['foreignKey', 'isForeignKey']) ? { isForeignKey: true } : {}),
    ...(comment ? { comment } : {}),
    ...(label ? { label } : {}),
    ...(length !== undefined ? { length } : {}),
    ...(scale !== undefined ? { scale } : {}),
    ...(fieldType ? { fieldType } : {}),
    ...(propertyName ? { propertyName } : {}),
    ...(dictCode ? { dictCode } : {}),
    ...(entityRef ? { entityRef } : {}),
    ...(format ? { format } : {}),
    ...(notNull ? { notNull: true } : {}),
    ...(pickBoolean(value, ['autoIncrement', 'isAutoIncrement']) ? { autoIncrement: true } : {}),
    ...(defaultValue !== undefined ? { defaultValue } : {}),
    ...(behavior?.autoCreateRule ? { autoCreateRule: behavior.autoCreateRule } : {}),
    ...(behavior?.autoCreateCondition ? { autoCreateCondition: behavior.autoCreateCondition } : {}),
    ...(behavior?.autoCreateParam ? { autoCreateParam: behavior.autoCreateParam } : {}),
    ...(behavior?.referenceType ? { referenceType: behavior.referenceType } : {}),
    ...(behavior?.referenceData ? { referenceData: behavior.referenceData } : {}),
    ...(behavior ? { reference: behavior.reference } : {}),
    raw: cloneRawRecord(value),
  };
}

function normalizePhysicalColumn(value: unknown): PhysicalColumnSnapshot | null {
  if (!isRecord(value)) {
    return null;
  }

  const base = normalizeSourceColumnBase(value, 'physical');
  if (!base) {
    return null;
  }

  const columnType = pickString(value, ['columnType']);
  const lazyFetch = pickBoolean(value, ['lazyFetch', 'isLazyFetch']);

  return {
    ...base,
    ...(columnType ? { columnType } : {}),
    ...(lazyFetch !== undefined ? { lazyFetch } : {}),
  };
}

function buildPhysicalTablePosition(index: number) {
  return {
    x: 80 + (index % 3) * 360,
    y: 80 + Math.floor(index / 3) * 220,
  };
}

function readTableSupplement(value: Record<string, unknown>) {
  const indexes = Array.isArray(value.indexes)
    ? value.indexes.filter(isRecord).map((index) => ({
        indexName: String(index.indexName ?? ''),
        indexType: String(index.indexType ?? ''),
        indexFields: Array.isArray(index.indexFields) ? index.indexFields.map(String) : [],
        ...(typeof index.indexComment === 'string' ? { indexComment: index.indexComment } : {}),
      }))
    : undefined;
  return {
    ...(indexes ? { indexes } : {}),
    ...(typeof value.viewSql === 'string' ? { viewSql: value.viewSql } : {}),
  };
}

function normalizeShallowPhysicalTable(
  value: unknown,
  index: number,
  serviceId: string,
): PhysicalTableSnapshot | null {
  if (!isRecord(value)) {
    return null;
  }

  const tableName = pickString(value, ['tableName', 'tableLabelName', 'name']);
  if (!tableName) {
    return null;
  }

  const columns = extractList<unknown>(value.columns)
    .map((column) => normalizePhysicalColumn(column))
    .filter((column): column is PhysicalColumnSnapshot => Boolean(column));
  const tableLabelName = pickString(value, ['tableLabelName']);
  const tableComment = pickString(value, ['tableComment']);
  const tableType = pickString(value, ['tableType']);

  return {
    id: `${serviceId}:${tableName}`,
    ...readTableSupplement(value),
    tableName,
    ...(tableLabelName ? { tableLabelName } : {}),
    ...(tableComment ? { tableComment } : {}),
    ...(tableType ? { tableType } : {}),
    position: buildPhysicalTablePosition(index),
    columns,
  };
}

function normalizeDetailedPhysicalTable(
  value: unknown,
  index: number,
  fallback: PhysicalTableSnapshot,
): PhysicalTableSnapshot | null {
  if (!isRecord(value)) {
    return null;
  }

  const tableName =
    pickString(value, ['tableName', 'tableLabelName', 'name']) ?? fallback.tableName;
  if (!tableName) {
    return null;
  }

  const columns = extractList<unknown>(value.columns)
    .map((column) => normalizePhysicalColumn(column))
    .filter((column): column is PhysicalColumnSnapshot => Boolean(column));

  return {
    id: fallback.id,
    ...readTableSupplement(value),
    tableName,
    ...(isSchemaListIncomplete(value.columns, columns.length)
      ? { readStatus: 'incomplete' as const }
      : {}),
    ...(pickString(value, ['tableLabelName']) || fallback.tableLabelName
      ? { tableLabelName: pickString(value, ['tableLabelName']) ?? fallback.tableLabelName }
      : {}),
    ...(pickString(value, ['tableComment']) || fallback.tableComment
      ? { tableComment: pickString(value, ['tableComment']) ?? fallback.tableComment }
      : {}),
    ...(pickString(value, ['tableType']) || fallback.tableType
      ? { tableType: pickString(value, ['tableType']) ?? fallback.tableType }
      : {}),
    position: { ...fallback.position },
    columns,
  };
}

function cloneShallowPhysicalTable(table: PhysicalTableSnapshot): PhysicalTableSnapshot {
  return {
    ...table,
    position: { ...table.position },
    columns: table.columns.map((column) => ({ ...column })),
  };
}

function extractTableStructColumns(
  value: Record<string, unknown>,
): { columns: unknown[]; complete: boolean } | undefined {
  const metadataJson = pickRecord(value, ['metadataJson', 'metadata', 'tableJson']);
  const tableInfo = pickRecord(value, ['tableInfo']);
  let emptyColumns: { columns: unknown[]; complete: boolean } | undefined;
  for (const payload of [metadataJson?.columns, tableInfo?.columns, value.columns]) {
    const hasList =
      Array.isArray(payload) ||
      (isRecord(payload) &&
        ['list', 'objList', 'records'].some((key) => Array.isArray(payload[key])));
    if (!hasList) continue;
    const columns = extractList<unknown>(payload);
    const result = { columns, complete: !isSchemaListIncomplete(payload, columns.length) };
    if (columns.length > 0) return result;
    emptyColumns = result;
  }
  return emptyColumns;
}

interface TableStructListItem {
  tableId: string;
  tableName: string;
  tableLabelName?: string;
  publishStatus?: DraftPublishStatus;
  publishStatusCheckError?: string;
}

function normalizeTableStructListItem(value: unknown): TableStructListItem | null {
  if (!isRecord(value)) {
    return null;
  }

  const tableId = pickString(value, ['tableId', 'id']);
  const tableName = pickString(value, ['tableName', 'tableLabelName', 'name']);
  if (!tableId || !tableName) {
    return null;
  }
  const tableLabelName = pickString(value, ['tableLabelName']);
  const publishStatus = pickString(value, ['publishStatus']);
  const publishStatusCheckError = pickString(value, ['publishStatusCheckError']);

  return {
    tableId,
    tableName,
    ...(tableLabelName ? { tableLabelName } : {}),
    ...(publishStatus ? { publishStatus: publishStatus as DraftPublishStatus } : {}),
    ...(publishStatusCheckError ? { publishStatusCheckError } : {}),
  };
}

function normalizeDraftColumn(value: unknown): DraftColumnSnapshot | null {
  if (!isRecord(value)) {
    return null;
  }

  return normalizeSourceColumnBase(value, 'draft') ?? null;
}

function normalizeTableStructDetail(
  value: unknown,
  index: number,
  fallback: TableStructListItem,
): DraftTableSnapshot | null {
  if (!isRecord(value)) {
    return null;
  }

  const tableName =
    pickString(value, ['tableName', 'tableLabelName', 'name']) ?? fallback.tableName;
  if (!tableName) {
    return null;
  }

  const tableId = pickString(value, ['tableId', 'id']) ?? fallback.tableId;
  const rawColumnRead = extractTableStructColumns(value);
  const rawColumns = rawColumnRead?.columns;
  const tableType = pickString(value, ['tableType']);
  const definitionIssues = collectDraftTableDefinitionIssues({
    columns: rawColumns?.map((column) =>
      isRecord(column)
        ? {
            ...readSourceColumnDefinition(column, 'draft'),
            // A property name is not evidence that the draft supplied a column code.
            name: pickString(column, ['columnName', 'name']),
            isPrimaryKey: pickBoolean(column, ['primaryKey', 'isPrimaryKey']),
          }
        : column,
    ),
    ...(tableType ? { tableType } : {}),
    complete: rawColumnRead?.complete ?? false,
  });
  const columns = (rawColumns ?? [])
    .map((column) => normalizeDraftColumn(column))
    .filter((column): column is DraftColumnSnapshot => Boolean(column));
  const position = (() => {
    const x = pickNumber(value, ['x', 'posX', 'pos_x']);
    const y = pickNumber(value, ['y', 'posY', 'pos_y']);
    if (x !== undefined && y !== undefined) {
      return { x, y };
    }
    return buildPhysicalTablePosition(index);
  })();
  const tableLabelName = pickString(value, ['tableLabelName']) ?? fallback.tableLabelName;
  const tableComment = pickString(value, ['tableComment', 'comment', 'tableSummary']);
  const publishStatus = (pickString(value, ['publishStatus']) ?? fallback.publishStatus) as
    | DraftPublishStatus
    | undefined;
  const publishStatusCheckError = pickString(value, ['publishStatusCheckError']);
  const definition = pickRecord(value, ['metadataJson']) ?? {};
  const orm = isRecord(definition.orm) ? definition.orm : {};

  return {
    id: tableId,
    tableName,
    ...(!rawColumns || columns.length !== rawColumns.length
      ? { readStatus: 'incomplete' as const }
      : {}),
    ...readTableBusinessProperties(orm),
    ...readTableSupplement({
      ...definition,
      ...(typeof value.viewSql === 'string' && value.viewSql.trim()
        ? { viewSql: value.viewSql }
        : {}),
    }),
    ...(typeof value.tableType === 'string' ? { tableType: value.tableType } : {}),
    ...(typeof value.draftFingerprint === 'string'
      ? { draftFingerprint: value.draftFingerprint }
      : {}),
    ...(tableLabelName ? { tableLabelName } : {}),
    ...(tableComment ? { tableComment } : {}),
    position,
    columns,
    definitionIssues,
    ...(publishStatus ? { publishStatus } : {}),
    ...(publishStatusCheckError ? { publishStatusCheckError } : {}),
  };
}

export interface LocodeDatabaseMetadataTableOption {
  tableId: string;
  tableName: string;
  tableLabelName?: string;
}

export interface LocodeDatabaseMetadataTableSchemaInput {
  tableId: string;
  resourceId?: string | undefined;
}

function normalizeMetadataTableListItem(value: unknown): LocodeDatabaseMetadataTableOption | null {
  if (!isRecord(value)) {
    return null;
  }

  const tableId = pickString(value, ['tableId', 'id']);
  const tableName = pickString(value, ['tableName', 'tableLabelName', 'name']);
  if (!tableId || !tableName) {
    return null;
  }
  const tableLabelName = pickString(value, ['tableLabelName']);

  return {
    tableId,
    tableName,
    ...(tableLabelName ? { tableLabelName } : {}),
  };
}

function normalizeMetadataColumn(value: unknown): MetadataColumnSnapshot | null {
  if (!isRecord(value)) {
    return null;
  }

  return normalizeSourceColumnBase(value, 'metadata') ?? null;
}

function normalizeMetadataTableDetail(
  detail: unknown,
  columnsPayload: unknown,
  index: number,
  fallback: LocodeDatabaseMetadataTableOption,
): MetadataTableSnapshot | null {
  if (!isRecord(detail)) {
    return null;
  }

  const tableName =
    pickString(detail, ['tableName', 'tableLabelName', 'name']) ?? fallback.tableName;
  if (!tableName) {
    return null;
  }

  const tableId = pickString(detail, ['tableId', 'id']) ?? fallback.tableId;
  const x = pickNumber(detail, ['x', 'posX', 'pos_x']);
  const y = pickNumber(detail, ['y', 'posY', 'pos_y']);
  const tableLabelName = pickString(detail, ['tableLabelName']) ?? fallback.tableLabelName;
  const tableComment = pickString(detail, ['tableComment', 'comment']);
  const accessType = pickString(detail, ['accessType']);
  const tableType = pickString(detail, ['tableType']);
  const tableState = pickString(detail, ['tableState']);
  const columns = extractList<unknown>(columnsPayload)
    .map((column) => normalizeMetadataColumn(column))
    .filter((column): column is MetadataColumnSnapshot => Boolean(column));

  return {
    id: tableId,
    tableName,
    ...readTableBusinessProperties(detail),
    ...(tableState ? { tableState } : {}),
    ...(isSchemaListIncomplete(
      columnsPayload,
      columns.length,
      Array.isArray(columnsPayload) ? undefined : 500,
    )
      ? { readStatus: 'incomplete' as const }
      : {}),
    ...(accessType ? { accessType } : {}),
    ...(tableType ? { tableType } : {}),
    ...(tableLabelName ? { tableLabelName } : {}),
    tableComment: tableComment ?? '',
    position: x !== undefined && y !== undefined ? { x, y } : buildPhysicalTablePosition(index),
    columns,
  };
}

function normalizeMetadataRelation(value: unknown): MetadataRelationSnapshot | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const relationId = pickString(value, ['relationId', 'id']);
  const relationName = pickString(value, ['relationName', 'name']);
  const parentTableId = pickString(value, ['parentTableId']);
  const childTableId = pickString(value, ['childTableId']);
  const relationDetail = normalizeStringRecord(value.relationDetail);
  if (!relationId || !relationName || !parentTableId || !childTableId || !relationDetail) {
    return undefined;
  }
  const parentTableName = pickString(value, ['parentTableName', 'parentTable', 'parentName']);
  const childTableName = pickString(value, ['childTableName', 'childTable', 'childName']);
  const relationComment = pickString(value, ['relationComment', 'comment']);

  return {
    relationId,
    relationName,
    ...(relationComment ? { relationComment } : {}),
    parentTableId,
    ...(parentTableName ? { parentTableName } : {}),
    childTableId,
    ...(childTableName ? { childTableName } : {}),
    relationDetail,
  };
}

function mapMetadataColumnTypeToContextKind(type: string | undefined): ContextValueSchemaKind {
  const normalized = type?.trim().toLowerCase() ?? '';
  if (
    normalized.includes('int') ||
    normalized.includes('number') ||
    normalized.includes('decimal') ||
    normalized.includes('double') ||
    normalized.includes('float') ||
    normalized.includes('numeric') ||
    normalized.includes('real')
  ) {
    return 'number';
  }
  if (normalized.includes('bool') || normalized === 'bit' || normalized.startsWith('bit(')) {
    return 'boolean';
  }
  if (
    normalized.includes('json') ||
    normalized.includes('object') ||
    normalized.includes('map') ||
    normalized.includes('struct')
  ) {
    return 'object';
  }
  if (normalized.includes('array') || normalized.includes('list')) {
    return 'array';
  }
  return 'string';
}

function metadataTableToContextSchema(table: MetadataTableSnapshot): ContextValueSchema {
  const properties: Record<string, ContextValueSchema> = {};
  for (const column of table.columns) {
    const kind = mapMetadataColumnTypeToContextKind(column.type);
    const description = column.comment ?? column.label;
    const propertyKey = column.propertyName?.trim() || toLowerCamelIdentifier(column.name);
    const reference = column.reference;
    properties[propertyKey] = {
      kind,
      ...(kind === 'array' ? { items: { kind: 'any' } } : {}),
      ...(description ? { description } : {}),
      ...(column.notNull ? { required: true } : {}),
      ...(reference?.kind === 'user'
        ? { customType: 'system:user' }
        : reference?.kind === 'unit'
          ? { customType: 'system:unit' }
          : column.dictCode
            ? { customType: `dict:${column.dictCode}` }
            : {}),
      source: {
        type: 'metadata-table',
        id: `${table.id}.${column.name}`,
        label: column.label ?? column.name,
        description: [
          propertyKey !== column.name ? `property=${propertyKey}` : '',
          column.name ? `column=${column.name}` : '',
          column.type ? `type=${column.type}` : '',
          column.dictCode ? `dict=${column.dictCode}` : '',
          reference?.kind ? `referenceKind=${reference.kind}` : '',
          reference?.displayPropertyName ? `displayProperty=${reference.displayPropertyName}` : '',
          column.entityRef ? `entity=${column.entityRef}` : '',
          column.format ? `format=${column.format}` : '',
          column.comment ?? '',
        ]
          .filter(Boolean)
          .join('; '),
      },
    };
    const displayPropertyName = reference?.displayPropertyName;
    if (displayPropertyName && !properties[displayPropertyName]) {
      properties[displayPropertyName] = {
        kind: 'string',
        description: `${column.label ?? propertyKey}中文说明`,
        source: {
          type: 'computed',
          id: `${table.id}.${displayPropertyName}`,
          label: `${column.label ?? propertyKey}说明`,
          description: `displayFor=${propertyKey}; referenceKind=${reference?.kind ?? 'none'}`,
        },
      };
    }
  }
  return {
    kind: 'object',
    properties,
    source: {
      type: 'metadata-table',
      id: table.id,
      label: table.tableLabelName ?? table.tableName,
    },
    description: table.tableComment ?? table.tableLabelName ?? table.tableName,
  };
}

async function mapWithConcurrency<TInput, TOutput>(
  items: readonly TInput[],
  concurrency: number,
  mapper: (item: TInput, index: number) => Promise<TOutput>,
): Promise<TOutput[]> {
  if (items.length === 0) {
    return [];
  }

  const limit = Math.max(1, Math.min(concurrency, items.length));
  const results = new Array<TOutput>(items.length);
  let nextIndex = 0;

  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (nextIndex < items.length) {
        const currentIndex = nextIndex;
        nextIndex += 1;
        results[currentIndex] = await mapper(items[currentIndex]!, currentIndex);
      }
    }),
  );

  return results;
}

function normalizeCreatedResource(
  payload: unknown,
  fallback: {
    serviceName: string;
    dbtype: BackendDatabaseType;
    serviceUrl: string;
    serviceDesc?: string;
  },
): DatabaseResourceSummary {
  const normalized = normalizeDatabaseResourceSummary(payload);
  if (normalized) {
    return normalized;
  }

  return {
    serviceId: fallback.serviceName,
    serviceName: fallback.serviceName,
    dbtype: fallback.dbtype,
    serviceUrl: fallback.serviceUrl,
    ...(fallback.serviceDesc ? { serviceDesc: fallback.serviceDesc } : {}),
  };
}

function normalizeResourceDetail(value: unknown): DatabaseResourceDetail | null {
  const normalized = normalizeDatabaseResourceSummary(value);
  if (!normalized || !isRecord(value)) {
    return normalized;
  }

  const username = pickString(value, ['username', 'userName']);
  const password = pickString(value, ['password']);

  return {
    ...normalized,
    ...(username ? { username } : {}),
    ...(password ? { password } : {}),
  };
}

function buildResourceRequestBody(input: CreateLocodeDatabaseResourceInput) {
  return {
    serviceName: input.serviceName,
    topUnit: input.topUnit,
    serviceType: 'D',
    serviceUrl: input.serviceUrl,
    username: input.username,
    password: encodeLocodeSecret(input.password, { preferCipherPrefix: true }),
    ...(input.serviceDesc ? { serviceDesc: input.serviceDesc } : {}),
    dbtype: input.dbtype,
  };
}

export interface CreateLocodeDatabaseResourceInput {
  serviceName: string;
  topUnit: string;
  serviceUrl: string;
  username: string;
  password: string;
  serviceDesc?: string;
  dbtype: BackendDatabaseType;
}

export interface SyncLocodeDatabaseMetadataInput {
  databaseId: string;
  tableNames: string[];
}

export interface ReadLocodeDatabaseSingleTableSchemaInput {
  tableName: string;
  /** Complete draft already read and ownership-checked during this file-open request. */
  verifiedDraft?: DraftTableSnapshot;
}

export interface LocodeDatabaseSingleTableSchemaResult {
  physical?: PhysicalTableSnapshot;
  metadata?: MetadataTableSnapshot;
  draft?: DraftTableSnapshot;
}

export interface LocodeDatabaseMetadataSyncTableResult extends LocodeDatabaseSingleTableSchemaResult {
  databaseId: string;
  tableName: string;
  metadataTableId?: string;
  draftTableId?: string;
  syncStatus?: string;
}

export interface LocodeDatabaseMetadataSyncResult {
  databaseId: string;
  tables: LocodeDatabaseMetadataSyncTableResult[];
}

export interface PublishLocodeDatabaseTableInput {
  fingerprint?: string;
  tableId: string;
  databaseId?: string;
}

export interface SaveLocodeDatabaseDraftTableColumnsInput {
  tableId: string;
  expectedFingerprint: string;
  columns: ColumnDef[];
  indexes?: DatabaseDraftIndex[];
}

export interface SaveLocodeDatabaseDraftTablePropertiesInput {
  tableId: string;
  expectedFingerprint: string;
  values: TablePropertyValues;
}

export interface UpdateLocodeDatabaseMetadataColumnInput {
  tableId: string;
  columnName: string;
  record: Record<string, unknown>;
}

export interface LocodeDatabaseMetadataRelationSaveInput {
  relationId?: string;
  parentTableId: string;
  childTableId: string;
  relationName: string;
  relationDetail: Record<string, string>;
  relationComment?: string;
}

export interface CreateLocodeDatabaseDraftTableInput extends TableBusinessProperties {
  databaseId: string;
  tableName: string;
  tableLabelName: string;
  tableComment?: string;
  columns: ColumnDef[];
  position?: { x: number; y: number };
  indexes?: DatabaseDraftIndex[];
}

export interface LocodeExpressionCalculateVariable {
  key?: string;
  name?: string;
  value?: string;
}

export interface LocodeExpressionCalculateInput {
  value: string;
  variables: LocodeExpressionCalculateVariable[];
}

export interface LocodeDatabaseResourceApi {
  previewTableDeletion?: (
    input: DatabaseTableRemovalInput & { applicationId: string },
  ) => Promise<DatabaseTableRemovalPreview>;
  deleteTableDefinition?: (
    input: DatabaseTableRemovalInput & { applicationId: string },
  ) => Promise<{ deleted: boolean }>;
  readDraftTableById?: (input: { tableId: string }) => Promise<
    | {
        resourceId: string;
        draft: DraftTableSnapshot;
      }
    | undefined
  >;
  batchPatch?: (input: DatabaseTableBatchInput) => Promise<unknown>;
  listDesignTables?: (
    resource: DatabaseResourceSummary,
  ) => Promise<Array<{ tableName: string; label?: string }>>;
  previewRevert?: (input: DatabaseTableRevertInput) => Promise<DatabaseTablePublishPreview>;
  revertTable?: (input: DatabaseTableRevertInput) => Promise<void>;
  listFieldTypeLabels?: (input: { topUnit: string }) => Promise<Record<string, string>>;
  listResources: (input: { applicationId: string }) => Promise<DatabaseResourceSummary[]>;
  listMetadataTableOptions: (
    resource: DatabaseResourceSummary,
    options?: { forceRefresh?: boolean },
  ) => Promise<LocodeDatabaseMetadataTableOption[]>;
  readMetadataTableSchema?: (
    resource: DatabaseResourceSummary,
    input: LocodeDatabaseMetadataTableSchemaInput,
  ) => Promise<ContextValueSchema>;
  getResourceDetail: (input: { resourceId: string }) => Promise<DatabaseResourceDetail>;
  testConnection: (input: CreateLocodeDatabaseResourceInput) => Promise<void>;
  createResource: (input: CreateLocodeDatabaseResourceInput) => Promise<DatabaseResourceSummary>;
  updateResource: (input: UpdateLocodeDatabaseResourceInput) => Promise<DatabaseResourceSummary>;
  readResourceSchemaSnapshot?: (input: {
    applicationId: string;
    resource: DatabaseResourceSummary;
  }) => Promise<LocodeDatabaseModuleTableDesignSnapshot | undefined>;
  /** 应用下全部 tableDesign 文档摘要（应用级 + 模块级） */
  listTableDesignDocuments?: (input: {
    applicationId: string;
  }) => Promise<LocodeTableDesignDocumentSummary[]>;
  deleteResource: (input: { resourceId: string }) => Promise<void>;
  readTableData: (input: DatabaseTableDataReadInput) => Promise<DatabaseTableDataReadResult>;
  readTableDataMetadata?: (input: {
    resourceId: string;
    tableId: string;
  }) => Promise<MetadataTableSnapshot>;
  createTableData?: (input: DatabaseTableDataCreateInput) => Promise<Record<string, unknown>>;
  updateTableData?: (input: DatabaseTableDataUpdateInput) => Promise<void>;
  deleteTableData?: (input: DatabaseTableDataDeleteInput) => Promise<void>;
  calculateExpression: (input: LocodeExpressionCalculateInput) => Promise<string | undefined>;
  syncTables: (input: SyncLocodeDatabaseMetadataInput) => Promise<LocodeDatabaseMetadataSyncResult>;
  createDraftTable?: (
    input: CreateLocodeDatabaseDraftTableInput,
  ) => Promise<DraftTableSnapshot | undefined>;
  saveDraftTableColumns?: (
    input: SaveLocodeDatabaseDraftTableColumnsInput,
  ) => Promise<DraftTableSnapshot | undefined>;
  saveDraftTableProperties?: (
    input: SaveLocodeDatabaseDraftTablePropertiesInput,
  ) => Promise<DraftTableSnapshot>;
  updateMetadataColumn?: (input: UpdateLocodeDatabaseMetadataColumnInput) => Promise<void>;
  listMetadataRelations?: (input: { tableId: string }) => Promise<MetadataRelationSnapshot[]>;
  createMetadataRelation?: (
    input: LocodeDatabaseMetadataRelationSaveInput,
  ) => Promise<MetadataRelationSnapshot | undefined>;
  updateMetadataRelation?: (
    input: LocodeDatabaseMetadataRelationSaveInput,
  ) => Promise<MetadataRelationSnapshot | undefined>;
  previewPublishTableSql?: (
    input: PublishLocodeDatabaseTableInput,
  ) => Promise<DatabaseTablePublishPreview>;
  readCreateTableSql?: (
    resource: DatabaseResourceSummary,
    input: ReadLocodeDatabaseSingleTableSchemaInput & { tableId: string },
  ) => Promise<string>;
  publishTable: (input: PublishLocodeDatabaseTableInput) => Promise<void>;
  readSingleTableSchema: (
    resource: DatabaseResourceSummary,
    input: ReadLocodeDatabaseSingleTableSchemaInput,
  ) => Promise<LocodeDatabaseSingleTableSchemaResult>;
  readPhysicalSchema: (
    resource: DatabaseResourceSummary,
    options?: {
      includeColumns?: boolean;
      concurrency?: number;
      onProgress?: (progress: { current: number; total: number; tableName?: string }) => void;
    },
  ) => Promise<PhysicalDatabaseSnapshot>;
  scanSchemaBundle: (
    resource: DatabaseResourceSummary,
    options?: {
      concurrency?: number;
      refreshMetadata?: boolean;
      onProgress?: (progress: {
        stage: 'physical' | 'draft' | 'metadata' | 'compare';
        current: number;
        total: number;
        tableName?: string;
        message?: string;
      }) => void;
    },
  ) => Promise<DatabaseSchemaBundle>;
}

function getUnifiedTableDesignKey(tableName: string): string {
  return `table:${normalizeDatabaseIdentifier(tableName)}`;
}

function cloneTableDesignPosition(position: { x: number; y: number }): { x: number; y: number } {
  return { x: position.x, y: position.y };
}

function parseTableDesignPosition(value: unknown, index: number): { x: number; y: number } {
  if (!isRecord(value)) {
    return buildPhysicalTablePosition(index);
  }
  const x = pickNumber(value, ['x', 'posX', 'pos_x']);
  const y = pickNumber(value, ['y', 'posY', 'pos_y']);
  if (x === undefined || y === undefined) {
    return buildPhysicalTablePosition(index);
  }
  return { x, y };
}

function cloneTableDesignGroups(document?: DatabaseERDocument): DatabaseGroup[] {
  return (document?.groups ?? []).map((group) => ({ ...group }));
}

function isTableDesignRelationType(value: unknown): value is RelationType {
  return typeof value === 'string' && TABLE_DESIGN_RELATION_TYPES.has(value as RelationType);
}

function createModuleTableDesignRelations<TTable extends { id: string; tableName: string }>(
  tables: TTable[],
  document?: DatabaseERDocument,
): LocodeDatabaseModuleTableDesignRelation[] {
  if (!document || document.edges.length === 0 || tables.length === 0) {
    return [];
  }

  const tableById = new Map(tables.map((table) => [table.id, table]));
  const tableIdByName = new Map(
    tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table.id]),
  );
  const tableNameByDocumentNodeId = new Map(
    document.nodes.map((node) => [node.id, node.data.tableName]),
  );

  return document.edges
    .map((edge, index) => {
      const sourceName =
        tableNameByDocumentNodeId.get(edge.source) ?? tableById.get(edge.source)?.tableName;
      const targetName =
        tableNameByDocumentNodeId.get(edge.target) ?? tableById.get(edge.target)?.tableName;
      const source = sourceName
        ? tableIdByName.get(normalizeDatabaseIdentifier(sourceName))
        : undefined;
      const target = targetName
        ? tableIdByName.get(normalizeDatabaseIdentifier(targetName))
        : undefined;
      if (!source || !target) {
        return undefined;
      }

      const relationType = isTableDesignRelationType(edge.data?.relationType)
        ? edge.data.relationType
        : undefined;
      const metadataRelationId = pickString(edge.data ?? {}, ['metadataRelationId', 'relationId']);
      const relationName = pickString(edge.data ?? {}, ['relationName']);
      const relationComment = pickString(edge.data ?? {}, ['relationComment']);
      const relationDetail = normalizeStringRecord(edge.data?.relationDetail);
      return {
        id: edge.id || `relation_${index + 1}`,
        source,
        target,
        ...(edge.sourceHandle ? { sourceHandle: edge.sourceHandle } : {}),
        ...(edge.targetHandle ? { targetHandle: edge.targetHandle } : {}),
        ...(relationType ? { relationType } : {}),
        ...(metadataRelationId ? { metadataRelationId } : {}),
        ...(relationName ? { relationName } : {}),
        ...(relationComment ? { relationComment } : {}),
        ...(relationDetail ? { relationDetail } : {}),
      };
    })
    .filter((relation): relation is LocodeDatabaseModuleTableDesignRelation => Boolean(relation));
}

function serializeTableDesignColumn<TColumn extends SchemaColumnSnapshot>(
  column: TColumn,
): TColumn {
  return {
    name: column.name,
    type: column.type,
    ...(column.isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(column.isForeignKey ? { isForeignKey: true } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(column.label ? { label: column.label } : {}),
    ...(column.length !== undefined ? { length: column.length } : {}),
    ...(column.scale !== undefined ? { scale: column.scale } : {}),
    ...(column.fieldType ? { fieldType: column.fieldType } : {}),
    ...(column.propertyName ? { propertyName: column.propertyName } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue !== undefined ? { defaultValue: column.defaultValue } : {}),
    ...(column.raw ? { raw: cloneRawRecord(column.raw) } : {}),
  } as TColumn;
}

function createPhysicalTableDesignContent(
  table: PhysicalTableSnapshot,
): LocodeDatabaseModulePhysicalTableContent {
  const content = { ...table } as Partial<PhysicalTableSnapshot>;
  delete content.position;
  return {
    ...(content as Omit<PhysicalTableSnapshot, 'position'>),
    columns: table.columns.map((column) => serializeTableDesignColumn(column)),
  };
}

function createMetadataTableDesignContent(
  table: MetadataTableSnapshot,
): LocodeDatabaseModuleMetadataTableContent {
  const content = { ...table } as Partial<MetadataTableSnapshot>;
  delete content.position;
  delete content.groupIds;
  return {
    ...(content as Omit<MetadataTableSnapshot, 'position' | 'groupIds'>),
    columns: table.columns.map((column) => serializeTableDesignColumn(column)),
  };
}

function createDraftTableDesignContent(
  table: DraftTableSnapshot,
): LocodeDatabaseModuleDraftTableContent {
  const content = { ...table } as Partial<DraftTableSnapshot>;
  delete content.position;
  delete content.groupIds;
  return {
    ...(content as Omit<DraftTableSnapshot, 'position' | 'groupIds'>),
    columns: table.columns.map((column) => serializeTableDesignColumn(column)),
  };
}

function isSyntheticDraftTableSnapshot(table: DraftTableSnapshot): boolean {
  return table.id.trim().toUpperCase().startsWith('TABLE:');
}

function collectUnifiedTableDesignNames(bundle: DatabaseSchemaBundle): string[] {
  const seen = new Set<string>();
  const orderedNames: string[] = [];
  const append = (tableName: string): void => {
    const normalizedName = normalizeDatabaseIdentifier(tableName);
    if (seen.has(normalizedName)) {
      return;
    }
    seen.add(normalizedName);
    orderedNames.push(tableName);
  };
  const primaryTables =
    bundle.metadata.tables.length > 0
      ? bundle.metadata.tables
      : bundle.physical.tables.length > 0
        ? bundle.physical.tables
        : bundle.draft.tables;
  primaryTables.forEach((table) => append(table.tableName));
  bundle.physical.tables.forEach((table) => append(table.tableName));
  bundle.metadata.tables.forEach((table) => append(table.tableName));
  bundle.draft.tables.forEach((table) => append(table.tableName));
  return orderedNames;
}

function createUnifiedTableDesignGraph(
  bundle: DatabaseSchemaBundle,
  document?: DatabaseERDocument,
): LocodeDatabaseModuleTableDesignGraph {
  const documentNodeByTableName = new Map(
    (document?.nodes ?? []).map((node) => [normalizeDatabaseIdentifier(node.data.tableName), node]),
  );
  const physicalByName = new Map(
    bundle.physical.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const metadataByName = new Map(
    bundle.metadata.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const draftByName = new Map(
    bundle.draft.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const tables = collectUnifiedTableDesignNames(bundle).map((tableName, index) => {
    const normalizedName = normalizeDatabaseIdentifier(tableName);
    const documentNode = documentNodeByTableName.get(normalizedName);
    const metadataTable = metadataByName.get(normalizedName);
    const physicalTable = physicalByName.get(normalizedName);
    const draftTable = draftByName.get(normalizedName);
    const groupIds = documentNode?.data.groupIds ?? metadataTable?.groupIds ?? draftTable?.groupIds;
    return {
      id: documentNode?.id ?? tableIdentityKey(bundle.metadata.id, tableName),
      resourceId: bundle.metadata.id,
      tableName:
        metadataTable?.tableName ?? physicalTable?.tableName ?? draftTable?.tableName ?? tableName,
      position: cloneTableDesignPosition(
        documentNode?.position ??
          metadataTable?.position ??
          physicalTable?.position ??
          draftTable?.position ??
          buildPhysicalTablePosition(index),
      ),
      ...(groupIds ? { groupIds } : {}),
    };
  });

  const databaseType = resolveSnapshotDatabaseType(
    bundle.physical.databaseType,
    bundle.metadata.databaseType,
    bundle.draft.databaseType,
  );

  return {
    id: bundle.metadata.id || bundle.physical.id || bundle.draft.id,
    name: bundle.metadata.name || bundle.physical.name || bundle.draft.name,
    ...(databaseType ? { databaseType } : {}),
    tableIds: tables.map((table) => table.id),
    tables,
    relations: createModuleTableDesignRelations(tables, document),
    groups: cloneTableDesignGroups(document),
  };
}

function createUnifiedTableDesignTables(
  bundle: DatabaseSchemaBundle,
): LocodeDatabaseModuleUnifiedTableContent[] {
  const physicalByName = new Map(
    bundle.physical.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const metadataByName = new Map(
    bundle.metadata.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const draftByName = new Map(
    bundle.draft.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );

  return collectUnifiedTableDesignNames(bundle).map((tableName) => {
    const normalizedName = normalizeDatabaseIdentifier(tableName);
    const physicalTable = physicalByName.get(normalizedName);
    const metadataTable = metadataByName.get(normalizedName);
    const rawDraftTable = draftByName.get(normalizedName);
    const draftTable =
      rawDraftTable && !isSyntheticDraftTableSnapshot(rawDraftTable) ? rawDraftTable : undefined;
    const canonicalTable = metadataTable ?? physicalTable ?? draftTable;
    const tableLabelName =
      metadataTable?.tableLabelName ?? physicalTable?.tableLabelName ?? draftTable?.tableLabelName;
    const tableComment =
      metadataTable?.tableComment ?? physicalTable?.tableComment ?? draftTable?.tableComment;
    return {
      resourceId: bundle.metadata.id,
      id: getUnifiedTableDesignKey(canonicalTable?.tableName ?? tableName),
      tableName: canonicalTable?.tableName ?? tableName,
      ...(tableLabelName ? { tableLabelName } : {}),
      ...(tableComment ? { tableComment } : {}),
      sources: {
        ...(physicalTable ? { physical: createPhysicalTableDesignContent(physicalTable) } : {}),
        ...(metadataTable ? { metadata: createMetadataTableDesignContent(metadataTable) } : {}),
        ...(draftTable ? { draft: createDraftTableDesignContent(draftTable) } : {}),
      },
    };
  });
}

function createAiContextColumn(column: SchemaColumnSnapshot): LocodeDatabaseAiColumnContext {
  return {
    name: column.name,
    type: column.type,
    ...(column.propertyName ? { propertyName: column.propertyName } : {}),
    ...(column.label ? { label: column.label } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(column.fieldType ? { fieldType: column.fieldType } : {}),
    ...(column.length !== undefined ? { length: column.length } : {}),
    ...(column.scale !== undefined ? { scale: column.scale } : {}),
    ...(column.isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(column.isForeignKey ? { isForeignKey: true } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue !== undefined ? { defaultValue: column.defaultValue } : {}),
    ...(column.autoCreateRule ? { autoCreateRule: column.autoCreateRule } : {}),
    ...(column.autoCreateCondition ? { autoCreateCondition: column.autoCreateCondition } : {}),
    ...(column.autoCreateParam ? { autoCreateParam: column.autoCreateParam } : {}),
    ...(column.referenceType ? { referenceType: column.referenceType } : {}),
    ...(column.referenceData ? { referenceData: column.referenceData } : {}),
    ...(column.reference ? { reference: { ...column.reference } } : {}),
  };
}

function createStableHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).padStart(7, '0').slice(-7);
}

export function createLocodeDatabaseAiTableKey(tableName: string): string {
  const normalizedName = normalizeDatabaseIdentifier(tableName);
  const safeName = normalizedName
    .replace(/[^\w.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  return `${safeName || 'table'}_${createStableHash(normalizedName)}`;
}

function createAiContextTable(input: {
  resource: DatabaseResourceSummary;
  scannedAt: string;
  databaseType?: PhysicalDatabaseSnapshot['databaseType'];
  tableName: string;
  metadataTable?: MetadataTableSnapshot;
  physicalTable?: PhysicalTableSnapshot;
  draftTable?: DraftTableSnapshot;
}): LocodeDatabaseAiTableContextContent {
  const { resource, scannedAt, databaseType, tableName, metadataTable, physicalTable, draftTable } =
    input;
  const sourceTable = metadataTable ?? physicalTable ?? draftTable;
  const columnsSource: LocodeDatabaseAiColumnSource = metadataTable
    ? 'metadata'
    : physicalTable
      ? 'physical'
      : 'draft';
  const classification: LocodeDatabaseAiTableClassification = metadataTable
    ? 'metadata_backed'
    : physicalTable
      ? 'physical_only'
      : 'draft_only';
  const tableLabelName =
    metadataTable?.tableLabelName ?? physicalTable?.tableLabelName ?? draftTable?.tableLabelName;
  const tableComment =
    metadataTable?.tableComment ?? physicalTable?.tableComment ?? draftTable?.tableComment;

  return {
    type: LOCODE_DATABASE_AI_TABLE_CONTEXT_TYPE,
    version: LOCODE_DATABASE_AI_CONTEXT_VERSION,
    resourceId: resource.serviceId,
    resourceName: resource.serviceName,
    scannedAt,
    ...(databaseType ? { databaseType } : {}),
    tableKey: createLocodeDatabaseAiTableKey(sourceTable?.tableName ?? tableName),
    tableName: sourceTable?.tableName ?? tableName,
    ...(tableLabelName ? { tableLabelName } : {}),
    ...(tableComment ? { tableComment } : {}),
    classification,
    hasMetadata: Boolean(metadataTable),
    hasPhysical: Boolean(physicalTable),
    hasDraft: Boolean(draftTable),
    ...(metadataTable?.id ? { metadataTableId: metadataTable.id } : {}),
    ...(physicalTable?.id ? { physicalTableId: physicalTable.id } : {}),
    ...(draftTable?.id ? { draftTableId: draftTable.id } : {}),
    ...(draftTable?.publishStatus ? { draftPublishStatus: draftTable.publishStatus } : {}),
    columnsSource,
    columns: (sourceTable?.columns ?? []).map((column) => createAiContextColumn(column)),
    ...(metadataTable
      ? { metadataColumns: metadataTable.columns.map((column) => createAiContextColumn(column)) }
      : {}),
    ...(physicalTable
      ? { physicalColumns: physicalTable.columns.map((column) => createAiContextColumn(column)) }
      : {}),
    ...(draftTable
      ? { draftColumns: draftTable.columns.map((column) => createAiContextColumn(column)) }
      : {}),
  };
}

export function createLocodeDatabaseAiTableContextContents(
  resource: DatabaseResourceSummary,
  schemaBundle: DatabaseSchemaBundle,
): LocodeDatabaseAiTableContextContent[] {
  const bundle = cloneDatabaseSchemaBundle(schemaBundle);
  const physicalByName = new Map(
    bundle.physical.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const metadataByName = new Map(
    bundle.metadata.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const draftByName = new Map(
    bundle.draft.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const databaseType = resolveSnapshotDatabaseType(
    bundle.physical.databaseType,
    bundle.metadata.databaseType,
    bundle.draft.databaseType,
  );

  return collectUnifiedTableDesignNames(bundle).map((tableName) => {
    const normalizedName = normalizeDatabaseIdentifier(tableName);
    const metadataTable = metadataByName.get(normalizedName);
    const physicalTable = physicalByName.get(normalizedName);
    const rawDraftTable = draftByName.get(normalizedName);
    return createAiContextTable({
      resource,
      scannedAt: bundle.scannedAt,
      ...(databaseType ? { databaseType } : {}),
      tableName,
      ...(metadataTable ? { metadataTable } : {}),
      ...(physicalTable ? { physicalTable } : {}),
      ...(rawDraftTable && !isSyntheticDraftTableSnapshot(rawDraftTable)
        ? { draftTable: rawDraftTable }
        : {}),
    });
  });
}

function createLocodeDatabaseAiRelationContexts(
  schemaBundle: DatabaseSchemaBundle,
): LocodeDatabaseAiRelationContext[] {
  const bundle = cloneDatabaseSchemaBundle(schemaBundle);
  const tableById = new Map(bundle.metadata.tables.map((table) => [table.id, table]));
  const relations: LocodeDatabaseAiRelationContext[] = [];
  for (const relation of bundle.metadata.relations ?? []) {
    const parentTable = tableById.get(relation.parentTableId);
    const childTable = tableById.get(relation.childTableId);
    const relationDetail = normalizeStringRecord(relation.relationDetail);
    if (!relation.relationId || !relation.relationName || !relationDetail) {
      continue;
    }
    const parentTableName = relation.parentTableName ?? parentTable?.tableName;
    const childTableName = relation.childTableName ?? childTable?.tableName;
    relations.push({
      relationId: relation.relationId,
      relationName: relation.relationName,
      ...(relation.relationComment ? { relationComment: relation.relationComment } : {}),
      parentTableId: relation.parentTableId,
      ...(parentTableName ? { parentTableName } : {}),
      childTableId: relation.childTableId,
      ...(childTableName ? { childTableName } : {}),
      relationDetail,
    });
  }
  return relations;
}

export function createLocodeDatabaseAiContextContent(
  resource: DatabaseResourceSummary,
  schemaBundle: DatabaseSchemaBundle,
  tableContextReferences: Record<string, LocodeDatabaseAiTableContextReference> = {},
): LocodeDatabaseAiContextContent {
  const bundle = cloneDatabaseSchemaBundle(schemaBundle);
  const databaseType = resolveSnapshotDatabaseType(
    bundle.physical.databaseType,
    bundle.metadata.databaseType,
    bundle.draft.databaseType,
  );
  const tableContexts = createLocodeDatabaseAiTableContextContents(resource, bundle);
  const relations = createLocodeDatabaseAiRelationContexts(bundle);

  return {
    type: LOCODE_DATABASE_AI_CONTEXT_TYPE,
    version: LOCODE_DATABASE_AI_CONTEXT_VERSION,
    resourceId: resource.serviceId,
    resourceName: resource.serviceName,
    scannedAt: bundle.scannedAt,
    ...(databaseType ? { databaseType } : {}),
    tables: tableContexts.map((table) => {
      const reference = tableContextReferences[table.tableKey];
      return {
        tableKey: table.tableKey,
        tableName: table.tableName,
        ...(table.tableLabelName ? { tableLabelName: table.tableLabelName } : {}),
        ...(table.tableComment ? { tableComment: table.tableComment } : {}),
        classification: table.classification,
        hasMetadata: table.hasMetadata,
        hasPhysical: table.hasPhysical,
        hasDraft: table.hasDraft,
        ...(table.metadataTableId ? { metadataTableId: table.metadataTableId } : {}),
        ...(reference?.fileId ? { tableContextFileId: reference.fileId } : {}),
        ...(reference?.fileName ? { tableContextFileName: reference.fileName } : {}),
      };
    }),
    ...(relations.length > 0 ? { relations } : {}),
  };
}

export function createLocodeDatabaseModuleTableDesignContent(
  resource: DatabaseResourceSummary,
  schemaBundle: DatabaseSchemaBundle,
  document?: DatabaseERDocument,
): LocodeDatabaseModuleTableDesignContent {
  if (document?.docId) {
    // The file owns references and layout; shared snapshots only refresh their sources.
    const content = serializeDesignDocument(
      document,
    ) as unknown as LocodeDatabaseModuleTableDesignContent;
    const liveTables = schemaBundle.byResource
      ? (document.resources ?? []).flatMap((ref) => {
          const bundle = schemaBundle.byResource![ref.resourceId];
          if (!bundle)
            throw shellError(() =>
              shellText('messages.databaseParameterHasNoDesignSnapshotAndCannotBeOverwritten', {
                value1: ref.resourceName,
              }),
            );
          return createUnifiedTableDesignTables(bundle).map((table) => ({
            ...table,
            resourceId: ref.resourceId,
          }));
        })
      : createUnifiedTableDesignTables(schemaBundle).map((table) => ({
          ...table,
          resourceId: resource.serviceId,
        }));
    const liveByIdentity = new Map(
      liveTables.map((table) => [tableIdentityKey(table.resourceId, table.tableName), table]),
    );
    return {
      ...content,
      resourceId: content.resources.length === 1 ? content.resources[0]!.resourceId : '',
      resourceName: document.name,
      scannedAt: schemaBundle.scannedAt,
      tables: content.tables.map((member) => {
        const live = liveByIdentity.get(tableIdentityKey(member.resourceId, member.tableName));
        const original = Array.isArray(document.tableDesignSource?.tables)
          ? document.tableDesignSource.tables.find(
              (table) =>
                isRecord(table) &&
                table.resourceId === member.resourceId &&
                typeof table.tableName === 'string' &&
                normalizeDatabaseIdentifier(table.tableName) ===
                  normalizeDatabaseIdentifier(member.tableName),
            )
          : undefined;
        const sources: Record<string, unknown> = {
          ...(isRecord(original) && isRecord(original.sources) ? original.sources : member.sources),
        };
        return {
          ...member,
          ...live,
          id: member.id,
          resourceId: member.resourceId,
          tableName: member.tableName,
          sources: {
            ...sources,
            ...Object.fromEntries(
              Object.entries(live?.sources ?? {}).map(([key, value]) => [
                key,
                {
                  ...(isRecord(sources[key]) ? sources[key] : {}),
                  ...(isRecord(value) ? value : {}),
                },
              ]),
            ),
          },
        };
      }),
    };
  }
  if (schemaBundle.byResource && document?.resources) {
    const parts = document.resources.map((ref) => {
      const bundle = schemaBundle.byResource![ref.resourceId];
      if (!bundle)
        throw shellError(() =>
          shellText('messages.databaseParameterHasNoDesignSnapshotAndCannotBeOverwritten', {
            value1: ref.resourceName,
          }),
        );
      const nodes = document.nodes.filter((node) => node.data.resourceId === ref.resourceId);
      const ids = new Set(nodes.map((node) => node.id));
      return createLocodeDatabaseModuleTableDesignContent(
        { serviceId: ref.resourceId, serviceName: ref.resourceName },
        bundle,
        {
          ...document,
          resources: [ref],
          nodes,
          edges: document.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)),
        },
      );
    });
    if (parts.length === 1) return parts[0]!;
    const first = parts[0];
    const canonical = serializeDesignDocument(document);
    const graph = {
      ...canonical.graph,
      ...(first?.graph ?? {
        id: document.id,
        name: document.name,
        tableIds: [],
        tables: [],
        relations: [],
        groups: [],
      }),
      id: document.id,
      name: document.name,
      viewport: document.viewport,
      tableIds: parts.flatMap((part) => part.graph.tableIds),
      tables: parts.flatMap((part) => part.graph.tables),
      // Existing cross-database edges remain display information.
      relations: document.edges.map((edge) => ({
        ...(Array.isArray(canonical.graph.relations)
          ? (canonical.graph.relations as Array<Record<string, unknown>>).find(
              (item) => item.id === edge.id,
            )
          : {}),
        id: edge.id,
        source: edge.source,
        target: edge.target,
        ...(edge.sourceHandle ? { sourceHandle: edge.sourceHandle } : {}),
        ...(edge.targetHandle ? { targetHandle: edge.targetHandle } : {}),
        ...edge.data,
      })),
      groups: document.groups,
    };
    const result: LocodeDatabaseModuleTableDesignContent = {
      ...document.tableDesignSource,
      type: MODULE_TABLE_DESIGN_TYPE,
      version: MODULE_TABLE_DESIGN_VERSION,
      format: 'unified' as const,
      resourceId: '',
      resourceName: document.name,
      resources: document.resources,
      scannedAt: schemaBundle.scannedAt,
      graph,
      tables: parts.flatMap((part) => part.tables),
    };
    delete (result as unknown as Record<string, unknown>).managedBy;
    delete (result as unknown as Record<string, unknown>).management;
    return result;
  }
  const bundle = cloneDatabaseSchemaBundle(schemaBundle);
  const databaseType = resolveDatabaseResourceBackendType(resource, bundle.physical.databaseType);
  const graph = createUnifiedTableDesignGraph(bundle, document);
  const layout = new Map(graph.tables.map((table) => [table.tableName.toUpperCase(), table]));
  const oldTables = Array.isArray(document?.tableDesignSource?.tables)
    ? document.tableDesignSource.tables
    : [];
  const tables = createUnifiedTableDesignTables(bundle)
    .filter((table) => layout.has(table.tableName.toUpperCase()))
    .map((table) => {
      const old = oldTables.find(
        (item) =>
          isRecord(item) &&
          item.resourceId === resource.serviceId &&
          typeof item.tableName === 'string' &&
          item.tableName.toUpperCase() === table.tableName.toUpperCase(),
      );
      return {
        ...(isRecord(old) ? old : {}),
        ...table,
        sources: {
          ...(isRecord(old) && isRecord(old.sources) ? old.sources : {}),
          ...Object.fromEntries(
            Object.entries(table.sources).map(([key, value]) => [
              key,
              {
                ...(isRecord(old) && isRecord(old.sources) && isRecord(old.sources[key])
                  ? old.sources[key]
                  : {}),
                ...(isRecord(value) ? value : {}),
              },
            ]),
          ),
        },
        id: layout.get(table.tableName.toUpperCase())!.id,
        resourceId: resource.serviceId,
      };
    });
  return {
    ...document?.tableDesignSource,
    type: MODULE_TABLE_DESIGN_TYPE,
    version: MODULE_TABLE_DESIGN_VERSION,
    resources: [
      {
        resourceId: resource.serviceId,
        resourceName: resource.serviceName,
        ...(databaseType ? { databaseType } : {}),
      },
    ],
    resourceId: resource.serviceId,
    resourceName: resource.serviceName,
    scannedAt: bundle.scannedAt,
    format: 'unified',
    graph: document
      ? {
          ...serializeDesignDocument({
            ...document,
            resources: document.resources ?? [
              { resourceId: resource.serviceId, resourceName: resource.serviceName },
            ],
          }).graph,
          ...graph,
          relations: graph.relations.map((relation) => ({
            ...(isRecord(document.tableDesignSource?.graph) &&
            Array.isArray(document.tableDesignSource.graph.relations)
              ? document.tableDesignSource.graph.relations.find(
                  (item) => isRecord(item) && item.id === relation.id,
                )
              : {}),
            ...relation,
          })),
          viewport: document.viewport,
          tables: graph.tables.map((layout) => {
            const original =
              isRecord(document.tableDesignSource?.graph) &&
              Array.isArray(document.tableDesignSource.graph.tables)
                ? document.tableDesignSource.graph.tables.find(
                    (item) => isRecord(item) && item.id === layout.id,
                  )
                : undefined;
            return { ...(isRecord(original) ? original : {}), ...layout };
          }),
        }
      : graph,
    tables,
  };
}

function isEmptyTableDesignPayload(payload: unknown): boolean {
  return (
    payload === undefined ||
    payload === null ||
    (isRecord(payload) && Object.keys(payload).length === 0)
  );
}

function parseTableDesignGroups(value: unknown): DatabaseGroup[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item) => {
      if (!isRecord(item)) {
        return undefined;
      }
      const id = pickString(item, ['id']);
      const name = pickString(item, ['name']);
      const order = pickNumber(item, ['order']);
      if (!id || !name || order === undefined) {
        return undefined;
      }
      return { id, name, order };
    })
    .filter((group): group is DatabaseGroup => Boolean(group))
    .sort((left, right) => left.order - right.order);
}

function parseTableDesignRelations(value: unknown): LocodeDatabaseModuleTableDesignRelation[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item, index) => {
      if (!isRecord(item)) {
        return undefined;
      }
      const source = pickString(item, ['source']);
      const target = pickString(item, ['target']);
      if (!source || !target) {
        return undefined;
      }
      const sourceHandle = pickString(item, ['sourceHandle']);
      const targetHandle = pickString(item, ['targetHandle']);
      const relationType = isTableDesignRelationType(item.relationType)
        ? item.relationType
        : undefined;
      const metadataRelationId = pickString(item, ['metadataRelationId', 'relationId']);
      const relationName = pickString(item, ['relationName']);
      const relationComment = pickString(item, ['relationComment']);
      const relationDetail = normalizeStringRecord(item.relationDetail);
      return {
        id: pickString(item, ['id']) ?? `relation_${index + 1}`,
        source,
        target,
        ...(sourceHandle ? { sourceHandle } : {}),
        ...(targetHandle ? { targetHandle } : {}),
        ...(relationType ? { relationType } : {}),
        ...(metadataRelationId ? { metadataRelationId } : {}),
        ...(relationName ? { relationName } : {}),
        ...(relationComment ? { relationComment } : {}),
        ...(relationDetail ? { relationDetail } : {}),
      };
    })
    .filter((relation): relation is LocodeDatabaseModuleTableDesignRelation => Boolean(relation));
}

function parseModuleTableDesignGraph(
  value: unknown,
  fallback: {
    id: string;
    name: string;
    databaseType?: PhysicalDatabaseSnapshot['databaseType'];
  },
): LocodeDatabaseModuleTableDesignGraph | undefined {
  if (!isRecord(value) || !Array.isArray(value.tables)) {
    return undefined;
  }
  const id = pickString(value, ['id']) ?? fallback.id;
  const name = pickString(value, ['name']) ?? fallback.name;
  if (!id || !name) {
    return undefined;
  }
  const databaseType = resolveSnapshotDatabaseType(value.databaseType, fallback.databaseType);
  const viewport = isRecord(value.viewport)
    ? {
        x: pickNumber(value.viewport, ['x']) ?? 0,
        y: pickNumber(value.viewport, ['y']) ?? 0,
        zoom: pickNumber(value.viewport, ['zoom']) ?? 1,
      }
    : undefined;
  const tables = value.tables
    .map((item, index) => {
      if (!isRecord(item)) {
        return undefined;
      }
      const tableId = pickString(item, ['id', 'tableId']);
      const tableName = pickString(item, ['tableName', 'name']);
      if (!tableId || !tableName) {
        return undefined;
      }
      const groupIds = Array.isArray(item.groupIds)
        ? item.groupIds.filter((id): id is string => typeof id === 'string')
        : undefined;
      return {
        id: tableId,
        ...(typeof item.resourceId === 'string' ? { resourceId: item.resourceId } : {}),
        tableName,
        position: parseTableDesignPosition(item.position, index),
        ...(groupIds ? { groupIds } : {}),
      };
    })
    .filter((table): table is LocodeDatabaseModuleTableDesignTableLayout => Boolean(table));
  const tableIds = Array.isArray(value.tableIds)
    ? value.tableIds.filter(
        (item): item is string => typeof item === 'string' && item.trim().length > 0,
      )
    : tables.map((table) => table.id);
  return {
    id,
    name,
    ...(databaseType ? { databaseType } : {}),
    ...(viewport ? { viewport } : {}),
    tableIds,
    tables,
    relations: parseTableDesignRelations(value.relations),
    groups: parseTableDesignGroups(value.groups),
  };
}

function parseTableDesignColumns<TColumn extends SchemaColumnSnapshot>(
  value: unknown,
  source: 'physical' | 'metadata' | 'draft',
): TColumn[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item) => {
      if (!isRecord(item)) {
        return undefined;
      }
      const raw = isRecord(item.raw) ? cloneRawRecord(item.raw) : undefined;
      const normalized = normalizeSourceColumnBase(raw ? { ...raw, ...item } : item, source, {
        includeBackendAliases: Boolean(raw),
      });
      if (!normalized) {
        return undefined;
      }
      return {
        ...normalized,
        raw: raw ?? cloneRawRecord(item),
      } as TColumn;
    })
    .filter((column): column is TColumn => Boolean(column));
}

function parsePhysicalTableDesignContent(
  value: unknown,
): LocodeDatabaseModulePhysicalTableContent | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const id = pickString(value, ['id', 'tableId']);
  const tableName = pickString(value, ['tableName', 'name']);
  if (!id || !tableName) {
    return undefined;
  }
  const tableLabelName = pickString(value, ['tableLabelName']);
  const tableComment = pickString(value, ['tableComment']);
  const tableType = pickString(value, ['tableType']);
  return {
    id,
    tableName,
    ...(tableLabelName ? { tableLabelName } : {}),
    ...(tableComment ? { tableComment } : {}),
    ...(tableType ? { tableType } : {}),
    columns: parseTableDesignColumns<PhysicalColumnSnapshot>(value.columns, 'physical'),
  };
}

function parseMetadataTableDesignContent(
  value: unknown,
): LocodeDatabaseModuleMetadataTableContent | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const id = pickString(value, ['id', 'tableId']);
  const tableName = pickString(value, ['tableName', 'name']);
  if (!id || !tableName) {
    return undefined;
  }
  const tableLabelName = pickString(value, ['tableLabelName']);
  const tableComment =
    typeof value.tableComment === 'string' ? value.tableComment.trim() : undefined;
  return {
    id,
    tableName,
    ...readTableBusinessProperties(value),
    ...(tableLabelName ? { tableLabelName } : {}),
    ...(tableComment !== undefined ? { tableComment } : {}),
    columns: parseTableDesignColumns<MetadataColumnSnapshot>(value.columns, 'metadata'),
  };
}

function parseDraftTableDesignContent(
  value: unknown,
): LocodeDatabaseModuleDraftTableContent | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const id = pickString(value, ['id', 'tableId']);
  const tableName = pickString(value, ['tableName', 'name']);
  if (!id || !tableName) {
    return undefined;
  }
  const tableLabelName = pickString(value, ['tableLabelName']);
  const tableComment = pickString(value, ['tableComment']);
  const publishStatus = pickString(value, ['publishStatus']);
  const publishStatusCheckError = pickString(value, ['publishStatusCheckError']);
  return {
    id,
    tableName,
    ...readTableBusinessProperties(value),
    ...(tableLabelName ? { tableLabelName } : {}),
    ...(tableComment ? { tableComment } : {}),
    ...(publishStatus === 'N' || publishStatus === 'W' || publishStatus === 'S'
      ? { publishStatus }
      : {}),
    ...(publishStatusCheckError ? { publishStatusCheckError } : {}),
    columns: parseTableDesignColumns<DraftColumnSnapshot>(value.columns, 'draft'),
  };
}

function withFallbackTableName(value: unknown, tableName: string): unknown {
  if (!isRecord(value)) {
    return value;
  }
  if (typeof value.tableName === 'string' || typeof value.name === 'string') {
    return value;
  }
  return {
    ...value,
    tableName,
  };
}

function isSyntheticUnifiedDraftContent(
  draft: LocodeDatabaseModuleDraftTableContent | undefined,
): boolean {
  return Boolean(draft && draft.id.trim().toUpperCase().startsWith('TABLE:'));
}

function parseUnifiedTableDesignContent(
  value: unknown,
): LocodeDatabaseModuleUnifiedTableContent | undefined {
  if (!isRecord(value) || !isRecord(value.sources)) {
    return undefined;
  }
  const tableName = pickString(value, ['tableName', 'name']);
  if (!tableName) {
    return undefined;
  }
  const id = pickString(value, ['id', 'tableId']) ?? getUnifiedTableDesignKey(tableName);
  const tableLabelName = pickString(value, ['tableLabelName']);
  const tableComment = pickString(value, ['tableComment']);
  const physical = parsePhysicalTableDesignContent(
    withFallbackTableName(value.sources.physical, tableName),
  );
  const metadata = parseMetadataTableDesignContent(
    withFallbackTableName(value.sources.metadata, tableName),
  );
  const parsedDraft = parseDraftTableDesignContent(
    withFallbackTableName(value.sources.draft, tableName),
  );
  const draft = isSyntheticUnifiedDraftContent(parsedDraft) ? undefined : parsedDraft;
  if (!physical && !metadata && !draft) {
    return undefined;
  }
  return {
    resourceId: pickString(value, ['resourceId']) ?? '',
    id,
    tableName,
    ...(tableLabelName ? { tableLabelName } : {}),
    ...(tableComment ? { tableComment } : {}),
    sources: {
      ...(physical ? { physical } : {}),
      ...(metadata ? { metadata } : {}),
      ...(draft ? { draft } : {}),
    },
  };
}

function getUnifiedTableLayout(
  graph: LocodeDatabaseModuleTableDesignGraph,
  table: LocodeDatabaseModuleUnifiedTableContent,
): LocodeDatabaseModuleTableDesignTableLayout | undefined {
  return (
    graph.tables.find((layout) => layout.id === table.id) ??
    graph.tables.find(
      (layout) =>
        layout.resourceId === table.resourceId &&
        normalizeDatabaseIdentifier(layout.tableName) ===
          normalizeDatabaseIdentifier(table.tableName),
    )
  );
}

function buildMetadataRelationsFromUnifiedTableDesign(
  graph: LocodeDatabaseModuleTableDesignGraph,
  tables: LocodeDatabaseModuleUnifiedTableContent[],
): MetadataRelationSnapshot[] {
  const metadataByGraphId = new Map<string, LocodeDatabaseModuleMetadataTableContent>();
  const metadataByTableId = new Map<string, LocodeDatabaseModuleMetadataTableContent>();
  for (const table of tables) {
    const metadata = table.sources.metadata;
    if (!metadata) {
      continue;
    }
    metadataByGraphId.set(table.id, metadata);
    metadataByTableId.set(metadata.id, metadata);
  }

  const relations: MetadataRelationSnapshot[] = [];
  for (const relation of graph.relations) {
    const parent = metadataByGraphId.get(relation.source) ?? metadataByTableId.get(relation.source);
    const child = metadataByGraphId.get(relation.target) ?? metadataByTableId.get(relation.target);
    const relationDetail = normalizeStringRecord(relation.relationDetail);
    if (!parent || !child || !relationDetail) {
      continue;
    }
    const relationId = relation.metadataRelationId ?? relation.id;
    const relationName = relation.relationName ?? relation.id;
    if (!relationId || !relationName) {
      continue;
    }
    relations.push({
      relationId,
      relationName,
      ...(relation.relationComment ? { relationComment: relation.relationComment } : {}),
      parentTableId: parent.id,
      parentTableName: parent.tableName,
      childTableId: child.id,
      childTableName: child.tableName,
      relationDetail,
    });
  }
  return relations;
}

function buildPhysicalSnapshotFromUnifiedTableDesign(
  graph: LocodeDatabaseModuleTableDesignGraph,
  tables: LocodeDatabaseModuleUnifiedTableContent[],
): PhysicalDatabaseSnapshot {
  const snapshotTables = tables
    .map((table, index): PhysicalTableSnapshot | undefined => {
      const physical = table.sources.physical;
      if (!physical) {
        return undefined;
      }
      const layout = getUnifiedTableLayout(graph, table);
      return {
        ...physical,
        resourceId: table.resourceId,
        position: layout
          ? cloneTableDesignPosition(layout.position)
          : buildPhysicalTablePosition(index),
        columns: physical.columns.map((column) => ({ ...column })),
      };
    })
    .filter((table): table is PhysicalTableSnapshot => Boolean(table));

  return clonePhysicalDatabaseSnapshot({
    id: graph.id,
    name: graph.name,
    ...(graph.databaseType ? { databaseType: graph.databaseType } : {}),
    tables: snapshotTables,
  });
}

function buildMetadataSnapshotFromUnifiedTableDesign(
  graph: LocodeDatabaseModuleTableDesignGraph,
  tables: LocodeDatabaseModuleUnifiedTableContent[],
): MetadataDatabaseSnapshot {
  const snapshotTables = tables
    .map((table, index): MetadataTableSnapshot | undefined => {
      const metadata = table.sources.metadata;
      if (!metadata) {
        return undefined;
      }
      const layout = getUnifiedTableLayout(graph, table);
      return {
        ...metadata,
        resourceId: table.resourceId,
        ...(layout?.groupIds ? { groupIds: layout.groupIds } : {}),
        position: layout
          ? cloneTableDesignPosition(layout.position)
          : buildPhysicalTablePosition(index),
        columns: metadata.columns.map((column) => ({ ...column })),
      };
    })
    .filter((table): table is MetadataTableSnapshot => Boolean(table));

  return cloneMetadataDatabaseSnapshot({
    id: graph.id,
    name: graph.name,
    ...(graph.databaseType ? { databaseType: graph.databaseType } : {}),
    tables: snapshotTables,
    relations: buildMetadataRelationsFromUnifiedTableDesign(graph, tables),
  });
}

function buildDraftSnapshotFromUnifiedTableDesign(
  graph: LocodeDatabaseModuleTableDesignGraph,
  tables: LocodeDatabaseModuleUnifiedTableContent[],
): DraftDatabaseSnapshot {
  const snapshotTables = tables
    .map((table, index): DraftTableSnapshot | undefined => {
      const draft = table.sources.draft;
      if (!draft) {
        return undefined;
      }
      const layout = getUnifiedTableLayout(graph, table);
      return {
        ...draft,
        resourceId: table.resourceId,
        ...(layout?.groupIds ? { groupIds: layout.groupIds } : {}),
        position: layout
          ? cloneTableDesignPosition(layout.position)
          : buildPhysicalTablePosition(index),
        columns: draft.columns.map((column) => ({ ...column })),
      };
    })
    .filter((table): table is DraftTableSnapshot => Boolean(table));

  return cloneDraftDatabaseSnapshot({
    id: graph.id,
    name: graph.name,
    ...(graph.databaseType ? { databaseType: graph.databaseType } : {}),
    tables: snapshotTables,
  });
}

function parseUnifiedModuleTableDesignContent(
  payload: Record<string, unknown>,
): LocodeDatabaseModuleTableDesignSnapshot | undefined {
  payload = migrateTableDesign(payload);
  if (payload.format !== 'unified') {
    return undefined;
  }
  // resourceId/resourceName/scannedAt 允许为空：模块级文档与无资源关联的空白设计文档
  // 没有资源身份，但仍需按 docId 打开画布
  const resources = payload.resources as DatabaseDesignResource[];
  const resourceId = resources.length === 1 ? resources[0]!.resourceId : '';
  const resourceName = pickString(payload, ['resourceName']) ?? '';
  const scannedAt = pickString(payload, ['scannedAt']) ?? '';
  if (!Array.isArray(payload.tables)) {
    return undefined;
  }
  const graph = parseModuleTableDesignGraph(payload.graph, {
    id: resourceId || 'module-design',
    name: resourceName || '未命名设计',
  });
  if (!graph) {
    return undefined;
  }
  const tables = payload.tables
    .map(parseUnifiedTableDesignContent)
    .filter((table): table is LocodeDatabaseModuleUnifiedTableContent => Boolean(table));
  const { databaseType: graphDatabaseType, ...resourceGraph } = graph;
  const byResource = Object.fromEntries(
    resources.map((resource) => {
      const owned = tables.filter((table) => table.resourceId === resource.resourceId);
      const databaseType = resolveSnapshotDatabaseType(
        resource.databaseType,
        resources.length === 1 ? graphDatabaseType : undefined,
      );
      const partitionGraph = {
        ...resourceGraph,
        id: resource.resourceId,
        name: resource.resourceName,
        ...(databaseType ? { databaseType } : {}),
      };
      const metadata = buildMetadataSnapshotFromUnifiedTableDesign(partitionGraph, owned);
      const physical = buildPhysicalSnapshotFromUnifiedTableDesign(partitionGraph, owned);
      return [
        resource.resourceId,
        createDatabaseSchemaBundle({
          scannedAt,
          draft: buildDraftSnapshotFromUnifiedTableDesign(partitionGraph, owned),
          metadata,
          physical,
          physicalDrift: computePhysicalDrift(metadata, physical),
        }),
      ];
    }),
  );
  const combined = aggregateResourceBundles(graph.id, graph.name, byResource);
  return {
    resources,
    byResource,
    resourceId,
    resourceName,
    scannedAt,
    draft: combined.draft,
    physical: combined.physical,
    metadata: combined.metadata,
    graph: graph,
    physicalGraph: graph,
    metadataGraph: graph,
    format: 'unified',
    raw: { ...payload },
  };
}

export function parseLocodeDatabaseModuleTableDesignContent(
  payload: unknown,
): LocodeDatabaseModuleTableDesignSnapshot | undefined {
  if (isEmptyTableDesignPayload(payload) || !isRecord(payload)) {
    return undefined;
  }
  if (payload.type !== MODULE_TABLE_DESIGN_TYPE) {
    // ErCanvas 在运行时文档缺 docId 时会把画布文档原样写盘（nodes/edges/groups +
    // tableDesignSource）。tableDesignSource 证明它仍是数据库设计文档：先转回统一
    // 格式再解析，使打开、反向工程等宿主链路恢复资源身份；下次保存即回归标准格式。
    if (
      !Array.isArray(payload.nodes) ||
      !Array.isArray(payload.resources) ||
      payload.resources.length === 0 ||
      !isRecord(payload.tableDesignSource)
    ) {
      return undefined;
    }
    try {
      return parseLocodeDatabaseModuleTableDesignContent(
        serializeDesignDocument(normalizeDatabaseDocument(payload)),
      );
    } catch {
      return undefined;
    }
  }
  return parseUnifiedModuleTableDesignContent(payload);
}

export interface UpdateLocodeDatabaseResourceInput extends CreateLocodeDatabaseResourceInput {
  serviceId: string;
}

function normalizeFieldTypeLabelMap(payload: unknown): Record<string, string> {
  const labels: Record<string, string> = {};
  const rawList = isRecord(payload) && Array.isArray(payload.data) ? payload.data : payload;
  for (const item of extractList<unknown>(rawList)) {
    if (!isRecord(item)) {
      continue;
    }
    const code = typeof item.dataCode === 'string' ? item.dataCode.trim() : '';
    const value = typeof item.dataValue === 'string' ? item.dataValue.trim() : '';
    if (!code || !value) {
      continue;
    }
    labels[code] = value;
    labels[code.toLowerCase()] = value;
    labels[code.toUpperCase()] = value;
  }
  return labels;
}

export async function listLocodeFieldTypeLabels(
  client: LocodeApiClient,
  input: { topUnit: string },
): Promise<Record<string, string>> {
  const topUnit = input.topUnit.trim();
  if (!topUnit) {
    return {};
  }
  const cached = fieldTypeLabelSuccess.get(topUnit);
  if (cached) {
    return cloneStringRecord(cached);
  }
  const inflight = fieldTypeLabelInflight.get(topUnit);
  if (inflight) {
    return cloneStringRecord(await inflight);
  }

  const request = client
    .request<unknown>('/res/dict/details/fieldType', {
      query: {
        topUnit,
        catalogCode: 'fieldType',
      },
    })
    .then((payload) => {
      const labels = normalizeFieldTypeLabelMap(payload);
      fieldTypeLabelSuccess.set(topUnit, cloneStringRecord(labels));
      return labels;
    })
    .finally(() => {
      if (fieldTypeLabelInflight.get(topUnit) === request) {
        fieldTypeLabelInflight.delete(topUnit);
      }
    });

  fieldTypeLabelInflight.set(topUnit, request);
  return cloneStringRecord(await request);
}

export async function listLocodeDatabaseResources(
  client: LocodeApiClient,
  input: { applicationId: string },
): Promise<DatabaseResourceSummary[]> {
  const cacheKey = clientCacheKey(client, input.applicationId);
  const epoch = boundResourceCacheEpoch;
  const cached = boundResourceListSuccess.get(cacheKey);
  if (cached) {
    return cloneDatabaseResourceSummaryList(cached);
  }

  const inflight = boundResourceListInflight.get(cacheKey);
  if (inflight) {
    return cloneDatabaseResourceSummaryList(await inflight);
  }

  const request = (async () => {
    const payload = await client.request<unknown>(
      `/app/info/resources/services/${input.applicationId}`,
      {
        captureDatabaseGeneration: 'resource-list',
        query: {
          pageNo: 1,
          pageSize: 500,
          serviceType: 'D',
        },
      },
    );

    const resources = extractList<unknown>(payload)
      .map((item) => normalizeDatabaseResourceSummary(item))
      .filter((item): item is DatabaseResourceSummary => Boolean(item));

    const clonedResources = cloneDatabaseResourceSummaryList(resources);
    if (boundResourceCacheEpoch === epoch) boundResourceListSuccess.set(cacheKey, clonedResources);
    return clonedResources;
  })().finally(() => {
    if (boundResourceListInflight.get(cacheKey) === request) {
      boundResourceListInflight.delete(cacheKey);
    }
  });

  boundResourceListInflight.set(cacheKey, request);
  return cloneDatabaseResourceSummaryList(await request);
}

export async function listLocodeDatabaseMetadataTableOptions(
  client: LocodeApiClient,
  resource: DatabaseResourceSummary,
  options?: { forceRefresh?: boolean },
): Promise<LocodeDatabaseMetadataTableOption[]> {
  return (await readMetadataTableList(client, resource, options)).tables;
}

async function readMetadataTableList(
  client: LocodeApiClient,
  resource: DatabaseResourceSummary,
  options?: { forceRefresh?: boolean },
): Promise<MetadataTableListRead> {
  const resourceId = resource.serviceId?.trim();
  if (!resourceId) {
    return { tables: [], incomplete: true };
  }

  if (options?.forceRefresh) {
    clearMetadataTableListCache(resourceId);
  }

  const cacheKey = clientCacheKey(client, resourceId);
  const cached = metadataTableListSuccess.get(cacheKey);
  if (cached) {
    return { ...cached, tables: cloneMetadataTableOptionList(cached.tables) };
  }

  const inflight = metadataTableListInflight.get(cacheKey);
  if (inflight) {
    const read = await inflight;
    return { ...read, tables: cloneMetadataTableOptionList(read.tables) };
  }

  const cacheVersion = getMetadataTableCacheVersion(resourceId);
  const request = (async () => {
    const payload = await client.request<unknown>(`/res/meta/tables/${resourceId}`, {
      captureDatabaseGeneration: resourceId,
      query: {
        pageNo: 1,
        pageSize: -1,
      },
    });
    const tables = extractList<unknown>(payload)
      .map((table) => normalizeMetadataTableListItem(table))
      .filter((table): table is LocodeDatabaseMetadataTableOption => Boolean(table));
    const read = { tables, incomplete: isSchemaListIncomplete(payload, tables.length) };
    if (getMetadataTableCacheVersion(resourceId) === cacheVersion) {
      metadataTableListSuccess.set(cacheKey, read);
    }
    return read;
  })();

  metadataTableListInflight.set(cacheKey, request);
  try {
    const read = await request;
    return { ...read, tables: cloneMetadataTableOptionList(read.tables) };
  } finally {
    if (metadataTableListInflight.get(cacheKey) === request) {
      metadataTableListInflight.delete(cacheKey);
    }
  }
}

export async function getLocodeDatabaseResourceDetail(
  client: LocodeApiClient,
  input: { resourceId: string },
): Promise<DatabaseResourceDetail> {
  const payload = await client.request<unknown>(`/res/service/${input.resourceId}`, {
    captureDatabaseGeneration: input.resourceId,
  });
  const detail = normalizeResourceDetail(payload);
  if (!detail) {
    throw shellError(() => shellText('messages.failedToLoadDatabaseResourceDetails'));
  }
  return detail;
}

export async function testLocodeDatabaseConnection(
  client: LocodeApiClient,
  input: CreateLocodeDatabaseResourceInput,
): Promise<void> {
  await client.request('/res/service/testConnect', {
    method: 'POST',
    body: buildResourceRequestBody(input),
  });
}

export async function createLocodeDatabaseResource(
  client: LocodeApiClient,
  input: CreateLocodeDatabaseResourceInput,
): Promise<DatabaseResourceSummary> {
  const payload = await client.request<unknown>('/res/service', {
    method: 'POST',
    body: buildResourceRequestBody(input),
  });

  return normalizeCreatedResource(payload, {
    serviceName: input.serviceName,
    dbtype: input.dbtype,
    serviceUrl: input.serviceUrl,
    ...(input.serviceDesc ? { serviceDesc: input.serviceDesc } : {}),
  });
}

export async function updateLocodeDatabaseResource(
  client: LocodeApiClient,
  input: UpdateLocodeDatabaseResourceInput,
): Promise<DatabaseResourceSummary> {
  const payload = await client.request<unknown>('/res/service', {
    method: 'PUT',
    body: {
      serviceId: input.serviceId,
      ...buildResourceRequestBody(input),
    },
  });

  const result = normalizeCreatedResource(payload, {
    serviceName: input.serviceName,
    dbtype: input.dbtype,
    serviceUrl: input.serviceUrl,
    ...(input.serviceDesc ? { serviceDesc: input.serviceDesc } : {}),
  });

  clearBoundResourceListCache();
  clearMetadataTableListCache(input.serviceId);
  return result;
}

export interface LocodeTableDesignDocumentSummary {
  docId: string;
  applicationId: string;
  moduleId: string;
  docType: string;
  docName: string;
  lastUpdator?: string;
  lastUpdateTime?: string;
}

function normalizeTableDesignDocumentSummary(
  value: unknown,
  applicationId: string,
): LocodeTableDesignDocumentSummary | null {
  if (!isRecord(value)) {
    return null;
  }
  const docId = typeof value.docId === 'string' ? value.docId.trim() : '';
  if (!docId) {
    return null;
  }
  return {
    docId,
    applicationId:
      typeof value.applicationId === 'string' && value.applicationId.trim()
        ? value.applicationId
        : applicationId,
    moduleId: typeof value.moduleId === 'string' ? value.moduleId : '',
    docType: typeof value.docType === 'string' ? value.docType : '',
    docName: typeof value.docName === 'string' ? value.docName : '',
    ...(typeof value.lastUpdator === 'string' && value.lastUpdator.trim()
      ? { lastUpdator: value.lastUpdator }
      : {}),
    ...(typeof value.lastUpdateTime === 'string' && value.lastUpdateTime.trim()
      ? { lastUpdateTime: value.lastUpdateTime }
      : {}),
  };
}

/**
 * 应用下全部 tableDesign 文档摘要，列表端点不含文档内容。
 */
export async function listLocodeTableDesignDocuments(
  client: LocodeApiClient,
  applicationId: string,
): Promise<LocodeTableDesignDocumentSummary[]> {
  const trimmed = applicationId.trim();
  if (!trimmed) {
    return [];
  }
  const payload = await client.request<unknown>(
    `/app/document/list/${trimmed}?docType=tableDesign`,
  );
  return extractList<unknown>(payload)
    .map((item) => normalizeTableDesignDocumentSummary(item, trimmed))
    .filter((item): item is LocodeTableDesignDocumentSummary => Boolean(item));
}

export async function deleteLocodeDatabaseResource(
  client: LocodeApiClient,
  input: { resourceId: string },
): Promise<void> {
  await client.request(`/res/service/${input.resourceId}`, {
    method: 'DELETE',
  });
  clearBoundResourceListCache();
  clearMetadataTableListCache(input.resourceId);
}

function normalizeSyncTableNames(tableNames: string[]): string[] {
  return Array.from(
    new Set(
      tableNames.map((tableName) => tableName.trim()).filter((tableName) => tableName.length > 0),
    ),
  );
}

function normalizePositiveInteger(value: number | undefined, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.floor(value);
  }
  return fallback;
}

function normalizeTableDataRow(value: unknown): Record<string, unknown> | null {
  if (!isRecord(value)) {
    return null;
  }
  return { ...value };
}

export async function readLocodeDatabaseTableData(
  client: LocodeApiClient,
  input: DatabaseTableDataReadInput,
): Promise<DatabaseTableDataReadResult> {
  const tableId = input.tableId.trim();
  if (!tableId) {
    throw shellError(() => shellText('messages.missingMetadataTableId'));
  }

  const pageNo = normalizePositiveInteger(input.pageNo, 1);
  const pageSize = Math.min(normalizePositiveInteger(input.pageSize, 20), 500);
  const payload = await client.request<unknown>(`/res/data/${encodeURIComponent(tableId)}/list`, {
    query: {
      ...normalizeDatabaseTableDataFilters(input.filters),
      pageNo,
      pageSize,
    },
  });
  const rows = extractList<unknown>(payload)
    .map((row) => normalizeTableDataRow(row))
    .filter((row): row is Record<string, unknown> => Boolean(row));
  const pageDesc = isRecord(payload) ? pickRecord(payload, ['pageDesc']) : undefined;
  const total =
    pageDesc &&
    pickNumber(pageDesc, ['totalRows', 'totalCount', 'total', 'recordCount', 'rowsCount']);
  return {
    rows,
    pageNo: (pageDesc && pickNumber(pageDesc, ['pageNo', 'currentPage', 'pageIndex'])) ?? pageNo,
    pageSize: (pageDesc && pickNumber(pageDesc, ['pageSize'])) ?? pageSize,
    ...(total !== undefined ? { total } : {}),
  };
}

export async function readLocodeDatabaseTableDataMetadata(
  client: LocodeApiClient,
  input: { resourceId: string; tableId: string },
): Promise<MetadataTableSnapshot> {
  const tableId = input.tableId.trim();
  const [detail, columns] = await Promise.all([
    client.request<unknown>(`/res/meta/table/${encodeURIComponent(tableId)}`),
    client.request<unknown>(`/res/meta/columns/${encodeURIComponent(tableId)}`, {
      query: { pageNo: 1, pageSize: -1 },
    }),
  ]);
  if (
    !isRecord(detail) ||
    pickString(detail, ['serviceId']) !== input.resourceId ||
    pickString(detail, ['tableId', 'id']) !== tableId
  ) {
    throw shellError(() =>
      shellText('messages.theMetadataTableDoesNotBelongToTheCurrentDatabaseResource'),
    );
  }
  const tableName = pickString(detail, ['tableName']);
  if (!tableName) throw shellError(() => shellText('messages.theMetadataTableHasNoTableName'));
  const table = normalizeMetadataTableDetail(detail, columns, 0, { tableId, tableName });
  if (!table) throw shellError(() => shellText('messages.unableToLoadTableMetadata'));
  return table;
}

export function normalizeDatabaseTableDataFilters(
  filters: Record<string, unknown> | undefined,
): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  if (filters === undefined) return result;
  if (!isRecord(filters))
    throw shellError(() => shellText('messages.queryFiltersMustBeAFieldObject'));
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined) continue;
    if (
      !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) ||
      /^(pageNo|pageSize|fields|orderBy|orderField|order|sort|sortField)$/i.test(key)
    ) {
      throw shellError(() => shellText('messages.queryFiltersContainAnInvalidField'));
    }
    if (value === null) {
      result[`${key}_nv`] = true;
    } else if (
      typeof value === 'string' ||
      typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))
    ) {
      result[key] = value;
    } else {
      throw shellError(() =>
        shellText('messages.queryFiltersSupportOnlyTextNumbersBooleansOrNull'),
      );
    }
  }
  return result;
}

function tableDataEndpoint(tableId: string): string {
  if (typeof tableId !== 'string' || !tableId.trim())
    throw shellError(() => shellText('messages.missingMetadataTableId'));
  return `/res/data/${encodeURIComponent(tableId.trim())}`;
}

function tableDataValues(values: Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(values))
    throw shellError(() => shellText('messages.recordValuesMustBeAFieldObject'));
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

function tableDataPrimaryKey(values: unknown): Record<string, string | number | boolean> {
  if (!isRecord(values) || Object.keys(values).length === 0)
    throw shellError(() => shellText('messages.missingACompletePrimaryKey'));
  for (const value of Object.values(values)) {
    if (
      (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') ||
      value === '' ||
      (typeof value === 'number' && !Number.isSafeInteger(value))
    ) {
      throw shellError(() =>
        shellText('messages.invalidPrimaryKeyValueRepresentLargeIntegerKeysAsText'),
      );
    }
  }
  return values as Record<string, string | number | boolean>;
}

export async function createLocodeDatabaseTableData(
  client: LocodeApiClient,
  input: DatabaseTableDataCreateInput,
): Promise<Record<string, unknown>> {
  const result = await client.request<unknown>(tableDataEndpoint(input.tableId), {
    method: 'POST',
    body: tableDataValues(input.values),
  });
  return isRecord(result) ? result : {};
}

export async function updateLocodeDatabaseTableData(
  client: LocodeApiClient,
  input: DatabaseTableDataUpdateInput,
): Promise<void> {
  const primaryKey = tableDataPrimaryKey(input.primaryKey);
  const values = tableDataValues(input.values);
  for (const key of Object.keys(primaryKey)) {
    if (Object.hasOwn(values, key) && values[key] !== primaryKey[key])
      throw shellError(() => shellText('messages.primaryKeysCannotBeChanged'));
    delete values[key];
  }
  if (Object.keys(values).length === 0)
    throw shellError(() => shellText('messages.thereAreNoFieldsToUpdate'));
  await client.request(tableDataEndpoint(input.tableId), {
    method: 'PUT',
    body: { ...values, ...primaryKey },
  });
}

export async function deleteLocodeDatabaseTableData(
  client: LocodeApiClient,
  input: DatabaseTableDataDeleteInput,
): Promise<void> {
  await client.request(tableDataEndpoint(input.tableId), {
    method: 'DELETE',
    query: tableDataPrimaryKey(input.primaryKey),
  });
}

export async function calculateLocodeExpression(
  client: LocodeApiClient,
  input: LocodeExpressionCalculateInput,
): Promise<string | undefined> {
  const params = Array.isArray(input.variables)
    ? input.variables.reduce<Record<string, string>>((data, item) => {
        const key = String(item.key ?? item.name ?? '').trim();
        if (key) {
          data[key] = String(item.value ?? '');
        }
        return data;
      }, {})
    : {};

  const result = await client.request<unknown>('/res/check/testFormula', {
    method: 'POST',
    body: {
      formula: input.value,
      params,
    },
  });

  return shellText('messages.resultParameter', {
    value1: result ?? shellText('messages.noResult'),
  });
}

export async function listLocodeDatabaseMetadataRelations(
  client: LocodeApiClient,
  input: { tableId: string },
): Promise<MetadataRelationSnapshot[]> {
  const tableId = input.tableId.trim();
  if (!tableId) {
    throw shellError(() => shellText('messages.missingMetadataTableId'));
  }

  const payload = await client.request<unknown>(
    `/res/meta/relations/${encodeURIComponent(tableId)}`,
    {
      query: { pageSize: -1 },
    },
  );
  return extractList<unknown>(payload)
    .map((item) => normalizeMetadataRelation(item))
    .filter((relation): relation is MetadataRelationSnapshot => Boolean(relation));
}

function buildMetadataRelationBody(
  input: LocodeDatabaseMetadataRelationSaveInput,
): Record<string, unknown> {
  return {
    ...(input.relationId ? { relationId: input.relationId } : {}),
    parentTableId: input.parentTableId,
    childTableId: input.childTableId,
    relationName: input.relationName,
    relationDetail: cloneStringRecord(input.relationDetail),
    ...(input.relationComment ? { relationComment: input.relationComment } : {}),
  };
}

function fallbackMetadataRelationSnapshot(
  input: LocodeDatabaseMetadataRelationSaveInput,
): MetadataRelationSnapshot | undefined {
  if (!input.relationId) {
    return undefined;
  }
  return {
    relationId: input.relationId,
    relationName: input.relationName,
    ...(input.relationComment ? { relationComment: input.relationComment } : {}),
    parentTableId: input.parentTableId,
    childTableId: input.childTableId,
    relationDetail: cloneStringRecord(input.relationDetail),
  };
}

export async function createLocodeDatabaseMetadataRelation(
  client: LocodeApiClient,
  input: LocodeDatabaseMetadataRelationSaveInput,
): Promise<MetadataRelationSnapshot | undefined> {
  const payload = await client.request<unknown>('/res/meta/relation', {
    method: 'POST',
    body: buildMetadataRelationBody(input),
  });
  return normalizeMetadataRelation(payload) ?? fallbackMetadataRelationSnapshot(input);
}

export async function updateLocodeDatabaseMetadataRelation(
  client: LocodeApiClient,
  input: LocodeDatabaseMetadataRelationSaveInput,
): Promise<MetadataRelationSnapshot | undefined> {
  const payload = await client.request<unknown>('/res/meta/relation', {
    method: 'PUT',
    body: buildMetadataRelationBody(input),
  });
  return normalizeMetadataRelation(payload) ?? fallbackMetadataRelationSnapshot(input);
}

export async function syncLocodeDatabaseMetadataTables(
  client: LocodeApiClient,
  input: SyncLocodeDatabaseMetadataInput,
): Promise<LocodeDatabaseMetadataSyncResult> {
  const databaseId = input.databaseId.trim();
  if (!databaseId) {
    throw shellError(() => shellText('messages.missingDatabaseResourceId'));
  }

  const tableNames = normalizeSyncTableNames(input.tableNames);
  if (tableNames.length === 0) {
    throw shellError(() => shellText('messages.missingTheTableNameToSynchronize'));
  }

  let payload: unknown;
  try {
    payload = await client.request<unknown>('/res/meta/syncTables', {
      method: 'POST',
      body: { databaseId, tableNames },
    });
  } finally {
    clearMetadataTableListCache(databaseId);
  }
  return normalizeSyncTablesResult(payload, databaseId, tableNames);
}

function publicationReceipt(
  value: unknown,
  input: PublishLocodeDatabaseTableInput,
): DatabaseTablePublishReceipt | undefined {
  if (
    !isRecord(value) ||
    !input.databaseId ||
    value.resourceId !== input.databaseId ||
    value.draftTableId !== input.tableId.trim() ||
    !['published', 'failed', 'unknown', 'unverified'].includes(String(value.status))
  )
    return undefined;
  const strings = (items: unknown): items is string[] =>
    Array.isArray(items) && items.every((item) => typeof item === 'string');
  if (
    (value.errors !== undefined && !strings(value.errors)) ||
    !strings(value.executed) ||
    !strings(value.remaining)
  )
    return undefined;
  // An exception before runDdlSql returns has only `error`; the arrays still record the
  // attempt's execution boundary. Later readback failures may contain both error fields.
  const errors = strings(value.errors) ? [...value.errors] : [];
  if (typeof value.error === 'string' && value.error && !errors.includes(value.error))
    errors.push(value.error);
  if (
    typeof value.publishStatusCheckError === 'string' &&
    value.publishStatusCheckError &&
    !errors.includes(value.publishStatusCheckError)
  )
    errors.push(value.publishStatusCheckError);
  return {
    status: value.status as DatabaseTablePublishReceipt['status'],
    resourceId: input.databaseId,
    draftTableId: input.tableId.trim(),
    ...(typeof value.attemptId === 'string' ? { attemptId: value.attemptId } : {}),
    errors,
    executed: [...value.executed],
    remaining: [...value.remaining],
  };
}

export async function publishLocodeDatabaseTable(
  client: LocodeApiClient,
  input: PublishLocodeDatabaseTableInput,
): Promise<void> {
  const tableId = input.tableId.trim();
  if (!tableId) {
    throw shellError(() => shellText('messages.missingTheTableIdToPublish'));
  }

  if (!input.fingerprint)
    throw shellError(() => shellText('messages.previewAndConfirmThePublicationChangesFirst'));
  try {
    const result = await client.request<{ status: string; errors?: unknown; error?: string }>(
      `/res/table/publish/${encodeURIComponent(tableId)}`,
      {
        method: 'POST',
        body: { fingerprint: input.fingerprint },
        timeoutMs: Math.max(180_000, resolveLocodeRequestTimeoutMs()),
      },
    );
    if (result?.status !== 'published') {
      const error = shellError(() =>
        shellText(
          'messages.publicationResultParameterParameterCheckTheStatusBeforeRunningItAgain',
          {
            value1: result?.status ?? 'unknown',
            value2: result?.error ?? JSON.stringify(result?.errors ?? []),
          },
        ),
      );
      const receipt = publicationReceipt(result, input);
      if (receipt) Object.assign(error, { publicationReceipt: receipt });
      if (result?.status === 'unknown' || result?.status === 'unverified')
        Object.assign(error, { publicationOutcomeUnknown: true });
      throw error;
    }
  } catch (error) {
    // Business errors are thrown before request() returns; their execution receipt remains
    // inside LocodeApiError.payload.data. Keep the original error and recovery codes intact.
    const data = getLocodeErrorDetails(error);
    const receipt = publicationReceipt(data, input);
    // A platform transaction rollback can return only status + attemptId. It is not a
    // complete execution receipt, but its unknown outcome must never authorize a retry.
    if (error instanceof Error && (data?.status === 'unknown' || data?.status === 'unverified'))
      Object.assign(error, { publicationOutcomeUnknown: true });
    if (error instanceof Error && receipt) {
      Object.assign(error, { publicationReceipt: receipt });
      const details = receipt.errors.filter((detail) => detail && !error.message.includes(detail));
      if (details.length > 0) error.message = [error.message, ...details].join('\n');
    }
    throw error;
  } finally {
    clearMetadataTableListCache(input.databaseId);
  }
}

export async function previewLocodeDatabasePublishTableSql(
  client: LocodeApiClient,
  input: PublishLocodeDatabaseTableInput,
): Promise<DatabaseTablePublishPreview> {
  if (!input.tableId.trim())
    throw shellError(() => shellText('messages.missingTheDraftIdToPreview'));
  const payload = await client.request<DatabaseTablePublishPreview>(
    `/res/table/publish/sql/${encodeURIComponent(input.tableId)}`,
  );
  if (!payload?.fingerprint || !Array.isArray(payload.sql))
    throw shellError(() => shellText('messages.theServerDidNotReturnACompletePublicationPreview'));
  return payload;
}

export async function readLocodeDatabaseCreateTableSql(
  client: LocodeApiClient,
  resource: DatabaseResourceSummary,
  input: ReadLocodeDatabaseSingleTableSchemaInput & { tableId: string },
): Promise<string> {
  const tableId = input.tableId.trim();
  const tableName = input.tableName.trim();
  if (!tableId) throw shellError(() => shellText('messages.missingTheDraftIdToPreview'));
  if (!resource.serviceId || !tableName)
    throw shellError(() => shellText('messages.missingDatabaseResourceOrTableName'));

  let physicalDialect: unknown;
  try {
    const physical = await client.request<unknown>(
      `/res/meta/database/${encodeURIComponent(resource.serviceId)}/${encodeURIComponent(tableName)}`,
      { captureDatabaseGeneration: resource.serviceId },
    );
    if (isRecord(physical)) physicalDialect = physical.databaseType;
  } catch {
    // Reading saved CREATE DDL does not require a working JDBC connection when
    // the bound resource still identifies its dialect explicitly.
  }
  const dbtype = resolveDatabaseResourceBackendType(resource, physicalDialect);
  if (!dbtype) throw shellError(() => shellText('messages.theDatabaseDialectCouldNotBeDetermined'));

  const sql = await client.request<unknown>(`/res/table/sql/${encodeURIComponent(tableId)}`, {
    query: { dbtype },
  });
  if (typeof sql !== 'string' || !sql.trim())
    throw shellError(() => shellText('messages.theCreateTableDdlResponseIsInvalid'));
  return sql;
}

function serializeDraftColumnForTableStruct(
  column: ColumnDef,
  index: number,
): Record<string, unknown> {
  const raw = isRecord(column.raw) ? { ...column.raw } : {};
  const fieldType = column.fieldType?.trim() || column.type.trim();
  return {
    ...raw,
    columnName: column.name.trim().toUpperCase(),
    fieldLabelName: column.label ?? '',
    fieldType,
    maxLength: column.length ?? 0,
    scale: column.scale ?? 0,
    primaryKey: Boolean(column.isPrimaryKey),
    mandatory: fieldType.toLowerCase() === 'identity' || Boolean(column.notNull),
    defaultValue: column.defaultValue ?? '',
    columnComment: column.comment ?? '',
    index: index + 1,
  };
}

async function readSavedDatabaseDraft(
  client: LocodeApiClient,
  expected: Record<string, unknown> & { tableId: string },
): Promise<Record<string, unknown>> {
  try {
    const result = await client.request<unknown>(
      `/res/table/${encodeURIComponent(expected.tableId)}`,
    );
    assertDatabaseDraftReadback(expected, result);
    return result;
  } catch (error) {
    throw Object.assign(
      shellError(() =>
        shellText('messages.theDraftWasWrittenButReloadingItFailedReadTheDraftBefore'),
      ),
      {
        committed: true,
        cause: error,
      },
    );
  }
}

export async function createLocodeDatabaseDraftTable(
  client: LocodeApiClient,
  input: CreateLocodeDatabaseDraftTableInput,
): Promise<DraftTableSnapshot | undefined> {
  const databaseId = input.databaseId.trim();
  const tableName = input.tableName.trim().toUpperCase();
  const tableLabelName = input.tableLabelName.trim();
  if (!databaseId) {
    throw shellError(() => shellText('messages.missingDatabaseResourceId'));
  }
  if (!tableName) {
    throw shellError(() => shellText('messages.missingTableName'));
  }
  if (!tableLabelName) {
    throw shellError(() => shellText('messages.missingTableDisplayName'));
  }

  const orm = readTableBusinessProperties(input as unknown as Record<string, unknown>);
  const metadataJson = {
    columns: input.columns.map((column, index) =>
      serializeDraftColumnForTableStruct(column, index),
    ),
    ...(input.indexes !== undefined
      ? {
          indexes: normalizeDatabaseDraftIndexes(
            input.indexes,
            input.columns.map((column) => column.name),
          ),
        }
      : {}),
    ...(Object.keys(orm).length ? { orm } : {}),
  };
  const createBody = {
    serviceId: databaseId,
    tableName,
    tableLabelName,
    tableComment: input.tableComment?.trim() ?? '',
    tableType: 'T',
    metadataJson,
  };
  const createdPayload = await client.request<unknown>('/res/table', {
    method: 'POST',
    body: createBody,
  });
  const createdRecord = isRecord(createdPayload) ? createdPayload : {};
  const tableId = pickString(createdRecord, ['tableId', 'id']);
  if (!tableId) {
    throw Object.assign(
      shellError(() =>
        shellText('messages.theTableDraftWasCreatedWithoutAReturnedIdRefreshToCheck'),
      ),
      {
        committed: true,
      },
    );
  }

  const savedPayload = await readSavedDatabaseDraft(client, { ...createBody, tableId });
  const normalized = normalizeTableStructDetail(savedPayload, 0, {
    tableId,
    tableName,
    tableLabelName,
    publishStatus: 'N',
  });
  if (!normalized) {
    return undefined;
  }
  return {
    ...normalized,
    position: input.position ? { ...input.position } : normalized.position,
  };
}

export async function saveLocodeDatabaseDraftTableColumns(
  client: LocodeApiClient,
  input: SaveLocodeDatabaseDraftTableColumnsInput,
): Promise<DraftTableSnapshot | undefined> {
  const tableId = input.tableId.trim();
  if (!tableId) {
    throw shellError(() => shellText('messages.missingTableDraftId'));
  }

  if (!input.expectedFingerprint?.trim())
    throw shellError(() =>
      shellText('messages.theDraftEditBaselineIsMissingReloadTheTableStructure'),
    );

  const currentPayload = await client.request<unknown>(`/res/table/${tableId}`);
  if (!isRecord(currentPayload)) {
    throw shellError(() => shellText('messages.failedToLoadTheTableDraft'));
  }

  const tableName = pickString(currentPayload, ['tableName', 'tableLabelName', 'name']);
  if (!tableName) {
    throw shellError(() => shellText('messages.theTableDraftHasNoTableName'));
  }

  const definition =
    typeof currentPayload.metadataJson === 'string'
      ? JSON.parse(currentPayload.metadataJson)
      : currentPayload.metadataJson;
  if (!isRecord(definition))
    throw shellError(() => shellText('messages.databaseDraftMetadatajsonIsUnavailable'));
  const metadataJson = { ...definition };
  metadataJson.columns = input.columns.map((column, index) =>
    serializeDraftColumnForTableStruct(column, index),
  );
  if (input.indexes !== undefined) {
    metadataJson.indexes = normalizeDatabaseDraftIndexes(
      input.indexes,
      input.columns.map((column) => column.name),
    );
  }

  await client.request('/res/table', {
    method: 'PUT',
    body: {
      ...currentPayload,
      tableId,
      metadataJson,
      expectedFingerprint: input.expectedFingerprint,
    },
  });

  const nextPayload = await readSavedDatabaseDraft(client, {
    ...currentPayload,
    tableId,
    metadataJson,
  });
  const nextRecord = isRecord(nextPayload) ? nextPayload : undefined;
  const tableLabelName =
    (nextRecord ? pickString(nextRecord, ['tableLabelName']) : undefined) ??
    pickString(currentPayload, ['tableLabelName']);
  const publishStatus =
    (nextRecord ? pickString(nextRecord, ['publishStatus']) : undefined) ??
    pickString(currentPayload, ['publishStatus']);
  return (
    normalizeTableStructDetail(nextPayload, 0, {
      tableId,
      tableName,
      ...(tableLabelName ? { tableLabelName } : {}),
      ...(publishStatus ? { publishStatus: publishStatus as DraftPublishStatus } : {}),
    }) ?? undefined
  );
}

export async function saveLocodeDatabaseDraftTableProperties(
  client: LocodeApiClient,
  input: SaveLocodeDatabaseDraftTablePropertiesInput,
): Promise<DraftTableSnapshot> {
  if (!input.expectedFingerprint?.trim())
    throw shellError(() =>
      shellText('messages.theDraftEditBaselineIsMissingReloadTheTableStructure'),
    );
  const current = await client.request<unknown>(`/res/table/${encodeURIComponent(input.tableId)}`);
  if (!isRecord(current)) throw shellError(() => shellText('messages.theTableDraftDoesNotExist'));
  const oldName = pickString(current, ['tableName']) ?? '';
  const tableName = input.values.tableName.trim().toUpperCase();
  if (!tableName) throw shellError(() => shellText('messages.enterATableName'));
  if (
    current.publishStatus !== 'N' &&
    (oldName.toUpperCase() !== tableName ||
      (input.values.resourceId && input.values.resourceId !== current.serviceId))
  )
    throw shellError(() =>
      shellText('messages.onlyNewUnpublishedTablesCanChangeTheirNameOrDatabase'),
    );
  const metadataJson = pickRecord(current, ['metadataJson']);
  if (!metadataJson)
    throw shellError(() => shellText('messages.theTableDraftHasNoColumnDefinitions'));
  const body = {
    ...current,
    tableId: input.tableId,
    expectedFingerprint: input.expectedFingerprint,
    serviceId: input.values.resourceId ?? current.serviceId,
    tableName,
    tableLabelName: input.values.tableLabelName,
    tableComment: input.values.tableComment,
    metadataJson: {
      ...metadataJson,
      orm: {
        ...(isRecord(metadataJson.orm) ? metadataJson.orm : {}),
        ...readTableBusinessProperties(input.values as unknown as Record<string, unknown>),
      },
    },
  };
  await client.request('/res/table', { method: 'PUT', body });
  const saved = await readSavedDatabaseDraft(client, body);
  const normalized = normalizeTableStructDetail(saved, 0, { tableId: input.tableId, tableName });
  if (!normalized)
    throw Object.assign(
      shellError(() =>
        shellText('messages.propertiesWereSavedButReloadingTheDraftFailedRefreshToCheckThe'),
      ),
      { committed: true },
    );
  return {
    ...normalized,
    ...(typeof body.serviceId === 'string' ? { resourceId: body.serviceId } : {}),
  };
}

export async function updateLocodeDatabaseMetadataColumn(
  client: LocodeApiClient,
  input: UpdateLocodeDatabaseMetadataColumnInput,
): Promise<void> {
  const tableId = input.tableId.trim();
  const columnName = input.columnName.trim();
  if (!tableId || !columnName) {
    throw shellError(() => shellText('messages.missingMetadataTableOrColumnId'));
  }
  await client.request(
    `/res/meta/column/${encodeURIComponent(tableId)}/${encodeURIComponent(columnName)}`,
    {
      method: 'PUT',
      body: input.record,
    },
  );
}

function findTableOptionByName<T extends { tableName: string }>(
  tables: T[],
  tableName: string,
): T | undefined {
  const normalizedName = normalizeDatabaseIdentifier(tableName);
  return tables.find((table) => normalizeDatabaseIdentifier(table.tableName) === normalizedName);
}

function unwrapLocodeResponseData(value: unknown): unknown {
  if (isRecord(value) && isRecord(value.data) && ('code' in value || 'message' in value)) {
    return value.data;
  }
  return value;
}

function normalizeSyncTablePayload(
  value: unknown,
  index: number,
  databaseId: string,
  fallbackTableName: string,
): LocodeDatabaseMetadataSyncTableResult | null {
  if (!isRecord(value)) {
    return null;
  }

  const tableName = pickString(value, ['tableName']) ?? fallbackTableName;
  if (!tableName) {
    return null;
  }

  const physicalPayload = value.physical;
  const metadataPayload = value.metadata;
  const draftPayload = value.draft;
  const physicalFallback: PhysicalTableSnapshot = {
    id: `${databaseId}:${tableName}`,
    tableName,
    position: buildPhysicalTablePosition(index),
    columns: [],
  };
  const physical =
    normalizeDetailedPhysicalTable(physicalPayload, index, physicalFallback) ?? undefined;

  const metadataTableId =
    pickString(value, ['metadataTableId']) ??
    (isRecord(metadataPayload) ? pickString(metadataPayload, ['tableId', 'id']) : undefined);
  const metadataTableLabelName = isRecord(metadataPayload)
    ? pickString(metadataPayload, ['tableLabelName'])
    : undefined;
  const metadata =
    isRecord(metadataPayload) && metadataTableId
      ? (normalizeMetadataTableDetail(metadataPayload, metadataPayload.columns, index, {
          tableId: metadataTableId,
          tableName,
          ...(metadataTableLabelName ? { tableLabelName: metadataTableLabelName } : {}),
        }) ?? undefined)
      : undefined;

  const draftTableId =
    pickString(value, ['draftTableId']) ??
    (isRecord(draftPayload) ? pickString(draftPayload, ['tableId', 'id']) : undefined);
  const draftTableLabelName = isRecord(draftPayload)
    ? pickString(draftPayload, ['tableLabelName'])
    : undefined;
  const draftPublishStatus = isRecord(draftPayload)
    ? pickString(draftPayload, ['publishStatus'])
    : undefined;
  const draft =
    isRecord(draftPayload) && draftTableId
      ? (normalizeTableStructDetail(draftPayload, index, {
          tableId: draftTableId,
          tableName,
          ...(draftTableLabelName ? { tableLabelName: draftTableLabelName } : {}),
          ...(draftPublishStatus
            ? { publishStatus: draftPublishStatus as DraftPublishStatus }
            : {}),
        }) ?? undefined)
      : undefined;
  const syncStatus = pickString(value, ['syncStatus']);

  return {
    databaseId,
    tableName,
    ...(metadataTableId ? { metadataTableId } : {}),
    ...(draftTableId ? { draftTableId } : {}),
    ...(syncStatus ? { syncStatus } : {}),
    ...(physical ? { physical } : {}),
    ...(metadata ? { metadata } : {}),
    ...(draft ? { draft } : {}),
  };
}

function normalizeSyncTablesResult(
  payload: unknown,
  databaseId: string,
  tableNames: string[],
): LocodeDatabaseMetadataSyncResult {
  const data = unwrapLocodeResponseData(payload);
  const responseDatabaseId = isRecord(data) ? pickString(data, ['databaseId']) : undefined;
  const rawTables = isRecord(data) ? extractList<unknown>(data.tables) : [];
  const normalizedTables = rawTables
    .map((table, index) =>
      normalizeSyncTablePayload(
        table,
        index,
        responseDatabaseId ?? databaseId,
        tableNames[index] ?? '',
      ),
    )
    .filter((table): table is LocodeDatabaseMetadataSyncTableResult => Boolean(table));

  return {
    databaseId: responseDatabaseId ?? databaseId,
    tables: normalizedTables,
  };
}

export async function readLocodeDatabasePhysicalTableSchema(
  client: LocodeApiClient,
  resource: DatabaseResourceSummary,
  input: ReadLocodeDatabaseSingleTableSchemaInput,
): Promise<PhysicalTableSnapshot | undefined> {
  const tableName = input.tableName.trim();
  if (!resource.serviceId || !tableName) {
    return undefined;
  }

  const fallback: PhysicalTableSnapshot = {
    id: `${resource.serviceId}:${tableName}`,
    tableName,
    position: buildPhysicalTablePosition(0),
    columns: [],
  };
  const detailPayload = await client.request<unknown>(
    `/res/meta/database/${resource.serviceId}/${encodeURIComponent(tableName)}`,
    { captureDatabaseGeneration: resource.serviceId },
  );
  return normalizeDetailedPhysicalTable(detailPayload, 0, fallback) ?? undefined;
}

export async function readLocodeDatabaseMetadataTableSnapshot(
  client: LocodeApiClient,
  resource: DatabaseResourceSummary,
  input: ReadLocodeDatabaseSingleTableSchemaInput,
): Promise<MetadataTableSnapshot | undefined> {
  const tableName = input.tableName.trim();
  if (!resource.serviceId || !tableName) {
    return undefined;
  }

  const listPayload = await client.request<unknown>(`/res/meta/tables/${resource.serviceId}`, {
    query: {
      tableName,
      pageNo: 1,
      pageSize: 10,
    },
  });
  const tables = extractList<unknown>(listPayload)
    .map((item) => normalizeMetadataTableListItem(item))
    .filter((item): item is LocodeDatabaseMetadataTableOption => Boolean(item));
  const table = findTableOptionByName(tables, tableName);
  if (!table) {
    if (isSchemaListIncomplete(listPayload, tables.length, 10))
      throw shellError(() =>
        shellText('messages.parameterFailedToLoadMetadata', { value1: tableName }),
      );
    return undefined;
  }

  const [detailPayload, columnsPayload] = await Promise.all([
    client.request<unknown>(`/res/meta/table/${table.tableId}`),
    client.request<unknown>(`/res/meta/columns/${table.tableId}`, {
      query: {
        tableId: table.tableId,
        pageNo: 1,
        pageSize: 500,
      },
    }),
  ]);
  const result = normalizeMetadataTableDetail(detailPayload, columnsPayload, 0, table);
  if (!result)
    throw shellError(() =>
      shellText('messages.parameterFailedToLoadMetadata', { value1: tableName }),
    );
  return result;
}

export async function readLocodeDatabaseDraftTableSchema(
  client: LocodeApiClient,
  resource: DatabaseResourceSummary,
  input: ReadLocodeDatabaseSingleTableSchemaInput,
): Promise<DraftTableSnapshot | undefined> {
  const tableName = input.tableName.trim();
  if (!resource.serviceId || !tableName) {
    return undefined;
  }

  const listPayload = await client.request<unknown>(`/res/table/list/${resource.serviceId}`, {
    captureDatabaseGeneration: resource.serviceId,
    query: {
      tableName,
      pageNo: 1,
      pageSize: 10,
    },
  });
  const tables = extractList<unknown>(listPayload)
    .map((item) => normalizeTableStructListItem(item))
    .filter((item): item is TableStructListItem => Boolean(item));
  const table = findTableOptionByName(tables, tableName);
  if (!table) {
    if (isSchemaListIncomplete(listPayload, tables.length, 10))
      throw shellError(() =>
        shellText('messages.parameterFailedToLoadTheTableStructure', { value1: tableName }),
      );
    return undefined;
  }

  const detailPayload = await client.request<unknown>(`/res/table/${table.tableId}`);
  const result = normalizeTableStructDetail(detailPayload, 0, table);
  if (!result)
    throw shellError(() =>
      shellText('messages.parameterFailedToLoadTheTableStructure', { value1: tableName }),
    );
  return result;
}

export async function readLocodeDatabaseDraftTableById(
  client: LocodeApiClient,
  input: { tableId: string },
): Promise<{ resourceId: string; draft: DraftTableSnapshot } | undefined> {
  const payload = await client.request<unknown>(`/res/table/${encodeURIComponent(input.tableId)}`, {
    captureDatabaseGeneration: 'table-owner',
  });
  if (!isRecord(payload)) return undefined;
  const resourceId = pickString(payload, ['serviceId']);
  const table = normalizeTableStructListItem(payload);
  if (!resourceId || !table) return undefined;
  const draft = normalizeTableStructDetail(payload, 0, table);
  return draft ? { resourceId, draft } : undefined;
}

export async function readLocodeDatabaseSingleTableSchema(
  client: LocodeApiClient,
  resource: DatabaseResourceSummary,
  input: ReadLocodeDatabaseSingleTableSchemaInput,
): Promise<LocodeDatabaseSingleTableSchemaResult> {
  const [physical, metadata, draft] = await Promise.all([
    readLocodeDatabasePhysicalTableSchema(client, resource, input),
    readLocodeDatabaseMetadataTableSnapshot(client, resource, input),
    input.verifiedDraft &&
    normalizeDatabaseIdentifier(input.verifiedDraft.tableName) ===
      normalizeDatabaseIdentifier(input.tableName)
      ? Promise.resolve(input.verifiedDraft)
      : readLocodeDatabaseDraftTableSchema(client, resource, input),
  ]);
  return {
    ...(physical ? { physical } : {}),
    ...(metadata ? { metadata } : {}),
    ...(draft ? { draft } : {}),
  };
}

export async function readLocodeDatabasePhysicalSchema(
  client: LocodeApiClient,
  resource: DatabaseResourceSummary,
  options?: {
    includeColumns?: boolean;
    concurrency?: number;
    onProgress?: (progress: { current: number; total: number; tableName?: string }) => void;
  },
): Promise<PhysicalDatabaseSnapshot> {
  const payload = await client.request<unknown>(`/res/meta/database/${resource.serviceId}`, {
    captureDatabaseGeneration: resource.serviceId,
  });
  const shallowTables = extractList<unknown>(payload)
    .map((table, index) => normalizeShallowPhysicalTable(table, index, resource.serviceId))
    .filter((table): table is PhysicalTableSnapshot => Boolean(table));
  const listIncomplete = isSchemaListIncomplete(payload, shallowTables.length);

  if (options?.includeColumns === false || shallowTables.length === 0) {
    return {
      id: resource.serviceId,
      name: resource.serviceName,
      ...(listIncomplete ? { readStatus: 'incomplete' as const } : {}),
      databaseType: mapBackendDatabaseTypeToDatabaseType(
        resolveDatabaseResourceBackendType(resource),
      ),
      tables:
        options?.includeColumns === false
          ? shallowTables.map((table) =>
              table.tableType === 'Z' ? table : { ...table, readStatus: 'incomplete' as const },
            )
          : shallowTables,
    };
  }

  const total = shallowTables.length;
  options?.onProgress?.({
    current: 0,
    total,
  });

  let completed = 0;
  const reportTableRead = (tableName: string): void => {
    completed += 1;
    options?.onProgress?.({
      current: completed,
      total,
      tableName,
    });
  };

  let physicalDatabaseType: BackendDatabaseType | undefined;
  const tables = await mapWithConcurrency(
    shallowTables,
    options?.concurrency ?? 4,
    async (table, index) => {
      try {
        const detailPayload = await client.request<unknown>(
          `/res/meta/database/${resource.serviceId}/${table.tableName}`,
        );
        if (isRecord(detailPayload)) {
          const actualType = resolveDatabaseResourceBackendType({}, detailPayload.databaseType);
          if (actualType) physicalDatabaseType = actualType;
        }
        const normalizedTable = normalizeDetailedPhysicalTable(detailPayload, index, table);
        if (!normalizedTable) {
          reportTableRead(table.tableName);
          return {
            ...cloneShallowPhysicalTable(table),
            ...(table.tableType === 'Z' && detailPayload == null
              ? {}
              : { readStatus: 'incomplete' as const }),
          };
        }
        reportTableRead(normalizedTable.tableName);
        return normalizedTable;
      } catch (error) {
        reportTableRead(table.tableName);
        const readError =
          error instanceof Error && error.message.trim()
            ? error.message.trim()
            : shellText('messages.parameterFailedToLoadTheTableStructure', {
                value1: table.tableName,
              });
        return {
          ...cloneShallowPhysicalTable(table),
          readStatus: 'incomplete' as const,
          readError,
        };
      }
    },
  );

  return {
    id: resource.serviceId,
    name: resource.serviceName,
    ...(listIncomplete ? { readStatus: 'incomplete' as const } : {}),
    databaseType: mapBackendDatabaseTypeToDatabaseType(
      resolveDatabaseResourceBackendType(resource, physicalDatabaseType),
    ),
    tables,
  };
}

export async function readLocodeDatabaseDraftSchema(
  client: LocodeApiClient,
  resource: DatabaseResourceSummary,
  options?: {
    concurrency?: number;
    onProgress?: (progress: { current: number; total: number; tableName?: string }) => void;
  },
): Promise<DraftDatabaseSnapshot> {
  const listPayload = await client.request<unknown>(`/res/table/list/${resource.serviceId}`, {
    query: {
      pageNo: 1,
      pageSize: 500,
    },
  });
  const tables = extractList<unknown>(listPayload)
    .map((table) => normalizeTableStructListItem(table))
    .filter((table): table is TableStructListItem => Boolean(table));
  const listIncomplete = isSchemaListIncomplete(listPayload, tables.length, 500);
  const total = tables.length;
  options?.onProgress?.({
    current: 0,
    total,
  });

  const failures: string[] = [];
  let completed = 0;
  const detailedTables = await mapWithConcurrency(
    tables,
    options?.concurrency ?? 4,
    async (table, index) => {
      try {
        const detailPayload = await client.request<unknown>(`/res/table/${table.tableId}`);
        const normalizedTable = normalizeTableStructDetail(detailPayload, index, table);
        if (!normalizedTable) {
          failures.push(
            shellText('messages.parameterTableStructureIsEmpty', { value1: table.tableName }),
          );
          return null;
        }
        completed += 1;
        options?.onProgress?.({
          current: completed,
          total,
          tableName: normalizedTable.tableName,
        });
        return normalizedTable;
      } catch (error) {
        completed += 1;
        failures.push(
          error instanceof Error && error.message
            ? `${table.tableName}: ${error.message}`
            : shellText('messages.parameterFailedToLoadTheTableStructure', {
                value1: table.tableName,
              }),
        );
        options?.onProgress?.({
          current: completed,
          total,
          tableName: table.tableName,
        });
        return null;
      }
    },
  );

  if (failures.length > 0) {
    throw shellError(() =>
      shellText('messages.failedToLoadParameterTableDraftsParameter', {
        value1: failures.length,
        value2: failures[0],
      }),
    );
  }

  return {
    id: resource.serviceId,
    name: resource.serviceName,
    ...(listIncomplete ? { readStatus: 'incomplete' as const } : {}),
    databaseType: mapBackendDatabaseTypeToDatabaseType(
      resolveDatabaseResourceBackendType(resource),
    ),
    tables: detailedTables.filter((table): table is DraftTableSnapshot => Boolean(table)),
  };
}

export async function readLocodeDatabaseMetadataSchema(
  client: LocodeApiClient,
  resource: DatabaseResourceSummary,
  options?: {
    concurrency?: number;
    forceRefresh?: boolean;
    onProgress?: (progress: { current: number; total: number; tableName?: string }) => void;
  },
): Promise<MetadataDatabaseSnapshot> {
  const list = await readMetadataTableList(client, resource, {
    ...(options?.forceRefresh ? { forceRefresh: true } : {}),
  });
  const tables = list.tables;
  const total = tables.length;
  options?.onProgress?.({
    current: 0,
    total,
  });

  const failures: string[] = [];
  let completed = 0;
  const detailedTables = await mapWithConcurrency(
    tables,
    options?.concurrency ?? 4,
    async (table, index) => {
      try {
        const [detailPayload, columnsPayload] = await Promise.all([
          client.request<unknown>(`/res/meta/table/${table.tableId}`),
          client.request<unknown>(`/res/meta/columns/${table.tableId}`, {
            query: {
              tableId: table.tableId,
              pageNo: 1,
              pageSize: 500,
            },
          }),
        ]);
        const normalizedTable = normalizeMetadataTableDetail(
          detailPayload,
          columnsPayload,
          index,
          table,
        );
        if (!normalizedTable) {
          failures.push(
            shellText('messages.parameterMetadataIsEmpty', { value1: table.tableName }),
          );
          return null;
        }
        completed += 1;
        options?.onProgress?.({
          current: completed,
          total,
          tableName: normalizedTable.tableName,
        });
        return normalizedTable;
      } catch (error) {
        completed += 1;
        failures.push(
          error instanceof Error && error.message
            ? `${table.tableName}: ${error.message}`
            : shellText('messages.parameterFailedToLoadMetadata', { value1: table.tableName }),
        );
        options?.onProgress?.({
          current: completed,
          total,
          tableName: table.tableName,
        });
        return null;
      }
    },
  );

  if (failures.length > 0) {
    throw shellError(() =>
      shellText('messages.failedToLoadPublishedMetadataForParameterTablesParameter', {
        value1: failures.length,
        value2: failures[0],
      }),
    );
  }

  return {
    id: resource.serviceId,
    name: resource.serviceName,
    ...(list.incomplete ? { readStatus: 'incomplete' as const } : {}),
    databaseType: mapBackendDatabaseTypeToDatabaseType(
      resolveDatabaseResourceBackendType(resource),
    ),
    tables: detailedTables.filter((table): table is MetadataTableSnapshot => Boolean(table)),
  };
}

export async function readLocodeDatabaseMetadataTableSchema(
  client: LocodeApiClient,
  resource: DatabaseResourceSummary,
  input: LocodeDatabaseMetadataTableSchemaInput,
): Promise<ContextValueSchema> {
  const tableId = input.tableId.trim();
  if (!tableId) {
    return {
      kind: 'object',
      properties: {},
      allowUnknownChildren: true,
      description: '未选择元数据表',
    };
  }

  const cacheKey = [
    resource.serviceId,
    clientCacheKey(client, tableId),
    METADATA_TABLE_SCHEMA_CACHE_VERSION,
  ].join(METADATA_TABLE_CACHE_KEY_SEPARATOR);
  const cached = metadataTableSchemaSuccess.get(cacheKey);
  if (cached) {
    return cloneContextValueSchema(cached);
  }
  const inflight = metadataTableSchemaInflight.get(cacheKey);
  if (inflight) {
    return cloneContextValueSchema(await inflight);
  }

  const cacheVersion = getMetadataTableCacheVersion(resource.serviceId);
  const request = (async () => {
    try {
      const [detailPayload, columnsPayload] = await Promise.all([
        client.request<unknown>(`/res/meta/table/${tableId}`),
        client.request<unknown>(`/res/meta/columns/${tableId}`, {
          query: {
            tableId,
            pageNo: 1,
            pageSize: 500,
          },
        }),
      ]);
      const table = normalizeMetadataTableDetail(detailPayload, columnsPayload, 0, {
        tableId,
        tableName: tableId,
      });
      if (!table) {
        return {
          kind: 'object',
          properties: {},
          allowUnknownChildren: true,
          source: { type: 'metadata-table', id: tableId, label: tableId },
          description: '元数据表读取失败，已退化为宽松对象',
        } satisfies ContextValueSchema;
      }
      return metadataTableToContextSchema(table);
    } catch {
      return {
        kind: 'object',
        properties: {},
        allowUnknownChildren: true,
        source: { type: 'metadata-table', id: tableId, label: tableId },
        description: '元数据字段读取失败，已退化为宽松对象',
      } satisfies ContextValueSchema;
    }
  })();

  metadataTableSchemaInflight.set(cacheKey, request);
  try {
    const schema = await request;
    if (getMetadataTableCacheVersion(resource.serviceId) === cacheVersion) {
      metadataTableSchemaSuccess.set(cacheKey, schema);
    }
    return cloneContextValueSchema(schema);
  } finally {
    if (metadataTableSchemaInflight.get(cacheKey) === request) {
      metadataTableSchemaInflight.delete(cacheKey);
    }
  }
}

export async function scanLocodeDatabaseSchemaBundle(
  client: LocodeApiClient,
  resource: DatabaseResourceSummary,
  options?: {
    concurrency?: number;
    refreshMetadata?: boolean;
    onProgress?: (progress: {
      stage: 'physical' | 'draft' | 'metadata' | 'compare';
      current: number;
      total: number;
      tableName?: string;
      message?: string;
    }) => void;
  },
): Promise<DatabaseSchemaBundle> {
  options?.onProgress?.({
    stage: 'physical',
    current: 0,
    total: 0,
    get message() {
      return shellText('messages.loadingPhysicalTables');
    },
  });

  const physical = await readLocodeDatabasePhysicalSchema(client, resource, {
    includeColumns: true,
    ...(options?.concurrency !== undefined ? { concurrency: options.concurrency } : {}),
    onProgress: ({ current, total, tableName }) => {
      options?.onProgress?.({
        stage: 'physical',
        current,
        total,
        ...(tableName ? { tableName } : {}),
        get message() {
          return shellText('messages.loadingPhysicalTablesParameterParameter', {
            value1: current,
            value2: total,
          });
        },
      });
    },
  });

  options?.onProgress?.({
    stage: 'draft',
    current: 0,
    total: 0,
    get message() {
      return shellText('messages.loadingDrafts00');
    },
  });
  const draft = await readLocodeDatabaseDraftSchema(client, resource, {
    ...(options?.concurrency !== undefined ? { concurrency: options.concurrency } : {}),
    onProgress: ({ current, total, tableName }) => {
      options?.onProgress?.({
        stage: 'draft',
        current,
        total,
        ...(tableName ? { tableName } : {}),
        get message() {
          return shellText('messages.loadingDraftsParameterParameter', {
            value1: current,
            value2: total,
          });
        },
      });
    },
  });

  options?.onProgress?.({
    stage: 'metadata',
    current: 0,
    total: 0,
    get message() {
      return shellText('messages.loadingPublishedMetadata00');
    },
  });
  const metadata = await readLocodeDatabaseMetadataSchema(client, resource, {
    ...(options?.concurrency !== undefined ? { concurrency: options.concurrency } : {}),
    ...(options?.refreshMetadata ? { forceRefresh: true } : {}),
    onProgress: ({ current, total, tableName }) => {
      options?.onProgress?.({
        stage: 'metadata',
        current,
        total,
        ...(tableName ? { tableName } : {}),
        get message() {
          return shellText('messages.loadingPublishedMetadataParameterParameter', {
            value1: current,
            value2: total,
          });
        },
      });
    },
  });

  options?.onProgress?.({
    stage: 'compare',
    current: physical.tables.length + draft.tables.length + metadata.tables.length,
    total: physical.tables.length + draft.tables.length + metadata.tables.length,
    get message() {
      return shellText('messages.comparingStructures');
    },
  });

  const databaseType = resolveSnapshotDatabaseType(
    physical.databaseType,
    metadata.databaseType,
    draft.databaseType,
  );
  const canonicalDraft = { ...draft, ...(databaseType ? { databaseType } : {}) };
  const canonicalMetadata = { ...metadata, ...(databaseType ? { databaseType } : {}) };
  const canonicalPhysical = { ...physical, ...(databaseType ? { databaseType } : {}) };
  return createDatabaseSchemaBundle({
    draft: canonicalDraft,
    metadata: canonicalMetadata,
    physical: canonicalPhysical,
    physicalDrift: computePhysicalDrift(canonicalMetadata, canonicalPhysical),
  });
}

export function createLocodeDatabaseResourceApi(
  client: LocodeApiClient,
): LocodeDatabaseResourceApi {
  return {
    readDraftTableById: (input) => readLocodeDatabaseDraftTableById(client, input),
    listFieldTypeLabels: (input) => listLocodeFieldTypeLabels(client, input),
    listResources: (input) => listLocodeDatabaseResources(client, input),
    listMetadataTableOptions: (resource, options) =>
      listLocodeDatabaseMetadataTableOptions(client, resource, options),
    readMetadataTableSchema: (resource, input) =>
      readLocodeDatabaseMetadataTableSchema(client, resource, input),
    getResourceDetail: (input) => getLocodeDatabaseResourceDetail(client, input),
    testConnection: (input) => testLocodeDatabaseConnection(client, input),
    createResource: (input) => createLocodeDatabaseResource(client, input),
    updateResource: (input) => updateLocodeDatabaseResource(client, input),
    readResourceSchemaSnapshot: async (input) => {
      // Explicit resource-context reads use live structure, never an arbitrary layout file.
      const bundle = await scanLocodeDatabaseSchemaBundle(client, input.resource);
      return parseLocodeDatabaseModuleTableDesignContent(
        createLocodeDatabaseModuleTableDesignContent(input.resource, bundle),
      );
    },
    listTableDesignDocuments: (input) =>
      listLocodeTableDesignDocuments(client, input.applicationId),
    deleteResource: (input) => deleteLocodeDatabaseResource(client, input),
    readTableData: (input) => readLocodeDatabaseTableData(client, input),
    readTableDataMetadata: (input) => readLocodeDatabaseTableDataMetadata(client, input),
    createTableData: (input) => createLocodeDatabaseTableData(client, input),
    updateTableData: (input) => updateLocodeDatabaseTableData(client, input),
    deleteTableData: (input) => deleteLocodeDatabaseTableData(client, input),
    calculateExpression: (input) => calculateLocodeExpression(client, input),
    syncTables: (input) => syncLocodeDatabaseMetadataTables(client, input),
    previewTableDeletion: (input) =>
      client.request('/res/table/removal/preview', { method: 'POST', body: input }),
    deleteTableDefinition: async (input) => {
      try {
        return await client.request<{ deleted: boolean }>('/res/table/removal', {
          method: 'POST',
          body: input,
        });
      } finally {
        clearMetadataTableListCache(input.resourceId);
      }
    },
    createDraftTable: (input) => createLocodeDatabaseDraftTable(client, input),
    saveDraftTableColumns: (input) => saveLocodeDatabaseDraftTableColumns(client, input),
    saveDraftTableProperties: (input) => saveLocodeDatabaseDraftTableProperties(client, input),
    updateMetadataColumn: (input) => updateLocodeDatabaseMetadataColumn(client, input),
    listMetadataRelations: (input) => listLocodeDatabaseMetadataRelations(client, input),
    createMetadataRelation: (input) => createLocodeDatabaseMetadataRelation(client, input),
    updateMetadataRelation: (input) => updateLocodeDatabaseMetadataRelation(client, input),
    batchPatch: async (input) => {
      const metadata = input.action === 'tableProps' || input.action === 'columnProps';
      const tableIds = input.targets.map((target) =>
        metadata ? target.metadataTableId : target.tableId,
      );
      if (!tableIds.length || tableIds.length > 100 || tableIds.some((id) => !id))
        throw shellError(() => shellText('messages.select1To100TablesWithCompleteIdentities'));
      const routes = {
        tableProps: '/res/meta/batchUpdateTable',
        columnProps: '/res/meta/batchUpdateColumn',
        addColumn: '/res/table/batchCreateColumns',
        deleteColumn: '/res/table/batchDeleteColumn',
      };
      const props = {
        ...input.props,
        ...(typeof input.props.columnName === 'string'
          ? { columnName: input.props.columnName.trim().toUpperCase() }
          : {}),
      };
      const body = metadata
        ? { tableIds, props }
        : input.action === 'addColumn'
          ? { tableIds, columns: { columns: [props] } }
          : { tableIds, columnName: props.columnName };
      try {
        return await client.request(routes[input.action], {
          method: input.action === 'addColumn' ? 'POST' : 'PUT',
          body,
        });
      } finally {
        for (const target of input.targets) clearMetadataTableListCache(target.resourceId);
      }
    },
    listDesignTables: async (resource) => {
      const draft = await client.request<unknown>(
        `/res/table/list/${encodeURIComponent(resource.serviceId)}`,
        { query: { pageSize: -1 }, captureDatabaseGeneration: resource.serviceId },
      );
      const records = (value: unknown): Record<string, unknown>[] =>
        Array.isArray(value)
          ? value.filter(isRecord)
          : isRecord(value) && Array.isArray(value.objList)
            ? value.objList.filter(isRecord)
            : [];
      const names = new Map<string, { tableName: string; label?: string }>();
      for (const item of records(draft)) {
        const tableName = typeof item.tableName === 'string' ? item.tableName : '';
        if (tableName)
          names.set(tableName.toUpperCase(), {
            tableName,
            ...(typeof item.tableLabelName === 'string' ? { label: item.tableLabelName } : {}),
          });
      }
      return [...names.values()];
    },
    previewRevert: async (input) => {
      const [result] = await client.request<
        Array<{
          canRevert: boolean;
          fingerprint: string;
          before: unknown;
          after: unknown;
          message?: string;
        }>
      >('/res/table/revert/preview', { method: 'POST', body: { targets: [input] } });
      if (!result?.canRevert)
        throw shellError(
          () =>
            result?.message ??
            shellText('messages.tableCannotBeRevertedCheckMetadataAndPhysicalRead'),
        );
      return {
        fingerprint: result.fingerprint,
        sql: [],
        metadataBefore: result.before,
        metadataAfter: result.after,
      };
    },
    revertTable: async (input) => {
      if (!input.fingerprint)
        throw shellError(() => shellText('messages.previewTheRevertChangesFirst'));
      const [result] = await client.request<Array<{ status: string; message?: string }>>(
        '/res/table/revert',
        { method: 'POST', body: { targets: [input] } },
      );
      if (result?.status !== 'reverted')
        throw shellError(() => result?.message ?? shellText('messages.theDraftWasNotRestored'));
    },
    previewPublishTableSql: (input) => previewLocodeDatabasePublishTableSql(client, input),
    readCreateTableSql: (resource, input) =>
      readLocodeDatabaseCreateTableSql(client, resource, input),
    publishTable: (input) => publishLocodeDatabaseTable(client, input),
    readSingleTableSchema: (resource, input) =>
      readLocodeDatabaseSingleTableSchema(client, resource, input),
    readPhysicalSchema: (resource, options) =>
      readLocodeDatabasePhysicalSchema(client, resource, options),
    scanSchemaBundle: (resource, options) =>
      scanLocodeDatabaseSchemaBundle(client, resource, options),
  };
}

export async function updateLocodeDatabaseResourceWorkflow(
  api: LocodeDatabaseResourceApi,
  input: {
    topUnit: string;
    resource: DatabaseResourceUpdateInput;
  },
): Promise<DatabaseResourceSummary> {
  await api.testConnection({
    serviceName: input.resource.serviceName,
    topUnit: input.topUnit,
    serviceUrl: input.resource.serviceUrl,
    username: input.resource.username,
    password: input.resource.password,
    ...(input.resource.serviceDesc ? { serviceDesc: input.resource.serviceDesc } : {}),
    dbtype: input.resource.dbtype,
  });

  return await api.updateResource({
    serviceId: input.resource.serviceId,
    serviceName: input.resource.serviceName,
    topUnit: input.topUnit,
    serviceUrl: input.resource.serviceUrl,
    username: input.resource.username,
    password: input.resource.password,
    ...(input.resource.serviceDesc ? { serviceDesc: input.resource.serviceDesc } : {}),
    dbtype: input.resource.dbtype,
  });
}
