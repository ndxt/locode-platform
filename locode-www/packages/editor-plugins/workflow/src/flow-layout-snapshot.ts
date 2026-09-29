import type { FlowCanvasEdge, FlowCanvasNode, FlowStage } from './types';

/** Exclude React Flow measurements/selection, but include every editable graph field. */
export function getFlowGraphSignature(
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
  stages: FlowStage[] = [],
): string {
  return JSON.stringify({
    nodes: nodes.map((node) => [
      node.id,
      node.position,
      node.data.nodeType,
      node.data.properties,
      node.data.ports,
      node.data.layout,
    ]),
    edges: edges.map((edge) => [
      edge.id,
      edge.source,
      edge.target,
      edge.sourceHandle,
      edge.targetHandle,
      edge.label,
      edge.data?.documentEndpoints,
      edge.data?.properties,
      edge.data?.layout,
    ]),
    stages,
  });
}
