import dagre from 'dagre';
import { cloneApplicationMapValue, type ApplicationMapGraph } from '@shenbi/application-map';
import {
  createApplicationMapLayoutTopology,
  type ApplicationMapLayoutResult,
  type ApplicationMapLayoutTopology,
} from './layout-protocol';

export { createApplicationMapLayoutTopology } from './layout-protocol';
export type {
  ApplicationMapLayoutPosition,
  ApplicationMapLayoutResult,
  ApplicationMapLayoutTopology,
} from './layout-protocol';

export const APPLICATION_MAP_DAGRE_NODE_LIMIT = 5_000;

export function layoutApplicationMapGraph(
  graph: ApplicationMapGraph,
  direction: 'horizontal' | 'vertical' = graph.layoutDirection,
): ApplicationMapGraph {
  const result = calculateApplicationMapTopologyLayout(
    createApplicationMapLayoutTopology(graph),
    direction,
  );
  const positionById = new Map(result.positions.map((position) => [position.id, position]));
  const next = cloneApplicationMapValue(graph);
  next.layoutDirection = direction;
  next.nodes = next.nodes.map((node) => {
    const position = positionById.get(node.id);
    return position ? { ...node, position: { x: position.x, y: position.y } } : node;
  });
  return next;
}

function calculateDagreApplicationMapLayout(
  topology: ApplicationMapLayoutTopology,
  direction: 'horizontal' | 'vertical',
): ApplicationMapLayoutResult {
  const layout = new dagre.graphlib.Graph({ multigraph: true });
  layout.setDefaultEdgeLabel(() => ({}));
  layout.setGraph({
    rankdir: direction === 'horizontal' ? 'LR' : 'TB',
    ranksep: direction === 'horizontal' ? 110 : 90,
    nodesep: 44,
    edgesep: 24,
    marginx: 48,
    marginy: 48,
    ranker: 'network-simplex',
  });
  for (const [index, nodeId] of topology.nodeIds.entries()) {
    layout.setNode(nodeId, {
      width: topology.nodeWidths[index]!,
      height: topology.nodeHeights[index]!,
    });
  }
  for (let index = 0; index < topology.sourceNodeIndexes.length; index += 1) {
    const sourceIndex = topology.sourceNodeIndexes[index]!;
    const targetIndex = topology.targetNodeIndexes[index]!;
    const source = topology.nodeIds[sourceIndex];
    const target = topology.nodeIds[targetIndex];
    if (source && target && source !== target) {
      layout.setEdge(source, target, {}, String(index));
    }
  }
  dagre.layout(layout);
  const positions = topology.nodeIds.map((id, index) => {
    const position = layout.node(id) as { x?: number; y?: number } | undefined;
    return position && Number.isFinite(position.x) && Number.isFinite(position.y)
      ? {
          id,
          x: position.x! - topology.nodeWidths[index]! / 2,
          y: position.y! - topology.nodeHeights[index]! / 2,
        }
      : { id, x: 0, y: 0 };
  });
  return { direction, positions };
}

/**
 * Linear-time fallback for very large graphs. It computes longest-path ranks
 * for the acyclic portion and places cycles/unreachable nodes in a final rank.
 * Unlike Dagre's network-simplex ranker, its work is bounded by O(n + e).
 */
export function layoutLargeApplicationMapGraph(
  graph: Pick<ApplicationMapGraph, 'nodes' | 'edges'>,
  direction: 'horizontal' | 'vertical',
): ApplicationMapLayoutResult {
  return layoutLargeApplicationMapTopology(createApplicationMapLayoutTopology(graph), direction);
}

function layoutLargeApplicationMapTopology(
  topology: ApplicationMapLayoutTopology,
  direction: 'horizontal' | 'vertical',
): ApplicationMapLayoutResult {
  const nodeCount = topology.nodeIds.length;
  const outgoing = Array.from({ length: nodeCount }, () => [] as number[]);
  const indegree = new Int32Array(nodeCount);
  for (let index = 0; index < topology.sourceNodeIndexes.length; index += 1) {
    const source = topology.sourceNodeIndexes[index]!;
    const target = topology.targetNodeIndexes[index]!;
    if (source < 0 || target < 0 || source === target) continue;
    outgoing[source]!.push(target);
    indegree[target] = indegree[target]! + 1;
  }

  const ranks = new Int32Array(nodeCount);
  const queue = new Int32Array(nodeCount);
  let queueStart = 0;
  let queueEnd = 0;
  for (let index = 0; index < nodeCount; index += 1) {
    if (indegree[index] === 0) queue[queueEnd++] = index;
  }
  let maximumRank = 0;
  while (queueStart < queueEnd) {
    const source = queue[queueStart++]!;
    const nextRank = ranks[source]! + 1;
    maximumRank = Math.max(maximumRank, ranks[source]!);
    for (const target of outgoing[source]!) {
      ranks[target] = Math.max(ranks[target]!, nextRank);
      indegree[target] = indegree[target]! - 1;
      if (indegree[target] === 0) queue[queueEnd++] = target;
    }
  }

  // Nodes left with an indegree belong to cycles. Keeping them together avoids
  // unbounded cycle walking and makes the fallback deterministic.
  const cycleRank = maximumRank + 1;
  for (let index = 0; index < nodeCount; index += 1) {
    if (indegree[index]! > 0) ranks[index] = cycleRank;
    maximumRank = Math.max(maximumRank, ranks[index]!);
  }

  const rankCounts = new Int32Array(maximumRank + 1);
  const rankOffsets = new Float64Array(maximumRank + 1);
  const rankPrimarySizes = new Float64Array(maximumRank + 1);
  const rankSecondarySizes = new Float64Array(maximumRank + 1);
  for (let index = 0; index < nodeCount; index += 1) {
    const rank = ranks[index]!;
    rankCounts[rank] = rankCounts[rank]! + 1;
    rankPrimarySizes[rank] = Math.max(
      rankPrimarySizes[rank]!,
      direction === 'horizontal' ? topology.nodeWidths[index]! : topology.nodeHeights[index]!,
    );
    rankSecondarySizes[rank] =
      rankSecondarySizes[rank]! +
      (direction === 'horizontal' ? topology.nodeHeights[index]! : topology.nodeWidths[index]!);
  }
  const margin = 48;
  const rankGap = direction === 'horizontal' ? 110 : 90;
  const nodeGap = 44;
  for (let rank = 0; rank < rankCounts.length; rank += 1) {
    rankSecondarySizes[rank] =
      rankSecondarySizes[rank]! + Math.max(0, rankCounts[rank]! - 1) * nodeGap;
  }
  const maximumSecondarySize = Math.max(0, ...rankSecondarySizes);
  const rankPrimaryOffsets = new Float64Array(maximumRank + 1);
  let primaryCursor = margin;
  for (let rank = 0; rank <= maximumRank; rank += 1) {
    rankPrimaryOffsets[rank] = primaryCursor;
    primaryCursor += rankPrimarySizes[rank]! + rankGap;
  }

  const positions = topology.nodeIds.map((id, index) => {
    const rank = ranks[index]!;
    const nodePrimarySize =
      direction === 'horizontal' ? topology.nodeWidths[index]! : topology.nodeHeights[index]!;
    const nodeSecondarySize =
      direction === 'horizontal' ? topology.nodeHeights[index]! : topology.nodeWidths[index]!;
    const primary = rankPrimaryOffsets[rank]! + (rankPrimarySizes[rank]! - nodePrimarySize) / 2;
    const laneOffset = (maximumSecondarySize - rankSecondarySizes[rank]!) / 2;
    const secondary = margin + laneOffset + rankOffsets[rank]!;
    rankOffsets[rank] = rankOffsets[rank]! + nodeSecondarySize + nodeGap;
    return direction === 'horizontal'
      ? { id, x: primary, y: secondary }
      : { id, x: secondary, y: primary };
  });
  return { direction, positions };
}

export function calculateApplicationMapTopologyLayout(
  topology: ApplicationMapLayoutTopology,
  direction: 'horizontal' | 'vertical',
): ApplicationMapLayoutResult {
  if (topology.sourceNodeIndexes.length !== topology.targetNodeIndexes.length) {
    throw new Error('Application Map layout topology edge arrays must have equal lengths');
  }
  if (topology.nodeIds.length > APPLICATION_MAP_DAGRE_NODE_LIMIT) {
    return layoutLargeApplicationMapTopology(topology, direction);
  }
  return calculateDagreApplicationMapLayout(topology, direction);
}

export function calculateApplicationMapLayout(
  graph: ApplicationMapGraph,
  direction: 'horizontal' | 'vertical' = graph.layoutDirection,
): ApplicationMapLayoutResult {
  return calculateApplicationMapTopologyLayout(
    createApplicationMapLayoutTopology(graph),
    direction,
  );
}
