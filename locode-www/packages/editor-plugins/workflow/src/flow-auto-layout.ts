import ELK from 'elkjs/lib/elk.bundled.js';
import type { ElkExtendedEdge, ElkNode, ElkPort } from 'elkjs/lib/elk-api';
import {
  FLOW_NODE_TYPES,
  type FlowCanvasEdge,
  type FlowCanvasNode,
  type FlowEdgeWaypoint,
  type FlowNodePort,
  type FlowNodePortKind,
  type FlowNodePortSide,
  type FlowNodeType,
  type FlowStage,
  type FlowStageLayoutDirection,
} from './types';
import { buildFlowBranchRouteHandleId } from './flow-branch-routes';
import { resolveFlowGroupExitId } from './flow-groups';
import {
  FLOW_STAGE_INNER_PADDING,
  applyFlowDesignLayout,
  getFlowStageCode,
  getStageLaneHeight,
  getStageLaneWidth,
  getStageLaneX,
  getStageLaneY,
  normalizeFlowStageLayouts,
} from './flow-stage-layout';

const FLOW_NODE_TYPE_SET = new Set<string>(FLOW_NODE_TYPES);
const DEFAULT_NODE_WIDTH = 136;
const DEFAULT_NODE_HEIGHT = 58;
const DEFAULT_GROUP_WIDTH = 360;
const DEFAULT_GROUP_HEIGHT = 220;
const DEFAULT_STAGE_SIZE = 260;
const DEFAULT_LAYOUT_ORIGIN = 120;
const ELK_SPACING = 96;
const ELK_LAYER_SPACING = 128;
const ELK_PORT_SIZE = 6;
const BRANCH_ROUTE_SPACING = 240;
const EDGE_ROUTE_SPACING = 24;
const EDGE_NODE_CLEARANCE = 40;
const SAME_AXIS_TOLERANCE = 24;
const SAME_LAYER_NODE_GAP = 80;
const PORT_OFFSET_MIN = 0.16;
const PORT_OFFSET_MAX = 0.84;

interface LayoutEndpoint {
  id: string;
  handle?: string | null | undefined;
}

interface AutoLayoutResult {
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  stages: FlowStage[];
}

interface WorkflowLayoutAnalysis {
  incomingCountByNodeId: Map<string, number>;
  incomingEdgesByNodeId: Map<string, FlowCanvasEdge[]>;
  outgoingEdgesByNodeId: Map<string, FlowCanvasEdge[]>;
  spineNodeIds: Set<string>;
}

interface BranchRouteLayout {
  edge: FlowCanvasEdge;
  nodeIds: Set<string>;
  joinNodeId: string | undefined;
}

interface NodeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function isRealFlowNodeType(type: unknown): type is FlowNodeType {
  return typeof type === 'string' && FLOW_NODE_TYPE_SET.has(type);
}

function readNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function getNodeWidth(node: FlowCanvasNode): number {
  return node.data.nodeType === 'group'
    ? readNumber(node.data.properties.width, DEFAULT_GROUP_WIDTH)
    : DEFAULT_NODE_WIDTH;
}

function getNodeHeight(node: FlowCanvasNode): number {
  return node.data.nodeType === 'group'
    ? readNumber(node.data.properties.height, DEFAULT_GROUP_HEIGHT)
    : DEFAULT_NODE_HEIGHT;
}

function getNodeRect(node: FlowCanvasNode): NodeRect {
  return {
    x: node.position.x,
    y: node.position.y,
    width: getNodeWidth(node),
    height: getNodeHeight(node),
  };
}

function getStageOrder(stage: FlowStage, index: number): number {
  return readNumber(stage.laneOrder ?? stage.stageOrder, index + 1);
}

function getSortedStages(stages: FlowStage[]): Array<{ stage: FlowStage; index: number }> {
  return stages
    .map((stage, index) => ({ stage, index }))
    .sort(
      (left, right) =>
        getStageOrder(left.stage, left.index) - getStageOrder(right.stage, right.index) ||
        left.index - right.index,
    );
}

function getStageCodeFromNode(node: FlowCanvasNode): string {
  const value = node.data.properties.stageCode;
  return typeof value === 'string' ? value.trim() : '';
}

function resolveGroupExitNodeId(group: FlowCanvasNode, handle: string | null | undefined): string {
  const exits = Array.isArray(group.data.properties.exits) ? group.data.properties.exits : [];
  const exitId = resolveFlowGroupExitId(handle);
  const matchedExit = exits.find(
    (exit): exit is { id: string; nodeId?: string } =>
      Boolean(exit) &&
      typeof exit === 'object' &&
      typeof exit.id === 'string' &&
      exit.id === exitId,
  );
  const fallbackExit = exits.find(
    (exit): exit is { nodeId?: string } => Boolean(exit) && typeof exit === 'object',
  );
  const nodeId = matchedExit?.nodeId ?? fallbackExit?.nodeId;
  return typeof nodeId === 'string' ? nodeId : '';
}

function resolveLayoutEndpoint(
  endpoint: LayoutEndpoint,
  nodeById: Map<string, FlowCanvasNode>,
  endpointKind: 'source' | 'target',
): string {
  const node = nodeById.get(endpoint.id);
  if (!node) {
    return '';
  }
  if (isRealFlowNodeType(node.data.nodeType)) {
    return endpoint.id;
  }
  if (node.data.nodeType !== 'group') {
    return '';
  }
  if (endpointKind === 'target') {
    const entryNodeId = node.data.properties.entryNodeId;
    return typeof entryNodeId === 'string' ? entryNodeId : '';
  }
  return resolveGroupExitNodeId(node, endpoint.handle);
}

function getPortSideForElk(side: FlowNodePortSide): string {
  switch (side) {
    case 'top':
      return 'NORTH';
    case 'right':
      return 'EAST';
    case 'bottom':
      return 'SOUTH';
    case 'left':
      return 'WEST';
    default:
      return 'SOUTH';
  }
}

function getElkPortPosition(
  port: FlowNodePort,
  width: number,
  height: number,
): Pick<ElkPort, 'x' | 'y' | 'width' | 'height'> {
  const offset = Math.max(PORT_OFFSET_MIN, Math.min(PORT_OFFSET_MAX, port.offset));
  if (port.side === 'left') {
    return {
      x: -ELK_PORT_SIZE / 2,
      y: height * offset - ELK_PORT_SIZE / 2,
      width: ELK_PORT_SIZE,
      height: ELK_PORT_SIZE,
    };
  }
  if (port.side === 'right') {
    return {
      x: width - ELK_PORT_SIZE / 2,
      y: height * offset - ELK_PORT_SIZE / 2,
      width: ELK_PORT_SIZE,
      height: ELK_PORT_SIZE,
    };
  }
  if (port.side === 'top') {
    return {
      x: width * offset - ELK_PORT_SIZE / 2,
      y: -ELK_PORT_SIZE / 2,
      width: ELK_PORT_SIZE,
      height: ELK_PORT_SIZE,
    };
  }
  return {
    x: width * offset - ELK_PORT_SIZE / 2,
    y: height - ELK_PORT_SIZE / 2,
    width: ELK_PORT_SIZE,
    height: ELK_PORT_SIZE,
  };
}

function buildElkPorts(node: FlowCanvasNode): ElkPort[] | undefined {
  if (!node.data.ports?.length) {
    return undefined;
  }
  const width = getNodeWidth(node);
  const height = getNodeHeight(node);
  return node.data.ports.map((port, index) => ({
    id: port.id,
    ...getElkPortPosition(port, width, height),
    layoutOptions: {
      'elk.port.side': getPortSideForElk(port.side),
      'elk.port.index': String(index),
    },
  }));
}

function getNodePortIds(node: FlowCanvasNode | undefined): Set<string> {
  return new Set(node?.data.ports?.map((port) => port.id) ?? []);
}

function buildElkGraph(
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
  direction: FlowStageLayoutDirection,
) {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const children: ElkNode[] = nodes
    .filter((node) => isRealFlowNodeType(node.data.nodeType))
    .map((node) => {
      const ports = buildElkPorts(node);
      return {
        id: node.id,
        width: DEFAULT_NODE_WIDTH,
        height: DEFAULT_NODE_HEIGHT,
        ...(ports?.length
          ? {
              ports,
              layoutOptions: {
                'elk.portConstraints': 'FIXED_POS',
                'elk.layered.portSortingStrategy': 'INPUT_ORDER',
              },
            }
          : {}),
      };
    });
  const childIds = new Set(children.map((node) => node.id));
  const portIdsByNodeId = new Map(nodes.map((node) => [node.id, getNodePortIds(node)] as const));
  const elkEdges: ElkExtendedEdge[] = edges
    .map((edge) => {
      const source = resolveLayoutEndpoint(
        { id: edge.source, handle: edge.sourceHandle },
        nodeById,
        'source',
      );
      const target = resolveLayoutEndpoint(
        { id: edge.target, handle: edge.targetHandle },
        nodeById,
        'target',
      );
      if (
        !source ||
        !target ||
        !childIds.has(source) ||
        !childIds.has(target) ||
        source === target
      ) {
        return null;
      }
      const sourcePort =
        source === edge.source &&
        edge.sourceHandle &&
        portIdsByNodeId.get(source)?.has(edge.sourceHandle)
          ? edge.sourceHandle
          : undefined;
      const targetPort =
        target === edge.target &&
        edge.targetHandle &&
        portIdsByNodeId.get(target)?.has(edge.targetHandle)
          ? edge.targetHandle
          : undefined;
      return {
        id: edge.id,
        sources: [sourcePort ?? source],
        targets: [targetPort ?? target],
      } satisfies ElkExtendedEdge;
    })
    .filter((edge): edge is ElkExtendedEdge => Boolean(edge));

  return {
    id: 'workflow-auto-layout',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction === 'horizontal' ? 'RIGHT' : 'DOWN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.spacing.nodeNodeBetweenLayers': String(ELK_LAYER_SPACING),
      'elk.spacing.nodeNode': String(ELK_SPACING),
      'elk.layered.cycleBreaking.strategy': 'GREEDY',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
    },
    children,
    edges: elkEdges,
  } satisfies ElkNode;
}

function normalizeLayoutedNodePositions(
  nodes: FlowCanvasNode[],
  elkGraph: ElkNode,
): FlowCanvasNode[] {
  const layoutById = new Map(
    (elkGraph.children ?? []).map((node) => [
      node.id,
      {
        x: Math.round((node.x ?? 0) + DEFAULT_LAYOUT_ORIGIN),
        y: Math.round((node.y ?? 0) + DEFAULT_LAYOUT_ORIGIN),
      },
    ]),
  );
  return nodes.map((node) => {
    const position = layoutById.get(node.id);
    if (!position || !isRealFlowNodeType(node.data.nodeType)) {
      return node;
    }
    return { ...node, position };
  });
}

function shiftNodeOnCrossAxis(
  node: FlowCanvasNode,
  direction: FlowStageLayoutDirection,
  delta: number,
): FlowCanvasNode {
  if (Math.abs(delta) < 1) {
    return node;
  }
  return {
    ...node,
    position:
      direction === 'horizontal'
        ? { x: node.position.x, y: node.position.y + delta }
        : { x: node.position.x + delta, y: node.position.y },
  };
}

function isWorkflowSpineNodeByType(node: FlowCanvasNode): boolean {
  return (
    node.data.nodeType === 'start' ||
    node.data.nodeType === 'end' ||
    node.data.nodeType === 'branch' ||
    node.data.nodeType === 'converge'
  );
}

function buildWorkflowLayoutAnalysis(
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
): WorkflowLayoutAnalysis {
  const incomingCountByNodeId = new Map<string, number>();
  const incomingEdgesByNodeId = new Map<string, FlowCanvasEdge[]>();
  const outgoingEdgesByNodeId = new Map<string, FlowCanvasEdge[]>();
  for (const edge of edges) {
    incomingCountByNodeId.set(edge.target, (incomingCountByNodeId.get(edge.target) ?? 0) + 1);
    const incomingEdges = incomingEdgesByNodeId.get(edge.target) ?? [];
    incomingEdges.push(edge);
    incomingEdgesByNodeId.set(edge.target, incomingEdges);
    const outgoingEdges = outgoingEdgesByNodeId.get(edge.source) ?? [];
    outgoingEdges.push(edge);
    outgoingEdgesByNodeId.set(edge.source, outgoingEdges);
  }

  const spineNodeIds = new Set<string>();
  for (const node of nodes) {
    if (!isRealFlowNodeType(node.data.nodeType)) {
      continue;
    }
    if (isWorkflowSpineNodeByType(node) || (incomingCountByNodeId.get(node.id) ?? 0) > 1) {
      spineNodeIds.add(node.id);
    }
  }

  return {
    incomingCountByNodeId,
    incomingEdgesByNodeId,
    outgoingEdgesByNodeId,
    spineNodeIds,
  };
}

function shiftNodeOnAxis(
  node: FlowCanvasNode,
  direction: FlowStageLayoutDirection,
  delta: number,
): FlowCanvasNode {
  if (delta === 0) {
    return node;
  }
  return {
    ...node,
    position:
      direction === 'horizontal'
        ? { x: node.position.x + delta, y: node.position.y }
        : { x: node.position.x, y: node.position.y + delta },
  };
}

function getNodeCrossRange(
  node: FlowCanvasNode,
  direction: FlowStageLayoutDirection,
): { min: number; max: number } {
  const rect = getNodeRect(node);
  return direction === 'horizontal'
    ? { min: rect.y, max: rect.y + rect.height }
    : { min: rect.x, max: rect.x + rect.width };
}

function getNodeCrossCenter(node: FlowCanvasNode, direction: FlowStageLayoutDirection): number {
  const range = getNodeCrossRange(node, direction);
  return (range.min + range.max) / 2;
}

function getNodeCrossSize(node: FlowCanvasNode, direction: FlowStageLayoutDirection): number {
  const rect = getNodeRect(node);
  return direction === 'horizontal' ? rect.height : rect.width;
}

function getNodeAxisCenter(node: FlowCanvasNode, direction: FlowStageLayoutDirection): number {
  const rect = getNodeRect(node);
  return direction === 'horizontal' ? rect.x + rect.width / 2 : rect.y + rect.height / 2;
}

function getMinimumSameLayerCrossDistance(
  leftNode: FlowCanvasNode,
  rightNode: FlowCanvasNode,
  direction: FlowStageLayoutDirection,
): number {
  return (
    getNodeCrossSize(leftNode, direction) / 2 +
    getNodeCrossSize(rightNode, direction) / 2 +
    SAME_LAYER_NODE_GAP
  );
}

function alignWorkflowSpineNodes(
  nodes: FlowCanvasNode[],
  direction: FlowStageLayoutDirection,
  analysis: WorkflowLayoutAnalysis,
): FlowCanvasNode[] {
  const spineNodes = nodes.filter(
    (node) => isRealFlowNodeType(node.data.nodeType) && analysis.spineNodeIds.has(node.id),
  );
  if (spineNodes.length <= 1) {
    return nodes;
  }
  const centerAxis = Math.round(
    spineNodes.reduce((sum, node) => sum + getNodeCrossCenter(node, direction), 0) /
      spineNodes.length,
  );
  return nodes.map((node) => {
    if (!isRealFlowNodeType(node.data.nodeType) || !analysis.spineNodeIds.has(node.id)) {
      return node;
    }
    return shiftNodeOnCrossAxis(node, direction, centerAxis - getNodeCrossCenter(node, direction));
  });
}

function getRouteCrossCenter(
  nodeIds: Set<string>,
  nodeById: Map<string, FlowCanvasNode>,
  direction: FlowStageLayoutDirection,
): number | null {
  const ranges = [...nodeIds]
    .map((nodeId) => nodeById.get(nodeId))
    .filter((node): node is FlowCanvasNode => Boolean(node))
    .map((node) => getNodeCrossRange(node, direction));
  if (ranges.length === 0) {
    return null;
  }
  return (
    (Math.min(...ranges.map((range) => range.min)) +
      Math.max(...ranges.map((range) => range.max))) /
    2
  );
}

function isBranchRouteStopNode(node: FlowCanvasNode): boolean {
  return node.data.nodeType === 'end' || node.data.nodeType === 'converge';
}

function collectBranchRouteNodes(args: {
  rootNodeId: string;
  nodeById: Map<string, FlowCanvasNode>;
  outgoingEdgesByNodeId: Map<string, FlowCanvasEdge[]>;
  incomingCountByNodeId: Map<string, number>;
  routeStageCode: string;
}): Set<string> {
  const { rootNodeId, nodeById, outgoingEdgesByNodeId, incomingCountByNodeId, routeStageCode } =
    args;
  const collected = new Set<string>();
  const visited = new Set<string>();
  const queue = [rootNodeId];

  while (queue.length > 0) {
    const nodeId = queue.shift()!;
    if (visited.has(nodeId)) {
      continue;
    }
    visited.add(nodeId);
    const node = nodeById.get(nodeId);
    if (!node || !isRealFlowNodeType(node.data.nodeType)) {
      continue;
    }
    if ((incomingCountByNodeId.get(nodeId) ?? 0) > 1 || isBranchRouteStopNode(node)) {
      continue;
    }
    const nodeStageCode = getStageCodeFromNode(node);
    if (routeStageCode && nodeStageCode && nodeStageCode !== routeStageCode) {
      continue;
    }
    collected.add(nodeId);
    for (const edge of outgoingEdgesByNodeId.get(nodeId) ?? []) {
      queue.push(edge.target);
    }
  }

  return collected;
}

function findBranchRouteJoinNodeId(args: {
  rootNodeId: string;
  nodeById: Map<string, FlowCanvasNode>;
  outgoingEdgesByNodeId: Map<string, FlowCanvasEdge[]>;
  incomingCountByNodeId: Map<string, number>;
  routeStageCode: string;
}): string | undefined {
  const { rootNodeId, nodeById, outgoingEdgesByNodeId, incomingCountByNodeId, routeStageCode } =
    args;
  const visited = new Set<string>();
  const queue = [rootNodeId];

  while (queue.length > 0) {
    const nodeId = queue.shift()!;
    if (visited.has(nodeId)) {
      continue;
    }
    visited.add(nodeId);
    const node = nodeById.get(nodeId);
    if (!node || !isRealFlowNodeType(node.data.nodeType)) {
      continue;
    }
    if ((incomingCountByNodeId.get(nodeId) ?? 0) > 1 || isBranchRouteStopNode(node)) {
      return nodeId;
    }
    const nodeStageCode = getStageCodeFromNode(node);
    if (routeStageCode && nodeStageCode && nodeStageCode !== routeStageCode) {
      continue;
    }
    for (const edge of outgoingEdgesByNodeId.get(nodeId) ?? []) {
      queue.push(edge.target);
    }
  }

  return undefined;
}

function buildBranchRouteLayouts(args: {
  outgoingEdges: FlowCanvasEdge[];
  nodeById: Map<string, FlowCanvasNode>;
  analysis: WorkflowLayoutAnalysis;
}): BranchRouteLayout[] {
  const { outgoingEdges, nodeById, analysis } = args;
  const rawRoutes = outgoingEdges.map((edge) => {
    const targetNode = nodeById.get(edge.target);
    const routeStageCode = targetNode ? getStageCodeFromNode(targetNode) : '';
    return {
      edge,
      joinNodeId: findBranchRouteJoinNodeId({
        rootNodeId: edge.target,
        nodeById,
        outgoingEdgesByNodeId: analysis.outgoingEdgesByNodeId,
        incomingCountByNodeId: analysis.incomingCountByNodeId,
        routeStageCode,
      }),
      nodeIds: collectBranchRouteNodes({
        rootNodeId: edge.target,
        nodeById,
        outgoingEdgesByNodeId: analysis.outgoingEdgesByNodeId,
        incomingCountByNodeId: analysis.incomingCountByNodeId,
        routeStageCode,
      }),
    };
  });
  const routeCountByNodeId = new Map<string, number>();
  for (const route of rawRoutes) {
    for (const nodeId of route.nodeIds) {
      routeCountByNodeId.set(nodeId, (routeCountByNodeId.get(nodeId) ?? 0) + 1);
    }
  }
  return rawRoutes.map((route) => ({
    edge: route.edge,
    joinNodeId: route.joinNodeId,
    nodeIds: new Set(
      [...route.nodeIds].filter((nodeId) => (routeCountByNodeId.get(nodeId) ?? 0) === 1),
    ),
  }));
}

function compressSingleNodeRoutesToJoin(args: {
  routes: BranchRouteLayout[];
  nodeById: Map<string, FlowCanvasNode>;
  direction: FlowStageLayoutDirection;
}): void {
  const { routes, nodeById, direction } = args;
  const directRouteIndexByJoinId = new Map<string, number>();
  routes.forEach((route, index) => {
    if (route.nodeIds.size === 0 && route.joinNodeId) {
      directRouteIndexByJoinId.set(route.joinNodeId, index);
    }
  });
  if (directRouteIndexByJoinId.size === 0) {
    return;
  }

  routes.forEach((route, routeIndex) => {
    if (
      !route.joinNodeId ||
      !directRouteIndexByJoinId.has(route.joinNodeId) ||
      route.nodeIds.size !== 1
    ) {
      return;
    }
    const routeNodeId = [...route.nodeIds][0];
    const initialRouteNode = routeNodeId ? nodeById.get(routeNodeId) : undefined;
    const joinNode = nodeById.get(route.joinNodeId);
    if (!initialRouteNode || !joinNode) {
      return;
    }
    const axisDelta = Math.round(
      getNodeAxisCenter(joinNode, direction) - getNodeAxisCenter(initialRouteNode, direction),
    );
    const axisAlignedRouteNode = shiftNodeOnAxis(initialRouteNode, direction, axisDelta);
    const currentCrossDelta =
      getNodeCrossCenter(axisAlignedRouteNode, direction) - getNodeCrossCenter(joinNode, direction);
    const minimumCrossDistance = getMinimumSameLayerCrossDistance(
      axisAlignedRouteNode,
      joinNode,
      direction,
    );
    if (Math.abs(currentCrossDelta) >= minimumCrossDistance) {
      nodeById.set(axisAlignedRouteNode.id, axisAlignedRouteNode);
      return;
    }
    const directRouteIndex = directRouteIndexByJoinId.get(route.joinNodeId) ?? routeIndex;
    const fallbackDirection = routeIndex <= directRouteIndex ? -1 : 1;
    const crossDirection =
      Math.abs(currentCrossDelta) > 1 ? Math.sign(currentCrossDelta) : fallbackDirection;
    const desiredCrossCenter =
      getNodeCrossCenter(joinNode, direction) + crossDirection * minimumCrossDistance;
    const crossDelta = Math.round(
      desiredCrossCenter - getNodeCrossCenter(axisAlignedRouteNode, direction),
    );
    nodeById.set(
      axisAlignedRouteNode.id,
      shiftNodeOnCrossAxis(axisAlignedRouteNode, direction, crossDelta),
    );
  });
}

function getAxisDelta(
  sourceNode: FlowCanvasNode,
  targetNode: FlowCanvasNode,
  direction: FlowStageLayoutDirection,
): number {
  const sourceCenter = getNodeCenter(sourceNode);
  const targetCenter = getNodeCenter(targetNode);
  return direction === 'horizontal'
    ? targetCenter.x - sourceCenter.x
    : targetCenter.y - sourceCenter.y;
}

function isSameFlowLayer(
  sourceNode: FlowCanvasNode,
  targetNode: FlowCanvasNode,
  direction: FlowStageLayoutDirection,
): boolean {
  return Math.abs(getAxisDelta(sourceNode, targetNode, direction)) <= SAME_AXIS_TOLERANCE;
}

function getDownstreamPortSides(direction: FlowStageLayoutDirection): {
  sourceSide: FlowNodePortSide;
  targetSide: FlowNodePortSide;
} {
  return {
    sourceSide: getMainSourcePortSide(direction),
    targetSide: getMainTargetPortSide(direction),
  };
}

function getUpstreamPortSides(direction: FlowStageLayoutDirection): {
  sourceSide: FlowNodePortSide;
  targetSide: FlowNodePortSide;
} {
  return {
    sourceSide: getMainTargetPortSide(direction),
    targetSide: getMainSourcePortSide(direction),
  };
}

function scorePreferredFlowDirectionPorts(args: {
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  sourceSide: FlowNodePortSide;
  targetSide: FlowNodePortSide;
  direction: FlowStageLayoutDirection;
}): number {
  const { sourceNode, targetNode, sourceSide, targetSide, direction } = args;
  const axisDelta = getAxisDelta(sourceNode, targetNode, direction);
  if (isSameFlowLayer(sourceNode, targetNode, direction)) {
    return 0;
  }
  const preferred =
    axisDelta > 0 ? getDownstreamPortSides(direction) : getUpstreamPortSides(direction);
  let score = 0;
  score += sourceSide === preferred.sourceSide ? -80 : 520;
  score += targetSide === preferred.targetSide ? -80 : 520;
  return score;
}

function balanceBranchRouteSubtrees(
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
  direction: FlowStageLayoutDirection,
  analysis: WorkflowLayoutAnalysis,
): FlowCanvasNode[] {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));

  for (const node of nodes) {
    if (node.data.nodeType !== 'branch') {
      continue;
    }
    const outgoingEdges = analysis.outgoingEdgesByNodeId.get(node.id) ?? [];
    if (outgoingEdges.length <= 1) {
      continue;
    }
    const routes = buildBranchRouteLayouts({
      outgoingEdges,
      nodeById,
      analysis,
    });
    if (routes.length <= 1 || routes.every((route) => route.nodeIds.size === 0)) {
      continue;
    }

    const branchCenter = getNodeCrossCenter(nodeById.get(node.id) ?? node, direction);
    routes.forEach((route, index) => {
      if (route.nodeIds.size === 0) {
        return;
      }
      const routeCenter = getRouteCrossCenter(route.nodeIds, nodeById, direction);
      if (routeCenter === null) {
        return;
      }
      const desiredCenter = branchCenter + (index - (routes.length - 1) / 2) * BRANCH_ROUTE_SPACING;
      const delta = Math.round(desiredCenter - routeCenter);
      for (const nodeId of route.nodeIds) {
        const routeNode = nodeById.get(nodeId);
        if (routeNode) {
          nodeById.set(nodeId, shiftNodeOnCrossAxis(routeNode, direction, delta));
        }
      }
    });
    compressSingleNodeRoutesToJoin({
      routes,
      nodeById,
      direction,
    });
  }

  return nodes.map((node) => nodeById.get(node.id) ?? node);
}

function fitNodesIntoStages(
  nodes: FlowCanvasNode[],
  stages: FlowStage[],
  direction: FlowStageLayoutDirection,
): { nodes: FlowCanvasNode[]; stages: FlowStage[] } {
  if (stages.length === 0) {
    return { nodes, stages };
  }
  const sortedStages = getSortedStages(normalizeFlowStageLayouts(stages, direction));
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const nextStageByCode = new Map<string, FlowStage>();
  let nextAxisStart: number | undefined;

  for (const { stage, index } of sortedStages) {
    const stageCode = getFlowStageCode(stage);
    if (!stageCode) {
      continue;
    }
    const stageNodes = nodes.filter(
      (node) => isRealFlowNodeType(node.data.nodeType) && getStageCodeFromNode(node) === stageCode,
    );
    const laneSize =
      direction === 'horizontal' ? getStageLaneWidth(stage) : getStageLaneHeight(stage);
    const laneStart =
      nextAxisStart ??
      (direction === 'horizontal' ? getStageLaneX(stage, index) : getStageLaneY(stage, index));
    if (stageNodes.length === 0) {
      nextStageByCode.set(stageCode, {
        ...stage,
        ...(direction === 'horizontal'
          ? { laneX: laneStart, laneWidth: laneSize }
          : { laneY: laneStart, laneHeight: laneSize }),
      });
      nextAxisStart = laneStart + laneSize;
      continue;
    }
    const rects = stageNodes.map(getNodeRect);
    const minAxis = Math.min(
      ...rects.map((rect) => (direction === 'horizontal' ? rect.x : rect.y)),
    );
    const maxAxis = Math.max(
      ...rects.map((rect) =>
        direction === 'horizontal' ? rect.x + rect.width : rect.y + rect.height,
      ),
    );
    const requiredLaneSize = Math.max(
      DEFAULT_STAGE_SIZE,
      laneSize,
      Math.ceil(maxAxis - minAxis + FLOW_STAGE_INNER_PADDING * 2),
    );
    const delta = laneStart + FLOW_STAGE_INNER_PADDING - minAxis;
    for (const node of stageNodes) {
      nodeById.set(node.id, shiftNodeOnAxis(node, direction, delta));
    }
    nextStageByCode.set(stageCode, {
      ...stage,
      ...(direction === 'horizontal'
        ? { laneX: laneStart, laneWidth: requiredLaneSize }
        : { laneY: laneStart, laneHeight: requiredLaneSize }),
    });
    nextAxisStart = laneStart + requiredLaneSize;
  }

  return {
    nodes: nodes.map((node) => nodeById.get(node.id) ?? node),
    stages: stages.map((stage) => {
      const stageCode = getFlowStageCode(stage);
      return (stageCode && nextStageByCode.get(stageCode)) || stage;
    }),
  };
}

function getPortId(edge: FlowCanvasEdge, nodeId: string, kind: FlowNodePortKind): string {
  if (kind === 'source') {
    return edge.sourceHandle || (edge.source === nodeId ? `source:${edge.id}` : '');
  }
  return edge.targetHandle || (edge.target === nodeId ? `target:${edge.id}` : '');
}

function getNodePortKey(nodeId: string, portId: string): string {
  return `${nodeId}::${portId}`;
}

function getNodeCenter(node: FlowCanvasNode): { x: number; y: number } {
  return {
    x: node.position.x + getNodeWidth(node) / 2,
    y: node.position.y + getNodeHeight(node) / 2,
  };
}

function getDistributedPortOffset(index: number, count: number): number {
  if (count <= 1) {
    return 0.5;
  }
  if (count === 2) {
    return index === 0 ? 0.3 : 0.7;
  }
  if (count === 3) {
    return [0.22, 0.5, 0.78][index] ?? 0.5;
  }
  return PORT_OFFSET_MIN + ((PORT_OFFSET_MAX - PORT_OFFSET_MIN) * index) / (count - 1);
}

function getMainTargetPortSide(direction: FlowStageLayoutDirection): FlowNodePortSide {
  return direction === 'horizontal' ? 'left' : 'top';
}

function getMainSourcePortSide(direction: FlowStageLayoutDirection): FlowNodePortSide {
  return direction === 'horizontal' ? 'right' : 'bottom';
}

function getOppositePortSide(side: FlowNodePortSide): FlowNodePortSide {
  if (side === 'left') {
    return 'right';
  }
  if (side === 'right') {
    return 'left';
  }
  if (side === 'top') {
    return 'bottom';
  }
  return 'top';
}

function getSemanticAutoPortSide(args: {
  node: FlowCanvasNode;
  peer: FlowCanvasNode | undefined;
  kind: FlowNodePortKind;
  direction: FlowStageLayoutDirection;
  spineNodeIds: Set<string>;
}): FlowNodePortSide {
  const { node, peer, kind, direction, spineNodeIds } = args;
  if (!peer) {
    return kind === 'source' ? getMainSourcePortSide(direction) : getMainTargetPortSide(direction);
  }
  const nodeCenter = getNodeCenter(node);
  const peerCenter = getNodeCenter(peer);
  const deltaX = peerCenter.x - nodeCenter.x;
  const deltaY = peerCenter.y - nodeCenter.y;
  const sameMainLayer =
    direction === 'horizontal'
      ? Math.abs(deltaX) <= SAME_AXIS_TOLERANCE
      : Math.abs(deltaY) <= SAME_AXIS_TOLERANCE;
  if (!sameMainLayer && kind === 'source' && spineNodeIds.has(node.id)) {
    return getMainSourcePortSide(direction);
  }
  if (!sameMainLayer && kind === 'target' && spineNodeIds.has(node.id)) {
    return getMainTargetPortSide(direction);
  }
  if (direction === 'horizontal') {
    if (kind === 'source') {
      return Math.abs(deltaY) > SAME_AXIS_TOLERANCE
        ? deltaY > 0
          ? 'bottom'
          : 'top'
        : deltaX >= 0
          ? 'right'
          : 'left';
    }
    return Math.abs(deltaX) > SAME_AXIS_TOLERANCE
      ? deltaX > 0
        ? 'right'
        : 'left'
      : deltaY > 0
        ? 'bottom'
        : 'top';
  }
  if (kind === 'source') {
    return Math.abs(deltaX) > SAME_AXIS_TOLERANCE
      ? deltaX > 0
        ? 'right'
        : 'left'
      : deltaY >= 0
        ? 'bottom'
        : 'top';
  }
  return Math.abs(deltaY) > SAME_AXIS_TOLERANCE
    ? deltaY > 0
      ? 'bottom'
      : 'top'
    : deltaX > 0
      ? 'right'
      : 'left';
}

function getSidePreferredByPeer(
  node: FlowCanvasNode,
  peer: FlowCanvasNode,
  direction: FlowStageLayoutDirection,
): FlowNodePortSide {
  const nodeCenter = getNodeCenter(node);
  const peerCenter = getNodeCenter(peer);
  const deltaX = peerCenter.x - nodeCenter.x;
  const deltaY = peerCenter.y - nodeCenter.y;
  if (direction === 'vertical') {
    if (Math.abs(deltaX) > SAME_AXIS_TOLERANCE) {
      return deltaX > 0 ? 'right' : 'left';
    }
    return deltaY >= 0 ? 'bottom' : 'top';
  }
  if (Math.abs(deltaY) > SAME_AXIS_TOLERANCE) {
    return deltaY > 0 ? 'bottom' : 'top';
  }
  return deltaX >= 0 ? 'right' : 'left';
}

function getTemporaryPortAnchor(
  node: FlowCanvasNode,
  side: FlowNodePortSide,
  offset = 0.5,
): FlowEdgeWaypoint {
  return getPortAnchor(node, {
    id: '__auto_candidate__',
    kind: 'source',
    side,
    offset,
    mode: 'auto',
  });
}

function getCandidatePathLength(
  sourceNode: FlowCanvasNode,
  targetNode: FlowCanvasNode,
  sourceSide: FlowNodePortSide,
  targetSide: FlowNodePortSide,
): number {
  const sourceAnchor = getTemporaryPortAnchor(sourceNode, sourceSide);
  const targetAnchor = getTemporaryPortAnchor(targetNode, targetSide);
  return Math.abs(sourceAnchor.x - targetAnchor.x) + Math.abs(sourceAnchor.y - targetAnchor.y);
}

function getExpandedNodeRect(node: FlowCanvasNode, padding: number): NodeRect {
  const rect = getNodeRect(node);
  return {
    x: rect.x - padding,
    y: rect.y - padding,
    width: rect.width + padding * 2,
    height: rect.height + padding * 2,
  };
}

function doRangesOverlap(
  firstStart: number,
  firstEnd: number,
  secondStart: number,
  secondEnd: number,
): boolean {
  return Math.max(firstStart, secondStart) <= Math.min(firstEnd, secondEnd);
}

function doesOrthogonalSegmentIntersectRect(
  start: FlowEdgeWaypoint,
  end: FlowEdgeWaypoint,
  rect: NodeRect,
): boolean {
  const minX = Math.min(start.x, end.x);
  const maxX = Math.max(start.x, end.x);
  const minY = Math.min(start.y, end.y);
  const maxY = Math.max(start.y, end.y);
  if (Math.abs(start.x - end.x) <= 0.1) {
    return (
      start.x >= rect.x &&
      start.x <= rect.x + rect.width &&
      doRangesOverlap(minY, maxY, rect.y, rect.y + rect.height)
    );
  }
  if (Math.abs(start.y - end.y) <= 0.1) {
    return (
      start.y >= rect.y &&
      start.y <= rect.y + rect.height &&
      doRangesOverlap(minX, maxX, rect.x, rect.x + rect.width)
    );
  }
  return false;
}

function buildCandidateScoringPoints(
  sourceNode: FlowCanvasNode,
  targetNode: FlowCanvasNode,
  sourceSide: FlowNodePortSide,
  targetSide: FlowNodePortSide,
): FlowEdgeWaypoint[] {
  const sourceAnchor = getTemporaryPortAnchor(sourceNode, sourceSide);
  const targetAnchor = getTemporaryPortAnchor(targetNode, targetSide);
  if (
    Math.abs(sourceAnchor.x - targetAnchor.x) <= 0.1 ||
    Math.abs(sourceAnchor.y - targetAnchor.y) <= 0.1
  ) {
    return [sourceAnchor, targetAnchor];
  }
  if (
    (sourceSide === 'left' || sourceSide === 'right') &&
    (targetSide === 'left' || targetSide === 'right')
  ) {
    const midX = Math.round((sourceAnchor.x + targetAnchor.x) / 2);
    return [
      sourceAnchor,
      { x: midX, y: sourceAnchor.y },
      { x: midX, y: targetAnchor.y },
      targetAnchor,
    ];
  }
  if (
    (sourceSide === 'top' || sourceSide === 'bottom') &&
    (targetSide === 'top' || targetSide === 'bottom')
  ) {
    const midY = Math.round((sourceAnchor.y + targetAnchor.y) / 2);
    return [
      sourceAnchor,
      { x: sourceAnchor.x, y: midY },
      { x: targetAnchor.x, y: midY },
      targetAnchor,
    ];
  }
  return [sourceAnchor, { x: sourceAnchor.x, y: targetAnchor.y }, targetAnchor];
}

function countCandidatePathObstructions(args: {
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  sourceSide: FlowNodePortSide;
  targetSide: FlowNodePortSide;
  nodes: FlowCanvasNode[];
}): number {
  const { sourceNode, targetNode, sourceSide, targetSide, nodes } = args;
  const points = buildCandidateScoringPoints(sourceNode, targetNode, sourceSide, targetSide);
  const blockingRects = nodes
    .filter(
      (node) =>
        node.id !== sourceNode.id &&
        node.id !== targetNode.id &&
        isRealFlowNodeType(node.data.nodeType),
    )
    .map((node) => getExpandedNodeRect(node, EDGE_NODE_CLEARANCE / 2));
  let count = 0;
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    if (!start || !end) {
      continue;
    }
    for (const rect of blockingRects) {
      if (doesOrthogonalSegmentIntersectRect(start, end, rect)) {
        count += 1;
      }
    }
  }
  return count;
}

function isSameLayerOpposingCandidate(args: {
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  sourceSide: FlowNodePortSide;
  targetSide: FlowNodePortSide;
  direction: FlowStageLayoutDirection;
}): boolean {
  const { sourceNode, targetNode, sourceSide, targetSide, direction } = args;
  const sourceCenter = getNodeCenter(sourceNode);
  const targetCenter = getNodeCenter(targetNode);
  return direction === 'vertical'
    ? Math.abs(sourceCenter.y - targetCenter.y) <= SAME_AXIS_TOLERANCE &&
        sourceSide === getSidePreferredByPeer(sourceNode, targetNode, direction) &&
        targetSide === getOppositePortSide(sourceSide)
    : Math.abs(sourceCenter.x - targetCenter.x) <= SAME_AXIS_TOLERANCE &&
        sourceSide === getSidePreferredByPeer(sourceNode, targetNode, direction) &&
        targetSide === getOppositePortSide(sourceSide);
}

function scoreAutoPortPair(args: {
  edge: FlowCanvasEdge;
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  sourceSide: FlowNodePortSide;
  targetSide: FlowNodePortSide;
  direction: FlowStageLayoutDirection;
  spineNodeIds: Set<string>;
  nodes: FlowCanvasNode[];
}): number {
  const { edge, sourceNode, targetNode, sourceSide, targetSide, direction, spineNodeIds, nodes } =
    args;
  let score = getCandidatePathLength(sourceNode, targetNode, sourceSide, targetSide);
  const preferredSourceSide = getSemanticAutoPortSide({
    node: sourceNode,
    peer: targetNode,
    kind: 'source',
    direction,
    spineNodeIds,
  });
  const preferredTargetSide = getSemanticAutoPortSide({
    node: targetNode,
    peer: sourceNode,
    kind: 'target',
    direction,
    spineNodeIds,
  });
  if (sourceSide !== preferredSourceSide) {
    score += 48;
  }
  if (targetSide !== preferredTargetSide) {
    score += 48;
  }
  score += scorePreferredFlowDirectionPorts({
    sourceNode,
    targetNode,
    sourceSide,
    targetSide,
    direction,
  });
  if (
    isSameLayerOpposingCandidate({
      sourceNode,
      targetNode,
      sourceSide,
      targetSide,
      direction,
    })
  ) {
    score -= 160;
  }
  if (sourceSide === getOppositePortSide(targetSide)) {
    score -= 24;
  }
  if (sourceSide === targetSide) {
    score += 96;
  }
  if (sourceNode.data.nodeType === 'branch' && edge.source === sourceNode.id) {
    score += sourceSide === getMainSourcePortSide(direction) ? 0 : 32;
  }
  score +=
    countCandidatePathObstructions({
      sourceNode,
      targetNode,
      sourceSide,
      targetSide,
      nodes,
    }) * 1000;
  return score;
}

function chooseAutoPortPair(args: {
  edge: FlowCanvasEdge;
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  direction: FlowStageLayoutDirection;
  spineNodeIds: Set<string>;
  nodes: FlowCanvasNode[];
  sourceFixedSide?: FlowNodePortSide;
  targetFixedSide?: FlowNodePortSide;
}): { sourceSide: FlowNodePortSide; targetSide: FlowNodePortSide } {
  const {
    edge,
    sourceNode,
    targetNode,
    direction,
    spineNodeIds,
    nodes,
    sourceFixedSide,
    targetFixedSide,
  } = args;
  const sides: FlowNodePortSide[] = ['top', 'right', 'bottom', 'left'];
  let bestPair = {
    sourceSide:
      sourceFixedSide ??
      getSemanticAutoPortSide({
        node: sourceNode,
        peer: targetNode,
        kind: 'source',
        direction,
        spineNodeIds,
      }),
    targetSide:
      targetFixedSide ??
      getSemanticAutoPortSide({
        node: targetNode,
        peer: sourceNode,
        kind: 'target',
        direction,
        spineNodeIds,
      }),
  };
  let bestScore = Number.POSITIVE_INFINITY;
  for (const sourceSide of sourceFixedSide ? [sourceFixedSide] : sides) {
    for (const targetSide of targetFixedSide ? [targetFixedSide] : sides) {
      const score = scoreAutoPortPair({
        edge,
        sourceNode,
        targetNode,
        sourceSide,
        targetSide,
        direction,
        spineNodeIds,
        nodes,
      });
      if (score < bestScore) {
        bestScore = score;
        bestPair = { sourceSide, targetSide };
      }
    }
  }
  return bestPair;
}

function getPortSideSortValue(
  edge: FlowCanvasEdge,
  node: FlowCanvasNode,
  nodeById: Map<string, FlowCanvasNode>,
  kind: FlowNodePortKind,
  side: FlowNodePortSide,
): number {
  const peer = nodeById.get(kind === 'source' ? edge.target : edge.source);
  const peerCenter = peer ? getNodeCenter(peer) : getNodeCenter(node);
  return side === 'top' || side === 'bottom' ? peerCenter.x : peerCenter.y;
}

function assignAutoPorts(
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
  direction: FlowStageLayoutDirection,
): { nodes: FlowCanvasNode[]; edges: FlowCanvasEdge[] } {
  const analysis = buildWorkflowLayoutAnalysis(nodes, edges);
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const nextEdges = edges.map((edge) => {
    const sourceNode = nodeById.get(edge.source);
    const targetNode = nodeById.get(edge.target);
    const nextSourceHandle =
      sourceNode?.data.nodeType === 'branch'
        ? edge.sourceHandle || buildFlowBranchRouteHandleId(edge.id)
        : isRealFlowNodeType(sourceNode?.data.nodeType)
          ? edge.sourceHandle || `source:${edge.id}`
          : edge.sourceHandle;
    const nextTargetHandle = isRealFlowNodeType(targetNode?.data.nodeType)
      ? edge.targetHandle || `target:${edge.id}`
      : edge.targetHandle;
    return {
      ...edge,
      ...(nextSourceHandle ? { sourceHandle: nextSourceHandle } : {}),
      ...(nextTargetHandle ? { targetHandle: nextTargetHandle } : {}),
    } satisfies FlowCanvasEdge;
  });

  const preferredAutoPortSideById = new Map<string, FlowNodePortSide>();
  for (const edge of nextEdges) {
    const sourceNode = nodeById.get(edge.source);
    const targetNode = nodeById.get(edge.target);
    if (
      !sourceNode ||
      !targetNode ||
      !isRealFlowNodeType(sourceNode.data.nodeType) ||
      !isRealFlowNodeType(targetNode.data.nodeType)
    ) {
      continue;
    }
    const sourcePortId = getPortId(edge, edge.source, 'source');
    const targetPortId = getPortId(edge, edge.target, 'target');
    const sourceExistingPort = sourceNode.data.ports?.find((port) => port.id === sourcePortId);
    const targetExistingPort = targetNode.data.ports?.find((port) => port.id === targetPortId);
    const sourceFixedSide =
      sourceExistingPort?.mode === 'manual' ? sourceExistingPort.side : undefined;
    const targetFixedSide =
      targetExistingPort?.mode === 'manual' ? targetExistingPort.side : undefined;
    const autoPortPair = chooseAutoPortPair({
      edge,
      sourceNode,
      targetNode,
      direction,
      spineNodeIds: analysis.spineNodeIds,
      nodes,
      ...(sourceFixedSide ? { sourceFixedSide } : {}),
      ...(targetFixedSide ? { targetFixedSide } : {}),
    });
    const sourceSide =
      sourceExistingPort?.mode === 'manual' ? sourceExistingPort.side : autoPortPair.sourceSide;
    const targetSide =
      targetExistingPort?.mode === 'manual' ? targetExistingPort.side : autoPortPair.targetSide;

    if (sourcePortId && sourceExistingPort?.mode !== 'manual') {
      preferredAutoPortSideById.set(getNodePortKey(edge.source, sourcePortId), sourceSide);
    }
    if (targetPortId && targetExistingPort?.mode !== 'manual') {
      preferredAutoPortSideById.set(getNodePortKey(edge.target, targetPortId), targetSide);
    }
  }

  const nextNodes = nodes.map((node) => {
    if (!isRealFlowNodeType(node.data.nodeType)) {
      return node;
    }
    const existingPorts = new Map((node.data.ports ?? []).map((port) => [port.id, port]));
    const connectedPortEntries: Array<{
      edge: FlowCanvasEdge;
      kind: FlowNodePortKind;
      id: string;
    }> = [];
    for (const edge of nextEdges) {
      if (edge.source === node.id) {
        const id = getPortId(edge, node.id, 'source');
        if (id) {
          connectedPortEntries.push({ edge, kind: 'source', id });
        }
      }
      if (edge.target === node.id) {
        const id = getPortId(edge, node.id, 'target');
        if (id) {
          connectedPortEntries.push({ edge, kind: 'target', id });
        }
      }
    }

    const portById = new Map<string, FlowNodePort>();
    for (const port of node.data.ports ?? []) {
      if (port.mode === 'manual') {
        portById.set(port.id, { ...port });
      }
    }

    for (const entry of connectedPortEntries) {
      const existingPort = existingPorts.get(entry.id);
      if (existingPort?.mode === 'manual') {
        portById.set(entry.id, { ...existingPort });
        continue;
      }
      const peer = nodeById.get(entry.kind === 'source' ? entry.edge.target : entry.edge.source);
      portById.set(entry.id, {
        id: entry.id,
        kind: entry.kind,
        side:
          preferredAutoPortSideById.get(getNodePortKey(node.id, entry.id)) ??
          getSemanticAutoPortSide({
            node,
            peer,
            kind: entry.kind,
            direction,
            spineNodeIds: analysis.spineNodeIds,
          }),
        offset: 0.5,
        mode: 'auto',
      });
    }

    for (const kind of ['source', 'target'] as const) {
      for (const side of ['top', 'right', 'bottom', 'left'] as const) {
        const autoEntries = connectedPortEntries
          .filter((entry) => {
            const port = portById.get(entry.id);
            return port?.kind === kind && port.side === side && port.mode !== 'manual';
          })
          .sort(
            (left, right) =>
              getPortSideSortValue(left.edge, node, nodeById, kind, side) -
              getPortSideSortValue(right.edge, node, nodeById, kind, side),
          );
        autoEntries.forEach((entry, index) => {
          const port = portById.get(entry.id);
          if (!port) {
            return;
          }
          portById.set(entry.id, {
            ...port,
            offset: getDistributedPortOffset(index, autoEntries.length),
          });
        });
      }
    }

    const connectedPortIds = new Set(connectedPortEntries.map((entry) => entry.id));
    const ports = [...portById.values()].filter(
      (port) => connectedPortIds.has(port.id) || port.mode === 'manual',
    );
    return {
      ...node,
      data: {
        ...node.data,
        ports,
      },
    };
  });

  return {
    nodes: nextNodes,
    edges: nextEdges,
  };
}

function getPortAnchor(node: FlowCanvasNode, port: FlowNodePort): FlowEdgeWaypoint {
  const rect = getNodeRect(node);
  const offset = Math.max(PORT_OFFSET_MIN, Math.min(PORT_OFFSET_MAX, port.offset));
  if (port.side === 'left') {
    return {
      x: rect.x,
      y: rect.y + rect.height * offset,
    };
  }
  if (port.side === 'right') {
    return {
      x: rect.x + rect.width,
      y: rect.y + rect.height * offset,
    };
  }
  if (port.side === 'top') {
    return {
      x: rect.x + rect.width * offset,
      y: rect.y,
    };
  }
  return {
    x: rect.x + rect.width * offset,
    y: rect.y + rect.height,
  };
}

function getPortOutsetPoint(anchor: FlowEdgeWaypoint, side: FlowNodePortSide): FlowEdgeWaypoint {
  if (side === 'left') {
    return { x: anchor.x - EDGE_NODE_CLEARANCE, y: anchor.y };
  }
  if (side === 'right') {
    return { x: anchor.x + EDGE_NODE_CLEARANCE, y: anchor.y };
  }
  if (side === 'top') {
    return { x: anchor.x, y: anchor.y - EDGE_NODE_CLEARANCE };
  }
  return { x: anchor.x, y: anchor.y + EDGE_NODE_CLEARANCE };
}

function getIncomingChannelEdges(
  edge: FlowCanvasEdge,
  edges: FlowCanvasEdge[],
  nodeById: Map<string, FlowCanvasNode>,
  direction: FlowStageLayoutDirection,
): FlowCanvasEdge[] {
  return edges
    .filter((candidate) => candidate.target === edge.target)
    .sort((left, right) => {
      const leftSource = nodeById.get(left.source);
      const rightSource = nodeById.get(right.source);
      const leftCenter = leftSource ? getNodeCenter(leftSource) : { x: 0, y: 0 };
      const rightCenter = rightSource ? getNodeCenter(rightSource) : { x: 0, y: 0 };
      return direction === 'horizontal'
        ? leftCenter.y - rightCenter.y
        : leftCenter.x - rightCenter.x;
    });
}

function getOutgoingChannelEdges(
  edge: FlowCanvasEdge,
  edges: FlowCanvasEdge[],
  nodeById: Map<string, FlowCanvasNode>,
  direction: FlowStageLayoutDirection,
): FlowCanvasEdge[] {
  return edges
    .filter((candidate) => candidate.source === edge.source)
    .sort((left, right) => {
      const leftTarget = nodeById.get(left.target);
      const rightTarget = nodeById.get(right.target);
      const leftCenter = leftTarget ? getNodeCenter(leftTarget) : { x: 0, y: 0 };
      const rightCenter = rightTarget ? getNodeCenter(rightTarget) : { x: 0, y: 0 };
      return direction === 'horizontal'
        ? leftCenter.y - rightCenter.y
        : leftCenter.x - rightCenter.x;
    });
}

function getChannelOffset(edge: FlowCanvasEdge, channelEdges: FlowCanvasEdge[]): number {
  if (channelEdges.length <= 1) {
    return 0;
  }
  const index = Math.max(
    0,
    channelEdges.findIndex((candidate) => candidate.id === edge.id),
  );
  return (index - (channelEdges.length - 1) / 2) * EDGE_ROUTE_SPACING;
}

function getIncomingChannelOffset(
  edge: FlowCanvasEdge,
  edges: FlowCanvasEdge[],
  nodeById: Map<string, FlowCanvasNode>,
  direction: FlowStageLayoutDirection,
): number {
  return getChannelOffset(edge, getIncomingChannelEdges(edge, edges, nodeById, direction));
}

function getOutgoingChannelOffset(
  edge: FlowCanvasEdge,
  edges: FlowCanvasEdge[],
  nodeById: Map<string, FlowCanvasNode>,
  direction: FlowStageLayoutDirection,
): number {
  return getChannelOffset(edge, getOutgoingChannelEdges(edge, edges, nodeById, direction));
}

function hasSharedRouteChannel(
  edge: FlowCanvasEdge,
  edges: FlowCanvasEdge[],
  nodeById: Map<string, FlowCanvasNode>,
  direction: FlowStageLayoutDirection,
): boolean {
  return (
    getIncomingChannelEdges(edge, edges, nodeById, direction).length > 1 ||
    getOutgoingChannelEdges(edge, edges, nodeById, direction).length > 1
  );
}

function isBranchOutletEdge(edge: FlowCanvasEdge, nodeById: Map<string, FlowCanvasNode>): boolean {
  return nodeById.get(edge.source)?.data.nodeType === 'branch';
}

function getIncomingSourceOutsets(args: {
  edge: FlowCanvasEdge;
  edges: FlowCanvasEdge[];
  nodeById: Map<string, FlowCanvasNode>;
  direction: FlowStageLayoutDirection;
}): FlowEdgeWaypoint[] {
  const { edge, edges, nodeById, direction } = args;
  return getIncomingChannelEdges(edge, edges, nodeById, direction)
    .map((candidate) => {
      const sourceNode = nodeById.get(candidate.source);
      const sourcePort = sourceNode?.data.ports?.find((port) => port.id === candidate.sourceHandle);
      return sourceNode && sourcePort
        ? getPortOutsetPoint(getPortAnchor(sourceNode, sourcePort), sourcePort.side)
        : undefined;
    })
    .filter((point): point is FlowEdgeWaypoint => Boolean(point));
}

function getBranchOutletLabelPoint(args: {
  edge: FlowCanvasEdge;
  routePoints: FlowEdgeWaypoint[];
  sourceAnchor: FlowEdgeWaypoint;
  edges: FlowCanvasEdge[];
  nodeById: Map<string, FlowCanvasNode>;
  direction: FlowStageLayoutDirection;
}): FlowEdgeWaypoint | undefined {
  const { edge, routePoints, sourceAnchor, edges, nodeById, direction } = args;
  if (!isBranchOutletEdge(edge, nodeById)) {
    return undefined;
  }
  const firstPoint = routePoints[0];
  if (!firstPoint) {
    return undefined;
  }
  const outletEdges = getOutgoingChannelEdges(edge, edges, nodeById, direction);
  const laneOffset = getChannelOffset(edge, outletEdges);
  const midpoint = {
    x: (sourceAnchor.x + firstPoint.x) / 2,
    y: (sourceAnchor.y + firstPoint.y) / 2,
  };
  return direction === 'horizontal'
    ? { x: midpoint.x, y: midpoint.y + laneOffset * 0.5 }
    : { x: midpoint.x + laneOffset * 0.5, y: midpoint.y };
}

function dedupeWaypoints(points: FlowEdgeWaypoint[]): FlowEdgeWaypoint[] {
  return points.filter((point, index) => {
    const previous = points[index - 1];
    return !previous || previous.x !== point.x || previous.y !== point.y;
  });
}

function buildOrthogonalWaypoints(args: {
  edge: FlowCanvasEdge;
  edges: FlowCanvasEdge[];
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  sourcePort: FlowNodePort;
  targetPort: FlowNodePort;
  nodeById: Map<string, FlowCanvasNode>;
  direction: FlowStageLayoutDirection;
}): FlowEdgeWaypoint[] {
  const { edge, edges, sourceNode, targetNode, sourcePort, targetPort, nodeById, direction } = args;
  const sourceAnchor = getPortAnchor(sourceNode, sourcePort);
  const targetAnchor = getPortAnchor(targetNode, targetPort);
  const usesSharedRouteChannel = hasSharedRouteChannel(edge, edges, nodeById, direction);
  const sameLayerSideToSide =
    direction === 'vertical'
      ? Math.abs(sourceAnchor.y - targetAnchor.y) <= SAME_AXIS_TOLERANCE &&
        ((sourcePort.side === 'right' && targetPort.side === 'left') ||
          (sourcePort.side === 'left' && targetPort.side === 'right'))
      : Math.abs(sourceAnchor.x - targetAnchor.x) <= SAME_AXIS_TOLERANCE &&
        ((sourcePort.side === 'bottom' && targetPort.side === 'top') ||
          (sourcePort.side === 'top' && targetPort.side === 'bottom'));
  if (sameLayerSideToSide) {
    return dedupeWaypoints([
      getPortOutsetPoint(sourceAnchor, sourcePort.side),
      getPortOutsetPoint(targetAnchor, targetPort.side),
    ]);
  }
  if (
    direction === 'vertical' &&
    !usesSharedRouteChannel &&
    Math.abs(sourceAnchor.x - targetAnchor.x) <= SAME_AXIS_TOLERANCE &&
    (sourcePort.side === 'bottom' || sourcePort.side === 'top') &&
    (targetPort.side === 'top' || targetPort.side === 'bottom')
  ) {
    return [];
  }
  if (
    direction === 'horizontal' &&
    !usesSharedRouteChannel &&
    Math.abs(sourceAnchor.y - targetAnchor.y) <= SAME_AXIS_TOLERANCE &&
    (sourcePort.side === 'right' || sourcePort.side === 'left') &&
    (targetPort.side === 'left' || targetPort.side === 'right')
  ) {
    return [];
  }
  const sourceOutset = getPortOutsetPoint(sourceAnchor, sourcePort.side);
  const targetOutset = getPortOutsetPoint(targetAnchor, targetPort.side);
  const exitChannelOffset = getOutgoingChannelOffset(edge, edges, nodeById, direction);
  const entryChannelOffset = getIncomingChannelOffset(edge, edges, nodeById, direction);
  const incomingSourceOutsets = getIncomingSourceOutsets({ edge, edges, nodeById, direction });
  if (direction === 'horizontal') {
    const exitChannelX = sourceOutset.x + exitChannelOffset;
    const entryChannelX = targetOutset.x + entryChannelOffset;
    const defaultBridgeX = Math.round((exitChannelX + entryChannelX) / 2);
    const bridgeX =
      incomingSourceOutsets.length > 1 && targetOutset.x > sourceOutset.x
        ? Math.min(
            targetOutset.x - EDGE_NODE_CLEARANCE,
            Math.max(...incomingSourceOutsets.map((point) => point.x)) + EDGE_NODE_CLEARANCE * 2,
          )
        : incomingSourceOutsets.length > 1 && targetOutset.x < sourceOutset.x
          ? Math.max(
              targetOutset.x + EDGE_NODE_CLEARANCE,
              Math.min(...incomingSourceOutsets.map((point) => point.x)) - EDGE_NODE_CLEARANCE * 2,
            )
          : defaultBridgeX;
    return dedupeWaypoints([
      sourceOutset,
      { x: exitChannelX, y: sourceOutset.y },
      { x: bridgeX, y: sourceOutset.y },
      { x: bridgeX, y: targetOutset.y },
      { x: entryChannelX, y: targetOutset.y },
      targetOutset,
    ]);
  }
  const exitChannelY = sourceOutset.y + exitChannelOffset;
  const entryChannelY = targetOutset.y + entryChannelOffset;
  const defaultBridgeY = Math.round((exitChannelY + entryChannelY) / 2);
  const bridgeY =
    incomingSourceOutsets.length > 1 && targetOutset.y > sourceOutset.y
      ? Math.min(
          targetOutset.y - EDGE_NODE_CLEARANCE,
          Math.max(...incomingSourceOutsets.map((point) => point.y)) + EDGE_NODE_CLEARANCE * 2,
        )
      : incomingSourceOutsets.length > 1 && targetOutset.y < sourceOutset.y
        ? Math.max(
            targetOutset.y + EDGE_NODE_CLEARANCE,
            Math.min(...incomingSourceOutsets.map((point) => point.y)) - EDGE_NODE_CLEARANCE * 2,
          )
        : defaultBridgeY;
  return dedupeWaypoints([
    sourceOutset,
    { x: sourceOutset.x, y: exitChannelY },
    { x: sourceOutset.x, y: bridgeY },
    { x: targetOutset.x, y: bridgeY },
    { x: targetOutset.x, y: entryChannelY },
    targetOutset,
  ]);
}

function getStageByNode(
  node: FlowCanvasNode,
  stageByCode: Map<string, FlowStage>,
): FlowStage | undefined {
  const stageCode = getStageCodeFromNode(node);
  return stageCode ? stageByCode.get(stageCode) : undefined;
}

function clampPointToStageSafeAxis(
  point: FlowEdgeWaypoint,
  stage: FlowStage,
  direction: FlowStageLayoutDirection,
): FlowEdgeWaypoint {
  if (direction === 'horizontal') {
    const minX = getStageLaneX(stage, 0) + FLOW_STAGE_INNER_PADDING;
    const maxX = getStageLaneX(stage, 0) + getStageLaneWidth(stage) - FLOW_STAGE_INNER_PADDING;
    return {
      ...point,
      x: Math.max(minX, Math.min(maxX, point.x)),
    };
  }
  const minY = getStageLaneY(stage, 0) + FLOW_STAGE_INNER_PADDING;
  const maxY = getStageLaneY(stage, 0) + getStageLaneHeight(stage) - FLOW_STAGE_INNER_PADDING;
  return {
    ...point,
    y: Math.max(minY, Math.min(maxY, point.y)),
  };
}

function clampSameStageWaypoints(args: {
  waypoints: FlowEdgeWaypoint[];
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  stageByCode: Map<string, FlowStage>;
  direction: FlowStageLayoutDirection;
}): FlowEdgeWaypoint[] {
  const { waypoints, sourceNode, targetNode, stageByCode, direction } = args;
  if (waypoints.length === 0) {
    return waypoints;
  }
  const sourceStage = getStageByNode(sourceNode, stageByCode);
  const targetStage = getStageByNode(targetNode, stageByCode);
  if (
    !sourceStage ||
    !targetStage ||
    getFlowStageCode(sourceStage) !== getFlowStageCode(targetStage)
  ) {
    return waypoints;
  }
  return dedupeWaypoints(
    waypoints.map((point) => clampPointToStageSafeAxis(point, sourceStage, direction)),
  );
}

function assignEdgeWaypoints(
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
  direction: FlowStageLayoutDirection,
  stages: FlowStage[] = [],
): FlowCanvasEdge[] {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const stageByCode = new Map(
    stages
      .map((stage): [string, FlowStage] | undefined => {
        const stageCode = getFlowStageCode(stage);
        return stageCode ? [stageCode, stage] : undefined;
      })
      .filter((entry): entry is [string, FlowStage] => Boolean(entry)),
  );
  return edges.map((edge) => {
    const sourceNode = nodeById.get(edge.source);
    const targetNode = nodeById.get(edge.target);
    const sourcePort = sourceNode?.data.ports?.find((port) => port.id === edge.sourceHandle);
    const targetPort = targetNode?.data.ports?.find((port) => port.id === edge.targetHandle);
    if (!sourceNode || !targetNode || !sourcePort || !targetPort) {
      const restData = { ...(edge.data ?? { properties: {} }) };
      delete restData.waypoints;
      delete restData.labelPoint;
      return {
        ...edge,
        data: restData,
      };
    }
    const sourceAnchor = getPortAnchor(sourceNode, sourcePort);
    const waypoints = clampSameStageWaypoints({
      waypoints: buildOrthogonalWaypoints({
        edge,
        edges,
        sourceNode,
        targetNode,
        sourcePort,
        targetPort,
        nodeById,
        direction,
      }),
      sourceNode,
      targetNode,
      stageByCode,
      direction,
    });
    const labelPoint = getBranchOutletLabelPoint({
      edge,
      routePoints: waypoints,
      sourceAnchor,
      edges,
      nodeById,
      direction,
    });
    const nextData = {
      ...(edge.data ?? { properties: {} }),
      ...(waypoints.length ? { waypoints } : {}),
      ...(labelPoint ? { labelPoint } : {}),
    };
    if (!waypoints.length && 'waypoints' in nextData) {
      delete nextData.waypoints;
    }
    if (!labelPoint && 'labelPoint' in nextData) {
      delete nextData.labelPoint;
    }
    return {
      ...edge,
      data: nextData,
    };
  });
}

export async function applyWorkflowAutoLayout({
  nodes,
  edges,
  stages,
  direction,
}: {
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  stages: FlowStage[];
  direction: FlowStageLayoutDirection;
}): Promise<AutoLayoutResult> {
  const initialPortsLayout = assignAutoPorts(nodes, edges, direction);
  const graph = buildElkGraph(initialPortsLayout.nodes, initialPortsLayout.edges, direction);
  const elk = new ELK();
  const layoutedGraph = await elk.layout(graph);
  const layoutedNodes = normalizeLayoutedNodePositions(initialPortsLayout.nodes, layoutedGraph);
  const layoutAnalysis = buildWorkflowLayoutAnalysis(layoutedNodes, initialPortsLayout.edges);
  const spineAlignedNodes = alignWorkflowSpineNodes(layoutedNodes, direction, layoutAnalysis);
  const balancedNodes = balanceBranchRouteSubtrees(
    spineAlignedNodes,
    initialPortsLayout.edges,
    direction,
    layoutAnalysis,
  );
  const stageLayout = fitNodesIntoStages(balancedNodes, stages, direction);
  const designLayout = applyFlowDesignLayout(stageLayout.nodes, stageLayout.stages, direction);
  const finalPortsLayout = assignAutoPorts(designLayout.nodes, initialPortsLayout.edges, direction);
  const routedEdges = assignEdgeWaypoints(
    finalPortsLayout.nodes,
    finalPortsLayout.edges,
    direction,
    designLayout.stages,
  );
  return {
    nodes: finalPortsLayout.nodes,
    edges: routedEdges,
    stages: designLayout.stages,
  };
}
