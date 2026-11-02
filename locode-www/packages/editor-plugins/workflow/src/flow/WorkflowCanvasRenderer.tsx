import { useEffect, useMemo } from 'react';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import type { CanvasToolMode } from '@shenbi/editor-ui';
import { JsonDocumentEditor } from '@shenbi/editor-ui/json-document-editor';
import { flowDocumentToGraph, isFlowDocumentSchema } from '../flow-document';
import { workflowText } from '../i18n';
import { FlowEditor } from './FlowEditor';

function WorkflowJsonEditor({ context }: { context: CanvasRendererRenderContext }) {
  const onRuntimeReady = context.canvasHost.interaction.onRuntimeReady;
  useEffect(() => {
    onRuntimeReady?.({ revealDiagnostic: () => 'unsupported', revealTarget: () => 'unsupported' });
    return () => onRuntimeReady?.(null);
  }, [onRuntimeReady]);
  return (
    <JsonDocumentEditor
      content={context.content}
      document={context.document}
      readOnlyReason={
        context.surface.readOnly
          ? workflowText('flowDefinitionView.FlowDefinitionCanvas.readOnlyProperties')
          : undefined
      }
    />
  );
}

/** Keep unrepresentable existing documents editable without rewriting them as a default graph. */
export function WorkflowCanvasRenderer({ context }: { context: CanvasRendererRenderContext }) {
  const canRenderGraph = useMemo(() => {
    if (context.content === undefined) return true;
    if (!isFlowDocumentSchema(context.content)) return false;
    try {
      flowDocumentToGraph(context.content);
      return true;
    } catch {
      return false;
    }
  }, [context.content]);
  if (!canRenderGraph) return <WorkflowJsonEditor context={context} />;
  const interaction = context.canvasHost.interaction;
  return (
    <FlowEditor
      key={context.file.id}
      documentSchema={isFlowDocumentSchema(context.content) ? context.content : undefined}
      isDirty={context.file.isDirty}
      fileId={context.file.id}
      fileName={context.file.name}
      pluginContext={context.environment.pluginContext}
      renderContext={context}
      readOnly={context.surface.readOnly}
      activeCanvasTool={interaction.activeTool as CanvasToolMode | undefined}
      setActiveCanvasTool={
        interaction.setActiveTool as ((mode: CanvasToolMode) => void) | undefined
      }
      onCanvasRuntimeReady={interaction.onRuntimeReady}
      documentContext={context.document}
    />
  );
}
