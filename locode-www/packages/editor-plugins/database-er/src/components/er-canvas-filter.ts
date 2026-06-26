import type { DisplayTableNode, RelationEdge } from '../types';

interface DatabaseGraph {
  nodes: DisplayTableNode[];
  edges: RelationEdge[];
}

export function normalizeTableSearchText(searchText: string): string {
  return searchText.trim().toLowerCase();
}

export function doesDisplayTableMatchSearch(
  node: DisplayTableNode,
  normalizedSearchText: string,
): boolean {
  if (!normalizedSearchText) {
    return true;
  }

  return [node.data.tableName, node.data.tableLabelName]
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .some((value) => value.toLowerCase().includes(normalizedSearchText));
}

export function filterDatabaseGraphByTableSearch(
  graph: DatabaseGraph,
  normalizedSearchText: string,
): DatabaseGraph {
  if (!normalizedSearchText) {
    return graph;
  }

  const nodes = graph.nodes.filter((node) =>
    doesDisplayTableMatchSearch(node, normalizedSearchText),
  );
  const visibleNodeIds = new Set(nodes.map((node) => node.id));
  const edges = graph.edges.filter(
    (edge) => visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target),
  );

  return {
    ...graph,
    nodes,
    edges,
  };
}
