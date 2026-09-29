import {
  WORKFLOW_NODE_WIDTH,
  WORKFLOW_NODE_HEIGHT,
  WORKFLOW_COMPACT_DIAMETER,
  isCompactWorkflowNode,
  getWorkflowNodeSize,
  getWorkflowPortAnchor,
} from '@shenbi/workflow-layout';
import {
  FLOW_NODE_TYPES,
  type FlowCanvasEdge,
  type FlowCanvasNode,
  type FlowNodePort,
  type FlowNodePortChangePayload,
  type FlowNodePortKind,
  type FlowNodePortSide,
  type FlowSelection,
  type FlowStageLayoutDirection,
} from './types';
import { buildFlowBranchRouteHandleId } from './flow-branch-routes';

const FLOW_NODE_TYPE_SET = new Set<string>(FLOW_NODE_TYPES);
export const FLOW_NODE_WIDTH = WORKFLOW_NODE_WIDTH;
export const FLOW_NODE_HEIGHT = WORKFLOW_NODE_HEIGHT;
export const FLOW_ROUTE_NODE_DIAMETER = WORKFLOW_COMPACT_DIAMETER;
export const FLOW_BRANCH_HANDLE_SPACING = 16;
const PORT_OFFSET_MIN = 0.08;
const PORT_OFFSET_MAX = 0.92;
export const isCompactFlowNodeType = isCompactWorkflowNode;
export function getFlowNodeFallbackSize(nodeType: string): { width: number; height: number } {
  return getWorkflowNodeSize({ type: nodeType === 'group' ? 'commonly' : nodeType });
}

/** Rendering and routing use the same circle perimeter projection. */
export function getFlowPortHandleStyle(
  port: FlowNodePort,
  nodeType: string,
): { left: string; top: string; right: string; bottom: string; transform: string } {
  const point = getWorkflowPortAnchor({ id: '', type: nodeType, x: 0, y: 0 }, port);
  const borderInset = isCompactWorkflowNode(nodeType) ? 0 : 1;
  return {
    left: `${point.x - borderInset}px`,
    top: `${point.y - borderInset}px`,
    right: 'auto',
    bottom: 'auto',
    transform: 'translate(-50%, -50%)',
  };
}

/**
 * 分支出口以 16px 间距居中；空间不足时整体缩小间距，避免逐点截断产生重合端口。
 */
export function resolveSourceHandleOffset(
  index: number,
  count: number,
  nodeWidth: number = FLOW_ROUTE_NODE_DIAMETER,
): string {
  if (count <= 1) {
    return '50%';
  }
  const center = nodeWidth / 2;
  const maxOffset = Math.max(0, center - 8);
  const spacing = Math.min(FLOW_BRANCH_HANDLE_SPACING, (maxOffset * 2) / (count - 1));
  return `${center + (index - (count - 1) / 2) * spacing}px`;
}

export interface FlowNodePortRenderOptions {
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  selectedElement: FlowSelection;
  direction: FlowStageLayoutDirection;
  preview?: FlowNodePortChangePayload | null | undefined;
}

export interface FlowNodePortRenderState {
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
}

function isRealFlowNode(node: FlowCanvasNode | undefined): node is FlowCanvasNode {
  return Boolean(
    node && typeof node.data.nodeType === 'string' && FLOW_NODE_TYPE_SET.has(node.data.nodeType),
  );
}

export function clampFlowNodePortOffset(offset: number): number {
  if (!Number.isFinite(offset)) {
    return 0.5;
  }
  return Math.max(PORT_OFFSET_MIN, Math.min(PORT_OFFSET_MAX, offset));
}

export function getDefaultFlowNodePortPosition(
  kind: FlowNodePortKind,
  direction: FlowStageLayoutDirection,
): Pick<FlowNodePort, 'side' | 'offset'> {
  if (direction === 'horizontal') {
    return {
      side: kind === 'source' ? 'right' : 'left',
      offset: 0.5,
    };
  }
  return {
    side: kind === 'source' ? 'bottom' : 'top',
    offset: 0.5,
  };
}

export function getFlowNodePortId(
  edge: FlowCanvasEdge,
  node: FlowCanvasNode,
  kind: FlowNodePortKind,
): string {
  if (kind === 'source') {
    if (edge.source !== node.id) {
      return '';
    }
    if (node.data.nodeType === 'branch') {
      return edge.sourceHandle || buildFlowBranchRouteHandleId(edge.id);
    }
    return edge.sourceHandle || `source:${edge.id}`;
  }
  if (edge.target !== node.id) {
    return '';
  }
  return edge.targetHandle || `target:${edge.id}`;
}

export function getFlowNodePortEdgeId(port: FlowNodePort): string {
  if (port.id.startsWith('source:') || port.id.startsWith('target:')) {
    return port.id.slice(port.id.indexOf(':') + 1);
  }
  const branchPrefix = 'branch-route-';
  if (port.id.startsWith(branchPrefix)) {
    return port.id.slice(branchPrefix.length);
  }
  return '';
}

export function mergeFlowNodePort(
  nodes: FlowCanvasNode[],
  nodeId: string,
  port: FlowNodePort,
): FlowCanvasNode[] {
  return nodes.map((node) => {
    if (node.id !== nodeId) {
      return node;
    }
    const nextPorts = new Map((node.data.ports ?? []).map((item) => [item.id, { ...item }]));
    nextPorts.set(port.id, {
      ...port,
      offset: clampFlowNodePortOffset(port.offset),
    });
    return {
      ...node,
      data: {
        ...node.data,
        ports: [...nextPorts.values()].filter((item) => item.id),
      },
    };
  });
}

export function applyFlowNodePortToEdges(
  edges: FlowCanvasEdge[],
  nodeId: string,
  port: FlowNodePort,
): FlowCanvasEdge[] {
  const edgeId = getFlowNodePortEdgeId(port);
  if (!edgeId) {
    return edges;
  }
  return edges.map((edge) => {
    if (edge.id !== edgeId) {
      return edge;
    }
    if (port.kind === 'source' && edge.source === nodeId) {
      return {
        ...edge,
        sourceHandle: port.id,
      };
    }
    if (port.kind === 'target' && edge.target === nodeId) {
      return {
        ...edge,
        targetHandle: port.id,
      };
    }
    return edge;
  });
}

function sortPorts(ports: FlowNodePort[]): FlowNodePort[] {
  return [...ports].sort((left, right) => {
    if (left.kind !== right.kind) {
      return left.kind === 'target' ? -1 : 1;
    }
    const sideOrder: Record<FlowNodePortSide, number> = {
      top: 1,
      right: 2,
      bottom: 3,
      left: 4,
    };
    return sideOrder[left.side] - sideOrder[right.side] || left.offset - right.offset;
  });
}

function createPortFromEdge(
  edge: FlowCanvasEdge,
  node: FlowCanvasNode,
  kind: FlowNodePortKind,
  direction: FlowStageLayoutDirection,
): FlowNodePort | null {
  const id = getFlowNodePortId(edge, node, kind);
  if (!id) {
    return null;
  }
  const existingPort = node.data.ports?.find((port) => port.id === id);
  if (existingPort) {
    return {
      ...existingPort,
      offset: clampFlowNodePortOffset(existingPort.offset),
    };
  }
  return {
    id,
    kind,
    ...getDefaultFlowNodePortPosition(kind, direction),
    mode: 'auto',
  };
}

function addEditablePort(args: {
  edge: FlowCanvasEdge;
  node: FlowCanvasNode | undefined;
  kind: FlowNodePortKind;
  direction: FlowStageLayoutDirection;
  editablePortByNodeId: Map<string, Set<string>>;
  portByNodeId: Map<string, Map<string, FlowNodePort>>;
  edgePatchById: Map<string, Partial<Pick<FlowCanvasEdge, 'sourceHandle' | 'targetHandle'>>>;
}) {
  const { edge, node, kind, direction, editablePortByNodeId, portByNodeId, edgePatchById } = args;
  if (!isRealFlowNode(node)) {
    return;
  }
  const port = createPortFromEdge(edge, node, kind, direction);
  if (!port) {
    return;
  }
  const nodePortById = portByNodeId.get(node.id) ?? new Map<string, FlowNodePort>();
  nodePortById.set(port.id, port);
  portByNodeId.set(node.id, nodePortById);
  const editablePortIds = editablePortByNodeId.get(node.id) ?? new Set<string>();
  editablePortIds.add(port.id);
  editablePortByNodeId.set(node.id, editablePortIds);
  const edgePatch = edgePatchById.get(edge.id) ?? {};
  if (kind === 'source') {
    edgePatch.sourceHandle = port.id;
  } else {
    edgePatch.targetHandle = port.id;
  }
  edgePatchById.set(edge.id, edgePatch);
}

export function buildFlowNodePortRenderState({
  nodes,
  edges,
  selectedElement,
  direction,
  preview,
}: FlowNodePortRenderOptions): FlowNodePortRenderState {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const editablePortByNodeId = new Map<string, Set<string>>();
  const portByNodeId = new Map<string, Map<string, FlowNodePort>>();
  const edgePatchById = new Map<
    string,
    Partial<Pick<FlowCanvasEdge, 'sourceHandle' | 'targetHandle'>>
  >();

  if (selectedElement.kind === 'node') {
    const selectedNode = nodeById.get(selectedElement.id);
    if (isRealFlowNode(selectedNode)) {
      for (const edge of edges) {
        if (edge.source === selectedNode.id) {
          addEditablePort({
            edge,
            node: selectedNode,
            kind: 'source',
            direction,
            editablePortByNodeId,
            portByNodeId,
            edgePatchById,
          });
        }
        if (edge.target === selectedNode.id) {
          addEditablePort({
            edge,
            node: selectedNode,
            kind: 'target',
            direction,
            editablePortByNodeId,
            portByNodeId,
            edgePatchById,
          });
        }
      }
    }
  } else if (selectedElement.kind === 'edge') {
    const selectedEdge = edges.find((edge) => edge.id === selectedElement.id);
    if (selectedEdge) {
      addEditablePort({
        edge: selectedEdge,
        node: nodeById.get(selectedEdge.source),
        kind: 'source',
        direction,
        editablePortByNodeId,
        portByNodeId,
        edgePatchById,
      });
      addEditablePort({
        edge: selectedEdge,
        node: nodeById.get(selectedEdge.target),
        kind: 'target',
        direction,
        editablePortByNodeId,
        portByNodeId,
        edgePatchById,
      });
    }
  }

  if (preview) {
    const previewPortById = portByNodeId.get(preview.nodeId) ?? new Map<string, FlowNodePort>();
    previewPortById.set(preview.port.id, {
      ...preview.port,
      offset: clampFlowNodePortOffset(preview.port.offset),
    });
    portByNodeId.set(preview.nodeId, previewPortById);
    const editablePortIds = editablePortByNodeId.get(preview.nodeId) ?? new Set<string>();
    editablePortIds.add(preview.port.id);
    editablePortByNodeId.set(preview.nodeId, editablePortIds);
    const edgeId = getFlowNodePortEdgeId(preview.port);
    if (edgeId) {
      const edgePatch = edgePatchById.get(edgeId) ?? {};
      if (preview.port.kind === 'source') {
        edgePatch.sourceHandle = preview.port.id;
      } else {
        edgePatch.targetHandle = preview.port.id;
      }
      edgePatchById.set(edgeId, edgePatch);
    }
  }

  const nextNodes = nodes.map((node) => {
    const editablePortIds = editablePortByNodeId.get(node.id);
    const derivedPortById = portByNodeId.get(node.id);
    if (!editablePortIds && !derivedPortById) {
      return node;
    }
    const nextPortById = new Map((node.data.ports ?? []).map((port) => [port.id, { ...port }]));
    for (const port of derivedPortById?.values() ?? []) {
      nextPortById.set(port.id, {
        ...port,
        offset: clampFlowNodePortOffset(port.offset),
      });
    }
    return {
      ...node,
      data: {
        ...node.data,
        ports: sortPorts([...nextPortById.values()]),
        editablePortIds: editablePortIds ? [...editablePortIds] : [],
      },
    };
  });

  const nextEdges = edges.map((edge) => {
    const patch = edgePatchById.get(edge.id);
    return patch ? { ...edge, ...patch } : edge;
  });

  return {
    nodes: nextNodes,
    edges: nextEdges,
  };
}
