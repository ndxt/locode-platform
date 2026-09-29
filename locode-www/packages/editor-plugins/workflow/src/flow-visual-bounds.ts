import {
  getWorkflowNodeBounds,
  getWorkflowEdgeLabelBounds,
  unionBounds,
} from '@shenbi/workflow-layout/geometry';
import type { FlowCanvasEdge, FlowCanvasNode, FlowStageLayoutDirection } from './types';

/** Fit/export include peripheral return channels and text, not only node bodies. */
export function getFlowVisualBounds(
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[] = [],
  direction?: FlowStageLayoutDirection,
) {
  const rects = nodes.map((node) =>
    getWorkflowNodeBounds(
      { id: node.id, type: node.data.nodeType, ...node.position, properties: node.data.properties },
      direction ?? node.data.layoutDirection ?? 'vertical',
    ),
  );
  for (const edge of edges) {
    const points = edge.data?.layout?.points ?? edge.data?.waypoints ?? [];
    rects.push(...points.map((point) => ({ ...point, width: 1, height: 1 })));
    const label = getWorkflowEdgeLabelBounds({
      id: edge.id,
      startNodeId: edge.source,
      endNodeId: edge.target,
      properties: edge.data?.properties,
      layout: edge.data?.layout,
    });
    if (label) rects.push(label);
  }
  return unionBounds(rects);
}
