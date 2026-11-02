import { MarkerType } from '@xyflow/react';
import {
  allocateWorkflowApprovalNodeCode,
  buildWorkflowApprovalFragment,
  switchWorkflowApprovalStructure,
  workflowApprovalEdgeDefaults,
  workflowApprovalResultSourceId,
  type WorkflowApprovalEdge,
  type WorkflowApprovalFragmentInput,
  type WorkflowApprovalIdFactory,
  type WorkflowApprovalMode,
  type WorkflowApprovalNode,
} from '@shenbi/schema';
import type { FlowCanvasNode, FlowCanvasEdge } from './types';

function createRandomIdFactory(existingIds: Set<string>): WorkflowApprovalIdFactory {
  const shortId = (prefix: string): string => {
    for (let index = 0; index < 100; index++) {
      const suffix = Math.floor(Math.random() * 2176782336)
        .toString(36)
        .padStart(6, '0');
      const id = `${prefix}-${suffix}`;
      if (!existingIds.has(id)) {
        existingIds.add(id);
        return id;
      }
    }
    return `${prefix}-${Date.now().toString(36)}`;
  };
  return { nodeId: shortId, edgeId: () => shortId('edge') };
}

function documentNode(node: FlowCanvasNode): WorkflowApprovalNode {
  return {
    id: node.id,
    type: node.data.nodeType,
    x: node.position.x,
    y: node.position.y,
    properties: node.data.properties,
  };
}

function documentEdge(edge: FlowCanvasEdge): WorkflowApprovalEdge {
  return {
    id: edge.id,
    startNodeId: edge.source,
    endNodeId: edge.target,
    properties: edge.data?.properties ?? {},
  };
}

/** Canvas presentation only; all approval topology and rules come from Schema. */
function canvasNode(node: WorkflowApprovalNode): FlowCanvasNode {
  return {
    id: node.id,
    type: node.type === 'group' ? 'flowGroup' : 'flowNode',
    position: { x: node.x, y: node.y },
    data: {
      nodeType: node.type,
      label: String(node.properties.nodeName ?? node.properties.label ?? node.type),
      properties: node.properties,
    },
    zIndex: 10,
  };
}

function canvasEdge(edge: WorkflowApprovalEdge): FlowCanvasEdge {
  return {
    id: edge.id,
    type: 'flowEdge',
    source: edge.startNodeId,
    target: edge.endNodeId,
    markerEnd: { type: MarkerType.ArrowClosed },
    data: { properties: edge.properties },
  };
}

export function buildApproveMacroGraph(
  args: Omit<WorkflowApprovalFragmentInput, 'nodeCode'> & {
    nodeCode?: string;
    existingIds: Set<string>;
    existingNodeCodes?: ReadonlySet<string>;
    idFactory?: WorkflowApprovalIdFactory;
  },
) {
  const { existingIds, existingNodeCodes, idFactory, nodeCode, ...input } = args;
  const fragment = buildWorkflowApprovalFragment({
    ...input,
    nodeCode: nodeCode ?? allocateWorkflowApprovalNodeCode(existingNodeCodes ?? new Set()),
    idFactory: idFactory ?? createRandomIdFactory(existingIds),
  });
  return {
    ...fragment,
    nodes: fragment.nodes.map(canvasNode),
    edges: fragment.edges.map(canvasEdge),
  };
}

export function getApproveResultSource(
  node: FlowCanvasNode | undefined,
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
): FlowCanvasNode | undefined {
  if (!node) return undefined;
  const sourceId = workflowApprovalResultSourceId(
    node.id,
    nodes.map(documentNode),
    edges.map(documentEdge),
  );
  return nodes.find((item) => item.id === sourceId);
}

export function buildApproveEdgeDefaults(
  existingSourceEdges: FlowCanvasEdge[],
  nodeCode?: string,
): Record<string, unknown> {
  return workflowApprovalEdgeDefaults(
    existingSourceEdges.map((edge) => String(edge.data?.properties?.transCondition ?? '').trim()),
    nodeCode,
  );
}

export function switchApproveMacroStructure(args: {
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  approveNodeId: string;
  nextMode: WorkflowApprovalMode;
  horizontalLayout?: boolean;
  idFactory?: WorkflowApprovalIdFactory;
}): { nodes: FlowCanvasNode[]; edges: FlowCanvasEdge[] } | null {
  const result = switchWorkflowApprovalStructure({
    ...args,
    nodes: args.nodes.map(documentNode),
    edges: args.edges.map(documentEdge),
    idFactory:
      args.idFactory ??
      createRandomIdFactory(
        new Set([...args.nodes.map((node) => node.id), ...args.edges.map((edge) => edge.id)]),
      ),
  });
  if (!result) return null;
  const nodes = new Map(args.nodes.map((node) => [node.id, node]));
  const edges = new Map(args.edges.map((edge) => [edge.id, edge]));
  return {
    nodes: result.nodes.map((node) => nodes.get(node.id) ?? canvasNode(node)),
    edges: result.edges.map((edge) => {
      const original = edges.get(edge.id);
      return original
        ? { ...original, source: edge.startNodeId, target: edge.endNodeId }
        : canvasEdge(edge);
    }),
  };
}
