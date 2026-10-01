import { migrateTableDesign } from './table-design-migration';
import { readTableBusinessProperties, toTablePropertyValues } from './table-properties';
import type {
  ColumnDef,
  DatabaseERDocument,
  DatabaseGroup,
  DatabaseType,
  RelationEdge,
  RelationType,
  SyncState,
  TableNode,
  TableNodeData,
} from './types';

export const ALL_DATABASE_GROUP_ID = '__all__';
const BLANK_TEMPLATE_VERSION = 'blank-v1';

const VALID_RELATION_TYPES = new Set<RelationType>(['1:1', '1:N', 'N:1', 'N:N']);
const VALID_SYNC_STATES = new Set<SyncState>(['added', 'modified', 'deleted', 'synced']);
const LEGACY_DEMO_TEMPLATE_VERSIONS = new Set(['demo-v1', 'demo-v2', 'demo-v3']);
const LEGACY_DEMO_NODE_IDS = new Set([
  'table-department',
  'table-job',
  'table-employee',
  'table-customer',
  'table-sales-order',
  'table-order-item',
]);
const LEGACY_DEMO_EDGE_IDS = new Set([
  'edge-employee-department',
  'edge-employee-job',
  'edge-sales-order-customer',
  'edge-order-item-order',
  'edge-sales-order-employee',
]);
const LEGACY_DEMO_GROUP_IDS = new Set(['group-organization', 'group-trade']);

const DATABASE_TYPE_ALIASES: Record<string, DatabaseType> = {
  db: 'generic',
  database: 'generic',
  generic: 'generic',
  common: 'generic',
  mysql: 'mysql',
  mariadb: 'mysql',
  oracle: 'oracle',
  postgres: 'postgresql',
  postgresql: 'postgresql',
  pgsql: 'postgresql',
  pg: 'postgresql',
  sqlserver: 'sqlserver',
  mssql: 'sqlserver',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeLocodeResourceRef(
  value: unknown,
): DatabaseERDocument['locodeResource'] | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const applicationId =
    typeof value.applicationId === 'string' && value.applicationId.trim()
      ? value.applicationId.trim()
      : undefined;
  const serviceId =
    typeof value.serviceId === 'string' && value.serviceId.trim()
      ? value.serviceId.trim()
      : undefined;
  const moduleId =
    typeof value.moduleId === 'string' && value.moduleId.trim() ? value.moduleId.trim() : undefined;

  if (!applicationId || !serviceId) {
    return undefined;
  }

  return {
    applicationId,
    serviceId,
    ...(moduleId ? { moduleId } : {}),
    ...(typeof value.serviceName === 'string' && value.serviceName.trim()
      ? { serviceName: value.serviceName.trim() }
      : {}),
  };
}

function parseNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function parseBoolean(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return value !== 0;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1' || normalized === 'y' || normalized === 'yes') {
      return true;
    }
    if (normalized === 'false' || normalized === '0' || normalized === 'n' || normalized === 'no') {
      return false;
    }
  }
  return undefined;
}

function normalizeSyncState(value: unknown): SyncState | undefined {
  return typeof value === 'string' && VALID_SYNC_STATES.has(value as SyncState)
    ? (value as SyncState)
    : undefined;
}

function normalizeColumn(value: unknown): ColumnDef | null {
  if (!isRecord(value)) {
    return null;
  }

  const name =
    typeof value.name === 'string' && value.name.trim().length > 0
      ? value.name.trim().toUpperCase()
      : undefined;
  const type =
    typeof value.type === 'string' && value.type.trim().length > 0 ? value.type.trim() : undefined;

  if (!name || !type) {
    return null;
  }

  const notNull = parseBoolean(value.notNull);
  const autoIncrement = parseBoolean(value.autoIncrement);
  const isPrimaryKey = parseBoolean(value.isPrimaryKey);
  const isForeignKey = parseBoolean(value.isForeignKey);
  const syncState = normalizeSyncState(value.syncState);
  const label = typeof value.label === 'string' && value.label.length > 0 ? value.label : undefined;
  const comment =
    typeof value.comment === 'string' && value.comment.length > 0 ? value.comment : undefined;
  const length = parseNumber(value.length);
  const scale = parseNumber(value.scale);
  const raw = isRecord(value.raw) ? { ...value.raw } : undefined;
  const propertyName =
    typeof value.propertyName === 'string' && value.propertyName.length > 0
      ? value.propertyName
      : undefined;

  return {
    name,
    type,
    ...(label ? { label } : {}),
    ...(isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(isForeignKey ? { isForeignKey: true } : {}),
    ...(comment ? { comment } : {}),
    ...(length !== undefined ? { length } : {}),
    ...(scale !== undefined ? { scale } : {}),
    ...(typeof value.fieldType === 'string' && value.fieldType.length > 0
      ? { fieldType: value.fieldType }
      : {}),
    ...(propertyName ? { propertyName } : {}),
    ...(notNull ? { notNull: true } : {}),
    ...(autoIncrement ? { autoIncrement: true } : {}),
    ...(typeof value.defaultValue === 'string' && value.defaultValue.length > 0
      ? { defaultValue: value.defaultValue }
      : {}),
    ...(syncState ? { syncState } : {}),
    ...(raw ? { raw } : {}),
  };
}

function normalizeTableNodeData(value: unknown): TableNodeData | null {
  if (!isRecord(value)) {
    return null;
  }

  const tableName =
    typeof value.tableName === 'string' && value.tableName.trim().length > 0
      ? value.tableName.trim().toUpperCase()
      : undefined;

  if (!tableName) {
    return null;
  }

  const columns = Array.isArray(value.columns)
    ? value.columns
        .map((column) => normalizeColumn(column))
        .filter((column): column is ColumnDef => Boolean(column))
    : [];
  const syncState = normalizeSyncState(value.syncState);

  return {
    ...toTablePropertyValues({
      tableName,
      ...(typeof value.resourceId === 'string' ? { resourceId: value.resourceId } : {}),
      ...(typeof value.tableLabelName === 'string' ? { tableLabelName: value.tableLabelName } : {}),
      ...(typeof value.tableComment === 'string' ? { tableComment: value.tableComment } : {}),
      ...readTableBusinessProperties(value),
    }),
    ...(typeof value.draftTableId === 'string' ? { draftTableId: value.draftTableId } : {}),
    ...(typeof value.metadataTableId === 'string'
      ? { metadataTableId: value.metadataTableId }
      : {}),
    columns,
    ...(Array.isArray(value.groupIds)
      ? { groupIds: value.groupIds.filter((id): id is string => typeof id === 'string') }
      : typeof value.groupId === 'string' && value.groupId.trim().length > 0
        ? { groupIds: [value.groupId] }
        : {}),
    ...(syncState ? { syncState } : {}),
  };
}

function normalizePosition(value: unknown) {
  if (!isRecord(value)) {
    return { x: 0, y: 0 };
  }

  return {
    x: parseNumber(value.x) ?? 0,
    y: parseNumber(value.y) ?? 0,
  };
}

function asTableNodes(value: unknown): TableNode[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item, index) => {
      if (!isRecord(item)) {
        return null;
      }

      const data = normalizeTableNodeData(item.data);
      if (!data) {
        return null;
      }

      return {
        id:
          typeof item.id === 'string' && item.id.trim().length > 0 ? item.id : `table-${index + 1}`,
        type: 'table' as const,
        position: normalizePosition(item.position),
        data,
      };
    })
    .filter((node): node is TableNode => Boolean(node));
}

function asRelationEdges(value: unknown): RelationEdge[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const edges: RelationEdge[] = [];
  value.forEach((item, index) => {
    if (!isRecord(item)) {
      return;
    }

    const source =
      typeof item.source === 'string' && item.source.trim().length > 0 ? item.source : undefined;
    const target =
      typeof item.target === 'string' && item.target.trim().length > 0 ? item.target : undefined;
    if (!source || !target) {
      return;
    }

    const relationType =
      isRecord(item.data) &&
      typeof item.data.relationType === 'string' &&
      VALID_RELATION_TYPES.has(item.data.relationType as RelationType)
        ? (item.data.relationType as RelationType)
        : undefined;
    const relationDetail =
      isRecord(item.data) && isRecord(item.data.relationDetail)
        ? Object.fromEntries(
            Object.entries(item.data.relationDetail).filter(
              (entry): entry is [string, string] =>
                typeof entry[0] === 'string' &&
                entry[0].trim().length > 0 &&
                typeof entry[1] === 'string' &&
                entry[1].trim().length > 0,
            ),
          )
        : undefined;
    const relationData = {
      ...(relationType ? { relationType } : {}),
      ...(isRecord(item.data) &&
      typeof item.data.metadataRelationId === 'string' &&
      item.data.metadataRelationId.trim().length > 0
        ? { metadataRelationId: item.data.metadataRelationId.trim() }
        : {}),
      ...(isRecord(item.data) &&
      typeof item.data.relationName === 'string' &&
      item.data.relationName.trim().length > 0
        ? { relationName: item.data.relationName.trim() }
        : {}),
      ...(isRecord(item.data) &&
      typeof item.data.relationComment === 'string' &&
      item.data.relationComment.trim().length > 0
        ? { relationComment: item.data.relationComment.trim() }
        : {}),
      ...(relationDetail && Object.keys(relationDetail).length > 0 ? { relationDetail } : {}),
    };

    const edge: RelationEdge = {
      id: typeof item.id === 'string' && item.id.trim().length > 0 ? item.id : `edge-${index + 1}`,
      type: 'relation',
      source,
      target,
      ...(typeof item.sourceHandle === 'string' ? { sourceHandle: item.sourceHandle } : {}),
      ...(typeof item.targetHandle === 'string' ? { targetHandle: item.targetHandle } : {}),
      ...(Object.keys(relationData).length > 0 ? { data: relationData } : {}),
    };

    edges.push(edge);
  });

  return edges;
}

function asGroups(value: unknown): DatabaseGroup[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter(
      (item): item is DatabaseGroup =>
        isRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.order === 'number',
    )
    .sort((left, right) => left.order - right.order);
}

function normalizeTypeAlias(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

export function parseDatabaseType(value: unknown): DatabaseType | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  return DATABASE_TYPE_ALIASES[normalizeTypeAlias(value)];
}

export function inferDatabaseType(name: string | undefined): DatabaseType | undefined {
  if (!name) {
    return undefined;
  }
  const normalizedName = normalizeTypeAlias(name);
  if (normalizedName.includes('mysql') || normalizedName.includes('mariadb')) {
    return 'mysql';
  }
  if (normalizedName.includes('oracle')) {
    return 'oracle';
  }
  if (
    normalizedName.includes('postgres') ||
    normalizedName.includes('postgresql') ||
    normalizedName.includes('pgsql')
  ) {
    return 'postgresql';
  }
  if (normalizedName.includes('sqlserver') || normalizedName.includes('mssql')) {
    return 'sqlserver';
  }
  return undefined;
}

export function normalizeDatabaseType(value: unknown, fallbackName?: string): DatabaseType {
  return parseDatabaseType(value) ?? inferDatabaseType(fallbackName) ?? 'generic';
}

function stripLegacyDemoSeed(document: DatabaseERDocument): DatabaseERDocument {
  const legacyNodeIds = new Set(
    document.nodes.filter((node) => LEGACY_DEMO_NODE_IDS.has(node.id)).map((node) => node.id),
  );
  const hasLegacyDemoMarker =
    Boolean(document.templateVersion) &&
    LEGACY_DEMO_TEMPLATE_VERSIONS.has(document.templateVersion ?? '');
  const hasLegacySeed =
    hasLegacyDemoMarker ||
    legacyNodeIds.size > 0 ||
    document.edges.some((edge) => LEGACY_DEMO_EDGE_IDS.has(edge.id)) ||
    document.groups.some((group) => LEGACY_DEMO_GROUP_IDS.has(group.id));

  if (!hasLegacySeed) {
    return document;
  }

  const nextDocument: DatabaseERDocument = {
    ...document,
    nodes: document.nodes.filter((node) => !LEGACY_DEMO_NODE_IDS.has(node.id)),
    edges: document.edges.filter(
      (edge) =>
        !LEGACY_DEMO_EDGE_IDS.has(edge.id) &&
        !legacyNodeIds.has(edge.source) &&
        !legacyNodeIds.has(edge.target),
    ),
    groups: document.groups.filter((group) => !LEGACY_DEMO_GROUP_IDS.has(group.id)),
  };

  if (
    !nextDocument.templateVersion ||
    !LEGACY_DEMO_TEMPLATE_VERSIONS.has(nextDocument.templateVersion)
  ) {
    return nextDocument;
  }

  const withoutTemplateVersion = { ...nextDocument };
  delete withoutTemplateVersion.templateVersion;
  return withoutTemplateVersion;
}

export function createEmptyDatabaseDocument(
  name = '未命名数据库',
  databaseType: DatabaseType = 'generic',
): DatabaseERDocument {
  return {
    id: `db-${Date.now()}`,
    name,
    databaseType,
    nodes: [],
    edges: [],
    groups: [],
    templateVersion: BLANK_TEMPLATE_VERSION,
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

export function createBlankDatabaseDocument(
  name = '未命名数据库',
  databaseType: DatabaseType = 'generic',
): DatabaseERDocument {
  return {
    id: `db-${Date.now()}`,
    name,
    databaseType,
    nodes: [],
    edges: [],
    groups: [],
    templateVersion: BLANK_TEMPLATE_VERSION,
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

  if (content.type === 'database-er-module-table-design') {
    const source = migrateTableDesign(content);
    const graph = source.graph;
    const layouts = new Map(
      (Array.isArray(graph.tables) ? graph.tables : [])
        .filter(isRecord)
        .map((table) => [table.id, table]),
    );
    return normalizeDatabaseDocument(
      {
        ...graph,
        version: 2,
        resources: source.resources,
        tableDesignSource: source,
        ...(typeof content.docId === 'string' ? { docId: content.docId } : {}),
        nodes: source.tables.map((table) => {
          const layout = layouts.get(table.id);
          const draft = isRecord(table.sources.draft) ? table.sources.draft : undefined;
          const metadata = isRecord(table.sources.metadata) ? table.sources.metadata : undefined;
          const snapshot = draft ?? metadata ?? table.sources.physical;
          return {
            id: table.id,
            type: 'table',
            position: layout?.position ?? { x: 0, y: 0 },
            data: {
              resourceId: table.resourceId,
              tableName: table.tableName,
              tableLabelName:
                (isRecord(snapshot) ? snapshot.tableLabelName : undefined) ?? table.tableLabelName,
              tableComment:
                (isRecord(snapshot) ? snapshot.tableComment : undefined) ?? table.tableComment,
              ...(isRecord(snapshot) ? readTableBusinessProperties(snapshot) : {}),
              ...(draft ? { draftTableId: draft.id } : {}),
              ...(metadata ? { metadataTableId: metadata.id } : {}),
              columns: isRecord(snapshot) ? snapshot.columns : [],
              ...(layout?.groupIds ? { groupIds: layout.groupIds } : {}),
            },
          };
        }),
        edges: (Array.isArray(graph.relations) ? graph.relations : [])
          .filter(isRecord)
          .map((edge) => ({
            ...edge,
            type: 'relation',
            data: { ...edge, ...(isRecord(edge.data) ? edge.data : {}) },
          })),
      },
      fallbackName,
    );
  }

  const viewport = isRecord(content.viewport)
    ? {
        x: parseNumber(content.viewport.x) ?? 0,
        y: parseNumber(content.viewport.y) ?? 0,
        zoom: parseNumber(content.viewport.zoom) ?? 1,
      }
    : { x: 0, y: 0, zoom: 1 };

  const templateVersion =
    typeof content.templateVersion === 'string' ? content.templateVersion : null;

  const resolvedName =
    typeof content.name === 'string' && content.name.trim().length > 0
      ? content.name
      : fallbackName;
  const locodeResource = normalizeLocodeResourceRef(content.locodeResource);

  const document: DatabaseERDocument = {
    ...content,
    version: 2,
    resources: Array.isArray(content.resources)
      ? (content.resources as NonNullable<DatabaseERDocument['resources']>)
      : locodeResource
        ? [
            {
              resourceId: locodeResource.serviceId,
              resourceName: locodeResource.serviceName ?? locodeResource.serviceId,
            },
          ]
        : [],
    id:
      typeof content.id === 'string' && content.id.trim().length > 0
        ? content.id
        : `db-${Date.now()}`,
    name: resolvedName,
    databaseType: normalizeDatabaseType(content.databaseType, resolvedName),
    ...(locodeResource ? { locodeResource } : {}),
    ...(typeof content.mockResourceKey === 'string'
      ? { mockResourceKey: content.mockResourceKey }
      : {}),
    ...(typeof content.mockResourceVersion === 'string'
      ? { mockResourceVersion: content.mockResourceVersion }
      : {}),
    nodes: asTableNodes(content.nodes),
    edges: asRelationEdges(content.edges),
    groups: asGroups(content.groups),
    ...(templateVersion ? { templateVersion } : {}),
    viewport,
  };

  return stripLegacyDemoSeed(document);
}

export function getVisibleDatabaseGraph<
  TNode extends { id: string; data: { groupIds?: string[] } },
  TEdge extends { id: string; source: string; target: string },
>(
  document: {
    nodes: TNode[];
    edges: TEdge[];
  },
  selectedGroupId: string,
): {
  nodes: TNode[];
  edges: TEdge[];
} {
  if (selectedGroupId === ALL_DATABASE_GROUP_ID) {
    return {
      nodes: document.nodes,
      edges: document.edges,
    };
  }

  const visibleNodeIds = new Set(
    document.nodes
      .filter((node) => node.data.groupIds?.includes(selectedGroupId))
      .map((node) => node.id),
  );

  return {
    nodes: document.nodes.filter((node) => visibleNodeIds.has(node.id)),
    edges: document.edges.filter(
      (edge) => visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target),
    ),
  };
}
