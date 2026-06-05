import dagre from 'dagre';
import type { GatewayEdge, GatewayNode } from '../types';
import {
  DEFAULT_GATEWAY_NODE_HEIGHT,
  DEFAULT_GATEWAY_NODE_WIDTH,
  getNodeContract,
  getNodeOutputs,
} from '../types';

export interface GatewayAutoLayoutPosition {
  x: number;
  y: number;
}

export interface GatewayAutoLayoutResult {
  positions: Map<string, GatewayAutoLayoutPosition>;
}

const GATEWAY_AUTO_LAYOUT_CONFIG = {
  gridSize: 16,
  nodesep: 80,
  ranksep: 160,
  branchLaneGap: 80,
} as const;

function snapToGrid(value: number): number {
  return (
    Math.round(value / GATEWAY_AUTO_LAYOUT_CONFIG.gridSize) * GATEWAY_AUTO_LAYOUT_CONFIG.gridSize
  );
}

function getNodeSize(node: GatewayNode) {
  return {
    width: node.measured?.width ?? node.width ?? DEFAULT_GATEWAY_NODE_WIDTH,
    height: node.measured?.height ?? node.height ?? DEFAULT_GATEWAY_NODE_HEIGHT,
  };
}

function isValidLayoutEdge(edge: GatewayEdge, nodeIds: ReadonlySet<string>): boolean {
  return Boolean(
    edge.source &&
    edge.target &&
    edge.source !== edge.target &&
    nodeIds.has(edge.source) &&
    nodeIds.has(edge.target),
  );
}

function getOutputHandleOrder(node: GatewayNode): Map<string, number> {
  const contract = getNodeContract(node.data.kind);
  return new Map(
    getNodeOutputs(node.data.kind, node.data.config, contract).map((port, index) => [
      port.id,
      index,
    ]),
  );
}

function getOrderedBranchTargetIds(
  branchNode: GatewayNode,
  edges: readonly GatewayEdge[],
  nodeIds: ReadonlySet<string>,
  positions: ReadonlyMap<string, GatewayAutoLayoutPosition>,
): string[] {
  const outputOrder = getOutputHandleOrder(branchNode);
  const seenTargets = new Set<string>();

  return edges
    .map((edge, index) => ({ edge, index }))
    .filter(({ edge }) => edge.source === branchNode.id && isValidLayoutEdge(edge, nodeIds))
    .filter(({ edge }) => Boolean(positions.get(edge.target)))
    .sort((left, right) => {
      const leftOrder = outputOrder.get(left.edge.sourceHandle ?? '') ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = outputOrder.get(right.edge.sourceHandle ?? '') ?? Number.MAX_SAFE_INTEGER;
      if (leftOrder !== rightOrder) {
        return leftOrder - rightOrder;
      }

      const leftPosition = positions.get(left.edge.target);
      const rightPosition = positions.get(right.edge.target);
      if (leftPosition && rightPosition && leftPosition.y !== rightPosition.y) {
        return leftPosition.y - rightPosition.y;
      }
      return left.index - right.index;
    })
    .flatMap(({ edge }) => {
      if (seenTargets.has(edge.target)) {
        return [];
      }
      seenTargets.add(edge.target);
      return [edge.target];
    });
}

function stabilizeBranchTargetOrder(
  nodes: readonly GatewayNode[],
  edges: readonly GatewayEdge[],
  positions: Map<string, GatewayAutoLayoutPosition>,
): void {
  const nodeIds = new Set(nodes.map((node) => node.id));
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const branchNodes = nodes
    .filter((node) => node.data.kind === 'branch' && positions.has(node.id))
    .sort((left, right) => {
      const leftPosition = positions.get(left.id)!;
      const rightPosition = positions.get(right.id)!;
      return leftPosition.x - rightPosition.x || leftPosition.y - rightPosition.y;
    });

  branchNodes.forEach((branchNode) => {
    const targetIds = getOrderedBranchTargetIds(branchNode, edges, nodeIds, positions);
    if (targetIds.length < 2) {
      return;
    }

    const laneNodes = targetIds
      .map((targetId) => {
        const node = nodeById.get(targetId);
        const position = positions.get(targetId);
        if (!node || !position) {
          return undefined;
        }
        return {
          id: targetId,
          position,
          size: getNodeSize(node),
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

    const totalHeight =
      laneNodes.reduce((sum, entry) => sum + entry.size.height, 0) +
      (laneNodes.length - 1) * GATEWAY_AUTO_LAYOUT_CONFIG.branchLaneGap;
    const centerY =
      laneNodes.reduce((sum, entry) => sum + entry.position.y + entry.size.height / 2, 0) /
      laneNodes.length;

    let nextY = centerY - totalHeight / 2;
    laneNodes.forEach((entry) => {
      positions.set(entry.id, {
        ...entry.position,
        y: snapToGrid(nextY),
      });
      nextY += entry.size.height + GATEWAY_AUTO_LAYOUT_CONFIG.branchLaneGap;
    });
  });
}

export function buildGatewayAutoLayout(
  nodes: readonly GatewayNode[],
  edges: readonly GatewayEdge[],
): GatewayAutoLayoutResult {
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: 'LR',
    ranker: 'network-simplex',
    acyclicer: 'greedy',
    nodesep: GATEWAY_AUTO_LAYOUT_CONFIG.nodesep,
    ranksep: GATEWAY_AUTO_LAYOUT_CONFIG.ranksep,
  });

  const nodeIds = new Set(nodes.map((node) => node.id));
  nodes.forEach((node) => {
    graph.setNode(node.id, getNodeSize(node));
  });
  edges.forEach((edge) => {
    if (isValidLayoutEdge(edge, nodeIds)) {
      graph.setEdge(edge.source, edge.target);
    }
  });

  dagre.layout(graph);

  const positions = new Map<string, GatewayAutoLayoutPosition>();
  nodes.forEach((node) => {
    const layoutNode = graph.node(node.id);
    const size = getNodeSize(node);
    if (!layoutNode) {
      return;
    }
    positions.set(node.id, {
      x: snapToGrid(layoutNode.x - size.width / 2),
      y: snapToGrid(layoutNode.y - size.height / 2),
    });
  });

  stabilizeBranchTargetOrder(nodes, edges, positions);

  return { positions };
}
