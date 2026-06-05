import dagre from 'dagre';
import type { GatewayEdge, GatewayNode } from '../types';
import {
  DEFAULT_GATEWAY_NODE_HEIGHT,
  DEFAULT_GATEWAY_NODE_WIDTH,
  getNodeContract,
  getNodeOutputs,
} from '../types';

export type GatewayAutoLayoutDirection = 'horizontal' | 'vertical';

export interface GatewayAutoLayoutPosition {
  x: number;
  y: number;
}

export interface GatewayAutoLayoutOptions {
  direction?: GatewayAutoLayoutDirection;
  viewportSize?: { width: number; height: number } | undefined;
}

export interface GatewayAutoLayoutResult {
  positions: Map<string, GatewayAutoLayoutPosition>;
}

interface GatewayNodeSize {
  width: number;
  height: number;
}

interface LayoutEntry {
  id: string;
  node: GatewayNode;
  rankCenter: number;
  position: GatewayAutoLayoutPosition;
  size: GatewayNodeSize;
}

interface RankGroup {
  entries: LayoutEntry[];
  rankCenter: number;
}

interface RankGroupBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

const GATEWAY_AUTO_LAYOUT_CONFIG = {
  gridSize: 16,
  nodesep: 80,
  ranksep: 160,
  branchLaneGap: 80,
  horizontalWrapMinimum: 1600,
  verticalWrapMinimum: 1000,
  wrapViewportRatio: 1.5,
} as const;

function snapToGrid(value: number): number {
  return (
    Math.round(value / GATEWAY_AUTO_LAYOUT_CONFIG.gridSize) * GATEWAY_AUTO_LAYOUT_CONFIG.gridSize
  );
}

function getNodeSize(node: GatewayNode): GatewayNodeSize {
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
  direction: GatewayAutoLayoutDirection,
): string[] {
  const outputOrder = getOutputHandleOrder(branchNode);
  const seenTargets = new Set<string>();
  const crossAxis = direction === 'horizontal' ? 'y' : 'x';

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
      if (leftPosition && rightPosition && leftPosition[crossAxis] !== rightPosition[crossAxis]) {
        return leftPosition[crossAxis] - rightPosition[crossAxis];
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
  direction: GatewayAutoLayoutDirection,
): void {
  const nodeIds = new Set(nodes.map((node) => node.id));
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const branchNodes = nodes
    .filter((node) => node.data.kind === 'branch' && positions.has(node.id))
    .sort((left, right) => {
      const leftPosition = positions.get(left.id)!;
      const rightPosition = positions.get(right.id)!;
      if (direction === 'horizontal') {
        return leftPosition.x - rightPosition.x || leftPosition.y - rightPosition.y;
      }
      return leftPosition.y - rightPosition.y || leftPosition.x - rightPosition.x;
    });

  branchNodes.forEach((branchNode) => {
    const targetIds = getOrderedBranchTargetIds(branchNode, edges, nodeIds, positions, direction);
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

    if (direction === 'horizontal') {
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
      return;
    }

    const totalWidth =
      laneNodes.reduce((sum, entry) => sum + entry.size.width, 0) +
      (laneNodes.length - 1) * GATEWAY_AUTO_LAYOUT_CONFIG.branchLaneGap;
    const centerX =
      laneNodes.reduce((sum, entry) => sum + entry.position.x + entry.size.width / 2, 0) /
      laneNodes.length;

    let nextX = centerX - totalWidth / 2;
    laneNodes.forEach((entry) => {
      positions.set(entry.id, {
        ...entry.position,
        x: snapToGrid(nextX),
      });
      nextX += entry.size.width + GATEWAY_AUTO_LAYOUT_CONFIG.branchLaneGap;
    });
  });
}

function getWrapLimit(
  direction: GatewayAutoLayoutDirection,
  viewportSize: GatewayAutoLayoutOptions['viewportSize'],
): number | undefined {
  if (!viewportSize || viewportSize.width <= 0 || viewportSize.height <= 0) {
    return undefined;
  }
  if (direction === 'horizontal') {
    return Math.max(
      GATEWAY_AUTO_LAYOUT_CONFIG.horizontalWrapMinimum,
      viewportSize.width * GATEWAY_AUTO_LAYOUT_CONFIG.wrapViewportRatio,
    );
  }
  return Math.max(
    GATEWAY_AUTO_LAYOUT_CONFIG.verticalWrapMinimum,
    viewportSize.height * GATEWAY_AUTO_LAYOUT_CONFIG.wrapViewportRatio,
  );
}

function getEntryCrossPosition(entry: LayoutEntry, direction: GatewayAutoLayoutDirection): number {
  return direction === 'horizontal' ? entry.position.y : entry.position.x;
}

function groupEntriesByRank(
  entries: readonly LayoutEntry[],
  direction: GatewayAutoLayoutDirection,
): RankGroup[] {
  const tolerance = GATEWAY_AUTO_LAYOUT_CONFIG.gridSize;
  const sortedEntries = [...entries].sort(
    (left, right) =>
      left.rankCenter - right.rankCenter ||
      getEntryCrossPosition(left, direction) - getEntryCrossPosition(right, direction),
  );
  const groups: RankGroup[] = [];

  sortedEntries.forEach((entry) => {
    const currentGroup = groups[groups.length - 1];
    if (!currentGroup || Math.abs(entry.rankCenter - currentGroup.rankCenter) > tolerance) {
      groups.push({
        entries: [entry],
        rankCenter: entry.rankCenter,
      });
      return;
    }
    currentGroup.entries.push(entry);
  });

  return groups;
}

function getRankGroupBounds(group: RankGroup): RankGroupBounds {
  const bounds = group.entries.reduce(
    (current, entry) => ({
      left: Math.min(current.left, entry.position.x),
      top: Math.min(current.top, entry.position.y),
      right: Math.max(current.right, entry.position.x + entry.size.width),
      bottom: Math.max(current.bottom, entry.position.y + entry.size.height),
    }),
    {
      left: Number.POSITIVE_INFINITY,
      top: Number.POSITIVE_INFINITY,
      right: Number.NEGATIVE_INFINITY,
      bottom: Number.NEGATIVE_INFINITY,
    },
  );

  return {
    ...bounds,
    width: Math.max(bounds.right - bounds.left, 1),
    height: Math.max(bounds.bottom - bounds.top, 1),
  };
}

function shiftRankGroup(
  group: RankGroup,
  positions: Map<string, GatewayAutoLayoutPosition>,
  offset: { x: number; y: number },
): void {
  group.entries.forEach((entry) => {
    positions.set(entry.id, {
      x: snapToGrid(entry.position.x + offset.x),
      y: snapToGrid(entry.position.y + offset.y),
    });
  });
}

function wrapRankGroups(
  entries: readonly LayoutEntry[],
  positions: Map<string, GatewayAutoLayoutPosition>,
  direction: GatewayAutoLayoutDirection,
  wrapLimit: number | undefined,
): void {
  if (!wrapLimit || entries.length === 0) {
    return;
  }

  const groups = groupEntriesByRank(entries, direction);
  if (groups.length < 2) {
    return;
  }

  if (direction === 'horizontal') {
    let cursorX = 0;
    let rowTop = 0;
    let rowHeight = 0;
    let hasRowEntries = false;

    groups.forEach((group) => {
      const bounds = getRankGroupBounds(group);
      if (hasRowEntries && cursorX + bounds.width > wrapLimit) {
        cursorX = 0;
        rowTop += rowHeight + GATEWAY_AUTO_LAYOUT_CONFIG.ranksep;
        rowHeight = 0;
        hasRowEntries = false;
      }

      shiftRankGroup(group, positions, {
        x: cursorX - bounds.left,
        y: rowTop - bounds.top,
      });
      cursorX += bounds.width + GATEWAY_AUTO_LAYOUT_CONFIG.ranksep;
      rowHeight = Math.max(rowHeight, bounds.height);
      hasRowEntries = true;
    });
    return;
  }

  let cursorY = 0;
  let columnLeft = 0;
  let columnWidth = 0;
  let hasColumnEntries = false;

  groups.forEach((group) => {
    const bounds = getRankGroupBounds(group);
    if (hasColumnEntries && cursorY + bounds.height > wrapLimit) {
      cursorY = 0;
      columnLeft += columnWidth + GATEWAY_AUTO_LAYOUT_CONFIG.ranksep;
      columnWidth = 0;
      hasColumnEntries = false;
    }

    shiftRankGroup(group, positions, {
      x: columnLeft - bounds.left,
      y: cursorY - bounds.top,
    });
    cursorY += bounds.height + GATEWAY_AUTO_LAYOUT_CONFIG.ranksep;
    columnWidth = Math.max(columnWidth, bounds.width);
    hasColumnEntries = true;
  });
}

export function buildGatewayAutoLayout(
  nodes: readonly GatewayNode[],
  edges: readonly GatewayEdge[],
  options: GatewayAutoLayoutOptions = {},
): GatewayAutoLayoutResult {
  const direction = options.direction ?? 'horizontal';
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: direction === 'horizontal' ? 'LR' : 'TB',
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
  const entries: LayoutEntry[] = [];
  nodes.forEach((node) => {
    const layoutNode = graph.node(node.id) as { x?: number; y?: number } | undefined;
    const size = getNodeSize(node);
    if (typeof layoutNode?.x !== 'number' || typeof layoutNode.y !== 'number') {
      return;
    }

    const position = {
      x: snapToGrid(layoutNode.x - size.width / 2),
      y: snapToGrid(layoutNode.y - size.height / 2),
    };
    positions.set(node.id, position);
    entries.push({
      id: node.id,
      node,
      rankCenter: direction === 'horizontal' ? layoutNode.x : layoutNode.y,
      position,
      size,
    });
  });

  stabilizeBranchTargetOrder(nodes, edges, positions, direction);

  const wrappedEntries = entries.map((entry) => ({
    ...entry,
    position: positions.get(entry.id) ?? entry.position,
  }));
  wrapRankGroups(
    wrappedEntries,
    positions,
    direction,
    getWrapLimit(direction, options.viewportSize),
  );

  return { positions };
}
