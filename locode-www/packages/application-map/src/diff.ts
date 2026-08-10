import type {
  ApplicationMapEdge,
  ApplicationMapGraph,
  ApplicationMapGraphDiff,
  ApplicationMapNode,
} from './types';
import { fingerprintApplicationMapValue } from './fingerprint';

function diffRecords<T extends { id: string }>(
  before: readonly T[],
  after: readonly T[],
): { added: string[]; removed: string[]; changed: string[] } {
  const beforeById = new Map(before.map((item) => [item.id, item]));
  const afterById = new Map(after.map((item) => [item.id, item]));
  const added = [...afterById.keys()].filter((id) => !beforeById.has(id)).sort();
  const removed = [...beforeById.keys()].filter((id) => !afterById.has(id)).sort();
  const changed = [...afterById.entries()]
    .filter(([id, value]) => {
      const previous = beforeById.get(id);
      return (
        previous &&
        fingerprintApplicationMapValue(previous) !== fingerprintApplicationMapValue(value)
      );
    })
    .map(([id]) => id)
    .sort();
  return { added, removed, changed };
}

export function diffApplicationMapGraphs(
  before: ApplicationMapGraph,
  after: ApplicationMapGraph,
): ApplicationMapGraphDiff {
  const nodes = diffRecords<ApplicationMapNode>(before.nodes, after.nodes);
  const edges = diffRecords<ApplicationMapEdge>(before.edges, after.edges);
  return {
    addedNodeIds: nodes.added,
    removedNodeIds: nodes.removed,
    changedNodeIds: nodes.changed,
    addedEdgeIds: edges.added,
    removedEdgeIds: edges.removed,
    changedEdgeIds: edges.changed,
  };
}

export function isApplicationMapDiffEmpty(diff: ApplicationMapGraphDiff): boolean {
  return Object.values(diff).every((ids) => ids.length === 0);
}
