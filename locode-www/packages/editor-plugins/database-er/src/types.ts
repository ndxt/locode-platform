import type { Node, Edge } from '@xyflow/react';

export type SyncState = 'added' | 'modified' | 'deleted' | 'synced';
export type RelationType = '1:1' | '1:N' | 'N:1' | 'N:N';
export type DatabaseType = 'generic' | 'mysql' | 'oracle' | 'postgresql' | 'sqlserver';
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
  schemaStatus?: SchemaStatus;
  displayStatus?: DisplaySchemaStatus;
  isProjected?: boolean;
}

export interface TableNodeData extends Record<string, unknown> {
  tableName: string;
  columns: ColumnDef[];
  groupId?: string;
  syncState?: SyncState;
  schemaStatus?: SchemaStatus;
  displayStatus?: DisplaySchemaStatus;
  statusOrigin?: 'remote' | 'local' | 'both';
  isRemoteProjection?: boolean;
  highlightedColumnName?: string | null;
  onHoverColumn?: (columnName: string | null) => void;
  onEditTable?: () => void;
  onDiffTable?: () => void;
  onPullTable?: () => void;
  onPushTable?: () => void;
}

export interface TableNode extends Node<TableNodeData> {
  type: 'table';
}

export interface RelationEdgeData extends Record<string, unknown> {
  relationType?: RelationType;
  isEmphasized?: boolean;
  isDimmed?: boolean;
}

export interface RelationEdge extends Edge<RelationEdgeData, 'relation'> {
  type: 'relation';
}

export interface DatabaseGroup {
  id: string;
  name: string;
  order: number;
}

export interface RemoteTableSnapshot {
  id: string;
  tableName: string;
  groupId?: string;
  position: { x: number; y: number };
  columns: ColumnDef[];
}

export interface RemoteDatabaseSnapshot {
  id: string;
  name: string;
  databaseType?: DatabaseType;
  tables: RemoteTableSnapshot[];
}

export interface ColumnCompareState {
  tableName: string;
  columnName: string;
  status: SchemaStatus;
  source: 'remote' | 'local' | 'both';
  localColumn?: ColumnDef;
  remoteColumn?: ColumnDef;
  displayStatus?: DisplaySchemaStatus;
}

export interface TableCompareState {
  tableName: string;
  status: SchemaStatus;
  source: 'remote' | 'local' | 'both';
  localNodeId?: string;
  remoteTableId?: string;
  groupId?: string;
  columns: ColumnCompareState[];
  displayStatus?: DisplaySchemaStatus;
}

export interface DatabaseCompareResult {
  scannedAt: string;
  remoteSnapshot: RemoteDatabaseSnapshot;
  tables: TableCompareState[];
  pullPreview: string[];
  pushPreview: string[];
  deleteIntentActions: DeleteIntentAction[];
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
