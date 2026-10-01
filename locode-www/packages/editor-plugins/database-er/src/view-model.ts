import { isCrossDatabaseRelation } from './relation-properties';
import type {
  DisplayTableNode,
  InteractiveRelationEdge,
  InteractiveTableNode,
  RelationEdge,
} from './types';

export function buildInteractiveTableNodes(
  displayNodes: DisplayTableNode[],
  options: {
    hoveredColumn: { nodeId: string; columnName: string } | null;
    onHoverColumn: (nodeId: string, columnName: string | null) => void;
    onEditTable: (nodeId: string) => void;
    onDiffTable: (tableName: string, resourceId?: string) => void;
    onPullTable: (tableName: string, resourceId?: string) => void;
    onPushTable: (tableName: string, resourceId?: string) => void;
    onSyncMetadata?: (tableName: string, resourceId?: string) => void;
    publishingTableName?: string | null;
    syncingTableName?: string | null;
    relationHighlightedNodeIds?: ReadonlySet<string>;
    relationHighlightedColumnNamesByNodeId?: ReadonlyMap<string, readonly string[]>;
  },
): InteractiveTableNode[] {
  return displayNodes.map((node) => ({
    ...node,
    data: {
      ...node.data,
      highlightedColumnName:
        options.hoveredColumn?.nodeId === node.id ? options.hoveredColumn.columnName : null,
      isRelationHighlighted: Boolean(options.relationHighlightedNodeIds?.has(node.id)),
      relationHighlightedColumnNames: [
        ...(options.relationHighlightedColumnNamesByNodeId?.get(node.id) ?? []),
      ],
      onHoverColumn: (columnName: string | null) => {
        options.onHoverColumn(node.id, columnName);
      },
      onEditTable: () => {
        options.onEditTable(node.id);
      },
      onDiffTable: () => {
        options.onDiffTable(node.data.tableName, node.data.resourceId);
      },
      onPullTable: () => {
        options.onPullTable(node.data.tableName, node.data.resourceId);
      },
      onPushTable: () => {
        options.onPushTable(node.data.tableName, node.data.resourceId);
      },
      ...(options.onSyncMetadata
        ? {
            onSyncMetadata: () => {
              options.onSyncMetadata?.(node.data.tableName, node.data.resourceId);
            },
          }
        : {}),
      ...(options.syncingTableName === node.data.tableName ? { isSyncingMetadata: true } : {}),
      ...(options.publishingTableName === node.data.tableName ? { isPublishing: true } : {}),
    },
  }));
}

export function buildInteractiveRelationEdges(
  edges: RelationEdge[],
  options: {
    emphasizedEdgeIds: Set<string>;
    hasHoverFocus: boolean;
    nodes?: readonly Pick<DisplayTableNode, 'id' | 'data'>[];
  },
): InteractiveRelationEdge[] {
  return edges.map((edge) => ({
    ...edge,
    data: {
      ...edge.data,
      ...(options.nodes ? { isCrossDatabase: isCrossDatabaseRelation(edge, options.nodes) } : {}),
      isEmphasized: options.emphasizedEdgeIds.has(edge.id),
      isDimmed: options.hasHoverFocus && !options.emphasizedEdgeIds.has(edge.id),
    },
  }));
}
