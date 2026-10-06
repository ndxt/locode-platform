import { workflowLayoutIssueText } from './layout-presentation';
import { workflowText } from './i18n';
import type { WorkflowLayoutOptions } from '@shenbi/workflow-layout';
import type { layoutFlowCanvasDocument } from './flow-layout-worker';
import type { FlowDocumentSchema } from './types';

type Result = Awaited<ReturnType<typeof layoutFlowCanvasDocument>>;

/** A worker is terminated on timeout/cancel so expensive layouts never block later edits. */
export function requestFlowLayout(
  document: FlowDocumentSchema,
  options: {
    signal?: AbortSignal;
    routeOnly?: boolean;
    timeoutMs?: number;
    layoutOptions?: WorkflowLayoutOptions;
  } = {},
): Promise<Result> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(
        new DOMException(
          workflowText('flowlayoutclient.requestFlowLayout.layoutCancelled'),
          'AbortError',
        ),
      );
      return;
    }
    const worker = new Worker(new URL('./flow-layout-worker.ts', import.meta.url), {
      type: 'module',
    });
    const cleanup = () => {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
      worker.terminate();
    };
    const fail = (error: Error) => {
      cleanup();
      reject(error);
    };
    const abort = () =>
      fail(new DOMException(workflowText('flowlayoutclient.abort.layoutCancelled'), 'AbortError'));
    const timer = setTimeout(
      () =>
        fail(
          new Error(
            workflowText('flowlayoutclient.timer.layoutCalculationTimedOutTheOriginalGraphIs'),
          ),
        ),
      options.timeoutMs ?? 12000,
    );
    options.signal?.addEventListener('abort', abort, { once: true });
    worker.onmessage = (event: MessageEvent<{ result?: Result; error?: string }>) => {
      if (event.data.error || !event.data.result)
        fail(
          new Error(
            event.data.error ??
              workflowText('flowlayoutclient.requestFlowLayout.layoutReturnedNoResult'),
          ),
        );
      else {
        const blocking = !options.routeOnly
          ? event.data.result.quality.issues?.find((issue) => issue.severity === 'error')
          : undefined;
        if (blocking && event.data.result.status !== 'blocked') {
          fail(
            new Error(
              workflowText('flow-layout-client.layoutBlocked', {
                detail: workflowLayoutIssueText(blocking),
              }),
            ),
          );
          return;
        }
        cleanup();
        resolve(event.data.result);
      }
    };
    worker.onerror = (event) =>
      fail(
        new Error(
          event.message ||
            workflowText('flowlayoutclient.requestFlowLayout.layoutCalculationFailed'),
        ),
      );
    worker.postMessage({ document, routeOnly: options.routeOnly, options: options.layoutOptions });
  });
}
