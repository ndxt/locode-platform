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
      reject(new DOMException('布局已取消', 'AbortError'));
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
    const abort = () => fail(new DOMException('布局已取消', 'AbortError'));
    const timer = setTimeout(
      () => fail(new Error('布局计算超时，已保留原图；请缩小范围后重试。')),
      options.timeoutMs ?? 12000,
    );
    options.signal?.addEventListener('abort', abort, { once: true });
    worker.onmessage = (event: MessageEvent<{ result?: Result; error?: string }>) => {
      if (event.data.error || !event.data.result)
        fail(new Error(event.data.error ?? '布局没有返回结果'));
      else {
        const blocking = !options.routeOnly
          ? event.data.result.quality.issues?.find((issue) => issue.severity === 'error')
          : undefined;
        if (blocking && event.data.result.status !== 'blocked') {
          fail(new Error(`布局未应用：${blocking.message}。已保留原图。`));
          return;
        }
        cleanup();
        resolve(event.data.result);
      }
    };
    worker.onerror = (event) => fail(new Error(event.message || '布局计算失败'));
    worker.postMessage({ document, routeOnly: options.routeOnly, options: options.layoutOptions });
  });
}
