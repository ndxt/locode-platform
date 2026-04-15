import type { Edge, Node } from '@xyflow/react';

export type SyncState = 'added' | 'modified' | 'deleted' | 'synced';
export type RelationType = '1:1' | '1:N' | 'N:1' | 'N:N';
export type DatabaseType = 'generic' | 'mysql' | 'oracle' | 'postgresql' | 'sqlserver';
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
export type SchemaStatus = 'synced' | 'remote_only' | 'local_only' | 'different';
export type DisplaySchemaStatus =
  | 'synced'
  | 'local_only'
  | 'different'
  | 'deleted_intent'
  | 'remote_missing';

export interface DeleteIntentAction {
  kind: 'table' | 'column';
  tableName: string;
  columnName?: string;
  action: 'delete';
  timestamp?: string;
}

export interface ColumnDef {
  name: string;
  type: string;
  isPrimaryKey?: boolean;
  isForeignKey?: boolean;
  comment?: string;
  notNull?: boolean;
  autoIncrement?: boolean;
  defaultValue?: string;
  syncState?: SyncState;
}

export interface TableNodeData extends Record<string, unknown> {
  tableName: string;
  columns: ColumnDef[];
  groupId?: string;
  syncState?: SyncState;
}

export interface TableNode extends Node<TableNodeData> {
  type: 'table';
}

export interface RelationEdgeData extends Record<string, unknown> {
  relationType?: RelationType;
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

export interface DatabaseResourceReferenceItem extends DatabaseResourceSummary {
  databaseTypeLabel: string;
  resolvedDbtype?: BackendDatabaseType;
  host: string;
  port: string;
  instanceName: string;
  fullJdbc?: string;
}

export interface DatabaseResourceListResult {
  resources: DatabaseResourceListItem[];
  canCreate: boolean;
  disabledReason?: string;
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

export interface DatabaseResourceReferenceListResult {
  resources: DatabaseResourceSummary[];
  canBind: boolean;
  disabledReason?: string;
}

export interface DatabaseResourceBindInput {
  resource: DatabaseResourceSummary;
  openTab?: boolean;
}

export interface DatabaseResourceBatchBindFailure {
  resource: DatabaseResourceSummary;
  message: string;
}

export interface DatabaseResourceBatchBindResult {
  successes: DatabaseResourceSummary[];
  failures: DatabaseResourceBatchBindFailure[];
}

export interface DatabaseResourceUnbindInput {
  resourceId: string;
}

export interface DatabaseERDocument {
  id: string;
  name: string;
  databaseType?: DatabaseType;
  mockResourceKey?: string;
  mockResourceVersion?: string;
  nodes: TableNode[];
  edges: RelationEdge[];
  groups: DatabaseGroup[];
  templateVersion?: string;
  viewport?: { x: number; y: number; zoom: number };
}

export interface RemoteColumnSnapshot {
  name: string;
  type: string;
  isPrimaryKey?: boolean;
  isForeignKey?: boolean;
  comment?: string;
  notNull?: boolean;
  autoIncrement?: boolean;
  defaultValue?: string;
}

export interface RemoteTableSnapshot {
  id: string;
  tableName: string;
  groupId?: string;
  position: { x: number; y: number };
  columns: RemoteColumnSnapshot[];
}

export interface RemoteDatabaseSnapshot {
  id: string;
  name: string;
  databaseType?: DatabaseType;
  tables: RemoteTableSnapshot[];
}

export interface DisplayColumn extends ColumnDef {
  schemaStatus: SchemaStatus;
  displayStatus: DisplaySchemaStatus;
  isProjected?: boolean;
}

export interface DisplayTableNodeData extends TableNodeData {
  columns: DisplayColumn[];
  schemaStatus: SchemaStatus;
  displayStatus: DisplaySchemaStatus;
  statusOrigin: 'remote' | 'local' | 'both';
  isRemoteProjection?: boolean;
}

export interface DisplayTableNode extends Node<DisplayTableNodeData> {
  type: 'table';
}

export interface DatabaseERDisplayDocument extends Omit<DatabaseERDocument, 'nodes'> {
  nodes: DisplayTableNode[];
}

export interface InteractiveTableNodeData extends DisplayTableNodeData {
  highlightedColumnName?: string | null;
  onHoverColumn?: (columnName: string | null) => void;
  onEditTable?: () => void;
  onDiffTable?: () => void;
  onPullTable?: () => void;
  onPushTable?: () => void;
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

export interface DatabaseSchemaReadColumnDto {
  name: string;
  type: string;
  primaryKey?: boolean;
  foreignKey?: boolean;
  comment?: string;
  notNull?: boolean;
  autoIncrement?: boolean;
  defaultValue?: string;
}

export interface DatabaseSchemaReadTableDto {
  id: string;
  name: string;
  groupId?: string;
  position: { x: number; y: number };
  columns: DatabaseSchemaReadColumnDto[];
}

export interface DatabaseSchemaReadResponseDto {
  id: string;
  name: string;
  databaseType?: DatabaseType;
  tables: DatabaseSchemaReadTableDto[];
}

export interface DatabaseSchemaApplyColumnDto {
  name: string;
  type: string;
  isPrimaryKey?: boolean;
  isForeignKey?: boolean;
  comment?: string;
  notNull?: boolean;
  autoIncrement?: boolean;
  defaultValue?: string;
}

export interface DatabaseSchemaApplyTableDto {
  id: string;
  tableName: string;
  groupId?: string;
  position: { x: number; y: number };
  columns: DatabaseSchemaApplyColumnDto[];
}

export interface DatabaseSchemaApplyRequestDto {
  id: string;
  name: string;
  databaseType?: DatabaseType;
  scannedAt: string;
  pushPreview: string[];
  tables: DatabaseSchemaApplyTableDto[];
}

export interface ColumnCompareState {
  tableName: string;
  columnName: string;
  status: SchemaStatus;
  source: 'remote' | 'local' | 'both';
  localColumn?: ColumnDef;
  remoteColumn?: RemoteColumnSnapshot;
  displayStatus: DisplaySchemaStatus;
}

export interface TableCompareState {
  tableName: string;
  status: SchemaStatus;
  source: 'remote' | 'local' | 'both';
  localNodeId?: string;
  remoteTableId?: string;
  groupId?: string;
  columns: ColumnCompareState[];
  displayStatus: DisplaySchemaStatus;
}

export interface DatabaseCompareResult {
  scannedAt: string;
  remoteSnapshot: RemoteDatabaseSnapshot;
  tables: TableCompareState[];
  pullPreview: string[];
  pushPreview: string[];
  deleteIntentActions: DeleteIntentAction[];
}

export interface DatabaseResourceDraftOpenResult {
  resource: DatabaseResourceSummary;
  fileId: string;
  document: DatabaseERDocument;
  remoteSnapshot?: RemoteDatabaseSnapshot;
  remoteSnapshotSource?: 'cached' | 'shallow';
  scanError?: string;
}

export interface DatabaseResourceDraftOpenInput {
  resource?: DatabaseResourceSummary;
  fileId?: string;
  openTab?: boolean;
  refreshRemoteSnapshot?: boolean;
}

export interface DatabaseRemoteSnapshotReadInput {
  resource?: DatabaseResourceSummary;
  fileId?: string;
}

export type DatabaseDiffScanStatus = 'success' | 'error';

export interface DatabaseDiffScanEnqueueInput extends DatabaseRemoteSnapshotReadInput {
  force?: boolean;
}

export interface DatabaseDiffScanResult {
  taskId: string;
  status: DatabaseDiffScanStatus;
  message: string;
}
