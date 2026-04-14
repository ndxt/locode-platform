import { normalizeDatabaseType } from './document';
import type {
  ColumnDef,
  DatabaseCompareResult,
  DatabaseSchemaApplyColumnDto,
  DatabaseSchemaApplyRequestDto,
  DatabaseSchemaApplyTableDto,
  DatabaseSchemaReadColumnDto,
  DatabaseSchemaReadResponseDto,
  DatabaseSchemaReadTableDto,
  DatabaseType,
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

function normalizeReadColumnDto(
  value: unknown,
  index: number,
): DatabaseSchemaReadColumnDto | null {
  if (!isRecord(value)) {
    return null;
  }

  const name = pickString(value, ['name', 'columnName', 'column_name', 'fieldName', 'field_name']);
  const type = pickString(value, ['type', 'columnType', 'column_type', 'dataType', 'data_type']);
  if (!name || !type) {
    return null;
  }

  const comment = pickString(value, ['comment', 'columnComment', 'column_comment', 'remark']);
  const defaultValue = pickString(value, ['defaultValue', 'default_value', 'columnDefault', 'column_default']);
  const primaryKey = pickBoolean(value, ['primaryKey', 'isPrimaryKey', 'is_primary_key', 'pk']);
  const foreignKey = pickBoolean(value, ['foreignKey', 'isForeignKey', 'is_foreign_key', 'fk']);
  const notNull = pickBoolean(value, ['notNull', 'isNotNull', 'is_not_null']);
  const nullable = pickBoolean(value, ['nullable']);
  const autoIncrement = pickBoolean(value, ['autoIncrement', 'isAutoIncrement', 'is_auto_increment', 'identity']);

  return {
    name,
    type,
    ...(primaryKey ? { primaryKey: true } : {}),
    ...(foreignKey ? { foreignKey: true } : {}),
    ...(comment ? { comment } : {}),
    ...(notNull || nullable === false ? { notNull: true } : {}),
    ...(autoIncrement ? { autoIncrement: true } : {}),
    ...(defaultValue ? { defaultValue } : {}),
  };
}

function normalizeReadTableDto(
  value: unknown,
  index: number,
): DatabaseSchemaReadTableDto | null {
  if (!isRecord(value)) {
    return null;
  }

  const name = pickString(value, ['tableName', 'table_name', 'name']);
  if (!name) {
    return null;
  }

  const id = pickString(value, ['id', 'tableId', 'table_id']) ?? `remote-table-${index + 1}`;
  const groupId = pickString(value, ['groupId', 'group_id']);
  const columns = pickArray(value, ['columns', 'fields', 'columnList', 'column_list'])
    .map((column, columnIndex) => normalizeReadColumnDto(column, columnIndex))
    .filter((column): column is DatabaseSchemaReadColumnDto => Boolean(column));

  return {
    id,
    name,
    ...(groupId ? { groupId } : {}),
    position: toPosition(value),
    columns,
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

function toRemoteColumnSnapshot(column: DatabaseSchemaReadColumnDto): RemoteColumnSnapshot {
  return {
    name: column.name,
    type: column.type,
    ...(column.primaryKey ? { isPrimaryKey: true } : {}),
    ...(column.foreignKey ? { isForeignKey: true } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue ? { defaultValue: column.defaultValue } : {}),
  };
}

function toApplyColumnDto(column: ColumnDef): DatabaseSchemaApplyColumnDto {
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

function toApplyTableDto(
  node: DatabaseCompareResult['tables'][number] | undefined,
  table: {
    id: string;
    tableName: string;
    groupId?: string;
    position: { x: number; y: number };
    columns: ColumnDef[];
  },
): DatabaseSchemaApplyTableDto {
  return {
    id: table.id,
    tableName: table.tableName,
    ...(table.groupId ? { groupId: table.groupId } : {}),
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

  const name = pickString(value, ['name', 'schemaName', 'schema_name', 'databaseName', 'database_name'])
    ?? fallbackName;
  const databaseType = normalizeDatabaseType(
    pickString(value, ['databaseType', 'database_type', 'dbType', 'db_type', 'dialect']),
    name,
  );
  const tables = pickArray(value, ['tables', 'tableList', 'table_list', 'schemas', 'items'])
    .map((table, index) => normalizeReadTableDto(table, index))
    .filter((table): table is DatabaseSchemaReadTableDto => Boolean(table));

  return {
    id: pickString(value, ['id', 'schemaId', 'schema_id', 'databaseId', 'database_id']) ?? fallbackId,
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
      ...(table.groupId ? { groupId: table.groupId } : {}),
      position: { ...table.position },
      columns: table.columns.map(toRemoteColumnSnapshot),
    })),
  };
}

export function cloneRemoteDatabaseSnapshot(
  snapshot: RemoteDatabaseSnapshot,
): RemoteDatabaseSnapshot {
  return {
    ...snapshot,
    tables: snapshot.tables.map((table) => ({
      ...table,
      position: { ...table.position },
      columns: table.columns.map(cloneRemoteColumn),
    })),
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
        groupId?: string;
        columns: ColumnDef[];
      };
    }>;
  },
  compareResult: DatabaseCompareResult,
): DatabaseSchemaApplyRequestDto {
  const includedTableNames = new Set(
    compareResult.tables
      .filter((table) => table.status !== 'remote_only')
      .map((table) => table.tableName),
  );

  const tables = document.nodes
    .filter((node) => includedTableNames.size === 0 || includedTableNames.has(node.data.tableName))
    .map((node) => toApplyTableDto(
      compareResult.tables.find((table) => table.tableName === node.data.tableName),
      {
        id: node.id,
        tableName: node.data.tableName,
        ...(node.data.groupId ? { groupId: node.data.groupId } : {}),
        position: { ...node.position },
        columns: node.data.columns,
      },
    ));

  return {
    id: document.id,
    name: document.name,
    ...(document.databaseType ? { databaseType: document.databaseType } : {}),
    scannedAt: compareResult.scannedAt,
    pushPreview: [...compareResult.pushPreview],
    tables,
  };
}
