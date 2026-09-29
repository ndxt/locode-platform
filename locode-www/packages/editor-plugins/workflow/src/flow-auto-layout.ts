import { flowDocumentToGraph, flowGraphToDocument } from './flow-document';
import { layoutFlowCanvasDocument } from './flow-layout-worker';
import type { FlowCanvasNode, FlowCanvasEdge, FlowStage, FlowStageLayoutDirection } from './types';

/** Compatibility facade. Canvas workers and MCP use the same pure layout engine. */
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
}) {
  const document = flowGraphToDocument({
    id: 'layout',
    name: '',
    attrs: { layoutDirection: direction },
    nodes,
    edges,
    stages,
  });
  const result = await layoutFlowCanvasDocument(document);
  return flowDocumentToGraph(result.document);
}
