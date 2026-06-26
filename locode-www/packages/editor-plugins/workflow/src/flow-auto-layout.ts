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
const DEFAULT_LAYOUT_ORIGIN = 120;
const ELK_SPACING = 96;
const ELK_LAYER_SPACING = 128;
const AUTO_LAYOUT_MAIN_AXIS_ROW_GAP = DEFAULT_NODE_HEIGHT + ELK_LAYER_SPACING;
const ELK_PORT_SIZE = 6;
const BRANCH_ROUTE_SPACING = 240;
const EDGE_ROUTE_SPACING = 24;
const EDGE_NODE_CLEARANCE = 40;
const EDGE_ROUTING_GRID = 8;
const EDGE_ROUTING_MARGIN = 160;
const EDGE_CROSSING_PENALTY = 100000;
const EDGE_OVERLAP_PENALTY = 8000;
const EDGE_BEND_PENALTY = 1200;
const EDGE_REVERSE_FLOW_PENALTY = 3000;
const EDGE_SAME_LAYER_BONUS = 2000;
const EDGE_ROUTE_PAIR_LIMIT = 64;
const EDGE_COMPLETE_PATH_OBSTRUCTION_PENALTY = 250000;
const EDGE_SIBLING_BRIDGE_BAND_PENALTY = 90000;
const EDGE_FALLBACK_ROUTE_PENALTY = 500000;
const SAME_AXIS_TOLERANCE = 24;
const SAME_LAYER_NODE_GAP = 80;
const PORT_MIN_GAP_PX = 16;
const PORT_OFFSET_MIN = 0.16;
const PORT_OFFSET_MAX = 0.84;
const AUTO_LAYOUT_DEBUG_STORAGE_KEY = 'workflow:auto-layout-debug';
const AUTO_LAYOUT_DEBUG_WINDOW_KEY = '__WORKFLOW_AUTO_LAYOUT_DEBUG__';
const AUTO_LAYOUT_LAST_DEBUG_WINDOW_KEY = '__workflowAutoLayoutLastDebug';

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

interface RouteSegment {
  start: FlowEdgeWaypoint;
  end: FlowEdgeWaypoint;
  edgeId: string;
}

interface RoutePortCandidate {
  port: FlowNodePort;
  anchor: FlowEdgeWaypoint;
  outset: FlowEdgeWaypoint;
}

interface RouteAttempt {
  sourcePort: FlowNodePort;
  targetPort: FlowNodePort;
  sourceAnchor: FlowEdgeWaypoint;
  targetAnchor: FlowEdgeWaypoint;
  waypoints: FlowEdgeWaypoint[];
  score: number;
  fallback?: boolean | undefined;
}

type RouteOrientation = 'horizontal' | 'vertical';

type AutoLayoutDebugLevel = 'off' | 'summary' | 'verbose';

interface DebugRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DebugObstacle {
  id: string;
  label: string;
  rect: DebugRect;
}

interface DebugPortPoint {
  port: string;
  side?: FlowNodePortSide | undefined;
  offset?: number | undefined;
  anchor?: string | undefined;
  outset?: string | undefined;
}

interface DebugRouteCandidate {
  index: number;
  selected?: boolean | undefined;
  source: DebugPortPoint;
  target: DebugPortPoint;
  cheapScore: number;
  routeScore?: number | undefined;
  deviationScore?: number | undefined;
  totalScore?: number | undefined;
  result: 'routed' | 'no-route';
  routeKind?: string | undefined;
  routeWaypoints?: string | undefined;
  routeGraph?: Record<string, unknown> | undefined;
  simpleRoutes?: Array<Record<string, unknown>> | undefined;
  failReason?: string | undefined;
  visibleSegments?: Array<Record<string, unknown>> | undefined;
}

interface DebugEdgeDetail {
  edgeId: string;
  relation: string;
  sourceNode: Record<string, unknown>;
  targetNode: Record<string, unknown>;
  existingPorts: {
    source?: string | undefined;
    target?: string | undefined;
  };
  idealPorts: {
    source?: string | undefined;
    target?: string | undefined;
  };
  relativePorts?: {
    source?: string | undefined;
    target?: string | undefined;
  };
  sourceCandidates: DebugPortPoint[];
  targetCandidates: DebugPortPoint[];
  obstacles: DebugObstacle[];
  reservedSegmentsBefore: Array<Record<string, unknown>>;
  centerlineConvex?: Record<string, unknown> | undefined;
  relativeConvex?: Record<string, unknown> | undefined;
  candidates: DebugRouteCandidate[];
  selected?: Record<string, unknown> | undefined;
  fallback?: Record<string, unknown> | undefined;
}

interface AutoLayoutDebugRun {
  runId: string;
  direction: FlowStageLayoutDirection;
  startedAt: string;
  inputNodes: Array<Record<string, unknown>>;
  inputEdges: Array<Record<string, unknown>>;
  designNodes?: Array<Record<string, unknown>> | undefined;
  centerlineEdges?: Array<Record<string, unknown>> | undefined;
  routedNodes?: Array<Record<string, unknown>> | undefined;
  routedEdges?: Array<Record<string, unknown>> | undefined;
  edgeOrder: string[];
  edges: Record<string, DebugEdgeDetail>;
}

interface RouteSearchDebug {
  kind?: 'simple' | 'graph' | undefined;
  failReason?: string | undefined;
  simpleRoutes: Array<Record<string, unknown>>;
  routeGraph?: Record<string, unknown> | undefined;
}

interface RouteSearchResult {
  waypoints: FlowEdgeWaypoint[];
  score: number;
  debug?: RouteSearchDebug | undefined;
}

function getWorkflowAutoLayoutDebugLevel(): AutoLayoutDebugLevel {
  const scope = globalThis as typeof globalThis & {
    [AUTO_LAYOUT_DEBUG_WINDOW_KEY]?: unknown;
    localStorage?: Storage | undefined;
  };
  if (scope[AUTO_LAYOUT_DEBUG_WINDOW_KEY] === 'verbose') {
    return 'verbose';
  }
  if (scope[AUTO_LAYOUT_DEBUG_WINDOW_KEY] === true || scope[AUTO_LAYOUT_DEBUG_WINDOW_KEY] === '1') {
    return 'summary';
  }
  try {
    const storageValue = scope.localStorage?.getItem(AUTO_LAYOUT_DEBUG_STORAGE_KEY);
    if (storageValue === 'verbose') {
      return 'verbose';
    }
    return storageValue === '1' ? 'summary' : 'off';
  } catch {
    return 'off';
  }
}

function isWorkflowAutoLayoutDebugEnabled(): boolean {
  return getWorkflowAutoLayoutDebugLevel() !== 'off';
}

function isWorkflowAutoLayoutVerboseDebugEnabled(): boolean {
  return getWorkflowAutoLayoutDebugLevel() === 'verbose';
}

function debugAutoLayoutTable(label: string, rows: Array<Record<string, unknown>>): void {
  if (!isWorkflowAutoLayoutDebugEnabled()) {
    return;
  }
  console.groupCollapsed(label);
  console.table(rows);
  console.groupEnd();
}

function formatDebugNumber(value: number | undefined): number | undefined {
  return typeof value === 'number' ? Math.round(value * 100) / 100 : undefined;
}

function formatDebugPoint(point: FlowEdgeWaypoint | undefined): string {
  return point ? `${formatDebugNumber(point.x)},${formatDebugNumber(point.y)}` : '';
}

function formatDebugPort(port: FlowNodePort | undefined): string {
  return port
    ? `${port.side}:${formatDebugNumber(port.offset)}${port.mode === 'manual' ? ':manual' : ''}`
    : '';
}

function formatDebugWaypoints(points: FlowEdgeWaypoint[] | undefined): string {
  return (points ?? []).map(formatDebugPoint).join(' -> ');
}

function toDebugRect(rect: NodeRect): DebugRect {
  return {
    x: formatDebugNumber(rect.x) ?? rect.x,
    y: formatDebugNumber(rect.y) ?? rect.y,
    width: formatDebugNumber(rect.width) ?? rect.width,
    height: formatDebugNumber(rect.height) ?? rect.height,
  };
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

function getDebugNodeLabel(node: FlowCanvasNode | undefined): string {
  if (!node) {
    return '';
  }
  const nodeName = node.data.properties.nodeName;
  return typeof nodeName === 'string' && nodeName.trim() ? nodeName : node.data.label || node.id;
}

function findDebugPort(
  node: FlowCanvasNode | undefined,
  handle: string | null | undefined,
): FlowNodePort | undefined {
  return handle ? node?.data.ports?.find((port) => port.id === handle) : undefined;
}

function getDebugEdgeRoutePoints(
  edge: FlowCanvasEdge,
  sourceNode: FlowCanvasNode | undefined,
  targetNode: FlowCanvasNode | undefined,
): FlowEdgeWaypoint[] {
  const sourcePort = findDebugPort(sourceNode, edge.sourceHandle);
  const targetPort = findDebugPort(targetNode, edge.targetHandle);
  if (!sourceNode || !targetNode || !sourcePort || !targetPort) {
    return edge.data?.waypoints ?? [];
  }
  return [
    getPortAnchor(sourceNode, sourcePort),
    ...(edge.data?.waypoints ?? []),
    getPortAnchor(targetNode, targetPort),
  ];
}

function getDebugRouteLength(points: FlowEdgeWaypoint[]): number {
  return points.reduce((sum, point, index) => {
    const previous = points[index - 1];
    return previous ? sum + getSegmentLength(previous, point) : sum;
  }, 0);
}

function buildDebugNodeRows(nodes: FlowCanvasNode[]): Array<Record<string, unknown>> {
  return nodes
    .filter((node) => isRealFlowNodeType(node.data.nodeType))
    .map((node) => {
      const center = getNodeCenter(node);
      return {
        id: node.id,
        label: getDebugNodeLabel(node),
        type: node.data.nodeType,
        x: formatDebugNumber(node.position.x),
        y: formatDebugNumber(node.position.y),
        center: formatDebugPoint(center),
        stageCode: getStageCodeFromNode(node),
        ports: (node.data.ports ?? []).map(formatDebugPort).join(', '),
      };
    });
}

function buildDebugEdgeRows(
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
  direction: FlowStageLayoutDirection,
): Array<Record<string, unknown>> {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  return edges.map((edge) => {
    const sourceNode = nodeById.get(edge.source);
    const targetNode = nodeById.get(edge.target);
    const sourcePort = findDebugPort(sourceNode, edge.sourceHandle);
    const targetPort = findDebugPort(targetNode, edge.targetHandle);
    const routePoints = getDebugEdgeRoutePoints(edge, sourceNode, targetNode);
    const transName = edge.data?.properties?.transName;
    return {
      id: edge.id,
      name: typeof transName === 'string' ? transName : '',
      relation: `${getDebugNodeLabel(sourceNode)} -> ${getDebugNodeLabel(targetNode)}`,
      sourceHandle: edge.sourceHandle,
      targetHandle: edge.targetHandle,
      sourcePort: formatDebugPort(sourcePort),
      targetPort: formatDebugPort(targetPort),
      sourceCenter: sourceNode ? formatDebugPoint(getNodeCenter(sourceNode)) : '',
      targetCenter: targetNode ? formatDebugPoint(getNodeCenter(targetNode)) : '',
      axisDelta:
        sourceNode && targetNode
          ? formatDebugNumber(getAxisDelta(sourceNode, targetNode, direction))
          : undefined,
      waypoints: formatDebugWaypoints(edge.data?.waypoints),
      routeLength: formatDebugNumber(getDebugRouteLength(routePoints)),
    };
  });
}

function buildDebugRun(args: {
  direction: FlowStageLayoutDirection;
  inputNodes: FlowCanvasNode[];
  inputEdges: FlowCanvasEdge[];
}): AutoLayoutDebugRun | undefined {
  if (!isWorkflowAutoLayoutVerboseDebugEnabled()) {
    return undefined;
  }
  const { direction, inputNodes, inputEdges } = args;
  return {
    runId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    direction,
    startedAt: new Date().toISOString(),
    inputNodes: buildDebugNodeRows(inputNodes),
    inputEdges: buildDebugEdgeRows(inputNodes, inputEdges, direction),
    edgeOrder: [],
    edges: {},
  };
}

function publishDebugRun(debugRun: AutoLayoutDebugRun | undefined): void {
  if (!debugRun) {
    return;
  }
  const scope = globalThis as typeof globalThis & {
    [AUTO_LAYOUT_LAST_DEBUG_WINDOW_KEY]?: AutoLayoutDebugRun;
  };
  scope[AUTO_LAYOUT_LAST_DEBUG_WINDOW_KEY] = debugRun;

  console.groupCollapsed(
    `[workflow:auto-layout] verbose run summary ${debugRun.runId} (${debugRun.direction})`,
  );
  console.table([
    {
      runId: debugRun.runId,
      direction: debugRun.direction,
      inputNodes: debugRun.inputNodes.length,
      inputEdges: debugRun.inputEdges.length,
      routedNodes: debugRun.routedNodes?.length ?? 0,
      routedEdges: debugRun.routedEdges?.length ?? 0,
      edgeDetails: Object.keys(debugRun.edges).length,
      copiedTo: `window.${AUTO_LAYOUT_LAST_DEBUG_WINDOW_KEY}`,
    },
  ]);
  console.groupEnd();

  for (const edgeId of debugRun.edgeOrder) {
    const detail = debugRun.edges[edgeId];
    if (!detail) {
      continue;
    }
    console.groupCollapsed(`[workflow:auto-layout] edge detail ${edgeId}: ${detail.relation}`);
    console.table([
      {
        edgeId,
        relation: detail.relation,
        sourceExisting: detail.existingPorts.source,
        targetExisting: detail.existingPorts.target,
        sourceIdeal: detail.idealPorts.source,
        targetIdeal: detail.idealPorts.target,
        sourceCandidates: detail.sourceCandidates.length,
        targetCandidates: detail.targetCandidates.length,
        selected: detail.selected?.['ports'],
        fallback: Boolean(detail.fallback),
      },
    ]);
    if (detail.candidates.length > 0) {
      console.table(
        detail.candidates.map((candidate) => ({
          index: candidate.index,
          selected: Boolean(candidate.selected),
          result: candidate.result,
          routeKind: candidate.routeKind,
          source: candidate.source.port,
          sourceAnchor: candidate.source.anchor,
          sourceOutset: candidate.source.outset,
          target: candidate.target.port,
          targetAnchor: candidate.target.anchor,
          targetOutset: candidate.target.outset,
          cheapScore: formatDebugNumber(candidate.cheapScore),
          routeScore: formatDebugNumber(candidate.routeScore),
          deviationScore: formatDebugNumber(candidate.deviationScore),
          totalScore: formatDebugNumber(candidate.totalScore),
          failReason: candidate.failReason,
          waypoints: candidate.routeWaypoints,
        })),
      );
    }
    console.groupEnd();

    const hasFailure = detail.candidates.some((candidate) => candidate.result === 'no-route');
    if (hasFailure || detail.fallback) {
      console.groupCollapsed(`[workflow:auto-layout] route failure ${edgeId}: ${detail.relation}`);
      console.table(
        detail.candidates
          .filter((candidate) => candidate.result === 'no-route')
          .map((candidate) => ({
            index: candidate.index,
            source: candidate.source.port,
            target: candidate.target.port,
            failReason: candidate.failReason,
            startKey: candidate.routeGraph?.['startKey'],
            targetKey: candidate.routeGraph?.['targetKey'],
            startNeighbors: candidate.routeGraph?.['startNeighborCount'],
            targetNeighbors: candidate.routeGraph?.['targetNeighborCount'],
            visitedStates: candidate.routeGraph?.['visitedStateCount'],
          })),
      );
      if (detail.fallback) {
        console.table([detail.fallback]);
      }
      console.groupEnd();
    }
  }
}

function buildDebugNodeSummary(node: FlowCanvasNode): Record<string, unknown> {
  const rect = getNodeRect(node);
  return {
    id: node.id,
    label: getDebugNodeLabel(node),
    type: node.data.nodeType,
    rect: toDebugRect(rect),
    center: formatDebugPoint(getNodeCenter(node)),
    stageCode: getStageCodeFromNode(node),
    handles: (node.data.ports ?? []).map(formatDebugPort).join(', '),
  };
}

function buildDebugPortPoint(candidate: RoutePortCandidate | undefined): DebugPortPoint {
  if (!candidate) {
    return { port: '' };
  }
  return {
    port: formatDebugPort(candidate.port),
    side: candidate.port.side,
    offset: formatDebugNumber(candidate.port.offset),
    anchor: formatDebugPoint(candidate.anchor),
    outset: formatDebugPoint(candidate.outset),
  };
}

function buildDebugObstacleRows(
  nodes: FlowCanvasNode[],
  sourceNode: FlowCanvasNode,
  targetNode: FlowCanvasNode,
): DebugObstacle[] {
  return nodes
    .filter(
      (node) =>
        node.id !== sourceNode.id &&
        node.id !== targetNode.id &&
        isRealFlowNodeType(node.data.nodeType),
    )
    .map((node) => ({
      id: node.id,
      label: getDebugNodeLabel(node),
      rect: toDebugRect(getExpandedNodeRect(node, EDGE_NODE_CLEARANCE)),
    }));
}

function getDebugReservedSegmentRows(segments: RouteSegment[]): Array<Record<string, unknown>> {
  return segments.map((segment) => ({
    edgeId: segment.edgeId,
    start: formatDebugPoint(segment.start),
    end: formatDebugPoint(segment.end),
    orientation: getSegmentOrientation(segment.start, segment.end),
    length: formatDebugNumber(getSegmentLength(segment.start, segment.end)),
  }));
}

function buildDebugVisibleSegmentRows(args: {
  edge: FlowCanvasEdge;
  points: FlowEdgeWaypoint[];
  obstacles: NodeRect[];
  reservedSegments: RouteSegment[];
}): Array<Record<string, unknown>> {
  const { edge, points, obstacles, reservedSegments } = args;
  return getRouteSegments(edge.id, points).map((segment) => {
    let crossingCount = 0;
    let overlapLength = 0;
    for (const reserved of reservedSegments) {
      if (doSegmentsCross(segment, reserved)) {
        crossingCount += 1;
      }
      overlapLength += getSegmentOverlapLength(segment, reserved);
    }
    return {
      start: formatDebugPoint(segment.start),
      end: formatDebugPoint(segment.end),
      orientation: getSegmentOrientation(segment.start, segment.end),
      length: formatDebugNumber(getSegmentLength(segment.start, segment.end)),
      blockedByObstacle: doesSegmentIntersectAnyRect(segment.start, segment.end, obstacles),
      crossingCount,
      overlapLength: formatDebugNumber(overlapLength),
    };
  });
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

function getMainAxisRowGap(direction: FlowStageLayoutDirection): number {
  return direction === 'horizontal'
    ? DEFAULT_NODE_WIDTH + ELK_LAYER_SPACING
    : AUTO_LAYOUT_MAIN_AXIS_ROW_GAP;
}

function clearEndNodeStageCodes(nodes: FlowCanvasNode[]): FlowCanvasNode[] {
  return nodes.map((node) => {
    if (node.data.nodeType !== 'end' || getStageCodeFromNode(node) === '') {
      return node;
    }
    return {
      ...node,
      data: {
        ...node.data,
        properties: {
          ...node.data.properties,
          stageCode: '',
        },
      },
    };
  });
}

function normalizeMainAxisRowSpacing(
  nodes: FlowCanvasNode[],
  direction: FlowStageLayoutDirection,
): FlowCanvasNode[] {
  const realNodes = nodes
    .filter((node) => isRealFlowNodeType(node.data.nodeType))
    .sort(
      (left, right) => getNodeAxisCenter(left, direction) - getNodeAxisCenter(right, direction),
    );
  if (realNodes.length <= 1) {
    return nodes;
  }

  const rows: FlowCanvasNode[][] = [];
  for (const node of realNodes) {
    const previousRow = rows[rows.length - 1];
    const previousRowCenter = previousRow
      ? previousRow.reduce((sum, rowNode) => sum + getNodeAxisCenter(rowNode, direction), 0) /
        previousRow.length
      : Number.NaN;
    if (previousRow && Math.abs(getNodeAxisCenter(node, direction) - previousRowCenter) <= 1) {
      previousRow.push(node);
      continue;
    }
    rows.push([node]);
  }
  if (rows.length <= 1) {
    return nodes;
  }

  const firstRowCenter =
    rows[0]!.reduce((sum, node) => sum + getNodeAxisCenter(node, direction), 0) / rows[0]!.length;
  const rowGap = getMainAxisRowGap(direction);
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  rows.forEach((row, index) => {
    const currentCenter =
      row.reduce((sum, node) => sum + getNodeAxisCenter(node, direction), 0) / row.length;
    const targetCenter = Math.round(firstRowCenter + index * rowGap);
    const delta = Math.round(targetCenter - currentCenter);
    for (const node of row) {
      nodeById.set(node.id, shiftNodeOnAxis(node, direction, delta));
    }
  });

  return nodes.map((node) => nodeById.get(node.id) ?? node);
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

function getNodeAxisStart(node: FlowCanvasNode, direction: FlowStageLayoutDirection): number {
  const rect = getNodeRect(node);
  return direction === 'horizontal' ? rect.x : rect.y;
}

function getNodeAxisEnd(node: FlowCanvasNode, direction: FlowStageLayoutDirection): number {
  const rect = getNodeRect(node);
  return direction === 'horizontal' ? rect.x + rect.width : rect.y + rect.height;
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
  const rowGap = getMainAxisRowGap(direction);

  for (const { stage, index } of sortedStages) {
    const stageCode = getFlowStageCode(stage);
    if (!stageCode) {
      continue;
    }
    const currentNodes = nodes.map((node) => nodeById.get(node.id) ?? node);
    const realNodes = currentNodes.filter((node) => isRealFlowNodeType(node.data.nodeType));
    const stageNodes = realNodes.filter(
      (node) => isRealFlowNodeType(node.data.nodeType) && getStageCodeFromNode(node) === stageCode,
    );
    const laneSize =
      direction === 'horizontal' ? getStageLaneWidth(stage) : getStageLaneHeight(stage);
    const fallbackLaneStart =
      direction === 'horizontal' ? getStageLaneX(stage, index) : getStageLaneY(stage, index);
    if (stageNodes.length === 0) {
      const laneStart = nextAxisStart ?? fallbackLaneStart;
      nextStageByCode.set(stageCode, {
        ...stage,
        ...(direction === 'horizontal'
          ? { laneX: laneStart, laneWidth: laneSize }
          : { laneY: laneStart, laneHeight: laneSize }),
      });
      nextAxisStart = laneStart + laneSize;
      continue;
    }

    const firstRowCenter = Math.min(
      ...stageNodes.map((node) => getNodeAxisCenter(node, direction)),
    );
    const lastRowCenter = Math.max(...stageNodes.map((node) => getNodeAxisCenter(node, direction)));
    const firstRowNodes = stageNodes.filter(
      (node) => Math.abs(getNodeAxisCenter(node, direction) - firstRowCenter) <= 1,
    );
    const lastRowNodes = stageNodes.filter(
      (node) => Math.abs(getNodeAxisCenter(node, direction) - lastRowCenter) <= 1,
    );
    const firstRowStart = Math.min(
      ...firstRowNodes.map((node) => getNodeAxisStart(node, direction)),
    );
    const lastRowEnd = Math.max(...lastRowNodes.map((node) => getNodeAxisEnd(node, direction)));
    const previousRowCenter = Math.max(
      ...realNodes
        .filter((node) => getStageCodeFromNode(node) !== stageCode)
        .map((node) => getNodeAxisCenter(node, direction))
        .filter((axisCenter) => axisCenter < firstRowCenter - 1),
    );
    const nextRowCenter = Math.min(
      ...realNodes
        .filter((node) => getStageCodeFromNode(node) !== stageCode)
        .map((node) => getNodeAxisCenter(node, direction))
        .filter((axisCenter) => axisCenter > lastRowCenter + 1),
    );
    const previousRowNodes = Number.isFinite(previousRowCenter)
      ? realNodes.filter(
          (node) =>
            getStageCodeFromNode(node) !== stageCode &&
            Math.abs(getNodeAxisCenter(node, direction) - previousRowCenter) <= 1,
        )
      : [];
    const nextRowNodes = Number.isFinite(nextRowCenter)
      ? realNodes.filter(
          (node) =>
            getStageCodeFromNode(node) !== stageCode &&
            Math.abs(getNodeAxisCenter(node, direction) - nextRowCenter) <= 1,
        )
      : [];
    const targetLaneStart =
      previousRowNodes.length > 0
        ? Math.round(
            (Math.max(...previousRowNodes.map((node) => getNodeAxisEnd(node, direction))) +
              firstRowStart) /
              2,
          )
        : Math.round(firstRowCenter - rowGap / 2);
    const targetLaneEnd =
      nextRowNodes.length > 0
        ? Math.round(
            (lastRowEnd +
              Math.min(...nextRowNodes.map((node) => getNodeAxisStart(node, direction)))) /
              2,
          )
        : Math.round(lastRowCenter + rowGap / 2);
    const laneStart =
      nextAxisStart === undefined ? targetLaneStart : Math.max(nextAxisStart, targetLaneStart);
    const delta = laneStart - targetLaneStart;
    for (const node of stageNodes) {
      nodeById.set(node.id, shiftNodeOnAxis(node, direction, delta));
    }
    const requiredLaneSize = Math.max(80, Math.ceil(targetLaneEnd - targetLaneStart));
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
    const autoPortPair = chooseAutoPortPair({
      edge,
      sourceNode,
      targetNode,
      direction,
      spineNodeIds: analysis.spineNodeIds,
      nodes,
    });

    if (sourcePortId) {
      preferredAutoPortSideById.set(
        getNodePortKey(edge.source, sourcePortId),
        autoPortPair.sourceSide,
      );
    }
    if (targetPortId) {
      preferredAutoPortSideById.set(
        getNodePortKey(edge.target, targetPortId),
        autoPortPair.targetSide,
      );
    }
  }

  const nextNodes = nodes.map((node) => {
    if (!isRealFlowNodeType(node.data.nodeType)) {
      return node;
    }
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

    for (const entry of connectedPortEntries) {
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
            return port?.kind === kind && port.side === side;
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
    const ports = [...portById.values()].filter((port) => connectedPortIds.has(port.id));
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

function getCenterlinePortPosition(
  node: FlowCanvasNode,
  peer: FlowCanvasNode,
  kind: FlowNodePortKind,
  direction: FlowStageLayoutDirection,
): Pick<FlowNodePort, 'side' | 'offset'> {
  const rect = getNodeRect(node);
  const center = getNodeCenter(node);
  const peerCenter = getNodeCenter(peer);
  const deltaX = peerCenter.x - center.x;
  const deltaY = peerCenter.y - center.y;
  if (Math.abs(deltaX) <= 0.1 && Math.abs(deltaY) <= 0.1) {
    return {
      side: kind === 'source' ? getMainSourcePortSide(direction) : getMainTargetPortSide(direction),
      offset: 0.5,
    };
  }

  const scaleX = Math.abs(deltaX) > 0.1 ? rect.width / 2 / Math.abs(deltaX) : Infinity;
  const scaleY = Math.abs(deltaY) > 0.1 ? rect.height / 2 / Math.abs(deltaY) : Infinity;
  if (scaleX < scaleY) {
    const intersectionY = center.y + deltaY * scaleX;
    return {
      side: deltaX >= 0 ? 'right' : 'left',
      offset: clampPortOffset((intersectionY - rect.y) / rect.height),
    };
  }
  const intersectionX = center.x + deltaX * scaleY;
  return {
    side: deltaY >= 0 ? 'bottom' : 'top',
    offset: clampPortOffset((intersectionX - rect.x) / rect.width),
  };
}

function getRelativePortPosition(
  node: FlowCanvasNode,
  peer: FlowCanvasNode,
  kind: FlowNodePortKind,
  direction: FlowStageLayoutDirection,
): Pick<FlowNodePort, 'side' | 'offset'> {
  const center = getNodeCenter(node);
  const peerCenter = getNodeCenter(peer);
  const deltaX = peerCenter.x - center.x;
  const deltaY = peerCenter.y - center.y;
  const absoluteX = Math.abs(deltaX);
  const absoluteY = Math.abs(deltaY);
  let side: FlowNodePortSide;

  if (absoluteX <= 0.1 && absoluteY <= 0.1) {
    side = kind === 'source' ? getMainSourcePortSide(direction) : getMainTargetPortSide(direction);
  } else if (direction === 'vertical') {
    if (absoluteY <= SAME_AXIS_TOLERANCE && absoluteX > SAME_AXIS_TOLERANCE) {
      side = deltaX >= 0 ? 'right' : 'left';
    } else if (kind === 'source') {
      side =
        deltaY > SAME_AXIS_TOLERANCE && absoluteX > SAME_AXIS_TOLERANCE
          ? deltaX >= 0
            ? 'right'
            : 'left'
          : deltaY >= 0
            ? 'bottom'
            : 'top';
    } else {
      side = deltaY <= 0 ? 'top' : 'bottom';
    }
  } else if (absoluteX <= SAME_AXIS_TOLERANCE && absoluteY > SAME_AXIS_TOLERANCE) {
    side = deltaY >= 0 ? 'bottom' : 'top';
  } else if (kind === 'source') {
    side =
      deltaX > SAME_AXIS_TOLERANCE && absoluteY > SAME_AXIS_TOLERANCE
        ? deltaY >= 0
          ? 'bottom'
          : 'top'
        : deltaX >= 0
          ? 'right'
          : 'left';
  } else {
    side = deltaX <= 0 ? 'left' : 'right';
  }

  return {
    side,
    offset: 0.5,
  };
}

function getPortSideLength(node: FlowCanvasNode, side: FlowNodePortSide): number {
  return side === 'top' || side === 'bottom' ? getNodeWidth(node) : getNodeHeight(node);
}

function spreadAutoPortsOnSameSide(node: FlowCanvasNode, ports: FlowNodePort[]): FlowNodePort[] {
  const nextPorts = ports.map((port) => ({ ...port, offset: clampPortOffset(port.offset) }));
  for (const kind of ['source', 'target'] as const) {
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const sidePorts = nextPorts
        .filter((port) => port.kind === kind && port.side === side)
        .sort((left, right) => left.offset - right.offset);
      if (sidePorts.length <= 1) {
        continue;
      }
      const sideLength = Math.max(1, getPortSideLength(node, side));
      const gap = Math.min(
        PORT_MIN_GAP_PX / sideLength,
        (PORT_OFFSET_MAX - PORT_OFFSET_MIN) / Math.max(1, sidePorts.length - 1),
      );
      sidePorts.forEach((port, index) => {
        const centeredOffset = 0.5 + (index - (sidePorts.length - 1) / 2) * gap;
        port.offset = clampPortOffset(centeredOffset);
      });
    }
  }
  return nextPorts;
}

function hasPortOffsetCollision(ports: FlowNodePort[]): boolean {
  const sortedPorts = [...ports].sort((left, right) => left.offset - right.offset);
  for (let index = 1; index < sortedPorts.length; index += 1) {
    const previous = sortedPorts[index - 1];
    const current = sortedPorts[index];
    if (!previous || !current) {
      continue;
    }
    if (Math.abs(current.offset - previous.offset) < 0.01) {
      return true;
    }
  }
  return false;
}

function spreadOnlyCollidingAutoPorts(node: FlowCanvasNode, ports: FlowNodePort[]): FlowNodePort[] {
  const nextPorts = ports.map((port) => ({ ...port, offset: clampPortOffset(port.offset) }));
  for (const kind of ['source', 'target'] as const) {
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const sidePorts = nextPorts
        .filter((port) => port.kind === kind && port.side === side)
        .sort((left, right) => left.offset - right.offset);
      if (sidePorts.length <= 1 || !hasPortOffsetCollision(sidePorts)) {
        continue;
      }
      const sideLength = Math.max(1, getPortSideLength(node, side));
      const gap = Math.min(
        PORT_MIN_GAP_PX / sideLength,
        (PORT_OFFSET_MAX - PORT_OFFSET_MIN) / Math.max(1, sidePorts.length - 1),
      );
      sidePorts.forEach((port, index) => {
        const centeredOffset = 0.5 + (index - (sidePorts.length - 1) / 2) * gap;
        port.offset = clampPortOffset(centeredOffset);
      });
    }
  }
  return nextPorts;
}

function assignCenterlinePorts(
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
  direction: FlowStageLayoutDirection,
): { nodes: FlowCanvasNode[]; edges: FlowCanvasEdge[] } {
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

  const nextNodes = nodes.map((node) => {
    if (!isRealFlowNodeType(node.data.nodeType)) {
      return node;
    }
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

    for (const entry of connectedPortEntries) {
      const peer = nodeById.get(entry.kind === 'source' ? entry.edge.target : entry.edge.source);
      const relativePort = peer
        ? getRelativePortPosition(node, peer, entry.kind, direction)
        : {
            side:
              entry.kind === 'source'
                ? getMainSourcePortSide(direction)
                : getMainTargetPortSide(direction),
            offset: 0.5,
          };
      portById.set(entry.id, {
        id: entry.id,
        kind: entry.kind,
        side: relativePort.side,
        offset: relativePort.offset,
        mode: 'auto',
      });
    }

    const connectedPortIds = new Set(connectedPortEntries.map((entry) => entry.id));
    const ports = spreadOnlyCollidingAutoPorts(node, [...portById.values()]).filter((port) =>
      connectedPortIds.has(port.id),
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

function getRelativeRoutingPort(args: {
  edge: FlowCanvasEdge;
  node: FlowCanvasNode;
  peer: FlowCanvasNode;
  kind: FlowNodePortKind;
  direction: FlowStageLayoutDirection;
}): FlowNodePort | undefined {
  const { edge, node, peer, kind, direction } = args;
  const portId = getPortId(edge, node.id, kind);
  if (!portId) {
    return undefined;
  }
  const idealPort = getRelativePortPosition(node, peer, kind, direction);
  return {
    id: portId,
    kind,
    side: idealPort.side,
    offset: idealPort.offset,
    mode: 'auto',
  };
}

function getConvexBridgeWaypoints(args: {
  sourceAnchor: FlowEdgeWaypoint;
  targetAnchor: FlowEdgeWaypoint;
  sourcePort: FlowNodePort;
  targetPort: FlowNodePort;
}): FlowEdgeWaypoint[] {
  const { sourceAnchor, targetAnchor, sourcePort, targetPort } = args;
  const sourceOutset = getPortOutsetPoint(sourceAnchor, sourcePort.side);
  const targetOutset = getPortOutsetPoint(targetAnchor, targetPort.side);
  const sourceOrientation =
    sourcePort.side === 'left' || sourcePort.side === 'right' ? 'horizontal' : 'vertical';
  const targetOrientation =
    targetPort.side === 'left' || targetPort.side === 'right' ? 'horizontal' : 'vertical';
  const isAligned =
    (sourceOrientation === 'horizontal' &&
      targetOrientation === 'horizontal' &&
      Math.abs(sourceOutset.y - targetOutset.y) <= SAME_AXIS_TOLERANCE) ||
    (sourceOrientation === 'vertical' &&
      targetOrientation === 'vertical' &&
      Math.abs(sourceOutset.x - targetOutset.x) <= SAME_AXIS_TOLERANCE);
  if (isAligned) {
    return dedupeWaypoints([sourceOutset, targetOutset]);
  }
  if (sourceOrientation !== targetOrientation) {
    return dedupeWaypoints(
      sourceOrientation === 'horizontal'
        ? [sourceOutset, { x: targetOutset.x, y: sourceOutset.y }, targetOutset]
        : [sourceOutset, { x: sourceOutset.x, y: targetOutset.y }, targetOutset],
    );
  }
  if (sourceOrientation === 'horizontal') {
    const bridgeX =
      sourcePort.side === targetPort.side
        ? sourcePort.side === 'right'
          ? Math.max(sourceOutset.x, targetOutset.x) + EDGE_NODE_CLEARANCE
          : Math.min(sourceOutset.x, targetOutset.x) - EDGE_NODE_CLEARANCE
        : Math.round((sourceOutset.x + targetOutset.x) / 2);
    return dedupeWaypoints([
      sourceOutset,
      { x: bridgeX, y: sourceOutset.y },
      { x: bridgeX, y: targetOutset.y },
      targetOutset,
    ]);
  }
  const bridgeY =
    sourcePort.side === targetPort.side
      ? sourcePort.side === 'bottom'
        ? Math.max(sourceOutset.y, targetOutset.y) + EDGE_NODE_CLEARANCE
        : Math.min(sourceOutset.y, targetOutset.y) - EDGE_NODE_CLEARANCE
      : Math.round((sourceOutset.y + targetOutset.y) / 2);
  return dedupeWaypoints([
    sourceOutset,
    { x: sourceOutset.x, y: bridgeY },
    { x: targetOutset.x, y: bridgeY },
    targetOutset,
  ]);
}

function buildCenterlineConvexRouteAttempt(args: {
  edge: FlowCanvasEdge;
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  nodes: FlowCanvasNode[];
  stageByCode: Map<string, FlowStage>;
  nodeById: Map<string, FlowCanvasNode>;
  analysis: WorkflowLayoutAnalysis;
  direction: FlowStageLayoutDirection;
  reservedSegments: RouteSegment[];
}): { attempt?: RouteAttempt | undefined; failReason?: string | undefined } {
  const {
    edge,
    sourceNode,
    targetNode,
    nodes,
    stageByCode,
    nodeById,
    analysis,
    direction,
    reservedSegments,
  } = args;
  if (isTargetSharedDownstream({ edge, nodeById, analysis, direction })) {
    return { failReason: 'shared-join-route-required' };
  }
  const sourcePort = getRelativeRoutingPort({
    edge,
    node: sourceNode,
    peer: targetNode,
    kind: 'source',
    direction,
  });
  const targetPort = getRelativeRoutingPort({
    edge,
    node: targetNode,
    peer: sourceNode,
    kind: 'target',
    direction,
  });
  if (!sourcePort || !targetPort) {
    return { failReason: 'missing-port' };
  }
  const sourceAnchor = getPortAnchor(sourceNode, sourcePort);
  const targetAnchor = getPortAnchor(targetNode, targetPort);
  const waypoints = clampSameStageWaypoints({
    waypoints: getConvexBridgeWaypoints({
      sourceAnchor,
      targetAnchor,
      sourcePort,
      targetPort,
    }),
    sourceNode,
    targetNode,
    stageByCode,
    direction,
  });
  const attempt: RouteAttempt = {
    sourcePort,
    targetPort,
    sourceAnchor,
    targetAnchor,
    waypoints,
    score: 0,
  };
  const obstacles = getRoutingObstacleRects(nodes, sourceNode, targetNode);
  const points = getCompleteRoutePoints(attempt);
  for (const segment of getRouteSegments(edge.id, points)) {
    if (doesSegmentIntersectAnyRect(segment.start, segment.end, obstacles)) {
      return { failReason: 'blocked-by-node' };
    }
    if (scoreSegmentAgainstReserved(segment, reservedSegments) >= EDGE_CROSSING_PENALTY) {
      return { failReason: 'crosses-reserved-edge' };
    }
  }
  const score = scoreRouteAttempt({
    edge,
    attempt,
    sourceNode,
    targetNode,
    nodes,
    reservedSegments,
    nodeById,
    analysis,
    direction,
  });
  return {
    attempt: {
      ...attempt,
      score,
    },
    failReason: 'accepted',
  };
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

function clampPortOffset(offset: number): number {
  return Math.max(PORT_OFFSET_MIN, Math.min(PORT_OFFSET_MAX, offset));
}

function snapRoutingCoordinate(value: number): number {
  return Math.round(value / EDGE_ROUTING_GRID) * EDGE_ROUTING_GRID;
}

function addUniqueNumber(values: number[], value: number): void {
  if (!Number.isFinite(value)) {
    return;
  }
  const rounded = normalizeRoutingCoordinate(value);
  if (!values.some((candidate) => Math.abs(candidate - rounded) <= 0.01)) {
    values.push(rounded);
  }
}

function normalizeRoutingCoordinate(value: number): number {
  return Math.round(value * 100) / 100;
}

function getPortOffsetProjectedToPeer(
  node: FlowCanvasNode,
  peer: FlowCanvasNode,
  side: FlowNodePortSide,
): number {
  const rect = getNodeRect(node);
  const peerCenter = getNodeCenter(peer);
  if (side === 'top' || side === 'bottom') {
    return clampPortOffset((peerCenter.x - rect.x) / rect.width);
  }
  return clampPortOffset((peerCenter.y - rect.y) / rect.height);
}

function buildRoutingPortCandidates(args: {
  edge: FlowCanvasEdge;
  node: FlowCanvasNode;
  peer: FlowCanvasNode;
  kind: FlowNodePortKind;
  existingPort?: FlowNodePort | undefined;
}): RoutePortCandidate[] {
  const { edge, node, peer, kind, existingPort } = args;
  const portId = getPortId(edge, node.id, kind);
  if (!portId) {
    return [];
  }
  const sideCandidates: FlowNodePortSide[] = ['top', 'right', 'bottom', 'left'];
  const candidates: RoutePortCandidate[] = [];
  const candidateKeys = new Set<string>();
  const addCandidate = (port: FlowNodePort) => {
    const normalizedPort = {
      ...port,
      offset: clampPortOffset(port.offset),
    };
    const key = `${normalizedPort.side}:${normalizedPort.offset.toFixed(3)}`;
    if (candidateKeys.has(key)) {
      return;
    }
    candidateKeys.add(key);
    const anchor = getPortAnchor(node, normalizedPort);
    candidates.push({
      port: normalizedPort,
      anchor,
      outset: getPortOutsetPoint(anchor, normalizedPort.side),
    });
  };
  if (existingPort) {
    addCandidate({
      id: portId,
      kind,
      side: existingPort.side,
      offset: existingPort.offset,
      mode: 'auto',
    });
  }
  for (const side of sideCandidates) {
    const offsets: number[] = [];
    addUniqueNumber(offsets, existingPort?.offset ?? 0.5);
    addUniqueNumber(offsets, getPortOffsetProjectedToPeer(node, peer, side));
    addUniqueNumber(offsets, 0.22);
    addUniqueNumber(offsets, 0.5);
    addUniqueNumber(offsets, 0.78);
    for (const offset of offsets) {
      addCandidate({
        id: portId,
        kind,
        side,
        offset,
        mode: 'auto',
      });
    }
  }
  return candidates;
}

function getSegmentOrientation(
  start: FlowEdgeWaypoint,
  end: FlowEdgeWaypoint,
): RouteOrientation | undefined {
  if (Math.abs(start.x - end.x) <= 0.1 && Math.abs(start.y - end.y) > 0.1) {
    return 'vertical';
  }
  if (Math.abs(start.y - end.y) <= 0.1 && Math.abs(start.x - end.x) > 0.1) {
    return 'horizontal';
  }
  return undefined;
}

function getSegmentLength(start: FlowEdgeWaypoint, end: FlowEdgeWaypoint): number {
  return Math.abs(start.x - end.x) + Math.abs(start.y - end.y);
}

function getRouteSegments(edgeId: string, points: FlowEdgeWaypoint[]): RouteSegment[] {
  const segments: RouteSegment[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    if (!start || !end || getSegmentLength(start, end) <= 0.1) {
      continue;
    }
    segments.push({ start, end, edgeId });
  }
  return segments;
}

function isValueStrictlyBetween(value: number, first: number, second: number): boolean {
  return value > Math.min(first, second) + 1 && value < Math.max(first, second) - 1;
}

function doSegmentsCross(first: RouteSegment, second: RouteSegment): boolean {
  const firstOrientation = getSegmentOrientation(first.start, first.end);
  const secondOrientation = getSegmentOrientation(second.start, second.end);
  if (!firstOrientation || !secondOrientation || firstOrientation === secondOrientation) {
    return false;
  }
  const horizontal = firstOrientation === 'horizontal' ? first : second;
  const vertical = firstOrientation === 'vertical' ? first : second;
  return (
    isValueStrictlyBetween(vertical.start.x, horizontal.start.x, horizontal.end.x) &&
    isValueStrictlyBetween(horizontal.start.y, vertical.start.y, vertical.end.y)
  );
}

function getSegmentOverlapLength(first: RouteSegment, second: RouteSegment): number {
  const firstOrientation = getSegmentOrientation(first.start, first.end);
  const secondOrientation = getSegmentOrientation(second.start, second.end);
  if (!firstOrientation || firstOrientation !== secondOrientation) {
    return 0;
  }
  if (firstOrientation === 'horizontal') {
    if (Math.abs(first.start.y - second.start.y) > 0.1) {
      return 0;
    }
    return Math.max(
      0,
      Math.min(Math.max(first.start.x, first.end.x), Math.max(second.start.x, second.end.x)) -
        Math.max(Math.min(first.start.x, first.end.x), Math.min(second.start.x, second.end.x)),
    );
  }
  if (Math.abs(first.start.x - second.start.x) > 0.1) {
    return 0;
  }
  return Math.max(
    0,
    Math.min(Math.max(first.start.y, first.end.y), Math.max(second.start.y, second.end.y)) -
      Math.max(Math.min(first.start.y, first.end.y), Math.min(second.start.y, second.end.y)),
  );
}

function scoreSegmentAgainstReserved(
  segment: RouteSegment,
  reservedSegments: RouteSegment[],
): number {
  let score = 0;
  for (const reserved of reservedSegments) {
    if (doSegmentsCross(segment, reserved)) {
      score += EDGE_CROSSING_PENALTY;
    }
    const overlapLength = getSegmentOverlapLength(segment, reserved);
    if (overlapLength > 1) {
      score += EDGE_OVERLAP_PENALTY + overlapLength * 8;
    }
  }
  return score;
}

function doesSegmentIntersectAnyRect(
  start: FlowEdgeWaypoint,
  end: FlowEdgeWaypoint,
  obstacles: NodeRect[],
): boolean {
  return obstacles.some((rect) => doesOrthogonalSegmentIntersectRect(start, end, rect));
}

function getRoutingObstacleRects(
  nodes: FlowCanvasNode[],
  sourceNode: FlowCanvasNode,
  targetNode: FlowCanvasNode,
): NodeRect[] {
  return nodes
    .filter(
      (node) =>
        node.id !== sourceNode.id &&
        node.id !== targetNode.id &&
        isRealFlowNodeType(node.data.nodeType),
    )
    .map((node) => getExpandedNodeRect(node, EDGE_NODE_CLEARANCE));
}

function isOrthogonalPathClear(points: FlowEdgeWaypoint[], obstacles: NodeRect[]): boolean {
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    if (!start || !end) {
      continue;
    }
    if (!getSegmentOrientation(start, end) || doesSegmentIntersectAnyRect(start, end, obstacles)) {
      return false;
    }
  }
  return true;
}

function scoreOrthogonalPointPath(
  edge: FlowCanvasEdge,
  points: FlowEdgeWaypoint[],
  reservedSegments: RouteSegment[],
): number {
  let score = 0;
  let previousOrientation: RouteOrientation | undefined;
  for (const segment of getRouteSegments(edge.id, points)) {
    const orientation = getSegmentOrientation(segment.start, segment.end);
    score += getSegmentLength(segment.start, segment.end);
    if (previousOrientation && orientation && previousOrientation !== orientation) {
      score += EDGE_BEND_PENALTY;
    }
    score += scoreSegmentAgainstReserved(segment, reservedSegments);
    previousOrientation = orientation ?? previousOrientation;
  }
  return score;
}

function getPathBlockerRects(points: FlowEdgeWaypoint[], obstacles: NodeRect[]): DebugRect[] {
  const blockers: DebugRect[] = [];
  const seen = new Set<string>();
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    if (!start || !end) {
      continue;
    }
    for (const rect of obstacles) {
      if (!doesOrthogonalSegmentIntersectRect(start, end, rect)) {
        continue;
      }
      const key = `${rect.x},${rect.y},${rect.width},${rect.height}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      blockers.push(toDebugRect(rect));
    }
  }
  return blockers;
}

function buildSimpleRouteDebug(args: {
  edge: FlowCanvasEdge;
  routeName: string;
  points: FlowEdgeWaypoint[];
  obstacles: NodeRect[];
  reservedSegments: RouteSegment[];
}): Record<string, unknown> {
  const { edge, routeName, points, obstacles, reservedSegments } = args;
  const blockers = getPathBlockerRects(points, obstacles);
  const invalidSegment = points.some((point, index) => {
    const previous = points[index - 1];
    return previous ? !getSegmentOrientation(previous, point) : false;
  });
  return {
    routeName,
    points: formatDebugWaypoints(points),
    status: blockers.length > 0 || invalidSegment ? 'blocked' : 'clear',
    invalidSegment,
    blockerCount: blockers.length,
    blockers,
    score:
      blockers.length > 0 || invalidSegment
        ? undefined
        : formatDebugNumber(scoreOrthogonalPointPath(edge, points, reservedSegments)),
  };
}

function findSimpleOrthogonalRoute(args: {
  edge: FlowCanvasEdge;
  sourceOutset: FlowEdgeWaypoint;
  targetOutset: FlowEdgeWaypoint;
  obstacles: NodeRect[];
  reservedSegments: RouteSegment[];
  debugCandidate?: DebugRouteCandidate | undefined;
}): RouteSearchResult | undefined {
  const { edge, sourceOutset, targetOutset, obstacles, reservedSegments, debugCandidate } = args;
  const candidates = [
    { routeName: 'direct', points: [sourceOutset, targetOutset] },
    {
      routeName: 'horizontal-then-vertical',
      points: [sourceOutset, { x: targetOutset.x, y: sourceOutset.y }, targetOutset],
    },
    {
      routeName: 'vertical-then-horizontal',
      points: [sourceOutset, { x: sourceOutset.x, y: targetOutset.y }, targetOutset],
    },
  ].map((candidate) => ({ ...candidate, points: dedupeWaypoints(candidate.points) }));
  const simpleRoutes = candidates.map((candidate) =>
    buildSimpleRouteDebug({
      edge,
      routeName: candidate.routeName,
      points: candidate.points,
      obstacles,
      reservedSegments,
    }),
  );
  if (debugCandidate) {
    debugCandidate.simpleRoutes = simpleRoutes;
  }
  let bestRoute: RouteSearchResult | undefined;
  for (const { points } of candidates) {
    if (!isOrthogonalPathClear(points, obstacles)) {
      continue;
    }
    const score = scoreOrthogonalPointPath(edge, points, reservedSegments);
    if (!bestRoute || score < bestRoute.score) {
      bestRoute = {
        waypoints: points,
        score,
        debug: { kind: 'simple', simpleRoutes },
      };
    }
  }
  return bestRoute;
}

function buildRoutingCoordinates(args: {
  sourceOutset: FlowEdgeWaypoint;
  targetOutset: FlowEdgeWaypoint;
  nodes: FlowCanvasNode[];
  obstacles: NodeRect[];
  reservedSegments: RouteSegment[];
  stages: FlowStage[];
  direction: FlowStageLayoutDirection;
}): { xValues: number[]; yValues: number[] } {
  const { sourceOutset, targetOutset, nodes, obstacles, reservedSegments, stages, direction } =
    args;
  const xValues: number[] = [];
  const yValues: number[] = [];
  const addX = (value: number) => addUniqueNumber(xValues, value);
  const addY = (value: number) => addUniqueNumber(yValues, value);

  addX(sourceOutset.x);
  addY(sourceOutset.y);
  addX(targetOutset.x);
  addY(targetOutset.y);

  const allRects = nodes
    .filter((node) => isRealFlowNodeType(node.data.nodeType))
    .map((node) => getExpandedNodeRect(node, EDGE_NODE_CLEARANCE));
  for (const rect of allRects) {
    addX(snapRoutingCoordinate(rect.x - EDGE_ROUTING_GRID));
    addX(snapRoutingCoordinate(rect.x + rect.width + EDGE_ROUTING_GRID));
    addY(snapRoutingCoordinate(rect.y - EDGE_ROUTING_GRID));
    addY(snapRoutingCoordinate(rect.y + rect.height + EDGE_ROUTING_GRID));
  }
  for (const rect of obstacles) {
    addX(snapRoutingCoordinate(rect.x - EDGE_ROUTING_GRID));
    addX(snapRoutingCoordinate(rect.x + rect.width + EDGE_ROUTING_GRID));
    addY(snapRoutingCoordinate(rect.y - EDGE_ROUTING_GRID));
    addY(snapRoutingCoordinate(rect.y + rect.height + EDGE_ROUTING_GRID));
  }
  for (const segment of reservedSegments) {
    addX(segment.start.x);
    addX(segment.end.x);
    addY(segment.start.y);
    addY(segment.end.y);
  }
  for (const stage of stages) {
    if (direction === 'horizontal') {
      addX(getStageLaneX(stage, 0) + FLOW_STAGE_INNER_PADDING);
      addX(getStageLaneX(stage, 0) + getStageLaneWidth(stage) - FLOW_STAGE_INNER_PADDING);
    } else {
      addY(getStageLaneY(stage, 0) + FLOW_STAGE_INNER_PADDING);
      addY(getStageLaneY(stage, 0) + getStageLaneHeight(stage) - FLOW_STAGE_INNER_PADDING);
    }
  }

  const sourceAndTarget = [sourceOutset, targetOutset];
  const minX =
    Math.min(
      ...sourceAndTarget.map((point) => point.x),
      ...allRects.map((rect) => rect.x),
      ...allRects.map((rect) => rect.x + rect.width),
    ) - EDGE_ROUTING_MARGIN;
  const maxX =
    Math.max(
      ...sourceAndTarget.map((point) => point.x),
      ...allRects.map((rect) => rect.x),
      ...allRects.map((rect) => rect.x + rect.width),
    ) + EDGE_ROUTING_MARGIN;
  const minY =
    Math.min(
      ...sourceAndTarget.map((point) => point.y),
      ...allRects.map((rect) => rect.y),
      ...allRects.map((rect) => rect.y + rect.height),
    ) - EDGE_ROUTING_MARGIN;
  const maxY =
    Math.max(
      ...sourceAndTarget.map((point) => point.y),
      ...allRects.map((rect) => rect.y),
      ...allRects.map((rect) => rect.y + rect.height),
    ) + EDGE_ROUTING_MARGIN;
  addX(snapRoutingCoordinate(minX));
  addX(snapRoutingCoordinate(maxX));
  addY(snapRoutingCoordinate(minY));
  addY(snapRoutingCoordinate(maxY));

  return {
    xValues: xValues.sort((left, right) => left - right),
    yValues: yValues.sort((left, right) => left - right),
  };
}

class RoutePriorityQueue<T> {
  private items: Array<{ value: T; priority: number }> = [];

  push(value: T, priority: number): void {
    this.items.push({ value, priority });
    this.bubbleUp(this.items.length - 1);
  }

  pop(): { value: T; priority: number } | undefined {
    const first = this.items[0];
    const last = this.items.pop();
    if (!first || !last) {
      return undefined;
    }
    if (this.items.length > 0) {
      this.items[0] = last;
      this.bubbleDown(0);
    }
    return first;
  }

  private bubbleUp(index: number): void {
    let current = index;
    while (current > 0) {
      const parent = Math.floor((current - 1) / 2);
      const parentItem = this.items[parent];
      const currentItem = this.items[current];
      if (!parentItem || !currentItem || parentItem.priority <= currentItem.priority) {
        break;
      }
      this.items[parent] = currentItem;
      this.items[current] = parentItem;
      current = parent;
    }
  }

  private bubbleDown(index: number): void {
    let current = index;
    while (true) {
      const left = current * 2 + 1;
      const right = current * 2 + 2;
      let smallest = current;
      if (this.items[left] && this.items[left]!.priority < this.items[smallest]!.priority) {
        smallest = left;
      }
      if (this.items[right] && this.items[right]!.priority < this.items[smallest]!.priority) {
        smallest = right;
      }
      if (smallest === current) {
        break;
      }
      const currentItem = this.items[current]!;
      this.items[current] = this.items[smallest]!;
      this.items[smallest] = currentItem;
      current = smallest;
    }
  }
}

function getRoutingPointKey(point: FlowEdgeWaypoint): string {
  return `${normalizeRoutingCoordinate(point.x)},${normalizeRoutingCoordinate(point.y)}`;
}

function parseRoutingPointKey(key: string): FlowEdgeWaypoint {
  const [x = '0', y = '0'] = key.split(',');
  return { x: Number(x), y: Number(y) };
}

function getRouteStateKey(pointKey: string, orientation: RouteOrientation | 'start'): string {
  return `${pointKey}|${orientation}`;
}

function parseRouteStateKey(stateKey: string): {
  pointKey: string;
  orientation: RouteOrientation | 'start';
} {
  const [pointKey = '', orientation = 'start'] = stateKey.split('|');
  return {
    pointKey,
    orientation: orientation as RouteOrientation | 'start',
  };
}

function findOrthogonalRoute(args: {
  edge: FlowCanvasEdge;
  sourceOutset: FlowEdgeWaypoint;
  targetOutset: FlowEdgeWaypoint;
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  nodes: FlowCanvasNode[];
  stages: FlowStage[];
  direction: FlowStageLayoutDirection;
  reservedSegments: RouteSegment[];
  debugCandidate?: DebugRouteCandidate | undefined;
}): RouteSearchResult | undefined {
  const {
    edge,
    sourceOutset,
    targetOutset,
    sourceNode,
    targetNode,
    nodes,
    stages,
    direction,
    reservedSegments,
    debugCandidate,
  } = args;
  const obstacles = getRoutingObstacleRects(nodes, sourceNode, targetNode);
  const simpleRoute = findSimpleOrthogonalRoute({
    edge,
    sourceOutset,
    targetOutset,
    obstacles,
    reservedSegments,
    debugCandidate,
  });
  const { xValues, yValues } = buildRoutingCoordinates({
    sourceOutset,
    targetOutset,
    nodes,
    obstacles,
    reservedSegments,
    stages,
    direction,
  });
  const pointKeys = new Set<string>();
  for (const x of xValues) {
    for (const y of yValues) {
      pointKeys.add(getRoutingPointKey({ x, y }));
    }
  }
  const startKey = getRoutingPointKey(sourceOutset);
  const targetKey = getRoutingPointKey(targetOutset);
  pointKeys.add(startKey);
  pointKeys.add(targetKey);

  const getNeighborKeys = (point: FlowEdgeWaypoint): string[] => {
    const xIndex = xValues.findIndex((value) => Math.abs(value - point.x) <= 0.01);
    const yIndex = yValues.findIndex((value) => Math.abs(value - point.y) <= 0.01);
    const neighbors: string[] = [];
    if (xIndex >= 0) {
      for (const nextIndex of [xIndex - 1, xIndex + 1]) {
        const nextX = xValues[nextIndex];
        if (typeof nextX === 'number') {
          neighbors.push(getRoutingPointKey({ x: nextX, y: point.y }));
        }
      }
    }
    if (yIndex >= 0) {
      for (const nextIndex of [yIndex - 1, yIndex + 1]) {
        const nextY = yValues[nextIndex];
        if (typeof nextY === 'number') {
          neighbors.push(getRoutingPointKey({ x: point.x, y: nextY }));
        }
      }
    }
    return neighbors.filter((key) => pointKeys.has(key));
  };

  const getClearNeighborKeys = (point: FlowEdgeWaypoint): string[] =>
    getNeighborKeys(point).filter((neighborKey) => {
      const neighbor = parseRoutingPointKey(neighborKey);
      const nextOrientation = getSegmentOrientation(point, neighbor);
      return Boolean(nextOrientation) && !doesSegmentIntersectAnyRect(point, neighbor, obstacles);
    });

  const startNeighborCount = getClearNeighborKeys(parseRoutingPointKey(startKey)).length;
  const targetNeighborCount = getClearNeighborKeys(parseRoutingPointKey(targetKey)).length;
  const routeGraphDebug: Record<string, unknown> = {
    xCount: xValues.length,
    yCount: yValues.length,
    xRange: `${formatDebugNumber(xValues[0])}..${formatDebugNumber(xValues[xValues.length - 1])}`,
    yRange: `${formatDebugNumber(yValues[0])}..${formatDebugNumber(yValues[yValues.length - 1])}`,
    startKey,
    targetKey,
    startNeighborCount,
    targetNeighborCount,
    obstacleCount: obstacles.length,
    reservedSegmentCount: reservedSegments.length,
  };

  const queue = new RoutePriorityQueue<string>();
  const startState = getRouteStateKey(startKey, 'start');
  const distanceByState = new Map<string, number>([[startState, 0]]);
  const previousByState = new Map<string, string>();
  queue.push(startState, 0);
  let bestTargetState: string | undefined;
  let visitedStateCount = 0;

  while (true) {
    const current = queue.pop();
    if (!current) {
      break;
    }
    const currentDistance = distanceByState.get(current.value);
    if (typeof currentDistance !== 'number' || current.priority > currentDistance) {
      continue;
    }
    visitedStateCount += 1;
    const { pointKey, orientation } = parseRouteStateKey(current.value);
    if (pointKey === targetKey) {
      bestTargetState = current.value;
      break;
    }
    const point = parseRoutingPointKey(pointKey);
    for (const neighborKey of getClearNeighborKeys(point)) {
      const neighbor = parseRoutingPointKey(neighborKey);
      const nextOrientation = getSegmentOrientation(point, neighbor);
      if (!nextOrientation) {
        continue;
      }
      const segment: RouteSegment = { start: point, end: neighbor, edgeId: edge.id };
      const bendCost =
        orientation !== 'start' && orientation !== nextOrientation ? EDGE_BEND_PENALTY : 0;
      const segmentCost =
        getSegmentLength(point, neighbor) +
        bendCost +
        scoreSegmentAgainstReserved(segment, reservedSegments);
      const nextState = getRouteStateKey(neighborKey, nextOrientation);
      const nextDistance = currentDistance + segmentCost;
      if (nextDistance < (distanceByState.get(nextState) ?? Number.POSITIVE_INFINITY)) {
        distanceByState.set(nextState, nextDistance);
        previousByState.set(nextState, current.value);
        queue.push(nextState, nextDistance);
      }
    }
  }

  routeGraphDebug.visitedStateCount = visitedStateCount;
  if (debugCandidate) {
    debugCandidate.routeGraph = routeGraphDebug;
  }

  if (!bestTargetState) {
    const failReason =
      startNeighborCount <= 0
        ? 'no-start-neighbor'
        : targetNeighborCount <= 0
          ? 'no-target-neighbor'
          : simpleRoute
            ? 'graph-unreachable-simple-available'
            : 'no-target-reachable';
    routeGraphDebug.failReason = failReason;
    if (debugCandidate) {
      debugCandidate.failReason = failReason;
    }
    if (simpleRoute) {
      if (debugCandidate) {
        debugCandidate.routeKind = 'simple-after-graph-fail';
      }
      simpleRoute.debug = {
        ...(simpleRoute.debug ?? { simpleRoutes: [] }),
        kind: 'simple',
        failReason,
        routeGraph: routeGraphDebug,
      };
    }
    return simpleRoute;
  }
  const pointPathKeys: string[] = [];
  let cursor: string | undefined = bestTargetState;
  while (cursor) {
    const { pointKey } = parseRouteStateKey(cursor);
    pointPathKeys.push(pointKey);
    cursor = previousByState.get(cursor);
  }
  const points = dedupeWaypoints(pointPathKeys.reverse().map(parseRoutingPointKey));
  const score =
    distanceByState.get(bestTargetState) ??
    points.reduce((sum, point, index) => {
      const previous = points[index - 1];
      return previous ? sum + getSegmentLength(previous, point) : sum;
    }, 0);
  const routedRoute: RouteSearchResult = {
    waypoints: points,
    score,
    debug: {
      kind: 'graph',
      simpleRoutes: simpleRoute?.debug?.simpleRoutes ?? [],
      routeGraph: routeGraphDebug,
    },
  };
  if (simpleRoute && simpleRoute.score < routedRoute.score) {
    if (debugCandidate) {
      debugCandidate.routeKind = 'simple';
    }
    return simpleRoute;
  }
  if (debugCandidate) {
    debugCandidate.routeKind = 'graph';
  }
  return routedRoute;
}

function getCheapPortPairScore(args: {
  edge: FlowCanvasEdge;
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  sourceCandidate: RoutePortCandidate;
  targetCandidate: RoutePortCandidate;
  direction: FlowStageLayoutDirection;
  analysis: WorkflowLayoutAnalysis;
}): number {
  const { edge, sourceNode, targetNode, sourceCandidate, targetCandidate, direction, analysis } =
    args;
  let score =
    getSegmentLength(sourceCandidate.outset, targetCandidate.outset) +
    scorePreferredFlowDirectionPorts({
      sourceNode,
      targetNode,
      sourceSide: sourceCandidate.port.side,
      targetSide: targetCandidate.port.side,
      direction,
    });
  if (
    isSameLayerOpposingCandidate({
      sourceNode,
      targetNode,
      sourceSide: sourceCandidate.port.side,
      targetSide: targetCandidate.port.side,
      direction,
    })
  ) {
    score -= EDGE_SAME_LAYER_BONUS;
  }
  if ((analysis.incomingCountByNodeId.get(edge.target) ?? 0) > 1) {
    score += sourceCandidate.port.side === getMainSourcePortSide(direction) ? -240 : 320;
    score += targetCandidate.port.side === getMainTargetPortSide(direction) ? -240 : 320;
  }
  if (sourceCandidate.port.side === getOppositePortSide(targetCandidate.port.side)) {
    score -= 180;
  }
  return score;
}

function getClosestRoutePortCandidate(
  candidates: RoutePortCandidate[],
  side: FlowNodePortSide,
  preferredOffset = 0.5,
): RoutePortCandidate | undefined {
  return candidates
    .filter((candidate) => candidate.port.side === side)
    .sort(
      (left, right) =>
        Math.abs(left.port.offset - preferredOffset) -
        Math.abs(right.port.offset - preferredOffset),
    )[0];
}

function getRouteCandidatePairKey(
  sourceCandidate: RoutePortCandidate,
  targetCandidate: RoutePortCandidate,
): string {
  return [
    sourceCandidate.port.side,
    sourceCandidate.port.offset.toFixed(3),
    targetCandidate.port.side,
    targetCandidate.port.offset.toFixed(3),
  ].join('|');
}

function buildRouteCandidatePairs(args: {
  edge: FlowCanvasEdge;
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  sourceCandidates: RoutePortCandidate[];
  targetCandidates: RoutePortCandidate[];
  direction: FlowStageLayoutDirection;
  analysis: WorkflowLayoutAnalysis;
}): Array<{ sourceCandidate: RoutePortCandidate; targetCandidate: RoutePortCandidate }> {
  const { edge, sourceNode, targetNode, sourceCandidates, targetCandidates, direction, analysis } =
    args;
  const pairs: Array<{
    sourceCandidate: RoutePortCandidate;
    targetCandidate: RoutePortCandidate;
    score: number;
  }> = [];
  for (const sourceCandidate of sourceCandidates) {
    for (const targetCandidate of targetCandidates) {
      pairs.push({
        sourceCandidate,
        targetCandidate,
        score: getCheapPortPairScore({
          edge,
          sourceNode,
          targetNode,
          sourceCandidate,
          targetCandidate,
          direction,
          analysis,
        }),
      });
    }
  }
  const sortedPairs = pairs.sort((left, right) => left.score - right.score);
  const protectedPairs: Array<{
    sourceCandidate: RoutePortCandidate;
    targetCandidate: RoutePortCandidate;
  }> = [];
  const addProtectedPair = (
    sourceSide: FlowNodePortSide,
    targetSide: FlowNodePortSide,
    sourceOffset?: number,
    targetOffset?: number,
  ) => {
    const sourceCandidate = getClosestRoutePortCandidate(
      sourceCandidates,
      sourceSide,
      sourceOffset,
    );
    const targetCandidate = getClosestRoutePortCandidate(
      targetCandidates,
      targetSide,
      targetOffset,
    );
    if (sourceCandidate && targetCandidate) {
      protectedPairs.push({ sourceCandidate, targetCandidate });
    }
  };
  const sourceExistingPort = sourceCandidates[0]?.port;
  const targetExistingPort = targetCandidates[0]?.port;
  if (sourceExistingPort && targetExistingPort) {
    addProtectedPair(
      sourceExistingPort.side,
      targetExistingPort.side,
      sourceExistingPort.offset,
      targetExistingPort.offset,
    );
  }
  const axisDelta = getAxisDelta(sourceNode, targetNode, direction);
  const flowPreferred =
    axisDelta >= 0 ? getDownstreamPortSides(direction) : getUpstreamPortSides(direction);
  addProtectedPair(flowPreferred.sourceSide, flowPreferred.targetSide);

  if (isSameFlowLayer(sourceNode, targetNode, direction)) {
    const sourceSide = getSidePreferredByPeer(sourceNode, targetNode, direction);
    addProtectedPair(sourceSide, getOppositePortSide(sourceSide));
  }
  if (
    targetNode.data.nodeType === 'end' ||
    (analysis.incomingCountByNodeId.get(edge.target) ?? 0) > 1
  ) {
    addProtectedPair(flowPreferred.sourceSide, flowPreferred.targetSide);
  }

  const selectedPairs: Array<{
    sourceCandidate: RoutePortCandidate;
    targetCandidate: RoutePortCandidate;
  }> = [];
  const selectedKeys = new Set<string>();
  const addPair = (pair: {
    sourceCandidate: RoutePortCandidate;
    targetCandidate: RoutePortCandidate;
  }) => {
    const key = getRouteCandidatePairKey(pair.sourceCandidate, pair.targetCandidate);
    if (selectedKeys.has(key)) {
      return;
    }
    selectedKeys.add(key);
    selectedPairs.push(pair);
  };
  protectedPairs.forEach(addPair);
  sortedPairs
    .sort((left, right) => left.score - right.score)
    .slice(0, Math.max(0, EDGE_ROUTE_PAIR_LIMIT - selectedPairs.length))
    .forEach(({ sourceCandidate, targetCandidate }) =>
      addPair({ sourceCandidate, targetCandidate }),
    );
  return selectedPairs;
}

function getCompleteRoutePoints(attempt: RouteAttempt): FlowEdgeWaypoint[] {
  return dedupeWaypoints([attempt.sourceAnchor, ...attempt.waypoints, attempt.targetAnchor]);
}

function isTargetSharedDownstream(args: {
  edge: FlowCanvasEdge;
  nodeById: Map<string, FlowCanvasNode>;
  analysis: WorkflowLayoutAnalysis;
  direction: FlowStageLayoutDirection;
}): boolean {
  const { edge, nodeById, analysis, direction } = args;
  const targetNode = nodeById.get(edge.target);
  const incomingEdges = analysis.incomingEdgesByNodeId.get(edge.target) ?? [];
  if (!targetNode || incomingEdges.length <= 1) {
    return false;
  }
  if (targetNode.data.nodeType === 'end') {
    return true;
  }
  return incomingEdges.every((incomingEdge) => {
    const sourceNode = nodeById.get(incomingEdge.source);
    return sourceNode
      ? getAxisDelta(sourceNode, targetNode, direction) > SAME_AXIS_TOLERANCE
      : false;
  });
}

function scoreSiblingBridgeBand(args: {
  edge: FlowCanvasEdge;
  points: FlowEdgeWaypoint[];
  nodeById: Map<string, FlowCanvasNode>;
  analysis: WorkflowLayoutAnalysis;
  direction: FlowStageLayoutDirection;
}): number {
  const { edge, points, nodeById, analysis, direction } = args;
  if (!isTargetSharedDownstream({ edge, nodeById, analysis, direction })) {
    return 0;
  }
  const sourceNodes = (analysis.incomingEdgesByNodeId.get(edge.target) ?? [])
    .map((incomingEdge) => nodeById.get(incomingEdge.source))
    .filter(
      (node): node is FlowCanvasNode =>
        typeof node !== 'undefined' && isRealFlowNodeType(node.data.nodeType),
    );
  if (sourceNodes.length <= 1) {
    return 0;
  }
  let score = 0;
  if (direction === 'horizontal') {
    const rightBoundary =
      Math.max(...sourceNodes.map((node) => node.position.x + getNodeWidth(node))) +
      EDGE_NODE_CLEARANCE;
    for (const segment of getRouteSegments(edge.id, points)) {
      if (
        getSegmentOrientation(segment.start, segment.end) === 'vertical' &&
        Math.max(segment.start.x, segment.end.x) < rightBoundary
      ) {
        score += EDGE_SIBLING_BRIDGE_BAND_PENALTY;
      }
    }
    return score;
  }
  const bottomBoundary =
    Math.max(...sourceNodes.map((node) => node.position.y + getNodeHeight(node))) +
    EDGE_NODE_CLEARANCE;
  for (const segment of getRouteSegments(edge.id, points)) {
    if (
      getSegmentOrientation(segment.start, segment.end) === 'horizontal' &&
      Math.max(segment.start.y, segment.end.y) < bottomBoundary
    ) {
      score += EDGE_SIBLING_BRIDGE_BAND_PENALTY;
    }
  }
  return score;
}

function scoreCompleteRoutePath(args: {
  edge: FlowCanvasEdge;
  attempt: RouteAttempt;
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  nodes: FlowCanvasNode[];
  reservedSegments: RouteSegment[];
  nodeById: Map<string, FlowCanvasNode>;
  analysis: WorkflowLayoutAnalysis;
  direction: FlowStageLayoutDirection;
}): number {
  const {
    edge,
    attempt,
    sourceNode,
    targetNode,
    nodes,
    reservedSegments,
    nodeById,
    analysis,
    direction,
  } = args;
  const obstacles = getRoutingObstacleRects(nodes, sourceNode, targetNode);
  const points = getCompleteRoutePoints(attempt);
  let score = attempt.fallback ? EDGE_FALLBACK_ROUTE_PENALTY : 0;
  let previousOrientation: RouteOrientation | undefined;
  for (const segment of getRouteSegments(edge.id, points)) {
    const orientation = getSegmentOrientation(segment.start, segment.end);
    score += getSegmentLength(segment.start, segment.end);
    if (previousOrientation && orientation && previousOrientation !== orientation) {
      score += EDGE_BEND_PENALTY;
    }
    if (doesSegmentIntersectAnyRect(segment.start, segment.end, obstacles)) {
      score += EDGE_COMPLETE_PATH_OBSTRUCTION_PENALTY;
    }
    score += scoreSegmentAgainstReserved(segment, reservedSegments);
    previousOrientation = orientation ?? previousOrientation;
  }
  score += scoreSiblingBridgeBand({ edge, points, nodeById, analysis, direction });
  return score;
}

function scoreAutoPortDeviation(
  candidatePort: FlowNodePort,
  existingPort: FlowNodePort | undefined,
): number {
  if (!existingPort || existingPort.mode === 'manual') {
    return 0;
  }
  let score = Math.abs(candidatePort.offset - existingPort.offset) * 6000;
  if (candidatePort.side !== existingPort.side) {
    score += 20000;
  }
  return score;
}

function scoreRouteAttempt(args: {
  edge: FlowCanvasEdge;
  attempt: RouteAttempt;
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  nodes: FlowCanvasNode[];
  reservedSegments: RouteSegment[];
  nodeById: Map<string, FlowCanvasNode>;
  analysis: WorkflowLayoutAnalysis;
  direction: FlowStageLayoutDirection;
}): number {
  const {
    edge,
    attempt,
    sourceNode,
    targetNode,
    nodes,
    reservedSegments,
    nodeById,
    analysis,
    direction,
  } = args;
  let score = scoreCompleteRoutePath({
    edge,
    attempt,
    sourceNode,
    targetNode,
    nodes,
    reservedSegments,
    nodeById,
    analysis,
    direction,
  });
  const axisDelta = getAxisDelta(sourceNode, targetNode, direction);
  const downstreamSides = getDownstreamPortSides(direction);
  const upstreamSides = getUpstreamPortSides(direction);
  const preferred = axisDelta >= 0 ? downstreamSides : upstreamSides;
  if (!isSameFlowLayer(sourceNode, targetNode, direction)) {
    if (attempt.sourcePort.side !== preferred.sourceSide) {
      score += EDGE_REVERSE_FLOW_PENALTY;
    }
    if (attempt.targetPort.side !== preferred.targetSide) {
      score += EDGE_REVERSE_FLOW_PENALTY;
    }
  }
  if (
    isSameLayerOpposingCandidate({
      sourceNode,
      targetNode,
      sourceSide: attempt.sourcePort.side,
      targetSide: attempt.targetPort.side,
      direction,
    })
  ) {
    score -= EDGE_SAME_LAYER_BONUS;
  }
  if (sourceNode.data.nodeType === 'branch' && edge.source === sourceNode.id) {
    const existingOffset = sourceNode.data.ports?.find(
      (port) => port.id === attempt.sourcePort.id,
    )?.offset;
    if (typeof existingOffset === 'number') {
      score += Math.abs(existingOffset - attempt.sourcePort.offset) * 600;
    }
  }
  return score;
}

function getFallbackRouteAttempt(args: {
  edge: FlowCanvasEdge;
  edges: FlowCanvasEdge[];
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  sourcePort: FlowNodePort;
  targetPort: FlowNodePort;
  nodeById: Map<string, FlowCanvasNode>;
  direction: FlowStageLayoutDirection;
}): RouteAttempt {
  const { edge, edges, sourceNode, targetNode, sourcePort, targetPort, nodeById, direction } = args;
  const waypoints = buildOrthogonalWaypoints({
    edge,
    edges,
    sourceNode,
    targetNode,
    sourcePort,
    targetPort,
    nodeById,
    direction,
  });
  return {
    sourcePort,
    targetPort,
    sourceAnchor: getPortAnchor(sourceNode, sourcePort),
    targetAnchor: getPortAnchor(targetNode, targetPort),
    waypoints,
    score: waypoints.reduce((sum, point, index) => {
      const previous = waypoints[index - 1];
      return previous ? sum + getSegmentLength(previous, point) : sum;
    }, 0),
    fallback: true,
  };
}

function routeEdgeGlobally(args: {
  edge: FlowCanvasEdge;
  edges: FlowCanvasEdge[];
  sourceNode: FlowCanvasNode;
  targetNode: FlowCanvasNode;
  nodes: FlowCanvasNode[];
  stages: FlowStage[];
  stageByCode: Map<string, FlowStage>;
  nodeById: Map<string, FlowCanvasNode>;
  direction: FlowStageLayoutDirection;
  analysis: WorkflowLayoutAnalysis;
  reservedSegments: RouteSegment[];
  debugRun?: AutoLayoutDebugRun | undefined;
}): RouteAttempt | undefined {
  const {
    edge,
    edges,
    sourceNode,
    targetNode,
    nodes,
    stages,
    stageByCode,
    nodeById,
    direction,
    analysis,
    reservedSegments,
    debugRun,
  } = args;
  const sourcePortId = getPortId(edge, edge.source, 'source');
  const targetPortId = getPortId(edge, edge.target, 'target');
  const sourceExistingPort = sourceNode.data.ports?.find((port) => port.id === sourcePortId);
  const targetExistingPort = targetNode.data.ports?.find((port) => port.id === targetPortId);
  const sourceCandidates = buildRoutingPortCandidates({
    edge,
    node: sourceNode,
    peer: targetNode,
    kind: 'source',
    ...(sourceExistingPort ? { existingPort: sourceExistingPort } : {}),
  });
  const targetCandidates = buildRoutingPortCandidates({
    edge,
    node: targetNode,
    peer: sourceNode,
    kind: 'target',
    ...(targetExistingPort ? { existingPort: targetExistingPort } : {}),
  });
  if (sourceCandidates.length === 0 || targetCandidates.length === 0) {
    return undefined;
  }

  const routeObstacles = getRoutingObstacleRects(nodes, sourceNode, targetNode);
  const debugDetail =
    debugRun &&
    (() => {
      const sourceIdeal = getCenterlinePortPosition(sourceNode, targetNode, 'source', direction);
      const targetIdeal = getCenterlinePortPosition(targetNode, sourceNode, 'target', direction);
      const sourceRelative = getRelativePortPosition(sourceNode, targetNode, 'source', direction);
      const targetRelative = getRelativePortPosition(targetNode, sourceNode, 'target', direction);
      const detail: DebugEdgeDetail = {
        edgeId: edge.id,
        relation: `${getDebugNodeLabel(sourceNode)} -> ${getDebugNodeLabel(targetNode)}`,
        sourceNode: buildDebugNodeSummary(sourceNode),
        targetNode: buildDebugNodeSummary(targetNode),
        existingPorts: {
          source: formatDebugPort(sourceExistingPort),
          target: formatDebugPort(targetExistingPort),
        },
        idealPorts: {
          source: `${sourceIdeal.side}:${formatDebugNumber(sourceIdeal.offset)}`,
          target: `${targetIdeal.side}:${formatDebugNumber(targetIdeal.offset)}`,
        },
        relativePorts: {
          source: `${sourceRelative.side}:${formatDebugNumber(sourceRelative.offset)}`,
          target: `${targetRelative.side}:${formatDebugNumber(targetRelative.offset)}`,
        },
        sourceCandidates: sourceCandidates.map(buildDebugPortPoint),
        targetCandidates: targetCandidates.map(buildDebugPortPoint),
        obstacles: buildDebugObstacleRows(nodes, sourceNode, targetNode),
        reservedSegmentsBefore: getDebugReservedSegmentRows(reservedSegments),
        candidates: [],
      };
      debugRun.edges[edge.id] = detail;
      debugRun.edgeOrder.push(edge.id);
      return detail;
    })();

  const debugEnabled = isWorkflowAutoLayoutDebugEnabled();
  const convexRoute = buildCenterlineConvexRouteAttempt({
    edge,
    sourceNode,
    targetNode,
    nodes,
    stageByCode,
    nodeById,
    analysis,
    direction,
    reservedSegments,
  });
  if (debugDetail) {
    const convexAttempt = convexRoute.attempt;
    debugDetail.relativeConvex = {
      result: convexAttempt ? 'accepted' : 'rejected',
      failReason: convexRoute.failReason,
      ...(convexAttempt
        ? {
            ports: `${formatDebugPort(convexAttempt.sourcePort)} -> ${formatDebugPort(
              convexAttempt.targetPort,
            )}`,
            sourceAnchor: formatDebugPoint(convexAttempt.sourceAnchor),
            targetAnchor: formatDebugPoint(convexAttempt.targetAnchor),
            score: formatDebugNumber(convexAttempt.score),
            waypoints: formatDebugWaypoints(convexAttempt.waypoints),
            visibleSegments: buildDebugVisibleSegmentRows({
              edge,
              points: getCompleteRoutePoints(convexAttempt),
              obstacles: routeObstacles,
              reservedSegments,
            }),
          }
        : {}),
    };
  }
  if (debugEnabled) {
    debugAutoLayoutTable(
      `[workflow:auto-layout] relative convex ${edge.id}: ${getDebugNodeLabel(
        sourceNode,
      )} -> ${getDebugNodeLabel(targetNode)}`,
      [
        {
          result: convexRoute.attempt ? 'accepted' : 'rejected',
          failReason: convexRoute.failReason,
          ports: convexRoute.attempt
            ? `${formatDebugPort(convexRoute.attempt.sourcePort)} -> ${formatDebugPort(
                convexRoute.attempt.targetPort,
              )}`
            : '',
          score: convexRoute.attempt ? formatDebugNumber(convexRoute.attempt.score) : '',
          waypoints: convexRoute.attempt ? formatDebugWaypoints(convexRoute.attempt.waypoints) : '',
        },
      ],
    );
  }
  if (convexRoute.attempt) {
    if (debugDetail) {
      debugDetail.selected = {
        routeKind: 'relative-convex',
        ports: `${formatDebugPort(convexRoute.attempt.sourcePort)} -> ${formatDebugPort(
          convexRoute.attempt.targetPort,
        )}`,
        sourceAnchor: formatDebugPoint(convexRoute.attempt.sourceAnchor),
        targetAnchor: formatDebugPoint(convexRoute.attempt.targetAnchor),
        score: formatDebugNumber(convexRoute.attempt.score),
        waypoints: formatDebugWaypoints(convexRoute.attempt.waypoints),
        visibleSegments: buildDebugVisibleSegmentRows({
          edge,
          points: getCompleteRoutePoints(convexRoute.attempt),
          obstacles: routeObstacles,
          reservedSegments,
        }),
      };
    }
    return convexRoute.attempt;
  }
  const debugCandidateRows: Array<Record<string, unknown>> = [];
  let bestAttempt: RouteAttempt | undefined;
  let bestDebugCandidate: DebugRouteCandidate | undefined;
  const routeCandidatePairs = buildRouteCandidatePairs({
    edge,
    sourceNode,
    targetNode,
    sourceCandidates,
    targetCandidates,
    direction,
    analysis,
  });
  for (const [
    candidateIndex,
    { sourceCandidate, targetCandidate },
  ] of routeCandidatePairs.entries()) {
    const cheapScore = getCheapPortPairScore({
      edge,
      sourceNode,
      targetNode,
      sourceCandidate,
      targetCandidate,
      direction,
      analysis,
    });
    const candidateDebugDetail = debugDetail;
    const debugCandidate: DebugRouteCandidate | undefined = candidateDebugDetail
      ? {
          index: candidateIndex,
          source: buildDebugPortPoint(sourceCandidate),
          target: buildDebugPortPoint(targetCandidate),
          cheapScore,
          result: 'no-route',
        }
      : undefined;
    if (debugCandidate) {
      candidateDebugDetail?.candidates.push(debugCandidate);
    }
    const route = findOrthogonalRoute({
      edge,
      sourceOutset: sourceCandidate.outset,
      targetOutset: targetCandidate.outset,
      sourceNode,
      targetNode,
      nodes,
      stages,
      direction,
      reservedSegments,
      ...(debugCandidate ? { debugCandidate } : {}),
    });
    if (!route) {
      if (debugEnabled) {
        debugCandidateRows.push({
          edge: edge.id,
          sourcePort: formatDebugPort(sourceCandidate.port),
          targetPort: formatDebugPort(targetCandidate.port),
          result: 'no-route',
          failReason: debugCandidate?.failReason,
        });
      }
      continue;
    }
    const attempt: RouteAttempt = {
      sourcePort: sourceCandidate.port,
      targetPort: targetCandidate.port,
      sourceAnchor: sourceCandidate.anchor,
      targetAnchor: targetCandidate.anchor,
      waypoints: clampSameStageWaypoints({
        waypoints: dedupeWaypoints(route.waypoints),
        sourceNode,
        targetNode,
        stageByCode,
        direction,
      }),
      score: route.score,
    };
    const score = scoreRouteAttempt({
      edge,
      attempt,
      sourceNode,
      targetNode,
      nodes,
      reservedSegments,
      nodeById,
      analysis,
      direction,
    });
    const portDeviationScore =
      scoreAutoPortDeviation(sourceCandidate.port, sourceExistingPort) +
      (isTargetSharedDownstream({ edge, nodeById, analysis, direction })
        ? 0
        : scoreAutoPortDeviation(targetCandidate.port, targetExistingPort));
    const totalScore = score + portDeviationScore;
    if (debugCandidate) {
      debugCandidate.result = 'routed';
      debugCandidate.routeKind = debugCandidate.routeKind ?? route.debug?.kind;
      debugCandidate.routeScore = score;
      debugCandidate.deviationScore = portDeviationScore;
      debugCandidate.totalScore = totalScore;
      debugCandidate.routeWaypoints = formatDebugWaypoints(attempt.waypoints);
      debugCandidate.routeGraph = route.debug?.routeGraph ?? debugCandidate.routeGraph;
      debugCandidate.simpleRoutes = route.debug?.simpleRoutes ?? debugCandidate.simpleRoutes;
      debugCandidate.failReason = route.debug?.failReason ?? debugCandidate.failReason;
      debugCandidate.visibleSegments = buildDebugVisibleSegmentRows({
        edge,
        points: getCompleteRoutePoints(attempt),
        obstacles: routeObstacles,
        reservedSegments,
      });
    }
    if (debugEnabled) {
      debugCandidateRows.push({
        edge: edge.id,
        sourcePort: formatDebugPort(sourceCandidate.port),
        targetPort: formatDebugPort(targetCandidate.port),
        routeScore: formatDebugNumber(score),
        deviation: formatDebugNumber(portDeviationScore),
        totalScore: formatDebugNumber(totalScore),
        waypoints: formatDebugWaypoints(attempt.waypoints),
        routeKind: debugCandidate?.routeKind ?? route.debug?.kind,
      });
    }
    if (!bestAttempt || totalScore < bestAttempt.score) {
      bestAttempt = { ...attempt, score: totalScore };
      bestDebugCandidate = debugCandidate;
    }
  }

  if (debugEnabled && debugCandidateRows.length > 0) {
    debugAutoLayoutTable(
      `[workflow:auto-layout] route candidates ${edge.id}: ${getDebugNodeLabel(sourceNode)} -> ${getDebugNodeLabel(targetNode)}`,
      debugCandidateRows
        .sort(
          (left, right) =>
            Number(left.totalScore ?? Number.POSITIVE_INFINITY) -
            Number(right.totalScore ?? Number.POSITIVE_INFINITY),
        )
        .slice(0, 16),
    );
  }

  if (bestAttempt) {
    if (bestDebugCandidate) {
      bestDebugCandidate.selected = true;
    }
    if (debugDetail) {
      debugDetail.selected = {
        ports: `${formatDebugPort(bestAttempt.sourcePort)} -> ${formatDebugPort(bestAttempt.targetPort)}`,
        sourceAnchor: formatDebugPoint(bestAttempt.sourceAnchor),
        targetAnchor: formatDebugPoint(bestAttempt.targetAnchor),
        score: formatDebugNumber(bestAttempt.score),
        waypoints: formatDebugWaypoints(bestAttempt.waypoints),
        visibleSegments: buildDebugVisibleSegmentRows({
          edge,
          points: getCompleteRoutePoints(bestAttempt),
          obstacles: routeObstacles,
          reservedSegments,
        }),
      };
    }
    return bestAttempt;
  }
  const fallbackAttempt = getFallbackRouteAttempt({
    edge,
    edges,
    sourceNode,
    targetNode,
    sourcePort: sourceCandidates[0]!.port,
    targetPort: targetCandidates[0]!.port,
    nodeById,
    direction,
  });
  const clampedFallbackAttempt: RouteAttempt = {
    ...fallbackAttempt,
    waypoints: clampSameStageWaypoints({
      waypoints: fallbackAttempt.waypoints,
      sourceNode,
      targetNode,
      stageByCode,
      direction,
    }),
  };
  const fallbackScore = scoreRouteAttempt({
    edge,
    attempt: clampedFallbackAttempt,
    sourceNode,
    targetNode,
    nodes,
    reservedSegments,
    nodeById,
    analysis,
    direction,
  });
  if (debugEnabled) {
    debugAutoLayoutTable(
      `[workflow:auto-layout] route fallback ${edge.id}: ${getDebugNodeLabel(sourceNode)} -> ${getDebugNodeLabel(targetNode)}`,
      [
        {
          edge: edge.id,
          sourcePort: formatDebugPort(clampedFallbackAttempt.sourcePort),
          targetPort: formatDebugPort(clampedFallbackAttempt.targetPort),
          score: formatDebugNumber(fallbackScore),
          waypoints: formatDebugWaypoints(clampedFallbackAttempt.waypoints),
        },
      ],
    );
  }
  if (debugDetail) {
    debugDetail.fallback = {
      ports: `${formatDebugPort(clampedFallbackAttempt.sourcePort)} -> ${formatDebugPort(clampedFallbackAttempt.targetPort)}`,
      sourceAnchor: formatDebugPoint(clampedFallbackAttempt.sourceAnchor),
      targetAnchor: formatDebugPoint(clampedFallbackAttempt.targetAnchor),
      score: formatDebugNumber(fallbackScore),
      waypoints: formatDebugWaypoints(clampedFallbackAttempt.waypoints),
      visibleSegments: buildDebugVisibleSegmentRows({
        edge,
        points: getCompleteRoutePoints(clampedFallbackAttempt),
        obstacles: routeObstacles,
        reservedSegments,
      }),
    };
  }
  return {
    ...clampedFallbackAttempt,
    score: fallbackScore,
  };
}

function getEdgeRoutingPriority(
  edge: FlowCanvasEdge,
  nodeById: Map<string, FlowCanvasNode>,
  analysis: WorkflowLayoutAnalysis,
): number {
  const sourceNode = nodeById.get(edge.source);
  const targetNode = nodeById.get(edge.target);
  if (
    sourceNode &&
    targetNode &&
    analysis.spineNodeIds.has(sourceNode.id) &&
    analysis.spineNodeIds.has(targetNode.id)
  ) {
    return 0;
  }
  if (sourceNode?.data.nodeType === 'branch') {
    return 1;
  }
  if (
    targetNode?.data.nodeType === 'end' ||
    (analysis.incomingCountByNodeId.get(edge.target) ?? 0) > 1
  ) {
    return 3;
  }
  return 2;
}

function sortEdgesForRouting(
  edges: FlowCanvasEdge[],
  nodeById: Map<string, FlowCanvasNode>,
  analysis: WorkflowLayoutAnalysis,
  direction: FlowStageLayoutDirection,
): FlowCanvasEdge[] {
  return [...edges].sort((left, right) => {
    const priorityDelta =
      getEdgeRoutingPriority(left, nodeById, analysis) -
      getEdgeRoutingPriority(right, nodeById, analysis);
    if (priorityDelta !== 0) {
      return priorityDelta;
    }
    if (left.target === right.target) {
      const leftSource = nodeById.get(left.source);
      const rightSource = nodeById.get(right.source);
      return (
        (leftSource ? getNodeCrossCenter(leftSource, direction) : 0) -
        (rightSource ? getNodeCrossCenter(rightSource, direction) : 0)
      );
    }
    return left.id.localeCompare(right.id);
  });
}

function nudgeBranchLabelPoint(args: {
  labelPoint: FlowEdgeWaypoint | undefined;
  sourceAnchor: FlowEdgeWaypoint;
  routePoints: FlowEdgeWaypoint[];
  nodes: FlowCanvasNode[];
}): FlowEdgeWaypoint | undefined {
  const { labelPoint, sourceAnchor, routePoints, nodes } = args;
  if (!labelPoint) {
    return undefined;
  }
  const labelRect: NodeRect = {
    x: labelPoint.x - 36,
    y: labelPoint.y - 14,
    width: 72,
    height: 28,
  };
  const hitsNode = nodes
    .filter((node) => isRealFlowNodeType(node.data.nodeType))
    .some((node) => doesRectsOverlap(labelRect, getExpandedNodeRect(node, 8)));
  if (!hitsNode) {
    return labelPoint;
  }
  const firstRoutePoint = routePoints[0];
  if (!firstRoutePoint) {
    return labelPoint;
  }
  const deltaX = Math.sign(firstRoutePoint.x - sourceAnchor.x);
  const deltaY = Math.sign(firstRoutePoint.y - sourceAnchor.y);
  return {
    x: labelPoint.x + deltaX * 16,
    y: labelPoint.y + deltaY * 16,
  };
}

function doesRectsOverlap(first: NodeRect, second: NodeRect): boolean {
  return (
    first.x < second.x + second.width &&
    first.x + first.width > second.x &&
    first.y < second.y + second.height &&
    first.y + first.height > second.y
  );
}

function optimizeEdgeRoutesAfterLayout(
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
  direction: FlowStageLayoutDirection,
  stages: FlowStage[] = [],
  debugRun?: AutoLayoutDebugRun | undefined,
): { nodes: FlowCanvasNode[]; edges: FlowCanvasEdge[] } {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const analysis = buildWorkflowLayoutAnalysis(nodes, edges);
  const stageByCode = new Map(
    stages
      .map((stage): [string, FlowStage] | undefined => {
        const stageCode = getFlowStageCode(stage);
        return stageCode ? [stageCode, stage] : undefined;
      })
      .filter((entry): entry is [string, FlowStage] => Boolean(entry)),
  );
  const reservedSegments: RouteSegment[] = [];
  const selectedPortByNodeId = new Map<string, Map<string, FlowNodePort>>();
  const routedEdgeById = new Map<string, FlowCanvasEdge>();
  const addSelectedPort = (nodeId: string, port: FlowNodePort) => {
    const portById = selectedPortByNodeId.get(nodeId) ?? new Map<string, FlowNodePort>();
    portById.set(port.id, port);
    selectedPortByNodeId.set(nodeId, portById);
  };

  for (const edge of sortEdgesForRouting(edges, nodeById, analysis, direction)) {
    const sourceNode = nodeById.get(edge.source);
    const targetNode = nodeById.get(edge.target);
    if (
      !sourceNode ||
      !targetNode ||
      !isRealFlowNodeType(sourceNode.data.nodeType) ||
      !isRealFlowNodeType(targetNode.data.nodeType)
    ) {
      const restData = { ...(edge.data ?? { properties: {} }) };
      delete restData.waypoints;
      delete restData.labelPoint;
      routedEdgeById.set(edge.id, {
        ...edge,
        data: restData,
      });
      continue;
    }
    const routeAttempt = routeEdgeGlobally({
      edge,
      edges,
      sourceNode,
      targetNode,
      nodes,
      stages,
      stageByCode,
      nodeById,
      direction,
      analysis,
      reservedSegments,
      ...(debugRun ? { debugRun } : {}),
    });
    if (!routeAttempt) {
      const restData = { ...(edge.data ?? { properties: {} }) };
      delete restData.waypoints;
      delete restData.labelPoint;
      routedEdgeById.set(edge.id, {
        ...edge,
        data: restData,
      });
      continue;
    }
    addSelectedPort(edge.source, routeAttempt.sourcePort);
    addSelectedPort(edge.target, routeAttempt.targetPort);
    const waypoints = routeAttempt.waypoints;
    const rawLabelPoint = getBranchOutletLabelPoint({
      edge,
      routePoints: waypoints,
      sourceAnchor: routeAttempt.sourceAnchor,
      edges,
      nodeById,
      direction,
    });
    const labelPoint = nudgeBranchLabelPoint({
      labelPoint: rawLabelPoint,
      sourceAnchor: routeAttempt.sourceAnchor,
      routePoints: waypoints,
      nodes,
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
    const nextEdge = {
      ...edge,
      sourceHandle: routeAttempt.sourcePort.id,
      targetHandle: routeAttempt.targetPort.id,
      data: nextData,
    };
    routedEdgeById.set(edge.id, nextEdge);
    reservedSegments.push(
      ...getRouteSegments(edge.id, [
        routeAttempt.sourceAnchor,
        ...waypoints,
        routeAttempt.targetAnchor,
      ]),
    );
  }

  const nextNodes = nodes.map((node) => {
    if (!isRealFlowNodeType(node.data.nodeType)) {
      return node;
    }
    const selectedPortById = selectedPortByNodeId.get(node.id) ?? new Map<string, FlowNodePort>();
    const connectedPortIds = new Set<string>();
    for (const edge of routedEdgeById.values()) {
      if (edge.source === node.id && edge.sourceHandle) {
        connectedPortIds.add(edge.sourceHandle);
      }
      if (edge.target === node.id && edge.targetHandle) {
        connectedPortIds.add(edge.targetHandle);
      }
    }
    const portById = new Map<string, FlowNodePort>();
    for (const [portId, port] of selectedPortById) {
      portById.set(portId, port);
    }
    const ports = spreadAutoPortsOnSameSide(node, [...portById.values()]).filter((port) =>
      connectedPortIds.has(port.id),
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
    edges: edges.map((edge) => routedEdgeById.get(edge.id) ?? edge),
  };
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
  const debugEnabled = isWorkflowAutoLayoutDebugEnabled();
  const debugRun = buildDebugRun({ direction, inputNodes: nodes, inputEdges: edges });
  if (debugEnabled) {
    debugAutoLayoutTable('[workflow:auto-layout] input nodes', buildDebugNodeRows(nodes));
    debugAutoLayoutTable(
      '[workflow:auto-layout] input edges',
      buildDebugEdgeRows(nodes, edges, direction),
    );
  }
  const stageCleanNodes = clearEndNodeStageCodes(nodes);
  const initialPortsLayout = assignAutoPorts(stageCleanNodes, edges, direction);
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
  const rowAlignedNodes = normalizeMainAxisRowSpacing(balancedNodes, direction);
  const stageLayout = fitNodesIntoStages(rowAlignedNodes, stages, direction);
  const designLayout = applyFlowDesignLayout(stageLayout.nodes, stageLayout.stages, direction, {
    compactStages: true,
    preserveStageCodes: true,
  });
  if (debugRun) {
    debugRun.designNodes = buildDebugNodeRows(designLayout.nodes);
  }
  if (debugEnabled) {
    debugAutoLayoutTable(
      '[workflow:auto-layout] design nodes before centerline ports',
      buildDebugNodeRows(designLayout.nodes),
    );
  }
  const finalPortsLayout = assignCenterlinePorts(
    designLayout.nodes,
    initialPortsLayout.edges,
    direction,
  );
  if (debugRun) {
    debugRun.centerlineEdges = buildDebugEdgeRows(
      finalPortsLayout.nodes,
      finalPortsLayout.edges,
      direction,
    );
  }
  if (debugEnabled) {
    debugAutoLayoutTable(
      '[workflow:auto-layout] centerline ports',
      buildDebugEdgeRows(finalPortsLayout.nodes, finalPortsLayout.edges, direction),
    );
  }
  const routedLayout = optimizeEdgeRoutesAfterLayout(
    finalPortsLayout.nodes,
    finalPortsLayout.edges,
    direction,
    designLayout.stages,
    debugRun,
  );
  if (debugRun) {
    debugRun.routedNodes = buildDebugNodeRows(routedLayout.nodes);
    debugRun.routedEdges = buildDebugEdgeRows(routedLayout.nodes, routedLayout.edges, direction);
    publishDebugRun(debugRun);
  }
  if (debugEnabled) {
    debugAutoLayoutTable(
      '[workflow:auto-layout] routed nodes',
      buildDebugNodeRows(routedLayout.nodes),
    );
    debugAutoLayoutTable(
      '[workflow:auto-layout] routed edges',
      buildDebugEdgeRows(routedLayout.nodes, routedLayout.edges, direction),
    );
  }
  return {
    nodes: routedLayout.nodes,
    edges: routedLayout.edges,
    stages: designLayout.stages,
  };
}
