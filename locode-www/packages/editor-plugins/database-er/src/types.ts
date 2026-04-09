import type { Node, Edge } from '@xyflow/react';

export type SyncState = 'added' | 'modified' | 'deleted' | 'synced';
export type RelationType = '1:1' | '1:N' | 'N:1' | 'N:N';
export type DatabaseType = 'generic' | 'mysql' | 'oracle' | 'postgresql' | 'sqlserver';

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
  highlightedColumnName?: string | null;
  onHoverColumn?: (columnName: string | null) => void;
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

export interface DatabaseERDocument {
  id: string;
  name: string;
  databaseType?: DatabaseType;
  nodes: TableNode[];
  edges: RelationEdge[];
  groups: DatabaseGroup[];
  templateVersion?: string;
  viewport?: { x: number; y: number; zoom: number };
}
