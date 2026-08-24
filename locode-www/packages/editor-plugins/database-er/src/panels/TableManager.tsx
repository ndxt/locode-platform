import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Empty } from 'antd';
import {
  CircleAlert,
  CircleCheck,
  CircleMinus,
  Columns3,
  Database,
  Download,
  FileCode2,
  LayoutGrid,
  LoaderCircle,
  Play,
  Plus,
  Save,
  Settings2,
  TableProperties,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  DataGrid,
  renderTextEditor,
  type CellMouseArgs,
  type CellMouseEvent,
  type Column,
  type DataGridHandle,
  type RenderEditCellProps,
} from 'react-data-grid';
import type { MetadataColumnBehaviorPersistenceFields } from '@shenbi/schema';
import {
  canSyncMetadata,
  isMetadataReadonlyCompareKind,
  isReadonlyColumnCompareKind,
  isSinglePaneCompareKind,
} from '../compare-kind';
import type { FieldTypeLabelMap } from '../compare';
import type {
  ColumnDef,
  DatabaseTableDataReadResult,
  DisplayColumn,
  DisplayTableNode,
  StructureColumnKey,
  TableNode,
} from '../types';
import { MetadataColumnConfigDialog } from './MetadataColumnConfigDialog';
import 'react-data-grid/lib/styles.css';
import '../styles/er.css';

export interface TableManagerProps {
  documentNode: TableNode | null;
  displayNode: DisplayTableNode;
  readOnly?: boolean;
  tableDataMode?: 'mock' | 'remote';
  tableDataResult?: DatabaseTableDataReadResult | null;
  tableDataLoading?: boolean | undefined;
  tableDataError?: string | undefined;
  hasRemoteTableDataSource?: boolean | undefined;
  showMetadataSyncAction?: boolean | undefined;
  isSyncingMetadata?: boolean | undefined;
  initialHeight?: number | undefined;
  onHeightChange?: ((height: number) => void) | undefined;
  onClose: () => void;
  onUpdateColumns: (nodeId: string, columns: ColumnDef[]) => void;
  onUpdateTableName: (nodeId: string, name: string) => void;
  fieldTypeLabels?: FieldTypeLabelMap | undefined;
  onSaveColumns?: ((nodeId: string, columns: ColumnDef[]) => void | Promise<void>) | undefined;
  canSaveColumns?: boolean | undefined;
  saveDisabledReason?: string | undefined;
  onPublishTable?: (() => void | Promise<void>) | undefined;
  canPublishTable?: boolean | undefined;
  isPublishingTable?: boolean | undefined;
  publishDisabledReason?: string | undefined;
  onRefreshTableData?: (() => void) | undefined;
  onTableDataPageChange?: ((pageNo: number, pageSize: number) => void) | undefined;
  onTableDataTabActiveChange?: ((active: boolean) => void) | undefined;
  onSyncMetadata?: (() => void) | undefined;
  metadataColumns?: readonly ColumnDef[] | undefined;
  onConfigureMetadataColumn?:
    | ((
        column: ColumnDef,
        values: MetadataColumnBehaviorPersistenceFields,
      ) => void | Promise<void>)
    | undefined;
}

function clampDrawerHeight(nextHeight: number) {
  const maxHeight = Math.max(420, window.innerHeight - 120);
  return Math.min(Math.max(320, nextHeight), maxHeight);
}

export function resolveTableManagerHeight(initialHeight?: number) {
  return clampDrawerHeight(initialHeight ?? Math.round(window.innerHeight * 0.52));
}

function isReadonlyColumn(column: DisplayColumn, hasPersistentSource: boolean, readOnly?: boolean) {
  const editStatus =
    '__editStatus' in column ? (column as { __editStatus?: string }).__editStatus : undefined;
  return (
    readOnly ||
    !hasPersistentSource ||
    column.isProjected ||
    editStatus === 'deleted' ||
    isReadonlyColumnCompareKind(column.compareKind)
  );
}

function renderReadonlyCell(text: string | undefined, extraClassName?: string, title?: string) {
  return (
    <span
      className={`er-table-drawer__cell-text${extraClassName ? ` ${extraClassName}` : ''}`}
      title={title}
    >
      {text ?? ''}
    </span>
  );
}

function normalizeDisplayText(value?: string | null) {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function formatTableDataCellValue(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function shouldVirtualizeDataGrid() {
  return !globalThis.navigator?.userAgent?.toLowerCase().includes('jsdom');
}

function renderColumnLayoutControl(hasChanges: boolean) {
  return (
    <button
      type="button"
      className={`er-table-drawer__column-layout-button${
        hasChanges ? ' er-table-drawer__column-layout-button--changed' : ''
      }`}
      title={hasChanges ? '列设置已调整' : '列设置'}
      aria-label={hasChanges ? '列设置已调整' : '列设置'}
      aria-pressed={hasChanges}
      onMouseDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <Columns3 size={14} strokeWidth={2} />
    </button>
  );
}

function renderStatusIcon(status: DisplayTableNode['data']['displayStatus']) {
  switch (status) {
    case 'synced':
      return <CircleCheck size={13} strokeWidth={2.4} />;
    case 'different':
      return <CircleAlert size={13} strokeWidth={2.2} />;
    case 'deleted_intent':
    case 'out_of_sync':
      return <CircleMinus size={13} strokeWidth={2.15} />;
    default:
      return <LayoutGrid size={12} strokeWidth={2.1} />;
  }
}

function renderDrawerTabLabel(label: string, icon: React.ReactNode) {
  return (
    <span className="er-table-drawer__tab-label" title={label}>
      <span className="er-table-drawer__tab-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="er-table-drawer__tab-text">{label}</span>
    </span>
  );
}

type TableDataRow = Record<string, unknown> & {
  __rowKey?: string;
  id?: number;
};

type EditableDisplayColumn = DisplayColumn & {
  __editId: string;
  __editStatus: 'clean' | 'added' | 'modified' | 'deleted';
  __dirtyCells: Partial<Record<StructureColumnKey, true>>;
};

const DEFAULT_FIELD_TYPE_OPTIONS = [
  'string',
  'long',
  'integer',
  'double',
  'datetime',
  'date',
  'boolean',
  'text',
];

const FIELD_TYPE_ALIASES = new Map<string, string>([
  ['STRING', 'VARCHAR'],
  ['VARCHAR2', 'VARCHAR'],
  ['NVARCHAR2', 'NVARCHAR'],
  ['CHARACTER VARYING', 'VARCHAR'],
  ['CHARACTER', 'CHAR'],
  ['INTEGER', 'INT'],
  ['INT4', 'INT'],
  ['LONG', 'BIGINT'],
  ['INT8', 'BIGINT'],
  ['BOOL', 'BOOLEAN'],
  ['DOUBLE PRECISION', 'DOUBLE'],
  ['CLOB', 'TEXT'],
]);

const STRING_LENGTH_FIELD_TYPES = new Set([
  'VARCHAR',
  'NVARCHAR',
  'CHAR',
  'NCHAR',
  'BINARY',
  'VARBINARY',
]);

const NUMERIC_SCALE_FIELD_TYPES = new Set([
  'DECIMAL',
  'NUMERIC',
  'NUMBER',
  'MONEY',
  'FLOAT',
  'DOUBLE',
  'REAL',
]);
const STRING_DEFAULT_FIELD_TYPES = new Set([
  ...STRING_LENGTH_FIELD_TYPES,
  'TEXT',
  'TINYTEXT',
  'MEDIUMTEXT',
  'LONGTEXT',
  'CLOB',
  'NCLOB',
]);
const SAFE_SQL_DEFAULT_EXPRESSIONS = new Set([
  'NULL',
  'CURRENT_DATE',
  'CURRENT_TIME',
  'CURRENT_TIMESTAMP',
  'LOCALTIME',
  'LOCALTIMESTAMP',
  'CURRENT_USER',
  'SESSION_USER',
  'SYSTEM_USER',
]);
const SQL_DEFAULT_FUNCTION_PATTERN = /^[a-z_][a-z0-9_]*(?:\s*\([^)]*\))$/i;
const SQL_DEFAULT_NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const READONLY_STRUCTURE_CELL_CLASS = 'er-table-drawer__rdg-cell--readonly';
const CHANGED_STRUCTURE_CELL_CLASS = 'er-table-drawer__rdg-cell--changed';
const DEFAULT_VALUE_WARNING_CELL_CLASS = 'er-table-drawer__rdg-cell--default-warning';
const DEFAULT_VALUE_WARNING_TEXT_CLASS = 'er-table-drawer__cell-text--default-warning';
const DEFAULT_VALUE_WARNING_TITLE = "字符串默认值按 SQL 表达式发布；普通文本请写成 'abc'。";
const STRUCTURE_NAME_COLUMN_INDEX = 1;
const STRUCTURE_EDIT_KEYS: StructureColumnKey[] = [
  'name',
  'label',
  'fieldType',
  'length',
  'scale',
  'isPrimaryKey',
  'notNull',
  'autoIncrement',
  'defaultValue',
  'comment',
];
const STRUCTURE_EDIT_KEY_SET = new Set<string>(STRUCTURE_EDIT_KEYS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickNumberFromRecord(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return undefined;
}

function parseColumnTypeParts(value?: string | null): {
  baseType?: string;
  length?: number;
  scale?: number;
} {
  const text = normalizeDisplayText(value);
  if (!text) {
    return {};
  }
  const match = text.match(/^\s*([^(\s]+)\s*(?:\(([^)]*)\))?/);
  if (!match) {
    return { baseType: text };
  }

  const args = (match[2] ?? '')
    .split(',')
    .map((item) => Number(item.trim()))
    .filter((item) => Number.isFinite(item));
  const baseType = normalizeDisplayText(match[1]);
  return {
    ...(baseType ? { baseType } : {}),
    ...(args[0] !== undefined ? { length: args[0] } : {}),
    ...(args[1] !== undefined ? { scale: args[1] } : {}),
  };
}

function normalizeEditableNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const parsed = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(parsed) || parsed < 0) {
    return undefined;
  }
  return Math.trunc(parsed);
}

function resolveColumnFieldType(column: ColumnDef): string {
  const parsedType = parseColumnTypeParts(column.type);
  return normalizeDisplayText(column.fieldType) ?? parsedType.baseType ?? 'string';
}

function normalizeSizingFieldType(row: Pick<ColumnDef, 'fieldType' | 'type'>): string {
  const rawType =
    normalizeDisplayText(row.fieldType) ?? parseColumnTypeParts(row.type).baseType ?? row.type;
  const normalizedType = rawType.trim().toUpperCase();
  return FIELD_TYPE_ALIASES.get(normalizedType) ?? normalizedType;
}

function getColumnSizingCapability(row: Pick<ColumnDef, 'fieldType' | 'type'>) {
  const fieldType = normalizeSizingFieldType(row);
  return {
    length: STRING_LENGTH_FIELD_TYPES.has(fieldType),
    scale: NUMERIC_SCALE_FIELD_TYPES.has(fieldType),
  };
}

function isColumnLengthEditable(row: ColumnDef) {
  return getColumnSizingCapability(row).length;
}

function isColumnScaleEditable(row: ColumnDef) {
  return getColumnSizingCapability(row).scale;
}

function isStringDefaultField(row: Pick<ColumnDef, 'fieldType' | 'type'>) {
  return STRING_DEFAULT_FIELD_TYPES.has(normalizeSizingFieldType(row));
}

function isQuotedSqlStringLiteral(value: string) {
  return /^(?:[nNeE])?'(?:''|[^'])*'$/.test(value.trim());
}

function hasLikelyUnquotedStringDefault(
  row: Pick<ColumnDef, 'defaultValue' | 'fieldType' | 'type'>,
) {
  const text = normalizeDisplayText(row.defaultValue);
  if (!text || !isStringDefaultField(row) || isQuotedSqlStringLiteral(text)) {
    return false;
  }
  const normalizedText = text.trim();
  const upperText = normalizedText.toUpperCase();
  if (
    SAFE_SQL_DEFAULT_EXPRESSIONS.has(upperText) ||
    SQL_DEFAULT_NUMBER_PATTERN.test(normalizedText) ||
    SQL_DEFAULT_FUNCTION_PATTERN.test(normalizedText)
  ) {
    return false;
  }
  return !/[\s()[\]{}+\-*/%.,:;<>!=|&]/.test(normalizedText);
}

function getReadonlyStructureCellClass(readOnly: boolean) {
  return readOnly ? READONLY_STRUCTURE_CELL_CLASS : undefined;
}

function getStructureCellClass(
  row: EditableDisplayColumn,
  columnKey: StructureColumnKey,
  readOnly: boolean,
) {
  return [
    getReadonlyStructureCellClass(readOnly),
    row.__dirtyCells[columnKey] || row.changedFields?.includes(columnKey)
      ? CHANGED_STRUCTURE_CELL_CLASS
      : undefined,
  ]
    .filter(Boolean)
    .join(' ');
}

function isStructureColumnNameEditable(
  row: DisplayColumn,
  hasPersistentSource: boolean,
  readOnly?: boolean,
) {
  const editStatus =
    '__editStatus' in row ? (row as { __editStatus?: string }).__editStatus : undefined;
  return editStatus === 'added' && !isReadonlyColumn(row, hasPersistentSource, readOnly);
}

function pruneUnavailableSizing(row: EditableDisplayColumn): EditableDisplayColumn {
  const sizing = getColumnSizingCapability(row);
  const nextRow = { ...row };
  if (!sizing.length) {
    delete nextRow.length;
  }
  if (!sizing.scale) {
    delete nextRow.scale;
  }
  return nextRow;
}

function normalizeEditableColumn(column: DisplayColumn, index: number): EditableDisplayColumn {
  const raw = isRecord(column.raw) ? column.raw : undefined;
  const parsedType = parseColumnTypeParts(column.type);
  const rawLength = raw
    ? pickNumberFromRecord(raw, ['maxLength', 'length', 'columnLength', 'column_length'])
    : undefined;
  const rawScale = raw ? pickNumberFromRecord(raw, ['scale']) : undefined;
  const fieldType = resolveColumnFieldType(column);

  return {
    ...column,
    __editId: `${column.name || 'column'}-${index}-${column.displayStatus}`,
    __editStatus: 'clean',
    __dirtyCells: {},
    type: fieldType,
    fieldType,
    ...(column.length !== undefined || rawLength !== undefined || parsedType.length !== undefined
      ? { length: column.length ?? rawLength ?? parsedType.length }
      : {}),
    ...(column.scale !== undefined || rawScale !== undefined || parsedType.scale !== undefined
      ? { scale: column.scale ?? rawScale ?? parsedType.scale }
      : {}),
  };
}

function serializeEditableColumns(columns: readonly EditableDisplayColumn[]) {
  return JSON.stringify(
    columns.map((column) => ({
      name: column.name,
      label: column.label ?? '',
      type: column.fieldType ?? column.type,
      length: column.length ?? null,
      scale: column.scale ?? null,
      isPrimaryKey: Boolean(column.isPrimaryKey),
      notNull: Boolean(column.notNull),
      autoIncrement: Boolean(column.autoIncrement),
      defaultValue: column.defaultValue ?? '',
      comment: column.comment ?? '',
    })),
  );
}

function readComparableColumnValue(column: EditableDisplayColumn, key: StructureColumnKey) {
  switch (key) {
    case 'name':
      return normalizeDisplayText(column.name) ?? '';
    case 'label':
      return normalizeDisplayText(column.label) ?? '';
    case 'fieldType':
      return normalizeDisplayText(column.fieldType) ?? normalizeDisplayText(column.type) ?? '';
    case 'length':
      return column.length ?? null;
    case 'scale':
      return column.scale ?? null;
    case 'isPrimaryKey':
      return Boolean(column.isPrimaryKey);
    case 'isForeignKey':
      return Boolean(column.isForeignKey);
    case 'notNull':
      return Boolean(column.notNull);
    case 'autoIncrement':
      return Boolean(column.autoIncrement);
    case 'defaultValue':
      return column.defaultValue ?? '';
    case 'comment':
      return column.comment ?? '';
    default:
      return undefined;
  }
}

function collectDirtyCells(
  row: EditableDisplayColumn,
  baseline: EditableDisplayColumn | undefined,
): Partial<Record<StructureColumnKey, true>> {
  if (!baseline) {
    return {};
  }
  const dirtyCells: Partial<Record<StructureColumnKey, true>> = {};
  STRUCTURE_EDIT_KEYS.forEach((key) => {
    if (readComparableColumnValue(row, key) !== readComparableColumnValue(baseline, key)) {
      dirtyCells[key] = true;
    }
  });
  return dirtyCells;
}

function applyRowEditState(
  row: EditableDisplayColumn,
  baseline: EditableDisplayColumn | undefined,
): EditableDisplayColumn {
  if (!baseline) {
    return {
      ...row,
      __editStatus: 'added',
      __dirtyCells: Object.keys(row.__dirtyCells).length > 0 ? row.__dirtyCells : { name: true },
      schemaStatus: 'different',
      displayStatus: 'local_only',
      compareKind: 'draft_only',
    };
  }
  if (row.__editStatus === 'deleted') {
    return {
      ...row,
      __dirtyCells: {},
      schemaStatus: 'different',
      displayStatus: 'deleted_intent',
      compareKind: 'delete_intent',
    };
  }
  const dirtyCells = collectDirtyCells(row, baseline);
  return {
    ...row,
    __dirtyCells: dirtyCells,
    __editStatus: Object.keys(dirtyCells).length > 0 ? 'modified' : 'clean',
  };
}

function cloneEditableRow(row: EditableDisplayColumn): EditableDisplayColumn {
  return {
    ...row,
    __dirtyCells: { ...row.__dirtyCells },
    ...(row.changedFields ? { changedFields: [...row.changedFields] } : {}),
  };
}

function markRowSaved(row: EditableDisplayColumn): EditableDisplayColumn {
  const nextRow: EditableDisplayColumn = {
    ...row,
    __editStatus: 'clean',
    __dirtyCells: {},
  };
  if (row.__editStatus === 'modified') {
    const changedFields = new Set<StructureColumnKey>(row.changedFields ?? []);
    (Object.keys(row.__dirtyCells) as StructureColumnKey[]).forEach((key) => {
      changedFields.add(key);
    });
    if (changedFields.size > 0) {
      nextRow.changedFields = [...changedFields];
    }
  }
  return nextRow;
}

function toPersistedColumns(columns: readonly EditableDisplayColumn[]): ColumnDef[] {
  return columns
    .filter((column) => column.__editStatus !== 'deleted')
    .map((column, index) => {
      const fieldType = normalizeDisplayText(column.fieldType) ?? resolveColumnFieldType(column);
      const label = normalizeDisplayText(column.label);
      const nextColumn: ColumnDef = {
        name: normalizeDisplayText(column.name) ?? `new_column_${index + 1}`,
        type: fieldType,
        fieldType,
        isPrimaryKey: Boolean(column.isPrimaryKey),
        notNull: Boolean(column.notNull),
        autoIncrement: Boolean(column.autoIncrement),
      };
      if (label) nextColumn.label = label;
      if (column.isForeignKey !== undefined) nextColumn.isForeignKey = column.isForeignKey;
      if (column.length !== undefined) nextColumn.length = column.length;
      if (column.scale !== undefined) nextColumn.scale = column.scale;
      if (column.propertyName !== undefined) nextColumn.propertyName = column.propertyName;
      if (column.syncState !== undefined) nextColumn.syncState = column.syncState;
      if (column.defaultValue !== undefined) nextColumn.defaultValue = column.defaultValue;
      if (column.comment !== undefined) nextColumn.comment = column.comment;
      if (column.raw !== undefined) nextColumn.raw = column.raw;
      return nextColumn;
    });
}

function getFieldTypeLabel(fieldTypeLabels: FieldTypeLabelMap | undefined, value?: string) {
  const fieldType = normalizeDisplayText(value);
  if (!fieldType) {
    return undefined;
  }
  return (
    normalizeDisplayText(fieldTypeLabels?.[fieldType]) ??
    normalizeDisplayText(fieldTypeLabels?.[fieldType.toLowerCase()]) ??
    normalizeDisplayText(fieldTypeLabels?.[fieldType.toUpperCase()])
  );
}

function buildFieldTypeOptions(
  fieldTypeLabels: FieldTypeLabelMap | undefined,
  rows: readonly EditableDisplayColumn[],
) {
  const options = new Map<string, string>();
  const addOption = (value: string | undefined, label?: string) => {
    const normalizedValue = normalizeDisplayText(value);
    if (!normalizedValue || options.has(normalizedValue)) {
      return;
    }
    options.set(normalizedValue, normalizeDisplayText(label) ?? normalizedValue);
  };

  DEFAULT_FIELD_TYPE_OPTIONS.forEach((value) =>
    addOption(value, getFieldTypeLabel(fieldTypeLabels, value)),
  );
  Object.entries(fieldTypeLabels ?? {}).forEach(([value, label]) => addOption(value, label));
  rows.forEach((row) =>
    addOption(row.fieldType ?? row.type, getFieldTypeLabel(fieldTypeLabels, row.fieldType)),
  );

  return [...options.entries()].map(([value, label]) => ({ value, label }));
}

function renderDefaultReadonlyCell(row: Pick<ColumnDef, 'defaultValue' | 'fieldType' | 'type'>) {
  const text = formatTableDataCellValue(row.defaultValue);
  const hasWarning = hasLikelyUnquotedStringDefault(row);
  return renderReadonlyCell(
    text || 'NULL',
    [
      text ? undefined : 'er-table-drawer__cell-text--muted',
      hasWarning ? DEFAULT_VALUE_WARNING_TEXT_CLASS : undefined,
    ]
      .filter(Boolean)
      .join(' '),
    hasWarning ? DEFAULT_VALUE_WARNING_TITLE : undefined,
  );
}

function renderSizingReadonlyCell(value: number | undefined, enabled: boolean) {
  const text = value === undefined || (!enabled && value === 0) ? '' : String(value);
  return renderReadonlyCell(text, enabled ? undefined : 'er-table-drawer__cell-text--disabled');
}

function isIntegerField(row: ColumnDef) {
  const fieldType = (row.fieldType ?? parseColumnTypeParts(row.type).baseType ?? row.type)
    .trim()
    .toLowerCase();
  return ['int', 'integer', 'long', 'bigint'].includes(fieldType);
}

function ColumnTypeEditor({
  row,
  onRowChange,
  onClose,
  options,
}: RenderEditCellProps<EditableDisplayColumn> & {
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <select
      autoFocus
      className="er-table-drawer__rdg-select"
      value={row.fieldType ?? row.type}
      onChange={(event) => {
        onRowChange({ ...row, type: event.target.value, fieldType: event.target.value }, true);
        onClose(true);
      }}
      onBlur={() => onClose(true)}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function TableManager({
  documentNode,
  displayNode,
  readOnly,
  tableDataMode = 'mock',
  tableDataResult,
  tableDataLoading,
  tableDataError,
  hasRemoteTableDataSource,
  showMetadataSyncAction,
  isSyncingMetadata,
  initialHeight,
  onHeightChange,
  onClose,
  onUpdateColumns,
  onUpdateTableName: _onUpdateTableName,
  fieldTypeLabels,
  onSaveColumns,
  canSaveColumns = true,
  saveDisabledReason,
  onPublishTable,
  canPublishTable = false,
  isPublishingTable = false,
  publishDisabledReason,
  onTableDataPageChange,
  onTableDataTabActiveChange,
  onSyncMetadata,
  metadataColumns,
  onConfigureMetadataColumn,
}: TableManagerProps) {
  const [activeTab, setActiveTab] = useState('structure');
  const [sqlQuery, setSqlQuery] = useState(
    `SELECT * FROM ${displayNode.data.tableName} LIMIT 100;`,
  );
  const [drawerHeight, setDrawerHeight] = useState(() => resolveTableManagerHeight(initialHeight));
  const [draftRows, setDraftRows] = useState<EditableDisplayColumn[]>([]);
  const [savedRows, setSavedRows] = useState<EditableDisplayColumn[]>([]);
  const [selectedStructureRowId, setSelectedStructureRowId] = useState<string | null>(null);
  const [pendingNameEditRowId, setPendingNameEditRowId] = useState<string | null>(null);
  const [structureGridResetKey, setStructureGridResetKey] = useState(0);
  const [structureSaveError, setStructureSaveError] = useState<string | undefined>();
  const [isSavingColumns, setIsSavingColumns] = useState(false);
  const [dataSelectedRows, setDataSelectedRows] = useState<Set<number>>(() => new Set());
  const [metadataConfigColumn, setMetadataConfigColumn] = useState<ColumnDef | null>(null);
  const resizeStateRef = useRef<{ startY: number; startHeight: number } | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const remoteLoadRequestRef = useRef<number | null>(null);
  const structureGridRef = useRef<DataGridHandle | null>(null);
  const structureGridShellRef = useRef<HTMLDivElement | null>(null);
  const dataGridShellRef = useRef<HTMLDivElement | null>(null);
  const dataSelectionAnchorRef = useRef<number | null>(null);

  const displayColumns = displayNode.data.columns;
  const hasPersistentSource = Boolean(documentNode);
  const tableLabelName = normalizeDisplayText(displayNode.data.tableLabelName);
  const compareKind = displayNode.data.compareKind;
  const singlePaneMode = isSinglePaneCompareKind(compareKind);
  const canSyncMetadataAction =
    Boolean(showMetadataSyncAction) &&
    canSyncMetadata(compareKind, displayNode.data.physicalDriftStatus) &&
    Boolean(onSyncMetadata);
  const effectiveReadOnly = Boolean(readOnly) || isMetadataReadonlyCompareKind(compareKind);
  const canEditStructure = hasPersistentSource && !effectiveReadOnly;
  const useRemoteTableData = tableDataMode === 'remote';
  const canShowRemoteDataTab = useRemoteTableData ? Boolean(hasRemoteTableDataSource) : true;
  const hasDataColumnLayoutChanges = false;
  const sourceStructureRows = useMemo(
    () =>
      hasPersistentSource ? displayColumns.filter((column) => !column.isProjected) : displayColumns,
    [displayColumns, hasPersistentSource],
  );
  const structureRowsSignature = useMemo(
    () => serializeEditableColumns(sourceStructureRows.map(normalizeEditableColumn)),
    [sourceStructureRows],
  );
  const savedRowsById = useMemo(
    () => new Map(savedRows.map((row) => [row.__editId, row])),
    [savedRows],
  );
  const selectedStructureRow = useMemo(
    () => draftRows.find((row) => row.__editId === selectedStructureRowId),
    [draftRows, selectedStructureRowId],
  );
  const hasStructureChanges = useMemo(
    () => draftRows.some((row) => row.__editStatus !== 'clean'),
    [draftRows],
  );
  const selectedRowHasChanges = Boolean(
    selectedStructureRow && selectedStructureRow.__editStatus !== 'clean',
  );
  const fieldTypeOptions = useMemo(
    () => buildFieldTypeOptions(fieldTypeLabels, draftRows),
    [draftRows, fieldTypeLabels],
  );
  const metadataColumnsByName = useMemo(
    () =>
      new Map(
        (metadataColumns ?? []).map((column) => [column.name.trim().toUpperCase(), column] as const),
      ),
    [metadataColumns],
  );
  const canSaveStructure =
    canEditStructure &&
    canSaveColumns &&
    hasStructureChanges &&
    !isSavingColumns &&
    Boolean(onSaveColumns ?? onUpdateColumns);
  const canPublishStructure =
    canEditStructure &&
    canPublishTable &&
    !hasStructureChanges &&
    !isSavingColumns &&
    !isPublishingTable &&
    Boolean(onPublishTable);
  const publishButtonTitle = canPublishStructure
    ? '发布表结构到真实库'
    : hasStructureChanges
      ? '请先保存草稿改动'
      : publishDisabledReason || '当前表结构草稿没有待发布变更。';

  useEffect(() => {
    if (activeTab === 'data' && !canShowRemoteDataTab) {
      setActiveTab('structure');
    }
  }, [activeTab, canShowRemoteDataTab]);

  useEffect(() => {
    onTableDataTabActiveChange?.(activeTab === 'data' && canShowRemoteDataTab);
  }, [activeTab, canShowRemoteDataTab, onTableDataTabActiveChange]);

  useEffect(() => {
    const nextRows = sourceStructureRows.map(normalizeEditableColumn);
    setDraftRows(nextRows);
    setSavedRows(nextRows);
    setStructureSaveError(undefined);
    setSelectedStructureRowId((current) =>
      current && nextRows.some((row) => row.__editId === current) ? current : null,
    );
    setPendingNameEditRowId(null);
  }, [displayNode.id, sourceStructureRows, structureRowsSignature]);

  useEffect(() => {
    setSqlQuery(`SELECT * FROM ${displayNode.data.tableName} LIMIT 100;`);
  }, [displayNode.data.tableName]);

  useEffect(() => {
    dataSelectionAnchorRef.current = null;
    setDataSelectedRows(new Set());
  }, [displayNode.id]);

  const clearStructureGridSelection = useCallback(() => {
    const activeElement = document.activeElement;
    const gridShell = structureGridShellRef.current;
    if (activeElement instanceof HTMLElement && gridShell?.contains(activeElement)) {
      activeElement.blur();
    }
    setSelectedStructureRowId(null);
    setPendingNameEditRowId(null);
    setStructureGridResetKey((current) => current + 1);
  }, []);

  useEffect(() => {
    if (!pendingNameEditRowId) {
      return;
    }

    const rowIdx = draftRows.findIndex((row) => row.__editId === pendingNameEditRowId);
    if (rowIdx < 0) {
      return;
    }

    const position = { rowIdx, idx: STRUCTURE_NAME_COLUMN_INDEX };
    structureGridRef.current?.scrollToCell(position);
    structureGridRef.current?.selectCell(position, {
      enableEditor: true,
      shouldFocusCell: true,
    });
    setPendingNameEditRowId(null);
  }, [draftRows, pendingNameEditRowId]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      const gridShell = structureGridShellRef.current;
      if (!gridShell || !(target instanceof Node) || gridShell.contains(target)) {
        return;
      }
      if (
        target instanceof Element &&
        target.closest('.er-table-drawer__footer-actions') !== null
      ) {
        return;
      }
      clearStructureGridSelection();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [clearStructureGridSelection]);

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      if (!resizeStateRef.current) {
        return;
      }
      const delta = resizeStateRef.current.startY - event.clientY;
      setDrawerHeight(clampDrawerHeight(resizeStateRef.current.startHeight + delta));
    };

    const handlePointerUp = () => {
      resizeStateRef.current = null;
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  useLayoutEffect(() => {
    const element = drawerRef.current;
    if (!element || !onHeightChange) {
      return undefined;
    }

    const reportHeight = () => {
      const measuredHeight = element.getBoundingClientRect().height;
      onHeightChange(measuredHeight > 0 ? measuredHeight : drawerHeight);
    };

    reportHeight();
    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(reportHeight);
    observer.observe(element);
    return () => observer.disconnect();
  }, [drawerHeight, onHeightChange]);

  const handleResizeStart = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    resizeStateRef.current = { startY: event.clientY, startHeight: drawerHeight };
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'ns-resize';
  };

  const handleUpdateColumn = (rowId: string, changes: Partial<ColumnDef>) => {
    if (!canEditStructure) {
      return;
    }

    setDraftRows((current) =>
      current.map((row) => {
        if (row.__editId !== rowId || isReadonlyColumn(row, true, effectiveReadOnly)) {
          return row;
        }
        const nextRow = applyRowEditState({ ...row, ...changes }, savedRowsById.get(row.__editId));
        return nextRow;
      }),
    );
    setStructureSaveError(undefined);
  };

  const handleRemoveColumn = (rowId: string | null) => {
    if (!canEditStructure || !rowId) {
      return;
    }
    setDraftRows((current) => {
      const row = current.find((item) => item.__editId === rowId);
      const baseline = row ? savedRowsById.get(row.__editId) : undefined;
      if (!row) {
        return current;
      }
      if (row.__editStatus === 'added' && !baseline) {
        setSelectedStructureRowId(null);
        return current.filter((item) => item.__editId !== rowId);
      }
      return current.map((item) =>
        item.__editId === rowId
          ? {
              ...item,
              __editStatus: 'deleted',
              __dirtyCells: {},
              schemaStatus: 'different',
              displayStatus: 'deleted_intent',
              compareKind: 'delete_intent',
            }
          : item,
      );
    });
    setPendingNameEditRowId(null);
    setStructureSaveError(undefined);
  };

  const handleAddColumn = () => {
    if (!canEditStructure) {
      return;
    }
    setDraftRows((current) => {
      const existingNames = new Set(current.map((row) => row.name.trim().toLowerCase()));
      let nextName = 'new_column';
      let suffix = 2;
      while (existingNames.has(nextName.toLowerCase())) {
        nextName = `new_column_${suffix}`;
        suffix += 1;
      }

      const nextRow: EditableDisplayColumn = {
        __editId: `new_column-${Date.now()}`,
        name: nextName,
        type: 'string',
        fieldType: 'string',
        length: 100,
        isPrimaryKey: false,
        notNull: false,
        autoIncrement: false,
        schemaStatus: 'different',
        displayStatus: 'local_only',
        compareKind: 'draft_only',
        __editStatus: 'added',
        __dirtyCells: { name: true },
      };
      setSelectedStructureRowId(nextRow.__editId);
      setPendingNameEditRowId(nextRow.__editId);
      return [...current, nextRow];
    });
    setStructureSaveError(undefined);
  };

  const handleUndoColumns = () => {
    const rowId = selectedStructureRowId;
    if (!rowId) {
      return;
    }
    setDraftRows((current) => {
      const row = current.find((item) => item.__editId === rowId);
      const baseline = savedRowsById.get(rowId);
      if (!row) {
        return current;
      }
      if (row.__editStatus === 'added' && !baseline) {
        setSelectedStructureRowId(null);
        return current.filter((item) => item.__editId !== rowId);
      }
      if (!baseline) {
        return current;
      }
      return current.map((item) => (item.__editId === rowId ? cloneEditableRow(baseline) : item));
    });
    setPendingNameEditRowId(null);
    setStructureSaveError(undefined);
  };

  const handleSaveColumns = async () => {
    if (!documentNode || !canSaveStructure) {
      return;
    }
    setIsSavingColumns(true);
    setStructureSaveError(undefined);
    try {
      const nextColumns = toPersistedColumns(draftRows);
      await Promise.resolve((onSaveColumns ?? onUpdateColumns)(documentNode.id, nextColumns));
      const nextRows = draftRows.map(markRowSaved);
      setDraftRows(nextRows);
      setSavedRows(nextRows);
    } catch (error) {
      setStructureSaveError(error instanceof Error ? error.message : '保存表结构失败');
    } finally {
      setIsSavingColumns(false);
    }
  };

  const handlePublishColumns = async () => {
    if (!canPublishStructure || !onPublishTable) {
      return;
    }
    setStructureSaveError(undefined);
    try {
      await Promise.resolve(onPublishTable());
    } catch (error) {
      setStructureSaveError(error instanceof Error ? error.message : '发布表结构失败');
    }
  };

  const handleDataIndexCellClick = useCallback(
    (rowIndex: number, rowCount: number, event: CellMouseEvent) => {
      event.preventDefault();
      event.preventGridDefault();

      const boundedRowIndex = Math.min(Math.max(rowIndex, 0), Math.max(rowCount - 1, 0));
      const isRangeSelect = event.shiftKey && dataSelectionAnchorRef.current != null;
      const isToggleSelect = event.ctrlKey || event.metaKey;

      setDataSelectedRows((current) => {
        const next = isRangeSelect && isToggleSelect ? new Set(current) : new Set<number>();

        if (isRangeSelect && dataSelectionAnchorRef.current != null) {
          const start = Math.min(dataSelectionAnchorRef.current, boundedRowIndex);
          const end = Math.max(dataSelectionAnchorRef.current, boundedRowIndex);
          for (let index = start; index <= end; index += 1) {
            next.add(index);
          }
          return next;
        }

        if (isToggleSelect) {
          for (const selectedIndex of current) {
            next.add(selectedIndex);
          }
          if (next.has(boundedRowIndex)) {
            next.delete(boundedRowIndex);
          } else {
            next.add(boundedRowIndex);
          }
        } else {
          next.add(boundedRowIndex);
        }

        dataSelectionAnchorRef.current = boundedRowIndex;
        return next;
      });
    },
    [],
  );

  const mockDataRows: TableDataRow[] = [
    { id: 1, name: 'Alice', role: 'Admin' },
    { id: 2, name: 'Bob', role: 'Editor' },
  ];
  const remoteDataRows = useMemo<TableDataRow[]>(
    () =>
      (tableDataResult?.rows ?? []).map((row, index) => ({
        __rowKey: `${displayNode.data.tableName}-${index}`,
        ...row,
      })),
    [displayNode.data.tableName, tableDataResult?.rows],
  );

  useEffect(() => {
    setDataSelectedRows((current) => {
      const next = new Set([...current].filter((rowIndex) => rowIndex < remoteDataRows.length));
      return next.size === current.size ? current : next;
    });
  }, [remoteDataRows.length]);

  const ddlColumns = useMemo(
    () =>
      draftRows.length > 0
        ? toPersistedColumns(draftRows)
        : (documentNode?.data.columns ?? displayColumns),
    [displayColumns, documentNode?.data.columns, draftRows],
  );
  const remotePageNo = tableDataResult?.pageNo ?? 1;
  const remotePageSize = tableDataResult?.pageSize ?? 20;
  const remoteTotal = tableDataResult?.total;
  const remoteHasMore =
    useRemoteTableData &&
    Boolean(onTableDataPageChange) &&
    (typeof remoteTotal === 'number'
      ? remoteDataRows.length < remoteTotal
      : remoteDataRows.length >= remotePageSize);

  useEffect(() => {
    if (!tableDataLoading) {
      remoteLoadRequestRef.current = null;
    }
  }, [remotePageNo, tableDataLoading, tableDataError]);

  const loadNextRemotePage = useCallback(() => {
    if (!useRemoteTableData || tableDataLoading || !remoteHasMore || !onTableDataPageChange) {
      return;
    }

    const nextPageNo = remotePageNo + 1;
    if (remoteLoadRequestRef.current === nextPageNo) {
      return;
    }
    remoteLoadRequestRef.current = nextPageNo;
    onTableDataPageChange(nextPageNo, remotePageSize);
  }, [
    onTableDataPageChange,
    remoteHasMore,
    remotePageNo,
    remotePageSize,
    tableDataLoading,
    useRemoteTableData,
  ]);

  useEffect(() => {
    if (!useRemoteTableData || tableDataLoading || !remoteHasMore) {
      return;
    }

    const gridElement = dataGridShellRef.current?.querySelector('[role="grid"]');
    if (!(gridElement instanceof HTMLElement)) {
      return;
    }

    if (gridElement.scrollHeight <= gridElement.clientHeight + 2) {
      loadNextRemotePage();
    }
  }, [
    loadNextRemotePage,
    remoteDataRows.length,
    remoteHasMore,
    tableDataLoading,
    useRemoteTableData,
  ]);

  const generateDDL = () => {
    let ddl = `CREATE TABLE ${displayNode.data.tableName} (\n`;
    ddlColumns.forEach((column, index) => {
      ddl += `  ${column.name} ${column.type}`;
      if (column.notNull || column.isPrimaryKey) {
        ddl += ' NOT NULL';
      }
      if (column.autoIncrement) {
        ddl += ' AUTO_INCREMENT';
      }
      if (column.defaultValue) {
        ddl += ` DEFAULT '${column.defaultValue}'`;
      }
      if (column.comment) {
        ddl += ` COMMENT '${column.comment}'`;
      }
      if (column.isPrimaryKey) {
        ddl += ' PRIMARY KEY';
      }
      if (index < ddlColumns.length - 1) {
        ddl += ',\n';
      }
    });
    ddl += '\n);';
    return ddl;
  };

  const structureGridColumns = useMemo<readonly Column<EditableDisplayColumn>[]>(
    () => [
      {
        key: '__rowIndex',
        name: '',
        width: 42,
        minWidth: 42,
        frozen: true,
        resizable: false,
        headerCellClass: 'er-table-drawer__rdg-index-header',
        cellClass: 'er-table-drawer__rdg-index-cell er-table-drawer__rdg-index-cell--selectable',
        renderCell: ({ rowIdx }) => rowIdx + 1,
      },
      {
        key: 'name',
        name: '名称',
        width: 220,
        minWidth: 140,
        resizable: true,
        cellClass: (row) =>
          getStructureCellClass(
            row,
            'name',
            !isStructureColumnNameEditable(row, hasPersistentSource, effectiveReadOnly),
          ),
        editable: (row) =>
          isStructureColumnNameEditable(row, hasPersistentSource, effectiveReadOnly),
        renderEditCell: renderTextEditor,
        renderCell: ({ row }) => renderReadonlyCell(row.name),
      },
      {
        key: 'label',
        name: '中文名',
        width: 180,
        minWidth: 120,
        resizable: true,
        cellClass: (row) =>
          getStructureCellClass(
            row,
            'label',
            isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
          ),
        editable: (row) => !isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
        renderEditCell: renderTextEditor,
        renderCell: ({ row }) => renderReadonlyCell(normalizeDisplayText(row.label)),
      },
      {
        key: 'fieldType',
        name: '类型',
        width: 140,
        minWidth: 120,
        resizable: true,
        cellClass: (row) =>
          getStructureCellClass(
            row,
            'fieldType',
            isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
          ),
        editable: (row) => !isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
        renderEditCell: (props) => <ColumnTypeEditor {...props} options={fieldTypeOptions} />,
        renderCell: ({ row }) =>
          renderReadonlyCell(getFieldTypeLabel(fieldTypeLabels, row.fieldType) ?? row.fieldType),
      },
      {
        key: 'length',
        name: '长度',
        width: 82,
        minWidth: 72,
        resizable: true,
        cellClass: (row) =>
          getStructureCellClass(
            row,
            'length',
            isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly) ||
              !isColumnLengthEditable(row),
          ),
        editable: (row) =>
          !isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly) &&
          isColumnLengthEditable(row),
        renderEditCell: renderTextEditor,
        renderCell: ({ row }) => renderSizingReadonlyCell(row.length, isColumnLengthEditable(row)),
      },
      {
        key: 'scale',
        name: '精度',
        width: 82,
        minWidth: 72,
        resizable: true,
        cellClass: (row) =>
          getStructureCellClass(
            row,
            'scale',
            isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly) ||
              !isColumnScaleEditable(row),
          ),
        editable: (row) =>
          !isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly) &&
          isColumnScaleEditable(row),
        renderEditCell: renderTextEditor,
        renderCell: ({ row }) => renderSizingReadonlyCell(row.scale, isColumnScaleEditable(row)),
      },
      {
        key: 'isPrimaryKey',
        name: '主键',
        width: 60,
        cellClass: (row) =>
          getStructureCellClass(
            row,
            'isPrimaryKey',
            isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
          ),
        renderCell: ({ row }) => (
          <span className="er-table-drawer__rdg-checkbox-cell">
            <input
              type="checkbox"
              checked={Boolean(row.isPrimaryKey)}
              disabled={isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly)}
              onChange={(event) =>
                handleUpdateColumn(row.__editId, { isPrimaryKey: event.target.checked })
              }
            />
          </span>
        ),
      },
      {
        key: 'notNull',
        name: '非空',
        width: 60,
        cellClass: (row) =>
          getStructureCellClass(
            row,
            'notNull',
            isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
          ),
        renderCell: ({ row }) => (
          <span className="er-table-drawer__rdg-checkbox-cell">
            <input
              type="checkbox"
              checked={Boolean(row.notNull)}
              disabled={isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly)}
              onChange={(event) =>
                handleUpdateColumn(row.__editId, { notNull: event.target.checked })
              }
            />
          </span>
        ),
      },
      {
        key: 'autoIncrement',
        name: '自增',
        width: 60,
        cellClass: (row) =>
          getStructureCellClass(
            row,
            'autoIncrement',
            isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly) ||
              !row.isPrimaryKey ||
              !isIntegerField(row),
          ),
        renderCell: ({ row }) => (
          <span className="er-table-drawer__rdg-checkbox-cell">
            <input
              type="checkbox"
              checked={Boolean(row.autoIncrement)}
              disabled={
                isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly) ||
                !row.isPrimaryKey ||
                !isIntegerField(row)
              }
              onChange={(event) =>
                handleUpdateColumn(row.__editId, { autoIncrement: event.target.checked })
              }
            />
          </span>
        ),
      },
      {
        key: 'defaultValue',
        name: '默认值',
        width: 120,
        minWidth: 100,
        resizable: true,
        cellClass: (row) =>
          [
            getStructureCellClass(
              row,
              'defaultValue',
              isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
            ),
            hasLikelyUnquotedStringDefault(row) ? DEFAULT_VALUE_WARNING_CELL_CLASS : undefined,
          ]
            .filter(Boolean)
            .join(' '),
        editable: (row) => !isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
        renderEditCell: renderTextEditor,
        renderCell: ({ row }) => renderDefaultReadonlyCell(row),
      },
      {
        key: 'comment',
        name: '备注',
        width: 180,
        minWidth: 140,
        resizable: true,
        cellClass: (row) =>
          getStructureCellClass(
            row,
            'comment',
            isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
          ),
        editable: (row) => !isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
        renderEditCell: renderTextEditor,
        renderCell: ({ row }) => renderReadonlyCell(row.comment),
      },
      {
        key: '__metadataConfig',
        name: '配置',
        width: 72,
        minWidth: 72,
        resizable: false,
        renderCell: ({ row }) => {
          const metadataColumn = metadataColumnsByName.get(row.name.trim().toUpperCase());
          const enabled = Boolean(metadataColumn && onConfigureMetadataColumn);
          return (
            <span className="er-table-drawer__rdg-checkbox-cell">
              <Button
                type="text"
                size="small"
                aria-label={`配置字段 ${row.name}`}
                title={enabled ? '配置生成规则与引用数据' : '该字段尚未纳入元数据，暂不可配置'}
                icon={<Settings2 size={14} />}
                disabled={!enabled}
                onMouseDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  if (metadataColumn) setMetadataConfigColumn(metadataColumn);
                }}
              />
            </span>
          );
        },
      },
    ],
    [
      canEditStructure,
      effectiveReadOnly,
      fieldTypeLabels,
      fieldTypeOptions,
      hasPersistentSource,
      metadataColumnsByName,
      onConfigureMetadataColumn,
      savedRowsById,
    ],
  );

  const handleStructureRowsChange = (
    rows: EditableDisplayColumn[],
    data: { indexes: number[]; column: { key: string } },
  ) => {
    const columnKey = data.column.key;
    if (!STRUCTURE_EDIT_KEY_SET.has(columnKey)) {
      return;
    }
    const structureColumnKey = columnKey as StructureColumnKey;
    const changedIndexes = new Set(data.indexes);
    setDraftRows((current) =>
      current.map((currentRow, rowIndex) => {
        if (!changedIndexes.has(rowIndex)) {
          return currentRow;
        }
        const nextRow = rows[rowIndex];
        if (!nextRow || isReadonlyColumn(currentRow, true, effectiveReadOnly)) {
          return currentRow;
        }
        if (
          columnKey === 'name' &&
          !isStructureColumnNameEditable(currentRow, hasPersistentSource, effectiveReadOnly)
        ) {
          return currentRow;
        }
        if (columnKey === 'fieldType') {
          const fieldType = normalizeDisplayText(nextRow.fieldType) ?? 'string';
          return applyRowEditState(
            pruneUnavailableSizing({ ...currentRow, fieldType, type: fieldType }),
            savedRowsById.get(currentRow.__editId),
          );
        }
        if (columnKey === 'length' || columnKey === 'scale') {
          if (
            (columnKey === 'length' && !isColumnLengthEditable(currentRow)) ||
            (columnKey === 'scale' && !isColumnScaleEditable(currentRow))
          ) {
            return currentRow;
          }
          return applyRowEditState(
            {
              ...currentRow,
              [columnKey]: normalizeEditableNumber(nextRow[columnKey]),
            },
            savedRowsById.get(currentRow.__editId),
          );
        }
        return applyRowEditState(
          {
            ...currentRow,
            [structureColumnKey]: nextRow[columnKey as keyof EditableDisplayColumn],
          },
          savedRowsById.get(currentRow.__editId),
        );
      }),
    );
    setStructureSaveError(undefined);
  };

  const dataGridColumns = useMemo<readonly Column<TableDataRow>[]>(
    () =>
      useRemoteTableData
        ? [
            {
              key: '__rowIndex',
              name: '',
              width: 42,
              minWidth: 42,
              frozen: true,
              resizable: false,
              headerCellClass: 'er-table-drawer__rdg-index-header',
              cellClass:
                'er-table-drawer__rdg-index-cell er-table-drawer__rdg-index-cell--selectable',
              renderHeaderCell: () => renderColumnLayoutControl(hasDataColumnLayoutChanges),
              renderCell: ({ rowIdx }) => rowIdx + 1,
            },
            ...Array.from(
              new Set(
                remoteDataRows.flatMap((row) =>
                  Object.keys(row).filter((key) => key !== '__rowKey'),
                ),
              ),
            ).map(
              (columnKey): Column<TableDataRow> => ({
                key: columnKey,
                name: columnKey,
                width: Math.max(180, Math.min(360, columnKey.length * 18 + 120)),
                minWidth: 160,
                resizable: true,
                renderCell: ({ row }) =>
                  renderReadonlyCell(formatTableDataCellValue(row[columnKey])),
              }),
            ),
          ]
        : [
            {
              key: '__rowIndex',
              name: '',
              width: 42,
              minWidth: 42,
              frozen: true,
              resizable: false,
              headerCellClass: 'er-table-drawer__rdg-index-header',
              cellClass:
                'er-table-drawer__rdg-index-cell er-table-drawer__rdg-index-cell--selectable',
              renderHeaderCell: () => renderColumnLayoutControl(hasDataColumnLayoutChanges),
              renderCell: ({ rowIdx }) => rowIdx + 1,
            },
            {
              key: 'id',
              name: 'ID',
              width: 120,
              resizable: true,
              renderCell: ({ row }) => renderReadonlyCell(formatTableDataCellValue(row.id)),
            },
            {
              key: 'name',
              name: '名称',
              width: 180,
              resizable: true,
              renderCell: ({ row }) => renderReadonlyCell(formatTableDataCellValue(row.name)),
            },
            {
              key: 'role',
              name: '角色',
              width: 160,
              resizable: true,
              renderCell: ({ row }) => renderReadonlyCell(formatTableDataCellValue(row.role)),
            },
          ],
    [hasDataColumnLayoutChanges, remoteDataRows, useRemoteTableData],
  );

  const handleEditableCellClick = (
    args: CellMouseArgs<EditableDisplayColumn>,
    event: CellMouseEvent,
  ) => {
    if (args.column.key === '__rowIndex') {
      event.preventDefault();
      event.preventGridDefault();
      setSelectedStructureRowId(args.row.__editId);
      return;
    }

    const canEdit =
      args.column.renderEditCell != null &&
      (typeof args.column.editable === 'function'
        ? args.column.editable(args.row)
        : args.column.editable !== false);
    if (canEdit) {
      event.preventGridDefault();
      args.selectCell(true);
    }
  };

  const handleStructureGridShellPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    if (target.closest('.rdg-cell') !== null) {
      return;
    }
    clearStructureGridSelection();
  };

  const structurePanel = (
    <div
      className="er-table-drawer__panel er-table-drawer__panel--structure"
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
      }}
    >
      <div
        className="er-table-drawer__grid-shell"
        ref={structureGridShellRef}
        onPointerDown={handleStructureGridShellPointerDown}
      >
        <DataGrid
          key={structureGridResetKey}
          ref={structureGridRef}
          className={[
            'er-table-drawer__rdg rdg-light',
            `er-table-drawer__table--display-${displayNode.data.displayStatus}`,
            `er-table-drawer__table--kind-${displayNode.data.compareKind}`,
          ].join(' ')}
          columns={structureGridColumns}
          rows={draftRows}
          rowKeyGetter={(row) => row.__editId}
          rowHeight={28}
          headerRowHeight={28}
          onCellClick={handleEditableCellClick}
          onRowsChange={handleStructureRowsChange}
          enableVirtualization={draftRows.length > 100}
          defaultColumnOptions={{ resizable: true }}
          rowClass={(row) =>
            [
              'er-table-drawer__row',
              `er-table-drawer__row--display-${row.displayStatus}`,
              `er-table-drawer__row--kind-${row.compareKind}`,
              `er-table-drawer__row--edit-${row.__editStatus}`,
              selectedStructureRowId === row.__editId ? 'er-table-drawer__row--selected' : '',
            ]
              .filter(Boolean)
              .join(' ')
          }
        />
      </div>
      <div className="er-table-drawer__table-footer" aria-label="表结构操作区">
        {canEditStructure ? (
          <>
            <div className="er-table-drawer__footer-actions">
              <button
                type="button"
                className="er-table-drawer__footer-button er-table-drawer__footer-button--add"
                title="新增字段"
                aria-label="新增字段"
                onClick={handleAddColumn}
              >
                <Plus size={14} />
                <span>新增</span>
              </button>
              <button
                type="button"
                className="er-table-drawer__footer-button er-table-drawer__footer-button--danger"
                title={selectedStructureRowId ? '删除选中字段' : '请先点击行号选中字段'}
                aria-label="删除选中字段"
                disabled={
                  !selectedStructureRowId || selectedStructureRow?.__editStatus === 'deleted'
                }
                onClick={() => handleRemoveColumn(selectedStructureRowId)}
              >
                <Trash2 size={14} />
                <span>删除</span>
              </button>
              <button
                type="button"
                className="er-table-drawer__footer-button er-table-drawer__footer-button--undo"
                title={
                  selectedRowHasChanges ? '撤销选中字段未保存改动' : '当前选中字段没有未保存改动'
                }
                aria-label="撤销"
                disabled={!selectedRowHasChanges || isSavingColumns}
                onClick={handleUndoColumns}
              >
                <Undo2 size={14} />
                <span>撤销</span>
              </button>
              <button
                type="button"
                className="er-table-drawer__footer-button er-table-drawer__footer-button--primary"
                title={canSaveStructure ? '保存表结构草稿' : saveDisabledReason || '暂无改动'}
                aria-label="保存"
                disabled={!canSaveStructure}
                onClick={() => {
                  void handleSaveColumns();
                }}
              >
                {isSavingColumns ? (
                  <LoaderCircle size={14} className="er-table-drawer__action-icon--spinning" />
                ) : (
                  <Save size={14} />
                )}
                <span>保存</span>
              </button>
              <button
                type="button"
                className="er-table-drawer__footer-button er-table-drawer__footer-button--publish"
                title={publishButtonTitle}
                aria-label="发布"
                disabled={!canPublishStructure}
                onClick={() => {
                  void handlePublishColumns();
                }}
              >
                {isPublishingTable ? (
                  <LoaderCircle size={14} className="er-table-drawer__action-icon--spinning" />
                ) : (
                  <Upload size={14} />
                )}
                <span>发布</span>
              </button>
            </div>
            {structureSaveError ? (
              <span className="er-table-drawer__footer-error">{structureSaveError}</span>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );

  const handleRemoteGridScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      if (!useRemoteTableData || tableDataLoading || !remoteHasMore) {
        return;
      }

      const element = event.currentTarget;
      const remaining = element.scrollHeight - element.scrollTop - element.clientHeight;
      if (remaining <= 80) {
        loadNextRemotePage();
      }
    },
    [loadNextRemotePage, remoteHasMore, tableDataLoading, useRemoteTableData],
  );

  const renderDataGrid = (rows: TableDataRow[], rowKey: (row: TableDataRow) => React.Key) => (
    <div
      className="er-table-drawer__grid-shell er-table-drawer__grid-shell--data"
      ref={useRemoteTableData ? dataGridShellRef : null}
    >
      {tableDataLoading ? <div className="er-table-drawer__grid-loading">加载中...</div> : null}
      <DataGrid
        className="er-table-drawer__rdg rdg-light er-table-drawer__table--plain"
        columns={dataGridColumns}
        rows={rows}
        rowKeyGetter={rowKey}
        rowHeight={26}
        headerRowHeight={28}
        enableVirtualization={shouldVirtualizeDataGrid()}
        defaultColumnOptions={{ resizable: true }}
        onCellClick={(args, event) => {
          if (args.column.key === '__rowIndex') {
            handleDataIndexCellClick(args.rowIdx, rows.length, event);
          }
        }}
        onScroll={handleRemoteGridScroll}
        rowClass={(_, rowIdx) =>
          dataSelectedRows.has(rowIdx)
            ? 'er-table-drawer__row er-table-drawer__row--selected'
            : 'er-table-drawer__row'
        }
      />
    </div>
  );

  const tableDataFooter = (
    <div className="er-table-drawer__table-footer" aria-label="表数据操作区" />
  );

  const dataPanel = useRemoteTableData ? (
    <div
      className="er-table-drawer__panel er-table-drawer__panel--data"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
      }}
    >
      {tableDataError ? (
        <Alert type="error" showIcon message="读取表数据失败" description={tableDataError} />
      ) : null}

      <div
        className="er-table-drawer__panel er-table-drawer__panel--grid"
        style={{
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        {remoteDataRows.length === 0 && !tableDataLoading && !tableDataError ? (
          <div
            style={{
              height: '100%',
              minHeight: '180px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Empty description="暂无数据" />
          </div>
        ) : (
          renderDataGrid(
            remoteDataRows,
            (row) => row.__rowKey ?? String(remoteDataRows.indexOf(row)),
          )
        )}
      </div>
      {tableDataFooter}
    </div>
  ) : (
    <div
      className="er-table-drawer__panel er-table-drawer__panel--data"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
      }}
    >
      <div
        style={{
          height: '30%',
          minHeight: '100px',
          display: 'flex',
          flexDirection: 'column',
          marginBottom: '12px',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginBottom: '8px',
          }}
        >
          <span style={{ fontWeight: 600, fontSize: '13px' }}>SQL查询</span>
          <Button size="small" type="primary" icon={<Play size={12} />}>
            执行
          </Button>
        </div>
        <textarea
          className="er-table-drawer__code"
          value={sqlQuery}
          onChange={(e) => setSqlQuery(e.target.value)}
          style={{
            flex: 1,
            width: '100%',
            resize: 'none',
            fontFamily: 'monospace',
            fontSize: '13px',
            background: 'var(--er-drawer-code-bg)',
            border: '1px solid var(--color-border)',
            padding: '8px',
            color: 'var(--color-text)',
          }}
        />
      </div>

      <div
        className="er-table-drawer__panel er-table-drawer__panel--grid"
        style={{
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        {renderDataGrid(mockDataRows, (row) => row.id ?? String(mockDataRows.indexOf(row)))}
      </div>
      {tableDataFooter}
    </div>
  );

  const ddlPanel = (
    <div
      className="er-table-drawer__panel er-table-drawer__panel--ddl"
      style={{
        height: '100%',
        paddingBottom: '12px',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <textarea
        className="er-table-drawer__code"
        readOnly
        value={generateDDL()}
        style={{
          flex: 1,
          width: '100%',
          resize: 'none',
          fontFamily: 'monospace',
          fontSize: '12px',
          background: 'var(--er-drawer-code-bg)',
          border: '1px solid var(--color-border)',
          padding: '12px',
          color: 'var(--color-text)',
        }}
      />
    </div>
  );

  const activePanel =
    activeTab === 'data' && canShowRemoteDataTab
      ? dataPanel
      : activeTab === 'ddl'
        ? ddlPanel
        : structurePanel;

  return (
    <>
      <div
        ref={drawerRef}
        className="er-table-drawer"
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: `${drawerHeight}px`,
        minHeight: '320px',
        background: 'transparent',
        borderTop: 'none',
        boxShadow: 'none',
        zIndex: 260,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div
        className="er-table-drawer__resize-handle"
        onPointerDown={handleResizeStart}
        role="separator"
        aria-orientation="horizontal"
        aria-label="调整抽屉高度"
      >
        <span className="er-table-drawer__resize-grip" />
      </div>

      <div
        className={[
          'er-table-drawer__header',
          `er-table-drawer__header--display-${displayNode.data.displayStatus}`,
          `er-table-drawer__header--kind-${displayNode.data.compareKind}`,
        ].join(' ')}
      >
        <div
          className="er-table-drawer__title"
          title={
            tableLabelName
              ? `${displayNode.data.tableName}\n${tableLabelName}`
              : displayNode.data.tableName
          }
        >
          <span
            className={[
              'er-table-drawer__icon',
              `er-table-drawer__icon--${displayNode.data.displayStatus}`,
            ].join(' ')}
            aria-hidden="true"
          >
            {renderStatusIcon(displayNode.data.displayStatus)}
          </span>
          <span className="er-table-drawer__title-text">
            <span className="er-table-drawer__title-main">{displayNode.data.tableName}</span>
            {tableLabelName ? (
              <span className="er-table-drawer__title-label">{tableLabelName}</span>
            ) : null}
          </span>
        </div>
        <div className="er-table-drawer__header-actions">
          {canSyncMetadataAction ? (
            <button
              type="button"
              title="同步到元数据"
              aria-label="同步到元数据"
              className="er-table-drawer__header-action"
              disabled={Boolean(isSyncingMetadata)}
              onClick={onSyncMetadata}
            >
              {isSyncingMetadata ? (
                <LoaderCircle size={13} className="er-table-drawer__action-icon--spinning" />
              ) : (
                <Download size={13} />
              )}
            </button>
          ) : null}
          <button
            type="button"
            title="关闭"
            aria-label="关闭"
            onClick={onClose}
            className="er-table-drawer__header-action"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div
        className="er-table-drawer__body"
        style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
      >
        {singlePaneMode ? (
          structurePanel
        ) : (
          <div className="er-table-drawer__tab-layout">
            <div className="er-table-drawer__tab-rail" role="tablist" aria-label="表详情">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'structure'}
                title="表结构"
                className={[
                  'er-table-drawer__tab-button',
                  activeTab === 'structure' ? 'er-table-drawer__tab-button--active' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setActiveTab('structure')}
              >
                {renderDrawerTabLabel('表结构', <TableProperties size={14} strokeWidth={2.1} />)}
              </button>
              {canShowRemoteDataTab ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'data'}
                  title="表数据"
                  className={[
                    'er-table-drawer__tab-button',
                    activeTab === 'data' ? 'er-table-drawer__tab-button--active' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setActiveTab('data')}
                >
                  {renderDrawerTabLabel('表数据', <Database size={14} strokeWidth={2.1} />)}
                </button>
              ) : null}
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'ddl'}
                title="DDL"
                className={[
                  'er-table-drawer__tab-button',
                  activeTab === 'ddl' ? 'er-table-drawer__tab-button--active' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setActiveTab('ddl')}
              >
                {renderDrawerTabLabel('DDL', <FileCode2 size={14} strokeWidth={2.1} />)}
              </button>
            </div>
            <div className="er-table-drawer__tab-panel" role="tabpanel">
              {activePanel}
            </div>
          </div>
        )}
      </div>
      </div>
      <MetadataColumnConfigDialog
        open={Boolean(metadataConfigColumn)}
        column={metadataConfigColumn}
        onCancel={() => setMetadataConfigColumn(null)}
        onSave={async (column, values) => {
          if (!onConfigureMetadataColumn) return;
          await onConfigureMetadataColumn(column, values);
        }}
      />
    </>
  );
}
