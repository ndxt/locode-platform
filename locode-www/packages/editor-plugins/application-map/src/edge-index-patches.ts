import { ApplicationMapEdgeSpatialIndex } from './edge-spatial-index';
import type { ApplicationMapPatchBatch, ApplicationMapRuntime } from './runtime';

/** Maximum number of incident cables rebuilt synchronously by one UI command. */
export const APPLICATION_MAP_SYNCHRONOUS_EDGE_REINDEX_LIMIT = 512;

export function createApplicationMapEdgeSpatialIndex(
  runtime: ApplicationMapRuntime,
): ApplicationMapEdgeSpatialIndex {
  const index = new ApplicationMapEdgeSpatialIndex();
  resetApplicationMapEdgeSpatialIndex(index, runtime);
  return index;
}

export function resetApplicationMapEdgeSpatialIndex(
  index: ApplicationMapEdgeSpatialIndex,
  runtime: ApplicationMapRuntime,
): void {
  index.reset(allNodes(runtime), allEdges(runtime));
}

export function syncApplicationMapPatchesToEdgeIndex(
  index: ApplicationMapEdgeSpatialIndex,
  _previousRuntime: ApplicationMapRuntime,
  nextRuntime: ApplicationMapRuntime,
  batch: ApplicationMapPatchBatch,
): boolean {
  if (batch.patches.length > APPLICATION_MAP_SYNCHRONOUS_EDGE_REINDEX_LIMIT) return false;
  const positionNodeIds = new Set<string>();
  for (const patch of batch.patches) {
    if (patch.kind === 'position') positionNodeIds.add(patch.nodeId);
    else if (patch.kind === 'menu-item') positionNodeIds.add(patch.menuId);
    else if (patch.kind === 'node' && patch.action === 'upsert') {
      const indexed = index.getNode(patch.node.id);
      const next = nextRuntime.nodesById.get(patch.node.id);
      if (
        indexed &&
        next &&
        (indexed.position.x !== next.position.x || indexed.position.y !== next.position.y)
      ) {
        positionNodeIds.add(patch.node.id);
      }
    }
  }
  // Do this preflight before touching the live index. A moved hub can own all
  // 60k graph edges; the workspace will build and atomically adopt a detached
  // index instead of blocking pointer-up on all of their Bézier geometries.
  if (
    positionNodeIds.size > 0 &&
    index.exceedsIncidentEdgeLimit(positionNodeIds, APPLICATION_MAP_SYNCHRONOUS_EDGE_REINDEX_LIMIT)
  ) {
    return false;
  }
  const positionedNodes = [...positionNodeIds].flatMap((nodeId) => {
    const node = nextRuntime.nodesById.get(nodeId);
    return node ? [node] : [];
  });
  index.upsertNodes(positionedNodes);
  for (const nodeId of positionNodeIds) {
    if (!nextRuntime.nodesById.has(nodeId)) index.removeNode(nodeId);
  }
  for (const patch of batch.patches) {
    if (patch.kind === 'position') {
      continue;
    } else if (patch.kind === 'node' && patch.action === 'upsert') {
      const nextNode = nextRuntime.nodesById.get(patch.node.id);
      if (nextNode) index.upsertNode(nextNode);
      else index.removeNode(patch.node.id);
    } else if (patch.kind === 'node') {
      index.removeNode(patch.nodeId);
    } else if (patch.kind === 'edge' && patch.action === 'upsert') {
      const nextEdge = nextRuntime.edgesById.get(patch.edge.id);
      if (nextEdge) index.upsertEdge(nextEdge);
      else index.removeEdge(patch.edge.id);
    } else if (patch.kind === 'edge') {
      index.removeEdge(patch.edgeId);
    }
  }
  return true;
}

function* allNodes(runtime: ApplicationMapRuntime) {
  for (const nodeId of runtime.nodeOrder) {
    const node = runtime.nodesById.get(nodeId);
    if (node) yield node;
  }
}

function* allEdges(runtime: ApplicationMapRuntime) {
  for (const edgeId of runtime.edgeOrder) {
    const edge = runtime.edgesById.get(edgeId);
    if (edge) yield edge;
  }
}
