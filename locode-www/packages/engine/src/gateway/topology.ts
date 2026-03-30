// ---------------------------------------------------------------------------
// Gateway Runtime — Topological Sort
// ---------------------------------------------------------------------------
// Given nodes and edges from a GatewayDocument, returns an ordered array of
// node IDs that respects the data-flow dependencies (edges).
// ---------------------------------------------------------------------------

import type { GatewayDocNode, GatewayDocEdge } from './types';

/**
 * Topological sort via Kahn's algorithm.
 * Returns node IDs in execution order (sources first, sinks last).
 * Throws if a cycle is detected.
 */
export function topologicalSort(
  nodes: GatewayDocNode[],
  edges: GatewayDocEdge[],
): string[] {
  const nodeIds = new Set(nodes.map((n) => n.id));

  // Build adjacency list and in-degree map
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();

  for (const id of nodeIds) {
    inDegree.set(id, 0);
    adjacency.set(id, []);
  }

  for (const edge of edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) continue;
    adjacency.get(edge.source)!.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  // Seed queue with zero-in-degree nodes
  const queue: string[] = [];
  for (const [id, degree] of inDegree) {
    if (degree === 0) {
      queue.push(id);
    }
  }

  const sorted: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    sorted.push(current);

    for (const neighbor of adjacency.get(current) ?? []) {
      const newDegree = (inDegree.get(neighbor) ?? 1) - 1;
      inDegree.set(neighbor, newDegree);
      if (newDegree === 0) {
        queue.push(neighbor);
      }
    }
  }

  if (sorted.length !== nodeIds.size) {
    throw new Error(
      `Gateway graph contains a cycle. Sorted ${sorted.length} of ${nodeIds.size} nodes.`,
    );
  }

  return sorted;
}
