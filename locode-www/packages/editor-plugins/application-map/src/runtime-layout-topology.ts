import {
  applicationMapWorkChunkSize,
  throwIfApplicationMapWorkAborted,
  yieldApplicationMapWork,
  type ApplicationMapAsyncWorkOptions,
} from './async-work';
import type { ApplicationMapLayoutTopology } from './layout-protocol';
import type { ApplicationMapRuntime } from './runtime';
import { getApplicationMapNodeSize } from './edge-geometry';

/** Builds the compact layout-worker topology without reading any node schema payload. */
export async function prepareApplicationMapRuntimeLayoutTopology(
  runtime: ApplicationMapRuntime,
  options: ApplicationMapAsyncWorkOptions = {},
): Promise<ApplicationMapLayoutTopology> {
  throwIfApplicationMapWorkAborted(options.signal);
  const sourceNodeIndexes = new Int32Array(runtime.edgeOrder.length);
  const targetNodeIndexes = new Int32Array(runtime.edgeOrder.length);
  const nodeWidths = new Float64Array(runtime.nodeOrder.length);
  const nodeHeights = new Float64Array(runtime.nodeOrder.length);
  const chunkSize = applicationMapWorkChunkSize(options);
  for (let index = 0; index < runtime.nodeOrder.length; index += 1) {
    const nodeId = runtime.nodeOrder[index]!;
    const node = runtime.nodesById.get(nodeId);
    if (!node) throw new Error(`Application Map node order references missing node: ${nodeId}`);
    const size = getApplicationMapNodeSize(node);
    nodeWidths[index] = size.width;
    nodeHeights[index] = size.height;
    if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
  }
  for (let index = 0; index < runtime.edgeOrder.length; index += 1) {
    const edgeId = runtime.edgeOrder[index]!;
    const edge = runtime.edgesById.get(edgeId);
    if (!edge) throw new Error(`Application Map edge order references missing edge: ${edgeId}`);
    const sourceIndex = runtime.nodeOrderIndexById.get(edge.source);
    const targetIndex = runtime.nodeOrderIndexById.get(edge.target);
    if (sourceIndex === undefined || targetIndex === undefined) {
      throw new Error(`Application Map edge references a missing endpoint: ${edge.id}`);
    }
    sourceNodeIndexes[index] = sourceIndex;
    targetNodeIndexes[index] = targetIndex;
    if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
  }
  throwIfApplicationMapWorkAborted(options.signal);
  return {
    nodeIds: runtime.nodeOrder,
    nodeWidths,
    nodeHeights,
    sourceNodeIndexes,
    targetNodeIndexes,
  };
}
