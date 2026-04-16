import {
  cloneDraftDatabaseSnapshot,
  cloneMetadataDatabaseSnapshot,
} from './adapters';
import { rehydrateMockDatabaseDocument } from './mock-data';
import type {
  ColumnCompareState,
  ColumnDef,
  DatabaseCompareResult,
  DatabaseERDocument,
  DeleteIntentAction,
  DraftColumnSnapshot,
  DraftDatabaseSnapshot,
  DraftTableSnapshot,
  DisplayColumn,
  DisplaySchemaStatus,
  DisplayTableNode,
  MetadataColumnSnapshot,
  MetadataDatabaseSnapshot,
  MetadataTableSnapshot,
  PhysicalColumnDriftState,
  PhysicalColumnSnapshot,
  PhysicalDriftResult,
  PhysicalDriftStatus,
  PhysicalTableSnapshot,
  RemoteColumnSnapshot,
  RemoteDatabaseSnapshot,
  RemoteTableSnapshot,
  SchemaStatus,
  TableCompareState,
  TableNode,
} from './types';

const REMOTE_PROJECTION_PREFIX = '__remote_projection__';
const MOCK_REMOTE_SNAPSHOT_VERSION = 'mock-v2';
const publishedDiffDebugCache = new Map<string, string>();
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

function cloneDraftColumn(column: DraftColumnSnapshot): DraftColumnSnapshot {
  return {
    name: column.name,
    type: column.type,
    ...(column.isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(column.isForeignKey ? { isForeignKey: true } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(column.fieldLabelName ? { fieldLabelName: column.fieldLabelName } : {}),
    ...(column.columnComment ? { columnComment: column.columnComment } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue ? { defaultValue: column.defaultValue } : {}),
  };
}

function cloneMetadataColumn(column: MetadataColumnSnapshot): MetadataColumnSnapshot {
  return {
    name: column.name,
    type: column.type,
    ...(column.isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(column.isForeignKey ? { isForeignKey: true } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(column.fieldLabelName ? { fieldLabelName: column.fieldLabelName } : {}),
    ...(column.columnComment ? { columnComment: column.columnComment } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue ? { defaultValue: column.defaultValue } : {}),
  };
}

function toDraftColumn(column: ColumnDef): DraftColumnSnapshot {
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

function toPersistedColumn(remoteColumn: MetadataColumnSnapshot | RemoteColumnSnapshot): ColumnDef {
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
  column: ColumnDef | DraftColumnSnapshot | MetadataColumnSnapshot | PhysicalColumnSnapshot,
  options: {
    schemaStatus: SchemaStatus;
    displayStatus: DisplaySchemaStatus;
    isProjected?: boolean;
    syncState?: ColumnDef['syncState'];
  },
): DisplayColumn {
  const fieldLabelName = 'fieldLabelName' in column && typeof column.fieldLabelName === 'string'
    ? column.fieldLabelName
    : undefined;
  const explicitColumnComment = 'columnComment' in column && typeof column.columnComment === 'string'
    ? column.columnComment
    : undefined;
  const columnComment = explicitColumnComment
    ?? (column.comment && column.comment !== fieldLabelName ? column.comment : undefined);

  return {
    name: column.name,
    type: column.type,
    ...(column.isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(column.isForeignKey ? { isForeignKey: true } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(fieldLabelName ? { fieldLabelName } : {}),
    ...(columnComment ? { columnComment } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue ? { defaultValue: column.defaultValue } : {}),
    ...(options.syncState ? { syncState: options.syncState } : {}),
    schemaStatus: options.schemaStatus,
    displayStatus: options.displayStatus,
    ...(options.isProjected ? { isProjected: true } : {}),
  };
}

function cloneMetadataTable(table: MetadataTableSnapshot): MetadataTableSnapshot {
  return {
    ...table,
    position: { ...table.position },
    columns: table.columns.map(cloneMetadataColumn),
  };
}

function toMetadataTable(node: TableNode): MetadataTableSnapshot {
  return {
    id: node.id,
    tableName: node.data.tableName,
    ...(node.data.groupId ? { groupId: node.data.groupId } : {}),
    position: { ...node.position },
    columns: node.data.columns.map((column) => ({ ...toDraftColumn(column) })),
  };
}

function findTable(document: DatabaseERDocument, tableName: string) {
  return document.nodes.find(
    (node) => normalizeLookupName(node.data.tableName) === normalizeLookupName(tableName),
  );
}

function normalizeLookupName(value: string): string {
  return value.trim().toUpperCase();
}

function findColumn<T extends { name: string }>(columns: T[], columnName: string) {
  const targetKey = normalizeLookupName(columnName);
  return columns.find((column) => normalizeLookupName(column.name) === targetKey);
}

function getTableLookupKey(table: { id: string; tableName: string }) {
  return table.id.trim().length > 0 ? `id:${table.id}` : `name:${normalizeLookupName(table.tableName)}`;
}

function createDraftSnapshotFromDocument(document: DatabaseERDocument): DraftDatabaseSnapshot {
  return {
    id: document.id,
    name: document.name,
    ...(document.databaseType ? { databaseType: document.databaseType } : {}),
    tables: document.nodes.map<DraftTableSnapshot>((node) => ({
      id: node.id,
      tableName: node.data.tableName,
      ...(node.data.groupId ? { groupId: node.data.groupId } : {}),
      position: { ...node.position },
      columns: node.data.columns.map(toDraftColumn),
    })),
  };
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

function areColumnsEquivalent(localColumn: DraftColumnSnapshot, remoteColumn: MetadataColumnSnapshot) {
  return normalizeLookupName(localColumn.name) === normalizeLookupName(remoteColumn.name)
    && localColumn.type === remoteColumn.type
    && Boolean(localColumn.isPrimaryKey) === Boolean(remoteColumn.isPrimaryKey)
    && Boolean(localColumn.isForeignKey) === Boolean(remoteColumn.isForeignKey)
    && Boolean(localColumn.notNull) === Boolean(remoteColumn.notNull)
    && Boolean(localColumn.autoIncrement) === Boolean(remoteColumn.autoIncrement)
    && (localColumn.defaultValue ?? '') === (remoteColumn.defaultValue ?? '')
    && (localColumn.comment ?? '') === (remoteColumn.comment ?? '');
}

function getDraftMetadataColumnDifferenceKeys(
  localColumn: DraftColumnSnapshot,
  remoteColumn: MetadataColumnSnapshot,
) {
  const differenceKeys: string[] = [];
  if (normalizeLookupName(localColumn.name) !== normalizeLookupName(remoteColumn.name)) {
    differenceKeys.push('name');
  }
  if (localColumn.type !== remoteColumn.type) {
    differenceKeys.push('type');
  }
  if (Boolean(localColumn.isPrimaryKey) !== Boolean(remoteColumn.isPrimaryKey)) {
    differenceKeys.push('isPrimaryKey');
  }
  if (Boolean(localColumn.isForeignKey) !== Boolean(remoteColumn.isForeignKey)) {
    differenceKeys.push('isForeignKey');
  }
  if (Boolean(localColumn.notNull) !== Boolean(remoteColumn.notNull)) {
    differenceKeys.push('notNull');
  }
  if (Boolean(localColumn.autoIncrement) !== Boolean(remoteColumn.autoIncrement)) {
    differenceKeys.push('autoIncrement');
  }
  if ((localColumn.defaultValue ?? '') !== (remoteColumn.defaultValue ?? '')) {
    differenceKeys.push('defaultValue');
  }
  if ((localColumn.comment ?? '') !== (remoteColumn.comment ?? '')) {
    differenceKeys.push('comment');
  }
  return differenceKeys;
}

function logPublishedDraftMetadataDifferences(
  document: DatabaseERDocument,
  compareTables: TableCompareState[],
  enabled: boolean | undefined,
) {
  if (!enabled || typeof console === 'undefined') {
    return;
  }

  for (const table of compareTables) {
    if (table.publishStatus !== 'S' || table.status === 'synced') {
      continue;
    }

    const payload = {
      tableName: table.tableName,
      status: table.status,
      publishStatus: table.publishStatus,
      columns: table.columns
        .filter((column) => column.status !== 'synced')
        .map((column) => ({
          columnName: column.columnName,
          status: column.status,
          differenceKeys:
            column.localColumn && column.remoteColumn
              ? getDraftMetadataColumnDifferenceKeys(column.localColumn, column.remoteColumn)
              : [],
          local: column.localColumn
            ? {
                type: column.localColumn.type,
                isPrimaryKey: Boolean(column.localColumn.isPrimaryKey),
                isForeignKey: Boolean(column.localColumn.isForeignKey),
                notNull: Boolean(column.localColumn.notNull),
                autoIncrement: Boolean(column.localColumn.autoIncrement),
                defaultValue: column.localColumn.defaultValue ?? '',
                comment: column.localColumn.comment ?? '',
              }
            : null,
          metadata: column.remoteColumn
            ? {
                type: column.remoteColumn.type,
                isPrimaryKey: Boolean(column.remoteColumn.isPrimaryKey),
                isForeignKey: Boolean(column.remoteColumn.isForeignKey),
                notNull: Boolean(column.remoteColumn.notNull),
                autoIncrement: Boolean(column.remoteColumn.autoIncrement),
                defaultValue: column.remoteColumn.defaultValue ?? '',
                comment: column.remoteColumn.comment ?? '',
              }
            : null,
        })),
    };

    const cacheKey = `${document.id}:${table.tableName}`;
    const signature = JSON.stringify(payload);
    if (publishedDiffDebugCache.get(cacheKey) === signature) {
      continue;
    }
    publishedDiffDebugCache.set(cacheKey, signature);

    console.groupCollapsed(
      `[database-er] 已发布表仍有差异: ${table.tableName}`,
    );
    console.log(payload);
    console.groupEnd();
  }
}

function areMetadataAndPhysicalColumnsEquivalent(
  metadataColumn: MetadataColumnSnapshot,
  physicalColumn: PhysicalColumnSnapshot,
) {
  return normalizeLookupName(metadataColumn.name) === normalizeLookupName(physicalColumn.name)
    && metadataColumn.type === physicalColumn.type
    && Boolean(metadataColumn.isPrimaryKey) === Boolean(physicalColumn.isPrimaryKey)
    && Boolean(metadataColumn.isForeignKey) === Boolean(physicalColumn.isForeignKey)
    && Boolean(metadataColumn.notNull) === Boolean(physicalColumn.notNull)
    && Boolean(metadataColumn.autoIncrement) === Boolean(physicalColumn.autoIncrement)
    && (metadataColumn.defaultValue ?? '') === (physicalColumn.defaultValue ?? '')
    && (metadataColumn.comment ?? '') === (physicalColumn.comment ?? '');
}

function compareColumns(
  tableName: string,
  localColumns: DraftColumnSnapshot[],
  remoteColumns: MetadataColumnSnapshot[],
  deleteIntentActions: DeleteIntentAction[],
): ColumnCompareState[] {
  const seen = new Set<string>();
  const orderedNames = [
    ...localColumns.map((column) => normalizeLookupName(column.name)),
    ...remoteColumns.map((column) => normalizeLookupName(column.name)),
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
        columnName: localColumn.name,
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
        columnName: localColumn.name,
        status: 'local_only',
        source: 'local',
        localColumn,
        displayStatus: 'local_only',
      };
    }
    return {
      tableName,
      columnName: remoteColumn!.name,
      status: 'remote_only',
      source: 'remote',
      remoteColumn: remoteColumn!,
      displayStatus: resolveDisplayStatus('remote_only', deleteIntentActions, tableName, columnName),
    };
  });
}

function compareTable(
  localTable: DraftTableSnapshot | undefined,
  metadataTable: MetadataTableSnapshot | undefined,
  localNodeId: string | undefined,
  deleteIntentActions: DeleteIntentAction[],
): TableCompareState {
  if (localTable && metadataTable) {
    const columns = compareColumns(
      localTable.tableName,
      localTable.columns,
      metadataTable.columns,
      deleteIntentActions,
    );
    const status = columns.some((column) => column.status !== 'synced') ? 'different' : 'synced';
    return {
      tableName: localTable.tableName,
      status,
      displayStatus: resolveDisplayStatus(status, deleteIntentActions, localTable.tableName),
      source: 'both',
      ...(localNodeId ? { localNodeId } : {}),
      draftTableId: localTable.id,
      metadataTableId: metadataTable.id,
      ...(localTable.groupId ?? metadataTable.groupId
        ? { groupId: localTable.groupId ?? metadataTable.groupId }
        : {}),
      columns,
      ...(localTable.publishStatus ? { publishStatus: localTable.publishStatus } : {}),
    };
  }
  if (localTable) {
    return {
      tableName: localTable.tableName,
      status: 'local_only',
      displayStatus: 'local_only',
      source: 'local',
      ...(localNodeId ? { localNodeId } : {}),
      draftTableId: localTable.id,
      ...(localTable.groupId ? { groupId: localTable.groupId } : {}),
      ...(localTable.publishStatus ? { publishStatus: localTable.publishStatus } : {}),
      columns: localTable.columns.map((column) => ({
        tableName: localTable.tableName,
        columnName: column.name,
        status: 'local_only',
        source: 'local',
        localColumn: column,
        displayStatus: 'local_only',
      })),
    };
  }
  const remoteTableName = metadataTable?.tableName ?? 'UNKNOWN';
  return {
    tableName: remoteTableName,
    status: 'remote_only',
    displayStatus: resolveDisplayStatus('remote_only', deleteIntentActions, remoteTableName),
    source: 'remote',
    ...(metadataTable?.id ? { metadataTableId: metadataTable.id } : {}),
    ...(metadataTable?.groupId ? { groupId: metadataTable.groupId } : {}),
    columns: (metadataTable?.columns ?? []).map((column) => ({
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
      ...toMetadataTable(node),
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
      ...toMetadataTable(node),
      columns: [
        { name: 'ORDER_ID', type: 'INT', isPrimaryKey: true, notNull: true, comment: '订单主键' },
        { name: 'CUSTOMER_ID', type: 'INT', isForeignKey: true, comment: '下单客户' },
        { name: 'ORDER_AMOUNT', type: 'DECIMAL(12,2)', comment: '订单金额' },
        { name: 'ORDER_STATUS', type: 'VARCHAR(20)', comment: '订单状态' },
        { name: 'PAYMENT_CHANNEL', type: 'VARCHAR(30)', comment: '支付渠道' },
      ],
    };
  }
  return toMetadataTable(node);
}

function sanitizeDisplayText(value: string | undefined): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function resolveDisplayLabel(
  name: string,
  ...values: Array<string | undefined>
): string | undefined {
  for (const value of values) {
    const normalizedValue = sanitizeDisplayText(value);
    if (!normalizedValue) {
      continue;
    }
    if (normalizeLookupName(normalizedValue) === normalizeLookupName(name)) {
      continue;
    }
    return normalizedValue;
  }
  return undefined;
}

function resolveColumnDisplayComment(
  column: {
    comment?: string;
    fieldLabelName?: string;
    columnComment?: string;
  } | undefined,
): string | undefined {
  if (!column) {
    return undefined;
  }
  return sanitizeDisplayText(column.columnComment)
    ?? (() => {
      const comment = sanitizeDisplayText(column.comment);
      const fieldLabelName = sanitizeDisplayText(column.fieldLabelName);
      if (!comment || comment === fieldLabelName) {
        return undefined;
      }
      return comment;
    })();
}

function findDraftTableSnapshot(
  snapshot: DraftDatabaseSnapshot,
  tableState: TableCompareState,
): DraftTableSnapshot | undefined {
  return snapshot.tables.find((table) => (
    (tableState.draftTableId && table.id === tableState.draftTableId)
    || normalizeLookupName(table.tableName) === normalizeLookupName(tableState.tableName)
  ));
}

function findMetadataTableSnapshot(
  snapshot: MetadataDatabaseSnapshot,
  tableState: TableCompareState,
): MetadataTableSnapshot | undefined {
  return snapshot.tables.find((table) => (
    (tableState.metadataTableId && table.id === tableState.metadataTableId)
    || normalizeLookupName(table.tableName) === normalizeLookupName(tableState.tableName)
  ));
}

function buildSyncedDisplayNode(
  node: TableNode,
  options?: {
    tableLabelName?: string;
    tableComment?: string;
  },
): DisplayTableNode {
  return {
    ...node,
    data: {
      ...node.data,
      ...(options?.tableLabelName ? { tableLabelName: options.tableLabelName } : {}),
      ...(options?.tableComment ? { tableComment: options.tableComment } : {}),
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
      tables: remoteTables.map(cloneMetadataTable),
  };
}

function compareByPhysicalState(
  tableName: string,
  physicalDrift: PhysicalDriftResult | undefined,
): PhysicalDriftStatus | undefined {
  return physicalDrift?.tables.find(
    (table) => normalizeLookupName(table.tableName) === normalizeLookupName(tableName),
  )?.status;
}

export function computePhysicalDrift(
  metadataSnapshot: MetadataDatabaseSnapshot,
  physicalSnapshot: {
    tables: PhysicalTableSnapshot[];
  },
): PhysicalDriftResult {
  const metadataByName = new Map(
    metadataSnapshot.tables.map((table) => [normalizeLookupName(table.tableName), table]),
  );
  const physicalByName = new Map(
    physicalSnapshot.tables.map((table) => [normalizeLookupName(table.tableName), table]),
  );
  const matchedPhysical = new Set<string>();
  const tables: PhysicalDriftResult['tables'] = [];

  for (const metadataTable of metadataSnapshot.tables) {
    const physicalTable = physicalByName.get(normalizeLookupName(metadataTable.tableName));
    if (physicalTable) {
      matchedPhysical.add(normalizeLookupName(physicalTable.tableName));
      const seenColumns = new Set<string>();
      const orderedColumnNames = [
        ...metadataTable.columns.map((column) => normalizeLookupName(column.name)),
        ...physicalTable.columns.map((column) => normalizeLookupName(column.name)),
      ].filter((columnName) => {
        if (seenColumns.has(columnName)) {
          return false;
        }
        seenColumns.add(columnName);
        return true;
      });

      const columns: PhysicalColumnDriftState[] = orderedColumnNames.map((columnName) => {
        const metadataColumn = findColumn(metadataTable.columns, columnName);
        const physicalColumn = findColumn(physicalTable.columns, columnName);
        if (metadataColumn && physicalColumn) {
          return {
            columnName: metadataColumn.name,
            status: areMetadataAndPhysicalColumnsEquivalent(metadataColumn, physicalColumn)
              ? 'matched'
              : 'different',
            metadataColumn,
            physicalColumn,
          };
        }
        if (metadataColumn) {
          return {
            columnName: metadataColumn.name,
            status: 'metadata_missing_in_physical',
            metadataColumn,
          };
        }
        return {
          columnName: physicalColumn!.name,
          status: 'physical_only',
          physicalColumn: physicalColumn!,
        };
      });

      const columnDriftCount = columns.filter((column) => column.status !== 'matched').length;
      tables.push({
        tableName: metadataTable.tableName,
        status: columnDriftCount > 0 ? 'different' : 'matched',
        metadataTable,
        physicalTable,
        columns,
        columnDriftCount,
      });
      continue;
    }
    tables.push({
      tableName: metadataTable.tableName,
      status: 'metadata_missing_in_physical',
      metadataTable,
      columns: metadataTable.columns.map((column) => ({
        columnName: column.name,
        status: 'metadata_missing_in_physical' as const,
        metadataColumn: column,
      })),
      columnDriftCount: metadataTable.columns.length,
    });
  }

  for (const physicalTable of physicalSnapshot.tables) {
    const lookupKey = normalizeLookupName(physicalTable.tableName);
    if (matchedPhysical.has(lookupKey) || metadataByName.has(lookupKey)) {
      continue;
    }
    tables.push({
      tableName: physicalTable.tableName,
      status: 'physical_only',
      physicalTable,
      columns: physicalTable.columns.map((column) => ({
        columnName: column.name,
        status: 'physical_only' as const,
        physicalColumn: column,
      })),
      columnDriftCount: physicalTable.columns.length,
    });
  }

  return {
    tables,
    matchedCount: tables.filter((table) => table.status === 'matched').length,
    metadataMissingCount: tables.filter((table) => table.status === 'metadata_missing_in_physical').length,
    physicalOnlyCount: tables.filter((table) => table.status === 'physical_only').length,
    driftedTableCount: tables.filter((table) => table.status !== 'matched').length,
    driftedColumnCount: tables.reduce((sum, table) => sum + table.columnDriftCount, 0),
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
  metadataSnapshot: MetadataDatabaseSnapshot,
  options?: {
    draftSnapshot?: DraftDatabaseSnapshot;
    physicalDrift?: PhysicalDriftResult;
    deleteIntentActions?: DeleteIntentAction[];
    scannedAt?: string;
    debugDifferences?: boolean;
  },
): DatabaseCompareResult {
  const deleteIntentActions = (
    options?.deleteIntentActions
    ?? (isCurrentMockRemoteSnapshot(document, metadataSnapshot) ? MOCK_DELETE_INTENT_ACTIONS : [])
  ).map((action) => ({ ...action }));
  const draftSnapshot = options?.draftSnapshot
    ? cloneDraftDatabaseSnapshot(options.draftSnapshot)
    : createDraftSnapshotFromDocument(document);
  const nextMetadataSnapshot = cloneMetadataDatabaseSnapshot(metadataSnapshot);
  const physicalDrift = options?.physicalDrift ?? {
    tables: [],
    matchedCount: 0,
    metadataMissingCount: 0,
    physicalOnlyCount: 0,
    driftedTableCount: 0,
    driftedColumnCount: 0,
  };
  const localNodeByName = new Map(
    document.nodes.map((node) => [normalizeLookupName(node.data.tableName), node]),
  );
  const metadataById = new Map(nextMetadataSnapshot.tables.map((table) => [table.id, table]));
  const metadataByName = new Map(
    nextMetadataSnapshot.tables.map((table) => [normalizeLookupName(table.tableName), table]),
  );
  const matchedMetadataIds = new Set<string>();
  const tables: TableCompareState[] = [];

  for (const draftTable of draftSnapshot.tables) {
    let metadataTable = metadataById.get(draftTable.id);
    if (!metadataTable) {
      metadataTable = metadataByName.get(normalizeLookupName(draftTable.tableName));
    }
    if (metadataTable) {
      matchedMetadataIds.add(metadataTable.id);
    }

    const tableState = compareTable(
      draftTable,
      metadataTable,
      localNodeByName.get(normalizeLookupName(draftTable.tableName))?.id,
      deleteIntentActions,
    );
    const physicalDriftStatus = compareByPhysicalState(tableState.tableName, physicalDrift);
    if (physicalDriftStatus) {
      tableState.physicalDriftStatus = physicalDriftStatus;
    }
    tables.push(tableState);
  }

  for (const metadataTable of nextMetadataSnapshot.tables) {
    if (matchedMetadataIds.has(metadataTable.id)) {
      continue;
    }
    const tableState = compareTable(
      undefined,
      metadataTable,
      localNodeByName.get(normalizeLookupName(metadataTable.tableName))?.id,
      deleteIntentActions,
    );
    const physicalDriftStatus = compareByPhysicalState(tableState.tableName, physicalDrift);
    if (physicalDriftStatus) {
      tableState.physicalDriftStatus = physicalDriftStatus;
    }
    tables.push(tableState);
  }

  logPublishedDraftMetadataDifferences(document, tables, options?.debugDifferences);

  return {
    scannedAt: options?.scannedAt ?? new Date().toISOString(),
    draftSnapshot,
    metadataSnapshot: nextMetadataSnapshot,
    physicalDrift,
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
    return document.nodes.map((node) => buildSyncedDisplayNode(node));
  }

  const tableStateMap = new Map(
    compareResult.tables.map((table) => [normalizeLookupName(table.tableName), table]),
  );
  const existingTableNames = new Set(
    document.nodes.map((node) => normalizeLookupName(node.data.tableName)),
  );
  const displayNodes = document.nodes.map((node) => {
    const tableState = tableStateMap.get(normalizeLookupName(node.data.tableName));
    if (!tableState) {
      return buildSyncedDisplayNode(node);
    }

    const draftTable = findDraftTableSnapshot(compareResult.draftSnapshot, tableState);
    const metadataTable = findMetadataTableSnapshot(compareResult.metadataSnapshot, tableState);
    const tableLabelName = resolveDisplayLabel(
      node.data.tableName,
      draftTable?.tableLabelName,
      metadataTable?.tableLabelName,
    );
    const tableComment = sanitizeDisplayText(draftTable?.tableComment)
      ?? sanitizeDisplayText(metadataTable?.tableComment);

    const localColumnMap = new Map(
      node.data.columns.map((column) => [normalizeLookupName(column.name), column]),
    );
    const displayColumns: DisplayColumn[] = [];

    for (const columnState of tableState.columns) {
      const persistedLocalColumn = localColumnMap.get(normalizeLookupName(columnState.columnName));
      const localColumn = columnState.localColumn;
      const remoteColumn = columnState.remoteColumn;
      const baseColumn = localColumn ?? remoteColumn ?? persistedLocalColumn;

      if (!baseColumn) {
        continue;
      }

      const fieldLabelName = resolveDisplayLabel(
        baseColumn.name,
        localColumn?.fieldLabelName,
        remoteColumn?.fieldLabelName,
      );
      const columnComment = resolveColumnDisplayComment(localColumn)
        ?? resolveColumnDisplayComment(remoteColumn)
        ?? resolveColumnDisplayComment(persistedLocalColumn);

      displayColumns.push(
        toDisplayColumn({
          ...baseColumn,
          ...(fieldLabelName ? { fieldLabelName } : {}),
          ...(columnComment ? { columnComment } : {}),
        }, {
          schemaStatus: columnState.status,
          displayStatus: columnState.displayStatus,
          ...(persistedLocalColumn?.syncState ? { syncState: persistedLocalColumn.syncState } : {}),
          ...(localColumn || persistedLocalColumn ? {} : { isProjected: true }),
        }),
      );
    }

    return {
      ...node,
      data: {
        ...node.data,
        ...(tableLabelName ? { tableLabelName } : {}),
        ...(tableComment ? { tableComment } : {}),
        schemaStatus: tableState.status,
        displayStatus: tableState.displayStatus,
        statusOrigin: tableState.source,
        ...(tableState.publishStatus ? { publishStatus: tableState.publishStatus } : {}),
        ...(tableState.physicalDriftStatus ? { physicalDriftStatus: tableState.physicalDriftStatus } : {}),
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
    if (existingTableNames.has(normalizeLookupName(table.tableName))) {
      continue;
    }
    const remoteTable = compareResult.metadataSnapshot.tables.find(
      (item) => normalizeLookupName(item.tableName) === normalizeLookupName(table.tableName),
    );
    if (!remoteTable) {
      continue;
    }
    const remoteTableLabelName = resolveDisplayLabel(remoteTable.tableName, remoteTable.tableLabelName);
    const remoteTableComment = sanitizeDisplayText(remoteTable.tableComment);
    const groupKey = remoteTable.groupId ?? '__ungrouped__';
    const placementIndex = projectionCountByGroup.get(groupKey) ?? 0;
    projectionCountByGroup.set(groupKey, placementIndex + 1);
    remoteOnlyNodes.push({
      id: getRemoteProjectionNodeId(table.tableName),
      type: 'table',
      position: resolveRemoteProjectionPosition(document, remoteTable, placementIndex),
      data: {
        tableName: remoteTable.tableName,
        ...(remoteTableLabelName ? { tableLabelName: remoteTableLabelName } : {}),
        ...(remoteTableComment ? { tableComment: remoteTableComment } : {}),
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
        projectionSource: 'metadata',
        ...(table.physicalDriftStatus ? { physicalDriftStatus: table.physicalDriftStatus } : {}),
      },
    });
  }

  const physicalOnlyNodes: DisplayTableNode[] = [];
  for (const table of compareResult.physicalDrift.tables) {
    if (table.status !== 'physical_only' || !table.physicalTable) {
      continue;
    }
    if (existingTableNames.has(normalizeLookupName(table.tableName))) {
      continue;
    }
    const physicalTableLabelName = resolveDisplayLabel(
      table.physicalTable.tableName,
      table.physicalTable.tableLabelName,
    );
    const physicalTableComment = sanitizeDisplayText(table.physicalTable.tableComment);
    physicalOnlyNodes.push({
      id: getRemoteProjectionNodeId(table.tableName),
      type: 'table',
      position: { ...table.physicalTable.position },
      data: {
        tableName: table.physicalTable.tableName,
        ...(physicalTableLabelName ? { tableLabelName: physicalTableLabelName } : {}),
        ...(physicalTableComment ? { tableComment: physicalTableComment } : {}),
        columns: table.physicalTable.columns.map((column) => toDisplayColumn(column, {
          schemaStatus: 'remote_only',
          displayStatus: 'remote_missing',
          isProjected: true,
        })),
        schemaStatus: 'remote_only',
        displayStatus: 'remote_missing',
        statusOrigin: 'remote',
        isRemoteProjection: true,
        projectionSource: 'physical',
        physicalDriftStatus: 'physical_only',
        isReadonly: true,
      },
    });
  }

  return [...displayNodes, ...remoteOnlyNodes, ...physicalOnlyNodes];
}

export function applyPullToDocument(
  document: DatabaseERDocument,
  compareResult: DatabaseCompareResult,
): DatabaseERDocument {
  const remoteMap = new Map(
    compareResult.metadataSnapshot.tables.map((table) => [normalizeLookupName(table.tableName), table]),
  );
  const nextNodes = document.nodes.map((node) => {
    const remoteTable = remoteMap.get(normalizeLookupName(node.data.tableName));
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

  const existingNames = new Set(nextNodes.map((node) => normalizeLookupName(node.data.tableName)));
  for (const tableState of compareResult.tables) {
    if (tableState.status !== 'remote_only') {
      continue;
    }
    const remoteTable = remoteMap.get(normalizeLookupName(tableState.tableName));
    if (!remoteTable || existingNames.has(normalizeLookupName(remoteTable.tableName))) {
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
    existingNames.add(normalizeLookupName(remoteTable.tableName));
  }

  return {
    ...document,
    nodes: nextNodes,
  };
}

export function applyPushToRemoteSnapshot(
  document: DatabaseERDocument,
  remoteSnapshot: MetadataDatabaseSnapshot,
  compareResult: DatabaseCompareResult,
): MetadataDatabaseSnapshot {
  const nextSnapshot = cloneMetadataDatabaseSnapshot(remoteSnapshot);
  const nextTableMap = new Map(
    nextSnapshot.tables.map((table) => [normalizeLookupName(table.tableName), table]),
  );

  for (const tableState of compareResult.tables) {
    if (tableState.status === 'remote_only') {
      continue;
    }

    const localNode = findTable(document, tableState.tableName);
    if (!localNode) {
      continue;
    }

    const existingTable = nextTableMap.get(normalizeLookupName(tableState.tableName));
    if (!existingTable) {
      const localTable = toMetadataTable(localNode);
      nextSnapshot.tables.push(localTable);
      nextTableMap.set(normalizeLookupName(localTable.tableName), localTable);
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
        existingTable.columns.push(toDraftColumn(localColumn));
        continue;
      }
      if (columnState.status === 'different') {
        Object.assign(existingColumn, toDraftColumn(localColumn));
      }
    }
  }

  return nextSnapshot;
}
