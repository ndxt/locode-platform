import ELK from 'elkjs/lib/elk.bundled.js';
import type { ElkExtendedEdge, ElkNode } from 'elkjs/lib/elk-api';
import {
  FLOW_NODE_TYPES,
  type FlowCanvasEdge,
  type FlowCanvasNode,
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

interface LayoutEndpoint {
  id: string;
  handle?: string | null | undefined;
}

interface AutoLayoutResult {
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  stages: FlowStage[];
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

function buildElkGraph(
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
  direction: FlowStageLayoutDirection,
) {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const children: ElkNode[] = nodes
    .filter((node) => isRealFlowNodeType(node.data.nodeType))
    .map((node) => ({
      id: node.id,
      width: DEFAULT_NODE_WIDTH,
      height: DEFAULT_NODE_HEIGHT,
    }));
  const childIds = new Set(children.map((node) => node.id));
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
      return {
        id: edge.id,
        sources: [source],
        targets: [target],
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

function getAutoPortSide(
  kind: FlowNodePortKind,
  direction: FlowStageLayoutDirection,
): FlowNodePortSide {
  if (direction === 'horizontal') {
    return kind === 'source' ? 'right' : 'left';
  }
  return kind === 'source' ? 'bottom' : 'top';
}

function getNodeCenter(node: FlowCanvasNode): { x: number; y: number } {
  return {
    x: node.position.x + getNodeWidth(node) / 2,
    y: node.position.y + getNodeHeight(node) / 2,
  };
}

function getPortSortValue(
  edge: FlowCanvasEdge,
  node: FlowCanvasNode,
  nodeById: Map<string, FlowCanvasNode>,
  kind: FlowNodePortKind,
  direction: FlowStageLayoutDirection,
): number {
  const peer = nodeById.get(kind === 'source' ? edge.target : edge.source);
  const peerCenter = peer ? getNodeCenter(peer) : getNodeCenter(node);
  return direction === 'horizontal' ? peerCenter.y : peerCenter.x;
}

function assignAutoPorts(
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
      portById.set(entry.id, {
        id: entry.id,
        kind: entry.kind,
        side: getAutoPortSide(entry.kind, direction),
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
              getPortSortValue(left.edge, node, nodeById, kind, direction) -
              getPortSortValue(right.edge, node, nodeById, kind, direction),
          );
        autoEntries.forEach((entry, index) => {
          const port = portById.get(entry.id);
          if (!port) {
            return;
          }
          portById.set(entry.id, {
            ...port,
            offset: Math.max(0.16, Math.min(0.84, (index + 1) / (autoEntries.length + 1))),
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
  const graph = buildElkGraph(nodes, edges, direction);
  const elk = new ELK();
  const layoutedGraph = await elk.layout(graph);
  const layoutedNodes = normalizeLayoutedNodePositions(nodes, layoutedGraph);
  const stageLayout = fitNodesIntoStages(layoutedNodes, stages, direction);
  const designLayout = applyFlowDesignLayout(stageLayout.nodes, stageLayout.stages, direction);
  const portsLayout = assignAutoPorts(designLayout.nodes, edges, direction);
  return {
    nodes: portsLayout.nodes,
    edges: portsLayout.edges,
    stages: designLayout.stages,
  };
}
