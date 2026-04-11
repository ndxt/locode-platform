import type { DatabaseType } from '@shenbi/editor-plugin-database-er';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeDatabaseDocumentId(name: string): string {
  const normalized = name
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return normalized ? `db-${normalized}` : `db-${Date.now()}`;
}

function normalizeDatabaseType(value: unknown): DatabaseType {
  switch (typeof value === 'string' ? value.trim().toLowerCase() : '') {
    case 'mysql':
    case 'oracle':
    case 'postgresql':
    case 'sqlserver':
    case 'generic':
      return value as DatabaseType;
    default:
      return 'generic';
  }
}

function createLegacyShadowModelErrorMessage(fallbackName: string): Error {
  return new Error(
    [
      'Legacy shadow model payload is no longer supported.',
      'Model tasks must write real DatabaseERDocument objects with id, name, databaseType, nodes, edges, and groups.',
      `Database document skeleton example:\n${createDatabaseDocumentRepairHint(fallbackName)}`,
    ].join('\n'),
  );
}

function normalizeViewport(value: unknown): { x: number; y: number; zoom: number } {
  if (
    isRecord(value)
    && typeof value.x === 'number'
    && typeof value.y === 'number'
    && typeof value.zoom === 'number'
  ) {
    return { x: value.x, y: value.y, zoom: value.zoom };
  }
  return { x: 0, y: 0, zoom: 1 };
}

function normalizeGroups(value: unknown): Array<{ id: string; name: string; order: number }> {
  if (!Array.isArray(value)) {
    throw new Error('DatabaseERDocument.groups must be an array');
  }

  return value.map((group, index) => {
    if (!isRecord(group)) {
      throw new Error(`DatabaseERDocument.groups[${index}] must be an object`);
    }
    if (typeof group.id !== 'string' || !group.id.trim()) {
      throw new Error(`DatabaseERDocument.groups[${index}].id must be a non-empty string`);
    }
    if (typeof group.name !== 'string' || !group.name.trim()) {
      throw new Error(`DatabaseERDocument.groups[${index}].name must be a non-empty string`);
    }
    if (typeof group.order !== 'number') {
      throw new Error(`DatabaseERDocument.groups[${index}].order must be a number`);
    }
    return {
      ...group,
      id: group.id.trim(),
      name: group.name.trim(),
      order: group.order,
    };
  });
}

function normalizeColumns(
  value: unknown,
  nodeIndex: number,
): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) {
    throw new Error(`DatabaseERDocument.nodes[${nodeIndex}].data.columns must be an array`);
  }

  return value.map((column, columnIndex) => {
    if (!isRecord(column)) {
      throw new Error(
        `DatabaseERDocument.nodes[${nodeIndex}].data.columns[${columnIndex}] must be an object`,
      );
    }
    if (typeof column.name !== 'string' || !column.name.trim()) {
      throw new Error(
        `DatabaseERDocument.nodes[${nodeIndex}].data.columns[${columnIndex}].name must be a non-empty string`,
      );
    }
    if (typeof column.type !== 'string' || !column.type.trim()) {
      throw new Error(
        `DatabaseERDocument.nodes[${nodeIndex}].data.columns[${columnIndex}].type must be a non-empty string`,
      );
    }
    return {
      ...column,
      name: column.name.trim(),
      type: column.type.trim(),
    };
  });
}

function normalizeNodes(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) {
    throw new Error('DatabaseERDocument.nodes must be an array');
  }

  return value.map((node, index) => {
    if (!isRecord(node)) {
      throw new Error(`DatabaseERDocument.nodes[${index}] must be an object`);
    }
    if (typeof node.id !== 'string' || !node.id.trim()) {
      throw new Error(`DatabaseERDocument.nodes[${index}].id must be a non-empty string`);
    }
    if (!isRecord(node.position)) {
      throw new Error(`DatabaseERDocument.nodes[${index}].position must be an object`);
    }
    if (typeof node.position.x !== 'number' || typeof node.position.y !== 'number') {
      throw new Error(
        `DatabaseERDocument.nodes[${index}].position must include numeric x and y`,
      );
    }
    if (!isRecord(node.data)) {
      throw new Error(`DatabaseERDocument.nodes[${index}].data must be an object`);
    }
    if (typeof node.data.tableName !== 'string' || !node.data.tableName.trim()) {
      throw new Error(
        `DatabaseERDocument.nodes[${index}].data.tableName must be a non-empty string`,
      );
    }
    return {
      ...node,
      id: node.id.trim(),
      type: node.type === 'table' ? 'table' : 'table',
      position: {
        x: node.position.x,
        y: node.position.y,
      },
      data: {
        ...node.data,
        tableName: node.data.tableName.trim(),
        columns: normalizeColumns(node.data.columns, index),
        ...(typeof node.data.groupId === 'string' && node.data.groupId.trim()
          ? { groupId: node.data.groupId.trim() }
          : {}),
      },
    };
  });
}

function normalizeEdges(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) {
    throw new Error('DatabaseERDocument.edges must be an array');
  }

  return value.map((edge, index) => {
    if (!isRecord(edge)) {
      throw new Error(`DatabaseERDocument.edges[${index}] must be an object`);
    }
    for (const field of ['id', 'source', 'target', 'sourceHandle', 'targetHandle'] as const) {
      if (typeof edge[field] !== 'string' || !(edge[field] as string).trim()) {
        throw new Error(`DatabaseERDocument.edges[${index}].${field} must be a non-empty string`);
      }
    }
    return {
      ...edge,
      id: (edge.id as string).trim(),
      type: edge.type === 'relation' ? 'relation' : 'relation',
      source: (edge.source as string).trim(),
      target: (edge.target as string).trim(),
      sourceHandle: (edge.sourceHandle as string).trim(),
      targetHandle: (edge.targetHandle as string).trim(),
    };
  });
}

export function createDatabaseDocumentSkeleton(
  name = '未命名数据库',
  databaseType: DatabaseType = 'mysql',
): Record<string, unknown> {
  return {
    id: sanitizeDatabaseDocumentId(name),
    name,
    databaseType,
    nodes: [],
    edges: [],
    groups: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

export function createDatabaseDocumentRepairHint(
  name = '业务数据库',
  databaseType: DatabaseType = 'mysql',
): string {
  return JSON.stringify(createDatabaseDocumentSkeleton(name, databaseType), null, 2);
}

export function normalizeDatabaseDocumentContent(
  content: Record<string, unknown>,
  fallbackName = '业务数据库',
): Record<string, unknown> {
  if (
    Object.prototype.hasOwnProperty.call(content, 'fields')
    || Object.prototype.hasOwnProperty.call(content, 'indexes')
    || Object.prototype.hasOwnProperty.call(content, 'displayName')
  ) {
    throw createLegacyShadowModelErrorMessage(fallbackName);
  }

  const name =
    typeof content.name === 'string' && content.name.trim()
      ? content.name.trim()
      : fallbackName;
  const id =
    typeof content.id === 'string' && content.id.trim()
      ? content.id.trim()
      : sanitizeDatabaseDocumentId(name);

  return {
    ...content,
    id,
    name,
    databaseType: normalizeDatabaseType(content.databaseType),
    nodes: normalizeNodes(content.nodes),
    edges: normalizeEdges(content.edges),
    groups: normalizeGroups(content.groups),
    viewport: normalizeViewport(content.viewport),
  };
}
