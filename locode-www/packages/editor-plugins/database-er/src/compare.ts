import { cloneRemoteDatabaseSnapshot } from './adapters';
import { rehydrateMockDatabaseDocument } from './mock-data';
import type {
  ColumnCompareState,
  ColumnDef,
  DatabaseCompareResult,
  DatabaseERDocument,
  DeleteIntentAction,
  DisplayColumn,
  DisplaySchemaStatus,
  DisplayTableNode,
  RemoteColumnSnapshot,
  RemoteDatabaseSnapshot,
  RemoteTableSnapshot,
  SchemaStatus,
  TableCompareState,
  TableNode,
} from './types';

const REMOTE_PROJECTION_PREFIX = '__remote_projection__';
const MOCK_REMOTE_SNAPSHOT_VERSION = 'mock-v2';
const MOCK_DELETE_INTENT_ACTIONS: DeleteIntentAction[] = [
  {
    kind: 'column',
    tableName: 'SALES_ORDER',
    columnName: 'ORDER_STATUS',
    action: 'delete',
    timestamp: '2026-04-10T14:20:00.000Z',
  },
  {
    kind: 'column',
    tableName: 'EMPLOYEE',
    columnName: 'LEGACY_EMP_NO',
    action: 'delete',
    timestamp: '2026-04-10T14:22:00.000Z',
  },
  {
    kind: 'table',
    tableName: 'ARCHIVE_LOG',
    action: 'delete',
    timestamp: '2026-04-10T14:25:00.000Z',
  },
];

function clonePersistedColumn(column: ColumnDef): ColumnDef {
  return {
    name: column.name,
    type: column.type,
    ...(column.isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(column.isForeignKey ? { isForeignKey: true } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue ? { defaultValue: column.defaultValue } : {}),
    ...(column.syncState ? { syncState: column.syncState } : {}),
  };
}

function cloneRemoteColumn(column: RemoteColumnSnapshot): RemoteColumnSnapshot {
  return {
    name: column.name,
    type: column.type,
    ...(column.isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(column.isForeignKey ? { isForeignKey: true } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue ? { defaultValue: column.defaultValue } : {}),
  };
}

function toRemoteColumn(column: ColumnDef): RemoteColumnSnapshot {
  return {
    name: column.name,
    type: column.type,
    ...(column.isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(column.isForeignKey ? { isForeignKey: true } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue ? { defaultValue: column.defaultValue } : {}),
  };
}

function toPersistedColumn(remoteColumn: RemoteColumnSnapshot): ColumnDef {
  return {
    name: remoteColumn.name,
    type: remoteColumn.type,
    ...(remoteColumn.isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(remoteColumn.isForeignKey ? { isForeignKey: true } : {}),
    ...(remoteColumn.comment ? { comment: remoteColumn.comment } : {}),
    ...(remoteColumn.notNull ? { notNull: true } : {}),
    ...(remoteColumn.autoIncrement ? { autoIncrement: true } : {}),
    ...(remoteColumn.defaultValue ? { defaultValue: remoteColumn.defaultValue } : {}),
  };
}

function toDisplayColumn(
  column: ColumnDef | RemoteColumnSnapshot,
  options: {
    schemaStatus: SchemaStatus;
    displayStatus: DisplaySchemaStatus;
    isProjected?: boolean;
    syncState?: ColumnDef['syncState'];
  },
): DisplayColumn {
  return {
    name: column.name,
    type: column.type,
    ...(column.isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(column.isForeignKey ? { isForeignKey: true } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue ? { defaultValue: column.defaultValue } : {}),
    ...(options.syncState ? { syncState: options.syncState } : {}),
    schemaStatus: options.schemaStatus,
    displayStatus: options.displayStatus,
    ...(options.isProjected ? { isProjected: true } : {}),
  };
}

function cloneRemoteTable(table: RemoteTableSnapshot): RemoteTableSnapshot {
  return {
    ...table,
    position: { ...table.position },
    columns: table.columns.map(cloneRemoteColumn),
  };
}

function toRemoteTable(node: TableNode): RemoteTableSnapshot {
  return {
    id: node.id,
    tableName: node.data.tableName,
    ...(node.data.groupId ? { groupId: node.data.groupId } : {}),
    position: { ...node.position },
    columns: node.data.columns.map(toRemoteColumn),
  };
}

function findTable(document: DatabaseERDocument, tableName: string) {
  return document.nodes.find((node) => node.data.tableName === tableName);
}

function findColumn<T extends { name: string }>(columns: T[], columnName: string) {
  return columns.find((column) => column.name === columnName);
}

function hasDeleteIntent(
  actions: DeleteIntentAction[],
  tableName: string,
  columnName?: string,
) {
  if (columnName && actions.some((action) => (
    action.action === 'delete'
    && action.kind === 'table'
    && action.tableName === tableName
  ))) {
    return true;
  }
  return actions.some((action) => (
    action.action === 'delete'
    && action.tableName === tableName
    && action.kind === (columnName ? 'column' : 'table')
    && (columnName ? action.columnName === columnName : true)
  ));
}

function resolveDisplayStatus(
  status: SchemaStatus,
  actions: DeleteIntentAction[],
  tableName: string,
  columnName?: string,
): DisplaySchemaStatus {
  if (status !== 'remote_only') {
    return status;
  }
  return hasDeleteIntent(actions, tableName, columnName) ? 'deleted_intent' : 'remote_missing';
}

function areColumnsEquivalent(localColumn: ColumnDef, remoteColumn: RemoteColumnSnapshot) {
  return localColumn.name === remoteColumn.name
    && localColumn.type === remoteColumn.type
    && Boolean(localColumn.isPrimaryKey) === Boolean(remoteColumn.isPrimaryKey)
    && Boolean(localColumn.isForeignKey) === Boolean(remoteColumn.isForeignKey)
    && Boolean(localColumn.notNull) === Boolean(remoteColumn.notNull)
    && Boolean(localColumn.autoIncrement) === Boolean(remoteColumn.autoIncrement)
    && (localColumn.defaultValue ?? '') === (remoteColumn.defaultValue ?? '')
    && (localColumn.comment ?? '') === (remoteColumn.comment ?? '');
}

function compareColumns(
  tableName: string,
  localColumns: ColumnDef[],
  remoteColumns: RemoteColumnSnapshot[],
  deleteIntentActions: DeleteIntentAction[],
): ColumnCompareState[] {
  const seen = new Set<string>();
  const orderedNames = [
    ...localColumns.map((column) => column.name),
    ...remoteColumns.map((column) => column.name),
  ].filter((columnName) => {
    if (seen.has(columnName)) {
      return false;
    }
    seen.add(columnName);
    return true;
  });

  return orderedNames.map((columnName) => {
    const localColumn = findColumn(localColumns, columnName);
    const remoteColumn = findColumn(remoteColumns, columnName);
    if (localColumn && remoteColumn) {
      const status = areColumnsEquivalent(localColumn, remoteColumn) ? 'synced' : 'different';
      return {
        tableName,
        columnName,
        status,
        source: 'both',
        localColumn,
        remoteColumn,
        displayStatus: resolveDisplayStatus(status, deleteIntentActions, tableName, columnName),
      };
    }
    if (localColumn) {
      return {
        tableName,
        columnName,
        status: 'local_only',
        source: 'local',
        localColumn,
        displayStatus: 'local_only',
      };
    }
    return {
      tableName,
      columnName,
      status: 'remote_only',
      source: 'remote',
      remoteColumn: remoteColumn!,
      displayStatus: resolveDisplayStatus('remote_only', deleteIntentActions, tableName, columnName),
    };
  });
}

function compareTable(
  localNode: TableNode | undefined,
  remoteTable: RemoteTableSnapshot | undefined,
  deleteIntentActions: DeleteIntentAction[],
): TableCompareState {
  if (localNode && remoteTable) {
    const columns = compareColumns(
      localNode.data.tableName,
      localNode.data.columns,
      remoteTable.columns,
      deleteIntentActions,
    );
    const status = columns.some((column) => column.status !== 'synced') ? 'different' : 'synced';
    return {
      tableName: localNode.data.tableName,
      status,
      displayStatus: resolveDisplayStatus(status, deleteIntentActions, localNode.data.tableName),
      source: 'both',
      localNodeId: localNode.id,
      remoteTableId: remoteTable.id,
      ...(localNode.data.groupId ?? remoteTable.groupId
        ? { groupId: localNode.data.groupId ?? remoteTable.groupId }
        : {}),
      columns,
    };
  }
  if (localNode) {
    return {
      tableName: localNode.data.tableName,
      status: 'local_only',
      displayStatus: 'local_only',
      source: 'local',
      localNodeId: localNode.id,
      ...(localNode.data.groupId ? { groupId: localNode.data.groupId } : {}),
      columns: localNode.data.columns.map((column) => ({
        tableName: localNode.data.tableName,
        columnName: column.name,
        status: 'local_only',
        source: 'local',
        localColumn: column,
        displayStatus: 'local_only',
      })),
    };
  }
  const remoteTableName = remoteTable?.tableName ?? 'UNKNOWN';
  return {
    tableName: remoteTableName,
    status: 'remote_only',
    displayStatus: resolveDisplayStatus('remote_only', deleteIntentActions, remoteTableName),
    source: 'remote',
    ...(remoteTable?.id ? { remoteTableId: remoteTable.id } : {}),
    ...(remoteTable?.groupId ? { groupId: remoteTable.groupId } : {}),
    columns: (remoteTable?.columns ?? []).map((column) => ({
      tableName: remoteTableName,
      columnName: column.name,
      status: 'remote_only',
      source: 'remote',
      remoteColumn: column,
      displayStatus: resolveDisplayStatus('remote_only', deleteIntentActions, remoteTableName, column.name),
    })),
  };
}

function createRemoteOnlyTables(): RemoteTableSnapshot[] {
  return [
    {
      id: 'remote-table-location',
      tableName: 'LOCATION',
      groupId: 'group-trade',
      position: { x: 1120, y: 520 },
      columns: [
        { name: 'LOCATION_ID', type: 'INT', isPrimaryKey: true, notNull: true, comment: '地区主键' },
        { name: 'LOCATION_NAME', type: 'VARCHAR(120)', notNull: true, comment: '地区名称' },
        { name: 'COUNTRY_CODE', type: 'VARCHAR(8)', comment: '国家编码' },
      ],
    },
    {
      id: 'remote-table-archive-log',
      tableName: 'ARCHIVE_LOG',
      groupId: 'group-trade',
      position: { x: 1120, y: 700 },
      columns: [
        { name: 'ARCHIVE_LOG_ID', type: 'INT', isPrimaryKey: true, notNull: true, comment: '归档日志主键' },
        { name: 'ORDER_ID', type: 'INT', isForeignKey: true, comment: '关联订单' },
        { name: 'ARCHIVED_AT', type: 'DATETIME', notNull: true, comment: '归档时间' },
      ],
    },
  ];
}

function resolveRemoteProjectionPosition(
  document: DatabaseERDocument,
  remoteTable: RemoteTableSnapshot,
  placementIndex: number,
): { x: number; y: number } {
  const siblingNodes = document.nodes.filter((node) => (
    node.data.groupId === remoteTable.groupId
  ));

  if (siblingNodes.length === 0) {
    return { ...remoteTable.position };
  }

  const maxX = Math.max(...siblingNodes.map((node) => node.position.x));
  const maxY = Math.max(...siblingNodes.map((node) => node.position.y));

  return {
    x: maxX + 360,
    y: maxY + placementIndex * 170,
  };
}

function buildMockRemoteTable(tableName: string, node: TableNode): RemoteTableSnapshot | undefined {
  if (tableName === 'ORDER_ITEM') {
    return undefined;
  }
  if (tableName === 'EMPLOYEE') {
    return {
      ...toRemoteTable(node),
      columns: [
        { name: 'EMPLOYEE_ID', type: 'INT', isPrimaryKey: true, notNull: true, comment: '员工主键' },
        { name: 'EMPLOYEE_NAME', type: 'VARCHAR(120)', notNull: true, comment: '员工姓名（远端）' },
        { name: 'JOB_ID', type: 'INT', isForeignKey: true, comment: '关联岗位' },
        { name: 'DEPARTMENT_ID', type: 'INT', isForeignKey: true, comment: '所属部门' },
        { name: 'PHONE_EXT', type: 'VARCHAR(12)', comment: '分机号' },
        { name: 'LEGACY_EMP_NO', type: 'VARCHAR(24)', comment: '历史工号' },
      ],
    };
  }
  if (tableName === 'SALES_ORDER') {
    return {
      ...toRemoteTable(node),
      columns: [
        { name: 'ORDER_ID', type: 'INT', isPrimaryKey: true, notNull: true, comment: '订单主键' },
        { name: 'CUSTOMER_ID', type: 'INT', isForeignKey: true, comment: '下单客户' },
        { name: 'ORDER_AMOUNT', type: 'DECIMAL(12,2)', comment: '订单金额' },
        { name: 'ORDER_STATUS', type: 'VARCHAR(20)', comment: '订单状态' },
        { name: 'PAYMENT_CHANNEL', type: 'VARCHAR(30)', comment: '支付渠道' },
      ],
    };
  }
  return toRemoteTable(node);
}

function buildSyncedDisplayNode(node: TableNode): DisplayTableNode {
  return {
    ...node,
    data: {
      ...node.data,
      schemaStatus: 'synced',
      displayStatus: 'synced',
      statusOrigin: 'both',
      columns: node.data.columns.map((column) => toDisplayColumn(column, {
        schemaStatus: 'synced',
        displayStatus: 'synced',
        syncState: column.syncState,
      })),
    },
  };
}

export function getRemoteProjectionNodeId(tableName: string) {
  return `${REMOTE_PROJECTION_PREFIX}${tableName}`;
}

export function getCurrentMockRemoteSnapshotId(document: DatabaseERDocument) {
  return `${document.id}-remote-${MOCK_REMOTE_SNAPSHOT_VERSION}`;
}

export function isCurrentMockRemoteSnapshot(
  document: DatabaseERDocument,
  remoteSnapshot: RemoteDatabaseSnapshot | undefined,
) {
  if (!remoteSnapshot) {
    return false;
  }
  return remoteSnapshot.id === getCurrentMockRemoteSnapshotId(document);
}

export function createMockRemoteSnapshot(document: DatabaseERDocument): RemoteDatabaseSnapshot {
  const mockBaseline = document.mockResourceKey ? rehydrateMockDatabaseDocument(document) : undefined;
  if (
    mockBaseline?.mockResourceKey === 'production-mysql'
    && mockBaseline.nodes.length === 0
    && mockBaseline.edges.length === 0
    && mockBaseline.groups.length === 0
  ) {
    return {
      id: getCurrentMockRemoteSnapshotId(document),
      name: `${document.name}-remote`,
      ...(document.databaseType ? { databaseType: document.databaseType } : {}),
      tables: [],
    };
  }

  const remoteTables: RemoteTableSnapshot[] = document.nodes
    .map((node) => buildMockRemoteTable(node.data.tableName, node))
    .filter((table): table is RemoteTableSnapshot => Boolean(table));

  remoteTables.push(...createRemoteOnlyTables());

  return {
    id: getCurrentMockRemoteSnapshotId(document),
    name: `${document.name}-remote`,
    ...(document.databaseType ? { databaseType: document.databaseType } : {}),
    tables: remoteTables.map(cloneRemoteTable),
  };
}

function buildPushPreview(compareTables: TableCompareState[]): string[] {
  const lines: string[] = [];
  for (const table of compareTables) {
    if (table.status === 'local_only') {
      lines.push(`[发布] 新增表 ${table.tableName}`);
      continue;
    }
    if (table.status !== 'different') {
      continue;
    }
    for (const column of table.columns) {
      if (column.status === 'local_only') {
        lines.push(`[发布] ${table.tableName} 新增字段 ${column.columnName}`);
      } else if (column.status === 'different') {
        lines.push(`[发布] ${table.tableName} 修改字段 ${column.columnName}`);
      }
    }
  }
  return lines;
}

function buildPullPreview(compareTables: TableCompareState[]): string[] {
  const lines: string[] = [];
  for (const table of compareTables) {
    if (table.status === 'remote_only') {
      lines.push(`[同步] 拉取远端表 ${table.tableName}`);
      continue;
    }
    if (table.status !== 'different') {
      continue;
    }
    for (const column of table.columns) {
      if (column.status === 'remote_only') {
        lines.push(`[同步] ${table.tableName} 拉取字段 ${column.columnName}`);
      } else if (column.status === 'different') {
        lines.push(`[同步] ${table.tableName} 覆盖字段 ${column.columnName}`);
      }
    }
  }
  return lines;
}

export function compareDatabaseSchemas(
  document: DatabaseERDocument,
  remoteSnapshot: RemoteDatabaseSnapshot,
): DatabaseCompareResult {
  const deleteIntentActions = MOCK_DELETE_INTENT_ACTIONS.map((action) => ({ ...action }));
  const localMap = new Map(document.nodes.map((node) => [node.data.tableName, node]));
  const remoteMap = new Map(remoteSnapshot.tables.map((table) => [table.tableName, table]));
  const tableNames = Array.from(new Set([...localMap.keys(), ...remoteMap.keys()]));
  const tables = tableNames.map((tableName) => (
    compareTable(localMap.get(tableName), remoteMap.get(tableName), deleteIntentActions)
  ));
  return {
    scannedAt: new Date().toISOString(),
    remoteSnapshot,
    tables,
    pullPreview: buildPullPreview(tables),
    pushPreview: buildPushPreview(tables),
    deleteIntentActions,
  };
}

export function buildDisplayNodes(
  document: DatabaseERDocument,
  compareResult: DatabaseCompareResult | undefined,
): DisplayTableNode[] {
  if (!compareResult) {
    return document.nodes.map(buildSyncedDisplayNode);
  }

  const tableStateMap = new Map(compareResult.tables.map((table) => [table.tableName, table]));
  const displayNodes = document.nodes.map((node) => {
    const tableState = tableStateMap.get(node.data.tableName);
    if (!tableState) {
      return buildSyncedDisplayNode(node);
    }

    const localColumnMap = new Map(node.data.columns.map((column) => [column.name, column]));
    const displayColumns: DisplayColumn[] = [];

    for (const columnState of tableState.columns) {
      const localColumn = localColumnMap.get(columnState.columnName) ?? columnState.localColumn;
      const remoteColumn = columnState.remoteColumn;
      const baseColumn = localColumn ?? remoteColumn;

      if (!baseColumn) {
        continue;
      }

      displayColumns.push(
        toDisplayColumn(baseColumn, {
          schemaStatus: columnState.status,
          displayStatus: columnState.displayStatus,
          ...(localColumn ? { syncState: localColumn.syncState } : {}),
          ...(localColumn ? {} : { isProjected: true }),
        }),
      );
    }

    return {
      ...node,
      data: {
        ...node.data,
        schemaStatus: tableState.status,
        displayStatus: tableState.displayStatus,
        statusOrigin: tableState.source,
        columns: displayColumns.length > 0
          ? displayColumns
          : node.data.columns.map((column) => toDisplayColumn(column, {
              schemaStatus: 'synced',
              displayStatus: 'synced',
              syncState: column.syncState,
            })),
      },
    };
  });

  const remoteOnlyNodes: DisplayTableNode[] = [];
  const projectionCountByGroup = new Map<string, number>();
  for (const table of compareResult.tables) {
    if (table.status !== 'remote_only') {
      continue;
    }
    const remoteTable = compareResult.remoteSnapshot.tables.find((item) => item.tableName === table.tableName);
    if (!remoteTable) {
      continue;
    }
    const groupKey = remoteTable.groupId ?? '__ungrouped__';
    const placementIndex = projectionCountByGroup.get(groupKey) ?? 0;
    projectionCountByGroup.set(groupKey, placementIndex + 1);
    remoteOnlyNodes.push({
      id: getRemoteProjectionNodeId(table.tableName),
      type: 'table',
      position: resolveRemoteProjectionPosition(document, remoteTable, placementIndex),
      data: {
        tableName: remoteTable.tableName,
        columns: remoteTable.columns.map((column) => toDisplayColumn(column, {
          schemaStatus: 'remote_only',
          displayStatus: table.columns.find((item) => item.columnName === column.name)?.displayStatus ?? table.displayStatus,
          isProjected: true,
        })),
        ...(remoteTable.groupId ? { groupId: remoteTable.groupId } : {}),
        schemaStatus: 'remote_only',
        displayStatus: table.displayStatus,
        statusOrigin: 'remote',
        isRemoteProjection: true,
      },
    });
  }

  return [...displayNodes, ...remoteOnlyNodes];
}

export function applyPullToDocument(
  document: DatabaseERDocument,
  compareResult: DatabaseCompareResult,
): DatabaseERDocument {
  const remoteMap = new Map(compareResult.remoteSnapshot.tables.map((table) => [table.tableName, table]));
  const nextNodes = document.nodes.map((node) => {
    const remoteTable = remoteMap.get(node.data.tableName);
    if (!remoteTable) {
      return node;
    }

    const localColumns = node.data.columns;
    const remoteColumns = remoteTable.columns;
    const nextColumns = localColumns.map((column) => {
      const remoteColumn = findColumn(remoteColumns, column.name);
      if (!remoteColumn) {
        return clonePersistedColumn(column);
      }
      const status = compareResult.tables
        .find((table) => table.tableName === node.data.tableName)
        ?.columns.find((item) => item.columnName === column.name)?.status;
      if (status === 'different') {
        return {
          ...toPersistedColumn(remoteColumn),
          ...(column.syncState ? { syncState: column.syncState } : {}),
        };
      }
      return clonePersistedColumn(column);
    });

    for (const remoteColumn of remoteColumns) {
      if (!findColumn(nextColumns, remoteColumn.name)) {
        nextColumns.push({
          ...toPersistedColumn(remoteColumn),
        });
      }
    }

    return {
      ...node,
      data: {
        ...node.data,
        columns: nextColumns,
      },
    };
  });

  const existingNames = new Set(nextNodes.map((node) => node.data.tableName));
  for (const tableState of compareResult.tables) {
    if (tableState.status !== 'remote_only') {
      continue;
    }
    const remoteTable = remoteMap.get(tableState.tableName);
    if (!remoteTable || existingNames.has(remoteTable.tableName)) {
      continue;
    }
    nextNodes.push({
      id: remoteTable.id,
      type: 'table',
      position: { ...remoteTable.position },
      data: {
        tableName: remoteTable.tableName,
        ...(remoteTable.groupId ? { groupId: remoteTable.groupId } : {}),
        columns: remoteTable.columns.map(toPersistedColumn),
      },
    });
  }

  return {
    ...document,
    nodes: nextNodes,
  };
}

export function applyPushToRemoteSnapshot(
  document: DatabaseERDocument,
  remoteSnapshot: RemoteDatabaseSnapshot,
  compareResult: DatabaseCompareResult,
): RemoteDatabaseSnapshot {
  const nextSnapshot = cloneRemoteDatabaseSnapshot(remoteSnapshot);
  const nextTableMap = new Map(nextSnapshot.tables.map((table) => [table.tableName, table]));

  for (const tableState of compareResult.tables) {
    if (tableState.status === 'remote_only') {
      continue;
    }

    const localNode = findTable(document, tableState.tableName);
    if (!localNode) {
      continue;
    }

    const existingTable = nextTableMap.get(tableState.tableName);
    if (!existingTable) {
      const localTable = toRemoteTable(localNode);
      nextSnapshot.tables.push(localTable);
      nextTableMap.set(localTable.tableName, localTable);
      continue;
    }

    for (const columnState of tableState.columns) {
      if (columnState.status === 'remote_only') {
        continue;
      }
      const localColumn = columnState.localColumn ?? findColumn(localNode.data.columns, columnState.columnName);
      if (!localColumn) {
        continue;
      }
      const existingColumn = findColumn(existingTable.columns, columnState.columnName);
      if (!existingColumn) {
        existingTable.columns.push(toRemoteColumn(localColumn));
        continue;
      }
      if (columnState.status === 'different') {
        Object.assign(existingColumn, toRemoteColumn(localColumn));
      }
    }
  }

  return nextSnapshot;
}
