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
const DEMO_TEMPLATE_VERSION = 'demo-v3';
const BLANK_TEMPLATE_VERSION = 'blank-v1';

const VALID_RELATION_TYPES = new Set<RelationType>(['1:1', '1:N', 'N:1', 'N:N']);
const VALID_SYNC_STATES = new Set<SyncState>(['added', 'modified', 'deleted', 'synced']);

const DEMO_EDGE_FIXTURES = {
  'edge-employee-department': {
    source: 'table-department',
    target: 'table-employee',
    sourceHandle: 'source-DEPARTMENT_ID',
    targetHandle: 'target-DEPARTMENT_ID',
    relationType: '1:N' as const,
  },
  'edge-employee-job': {
    source: 'table-job',
    target: 'table-employee',
    sourceHandle: 'source-JOB_ID',
    targetHandle: 'target-JOB_ID',
    relationType: '1:N' as const,
  },
  'edge-sales-order-customer': {
    source: 'table-customer',
    target: 'table-sales-order',
    sourceHandle: 'source-CUSTOMER_ID',
    targetHandle: 'target-CUSTOMER_ID',
    relationType: '1:N' as const,
  },
  'edge-order-item-order': {
    source: 'table-sales-order',
    target: 'table-order-item',
    sourceHandle: 'source-ORDER_ID',
    targetHandle: 'target-ORDER_ID',
    relationType: '1:N' as const,
  },
  'edge-sales-order-employee': {
    source: 'table-employee',
    target: 'table-sales-order',
    sourceHandle: 'source-EMPLOYEE_ID',
    targetHandle: 'target-SALES_ID',
    relationType: '1:N' as const,
  },
} satisfies Record<
  string,
  {
    source: string;
    target: string;
    sourceHandle: string;
    targetHandle: string;
    relationType: RelationType;
  }
>;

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

  if (!applicationId || !serviceId || !moduleId) {
    return undefined;
  }

  return {
    applicationId,
    serviceId,
    moduleId,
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
    typeof value.name === 'string' && value.name.trim().length > 0 ? value.name.trim() : undefined;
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
      ? value.tableName.trim()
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
    tableName,
    columns,
    ...(typeof value.groupId === 'string' && value.groupId.trim().length > 0
      ? { groupId: value.groupId }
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

    const edge: RelationEdge = {
      id: typeof item.id === 'string' && item.id.trim().length > 0 ? item.id : `edge-${index + 1}`,
      type: 'relation',
      source,
      target,
      ...(typeof item.sourceHandle === 'string' ? { sourceHandle: item.sourceHandle } : {}),
      ...(typeof item.targetHandle === 'string' ? { targetHandle: item.targetHandle } : {}),
      ...(relationType ? { data: { relationType } } : {}),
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

function createDemoNodes(): TableNode[] {
  return [
    {
      id: 'table-department',
      type: 'table',
      position: { x: 80, y: 80 },
      data: {
        tableName: 'DEPARTMENT',
        groupId: 'group-organization',
        columns: [
          {
            name: 'DEPARTMENT_ID',
            type: 'INT',
            isPrimaryKey: true,
            notNull: true,
            comment: '部门主键',
          },
          { name: 'DEPARTMENT_NAME', type: 'VARCHAR(100)', notNull: true, comment: '部门名称' },
          { name: 'MANAGER_ID', type: 'INT', comment: '部门负责人' },
        ],
      },
    },
    {
      id: 'table-job',
      type: 'table',
      position: { x: 450, y: 80 },
      data: {
        tableName: 'JOB',
        groupId: 'group-organization',
        columns: [
          { name: 'JOB_ID', type: 'INT', isPrimaryKey: true, notNull: true, comment: '岗位主键' },
          { name: 'JOB_TITLE', type: 'VARCHAR(100)', notNull: true, comment: '岗位名称' },
          { name: 'MIN_SALARY', type: 'DECIMAL(10,2)', comment: '最低薪资' },
        ],
      },
    },
    {
      id: 'table-employee',
      type: 'table',
      position: { x: 250, y: 300 },
      data: {
        tableName: 'EMPLOYEE',
        groupId: 'group-organization',
        columns: [
          {
            name: 'EMPLOYEE_ID',
            type: 'INT',
            isPrimaryKey: true,
            notNull: true,
            comment: '员工主键',
          },
          { name: 'EMPLOYEE_NAME', type: 'VARCHAR(100)', notNull: true, comment: '员工姓名' },
          { name: 'EMAIL', type: 'VARCHAR(150)', comment: '邮箱' },
          { name: 'JOB_ID', type: 'INT', isForeignKey: true, comment: '关联岗位' },
          { name: 'DEPARTMENT_ID', type: 'INT', isForeignKey: true, comment: '所属部门' },
        ],
      },
    },
    {
      id: 'table-customer',
      type: 'table',
      position: { x: 760, y: 70 },
      data: {
        tableName: 'CUSTOMER',
        groupId: 'group-trade',
        columns: [
          {
            name: 'CUSTOMER_ID',
            type: 'INT',
            isPrimaryKey: true,
            notNull: true,
            comment: '客户主键',
          },
          { name: 'CUSTOMER_NAME', type: 'VARCHAR(100)', notNull: true, comment: '客户名称' },
          { name: 'PHONE', type: 'VARCHAR(30)', comment: '联系电话' },
        ],
      },
    },
    {
      id: 'table-sales-order',
      type: 'table',
      position: { x: 760, y: 290 },
      data: {
        tableName: 'SALES_ORDER',
        groupId: 'group-trade',
        columns: [
          { name: 'ORDER_ID', type: 'INT', isPrimaryKey: true, notNull: true, comment: '订单主键' },
          { name: 'CUSTOMER_ID', type: 'INT', isForeignKey: true, comment: '下单客户' },
          { name: 'SALES_ID', type: 'INT', isForeignKey: true, comment: '销售负责人' },
          { name: 'ORDER_AMOUNT', type: 'DECIMAL(10,2)', comment: '订单金额' },
        ],
      },
    },
    {
      id: 'table-order-item',
      type: 'table',
      position: { x: 1120, y: 290 },
      data: {
        tableName: 'ORDER_ITEM',
        groupId: 'group-trade',
        columns: [
          {
            name: 'ORDER_ITEM_ID',
            type: 'INT',
            isPrimaryKey: true,
            notNull: true,
            comment: '明细主键',
          },
          { name: 'ORDER_ID', type: 'INT', isForeignKey: true, comment: '所属订单' },
          { name: 'PRODUCT_NAME', type: 'VARCHAR(150)', notNull: true, comment: '商品名称' },
          { name: 'QUANTITY', type: 'INT', notNull: true, comment: '数量' },
        ],
      },
    },
  ];
}

function createDemoEdges(): RelationEdge[] {
  return [
    {
      id: 'edge-employee-department',
      type: 'relation',
      ...DEMO_EDGE_FIXTURES['edge-employee-department'],
      data: { relationType: DEMO_EDGE_FIXTURES['edge-employee-department'].relationType },
    },
    {
      id: 'edge-employee-job',
      type: 'relation',
      ...DEMO_EDGE_FIXTURES['edge-employee-job'],
      data: { relationType: DEMO_EDGE_FIXTURES['edge-employee-job'].relationType },
    },
    {
      id: 'edge-sales-order-customer',
      type: 'relation',
      ...DEMO_EDGE_FIXTURES['edge-sales-order-customer'],
      data: { relationType: DEMO_EDGE_FIXTURES['edge-sales-order-customer'].relationType },
    },
    {
      id: 'edge-order-item-order',
      type: 'relation',
      ...DEMO_EDGE_FIXTURES['edge-order-item-order'],
      data: { relationType: DEMO_EDGE_FIXTURES['edge-order-item-order'].relationType },
    },
    {
      id: 'edge-sales-order-employee',
      type: 'relation',
      ...DEMO_EDGE_FIXTURES['edge-sales-order-employee'],
      data: { relationType: DEMO_EDGE_FIXTURES['edge-sales-order-employee'].relationType },
    },
  ];
}

function createDemoGroups(): DatabaseGroup[] {
  return [
    { id: 'group-organization', name: '组织架构', order: 10 },
    { id: 'group-trade', name: '交易订单', order: 20 },
  ];
}

function shouldInjectDemoTemplate(document: DatabaseERDocument): boolean {
  return (
    !document.templateVersion &&
    document.nodes.length === 0 &&
    document.edges.length === 0 &&
    document.groups.length === 0
  );
}

function migrateLegacyDemoTemplate(document: DatabaseERDocument): DatabaseERDocument {
  if (document.templateVersion !== 'demo-v1' && document.templateVersion !== 'demo-v2') {
    return document;
  }

  const migratedEdges = document.edges.map((edge) => {
    const fixture = DEMO_EDGE_FIXTURES[edge.id as keyof typeof DEMO_EDGE_FIXTURES];
    if (!fixture) {
      return edge;
    }
    return {
      ...edge,
      source: fixture.source,
      target: fixture.target,
      sourceHandle: fixture.sourceHandle,
      targetHandle: fixture.targetHandle,
      data: { ...edge.data, relationType: fixture.relationType },
    };
  });

  return {
    ...document,
    edges: migratedEdges,
    templateVersion: DEMO_TEMPLATE_VERSION,
  };
}

export function createEmptyDatabaseDocument(
  name = '未命名数据库',
  databaseType: DatabaseType = 'generic',
): DatabaseERDocument {
  return {
    id: `db-${Date.now()}`,
    name,
    databaseType,
    nodes: createDemoNodes(),
    edges: createDemoEdges(),
    groups: createDemoGroups(),
    templateVersion: DEMO_TEMPLATE_VERSION,
    viewport: { x: -120, y: -30, zoom: 0.78 },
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

  if (shouldInjectDemoTemplate(document)) {
    return {
      ...createEmptyDatabaseDocument(document.name, document.databaseType),
      id: document.id,
      name: document.name,
      ...(document.locodeResource ? { locodeResource: document.locodeResource } : {}),
    };
  }

  return migrateLegacyDemoTemplate(document);
}

export function getVisibleDatabaseGraph<
  TNode extends { id: string; data: { groupId?: string } },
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
    document.nodes.filter((node) => node.data.groupId === selectedGroupId).map((node) => node.id),
  );

  return {
    nodes: document.nodes.filter((node) => visibleNodeIds.has(node.id)),
    edges: document.edges.filter(
      (edge) => visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target),
    ),
  };
}
