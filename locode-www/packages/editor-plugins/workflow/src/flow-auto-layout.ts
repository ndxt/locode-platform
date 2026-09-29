import type { WorkflowLayoutOptions } from '@shenbi/workflow-layout';
import { flowDocumentToGraph, flowGraphToDocument } from './flow-document';
import { layoutFlowCanvasDocument } from './flow-layout-worker';
import type { FlowCanvasNode, FlowCanvasEdge, FlowStage, FlowStageLayoutDirection } from './types';

/** Compatibility facade. Canvas workers and MCP use the same pure layout engine. */
export async function applyWorkflowAutoLayout({
  nodes,
  edges,
  stages,
  direction,
  operation,
}: {
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  stages: FlowStage[];
  direction: FlowStageLayoutDirection;
  operation?: WorkflowLayoutOptions['operation'];
}) {
  const document = flowGraphToDocument({
    id: 'layout',
    name: '',
    attrs: { layoutDirection: direction },
    nodes,
    edges,
    stages,
  });
  const result = await layoutFlowCanvasDocument(document, { operation });
  return flowDocumentToGraph(result.document);
}
