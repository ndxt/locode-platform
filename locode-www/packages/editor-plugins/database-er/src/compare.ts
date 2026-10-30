import { erText } from './i18n';
import { resourceDocument } from './resource-partitions';
import { DATABASE_FIELD_TYPES } from '@shenbi/schema';
import { mapBackendDatabaseTypeToDatabaseType } from './resource-adapters';
import {
  cloneDraftDatabaseSnapshot,
  cloneMetadataDatabaseSnapshot,
  cloneSchemaTable,
} from './adapters';
import { normalizeDatabaseIdentifier } from './table-identity';
import { assessTableStructure } from './table-structure-status';
import { hasDatabaseResourceBinding, rehydrateMockDatabaseDocument } from './mock-data';
import {
  readTableBusinessProperties,
  tableBusinessPropertyKeys,
  toTablePropertyValues,
} from './table-properties';
import type {
  ColumnCompareState,
  ColumnDef,
  DatabaseCompareKind,
  DatabaseCompareResult,
  DatabaseERDocument,
  DatabaseType,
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
  SchemaSource,
  SchemaStatus,
  SchemaReadStatus,
  StructureColumnKey,
  TableCompareState,
  TableNode,
} from './types';

const REMOTE_PROJECTION_PREFIX = '__remote_projection__';
const MOCK_REMOTE_SNAPSHOT_VERSION = 'mock-v2';
const draftMetadataDiffDebugCache = new Map<string, string>();
const physicalMetadataDiffDebugCache = new Map<string, string>();
const MOCK_DELETE_INTENT_ACTIONS: DeleteIntentAction[] = [];

function resolveComparisonDatabaseType(
  ...candidates: Array<DatabaseType | undefined>
): DatabaseType | undefined {
  return (
    candidates.find((type) => type !== undefined && type !== 'generic') ??
    candidates.find((type) => type !== undefined)
  );
}

function clonePersistedColumn(column: ColumnDef): ColumnDef {
  return {
    name: column.name,
    type: column.type,
    ...(column.isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(column.isForeignKey ? { isForeignKey: true } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(column.label ? { label: column.label } : {}),
    ...(column.length !== undefined ? { length: column.length } : {}),
    ...(column.scale !== undefined ? { scale: column.scale } : {}),
    ...(column.fieldType ? { fieldType: column.fieldType } : {}),
    ...(column.propertyName ? { propertyName: column.propertyName } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue !== undefined ? { defaultValue: column.defaultValue } : {}),
    ...(column.autoCreateRule ? { autoCreateRule: column.autoCreateRule } : {}),
    ...(column.autoCreateCondition ? { autoCreateCondition: column.autoCreateCondition } : {}),
    ...(column.autoCreateParam ? { autoCreateParam: column.autoCreateParam } : {}),
    ...(column.referenceType ? { referenceType: column.referenceType } : {}),
    ...(column.referenceData ? { referenceData: column.referenceData } : {}),
    ...(column.reference ? { reference: { ...column.reference } } : {}),
    ...(column.syncState ? { syncState: column.syncState } : {}),
    ...(column.raw ? { raw: { ...column.raw } } : {}),
  };
}

function toDraftColumn(column: DraftColumnSnapshot): DraftColumnSnapshot {
  return {
    name: column.name,
    type: column.type,
    ...(column.isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(column.isForeignKey ? { isForeignKey: true } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(column.label ? { label: column.label } : {}),
    ...(column.length !== undefined ? { length: column.length } : {}),
    ...(column.scale !== undefined ? { scale: column.scale } : {}),
    ...(column.fieldType ? { fieldType: column.fieldType } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue !== undefined ? { defaultValue: column.defaultValue } : {}),
    ...(column.autoCreateRule ? { autoCreateRule: column.autoCreateRule } : {}),
    ...(column.autoCreateCondition ? { autoCreateCondition: column.autoCreateCondition } : {}),
    ...(column.autoCreateParam ? { autoCreateParam: column.autoCreateParam } : {}),
    ...(column.referenceType ? { referenceType: column.referenceType } : {}),
    ...(column.referenceData ? { referenceData: column.referenceData } : {}),
    ...(column.reference ? { reference: { ...column.reference } } : {}),
    ...(column.raw ? { raw: { ...column.raw } } : {}),
  };
}

const TYPE_ALIASES = new Map<string, string>([
  ['STRING', 'VARCHAR'],
  ['VARCHAR2', 'VARCHAR'],
  ['CHARACTER VARYING', 'VARCHAR'],
  ['CHARACTER', 'CHAR'],
  ['INTEGER', 'INT'],
  ['INT4', 'INT'],
  ['LONG', 'BIGINT'],
  ['INT8', 'BIGINT'],
  ['BOOL', 'BOOLEAN'],
  ['DOUBLE PRECISION', 'DOUBLE'],
  ['NUMERIC', 'DECIMAL'],
  ['NUMBER', 'DECIMAL'],
  ['CLOB', 'TEXT'],
  ['NCLOB', 'TEXT'],
  ['CHARACTER LARGE OBJECT', 'TEXT'],
  ['LONGTEXT', 'TEXT'],
  ['BINARY VARYING', 'VARBINARY'],
  ['BINARY LARGE OBJECT', 'BLOB'],
  ['BYTEA', 'BLOB'],
  ['DATETIME2', 'TIMESTAMP'],
]);

const VARIABLE_LENGTH_TYPES = new Set(['VARCHAR', 'NVARCHAR', 'VARBINARY']);
const FIXED_LENGTH_TYPES = new Set(['CHAR', 'NCHAR', 'BINARY']);
const DECIMAL_TYPES = new Set(['DECIMAL', 'NUMERIC', 'NUMBER']);
const LENGTHLESS_TYPES = new Set([
  'BIGINT',
  'INT',
  'SMALLINT',
  'TINYINT',
  'MEDIUMINT',
  'BOOLEAN',
  'BOOL',
  'DATE',
  'TIME',
  'DATETIME',
  'TIMESTAMP',
  'TEXT',
  'TINYTEXT',
  'MEDIUMTEXT',
  'LONGTEXT',
  'CLOB',
  'BLOB',
  'TINYBLOB',
  'MEDIUMBLOB',
  'LONGBLOB',
  'JSON',
  'FLOAT',
  'DOUBLE',
  'REAL',
]);

type ColumnTypeLike = Pick<
  ColumnDef | DraftColumnSnapshot | MetadataColumnSnapshot | PhysicalColumnSnapshot,
  'type' | 'length' | 'scale' | 'fieldType'
>;

type NormalizedColumnType = {
  base: string;
  args: string[];
};

function normalizeTypeBase(base: string) {
  const normalizedBase = base.trim().toUpperCase();
  return TYPE_ALIASES.get(normalizedBase) ?? normalizedBase;
}

function parseNormalizedColumnType(type?: string): NormalizedColumnType {
  if (!type) {
    return { base: '', args: [] };
  }
  const trimmed = type.trim();
  if (trimmed.length === 0) {
    return { base: '', args: [] };
  }
  const match = /^([a-zA-Z0-9_ ]+)(?:\(([^)]*)\))?$/u.exec(trimmed);
  if (!match) {
    return { base: trimmed.toUpperCase(), args: [] };
  }
  return {
    base: normalizeTypeBase(match[1]!),
    args:
      match[2]
        ?.split(',')
        .map((part) => part.trim())
        .filter((part) => part.length > 0) ?? [],
  };
}

function resolveDisplayTypeParts(column: ColumnTypeLike): NormalizedColumnType {
  const parsed = parseNormalizedColumnType(column.type);
  const length = column.length;
  const scale = column.scale;
  if (!parsed.base || LENGTHLESS_TYPES.has(parsed.base)) {
    return { base: parsed.base, args: [] };
  }
  if (DECIMAL_TYPES.has(parsed.base)) {
    if (length !== undefined && length > 0) {
      return {
        base: parsed.base,
        args:
          scale !== undefined && scale !== 0 ? [String(length), String(scale)] : [String(length)],
      };
    }
    return parsed;
  }
  if (VARIABLE_LENGTH_TYPES.has(parsed.base)) {
    if (length !== undefined && length > 0) {
      return { base: parsed.base, args: [String(length)] };
    }
    return parsed;
  }
  if (FIXED_LENGTH_TYPES.has(parsed.base)) {
    if (length !== undefined && length > 1) {
      return { base: parsed.base, args: [String(length)] };
    }
    if (parsed.args.length === 1 && parsed.args[0] === '1') {
      return { base: parsed.base, args: [] };
    }
    return parsed;
  }
  return parsed;
}

function formatColumnTypeParts(parts: NormalizedColumnType): string {
  if (!parts.base) {
    return '';
  }
  return parts.args.length > 0 ? `${parts.base}(${parts.args.join(',')})` : parts.base;
}

function resolveNumericComparisonParts(column: ColumnTypeLike, databaseType?: DatabaseType) {
  const parsed = parseNormalizedColumnType(column.type);
  if (!DECIMAL_TYPES.has(parsed.base)) return resolveDisplayTypeParts(column);
  const length = column.length ?? (parsed.args[0] ? Number(parsed.args[0]) : undefined);
  const scale = column.scale ?? (parsed.args[1] ? Number(parsed.args[1]) : undefined);
  // Compare the target H2 DDL projection without rewriting the source design.
  const parts = resolveDisplayTypeParts({
    ...column,
    ...(length !== undefined ? { length } : {}),
    ...(scale !== undefined ? { scale } : {}),
    ...(databaseType === 'h2' && length !== undefined && length <= 0 ? { length: 24 } : {}),
    ...(databaseType === 'h2' && scale !== undefined && scale < 0 ? { scale: 0 } : {}),
  });
  if (parts.args[1] === '0') parts.args = parts.args.slice(0, 1);
  return parts;
}

/** Project logical design codes through FieldType's current DDL mapping for comparison only. */
function resolveComparisonTypeParts(
  column: ColumnTypeLike,
  databaseType?: DatabaseType,
): NormalizedColumnType {
  const logical = DATABASE_FIELD_TYPES.find((value) => value === column.type.trim());
  if (!logical || !databaseType || databaseType === 'generic') {
    const parts = resolveNumericComparisonParts(column, databaseType);
    // H2 exposes its DATETIME SQL synonym as TIMESTAMP through JDBC metadata.
    if (databaseType === 'h2' && parts.base === 'DATETIME') {
      return { ...parts, base: 'TIMESTAMP' };
    }
    if (databaseType === 'sqlserver' && parts.base === 'VARBINARY' && parts.args[0] === 'MAX') {
      return { ...parts, args: ['2147483647'] };
    }
    return parts;
  }
  const oracle = databaseType === 'oracle';
  const sqlserver = databaseType === 'sqlserver';
  let type: string;
  let length = column.length;
  let scale = column.scale;
  switch (logical) {
    case 'string':
      type = 'VARCHAR';
      length = length && length > 0 ? length : 64;
      break;
    case 'decimal':
      type = 'DECIMAL';
      length = length && length > 0 ? length : 24;
      break;
    case 'money':
      type = 'DECIMAL';
      length = 24;
      scale = 4;
      break;
    case 'fileId':
    case 'enum':
      type = 'VARCHAR';
      length = 64;
      scale = undefined;
      break;
    case 'boolean':
      type = databaseType === 'postgresql' ? 'CHAR' : 'VARCHAR';
      length = 1;
      scale = undefined;
      break;
    case 'identity':
    case 'long':
      type = oracle
        ? 'DECIMAL'
        : logical === 'identity' && databaseType === 'postgresql'
          ? 'INT'
          : 'BIGINT';
      if (oracle) {
        length = 19;
        scale = 0;
      }
      break;
    case 'integer':
      type = oracle ? 'DECIMAL' : 'INT';
      if (oracle) {
        length = 10;
        scale = 0;
      }
      break;
    case 'float':
    case 'double':
      type =
        oracle || sqlserver || databaseType === 'postgresql'
          ? 'DECIMAL'
          : logical === 'float' && databaseType === 'mysql'
            ? 'FLOAT'
            : 'DOUBLE';
      if (type === 'DECIMAL') {
        length = length && length > 0 ? length : 24;
      }
      break;
    case 'date':
      type = sqlserver ? 'DATETIME' : 'DATE';
      break;
    case 'datetime':
      type = oracle ? 'DATE' : databaseType === 'mysql' || sqlserver ? 'DATETIME' : 'TIMESTAMP';
      break;
    case 'timestamp':
      type = 'TIMESTAMP';
      break;
    case 'text':
    case 'object':
      type = 'TEXT';
      break;
    case 'bytes':
    case 'file':
      type = sqlserver ? 'VARBINARY' : 'BLOB';
      if (sqlserver) length = 2147483647;
      break;
  }
  const parts = resolveNumericComparisonParts(
    {
      ...column,
      type,
      ...(length !== undefined ? { length } : {}),
      ...(scale !== undefined ? { scale } : {}),
    },
    databaseType,
  );
  return parts;
}

function columnAutoIncrement(column: ColumnTypeLike & { autoIncrement?: boolean }) {
  return (
    column.type.trim().toLowerCase() === 'identity' ||
    column.fieldType?.trim().toLowerCase() === 'identity' ||
    Boolean(column.autoIncrement)
  );
}

function formatColumnTypeForDisplay(
  column: ColumnDef | DraftColumnSnapshot | MetadataColumnSnapshot | PhysicalColumnSnapshot,
): string {
  return formatColumnTypeParts(resolveDisplayTypeParts(column));
}

function toDisplayColumn(
  column: ColumnDef | DraftColumnSnapshot | MetadataColumnSnapshot | PhysicalColumnSnapshot,
  options: {
    schemaStatus: SchemaStatus;
    displayStatus: DisplaySchemaStatus;
    compareKind: DatabaseCompareKind;
    displayName?: string;
    isProjected?: boolean;
    syncState?: ColumnDef['syncState'];
    changedFields?: StructureColumnKey[];
  },
): DisplayColumn {
  const label = 'label' in column && typeof column.label === 'string' ? column.label : undefined;

  return {
    name: normalizeDatabaseIdentifier(column.name),
    type: formatColumnTypeForDisplay(column),
    ...(options.displayName ? { displayName: options.displayName } : {}),
    ...(column.isPrimaryKey ? { isPrimaryKey: true } : {}),
    ...(column.isForeignKey ? { isForeignKey: true } : {}),
    ...(column.comment ? { comment: column.comment } : {}),
    ...(label ? { label } : {}),
    ...(column.length !== undefined ? { length: column.length } : {}),
    ...(column.scale !== undefined ? { scale: column.scale } : {}),
    ...(column.fieldType ? { fieldType: column.fieldType } : {}),
    ...(column.propertyName ? { propertyName: column.propertyName } : {}),
    ...(column.notNull ? { notNull: true } : {}),
    ...(column.autoIncrement ? { autoIncrement: true } : {}),
    ...(column.defaultValue !== undefined ? { defaultValue: column.defaultValue } : {}),
    ...(column.autoCreateRule ? { autoCreateRule: column.autoCreateRule } : {}),
    ...(column.autoCreateCondition ? { autoCreateCondition: column.autoCreateCondition } : {}),
    ...(column.autoCreateParam ? { autoCreateParam: column.autoCreateParam } : {}),
    ...(column.referenceType ? { referenceType: column.referenceType } : {}),
    ...(column.referenceData ? { referenceData: column.referenceData } : {}),
    ...(column.reference ? { reference: { ...column.reference } } : {}),
    ...(column.raw ? { raw: { ...column.raw } } : {}),
    ...(options.syncState ? { syncState: options.syncState } : {}),
    ...(options.changedFields && options.changedFields.length > 0
      ? { changedFields: options.changedFields }
      : {}),
    schemaStatus: options.schemaStatus,
    displayStatus: options.displayStatus,
    compareKind: options.compareKind,
    ...(options.isProjected ? { isProjected: true } : {}),
  };
}

function toMetadataTable(node: TableNode): MetadataTableSnapshot {
  return {
    id: node.id,
    tableName: node.data.tableName,
    ...(node.data.tableType ? { tableType: node.data.tableType } : {}),
    ...readTableBusinessProperties(node.data),
    ...(typeof node.data.tableLabelName === 'string'
      ? { tableLabelName: node.data.tableLabelName }
      : {}),
    ...(typeof node.data.tableComment === 'string' ? { tableComment: node.data.tableComment } : {}),
    ...(node.data.groupIds ? { groupIds: node.data.groupIds } : {}),
    position: { ...node.position },
    columns: node.data.columns.map(toDraftColumn),
  };
}

function findTable(document: DatabaseERDocument, tableName: string) {
  return document.nodes.find(
    (node) =>
      normalizeDatabaseIdentifier(node.data.tableName) === normalizeDatabaseIdentifier(tableName),
  );
}

// Preserve SQL semantics: no default, empty literal and expression are distinct.
// Bare text is a JDBC string literal only when the source and MySQL type establish it.
function normalizeDefaultValue(
  column: DraftColumnSnapshot | MetadataColumnSnapshot | PhysicalColumnSnapshot,
  databaseType: DatabaseType | undefined,
  jdbcDefault: boolean,
): string {
  const value = column.defaultValue;
  if (value === undefined) return '';
  let normalized = value.trim();
  const type = resolveComparisonTypeParts(column, databaseType).base;
  const stringType = ['VARCHAR', 'NVARCHAR', 'CHAR', 'NCHAR', 'TEXT'].includes(type);
  const mysqlLiteral = jdbcDefault && databaseType === 'mysql' && stringType;
  if (mysqlLiteral && !normalized.startsWith('(')) return `literal:${value}`;
  if (!normalized) return mysqlLiteral ? `literal:${value}` : '';
  if (databaseType === 'mysql' && !jdbcDefault && /^(true|false)$/i.test(normalized)) {
    normalized = normalized.toLowerCase() === 'true' ? '1' : '0';
  }
  const unicodeLiteral = /^u&'(?:[^']|'')*'$/is.test(normalized);
  const quoted = unicodeLiteral || /^'(?:[^']|'')*'$/s.test(normalized);
  let literal = quoted
    ? normalized.slice(unicodeLiteral ? 3 : 1, -1).replace(/''/g, "'")
    : normalized;
  if (unicodeLiteral)
    literal = literal.replace(/\\\\|\\([0-9a-f]{4})/gi, (escape, hex) =>
      hex ? String.fromCharCode(Number.parseInt(hex, 16)) : escape.slice(0, 1),
    );
  const numeric = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(literal);
  if (numeric && (numeric[2] || numeric[3])) {
    if (stringType) return `literal:${literal}`;
    if (
      [
        'INT',
        'BIGINT',
        'SMALLINT',
        'TINYINT',
        'DECIMAL',
        'NUMERIC',
        'NUMBER',
        'DOUBLE',
        'FLOAT',
        'REAL',
        'MONEY',
      ].includes(type)
    ) {
      const digits = `${numeric[2]}${numeric[3] ?? ''}`.replace(/^0+/, '').replace(/0+$/, '');
      if (!digits) return 'number:0';
      const trailing = `${numeric[2]}${numeric[3] ?? ''}`.match(/0+$/)?.[0].length ?? 0;
      const exponent = Number(numeric[4] ?? 0) - (numeric[3]?.length ?? 0) + trailing;
      return `number:${numeric[1] === '-' ? '-' : ''}${digits}e${exponent}`;
    }
  }
  if (quoted) return `literal:${literal}`;
  // JDBC may uppercase the standalone SQL keyword; literals and other expressions stay distinct.
  if (/^null$/i.test(normalized)) return 'expression:NULL';
  return `expression:${normalized}`;
}

function findColumn<T extends { name: string }>(columns: T[], columnName: string) {
  const targetKey = normalizeDatabaseIdentifier(columnName);
  return columns.find((column) => normalizeDatabaseIdentifier(column.name) === targetKey);
}

function createDraftSnapshotFromDocument(document: DatabaseERDocument): DraftDatabaseSnapshot {
  return {
    id: document.id,
    name: document.name,
    ...(document.databaseType ? { databaseType: document.databaseType } : {}),
    tables: document.nodes.map((node) => ({
      ...toMetadataTable(node),
      ...(node.data.indexes ? { indexes: node.data.indexes } : {}),
      ...(node.data.viewSql !== undefined ? { viewSql: node.data.viewSql } : {}),
    })),
  };
}

function hasDeleteIntent(actions: DeleteIntentAction[], tableName: string, columnName?: string) {
  if (
    columnName &&
    actions.some(
      (action) =>
        action.action === 'delete' && action.kind === 'table' && action.tableName === tableName,
    )
  ) {
    return true;
  }
  return actions.some(
    (action) =>
      action.action === 'delete' &&
      action.tableName === tableName &&
      action.kind === (columnName ? 'column' : 'table') &&
      (columnName ? action.columnName === columnName : true),
  );
}

function resolveCompareKind(
  status: SchemaStatus,
  actions: DeleteIntentAction[],
  tableName: string,
  columnName?: string,
  options?: {
    source?: SchemaSource;
    displayStatus?: DisplaySchemaStatus;
    physicalDriftStatus?: PhysicalDriftStatus;
  },
): DatabaseCompareKind {
  if (options?.physicalDriftStatus === 'metadata_missing_in_physical') {
    return 'physical_missing';
  }
  if (hasDeleteIntent(actions, tableName, columnName)) {
    return 'delete_intent';
  }
  if (options?.physicalDriftStatus === 'physical_only') {
    return 'physical_only';
  }
  if (status === 'synced' || status === 'different') {
    return status;
  }
  if (status === 'physical_only') {
    return options?.displayStatus === 'local_only' ? 'draft_only' : 'physical_only';
  }
  return 'metadata_only';
}

function resolveDisplayStatus(compareKind: DatabaseCompareKind): DisplaySchemaStatus {
  switch (compareKind) {
    case 'synced':
      return 'synced';
    case 'different':
      return 'different';
    case 'draft_only':
      return 'local_only';
    case 'physical_missing':
    case 'delete_intent':
      return 'deleted_intent';
    case 'physical_only':
    case 'metadata_only':
    default:
      return 'out_of_sync';
  }
}

function resolveComparePresentation(
  status: SchemaStatus,
  actions: DeleteIntentAction[],
  tableName: string,
  columnName?: string,
  options?: Parameters<typeof resolveCompareKind>[4],
) {
  const compareKind = resolveCompareKind(status, actions, tableName, columnName, options);
  return {
    compareKind,
    displayStatus: resolveDisplayStatus(compareKind),
  };
}

function canTreatTypeArgumentsAsOptional(base: string) {
  return !DECIMAL_TYPES.has(base);
}

const INTEGER_SEMANTIC_FIELD_TYPES = new Set(['INTEGER', 'INT']);
const INTEGER_SQL_TYPES = new Set(['INT', 'SMALLINT', 'TINYINT', 'MEDIUMINT']);

function normalizeSemanticFieldType(column: ColumnTypeLike) {
  return column.fieldType?.trim().toUpperCase();
}

function areIntegerSemanticTypesEquivalent(
  leftColumn: ColumnTypeLike,
  rightColumn: ColumnTypeLike,
  left: NormalizedColumnType,
  right: NormalizedColumnType,
) {
  const leftFieldType = normalizeSemanticFieldType(leftColumn);
  const rightFieldType = normalizeSemanticFieldType(rightColumn);
  return (
    leftFieldType !== undefined &&
    leftFieldType === rightFieldType &&
    INTEGER_SEMANTIC_FIELD_TYPES.has(leftFieldType) &&
    INTEGER_SQL_TYPES.has(left.base) &&
    INTEGER_SQL_TYPES.has(right.base)
  );
}

function isMetadataDecimalPrecisionUnknown(
  local: NormalizedColumnType,
  remote: NormalizedColumnType,
  remoteColumn: MetadataColumnSnapshot,
) {
  return (
    local.base === remote.base &&
    DECIMAL_TYPES.has(local.base) &&
    local.args.length > 0 &&
    remote.args.length === 0 &&
    (remoteColumn.length === undefined || remoteColumn.length <= 0)
  );
}

function areColumnTypesEquivalent(
  leftColumn: ColumnTypeLike,
  rightColumn: ColumnTypeLike,
  options: { ignoreLength?: boolean; databaseType?: DatabaseType | undefined } = {},
) {
  const left = resolveComparisonTypeParts(leftColumn, options.databaseType);
  const right = resolveComparisonTypeParts(rightColumn, options.databaseType);
  if (left.base === right.base && left.args.join(',') === right.args.join(',')) {
    return true;
  }
  if (
    options.ignoreLength &&
    left.base === right.base &&
    canTreatTypeArgumentsAsOptional(left.base) &&
    (left.args.length === 0 || right.args.length === 0)
  ) {
    return true;
  }
  return false;
}

function areDraftMetadataColumnTypesEquivalent(
  localColumn: DraftColumnSnapshot | PhysicalColumnSnapshot,
  remoteColumn: MetadataColumnSnapshot,
  databaseType?: DatabaseType,
) {
  if (areColumnTypesEquivalent(localColumn, remoteColumn, { ignoreLength: true, databaseType })) {
    return true;
  }
  const local = resolveComparisonTypeParts(localColumn, databaseType);
  const remote = resolveComparisonTypeParts(remoteColumn, databaseType);
  if (isMetadataDecimalPrecisionUnknown(local, remote, remoteColumn)) {
    return true;
  }
  return areIntegerSemanticTypesEquivalent(localColumn, remoteColumn, local, remote);
}

function areColumnsEquivalent(
  localColumn: DraftColumnSnapshot | PhysicalColumnSnapshot,
  remoteColumn: MetadataColumnSnapshot,
  databaseType?: DatabaseType,
) {
  return (
    normalizeDatabaseIdentifier(localColumn.name) ===
      normalizeDatabaseIdentifier(remoteColumn.name) &&
    areDraftMetadataColumnTypesEquivalent(localColumn, remoteColumn, databaseType) &&
    (localColumn.label ?? '') === (remoteColumn.label ?? '') &&
    Boolean(localColumn.isPrimaryKey) === Boolean(remoteColumn.isPrimaryKey) &&
    Boolean(localColumn.isForeignKey) === Boolean(remoteColumn.isForeignKey) &&
    Boolean(localColumn.notNull) === Boolean(remoteColumn.notNull) &&
    columnAutoIncrement(localColumn) === columnAutoIncrement(remoteColumn) &&
    normalizeDefaultValue(localColumn, databaseType, false) ===
      normalizeDefaultValue(remoteColumn, databaseType, true) &&
    (localColumn.comment ?? '') === (remoteColumn.comment ?? '')
  );
}

function getDraftMetadataColumnDifferenceKeys(
  localColumn: DraftColumnSnapshot | PhysicalColumnSnapshot,
  remoteColumn: MetadataColumnSnapshot,
  databaseType?: DatabaseType,
) {
  const differenceKeys: StructureColumnKey[] = [];
  if (
    normalizeDatabaseIdentifier(localColumn.name) !== normalizeDatabaseIdentifier(remoteColumn.name)
  ) {
    differenceKeys.push('name');
  }
  const localTypeParts = resolveComparisonTypeParts(localColumn, databaseType);
  const remoteTypeParts = resolveComparisonTypeParts(remoteColumn, databaseType);
  const integerSemanticTypesEquivalent = areIntegerSemanticTypesEquivalent(
    localColumn,
    remoteColumn,
    localTypeParts,
    remoteTypeParts,
  );
  const metadataDecimalPrecisionUnknown = isMetadataDecimalPrecisionUnknown(
    localTypeParts,
    remoteTypeParts,
    remoteColumn,
  );
  if (localTypeParts.base !== remoteTypeParts.base && !integerSemanticTypesEquivalent) {
    differenceKeys.push('fieldType');
  }
  if (
    !metadataDecimalPrecisionUnknown &&
    (localTypeParts.args[0] ?? '') !== (remoteTypeParts.args[0] ?? '')
  ) {
    differenceKeys.push('length');
  }
  if (
    !metadataDecimalPrecisionUnknown &&
    (localTypeParts.args[1] ?? '') !== (remoteTypeParts.args[1] ?? '')
  ) {
    differenceKeys.push('scale');
  }
  if ((localColumn.label ?? '') !== (remoteColumn.label ?? '')) {
    differenceKeys.push('label');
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
  if (columnAutoIncrement(localColumn) !== columnAutoIncrement(remoteColumn)) {
    differenceKeys.push('autoIncrement');
  }
  if (
    normalizeDefaultValue(localColumn, databaseType, false) !==
    normalizeDefaultValue(remoteColumn, databaseType, true)
  ) {
    differenceKeys.push('defaultValue');
  }
  if ((localColumn.comment ?? '') !== (remoteColumn.comment ?? '')) {
    differenceKeys.push('comment');
  }
  return differenceKeys;
}

function buildColumnDebugPayload(
  column: DraftColumnSnapshot | MetadataColumnSnapshot | PhysicalColumnSnapshot | undefined,
) {
  if (!column) {
    return null;
  }
  return {
    name: column.name,
    propertyName: column.propertyName ?? '',
    label: column.label ?? '',
    type: column.type,
    fieldType: column.fieldType ?? '',
    length: column.length ?? null,
    scale: column.scale ?? null,
    normalizedType: formatColumnTypeForDisplay(column),
    normalizedTypeName: resolveDisplayTypeParts(column).base,
    normalizedTypeArgs: resolveDisplayTypeParts(column).args,
    isPrimaryKey: Boolean(column.isPrimaryKey),
    isForeignKey: Boolean(column.isForeignKey),
    notNull: Boolean(column.notNull),
    autoIncrement: Boolean(column.autoIncrement),
    defaultValue: column.defaultValue ?? '',
    comment: column.comment ?? '',
    raw: column.raw ? { ...column.raw } : null,
  };
}

function getColumnDebugValue(
  column:
    | ReturnType<typeof buildColumnDebugPayload>
    | NonNullable<ReturnType<typeof buildColumnDebugPayload>>,
  key: string,
) {
  if (!column || !column.raw) {
    return '';
  }
  const value = column.raw[key];
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}

function buildColumnDebugTableFields(
  prefix: string,
  column: ReturnType<typeof buildColumnDebugPayload>,
) {
  return {
    [`${prefix}Name`]: column?.name ?? '',
    [`${prefix}PropertyName`]: column?.propertyName ?? '',
    [`${prefix}Label`]: column?.label ?? '',
    [`${prefix}Type`]: column?.type ?? '',
    [`${prefix}FieldType`]: column?.fieldType ?? '',
    [`${prefix}NormalizedType`]: column?.normalizedType ?? '',
    [`${prefix}Length`]: column?.length ?? '',
    [`${prefix}Scale`]: column?.scale ?? '',
    [`${prefix}NotNull`]: column?.notNull ?? '',
    [`${prefix}PrimaryKey`]: column?.isPrimaryKey ?? '',
    [`${prefix}DefaultValue`]: column?.defaultValue ?? '',
    [`${prefix}Comment`]: column?.comment ?? '',
    [`${prefix}RawColumnName`]: getColumnDebugValue(column, 'columnName'),
    [`${prefix}RawPropertyName`]: getColumnDebugValue(column, 'propertyName'),
    [`${prefix}RawColumnType`]: getColumnDebugValue(column, 'columnType'),
    [`${prefix}RawType`]: getColumnDebugValue(column, 'type'),
    [`${prefix}RawFieldType`]: getColumnDebugValue(column, 'fieldType'),
    [`${prefix}RawColumnLength`]: getColumnDebugValue(column, 'columnLength'),
    [`${prefix}RawMaxLength`]: getColumnDebugValue(column, 'maxLength'),
    [`${prefix}RawLength`]: getColumnDebugValue(column, 'length'),
    [`${prefix}RawPrecision`]: getColumnDebugValue(column, 'precision'),
    [`${prefix}RawScale`]: getColumnDebugValue(column, 'scale'),
    [`${prefix}RawNumericScale`]: getColumnDebugValue(column, 'numericScale'),
    [`${prefix}RawMandatory`]: getColumnDebugValue(column, 'mandatory'),
    [`${prefix}RawPrimaryKey`]: getColumnDebugValue(column, 'primaryKey'),
    [`${prefix}RawDefaultValue`]: getColumnDebugValue(column, 'defaultValue'),
    [`${prefix}RawColumnComment`]: getColumnDebugValue(column, 'columnComment'),
  };
}

function getPhysicalMetadataColumnDifferenceKeys(
  metadataColumn: MetadataColumnSnapshot,
  physicalColumn: PhysicalColumnSnapshot,
  databaseType?: DatabaseType,
) {
  const differenceKeys: StructureColumnKey[] = [];
  if (
    normalizeDatabaseIdentifier(metadataColumn.name) !==
    normalizeDatabaseIdentifier(physicalColumn.name)
  ) {
    differenceKeys.push('name');
  }
  const metadataTypeParts = resolveComparisonTypeParts(metadataColumn, databaseType);
  const physicalTypeParts = resolveComparisonTypeParts(physicalColumn, databaseType);
  if (metadataTypeParts.base !== physicalTypeParts.base) {
    differenceKeys.push('fieldType');
  }
  if ((metadataTypeParts.args[0] ?? '') !== (physicalTypeParts.args[0] ?? '')) {
    differenceKeys.push('length');
  }
  if ((metadataTypeParts.args[1] ?? '') !== (physicalTypeParts.args[1] ?? '')) {
    differenceKeys.push('scale');
  }
  if ((metadataColumn.label ?? '') !== (physicalColumn.label ?? '')) {
    differenceKeys.push('label');
  }
  if (Boolean(metadataColumn.isPrimaryKey) !== Boolean(physicalColumn.isPrimaryKey)) {
    differenceKeys.push('isPrimaryKey');
  }
  if (Boolean(metadataColumn.isForeignKey) !== Boolean(physicalColumn.isForeignKey)) {
    differenceKeys.push('isForeignKey');
  }
  if (Boolean(metadataColumn.notNull) !== Boolean(physicalColumn.notNull)) {
    differenceKeys.push('notNull');
  }
  if (columnAutoIncrement(metadataColumn) !== columnAutoIncrement(physicalColumn)) {
    differenceKeys.push('autoIncrement');
  }
  if (
    normalizeDefaultValue(metadataColumn, databaseType, true) !==
    normalizeDefaultValue(physicalColumn, databaseType, true)
  ) {
    differenceKeys.push('defaultValue');
  }
  return differenceKeys;
}

function logPhysicalMetadataDifferences(
  document: DatabaseERDocument,
  databaseId: string,
  physicalDrift: PhysicalDriftResult,
  options:
    | {
        enabled?: boolean | undefined;
        source?: string | undefined;
        scannedAt?: string | undefined;
        databaseType?: DatabaseType | undefined;
      }
    | undefined,
) {
  if (!options?.enabled || typeof console === 'undefined') {
    return;
  }

  for (const table of physicalDrift.tables) {
    if (table.status === 'matched') {
      continue;
    }

    const columns = table.columns
      .filter((column) => column.status !== 'matched')
      .map((column) => ({
        columnName: column.metadataColumn?.name ?? column.physicalColumn?.name ?? column.columnName,
        status: column.status,
        differenceKeys:
          column.metadataColumn && column.physicalColumn
            ? getPhysicalMetadataColumnDifferenceKeys(
                column.metadataColumn,
                column.physicalColumn,
                options.databaseType,
              )
            : [],
        physical: buildColumnDebugPayload(column.physicalColumn),
        metadata: buildColumnDebugPayload(column.metadataColumn),
      }));
    const payload = {
      documentId: document.id,
      databaseId,
      databaseType: options.databaseType,
      debugSource: options.source ?? 'unknown',
      scannedAt: options.scannedAt,
      tableName: table.tableName,
      tableStatus: table.status,
      requestSources: {
        physicalTable: table.physicalTable
          ? `GET /res/meta/database/${databaseId}/${table.physicalTable.tableName}`
          : null,
        metadataTable: table.metadataTable ? `GET /res/meta/table/${table.metadataTable.id}` : null,
        metadataColumns: table.metadataTable
          ? `GET /res/meta/columns/${table.metadataTable.id}?tableId=${table.metadataTable.id}&pageNo=1&pageSize=500`
          : null,
      },
      columns,
    };

    const cacheKey = `${document.id}:${options.source ?? ''}:physical:${table.tableName}`;
    const signature = JSON.stringify(payload);
    if (physicalMetadataDiffDebugCache.get(cacheKey) === signature) {
      continue;
    }
    physicalMetadataDiffDebugCache.set(cacheKey, signature);

    console.groupCollapsed(
      `[database-er] 表差异 ${table.tableName}: physical(/res/meta/database) vs metadata(/res/meta/columns) (${table.status})`,
    );
    console.log(payload);
    if (columns.length > 0 && typeof console.table === 'function') {
      console.table(
        columns.map((column) => ({
          columnName: column.columnName,
          status: column.status,
          differenceKeys: column.differenceKeys.join(', '),
          ...buildColumnDebugTableFields('physical', column.physical),
          ...buildColumnDebugTableFields('metadata', column.metadata),
        })),
      );
    }
    console.groupEnd();
  }
}

function buildDraftMetadataRequestSources(databaseId: string, table: TableCompareState) {
  return {
    draftTableList: `GET /res/table/list/${databaseId}?pageNo=1&pageSize=500`,
    draftTable: table.draftTableId ? `GET /res/table/${table.draftTableId}` : null,
    metadataTableList: `GET /res/meta/tables/${databaseId}?pageNo=1&pageSize=500`,
    metadataTableDetail: table.metadataTableId
      ? `GET /res/meta/table/${table.metadataTableId}`
      : null,
    metadataColumns: table.metadataTableId
      ? `GET /res/meta/columns/${table.metadataTableId}?tableId=${table.metadataTableId}&pageNo=1&pageSize=500`
      : null,
  };
}

function logDraftMetadataDifferences(
  document: DatabaseERDocument,
  draftSnapshot: DraftDatabaseSnapshot,
  compareTables: TableCompareState[],
  options:
    | {
        enabled?: boolean | undefined;
        source?: string | undefined;
        scannedAt?: string | undefined;
      }
    | undefined,
) {
  if (!options?.enabled || typeof console === 'undefined') {
    return;
  }

  for (const table of compareTables) {
    if (table.status === 'synced' || (!table.draftTableId && !table.metadataTableId)) {
      continue;
    }

    const columns = table.columns
      .filter((column) => column.status !== 'synced')
      .map((column) => ({
        columnName: column.columnName,
        status: column.status,
        differenceKeys: column.changedFields ?? [],
        draft: buildColumnDebugPayload(column.localColumn),
        metadata: buildColumnDebugPayload(column.remoteColumn),
      }));
    const payload = {
      documentId: document.id,
      databaseId: draftSnapshot.id,
      databaseType: draftSnapshot.databaseType,
      debugSource: options.source ?? 'unknown',
      scannedAt: options.scannedAt,
      tableName: table.tableName,
      tableStatus: table.status,
      draftTableId: table.draftTableId ?? null,
      metadataTableId: table.metadataTableId ?? null,
      physicalDriftStatus: table.physicalDriftStatus ?? null,
      requestSources: buildDraftMetadataRequestSources(draftSnapshot.id, table),
      columns,
    };

    const cacheKey = `${document.id}:${options.source ?? ''}:${table.tableName}`;
    const signature = JSON.stringify(payload);
    if (draftMetadataDiffDebugCache.get(cacheKey) === signature) {
      continue;
    }
    draftMetadataDiffDebugCache.set(cacheKey, signature);

    console.groupCollapsed(
      `[database-er] 表差异 ${table.tableName}: draft(/res/table) vs metadata(/res/meta/columns) (${table.status})`,
    );
    console.log(payload);
    if (columns.length > 0 && typeof console.table === 'function') {
      console.table(
        columns.map((column) => ({
          columnName: column.columnName,
          status: column.status,
          differenceKeys: column.differenceKeys.join(', '),
          ...buildColumnDebugTableFields('draft', column.draft),
          ...buildColumnDebugTableFields('metadata', column.metadata),
        })),
      );
    }
    console.groupEnd();
  }
}

function areMetadataAndPhysicalColumnsEquivalent(
  metadataColumn: MetadataColumnSnapshot,
  physicalColumn: PhysicalColumnSnapshot,
  databaseType?: DatabaseType,
) {
  return (
    normalizeDatabaseIdentifier(metadataColumn.name) ===
      normalizeDatabaseIdentifier(physicalColumn.name) &&
    areColumnTypesEquivalent(metadataColumn, physicalColumn, {
      ignoreLength: true,
      databaseType,
    }) &&
    Boolean(metadataColumn.isPrimaryKey) === Boolean(physicalColumn.isPrimaryKey) &&
    Boolean(metadataColumn.isForeignKey) === Boolean(physicalColumn.isForeignKey) &&
    Boolean(metadataColumn.notNull) === Boolean(physicalColumn.notNull) &&
    columnAutoIncrement(metadataColumn) === columnAutoIncrement(physicalColumn) &&
    normalizeDefaultValue(metadataColumn, databaseType, true) ===
      normalizeDefaultValue(physicalColumn, databaseType, true)
  );
}

function isMetadataOnlyPhysicalPlaceholder(table: PhysicalTableSnapshot | undefined) {
  return normalizeDatabaseIdentifier(table?.tableType ?? '') === 'Z';
}

function compareColumns(
  tableName: string,
  localColumns: Array<DraftColumnSnapshot | PhysicalColumnSnapshot>,
  remoteColumns: MetadataColumnSnapshot[],
  deleteIntentActions: DeleteIntentAction[],
  databaseType?: DatabaseType,
  draftColumnsComplete = true,
  metadataColumnsComplete = true,
): ColumnCompareState[] {
  const seen = new Set<string>();
  const orderedNames = [
    ...localColumns.map((column) => normalizeDatabaseIdentifier(column.name)),
    ...remoteColumns.map((column) => normalizeDatabaseIdentifier(column.name)),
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
      const status = areColumnsEquivalent(localColumn, remoteColumn, databaseType)
        ? 'synced'
        : 'different';
      const changedFields =
        status === 'different'
          ? getDraftMetadataColumnDifferenceKeys(localColumn, remoteColumn, databaseType)
          : [];
      const presentation = resolveComparePresentation(
        status,
        deleteIntentActions,
        tableName,
        columnName,
        { source: 'both' },
      );
      return {
        tableName,
        columnName: localColumn.name,
        status,
        source: 'both',
        localColumn,
        remoteColumn,
        ...(changedFields.length > 0 ? { changedFields } : {}),
        ...presentation,
      };
    }
    if (localColumn) {
      const presentation = resolveComparePresentation(
        'physical_only',
        deleteIntentActions,
        tableName,
        columnName,
        {
          source: 'physical',
          displayStatus: metadataColumnsComplete ? 'local_only' : 'out_of_sync',
        },
      );
      return {
        tableName,
        columnName: localColumn.name,
        status: 'physical_only',
        source: 'physical',
        localColumn,
        ...presentation,
      };
    }
    const presentation = resolveComparePresentation(
      'metadata_only',
      deleteIntentActions,
      tableName,
      columnName,
      { source: 'metadata' },
    );
    return {
      tableName,
      columnName: remoteColumn!.name,
      status: 'metadata_only',
      source: 'metadata',
      remoteColumn: remoteColumn!,
      ...presentation,
      ...(draftColumnsComplete ? { displayStatus: 'deleted_intent' as const } : {}),
    };
  });
}

function compareTable(
  localTable: DraftTableSnapshot | PhysicalTableSnapshot | undefined,
  metadataTable: MetadataTableSnapshot | undefined,
  localNodeId: string | undefined,
  deleteIntentActions: DeleteIntentAction[],
  databaseType?: DatabaseType,
  physicalTable?: PhysicalTableSnapshot,
  draftReadStatus?: SchemaReadStatus,
  metadataReadStatus?: SchemaReadStatus,
): TableCompareState {
  if (localTable && metadataTable) {
    const columns = compareColumns(
      localTable.tableName,
      localTable.columns,
      metadataTable.columns,
      deleteIntentActions,
      databaseType,
      localTable.readStatus !== 'incomplete' && draftReadStatus !== 'incomplete',
      metadataTable.readStatus !== 'incomplete' && metadataReadStatus !== 'incomplete',
    );
    const localProperties = toTablePropertyValues(localTable);
    const metadataProperties = toTablePropertyValues(metadataTable);
    const propertiesMatch = (
      ['tableLabelName', 'tableComment', ...tableBusinessPropertyKeys] as const
    ).every((key) => localProperties[key] === metadataProperties[key]);
    const changedFields: NonNullable<TableCompareState['changedFields']> = [];
    if ('indexes' in localTable && localTable.indexes?.length && physicalTable?.indexes) {
      const signature = (index: NonNullable<PhysicalTableSnapshot['indexes']>[number]) =>
        JSON.stringify([
          normalizeDatabaseIdentifier(index.indexName),
          ({ N: 'NORMAL', U: 'UNIQUE', H: 'HASH' } as Record<string, string>)[
            index.indexType.toUpperCase()
          ] ?? index.indexType.toUpperCase(),
          index.indexFields.map(normalizeDatabaseIdentifier),
        ]);
      const physicalByName = new Map(
        physicalTable.indexes.map((index) => [
          normalizeDatabaseIdentifier(index.indexName),
          signature(index),
        ]),
      );
      // Index publication is additive. Omission never authorizes dropping an existing index.
      if (
        localTable.indexes.some(
          (index) =>
            physicalByName.get(normalizeDatabaseIdentifier(index.indexName)) !== signature(index),
        )
      )
        changedFields.push('indexes');
    }
    if (
      'viewSql' in localTable &&
      localTable.viewSql?.trim() &&
      physicalTable?.viewSql !== undefined
    ) {
      const normalizeView = (sql: string) => sql.trim().replace(/;\s*$/, '');
      if (normalizeView(localTable.viewSql) !== normalizeView(physicalTable.viewSql))
        changedFields.push('viewSql');
    }
    if (
      localTable.tableType &&
      metadataTable.tableType &&
      localTable.tableType !== metadataTable.tableType
    )
      changedFields.push('tableType');
    const status =
      propertiesMatch &&
      changedFields.length === 0 &&
      columns.every((column) => column.status === 'synced')
        ? 'synced'
        : 'different';
    const presentation = resolveComparePresentation(
      status,
      deleteIntentActions,
      localTable.tableName,
      undefined,
      { source: 'both' },
    );
    return {
      tableName: localTable.tableName,
      status,
      ...presentation,
      source: 'both',
      ...(localNodeId ? { localNodeId } : {}),
      draftTableId: localTable.id,
      metadataTableId: metadataTable.id,
      ...((('groupIds' in localTable ? localTable.groupIds : undefined) ?? metadataTable.groupIds)
        ? {
            groupIds:
              ('groupIds' in localTable ? localTable.groupIds : undefined) ??
              metadataTable.groupIds,
          }
        : {}),
      columns,
      ...(changedFields.length ? { changedFields } : {}),
      ...('publishStatus' in localTable && localTable.publishStatus
        ? { publishStatus: localTable.publishStatus }
        : {}),
    };
  }
  if (localTable) {
    const presentation = resolveComparePresentation(
      'physical_only',
      deleteIntentActions,
      localTable.tableName,
      undefined,
      { source: 'physical', displayStatus: 'local_only' },
    );
    return {
      tableName: localTable.tableName,
      status: 'physical_only',
      ...presentation,
      source: 'physical',
      ...(localNodeId ? { localNodeId } : {}),
      draftTableId: localTable.id,
      hasDraftTable: true,
      ...('groupIds' in localTable && localTable.groupIds ? { groupIds: localTable.groupIds } : {}),
      ...('publishStatus' in localTable && localTable.publishStatus
        ? { publishStatus: localTable.publishStatus }
        : {}),
      columns: localTable.columns.map((column) => ({
        tableName: localTable.tableName,
        columnName: column.name,
        status: 'physical_only',
        source: 'physical',
        localColumn: column,
        ...resolveComparePresentation(
          'physical_only',
          deleteIntentActions,
          localTable.tableName,
          column.name,
          {
            source: 'physical',
            displayStatus: metadataReadStatus === 'incomplete' ? 'out_of_sync' : 'local_only',
          },
        ),
      })),
    };
  }
  const remoteTableName = metadataTable?.tableName ?? 'UNKNOWN';
  const presentation = resolveComparePresentation(
    'metadata_only',
    deleteIntentActions,
    remoteTableName,
    undefined,
    { source: 'metadata' },
  );
  return {
    tableName: remoteTableName,
    status: 'metadata_only',
    ...presentation,
    source: 'metadata',
    ...(metadataTable?.id ? { metadataTableId: metadataTable.id } : {}),
    ...(metadataTable?.groupIds ? { groupIds: metadataTable.groupIds } : {}),
    columns: (metadataTable?.columns ?? []).map((column) => ({
      tableName: remoteTableName,
      columnName: column.name,
      status: 'metadata_only',
      source: 'metadata',
      remoteColumn: column,
      ...resolveComparePresentation(
        'metadata_only',
        deleteIntentActions,
        remoteTableName,
        column.name,
        { source: 'metadata' },
      ),
    })),
  };
}

function buildMockRemoteTable(node: TableNode): MetadataTableSnapshot {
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
    if (normalizeDatabaseIdentifier(normalizedValue) === normalizeDatabaseIdentifier(name)) {
      continue;
    }
    return normalizedValue;
  }
  return undefined;
}

function resolveColumnDisplayComment(
  column:
    | {
        comment?: string;
      }
    | undefined,
): string | undefined {
  if (!column) {
    return undefined;
  }
  return sanitizeDisplayText(column.comment);
}

function findDraftTableSnapshot(
  snapshot: DraftDatabaseSnapshot,
  tableState: TableCompareState,
): DraftTableSnapshot | undefined {
  return snapshot.tables.find(
    (table) =>
      (tableState.draftTableId && table.id === tableState.draftTableId) ||
      normalizeDatabaseIdentifier(table.tableName) ===
        normalizeDatabaseIdentifier(tableState.tableName),
  );
}

function findMetadataTableSnapshot(
  snapshot: MetadataDatabaseSnapshot,
  tableState: TableCompareState,
): MetadataTableSnapshot | undefined {
  return snapshot.tables.find(
    (table) =>
      (tableState.metadataTableId && table.id === tableState.metadataTableId) ||
      normalizeDatabaseIdentifier(table.tableName) ===
        normalizeDatabaseIdentifier(tableState.tableName),
  );
}

function findPhysicalTableSnapshot(
  physicalDrift: PhysicalDriftResult,
  tableName: string,
): PhysicalTableSnapshot | undefined {
  return physicalDrift.tables.find(
    (table) =>
      normalizeDatabaseIdentifier(table.tableName) === normalizeDatabaseIdentifier(tableName),
  )?.physicalTable;
}

export type FieldTypeLabelMap = Record<string, string>;

export interface BuildDisplayNodesOptions {
  fieldTypeLabels?: FieldTypeLabelMap;
}

function lookupFieldTypeLabel(fieldTypeLabels: FieldTypeLabelMap | undefined, fieldType?: string) {
  const normalizedFieldType = sanitizeDisplayText(fieldType);
  if (!fieldTypeLabels || !normalizedFieldType) {
    return undefined;
  }
  return (
    sanitizeDisplayText(fieldTypeLabels[normalizedFieldType]) ??
    sanitizeDisplayText(fieldTypeLabels[normalizedFieldType.toLowerCase()]) ??
    sanitizeDisplayText(fieldTypeLabels[normalizedFieldType.toUpperCase()])
  );
}

function formatSemanticColumnType(
  column: DraftColumnSnapshot | MetadataColumnSnapshot,
  fieldTypeLabels: FieldTypeLabelMap | undefined,
): string {
  const typeLabel =
    lookupFieldTypeLabel(fieldTypeLabels, column.fieldType) ??
    sanitizeDisplayText(column.fieldType);
  if (typeLabel) {
    const displayTypeParts = resolveDisplayTypeParts(column);
    return displayTypeParts.args.length > 0
      ? `${typeLabel}(${displayTypeParts.args.join(',')})`
      : typeLabel;
  }
  return sanitizeDisplayText(formatColumnTypeForDisplay(column)) ?? erText('ui.empty');
}

function buildDisplayColumnType(
  compareResult: DatabaseCompareResult,
  tableName: string,
  columnName: string,
  fieldTypeLabels: FieldTypeLabelMap | undefined,
): string {
  const physicalColumn = findColumn(
    findPhysicalTableSnapshot(compareResult.physicalDrift, tableName)?.columns ?? [],
    columnName,
  );
  const metadataColumn = findColumn(
    compareResult.metadataSnapshot.tables.find(
      (table) =>
        normalizeDatabaseIdentifier(table.tableName) === normalizeDatabaseIdentifier(tableName),
    )?.columns ?? [],
    columnName,
  );
  const draftColumn = findColumn(
    compareResult.draftSnapshot.tables.find(
      (table) =>
        normalizeDatabaseIdentifier(table.tableName) === normalizeDatabaseIdentifier(tableName),
    )?.columns ?? [],
    columnName,
  );

  if (draftColumn) {
    return formatSemanticColumnType(draftColumn, fieldTypeLabels);
  }
  if (metadataColumn) {
    return formatSemanticColumnType(metadataColumn, fieldTypeLabels);
  }
  return physicalColumn
    ? (sanitizeDisplayText(formatColumnTypeForDisplay(physicalColumn)) ?? erText('ui.empty'))
    : erText('ui.empty');
}

function buildDisplayColumnName(
  compareResult: DatabaseCompareResult,
  tableName: string,
  columnName: string,
): string | undefined {
  const draftColumn = findColumn(
    compareResult.draftSnapshot.tables.find(
      (table) =>
        normalizeDatabaseIdentifier(table.tableName) === normalizeDatabaseIdentifier(tableName),
    )?.columns ?? [],
    columnName,
  );
  const metadataColumn = findColumn(
    compareResult.metadataSnapshot.tables.find(
      (table) =>
        normalizeDatabaseIdentifier(table.tableName) === normalizeDatabaseIdentifier(tableName),
    )?.columns ?? [],
    columnName,
  );
  return (
    sanitizeDisplayText(draftColumn?.propertyName) ??
    sanitizeDisplayText(metadataColumn?.propertyName)
  );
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
      compareKind: 'synced',
      statusOrigin: 'both',
      structureStatus: 'unverified',
      draftMetadataStatus: 'unknown',
      physicalDriftStatus: 'unknown',
      columns: node.data.columns.map((column) =>
        toDisplayColumn(column, {
          schemaStatus: 'synced',
          displayStatus: 'synced',
          compareKind: 'synced',
          syncState: column.syncState,
        }),
      ),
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
  remoteSnapshot: MetadataDatabaseSnapshot | undefined,
) {
  if (!remoteSnapshot || hasDatabaseResourceBinding(document)) {
    return false;
  }
  return remoteSnapshot.id === getCurrentMockRemoteSnapshotId(document);
}

export function createMockRemoteSnapshot(document: DatabaseERDocument): MetadataDatabaseSnapshot {
  const mockBaseline = document.mockResourceKey
    ? rehydrateMockDatabaseDocument(document)
    : undefined;
  if (
    mockBaseline?.mockResourceKey === 'production-mysql' &&
    mockBaseline.nodes.length === 0 &&
    mockBaseline.edges.length === 0 &&
    mockBaseline.groups.length === 0
  ) {
    return {
      id: getCurrentMockRemoteSnapshotId(document),
      name: `${document.name}-remote`,
      ...(document.databaseType ? { databaseType: document.databaseType } : {}),
      tables: [],
    };
  }

  const remoteTables: MetadataTableSnapshot[] = document.nodes.map((node) =>
    buildMockRemoteTable(node),
  );

  return {
    id: getCurrentMockRemoteSnapshotId(document),
    name: `${document.name}-remote`,
    ...(document.databaseType ? { databaseType: document.databaseType } : {}),
    tables: remoteTables.map(cloneSchemaTable),
  };
}

function buildDraftMetadataCompareTables(
  draftSnapshot: DraftDatabaseSnapshot,
  metadataSnapshot: MetadataDatabaseSnapshot,
  localNodeByName: Map<string, TableNode>,
  deleteIntentActions: DeleteIntentAction[],
  physicalDrift: PhysicalDriftResult,
): TableCompareState[] {
  const draftByName = new Map(
    draftSnapshot.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const metadataByName = new Map(
    metadataSnapshot.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const seenTableNames = new Set<string>();
  const orderedTableNames = [
    ...draftSnapshot.tables.map((table) => normalizeDatabaseIdentifier(table.tableName)),
    ...metadataSnapshot.tables.map((table) => normalizeDatabaseIdentifier(table.tableName)),
  ].filter((tableName) => {
    if (seenTableNames.has(tableName)) {
      return false;
    }
    seenTableNames.add(tableName);
    return true;
  });

  const tables = orderedTableNames.map((tableName) => {
    const table = compareTable(
      draftByName.get(tableName),
      metadataByName.get(tableName),
      localNodeByName.get(tableName)?.id,
      deleteIntentActions,
      resolveComparisonDatabaseType(metadataSnapshot.databaseType, draftSnapshot.databaseType),
      physicalDrift.tables.find(
        (entry) => normalizeDatabaseIdentifier(entry.tableName) === tableName,
      )?.physicalTable,
      draftSnapshot.source === 'document'
        ? 'incomplete'
        : draftSnapshot.tableReadStatus?.[tableName],
      metadataSnapshot.tableReadStatus?.[tableName] ??
        (metadataByName.has(tableName) ? undefined : metadataSnapshot.readStatus),
    );
    return table;
  });

  return tables;
}

function mergeTableStructureFacts(
  document: DatabaseERDocument,
  draft: DraftDatabaseSnapshot,
  metadata: MetadataDatabaseSnapshot,
  physicalDrift: PhysicalDriftResult,
  comparisons: TableCompareState[],
): TableCompareState[] {
  const draftByName = new Map(
    draft.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const metadataByName = new Map(
    metadata.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const physicalByName = new Map(
    physicalDrift.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const comparedByName = new Map(
    comparisons.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const nodeByName = new Map(
    document.nodes.map((node) => [normalizeDatabaseIdentifier(node.data.tableName), node]),
  );
  const names = new Set([...comparedByName.keys(), ...physicalByName.keys(), ...nodeByName.keys()]);
  const unavailable = document.resources?.some((resource) => resource.available === false);
  return [...names].map((name) => {
    const original = comparedByName.get(name);
    const real = physicalByName.get(name);
    const actualDraft = draft.source === 'document' ? undefined : draftByName.get(name);
    const meta = metadataByName.get(name);
    const base: TableCompareState = original ?? {
      tableName: name,
      status: real?.physicalTable ? 'physical_only' : 'synced',
      source: real?.physicalTable ? 'physical' : 'both',
      columns: (real?.physicalTable?.columns ?? []).map((column) => ({
        tableName: name,
        columnName: column.name,
        status: 'physical_only' as const,
        source: 'physical' as const,
        localColumn: column,
        displayStatus: 'out_of_sync' as const,
        compareKind: 'physical_only' as const,
      })),
      displayStatus: real?.physicalTable ? 'out_of_sync' : 'synced',
      compareKind: real?.physicalTable ? 'physical_only' : 'synced',
      ...(nodeByName.get(name) ? { localNodeId: nodeByName.get(name)!.id } : {}),
    };
    return {
      ...base,
      ...assessTableStructure({
        draft: actualDraft,
        metadata: meta,
        physical: real,
        comparison: original,
        draftReadStatus: draft.source === 'document' ? 'incomplete' : draft.readStatus,
        metadataReadStatus: metadata.readStatus,
        draftTableReadStatus: draft.tableReadStatus?.[name],
        metadataTableReadStatus: metadata.tableReadStatus?.[name],
        physicalDrift,
      }),
      ...(unavailable
        ? {
            structureStatus: 'unverified' as const,
            draftMetadataStatus: 'unknown' as const,
            physicalDriftStatus: 'unknown' as const,
            pendingRebuild: false,
          }
        : {}),
    };
  });
}

export function computePhysicalDrift(
  metadataSnapshot: MetadataDatabaseSnapshot,
  physicalSnapshot: {
    tables: PhysicalTableSnapshot[];
    databaseType?: DatabaseType;
    readStatus?: SchemaReadStatus;
    tableReadStatus?: Record<string, SchemaReadStatus>;
  },
): PhysicalDriftResult {
  const databaseType = resolveComparisonDatabaseType(
    physicalSnapshot.databaseType,
    metadataSnapshot.databaseType,
  );
  const metadataByName = new Map(
    metadataSnapshot.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const physicalByName = new Map(
    physicalSnapshot.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const matchedPhysical = new Set<string>();
  const tables: PhysicalDriftResult['tables'] = [];

  for (const metadataTable of metadataSnapshot.tables) {
    const lookupKey = normalizeDatabaseIdentifier(metadataTable.tableName);
    const physicalTable = physicalByName.get(lookupKey);
    const physicalTableReadStatus = physicalSnapshot.tableReadStatus?.[lookupKey];
    if (
      metadataSnapshot.tableReadStatus?.[lookupKey] === 'incomplete' ||
      physicalTableReadStatus === 'incomplete' ||
      metadataTable.readStatus === 'incomplete' ||
      physicalTable?.readStatus === 'incomplete' ||
      (!physicalTable && (physicalTableReadStatus ?? physicalSnapshot.readStatus) === 'incomplete')
    ) {
      if (physicalTable) matchedPhysical.add(normalizeDatabaseIdentifier(physicalTable.tableName));
      tables.push({
        tableName: metadataTable.tableName,
        status: 'unknown',
        metadataTable,
        ...(physicalTable ? { physicalTable } : {}),
        columns: [],
        columnDriftCount: 0,
      });
      continue;
    }
    if (physicalTable) {
      matchedPhysical.add(normalizeDatabaseIdentifier(physicalTable.tableName));
      if (isMetadataOnlyPhysicalPlaceholder(physicalTable)) {
        tables.push({
          tableName: metadataTable.tableName,
          status: 'metadata_missing_in_physical',
          metadataTable,
          physicalTable,
          columns: metadataTable.columns.map((column) => ({
            columnName: column.name,
            status: 'metadata_missing_in_physical' as const,
            metadataColumn: column,
          })),
          columnDriftCount: metadataTable.columns.length,
        });
        continue;
      }

      const seenColumns = new Set<string>();
      const orderedColumnNames = [
        ...metadataTable.columns.map((column) => normalizeDatabaseIdentifier(column.name)),
        ...physicalTable.columns.map((column) => normalizeDatabaseIdentifier(column.name)),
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
            status: areMetadataAndPhysicalColumnsEquivalent(
              metadataColumn,
              physicalColumn,
              databaseType,
            )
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
      const tableTypeDifferent = Boolean(
        metadataTable.tableType &&
        physicalTable.tableType &&
        normalizeDatabaseIdentifier(metadataTable.tableType) !==
          normalizeDatabaseIdentifier(physicalTable.tableType),
      );
      tables.push({
        tableName: metadataTable.tableName,
        status: columnDriftCount > 0 || tableTypeDifferent ? 'different' : 'matched',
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
    const lookupKey = normalizeDatabaseIdentifier(physicalTable.tableName);
    if (matchedPhysical.has(lookupKey) || metadataByName.has(lookupKey)) {
      continue;
    }
    tables.push({
      tableName: physicalTable.tableName,
      status:
        physicalSnapshot.tableReadStatus?.[lookupKey] === 'incomplete' ||
        (metadataSnapshot.tableReadStatus?.[lookupKey] ?? metadataSnapshot.readStatus) ===
          'incomplete'
          ? 'unknown'
          : 'physical_only',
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
    source: 'database',
    ...(physicalSnapshot.tableReadStatus
      ? { physicalTableReadStatus: { ...physicalSnapshot.tableReadStatus } }
      : {}),
    ...(metadataSnapshot.tableReadStatus
      ? { metadataTableReadStatus: { ...metadataSnapshot.tableReadStatus } }
      : {}),
    readStatus:
      metadataSnapshot.readStatus === 'incomplete' || physicalSnapshot.readStatus === 'incomplete'
        ? 'incomplete'
        : 'complete',
    physicalReadStatus: physicalSnapshot.readStatus ?? 'complete',
    metadataReadStatus: metadataSnapshot.readStatus ?? 'complete',
    tables,
    matchedCount: tables.filter((table) => table.status === 'matched').length,
    metadataMissingCount: tables.filter((table) => table.status === 'metadata_missing_in_physical')
      .length,
    physicalOnlyCount: tables.filter((table) => table.status === 'physical_only').length,
    driftedTableCount: tables.filter(
      (table) => table.status !== 'matched' && table.status !== 'unknown',
    ).length,
    driftedColumnCount: tables.reduce((sum, table) => sum + table.columnDriftCount, 0),
  };
}

function buildPushPreview(compareTables: TableCompareState[]): string[] {
  const lines: string[] = [];
  for (const table of compareTables) {
    if (table.compareKind === 'physical_missing' || table.compareKind === 'physical_only') {
      continue;
    }
    if (table.compareKind === 'draft_only') {
      lines.push(erText('ui.publishAddTable', { value1: table.tableName }));
      continue;
    }
    if (table.compareKind !== 'different' && table.compareKind !== 'delete_intent') {
      continue;
    }
    for (const key of table.changedFields ?? [])
      lines.push(
        erText('ui.publishChange', {
          value1: table.tableName,
          value2: {
            indexes: erText('ui.indexDefinitions'),
            viewSql: erText('ui.viewSQL'),
            tableType: erText('ui.tableType'),
          }[key],
        }),
      );
    for (const column of table.columns) {
      if (column.compareKind === 'draft_only') {
        lines.push(
          erText('ui.publishAddColumn', { value1: table.tableName, value2: column.columnName }),
        );
      } else if (column.compareKind === 'different') {
        lines.push(
          erText('ui.publishChangeColumn', { value1: table.tableName, value2: column.columnName }),
        );
      } else if (column.compareKind === 'delete_intent') {
        lines.push(
          erText('ui.publishDeleteColumn', { value1: table.tableName, value2: column.columnName }),
        );
      }
    }
  }
  return lines;
}

function buildPullPreview(compareTables: TableCompareState[]): string[] {
  const lines: string[] = [];
  for (const table of compareTables) {
    if (table.compareKind === 'physical_missing') {
      continue;
    }
    if (table.compareKind === 'metadata_only') {
      lines.push(erText('ui.syncRetrieveRemoteTable', { value1: table.tableName }));
      continue;
    }
    if (table.compareKind !== 'different') {
      continue;
    }
    for (const key of table.changedFields ?? [])
      lines.push(
        erText('ui.syncRestore', {
          value1: table.tableName,
          value2: {
            indexes: erText('ui.indexDefinitions'),
            viewSql: erText('ui.viewSQL'),
            tableType: erText('ui.tableType'),
          }[key],
        }),
      );
    for (const column of table.columns) {
      if (column.compareKind === 'metadata_only') {
        lines.push(
          erText('ui.syncRetrieveColumn', { value1: table.tableName, value2: column.columnName }),
        );
      } else if (column.compareKind === 'different') {
        lines.push(
          erText('ui.syncOverwriteColumn', { value1: table.tableName, value2: column.columnName }),
        );
      }
    }
  }
  return lines;
}

function createPhysicalSnapshotFromDraft(draftSnapshot: DraftDatabaseSnapshot): {
  tables: PhysicalTableSnapshot[];
} {
  return {
    tables: draftSnapshot.tables.map((table) => ({
      id: table.id,
      tableName: table.tableName,
      ...(table.tableLabelName ? { tableLabelName: table.tableLabelName } : {}),
      ...(table.tableComment ? { tableComment: table.tableComment } : {}),
      position: { ...table.position },
      columns: table.columns.map((column) => ({
        ...toDraftColumn(column),
      })),
    })),
  };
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
    debugSource?: string;
  },
): DatabaseCompareResult {
  if ((document.resources?.length ?? 0) > 1) {
    const byResource: Record<string, DatabaseCompareResult> = {};
    for (const resource of document.resources!) {
      const resourceId = resource.resourceId;
      const owned = (table: { resourceId?: string }) => table.resourceId === resourceId;
      const databaseType = resolveComparisonDatabaseType(
        mapBackendDatabaseTypeToDatabaseType(resource.databaseType),
        metadataSnapshot.databaseType,
        options?.draftSnapshot?.databaseType,
      );
      const metadata = {
        ...metadataSnapshot,
        id: resourceId,
        readStatus:
          metadataSnapshot.readStatusByResource?.[resourceId] ??
          metadataSnapshot.readStatus ??
          'complete',
        ...(metadataSnapshot.tableReadStatusByResource?.[resourceId]
          ? { tableReadStatus: metadataSnapshot.tableReadStatusByResource[resourceId] }
          : {}),
        ...(databaseType ? { databaseType } : {}),
        tables: metadataSnapshot.tables.filter(owned),
      };
      const partition = {
        ...resourceDocument(document, resource),
        ...(databaseType ? { databaseType } : {}),
      };
      const result = compareDatabaseSchemas(partition, metadata, {
        ...options,
        ...(options?.draftSnapshot
          ? {
              draftSnapshot: {
                ...options.draftSnapshot,
                id: resourceId,
                readStatus:
                  options.draftSnapshot.readStatusByResource?.[resourceId] ??
                  options.draftSnapshot.readStatus ??
                  'complete',
                ...(options.draftSnapshot.tableReadStatusByResource?.[resourceId]
                  ? { tableReadStatus: options.draftSnapshot.tableReadStatusByResource[resourceId] }
                  : {}),
                ...(databaseType ? { databaseType } : {}),
                tables: options.draftSnapshot.tables.filter(owned),
              },
            }
          : {}),
        ...(options?.physicalDrift
          ? {
              physicalDrift: {
                ...options.physicalDrift,
                ...(options.physicalDrift.tableReadStatusByResource?.[resourceId]
                  ? {
                      physicalTableReadStatus:
                        options.physicalDrift.tableReadStatusByResource[resourceId]!.physical,
                      metadataTableReadStatus:
                        options.physicalDrift.tableReadStatusByResource[resourceId]!.metadata,
                    }
                  : {}),
                ...(options.physicalDrift.readStatusByResource?.[resourceId]
                  ? {
                      physicalReadStatus:
                        options.physicalDrift.readStatusByResource[resourceId]!.physical,
                      metadataReadStatus:
                        options.physicalDrift.readStatusByResource[resourceId]!.metadata,
                      readStatus:
                        options.physicalDrift.readStatusByResource[resourceId]!.physical ===
                          'incomplete' ||
                        options.physicalDrift.readStatusByResource[resourceId]!.metadata ===
                          'incomplete'
                          ? ('incomplete' as const)
                          : ('complete' as const),
                    }
                  : {}),
                tables: options.physicalDrift.tables.filter(owned),
              },
            }
          : {}),
        ...(options?.deleteIntentActions
          ? { deleteIntentActions: options.deleteIntentActions.filter(owned) }
          : {}),
      });
      result.tables = result.tables.map((table) => ({ ...table, resourceId }));
      byResource[resourceId] = result;
    }
    const all = Object.values(byResource);
    return {
      byResource,
      scannedAt: options?.scannedAt ?? new Date().toISOString(),
      draftSnapshot: {
        id: document.id,
        name: document.name,
        tables: all.flatMap((r) => r.draftSnapshot.tables),
        readStatus: all.some((r) => r.draftSnapshot.readStatus === 'incomplete')
          ? 'incomplete'
          : 'complete',
        ...(all.some((r) => r.draftSnapshot.source === 'document')
          ? { source: 'document' as const }
          : {}),
      },
      metadataSnapshot,
      physicalDrift:
        options?.physicalDrift ??
        computePhysicalDrift(metadataSnapshot, { tables: [], readStatus: 'incomplete' }),
      tables: all.flatMap((r) => r.tables),
      pullPreview: all.flatMap((r) => r.pullPreview),
      pushPreview: all.flatMap((r) => r.pushPreview),
      deleteIntentActions: all.flatMap((r) => r.deleteIntentActions),
    };
  }
  const deleteIntentActions = (
    options?.deleteIntentActions ??
    (isCurrentMockRemoteSnapshot(document, metadataSnapshot) ? MOCK_DELETE_INTENT_ACTIONS : [])
  ).map((action) => ({ ...action }));
  const resourceDatabaseType =
    document.resources?.length === 1
      ? mapBackendDatabaseTypeToDatabaseType(document.resources[0]!.databaseType)
      : undefined;
  const databaseType = resolveComparisonDatabaseType(
    metadataSnapshot.databaseType,
    options?.draftSnapshot?.databaseType,
    resourceDatabaseType,
    document.databaseType,
  );
  const draftSnapshot = {
    ...(options?.draftSnapshot
      ? cloneDraftDatabaseSnapshot(options.draftSnapshot)
      : createDraftSnapshotFromDocument(document)),
    ...(!options?.draftSnapshot
      ? {
          source: isCurrentMockRemoteSnapshot(document, metadataSnapshot)
            ? ('mock' as const)
            : ('document' as const),
        }
      : {}),
    ...(databaseType ? { databaseType } : {}),
  };
  const nextMetadataSnapshot = {
    ...cloneMetadataDatabaseSnapshot(metadataSnapshot),
    ...(databaseType ? { databaseType } : {}),
  };
  const physicalDrift =
    options?.physicalDrift ??
    (isCurrentMockRemoteSnapshot(document, metadataSnapshot)
      ? {
          ...computePhysicalDrift(
            nextMetadataSnapshot,
            createPhysicalSnapshotFromDraft(draftSnapshot),
          ),
          source: 'mock' as const,
        }
      : {
          ...computePhysicalDrift(nextMetadataSnapshot, {
            tables: [],
            readStatus: 'incomplete',
          }),
          source: 'unverified' as const,
        });
  const localNodeByName = new Map(
    document.nodes.map((node) => [normalizeDatabaseIdentifier(node.data.tableName), node]),
  );
  const draftMetadataTables = mergeTableStructureFacts(
    document,
    draftSnapshot,
    nextMetadataSnapshot,
    physicalDrift,
    buildDraftMetadataCompareTables(
      draftSnapshot,
      nextMetadataSnapshot,
      localNodeByName,
      deleteIntentActions,
      physicalDrift,
    ),
  );

  logDraftMetadataDifferences(document, draftSnapshot, draftMetadataTables, {
    enabled: options?.debugDifferences,
    source: options?.debugSource,
    scannedAt: options?.scannedAt,
  });
  logPhysicalMetadataDifferences(document, draftSnapshot.id, physicalDrift, {
    enabled: options?.debugDifferences,
    source: options?.debugSource,
    scannedAt: options?.scannedAt,
    databaseType,
  });
  const resourceId =
    document.resources?.length === 1 ? document.resources[0]!.resourceId : undefined;
  const tables = resourceId
    ? draftMetadataTables.map((table) => ({ ...table, resourceId }))
    : draftMetadataTables;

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
  options: BuildDisplayNodesOptions = {},
): DisplayTableNode[] {
  const nodes = buildAllDisplayNodes(document, compareResult, options);
  if (!document.docId) return nodes;
  const included = new Set(document.nodes.map((node) => node.id));
  return nodes.filter((node) => included.has(node.id));
}

function buildAllDisplayNodes(
  document: DatabaseERDocument,
  compareResult: DatabaseCompareResult | undefined,
  options: BuildDisplayNodesOptions = {},
): DisplayTableNode[] {
  if (compareResult?.byResource && document.resources) {
    return document.resources.flatMap((resource) =>
      buildDisplayNodes(
        resourceDocument(document, resource),
        compareResult.byResource![resource.resourceId],
        options,
      ).map((node) => ({
        ...node,
        id: node.data.isRemoteProjection ? `${resource.resourceId}:${node.id}` : node.id,
        data: { ...node.data, resourceId: resource.resourceId },
      })),
    );
  }
  if (!compareResult) {
    return document.nodes.map((node) => buildSyncedDisplayNode(node));
  }

  const tableStateMap = new Map(
    compareResult.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const physicalOnlyTableNames = new Set(
    compareResult.physicalDrift.tables
      .filter((table) => table.status === 'physical_only')
      .map((table) => normalizeDatabaseIdentifier(table.tableName)),
  );
  const existingTableNames = new Set(
    document.nodes.map((node) => normalizeDatabaseIdentifier(node.data.tableName)),
  );
  const displayNodes = document.nodes.map((node) => {
    const tableState = tableStateMap.get(normalizeDatabaseIdentifier(node.data.tableName));
    if (!tableState) {
      // Physical-only tables are absent from the draft/metadata comparison, but
      // existing canvas nodes must still reflect the completed physical scan.
      if (physicalOnlyTableNames.has(normalizeDatabaseIdentifier(node.data.tableName))) {
        return {
          ...node,
          data: {
            ...node.data,
            schemaStatus: 'physical_only',
            displayStatus: 'out_of_sync',
            compareKind: 'physical_only',
            structureStatus: 'physical_only',
            draftMetadataStatus: 'unknown',
            statusOrigin: 'physical',
            physicalDriftStatus: 'physical_only',
            columns: node.data.columns.map((column) =>
              toDisplayColumn(column, {
                schemaStatus: 'physical_only',
                displayStatus: 'out_of_sync',
                compareKind: 'physical_only',
                syncState: column.syncState,
              }),
            ),
          },
        } satisfies DisplayTableNode;
      }
      return buildSyncedDisplayNode(node);
    }

    const draftTable = findDraftTableSnapshot(compareResult.draftSnapshot, tableState);
    const metadataTable = findMetadataTableSnapshot(compareResult.metadataSnapshot, tableState);
    const tableLabelName = resolveDisplayLabel(
      node.data.tableName,
      metadataTable?.tableLabelName,
      draftTable?.tableLabelName,
    );
    const tableComment =
      sanitizeDisplayText(metadataTable?.tableComment) ??
      sanitizeDisplayText(draftTable?.tableComment);

    const localColumnMap = new Map(
      node.data.columns.map((column) => [normalizeDatabaseIdentifier(column.name), column]),
    );
    const displayColumns: DisplayColumn[] = [];

    for (const columnState of tableState.columns) {
      const persistedLocalColumn = localColumnMap.get(
        normalizeDatabaseIdentifier(columnState.columnName),
      );
      const localColumn = columnState.localColumn;
      const remoteColumn = columnState.remoteColumn;
      const baseColumn = localColumn ?? remoteColumn ?? persistedLocalColumn;

      if (!baseColumn) {
        continue;
      }

      const columnLabel = resolveDisplayLabel(
        baseColumn.name,
        localColumn?.label,
        remoteColumn?.label,
        persistedLocalColumn?.label,
      );
      const columnComment =
        resolveColumnDisplayComment(localColumn) ??
        resolveColumnDisplayComment(remoteColumn) ??
        resolveColumnDisplayComment(persistedLocalColumn);
      const columnDisplayName = buildDisplayColumnName(
        compareResult,
        tableState.tableName,
        columnState.columnName,
      );

      displayColumns.push(
        toDisplayColumn(
          {
            ...baseColumn,
            type: buildDisplayColumnType(
              compareResult,
              tableState.tableName,
              columnState.columnName,
              options.fieldTypeLabels,
            ),
            ...(columnLabel ? { label: columnLabel } : {}),
            ...(columnComment ? { comment: columnComment } : {}),
          },
          {
            schemaStatus: columnState.status,
            displayStatus: columnState.displayStatus,
            compareKind: columnState.compareKind,
            ...(columnState.changedFields ? { changedFields: columnState.changedFields } : {}),
            ...(columnDisplayName ? { displayName: columnDisplayName } : {}),
            ...(persistedLocalColumn?.syncState
              ? { syncState: persistedLocalColumn.syncState }
              : {}),
            ...(persistedLocalColumn || (localColumn && columnState.source !== 'physical')
              ? {}
              : { isProjected: true }),
          },
        ),
      );
    }

    return {
      ...node,
      data: {
        ...node.data,
        ...(tableLabelName ? { tableLabelName } : {}),
        ...(tableComment ? { tableComment } : {}),
        schemaStatus: tableState.status,
        structureStatus: tableState.structureStatus ?? 'unverified',
        draftMetadataStatus: tableState.draftMetadataStatus ?? 'unknown',
        pendingRebuild: tableState.pendingRebuild ?? false,
        displayStatus: tableState.displayStatus,
        compareKind: tableState.compareKind,
        statusOrigin: tableState.source,
        ...(tableState.publishStatus ? { publishStatus: tableState.publishStatus } : {}),
        ...(tableState.hasDraftTable ? { hasDraftTable: true } : {}),
        ...(tableState.physicalDriftStatus
          ? { physicalDriftStatus: tableState.physicalDriftStatus }
          : {}),
        columns:
          displayColumns.length > 0
            ? displayColumns
            : node.data.columns.map((column) =>
                toDisplayColumn(column, {
                  schemaStatus: 'synced',
                  displayStatus: 'synced',
                  compareKind: 'synced',
                  syncState: column.syncState,
                }),
              ),
      },
    };
  });

  const projectionNodes: DisplayTableNode[] = [];
  for (const table of compareResult.tables) {
    if (existingTableNames.has(normalizeDatabaseIdentifier(table.tableName))) {
      continue;
    }
    // Reverse-engineering candidates do not become design members through a read.
    if (
      table.structureStatus === 'physical_only' ||
      table.structureStatus === 'reference_missing'
    ) {
      continue;
    }

    const physicalDriftTable = compareResult.physicalDrift.tables.find(
      (item) =>
        normalizeDatabaseIdentifier(item.tableName) ===
        normalizeDatabaseIdentifier(table.tableName),
    );
    const metadataTable = compareResult.metadataSnapshot.tables.find(
      (item) =>
        normalizeDatabaseIdentifier(item.tableName) ===
        normalizeDatabaseIdentifier(table.tableName),
    );
    if (!metadataTable && !table.hasDraftTable) continue;
    const physicalTable = physicalDriftTable?.physicalTable;
    const projectionSource: 'metadata' | 'physical' =
      table.status === 'physical_only' && physicalTable ? 'physical' : 'metadata';
    const sourceTable = projectionSource === 'physical' ? physicalTable : metadataTable;
    if (!sourceTable) {
      continue;
    }

    const tableLabelName = resolveDisplayLabel(
      sourceTable.tableName,
      'tableLabelName' in sourceTable ? sourceTable.tableLabelName : undefined,
    );
    const tableComment = sanitizeDisplayText(
      'tableComment' in sourceTable ? sourceTable.tableComment : undefined,
    );
    const displayColumns = table.columns
      .map((columnState) => {
        const baseColumn = columnState.localColumn ?? columnState.remoteColumn;
        if (!baseColumn) {
          return undefined;
        }
        const columnDisplayName = buildDisplayColumnName(
          compareResult,
          table.tableName,
          columnState.columnName,
        );
        return toDisplayColumn(
          {
            ...baseColumn,
            type: buildDisplayColumnType(
              compareResult,
              table.tableName,
              columnState.columnName,
              options.fieldTypeLabels,
            ),
          },
          {
            schemaStatus: columnState.status,
            displayStatus: columnState.displayStatus,
            compareKind: columnState.compareKind,
            ...(columnState.changedFields ? { changedFields: columnState.changedFields } : {}),
            ...(columnDisplayName ? { displayName: columnDisplayName } : {}),
            isProjected: true,
          },
        );
      })
      .filter((column): column is DisplayColumn => Boolean(column));
    const fallbackColumns = sourceTable.columns.map((column) => {
      const columnDisplayName = buildDisplayColumnName(compareResult, table.tableName, column.name);
      return toDisplayColumn(
        {
          ...column,
          type: buildDisplayColumnType(
            compareResult,
            table.tableName,
            column.name,
            options.fieldTypeLabels,
          ),
        },
        {
          schemaStatus: table.status,
          displayStatus: table.displayStatus,
          compareKind: table.compareKind,
          ...(columnDisplayName ? { displayName: columnDisplayName } : {}),
          isProjected: true,
        },
      );
    });

    projectionNodes.push({
      id: getRemoteProjectionNodeId(table.tableName),
      type: 'table',
      position: { ...sourceTable.position },
      data: {
        tableName: normalizeDatabaseIdentifier(sourceTable.tableName),
        ...(tableLabelName ? { tableLabelName } : {}),
        ...(tableComment ? { tableComment } : {}),
        columns: displayColumns.length > 0 ? displayColumns : fallbackColumns,
        ...('groupIds' in sourceTable && sourceTable.groupIds
          ? { groupIds: sourceTable.groupIds }
          : {}),
        schemaStatus: table.status,
        structureStatus: table.structureStatus ?? 'unverified',
        draftMetadataStatus: table.draftMetadataStatus ?? 'unknown',
        pendingRebuild: table.pendingRebuild ?? false,
        displayStatus: table.displayStatus,
        compareKind: table.compareKind,
        statusOrigin: table.source,
        isRemoteProjection: true,
        projectionSource,
        ...(table.physicalDriftStatus ? { physicalDriftStatus: table.physicalDriftStatus } : {}),
        ...(table.publishStatus ? { publishStatus: table.publishStatus } : {}),
        ...(table.hasDraftTable ? { hasDraftTable: true } : {}),
        isReadonly: true,
      },
    });
  }

  return [...displayNodes, ...projectionNodes];
}

export function applyPullToDocument(
  document: DatabaseERDocument,
  compareResult: DatabaseCompareResult,
): DatabaseERDocument {
  const compareTableMap = new Map(
    compareResult.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );
  const remoteMap = new Map(
    compareResult.metadataSnapshot.tables.map((table) => [
      normalizeDatabaseIdentifier(table.tableName),
      table,
    ]),
  );
  const nextNodes = document.nodes.map((node) => {
    const tableState = compareTableMap.get(normalizeDatabaseIdentifier(node.data.tableName));
    if (
      tableState?.compareKind === 'physical_missing' ||
      tableState?.compareKind === 'delete_intent'
    ) {
      return node;
    }

    const remoteTable = remoteMap.get(normalizeDatabaseIdentifier(node.data.tableName));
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
      const compareKind = tableState?.columns.find(
        (item) => item.columnName === column.name,
      )?.compareKind;
      if (compareKind === 'different') {
        return {
          ...clonePersistedColumn(remoteColumn),
          ...(column.syncState ? { syncState: column.syncState } : {}),
        };
      }
      return clonePersistedColumn(column);
    });

    for (const remoteColumn of remoteColumns) {
      if (!findColumn(nextColumns, remoteColumn.name)) {
        nextColumns.push({
          ...clonePersistedColumn(remoteColumn),
        });
      }
    }

    return {
      ...node,
      data: {
        ...node.data,
        ...toTablePropertyValues(remoteTable),
        columns: nextColumns,
      },
    };
  });

  const existingNames = new Set(
    nextNodes.map((node) => normalizeDatabaseIdentifier(node.data.tableName)),
  );
  for (const tableState of compareResult.tables) {
    if (tableState.compareKind !== 'metadata_only') {
      continue;
    }
    const remoteTable = remoteMap.get(normalizeDatabaseIdentifier(tableState.tableName));
    if (!remoteTable || existingNames.has(normalizeDatabaseIdentifier(remoteTable.tableName))) {
      continue;
    }
    nextNodes.push({
      id: remoteTable.id,
      type: 'table',
      position: { ...remoteTable.position },
      data: {
        tableName: remoteTable.tableName,
        ...(remoteTable.groupIds ? { groupIds: remoteTable.groupIds } : {}),
        columns: remoteTable.columns.map(clonePersistedColumn),
      },
    });
    existingNames.add(normalizeDatabaseIdentifier(remoteTable.tableName));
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
    nextSnapshot.tables.map((table) => [normalizeDatabaseIdentifier(table.tableName), table]),
  );

  for (const tableState of compareResult.tables) {
    if (
      tableState.compareKind === 'metadata_only' ||
      tableState.compareKind === 'physical_missing'
    ) {
      continue;
    }
    if (tableState.compareKind === 'delete_intent' && !findTable(document, tableState.tableName)) {
      const tableIndex = nextSnapshot.tables.findIndex(
        (table) =>
          normalizeDatabaseIdentifier(table.tableName) ===
          normalizeDatabaseIdentifier(tableState.tableName),
      );
      if (tableIndex >= 0) {
        nextSnapshot.tables.splice(tableIndex, 1);
        nextTableMap.delete(normalizeDatabaseIdentifier(tableState.tableName));
      }
      continue;
    }

    const localNode = findTable(document, tableState.tableName);
    if (!localNode) {
      continue;
    }

    const existingTable = nextTableMap.get(normalizeDatabaseIdentifier(tableState.tableName));
    if (!existingTable) {
      const localTable = toMetadataTable(localNode);
      nextSnapshot.tables.push(localTable);
      nextTableMap.set(normalizeDatabaseIdentifier(localTable.tableName), localTable);
      continue;
    }

    Object.assign(existingTable, toTablePropertyValues(toMetadataTable(localNode)));

    for (const columnState of tableState.columns) {
      if (
        columnState.compareKind === 'metadata_only' ||
        columnState.compareKind === 'physical_missing'
      ) {
        continue;
      }
      if (columnState.compareKind === 'delete_intent') {
        const columnIndex = existingTable.columns.findIndex(
          (column) =>
            normalizeDatabaseIdentifier(column.name) ===
            normalizeDatabaseIdentifier(columnState.columnName),
        );
        if (columnIndex >= 0) {
          existingTable.columns.splice(columnIndex, 1);
        }
        continue;
      }
      const localColumn =
        columnState.localColumn ?? findColumn(localNode.data.columns, columnState.columnName);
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
