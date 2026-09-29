import type { FlowCanvasEdge, FlowCanvasNode, FlowSelection } from './types';

export function areFlowSelectionsEqual(first: FlowSelection, second: FlowSelection): boolean {
  if (first.kind !== second.kind) {
    return false;
  }
  switch (first.kind) {
    case 'node':
      return first.id === (second as Extract<FlowSelection, { kind: 'node' }>).id;
    case 'nodes': {
      const secondNodes = second as Extract<FlowSelection, { kind: 'nodes' }>;
      return (
        first.ids.length === secondNodes.ids.length &&
        first.ids.every((id, index) => id === secondNodes.ids[index])
      );
    }
    case 'stage':
      return first.stageCode === (second as Extract<FlowSelection, { kind: 'stage' }>).stageCode;
    case 'edge':
      return first.id === (second as Extract<FlowSelection, { kind: 'edge' }>).id;
    case 'document':
      return true;
  }
}

export function normalizeFlowSelectedNodeIds(
  nodes: FlowCanvasNode[],
  ids: readonly string[],
): string[] {
  const idSet = new Set(ids.filter(Boolean));
  if (idSet.size === 0) {
    return [];
  }
  return nodes.filter((node) => idSet.has(node.id)).map((node) => node.id);
}

export function getFlowSelectedNodeIds(
  selection: FlowSelection,
  nodes: FlowCanvasNode[],
): string[] {
  if (selection.kind === 'node') {
    return normalizeFlowSelectedNodeIds(nodes, [selection.id]);
  }
  if (selection.kind === 'nodes') {
    return normalizeFlowSelectedNodeIds(nodes, selection.ids);
  }
  return [];
}

export function getConnectedFlowEdgeIds(
  edges: FlowCanvasEdge[],
  selectedNodeIds: readonly string[],
): Set<string> {
  const selectedNodeIdSet = new Set(selectedNodeIds);
  if (selectedNodeIdSet.size === 0) {
    return new Set();
  }
  return new Set(
    edges
      .filter(
        (edge) =>
          selectedNodeIdSet.has(edge.source) ||
          selectedNodeIdSet.has(edge.target) ||
          selectedNodeIdSet.has(edge.data?.documentEndpoints?.sourceNodeId ?? '') ||
          selectedNodeIdSet.has(edge.data?.documentEndpoints?.targetNodeId ?? ''),
      )
      .map((edge) => edge.id),
  );
}

export function deleteFlowSelectedNodes(args: {
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  selectedNodeIds: readonly string[];
}): { nodes: FlowCanvasNode[]; edges: FlowCanvasEdge[]; deletedNodeIds: string[] } {
  const deletedNodeIds = normalizeFlowSelectedNodeIds(args.nodes, args.selectedNodeIds);
  const deletedNodeIdSet = new Set(deletedNodeIds);
  if (deletedNodeIdSet.size === 0) {
    return {
      nodes: args.nodes,
      edges: args.edges,
      deletedNodeIds: [],
    };
  }

  const deletedGroupIds = new Set(
    args.nodes
      .filter((node) => deletedNodeIdSet.has(node.id) && node.data.nodeType === 'group')
      .map((node) => node.id),
  );
  const nodes = args.nodes
    .filter((node) => !deletedNodeIdSet.has(node.id))
    .map((node) => {
      if (deletedGroupIds.size === 0 || node.data.nodeType === 'group') {
        return node;
      }
      const groupId = String(node.data.properties.groupId ?? '');
      if (!deletedGroupIds.has(groupId)) {
        return node;
      }
      return {
        ...node,
        data: {
          ...node.data,
          properties: {
            ...node.data.properties,
            groupId: '',
          },
        },
      };
    });
  const edges = args.edges.filter(
    (edge) =>
      !deletedNodeIdSet.has(edge.source) &&
      !deletedNodeIdSet.has(edge.target) &&
      !deletedNodeIdSet.has(edge.data?.documentEndpoints?.sourceNodeId ?? '') &&
      !deletedNodeIdSet.has(edge.data?.documentEndpoints?.targetNodeId ?? ''),
  );

  return {
    nodes,
    edges,
    deletedNodeIds,
  };
}
