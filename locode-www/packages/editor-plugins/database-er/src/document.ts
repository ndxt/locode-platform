import type {
  DatabaseERDocument,
  DatabaseGroup,
  RelationEdge,
  TableNode,
} from './types';

export const ALL_DATABASE_GROUP_ID = '__all__';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asTableNodes(value: unknown): TableNode[] {
  return Array.isArray(value) ? (value as TableNode[]) : [];
}

function asRelationEdges(value: unknown): RelationEdge[] {
  return Array.isArray(value) ? (value as RelationEdge[]) : [];
}

function asGroups(value: unknown): DatabaseGroup[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is DatabaseGroup => (
      isRecord(item)
      && typeof item.id === 'string'
      && typeof item.name === 'string'
      && typeof item.order === 'number'
    ))
    .sort((left, right) => left.order - right.order);
}

export function createEmptyDatabaseDocument(name = '未命名数据库'): DatabaseERDocument {
  return {
    id: `db-${Date.now()}`,
    name,
    nodes: [],
    edges: [],
    groups: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

export function normalizeDatabaseDocument(
  content: unknown,
  fallbackName = '未命名数据库',
): DatabaseERDocument {
  if (!isRecord(content)) {
    return createEmptyDatabaseDocument(fallbackName);
  }

  const viewport = isRecord(content.viewport)
    && Number.isFinite(content.viewport.x)
    && Number.isFinite(content.viewport.y)
    && Number.isFinite(content.viewport.zoom)
    ? {
        x: Number(content.viewport.x),
        y: Number(content.viewport.y),
        zoom: Number(content.viewport.zoom),
      }
    : { x: 0, y: 0, zoom: 1 };

  return {
    id: typeof content.id === 'string' && content.id.trim().length > 0
      ? content.id
      : `db-${Date.now()}`,
    name: typeof content.name === 'string' && content.name.trim().length > 0
      ? content.name
      : fallbackName,
    nodes: asTableNodes(content.nodes),
    edges: asRelationEdges(content.edges),
    groups: asGroups(content.groups),
    viewport,
  };
}

export function getVisibleDatabaseGraph(
  document: DatabaseERDocument,
  selectedGroupId: string,
): {
  nodes: TableNode[];
  edges: RelationEdge[];
} {
  if (selectedGroupId === ALL_DATABASE_GROUP_ID) {
    return {
      nodes: document.nodes,
      edges: document.edges,
    };
  }

  const visibleNodeIds = new Set(
    document.nodes
      .filter((node) => node.data.groupId === selectedGroupId)
      .map((node) => node.id),
  );

  return {
    nodes: document.nodes.filter((node) => visibleNodeIds.has(node.id)),
    edges: document.edges.filter((edge) => (
      visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target)
    )),
  };
}
