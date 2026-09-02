import {
  applicationMapWorkChunkSize,
  throwIfApplicationMapWorkAborted,
  yieldApplicationMapWork,
  type ApplicationMapAsyncWorkOptions,
} from './async-work';
import { ApplicationMapEdgeSpatialIndex } from './edge-spatial-index';
import { ApplicationMapNodeSpatialIndex } from './node-spatial-index';
import type { ApplicationMapRuntime } from './runtime';

export interface PreparedApplicationMapSpatialIndexes {
  nodeIndex: ApplicationMapNodeSpatialIndex;
  edgeIndex: ApplicationMapEdgeSpatialIndex;
}

/**
 * Rebuilds only the Canvas edge index in cooperative chunks.
 *
 * A single hub node may own tens of thousands of cables. Re-indexing those
 * geometries synchronously when the pointer is released would turn one small
 * position patch into a long main-thread task, so normal drag commits use this
 * detached builder when the incident-edge budget is exceeded.
 */
export async function prepareApplicationMapEdgeSpatialIndex(
  runtime: ApplicationMapRuntime,
  edgeCellSize: number,
  options: ApplicationMapAsyncWorkOptions = {},
): Promise<ApplicationMapEdgeSpatialIndex> {
  throwIfApplicationMapWorkAborted(options.signal);
  const chunkSize = applicationMapWorkChunkSize(options);
  const edgeIndex = new ApplicationMapEdgeSpatialIndex([], [], edgeCellSize);

  let completed = 0;
  for (const nodeId of runtime.nodeOrder) {
    const node = runtime.nodesById.get(nodeId);
    if (!node) throw new Error(`Application Map node order references missing node: ${nodeId}`);
    edgeIndex.upsertNode(node);
    completed += 1;
    if (completed % chunkSize === 0) await yieldApplicationMapWork(options);
  }

  completed = 0;
  for (const edgeId of runtime.edgeOrder) {
    const edge = runtime.edgesById.get(edgeId);
    if (!edge) throw new Error(`Application Map edge order references missing edge: ${edgeId}`);
    edgeIndex.upsertEdge(edge);
    completed += 1;
    if (completed % chunkSize === 0) await yieldApplicationMapWork(options);
  }
  throwIfApplicationMapWorkAborted(options.signal);
  return edgeIndex;
}

/** Builds detached node/edge indexes without resetting either live Canvas index. */
export async function prepareApplicationMapSpatialIndexes(
  runtime: ApplicationMapRuntime,
  nodeCellSize: number,
  edgeCellSize: number,
  options: ApplicationMapAsyncWorkOptions = {},
): Promise<PreparedApplicationMapSpatialIndexes> {
  throwIfApplicationMapWorkAborted(options.signal);
  const chunkSize = applicationMapWorkChunkSize(options);
  const nodeIndex = new ApplicationMapNodeSpatialIndex([], nodeCellSize);
  const edgeIndex = new ApplicationMapEdgeSpatialIndex([], [], edgeCellSize);

  let completed = 0;
  for (const nodeId of runtime.nodeOrder) {
    const node = runtime.nodesById.get(nodeId);
    if (!node) throw new Error(`Application Map node order references missing node: ${nodeId}`);
    nodeIndex.upsertNode(node);
    edgeIndex.upsertNode(node);
    completed += 1;
    if (completed % chunkSize === 0) await yieldApplicationMapWork(options);
  }

  completed = 0;
  for (const edgeId of runtime.edgeOrder) {
    const edge = runtime.edgesById.get(edgeId);
    if (!edge) throw new Error(`Application Map edge order references missing edge: ${edgeId}`);
    edgeIndex.upsertEdge(edge);
    completed += 1;
    if (completed % chunkSize === 0) await yieldApplicationMapWork(options);
  }
  throwIfApplicationMapWorkAborted(options.signal);
  return { nodeIndex, edgeIndex };
}
