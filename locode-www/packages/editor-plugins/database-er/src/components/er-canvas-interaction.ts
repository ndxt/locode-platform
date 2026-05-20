import type { InteractiveRelationEdge } from '../types';

export type ErHoveredColumn = { nodeId: string; columnName: string } | null;

type HoverableEdge = Pick<
  InteractiveRelationEdge,
  'id' | 'source' | 'target' | 'sourceHandle' | 'targetHandle'
>;

export function buildErEmphasizedEdgeIds(options: {
  edges: readonly HoverableEdge[];
  hoveredColumn: ErHoveredColumn;
  hoveredEdgeId: string | null;
  isCanvasInteracting: boolean;
}): Set<string> {
  if (options.isCanvasInteracting) {
    return new Set();
  }

  const edgeIds = new Set<string>();
  if (options.hoveredEdgeId) {
    edgeIds.add(options.hoveredEdgeId);
  }
  if (!options.hoveredColumn) {
    return edgeIds;
  }

  const sourceHandleId = `source-${options.hoveredColumn.columnName}`;
  const targetHandleId = `target-${options.hoveredColumn.columnName}`;
  for (const edge of options.edges) {
    if (
      (edge.source === options.hoveredColumn.nodeId && edge.sourceHandle === sourceHandleId) ||
      (edge.target === options.hoveredColumn.nodeId && edge.targetHandle === targetHandleId)
    ) {
      edgeIds.add(edge.id);
    }
  }

  return edgeIds;
}

export function shouldRenderErMinimap(isCanvasInteracting: boolean) {
  return !isCanvasInteracting;
}
