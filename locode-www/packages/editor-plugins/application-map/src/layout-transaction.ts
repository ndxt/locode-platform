import type { ApplicationMapNode, ApplicationMapPoint } from '@shenbi/application-map';
import {
  applicationMapWorkChunkSize,
  throwIfApplicationMapWorkAborted,
  yieldApplicationMapWork,
  type ApplicationMapAsyncWorkOptions,
} from './async-work';
import { ApplicationMapBaselineDiffIndex } from './baseline-diff';
import { ApplicationMapEdgeSpatialIndex } from './edge-spatial-index';
import { prepareApplicationMapHistoryEntry, type ApplicationMapHistoryEntry } from './history';
import type { ApplicationMapLayoutResult } from './layout-protocol';
import { ApplicationMapNodeSpatialIndex } from './node-spatial-index';
import {
  createApplicationMapPatchBatch,
  createGraphMetaPatch,
  createNodePositionPatch,
  type ApplicationMapPatch,
  type ApplicationMapPatchApplyResult,
  type ApplicationMapPatchBatch,
  type ApplicationMapRuntime,
} from './runtime';
import {
  prepareApplicationMapSpatialIndexes,
  type PreparedApplicationMapSpatialIndexes,
} from './spatial-index-prepare';
import { APPLICATION_MAP_NODE_HEIGHT, APPLICATION_MAP_NODE_WIDTH } from './edge-geometry';

export interface ApplicationMapLayoutBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ApplicationMapLayoutTransactionResult extends ApplicationMapPatchApplyResult {
  readonly bounds?: ApplicationMapLayoutBounds | undefined;
}

export interface PrepareApplicationMapLayoutCommitOptions extends ApplicationMapAsyncWorkOptions {
  readonly currentNodeIndex: ApplicationMapNodeSpatialIndex;
  readonly currentEdgeIndex: ApplicationMapEdgeSpatialIndex;
  readonly currentBaselineDiffIndex?: ApplicationMapBaselineDiffIndex | undefined;
}

export interface PreparedApplicationMapLayoutMutation extends PreparedApplicationMapSpatialIndexes {
  readonly result: ApplicationMapLayoutTransactionResult & {
    readonly changed: true;
    readonly change: NonNullable<ApplicationMapPatchApplyResult['change']>;
  };
  readonly historyEntry: ApplicationMapHistoryEntry;
  readonly baselineDiffIndex?: ApplicationMapBaselineDiffIndex | undefined;
}

export interface PreparedApplicationMapLayoutNoop {
  readonly result: ApplicationMapLayoutTransactionResult & { readonly changed: false };
}

export type PreparedApplicationMapLayoutCommit =
  | PreparedApplicationMapLayoutMutation
  | PreparedApplicationMapLayoutNoop;

export interface PreparedApplicationMapLayoutHistoryStep extends PreparedApplicationMapSpatialIndexes {
  readonly result: ApplicationMapLayoutTransactionResult & {
    readonly changed: true;
    readonly change: NonNullable<ApplicationMapPatchApplyResult['change']>;
  };
  readonly baselineDiffIndex?: ApplicationMapBaselineDiffIndex | undefined;
}

/**
 * Prepares the large, position-only transaction produced by auto-layout.
 * Every mutable collection is detached from the live runtime, and callers do
 * not publish the result until history and indexes have also been prepared.
 */
export async function prepareApplicationMapLayoutTransaction(
  runtime: ApplicationMapRuntime,
  layout: ApplicationMapLayoutResult,
  options: ApplicationMapAsyncWorkOptions = {},
): Promise<ApplicationMapLayoutTransactionResult> {
  throwIfApplicationMapWorkAborted(options.signal);
  const chunkSize = applicationMapWorkChunkSize(options);
  const positionsById = new Map<string, ApplicationMapPoint>();
  for (let index = 0; index < layout.positions.length; index += 1) {
    const position = layout.positions[index]!;
    if (positionsById.has(position.id)) {
      throw new Error(`Application Map layout returned duplicate node id: ${position.id}`);
    }
    if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) {
      throw new Error(`Application Map layout returned an invalid position: ${position.id}`);
    }
    positionsById.set(position.id, { x: position.x, y: position.y });
    if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
  }
  if (positionsById.size !== runtime.nodeOrder.length) {
    throw new Error('Application Map layout returned a different node set');
  }

  const nodesById = new Map<string, ApplicationMapNode>();
  const forwardPositions: ApplicationMapPatch[] = [];
  const inversePositions: ApplicationMapPatch[] = [];
  let minimumX = Number.POSITIVE_INFINITY;
  let minimumY = Number.POSITIVE_INFINITY;
  let maximumX = Number.NEGATIVE_INFINITY;
  let maximumY = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < runtime.nodeOrder.length; index += 1) {
    const nodeId = runtime.nodeOrder[index]!;
    const currentNode = runtime.nodesById.get(nodeId);
    const nextPosition = positionsById.get(nodeId);
    if (!currentNode || !nextPosition) {
      throw new Error(`Application Map layout omitted node: ${nodeId}`);
    }
    if (runtime.graphMeta.showApiNodes || currentNode.kind !== 'api') {
      minimumX = Math.min(minimumX, nextPosition.x);
      minimumY = Math.min(minimumY, nextPosition.y);
      maximumX = Math.max(maximumX, nextPosition.x + APPLICATION_MAP_NODE_WIDTH);
      maximumY = Math.max(maximumY, nextPosition.y + APPLICATION_MAP_NODE_HEIGHT);
    }
    if (currentNode.position.x === nextPosition.x && currentNode.position.y === nextPosition.y) {
      nodesById.set(nodeId, currentNode);
    } else {
      const committedPosition = { x: nextPosition.x, y: nextPosition.y };
      nodesById.set(nodeId, { ...currentNode, position: committedPosition });
      forwardPositions.push(createNodePositionPatch(nodeId, committedPosition));
      inversePositions.push(
        createNodePositionPatch(nodeId, {
          x: currentNode.position.x,
          y: currentNode.position.y,
        }),
      );
    }
    if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
  }

  const bounds = Number.isFinite(minimumX)
    ? {
        x: minimumX,
        y: minimumY,
        width: Math.max(APPLICATION_MAP_NODE_WIDTH, maximumX - minimumX),
        height: Math.max(APPLICATION_MAP_NODE_HEIGHT, maximumY - minimumY),
      }
    : undefined;
  const directionChanged = runtime.graphMeta.layoutDirection !== layout.direction;
  if (forwardPositions.length === 0 && !directionChanged) {
    throwIfApplicationMapWorkAborted(options.signal);
    return { runtime, changed: false, bounds };
  }
  if (runtime.mutationVersion === Number.MAX_SAFE_INTEGER) {
    throw new RangeError('mutationVersion cannot be incremented beyond Number.MAX_SAFE_INTEGER');
  }

  const forward = forwardPositions;
  if (directionChanged) {
    forward.push(createGraphMetaPatch({ layoutDirection: layout.direction }));
  }
  // Position patches touch unique ids and commute, so preserving their order
  // avoids a second large reverse/flatten pass. Metadata is restored last.
  const inverse = inversePositions;
  if (directionChanged) {
    inverse.push(createGraphMetaPatch({ layoutDirection: runtime.graphMeta.layoutDirection }));
  }
  const label = 'auto layout';
  const change = {
    forward: createApplicationMapPatchBatch(forward, label),
    inverse: createApplicationMapPatchBatch(inverse, label),
  };
  const mutationVersion = runtime.mutationVersion + 1;
  const nextRuntime: ApplicationMapRuntime = {
    ...runtime,
    graphMeta: directionChanged
      ? { ...runtime.graphMeta, layoutDirection: layout.direction }
      : runtime.graphMeta,
    nodesById,
    mutationVersion,
    dirty: mutationVersion !== runtime.savedVersion,
  };
  throwIfApplicationMapWorkAborted(options.signal);
  return { runtime: nextRuntime, changed: true, change, bounds };
}

/**
 * Prepares every large auto-layout consumer off to the side. Until this
 * promise resolves, history, the Canvas indexes, the baseline tracker and the
 * published runtime all remain untouched.
 */
export async function prepareApplicationMapLayoutCommit(
  runtime: ApplicationMapRuntime,
  layout: ApplicationMapLayoutResult,
  options: PrepareApplicationMapLayoutCommitOptions,
): Promise<PreparedApplicationMapLayoutCommit> {
  const result = await prepareApplicationMapLayoutTransaction(runtime, layout, options);
  if (!result.changed || !result.change) return { result: { ...result, changed: false } };
  const historyEntry = await prepareApplicationMapHistoryEntry(result.change, options);
  const indexes = await prepareApplicationMapSpatialIndexes(
    result.runtime,
    options.currentNodeIndex.cellSize,
    options.currentEdgeIndex.cellSize,
    options,
  );
  const baselineDiffIndex = options.currentBaselineDiffIndex
    ? await options.currentBaselineDiffIndex.forkAndApplyAsync(
        result.runtime,
        result.change.forward,
        options,
      )
    : undefined;
  throwIfApplicationMapWorkAborted(options.signal);
  return {
    result: { ...result, changed: true, change: result.change },
    historyEntry,
    ...indexes,
    baselineDiffIndex,
  };
}

/**
 * Replays a large auto-layout undo/redo batch into detached runtime consumers.
 *
 * Auto-layout history consists exclusively of node-position patches plus an
 * optional layout-direction metadata patch. Reconstructing a position-only
 * layout lets us reuse the cooperative transaction/index pipeline without
 * synchronously applying tens of thousands of patches on the UI thread.
 */
export async function prepareApplicationMapLayoutHistoryStep(
  runtime: ApplicationMapRuntime,
  batch: ApplicationMapPatchBatch,
  options: PrepareApplicationMapLayoutCommitOptions,
): Promise<PreparedApplicationMapLayoutHistoryStep> {
  throwIfApplicationMapWorkAborted(options.signal);
  const chunkSize = applicationMapWorkChunkSize(options);
  const positionOverrides = new Map<string, ApplicationMapPoint>();
  let direction = runtime.graphMeta.layoutDirection;

  for (let index = 0; index < batch.patches.length; index += 1) {
    const patch = batch.patches[index]!;
    if (patch.kind === 'position') {
      positionOverrides.set(patch.nodeId, patch.position);
    } else if (
      patch.kind === 'graph-meta' &&
      Object.keys(patch.changes).every((key) => key === 'layoutDirection')
    ) {
      direction = patch.changes.layoutDirection ?? direction;
    } else {
      throw new Error('Only auto-layout history can use the cooperative layout replay path');
    }
    if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
  }

  const positions = new Array(runtime.nodeOrder.length) as ApplicationMapLayoutResult['positions'];
  for (let index = 0; index < runtime.nodeOrder.length; index += 1) {
    const nodeId = runtime.nodeOrder[index]!;
    const node = runtime.nodesById.get(nodeId);
    if (!node) throw new Error(`Application Map node order references missing node: ${nodeId}`);
    const position = positionOverrides.get(nodeId) ?? node.position;
    positions[index] = { id: nodeId, x: position.x, y: position.y };
    if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
  }

  const result = await prepareApplicationMapLayoutTransaction(
    runtime,
    { direction, positions },
    options,
  );
  if (!result.changed || !result.change) {
    throw new Error('Application Map layout history replay produced no change');
  }
  const indexes = await prepareApplicationMapSpatialIndexes(
    result.runtime,
    options.currentNodeIndex.cellSize,
    options.currentEdgeIndex.cellSize,
    options,
  );
  const baselineDiffIndex = options.currentBaselineDiffIndex
    ? await options.currentBaselineDiffIndex.forkAndApplyAsync(
        result.runtime,
        result.change.forward,
        options,
      )
    : undefined;
  throwIfApplicationMapWorkAborted(options.signal);
  return {
    result: { ...result, changed: true, change: result.change },
    ...indexes,
    baselineDiffIndex,
  };
}
