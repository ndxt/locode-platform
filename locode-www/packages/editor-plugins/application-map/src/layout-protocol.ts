import type { ApplicationMapGraph } from '@shenbi/application-map';
import { getApplicationMapNodeSize } from './edge-geometry';

export interface ApplicationMapLayoutPosition {
  id: string;
  x: number;
  y: number;
}

export interface ApplicationMapLayoutResult {
  direction: 'horizontal' | 'vertical';
  positions: ApplicationMapLayoutPosition[];
}

/** Compact worker payload: no node specs, labels, diagnostics or edge metadata. */
export interface ApplicationMapLayoutTopology {
  readonly nodeIds: readonly string[];
  readonly nodeWidths: Float64Array;
  readonly nodeHeights: Float64Array;
  readonly sourceNodeIndexes: Int32Array;
  readonly targetNodeIndexes: Int32Array;
}

export function createApplicationMapLayoutTopology(
  graph: Pick<ApplicationMapGraph, 'nodes' | 'edges'>,
): ApplicationMapLayoutTopology {
  const nodeIds = graph.nodes.map((node) => node.id);
  const indexById = new Map(nodeIds.map((id, index) => [id, index] as const));
  const sourceNodeIndexes = new Int32Array(graph.edges.length);
  const targetNodeIndexes = new Int32Array(graph.edges.length);
  const nodeWidths = new Float64Array(graph.nodes.length);
  const nodeHeights = new Float64Array(graph.nodes.length);
  graph.nodes.forEach((node, index) => {
    const size = getApplicationMapNodeSize(node);
    nodeWidths[index] = size.width;
    nodeHeights[index] = size.height;
  });
  for (let index = 0; index < graph.edges.length; index += 1) {
    const edge = graph.edges[index]!;
    sourceNodeIndexes[index] = indexById.get(edge.source) ?? -1;
    targetNodeIndexes[index] = indexById.get(edge.target) ?? -1;
  }
  return { nodeIds, nodeWidths, nodeHeights, sourceNodeIndexes, targetNodeIndexes };
}
