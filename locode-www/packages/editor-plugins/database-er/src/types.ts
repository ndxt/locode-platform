import type { Node, Edge } from '@xyflow/react';

export type SyncState = 'added' | 'modified' | 'deleted' | 'synced';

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
  syncState?: SyncState;
}

export interface TableNode extends Node<TableNodeData> {
  type: 'table';
}

export interface RelationEdge extends Edge {
  type: 'relation';
  // 1:1, 1:N, etc
  relationType?: '1:1' | '1:N' | 'N:1' | 'N:N';
}

export interface DatabaseERDocument {
  id: string;
  name: string;
  nodes: TableNode[];
  edges: RelationEdge[];
  viewport?: { x: number; y: number; zoom: number };
}
