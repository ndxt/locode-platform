import { ApplicationMapNodeSpatialIndex } from './node-spatial-index';
import type { ApplicationMapPatchBatch, ApplicationMapRuntime } from './runtime';

export function resetApplicationMapNodeSpatialIndex(
  index: ApplicationMapNodeSpatialIndex,
  runtime: ApplicationMapRuntime,
): void {
  index.reset(allNodes(runtime));
}

export function syncApplicationMapPatchesToNodeIndex(
  index: ApplicationMapNodeSpatialIndex,
  _previousRuntime: ApplicationMapRuntime,
  nextRuntime: ApplicationMapRuntime,
  batch: ApplicationMapPatchBatch,
): void {
  for (const patch of batch.patches) {
    if (patch.kind === 'position') {
      syncNode(index, nextRuntime, patch.nodeId);
    } else if (patch.kind === 'node') {
      syncNode(index, nextRuntime, patch.action === 'upsert' ? patch.node.id : patch.nodeId);
    }
  }
}

/** Rebuilds the small runtime-only API id set at full graph install boundaries. */
export function resetApplicationMapApiNodeIds(
  apiNodeIds: Set<string>,
  runtime: ApplicationMapRuntime,
): void {
  apiNodeIds.clear();
  for (const nodeId of runtime.nodeOrder) {
    if (runtime.nodesById.get(nodeId)?.kind === 'api') apiNodeIds.add(nodeId);
  }
}

/** Keeps the API id set incremental for normal patch transactions, including undo/redo. */
export function syncApplicationMapApiNodeIds(
  apiNodeIds: Set<string>,
  runtime: ApplicationMapRuntime,
  batch: ApplicationMapPatchBatch,
): void {
  for (const patch of batch.patches) {
    if (patch.kind !== 'node') continue;
    const nodeId = patch.action === 'upsert' ? patch.node.id : patch.nodeId;
    if (runtime.nodesById.get(nodeId)?.kind === 'api') apiNodeIds.add(nodeId);
    else apiNodeIds.delete(nodeId);
  }
}

function syncNode(
  index: ApplicationMapNodeSpatialIndex,
  runtime: ApplicationMapRuntime,
  nodeId: string,
): void {
  const node = runtime.nodesById.get(nodeId);
  if (node) index.upsertNode(node);
  else index.removeNode(nodeId);
}

function* allNodes(runtime: ApplicationMapRuntime) {
  for (const nodeId of runtime.nodeOrder) {
    const node = runtime.nodesById.get(nodeId);
    if (node) yield node;
  }
}
