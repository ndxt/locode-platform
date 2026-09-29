import { layoutWorkflow, routeWorkflow, type WorkflowLayoutOptions } from '@shenbi/workflow-layout';
import type { FlowDocumentSchema } from './types';

export async function layoutFlowCanvasDocument(
  document: FlowDocumentSchema,
  options: WorkflowLayoutOptions = {},
) {
  return layoutWorkflow(document, {
    direction:
      document.layout?.direction ??
      (document.attrs.layoutDirection === 'horizontal' ? 'horizontal' : 'vertical'),
    ...options,
  });
}

// Loaded as a dedicated module worker. No editor state is accessed from this thread.
const scope = globalThis as unknown as {
  document?: unknown;
  postMessage?: (message: unknown) => void;
  onmessage?: (
    event: MessageEvent<{
      document: FlowDocumentSchema;
      routeOnly?: boolean;
      options?: WorkflowLayoutOptions;
    }>,
  ) => void;
};
if (typeof scope.document === 'undefined' && typeof scope.postMessage === 'function') {
  scope.onmessage = async (event) => {
    try {
      const result = event.data.routeOnly
        ? await routeWorkflow(event.data.document, {
            direction:
              event.data.document.layout?.direction ?? event.data.document.attrs.layoutDirection,
            ...event.data.options,
          })
        : await layoutFlowCanvasDocument(event.data.document, event.data.options);
      scope.postMessage?.({ result });
    } catch (error) {
      scope.postMessage?.({ error: error instanceof Error ? error.message : String(error) });
    }
  };
}
