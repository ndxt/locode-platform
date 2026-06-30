import type { DisplayColumn, RelationEdge } from './types';

export interface RelationNodeHighlightState {
  highlightedNodeIds: Set<string>;
  columnHighlightsByNodeId: Map<string, string[]>;
}

function toDelimitedWords(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[\s-]+/g, '_')
    .toLowerCase();
}

export function normalizeRelationColumnKey(value?: string | null) {
  if (typeof value !== 'string') {
    return '';
  }
  return toDelimitedWords(value.trim()).replace(/_/g, '');
}

export function buildRelationColumnHighlightSet(columnNames?: readonly string[] | null) {
  const highlights = new Set<string>();
  columnNames?.forEach((columnName) => {
    const normalized = normalizeRelationColumnKey(columnName);
    if (normalized) {
      highlights.add(normalized);
    }
  });
  return highlights;
}

export function isColumnRelationHighlighted(
  column: Pick<DisplayColumn, 'name' | 'propertyName' | 'displayName'>,
  columnNames?: readonly string[] | null,
) {
  const highlights = buildRelationColumnHighlightSet(columnNames);
  if (highlights.size === 0) {
    return false;
  }

  return [column.name, column.propertyName, column.displayName].some((candidate) => {
    const normalized = normalizeRelationColumnKey(candidate);
    return normalized.length > 0 && highlights.has(normalized);
  });
}

function appendColumnHighlights(
  highlightsByNodeId: Map<string, string[]>,
  nodeId: string,
  columnNames: string[],
) {
  if (columnNames.length === 0) {
    return;
  }
  const current = highlightsByNodeId.get(nodeId) ?? [];
  const next = [...current];
  columnNames.forEach((columnName) => {
    if (!next.includes(columnName)) {
      next.push(columnName);
    }
  });
  highlightsByNodeId.set(nodeId, next);
}

export function buildRelationNodeHighlightStateForEdges(
  edges: readonly Pick<RelationEdge, 'source' | 'target' | 'data'>[],
) {
  const highlightedNodeIds = new Set<string>();
  const columnHighlightsByNodeId = new Map<string, string[]>();

  edges.forEach((edge) => {
    highlightedNodeIds.add(edge.source);
    highlightedNodeIds.add(edge.target);

    const relationDetail = edge.data?.relationDetail;
    if (!relationDetail || typeof relationDetail !== 'object') {
      return;
    }

    const parentColumns = Object.keys(relationDetail).filter(Boolean);
    const childColumns = Object.values(relationDetail).filter(
      (columnName): columnName is string => typeof columnName === 'string' && columnName.length > 0,
    );
    appendColumnHighlights(columnHighlightsByNodeId, edge.source, parentColumns);
    appendColumnHighlights(columnHighlightsByNodeId, edge.target, childColumns);
  });

  return { highlightedNodeIds, columnHighlightsByNodeId };
}

export function buildRelationNodeHighlightState(
  edge?: Pick<RelationEdge, 'source' | 'target' | 'data'> | null,
): RelationNodeHighlightState {
  return buildRelationNodeHighlightStateForEdges(edge ? [edge] : []);
}

export function getRelationSignature(
  edges: readonly Pick<RelationEdge, 'id' | 'source' | 'target' | 'data'>[],
) {
  return edges
    .map((edge) => {
      const relationDetail = edge.data?.relationDetail
        ? Object.entries(edge.data.relationDetail)
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([parentColumn, childColumn]) => `${parentColumn}:${childColumn}`)
            .join(',')
        : '';
      return [
        edge.id,
        edge.source,
        edge.target,
        edge.data?.metadataRelationId ?? '',
        edge.data?.relationName ?? '',
        relationDetail,
      ].join('>');
    })
    .sort()
    .join('|');
}
