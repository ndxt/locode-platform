import type { DatabaseDesignResource } from './table-identity';
import type { DatabaseDraftIndex, DraftTableDefinitionIssue } from '@shenbi/schema';
import type { Edge, Node } from '@xyflow/react';
import type {
  MetadataColumnAutoCreateCondition,
  MetadataColumnAutoCreateRule,
  MetadataColumnReferenceBehavior,
  MetadataColumnReferenceType,
  MetadataColumnBehaviorPersistenceFields,
} from '@shenbi/schema';

export type SyncState = 'added' | 'modified' | 'deleted' | 'synced';
export type RelationType = '1:1' | '1:N' | 'N:1' | 'N:N';
export type DatabaseType = 'generic' | 'h2' | 'mysql' | 'oracle' | 'postgresql' | 'sqlserver';
export type BackendDatabaseType =
  | 'unknown'
  | 'sqlserver'
  | 'oracle'
  | 'db2'
  | 'access'
  | 'mysql'
  | 'h2'
  | 'postgresql'
  | 'dm'
  | 'kingbase'
  | 'gbase'
  | 'shentong'
  | 'sqlite'
  | 'clickhouse';
export type SchemaStatus = 'synced' | 'different' | 'physical_only' | 'metadata_only';
export type SchemaReadStatus = 'complete' | 'incomplete';
export type TableStructureStatus =
  | 'synced'
  | 'draft_new'
  | 'draft_changed'
  | 'db_meta_different'
  | 'db_missing'
  | 'metadata_missing'
  | 'no_draft'
  | 'reference_missing'
  | 'unverified'
  | 'physical_only';
export type DraftMetadataStatus =
  | 'matched'
  | 'different'
  | 'draft_only'
  | 'metadata_only'
  | 'unknown';
export type DisplaySchemaStatus =
  | 'synced'
  | 'different'
  | 'out_of_sync'
  | 'local_only'
  | 'deleted_intent';
export type DatabaseCompareKind =
  | 'synced'
  | 'different'
  | 'draft_only'
  | 'physical_only'
  | 'metadata_only'
  | 'physical_missing'
  | 'delete_intent';
export type SchemaSource = 'metadata' | 'physical' | 'both';

export interface DeleteIntentAction {
  resourceId?: string;
  kind: 'table' | 'column';
  tableName: string;
  columnName?: string;
  action: 'delete';
  timestamp?: string;
}

export interface ColumnDef {
  name: string;
  type: string;
  label?: string;
  isPrimaryKey?: boolean;
  isForeignKey?: boolean;
  comment?: string;
  length?: number;
  scale?: number;
  fieldType?: string;
  propertyName?: string;
  notNull?: boolean;
  autoIncrement?: boolean;
  defaultValue?: string;
  autoCreateRule?: MetadataColumnAutoCreateRule;
  autoCreateCondition?: MetadataColumnAutoCreateCondition;
  autoCreateParam?: string;
  referenceType?: MetadataColumnReferenceType;
  referenceData?: string;
  reference?: MetadataColumnReferenceBehavior;
  syncState?: SyncState;
  raw?: Record<string, unknown>;
}

export interface DatabaseMetadataColumnBehaviorUpdateInput {
  fileId?: string;
  resourceId?: string;
  tableName: string;
  tableId: string;
  columnName: string;
  original?: Record<string, unknown>;
  values: MetadataColumnBehaviorPersistenceFields;
}

export type StructureColumnKey =
  | 'name'
  | 'label'
  | 'fieldType'
  | 'length'
  | 'scale'
  | 'isPrimaryKey'
  | 'isForeignKey'
  | 'notNull'
  | 'autoIncrement'
  | 'defaultValue'
  | 'comment';

export interface TableNodeData extends Record<string, unknown> {
  resourceId?: string;
  draftTableId?: string;
  draftFingerprint?: string;
  metadataTableId?: string;
  tableName: string;
  columns: ColumnDef[];
  tableType?: string;
  indexes?: DatabaseIndexSnapshot[];
  viewSql?: string;
  groupIds?: string[];
  syncState?: SyncState;
}

export interface TableNode extends Node<TableNodeData> {
  type: 'table';
}

export interface RelationEdgeData extends Record<string, unknown> {
  relationType?: RelationType;
  metadataRelationId?: string;
  relationName?: string;
  relationComment?: string;
  relationDetail?: Record<string, string>;
  /** Computed by the canvas; never used as the persisted database identity. */
  isCrossDatabase?: boolean;
}

export interface RelationEdge extends Edge<RelationEdgeData, 'relation'> {
  type: 'relation';
}

export interface DatabaseGroup {
  id: string;
  name: string;
  order: number;
}

export interface DatabaseResourceSummary {
  serviceId: string;
  serviceName: string;
  dbtype?: BackendDatabaseType;
  serviceUrl?: string;
  serviceDesc?: string;
  asDefault?: string;
}

export interface DatabaseResourceDetail extends DatabaseResourceSummary {
  username?: string;
  password?: string;
}

export interface DatabaseResourceListItem extends DatabaseResourceSummary {
  draftFileId?: string;
}

export interface DatabaseResourceListResult {
  resources: DatabaseResourceListItem[];
  canCreate: boolean;
  disabledReason?: string;
}

export interface DatabaseTableDesignDocumentItem {
  resources?: DatabaseDesignResource[];
  docId: string;
  docName: string;
  moduleId: string;
  /** 文档关联的数据库资源 ID（docContent.resourceId） */
  resourceId?: string;
  /** 关联资源在本地已打开的草稿文件 */
  draftFileId?: string;
  /** 关联的绑定资源（含 draftFileId），供打开/编辑连接使用 */
  resource?: DatabaseResourceListItem;
  lastUpdator?: string;
  lastUpdateTime?: string;
}

export interface DatabaseTableDesignDocumentListResult {
  documents: DatabaseTableDesignDocumentItem[];
  canCreate: boolean;
  disabledReason?: string;
}

export interface LocodeDatabaseResourceDocumentRef {
  applicationId: string;
  serviceId: string;
  /** @deprecated 资源模块机制已退役，仅旧本地草稿中可能残留 */
  moduleId?: string;
  serviceName?: string;
}

export interface DatabaseResourceCreateInput {
  serviceName: string;
  serviceUrl: string;
  username: string;
  password: string;
  serviceDesc?: string;
  dbtype: BackendDatabaseType;
}

export interface DatabaseResourceUpdateInput extends DatabaseResourceCreateInput {
  serviceId: string;
}

export interface DatabaseERDocument {
  localRevision?: number;
  protectionScope?: string;
  version?: 2;
  docId?: string;
  resources?: DatabaseDesignResource[];
  /** Original persisted document, retained for lossless migration and extension fields. */
  tableDesignSource?: Record<string, unknown>;
  id: string;
  name: string;
  databaseType?: DatabaseType;
  locodeResource?: LocodeDatabaseResourceDocumentRef;
  mockResourceKey?: string;
  mockResourceVersion?: string;
  nodes: TableNode[];
  edges: RelationEdge[];
  groups: DatabaseGroup[];
  templateVersion?: string;
  viewport?: { x: number; y: number; zoom: number };
}

export type DraftPublishStatus = 'N' | 'W' | 'S';

export interface DatabaseTableRemovalInput {
  fileId: string;
  documentId?: string;
  resourceId: string;
  tableName: string;
  draftTableId?: string;
  metadataTableId?: string;
  expectedFingerprint?: string;
}

export interface DatabaseTableRemovalPreview {
  canDelete: boolean;
  fingerprint?: string;
  message?: string;
  referencedDocuments?: Array<{ documentId: string; applicationId: string; docName: string }>;
}

export interface SchemaColumnSnapshot {
  name: string;
  type: string;
  isPrimaryKey?: boolean;
  isForeignKey?: boolean;
  comment?: string;
  label?: string;
  dictCode?: string;
  entityRef?: string;
  format?: string;
  propertyName?: string;
  length?: number;
  scale?: number;
  fieldType?: string;
  notNull?: boolean;
  autoIncrement?: boolean;
  defaultValue?: string;
  autoCreateRule?: MetadataColumnAutoCreateRule;
  autoCreateCondition?: MetadataColumnAutoCreateCondition;
  autoCreateParam?: string;
  referenceType?: MetadataColumnReferenceType;
  referenceData?: string;
  reference?: MetadataColumnReferenceBehavior;
  raw?: Record<string, unknown>;
}

export type DraftColumnSnapshot = SchemaColumnSnapshot;

export type MetadataColumnSnapshot = SchemaColumnSnapshot;

export interface PhysicalColumnSnapshot extends SchemaColumnSnapshot {
  fieldType?: string;
  columnType?: string;
  maxLength?: number;
  scale?: number;
  propertyName?: string;
  lazyFetch?: boolean;
}

export interface TableBusinessProperties {
  deleteTagField?: string;
  checkVersionField?: string;
  fulltextSearch?: string;
  writeOptLog?: string;
}

export interface TablePropertyValues extends TableBusinessProperties {
  resourceId?: string;
  tableName: string;
  tableLabelName: string;
  tableComment: string;
}

export interface DraftTableSnapshot extends TableBusinessProperties {
  readStatus?: SchemaReadStatus;
  definitionIssues?: DraftTableDefinitionIssue[];
  resourceId?: string;
  id: string;
  draftFingerprint?: string;
  tableName: string;
  tableType?: string;
  indexes?: DatabaseIndexSnapshot[];
  viewSql?: string;
  tableLabelName?: string;
  tableComment?: string;
  groupIds?: string[];
  position: { x: number; y: number };
  columns: DraftColumnSnapshot[];
  publishStatus?: DraftPublishStatus;
  publishStatusCheckError?: string;
}

export interface MetadataTableSnapshot extends TableBusinessProperties {
  readStatus?: SchemaReadStatus;
  tableState?: string;
  resourceId?: string;
  id: string;
  tableName: string;
  accessType?: string;
  tableType?: string;
  tableLabelName?: string;
  tableComment?: string;
  groupIds?: string[];
  position: { x: number; y: number };
  columns: MetadataColumnSnapshot[];
}

export interface DatabaseIndexSnapshot {
  indexName: string;
  indexType: string;
  indexFields: string[];
  indexComment?: string;
}

export interface PhysicalTableSnapshot {
  readStatus?: SchemaReadStatus;
  /** Raw read failure retained for user-facing diagnostics; it is not a verification result. */
  readError?: string;
  resourceId?: string;
  id: string;
  tableName: string;
  tableLabelName?: string;
  tableComment?: string;
  tableType?: string;
  indexes?: DatabaseIndexSnapshot[];
  viewSql?: string;
  position: { x: number; y: number };
  columns: PhysicalColumnSnapshot[];
}

export interface DraftDatabaseSnapshot {
  tableReadStatus?: Record<string, SchemaReadStatus>;
  tableReadStatusByResource?: Record<string, Record<string, SchemaReadStatus>>;
  readStatus?: SchemaReadStatus;
  readStatusByResource?: Record<string, SchemaReadStatus>;
  source?: 'shared' | 'document' | 'mock';
  id: string;
  name: string;
  databaseType?: DatabaseType;
  tables: DraftTableSnapshot[];
}

export interface MetadataDatabaseSnapshot {
  tableReadStatus?: Record<string, SchemaReadStatus>;
  tableReadStatusByResource?: Record<string, Record<string, SchemaReadStatus>>;
  readStatus?: SchemaReadStatus;
  readStatusByResource?: Record<string, SchemaReadStatus>;
  id: string;
  name: string;
  databaseType?: DatabaseType;
  tables: MetadataTableSnapshot[];
  relations?: MetadataRelationSnapshot[];
}

export interface MetadataRelationSnapshot {
  relationId: string;
  relationName: string;
  parentTableId: string;
  parentTableName?: string;
  childTableId: string;
  childTableName?: string;
  relationDetail: Record<string, string>;
  relationComment?: string;
}

export interface PhysicalDatabaseSnapshot {
  tableReadStatus?: Record<string, SchemaReadStatus>;
  tableReadStatusByResource?: Record<string, Record<string, SchemaReadStatus>>;
  readStatus?: SchemaReadStatus;
  readStatusByResource?: Record<string, SchemaReadStatus>;
  id: string;
  name: string;
  databaseType?: DatabaseType;
  tables: PhysicalTableSnapshot[];
}

export type PhysicalDriftStatus =
  | 'unknown'
  | 'matched'
  | 'different'
  | 'metadata_missing_in_physical'
  | 'physical_only';

export type PhysicalColumnDriftStatus =
  | 'matched'
  | 'different'
  | 'metadata_missing_in_physical'
  | 'physical_only';

export interface PhysicalColumnDriftState {
  columnName: string;
  status: PhysicalColumnDriftStatus;
  metadataColumn?: MetadataColumnSnapshot;
  physicalColumn?: PhysicalColumnSnapshot;
}

export interface PhysicalTableDriftState {
  resourceId?: string;
  tableName: string;
  status: PhysicalDriftStatus;
  metadataTable?: MetadataTableSnapshot;
  physicalTable?: PhysicalTableSnapshot;
  columns: PhysicalColumnDriftState[];
  columnDriftCount: number;
}

export interface PhysicalDriftResult {
  physicalTableReadStatus?: Record<string, SchemaReadStatus>;
  metadataTableReadStatus?: Record<string, SchemaReadStatus>;
  tableReadStatusByResource?: Record<
    string,
    { physical: Record<string, SchemaReadStatus>; metadata: Record<string, SchemaReadStatus> }
  >;
  readStatusByResource?: Record<string, { physical: SchemaReadStatus; metadata: SchemaReadStatus }>;
  source?: 'database' | 'mock' | 'unverified';
  readStatus?: SchemaReadStatus;
  physicalReadStatus?: SchemaReadStatus;
  metadataReadStatus?: SchemaReadStatus;
  tables: PhysicalTableDriftState[];
  matchedCount: number;
  metadataMissingCount: number;
  physicalOnlyCount: number;
  driftedTableCount: number;
  driftedColumnCount: number;
}

export interface DatabaseSchemaBundle {
  byResource?: Record<string, DatabaseSchemaBundle>;
  scannedAt: string;
  draft: DraftDatabaseSnapshot;
  metadata: MetadataDatabaseSnapshot;
  physical: PhysicalDatabaseSnapshot;
  physicalDrift: PhysicalDriftResult;
}

export interface DisplayColumn extends ColumnDef {
  label?: string;
  displayName?: string;
  schemaStatus: SchemaStatus;
  displayStatus: DisplaySchemaStatus;
  compareKind: DatabaseCompareKind;
  isProjected?: boolean;
  changedFields?: StructureColumnKey[];
}

export interface DisplayTableNodeData extends TableNodeData {
  structureStatus?: TableStructureStatus;
  draftMetadataStatus?: DraftMetadataStatus;
  pendingRebuild?: boolean;
  tableLabelName?: string;
  tableComment?: string;
  columns: DisplayColumn[];
  schemaStatus: SchemaStatus;
  displayStatus: DisplaySchemaStatus;
  compareKind: DatabaseCompareKind;
  statusOrigin: SchemaSource;
  isRemoteProjection?: boolean;
  projectionSource?: 'metadata' | 'physical';
  publishStatus?: DraftPublishStatus;
  hasDraftTable?: boolean;
  physicalDriftStatus?: PhysicalDriftStatus;
  isReadonly?: boolean;
  isPublishing?: boolean;
}

export interface DisplayTableNode extends Node<DisplayTableNodeData> {
  type: 'table';
}

export interface DatabaseERDisplayDocument extends Omit<DatabaseERDocument, 'nodes'> {
  nodes: DisplayTableNode[];
}

export interface InteractiveTableNodeData extends DisplayTableNodeData {
  highlightedColumnName?: string | null;
  relationHighlightedColumnNames?: string[];
  isRelationHighlighted?: boolean;
  isInteractionLocked?: boolean;
  onHoverColumn?: (columnName: string | null) => void;
  onEditTable?: () => void;
  onDiffTable?: () => void;
  onPullTable?: () => void;
  onPushTable?: () => void;
  onSyncMetadata?: () => void;
  isSyncingMetadata?: boolean;
}

export interface InteractiveTableNode extends Node<InteractiveTableNodeData> {
  type: 'table';
}

export interface InteractiveRelationEdgeData extends RelationEdgeData {
  isEmphasized?: boolean;
  isDimmed?: boolean;
}

export interface InteractiveRelationEdge extends Edge<InteractiveRelationEdgeData, 'relation'> {
  type: 'relation';
}

export interface ColumnCompareState {
  tableName: string;
  columnName: string;
  status: SchemaStatus;
  source: SchemaSource;
  localColumn?: DraftColumnSnapshot | PhysicalColumnSnapshot;
  remoteColumn?: MetadataColumnSnapshot;
  displayStatus: DisplaySchemaStatus;
  compareKind: DatabaseCompareKind;
  changedFields?: StructureColumnKey[];
}

export interface TableCompareState {
  structureStatus?: TableStructureStatus;
  draftMetadataStatus?: DraftMetadataStatus;
  pendingRebuild?: boolean;
  resourceId?: string;
  tableName: string;
  status: SchemaStatus;
  source: SchemaSource;
  localNodeId?: string;
  draftTableId?: string;
  metadataTableId?: string;
  groupIds?: string[];
  columns: ColumnCompareState[];
  changedFields?: Array<'indexes' | 'viewSql' | 'tableType'>;
  displayStatus: DisplaySchemaStatus;
  compareKind: DatabaseCompareKind;
  publishStatus?: DraftPublishStatus;
  hasDraftTable?: boolean;
  physicalDriftStatus?: PhysicalDriftStatus;
}

export interface DatabaseCompareResult {
  byResource?: Record<string, DatabaseCompareResult>;
  scannedAt: string;
  draftSnapshot: DraftDatabaseSnapshot;
  metadataSnapshot: MetadataDatabaseSnapshot;
  physicalDrift: PhysicalDriftResult;
  tables: TableCompareState[];
  pullPreview: string[];
  pushPreview: string[];
  deleteIntentActions: DeleteIntentAction[];
}

export interface DatabaseResourceDraftOpenResult {
  resource: DatabaseResourceSummary;
  fileId: string;
  document: DatabaseERDocument;
  schemaBundle?: DatabaseSchemaBundle;
  schemaBundleSource?: 'cached' | 'shallow' | 'module';
  scanError?: string;
}

export interface DatabaseResourceDraftOpenInput {
  resourceId?: string;
  docId?: string;
  resource?: DatabaseResourceSummary;
  fileId?: string;
  openTab?: boolean;
  refreshSchemaBundle?: boolean;
  includeSchemaBundle?: boolean;
}

export interface DatabaseSchemaBundleReadInput {
  resourceIds?: string[];
  resourceId?: string;
  docId?: string;
  resource?: DatabaseResourceSummary;
  fileId?: string;
}

export interface DatabaseSchemaProjectionPositionPersistInput extends DatabaseSchemaBundleReadInput {
  positions: Array<{
    tableName: string;
    source: 'metadata' | 'physical';
    position: { x: number; y: number };
  }>;
}

export interface DatabaseResourceTableDesignPersistInput extends DatabaseSchemaBundleReadInput {
  document?: DatabaseERDocument;
  positions?: DatabaseSchemaProjectionPositionPersistInput['positions'];
}

export interface DatabaseTableDataReadInput {
  tableId: string;
  resourceId?: string;
  tableName?: string;
  pageNo?: number;
  pageSize?: number;
  /** Metadata property names; optional _lk (SQL LIKE), _nv / _nn (NULL checks). */
  filters?: Record<string, unknown>;
}

export interface DatabaseTableDataSourceInput {
  resourceId: string;
  tableName: string;
}

export type DatabaseTableDataKey = Record<string, string | number | boolean>;

export interface DatabaseTableDataCreateInput {
  resourceId: string;
  tableName: string;
  tableId: string;
  values: Record<string, unknown>;
}

export interface DatabaseTableDataUpdateInput extends DatabaseTableDataCreateInput {
  primaryKey: DatabaseTableDataKey;
}

export interface DatabaseTableDataDeleteInput {
  resourceId: string;
  tableName: string;
  tableId: string;
  primaryKey: DatabaseTableDataKey;
}

export interface DatabaseTableDataReadResult {
  rows: Array<Record<string, unknown>>;
  pageNo: number;
  pageSize: number;
  total?: number;
}

export interface DatabaseMetadataSyncInput extends DatabaseSchemaBundleReadInput {
  tableNames: string[];
}

export interface DatabaseSingleTableMetadataSyncInput extends DatabaseSchemaBundleReadInput {
  tableName: string;
  position?: { x: number; y: number };
  /** Importing physical tables creates the shared draft only when it does not exist. */
  ensureDraft?: boolean;
}

export interface DatabaseTablePublishPreview {
  fingerprint: string;
  sql: string[];
  metadataBefore?: unknown;
  metadataAfter?: unknown;
}

/** Server execution receipt for the requested database and draft; never inferred from a timeout. */
export interface DatabaseTablePublishReceipt {
  status: 'published' | 'failed' | 'unknown' | 'unverified';
  resourceId: string;
  draftTableId: string;
  attemptId?: string;
  errors: string[];
  executed: string[];
  remaining: string[];
}

export interface DatabaseTableRevertInput extends DatabaseSchemaBundleReadInput {
  resourceId: string;
  draftTableId?: string;
  metadataTableId?: string;
  tableName: string;
  fingerprint?: string;
}

export interface DatabaseTablePublishInput extends DatabaseSchemaBundleReadInput {
  fingerprint?: string;
  tableId?: string;
  tableName?: string;
}

export interface DatabaseTableDdlReadInput extends DatabaseTablePublishInput {
  tableName: string;
}

/** Read-only SQL for the saved design; publication still requires its own confirmed preview. */
export interface DatabaseTableDdlReadResult {
  createSql?: string;
  publishSql?: string[];
  createError?: string;
  publishError?: string;
}

export interface DatabaseDraftTableCreateInput
  extends DatabaseSchemaBundleReadInput, TableBusinessProperties {
  tableName: string;
  tableLabelName: string;
  tableComment?: string;
  columns: ColumnDef[];
  position?: { x: number; y: number };
  indexes?: DatabaseDraftIndex[];
}

export interface DatabaseDraftTableColumnsSaveInput extends DatabaseSchemaBundleReadInput {
  expectedFingerprint: string;
  tableName: string;
  columns: ColumnDef[];
  indexes?: DatabaseDraftIndex[];
}

export interface DatabaseTablePropertiesSaveInput extends DatabaseSchemaBundleReadInput {
  expectedFingerprint?: string;
  resourceId: string;
  tableName: string;
  draftTableId?: string;
  metadataTableId?: string;
  values: TablePropertyValues;
}

export interface DatabaseMetadataRelationSaveInput extends DatabaseSchemaBundleReadInput {
  relationId?: string;
  relationName: string;
  parentTableName?: string;
  parentTableId?: string;
  childTableName?: string;
  childTableId?: string;
  referenceColumns?: Array<{
    parentColumn: string;
    childColumn: string;
  }>;
  relationDetail?: Record<string, string>;
  relationComment?: string;
}

export type DatabaseDiffScanStatus = 'success' | 'error';

export interface DatabaseDiffScanEnqueueInput extends DatabaseSchemaBundleReadInput {
  force?: boolean;
}

export interface DatabaseTableTarget {
  resourceId: string;
  tableName: string;
}

export interface DatabaseTablesRefreshInput {
  fileId: string;
  targets: DatabaseTableTarget[];
  /** Additional working-document resources whose cached sources must be retained. */
  resourceIds?: string[];
}

export interface DatabaseDiffScanResult {
  taskId: string;
  status: DatabaseDiffScanStatus;
  message: string;
}

export interface DatabaseTableBatchInput {
  action: 'tableProps' | 'columnProps' | 'addColumn' | 'deleteColumn';
  targets: Array<{
    resourceId?: string;
    tableName: string;
    tableId?: string;
    metadataTableId?: string;
  }>;
  props: Record<string, unknown>;
}
