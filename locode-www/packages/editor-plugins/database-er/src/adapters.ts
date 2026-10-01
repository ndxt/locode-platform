import { resourceDocument } from './resource-partitions';
import { normalizeDatabaseType } from './document';
import { toTablePropertyValues } from './table-properties';
import type {
  ColumnDef,
  DatabaseCompareResult,
  DatabaseERDocument,
  DatabaseSchemaBundle,
  DatabaseSchemaApplyColumnDto,
  DatabaseSchemaApplyRequestDto,
  DatabaseSchemaApplyTableDto,
  DatabaseSchemaReadColumnDto,
  DatabaseSchemaReadResponseDto,
  DatabaseSchemaReadTableDto,
  DatabaseType,
  DraftColumnSnapshot,
  DraftDatabaseSnapshot,
  DraftTableSnapshot,
  MetadataColumnSnapshot,
  MetadataDatabaseSnapshot,
  MetadataRelationSnapshot,
  MetadataTableSnapshot,
  PhysicalColumnSnapshot,
  PhysicalColumnDriftState,
  PhysicalDatabaseSnapshot,
  PhysicalDriftResult,
  PhysicalTableSnapshot,
  RemoteColumnSnapshot,
  RemoteDatabaseSnapshot,
  RemoteTableSnapshot,
} from './types';

const TRUE_LITERALS = new Set(['1', 'true', 'y', 'yes']);
const FALSE_LITERALS = new Set(['0', 'false', 'n', 'no']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickValue(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(record, key)) {
      return record[key];
    }
  }
  return undefined;
}

function pickString(record: Record<string, unknown>, keys: string[]): string | undefined {
  const value = pickValue(record, keys);
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function pickNumber(record: Record<string, unknown>, keys: string[]): number | undefined {
  const value = pickValue(record, keys);
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function pickBoolean(record: Record<string, unknown>, keys: string[]): boolean | undefined {
  const value = pickValue(record, keys);
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return value !== 0;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (TRUE_LITERALS.has(normalized)) {
      return true;
    }
    if (FALSE_LITERALS.has(normalized)) {
      return false;
    }
  }
  return undefined;
}

function pickArray(record: Record<string, unknown>, keys: string[]): unknown[] {
  const value = pickValue(record, keys);
  return Array.isArray(value) ? value : [];
}

function cloneRawRecord(value: Record<string, unknown>): Record<string, unknown> {
  return { ...value };
}

function toPosition(record: Record<string, unknown>) {
  const position = isRecord(record.position) ? record.position : undefined;
  const x = position
    ? pickNumber(position, ['x', 'posX', 'pos_x'])
    : pickNumber(record, ['x', 'posX', 'pos_x']);
  const y = position
    ? pickNumber(position, ['y', 'posY', 'pos_y'])
    : pickNumber(record, ['y', 'posY', 'pos_y']);
  return {
    x: x ?? 0,
    y: y ?? 0,
  };
}

function normalizeReadColumnDto(value: unknown): DatabaseSchemaReadColumnDto | null {
  if (!isRecord(value)) {
    return null;
  }

  const name = pickString(value, ['name', 'columnName', 'column_name', 'fieldName', 'field_name']);
  const type = pickString(value, ['type', 'columnType', 'column_type', 'dataType', 'data_type']);
  if (!name || !type) {
    return null;
  }

  const comment = pickString(value, ['columnComment', 'column_comment', 'comment', 'remark']);
  const label = pickString(value, ['label', 'fieldLabelName', 'field_label_name']);
  const defaultValue = pickString(value, [
    'defaultValue',
    'default_value',
    'columnDefault',
    'column_default',
  ]);
  const length = pickNumber(value, ['length', 'columnLength', 'column_length', 'maxLength']);
  const scale = pickNumber(value, ['scale']);
  const fieldType = pickString(value, ['fieldType', 'field_type']);
  const primaryKey = pickBoolean(value, ['primaryKey', 'isPrimaryKey', 'is_primary_key', 'pk']);
  const foreignKey = pickBoolean(value, ['foreignKey', 'isForeignKey', 'is_foreign_key', 'fk']);
  const notNull = pickBoolean(value, ['notNull', 'isNotNull', 'is_not_null']);
  const nullable = pickBoolean(value, ['nullable']);
  const autoIncrement = pickBoolean(value, [
    'autoIncrement',
    'isAutoIncrement',
    'is_auto_increment',
    'identity',
  ]);

  return {
    name: name.toUpperCase(),
    type,
    ...(primaryKey ? { primaryKey: true } : {}),
    ...(foreignKey ? { foreignKey: true } : {}),
    ...(comment ? { comment } : {}),
    ...(label ? { label } : {}),
    ...(length !== undefined ? { length } : {}),
    ...(scale !== undefined ? { scale } : {}),
    ...(fieldType ? { fieldType } : {}),
    ...(notNull || nullable === false ? { notNull: true } : {}),
    ...(autoIncrement ? { autoIncrement: true } : {}),
    ...(defaultValue ? { defaultValue } : {}),
    raw: { ...value },
  };
}

function normalizeReadTableDto(value: unknown, index: number): DatabaseSchemaReadTableDto | null {
  if (!isRecord(value)) {
    return null;
  }

  const name = pickString(value, ['tableName', 'table_name', 'name']);
  if (!name) {
    return null;
  }

  const id = pickString(value, ['id', 'tableId', 'table_id']) ?? `remote-table-${index + 1}`;
  const groupIds = pickArray(value, ['groupIds', 'group_ids']).filter(
    (id): id is string => typeof id === 'string',
  );
  const tableLabelName = pickString(value, ['tableLabelName', 'table_label_name', 'label']);
  const tableComment = pickString(value, [
    'tableComment',
    'table_comment',
    'summary',
    'tableSummary',
  ]);
  const columns = pickArray(value, ['columns', 'fields', 'columnList', 'column_list'])
    .map((column) => normalizeReadColumnDto(column))
    .filter((column): column is DatabaseSchemaReadColumnDto => Boolean(column));

  return {
    id,
    name: name.toUpperCase(),
    ...(tableLabelName ? { tableLabelName } : {}),
    ...(tableComment ? { tableComment } : {}),
    ...(groupIds ? { groupIds } : {}),
    position: toPosition(value),
    columns,
  };
}

function cloneSchemaColumn<
  T extends {
    name: string;
    type: string;
    isPrimaryKey?: boolean;
    isForeignKey?: boolean;
    comment?: string;
    label?: string;
    length?: number;
    scale?: number;
    fieldType?: string;
    propertyName?: string;
    notNull?: boolean;
    autoIncrement?: boolean;
    defaultValue?: string;
    raw?: Record<string, unknown>;
  },
>(column: T): T {
  return {
    ...column,
    ...(column.raw ? { raw: cloneRawRecord(column.raw) } : {}),
  } as T;
}

function clonePhysicalColumn(column: PhysicalColumnSnapshot): PhysicalColumnSnapshot {
  return {
    ...cloneSchemaColumn<PhysicalColumnSnapshot>(column),
    ...(column.fieldType ? { fieldType: column.fieldType } : {}),
    ...(column.columnType ? { columnType: column.columnType } : {}),
    ...(column.maxLength !== undefined ? { maxLength: column.maxLength } : {}),
    ...(column.scale !== undefined ? { scale: column.scale } : {}),
    ...(column.propertyName ? { propertyName: column.propertyName } : {}),
    ...(column.lazyFetch !== undefined ? { lazyFetch: column.lazyFetch } : {}),
  };
}

function clonePhysicalColumnDriftState(column: PhysicalColumnDriftState): PhysicalColumnDriftState {
  return {
    columnName: column.columnName,
    status: column.status,
    ...(column.metadataColumn
      ? { metadataColumn: cloneSchemaColumn<MetadataColumnSnapshot>(column.metadataColumn) }
      : {}),
    ...(column.physicalColumn
      ? { physicalColumn: clonePhysicalColumn(column.physicalColumn) }
      : {}),
  };
}

function toRemoteColumnSnapshot(column: DatabaseSchemaReadColumnDto): RemoteColumnSnapshot {
  return {
    name: column.name.trim().toUpperCase(),
    type: column.type,
    ...(column.primaryKey ? { isPrimaryKey: true } : {}),
    ...(column.foreignKey ? { isForeignKey: true } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(column.label ? { label: column.label } : {}),
    ...(column.length !== undefined ? { length: column.length } : {}),
    ...(column.scale !== undefined ? { scale: column.scale } : {}),
    ...(column.fieldType ? { fieldType: column.fieldType } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue ? { defaultValue: column.defaultValue } : {}),
    ...(column.raw ? { raw: cloneRawRecord(column.raw) } : {}),
  };
}

function toApplyColumnDto(column: ColumnDef): DatabaseSchemaApplyColumnDto {
  return {
    name: column.name.trim().toUpperCase(),
    type: column.type,
    ...(column.isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(column.isForeignKey ? { isForeignKey: true } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue ? { defaultValue: column.defaultValue } : {}),
  };
}

function toApplyTableDto(
  node: DatabaseCompareResult['tables'][number] | undefined,
  table: {
    id: string;
    tableName: string;
    groupIds?: string[];
    position: { x: number; y: number };
    columns: ColumnDef[];
  },
): DatabaseSchemaApplyTableDto {
  return {
    id: table.id,
    tableName: table.tableName,
    ...(table.groupIds ? { groupIds: table.groupIds } : {}),
    position: { ...table.position },
    columns: table.columns.map(toApplyColumnDto),
  };
}

export function normalizeDatabaseSchemaReadResponseDto(
  value: unknown,
  options?: {
    fallbackName?: string;
    fallbackDatabaseType?: DatabaseType;
    fallbackId?: string;
  },
): DatabaseSchemaReadResponseDto {
  const fallbackName = options?.fallbackName ?? '未命名数据库';
  const fallbackId = options?.fallbackId ?? 'remote-database';
  if (!isRecord(value)) {
    return {
      id: fallbackId,
      name: fallbackName,
      ...(options?.fallbackDatabaseType ? { databaseType: options.fallbackDatabaseType } : {}),
      tables: [],
    };
  }

  const name =
    pickString(value, ['name', 'schemaName', 'schema_name', 'databaseName', 'database_name']) ??
    fallbackName;
  const databaseType = normalizeDatabaseType(
    pickString(value, ['databaseType', 'database_type', 'dbType', 'db_type', 'dialect']),
    name,
  );
  const tables = pickArray(value, ['tables', 'tableList', 'table_list', 'schemas', 'items'])
    .map((table, index) => normalizeReadTableDto(table, index))
    .filter((table): table is DatabaseSchemaReadTableDto => Boolean(table));

  return {
    id:
      pickString(value, ['id', 'schemaId', 'schema_id', 'databaseId', 'database_id']) ?? fallbackId,
    name,
    ...(databaseType ? { databaseType } : {}),
    tables,
  };
}

export function toRemoteDatabaseSnapshot(
  dto: DatabaseSchemaReadResponseDto,
): RemoteDatabaseSnapshot {
  return {
    id: dto.id,
    name: dto.name,
    ...(dto.databaseType ? { databaseType: dto.databaseType } : {}),
    tables: dto.tables.map<RemoteTableSnapshot>((table) => ({
      id: table.id,
      tableName: table.name,
      ...(table.tableLabelName ? { tableLabelName: table.tableLabelName } : {}),
      ...(table.tableComment ? { tableComment: table.tableComment } : {}),
      ...(table.groupIds ? { groupIds: table.groupIds } : {}),
      position: { ...table.position },
      columns: table.columns.map(toRemoteColumnSnapshot),
    })),
  };
}

export function cloneRemoteDatabaseSnapshot(
  snapshot: RemoteDatabaseSnapshot,
): RemoteDatabaseSnapshot {
  return cloneMetadataDatabaseSnapshot(snapshot);
}

export function cloneDraftDatabaseSnapshot(snapshot: DraftDatabaseSnapshot): DraftDatabaseSnapshot {
  return {
    ...snapshot,
    tables: snapshot.tables.map((table) => ({
      ...table,
      ...(table.tableComment ? { tableComment: table.tableComment } : {}),
      position: { ...table.position },
      columns: table.columns.map((column) => cloneSchemaColumn<DraftColumnSnapshot>(column)),
    })),
  };
}

export function cloneMetadataDatabaseSnapshot(
  snapshot: MetadataDatabaseSnapshot,
): MetadataDatabaseSnapshot {
  return {
    ...snapshot,
    tables: snapshot.tables.map((table) => ({
      ...table,
      ...(table.tableComment ? { tableComment: table.tableComment } : {}),
      position: { ...table.position },
      columns: table.columns.map((column) => cloneSchemaColumn<MetadataColumnSnapshot>(column)),
    })),
    ...(snapshot.relations
      ? { relations: snapshot.relations.map((relation) => cloneMetadataRelation(relation)) }
      : {}),
  };
}

function cloneMetadataRelation(relation: MetadataRelationSnapshot): MetadataRelationSnapshot {
  return {
    ...relation,
    relationDetail: { ...relation.relationDetail },
  };
}

export function clonePhysicalDatabaseSnapshot(
  snapshot: PhysicalDatabaseSnapshot,
): PhysicalDatabaseSnapshot {
  return {
    ...snapshot,
    tables: snapshot.tables.map((table) => ({
      ...table,
      position: { ...table.position },
      columns: table.columns.map(clonePhysicalColumn),
    })),
  };
}

export function clonePhysicalDriftResult(drift: PhysicalDriftResult): PhysicalDriftResult {
  return {
    ...drift,
    tables: drift.tables.map((table) => ({
      ...table,
      ...(table.metadataTable
        ? {
            metadataTable: {
              ...table.metadataTable,
              ...(table.metadataTable.tableComment
                ? { tableComment: table.metadataTable.tableComment }
                : {}),
              position: { ...table.metadataTable.position },
              columns: table.metadataTable.columns.map((column) =>
                cloneSchemaColumn<MetadataColumnSnapshot>(column),
              ),
            },
          }
        : {}),
      ...(table.physicalTable
        ? {
            physicalTable: {
              ...table.physicalTable,
              position: { ...table.physicalTable.position },
              columns: table.physicalTable.columns.map(clonePhysicalColumn),
            },
          }
        : {}),
      columns: table.columns.map(clonePhysicalColumnDriftState),
      columnDriftCount: table.columnDriftCount,
    })),
  };
}

export function cloneDatabaseSchemaBundle(bundle: DatabaseSchemaBundle): DatabaseSchemaBundle {
  return {
    ...bundle,
    ...(bundle.byResource
      ? {
          byResource: Object.fromEntries(
            Object.entries(bundle.byResource).map(([id, part]) => [
              id,
              cloneDatabaseSchemaBundle(part),
            ]),
          ),
        }
      : {}),
    draft: cloneDraftDatabaseSnapshot(bundle.draft),
    metadata: cloneMetadataDatabaseSnapshot(bundle.metadata),
    physical: clonePhysicalDatabaseSnapshot(bundle.physical),
    physicalDrift: clonePhysicalDriftResult(bundle.physicalDrift),
  };
}

export function createEmptyDraftDatabaseSnapshot(input: {
  id: string;
  name: string;
  databaseType?: DatabaseType;
}): DraftDatabaseSnapshot {
  return {
    id: input.id,
    name: input.name,
    ...(input.databaseType ? { databaseType: input.databaseType } : {}),
    tables: [],
  };
}

export function createEmptyMetadataDatabaseSnapshot(input: {
  id: string;
  name: string;
  databaseType?: DatabaseType;
}): MetadataDatabaseSnapshot {
  return {
    id: input.id,
    name: input.name,
    ...(input.databaseType ? { databaseType: input.databaseType } : {}),
    tables: [],
    relations: [],
  };
}

export function createEmptyPhysicalDatabaseSnapshot(input: {
  id: string;
  name: string;
  databaseType?: DatabaseType;
}): PhysicalDatabaseSnapshot {
  return {
    id: input.id,
    name: input.name,
    ...(input.databaseType ? { databaseType: input.databaseType } : {}),
    tables: [],
  };
}

export function createEmptyPhysicalDriftResult(): PhysicalDriftResult {
  return {
    tables: [],
    matchedCount: 0,
    metadataMissingCount: 0,
    physicalOnlyCount: 0,
    driftedTableCount: 0,
    driftedColumnCount: 0,
  };
}

export function createDatabaseSchemaBundle(input: {
  scannedAt?: string;
  draft: DraftDatabaseSnapshot;
  metadata: MetadataDatabaseSnapshot;
  physical: PhysicalDatabaseSnapshot;
  physicalDrift?: PhysicalDriftResult;
}): DatabaseSchemaBundle {
  return {
    scannedAt: input.scannedAt ?? new Date().toISOString(),
    draft: cloneDraftDatabaseSnapshot(input.draft),
    metadata: cloneMetadataDatabaseSnapshot(input.metadata),
    physical: clonePhysicalDatabaseSnapshot(input.physical),
    physicalDrift: input.physicalDrift
      ? clonePhysicalDriftResult(input.physicalDrift)
      : createEmptyPhysicalDriftResult(),
  };
}

function toPersistedColumnSnapshot(
  column: DraftColumnSnapshot | MetadataColumnSnapshot | PhysicalColumnSnapshot,
): ColumnDef {
  return {
    ...cloneSchemaColumn(column),
    name: column.name.trim().toUpperCase(),
  };
}

function normalizeSnapshotTableName(tableName: string): string {
  return tableName.trim().toUpperCase();
}

function resolveBaseSnapshotTables(
  bundle: DatabaseSchemaBundle,
): Array<DraftTableSnapshot | MetadataTableSnapshot | PhysicalTableSnapshot> {
  const tableByName = new Map<
    string,
    DraftTableSnapshot | MetadataTableSnapshot | PhysicalTableSnapshot
  >();
  const appendMissingTables = (
    tables: Array<DraftTableSnapshot | MetadataTableSnapshot | PhysicalTableSnapshot>,
  ): void => {
    for (const table of tables) {
      const tableName = normalizeSnapshotTableName(table.tableName);
      if (!tableByName.has(tableName)) {
        tableByName.set(tableName, table);
      }
    }
  };

  appendMissingTables(bundle.metadata.tables);
  // The saved draft owns the document structure; other snapshots remain comparison baselines.
  for (const table of bundle.draft.tables) {
    tableByName.set(normalizeSnapshotTableName(table.tableName), table);
  }
  appendMissingTables(bundle.physical.tables);

  if (tableByName.size > 0) {
    return Array.from(tableByName.values());
  }
  return [];
}

export function syncDocumentWithSchemaBundle(
  document: DatabaseERDocument,
  bundle: DatabaseSchemaBundle,
): DatabaseERDocument {
  if (!bundle.byResource && document.resources && document.resources.length > 1) {
    return syncDocumentWithSchemaBundle(document, {
      ...bundle,
      byResource: { [bundle.draft.id]: bundle },
    });
  }
  if (bundle.byResource && document.resources) {
    const nodes = document.resources.flatMap((resource) => {
      const partition = resourceDocument(document, resource);
      const source = bundle.byResource![resource.resourceId];
      return (source ? syncDocumentWithSchemaBundle(partition, source) : partition).nodes.map(
        (node) => ({ ...node, data: { ...node.data, resourceId: resource.resourceId } }),
      );
    });
    return { ...document, nodes };
  }
  const included = new Set(
    document.nodes.map((node) => normalizeSnapshotTableName(node.data.tableName)),
  );
  const baseTables = resolveBaseSnapshotTables(bundle).filter(
    (table) => !document.docId || included.has(normalizeSnapshotTableName(table.tableName)),
  );
  const nextName = document.docId
    ? document.name
    : bundle.draft.name || bundle.metadata.name || bundle.physical.name || document.name;
  const nextDatabaseType =
    bundle.draft.databaseType ??
    bundle.metadata.databaseType ??
    bundle.physical.databaseType ??
    document.databaseType;
  if (baseTables.length === 0) {
    return {
      ...document,
      name: nextName,
      ...(nextDatabaseType ? { databaseType: nextDatabaseType } : {}),
    };
  }

  const existingNodeByName = new Map(
    document.nodes.map((node) => [normalizeSnapshotTableName(node.data.tableName), node]),
  );
  const nextNodes = baseTables.map((table, index) => {
    const existingNode = existingNodeByName.get(normalizeSnapshotTableName(table.tableName));
    const groupIds =
      existingNode?.data.groupIds ?? ('groupIds' in table ? table.groupIds : undefined);
    return {
      id: existingNode?.id ?? table.id ?? `table-${index + 1}`,
      type: 'table' as const,
      position: existingNode?.position ?? { ...table.position },
      data: {
        ...existingNode?.data,
        ...(table.resourceId ? { resourceId: table.resourceId } : {}),
        ...(bundle.draft.tables.find(
          (item) => item.tableName.toUpperCase() === table.tableName.toUpperCase(),
        )?.id
          ? {
              draftTableId: bundle.draft.tables.find(
                (item) => item.tableName.toUpperCase() === table.tableName.toUpperCase(),
              )!.id,
            }
          : {}),
        ...(bundle.metadata.tables.find(
          (item) => item.tableName.toUpperCase() === table.tableName.toUpperCase(),
        )?.id
          ? {
              metadataTableId: bundle.metadata.tables.find(
                (item) => item.tableName.toUpperCase() === table.tableName.toUpperCase(),
              )!.id,
            }
          : {}),
        ...toTablePropertyValues(table),
        tableName: table.tableName.trim().toUpperCase(),
        columns: table.columns.map((column) => toPersistedColumnSnapshot(column)),
        ...(groupIds ? { groupIds } : {}),
      },
    };
  });
  const validNodeIds = new Set(nextNodes.map((node) => node.id));

  return {
    ...document,
    name: nextName,
    ...(nextDatabaseType ? { databaseType: nextDatabaseType } : {}),
    nodes: nextNodes,
    edges: document.edges.filter(
      (edge) => validNodeIds.has(edge.source) && validNodeIds.has(edge.target),
    ),
  };
}

export function createDatabaseSchemaApplyRequest(
  document: {
    id: string;
    name: string;
    databaseType?: DatabaseType;
    nodes: Array<{
      id: string;
      position: { x: number; y: number };
      data: {
        tableName: string;
        groupIds?: string[];
        columns: ColumnDef[];
      };
    }>;
  },
  compareResult: DatabaseCompareResult,
): DatabaseSchemaApplyRequestDto {
  const includedTableNames = new Set(
    compareResult.tables
      .filter((table) => table.status !== 'metadata_only')
      .map((table) => table.tableName),
  );

  const tables = document.nodes
    .filter((node) => includedTableNames.size === 0 || includedTableNames.has(node.data.tableName))
    .map((node) =>
      toApplyTableDto(
        compareResult.tables.find((table) => table.tableName === node.data.tableName),
        {
          id: node.id,
          tableName: node.data.tableName,
          ...(node.data.groupIds ? { groupIds: node.data.groupIds } : {}),
          position: { ...node.position },
          columns: node.data.columns,
        },
      ),
    );

  return {
    id: document.id,
    name: document.name,
    ...(document.databaseType ? { databaseType: document.databaseType } : {}),
    scannedAt: compareResult.scannedAt,
    pushPreview: [...compareResult.pushPreview],
    tables,
  };
}
