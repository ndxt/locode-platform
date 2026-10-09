import {
  erText,
  useErLocale,
  erFieldTypeLabel,
  erMessage,
  useErMessageState,
  ErDisplayError,
} from '../i18n';
import { normalizeDatabaseIdentifier } from '../table-identity';
import { useDatabaseEditState, type DatabaseEditSession } from '../edit-sessions';
import { EditorDrawer } from '@shenbi/editor-ui/editor-drawer';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button } from 'antd';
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
import {
  DATABASE_FIELD_TYPE_OPTIONS,
  getDatabaseFieldTypeSizing,
  type MetadataColumnBehaviorPersistenceFields,
} from '@shenbi/schema';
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
  TablePropertyValues,
  DatabaseResourceSummary,
  DatabaseTableDdlReadResult,
} from '../types';
import { TablePropertiesPanel } from './TablePropertiesPanel';
import { toTablePropertyValues } from '../table-properties';
import { MetadataColumnConfigDialog } from './MetadataColumnConfigDialog';
import { TableDataPanel, type TableDataPanelProps } from '../components/TableDataPanel';
import { TableDdlPanel } from '../components/TableDdlPanel';
import 'react-data-grid/lib/styles.css';
import '../styles/er.css';

export interface TableManagerEditState {
  dirty: boolean;
  saving: boolean;
}

export interface TableManagerProps {
  editSession?: DatabaseEditSession | undefined;
  documentNode: TableNode | null;
  displayNode: DisplayTableNode;
  readOnly?: boolean;
  missingDraftActions?:
    | {
        creating: boolean;
        disabled: boolean;
        error?: string | undefined;
        createDisabledReason?: string | undefined;
        onCreate: () => void | Promise<void>;
        onRemove: () => void;
      }
    | undefined;
  tableDataMode?: 'mock' | 'remote';
  tableDataResult?: DatabaseTableDataReadResult | null;
  tableDataLoading?: boolean | undefined;
  tableDataError?: string | undefined;
  hasRemoteTableDataSource?: boolean | undefined;
  tableDataUnavailableReason?: string | undefined;
  tableDataActions?:
    | Pick<
        TableDataPanelProps,
        | 'onQueryChange'
        | 'onCreate'
        | 'onUpdate'
        | 'onDelete'
        | 'readOnly'
        | 'mutationDisabledReason'
      >
    | undefined;
  showMetadataSyncAction?: boolean | undefined;
  isSyncingMetadata?: boolean | undefined;
  initialHeight?: number | undefined;
  onHeightChange?: ((height: number) => void) | undefined;
  onClose: () => void;
  onEditStateChange?: ((state: TableManagerEditState) => void) | undefined;
  onDataLeaveGuardChange?: TableDataPanelProps['onLeaveGuardChange'];
  onUpdateColumns: (nodeId: string, columns: ColumnDef[]) => void;
  onUpdateTableName: (nodeId: string, name: string) => void;
  tableProperties?: TablePropertyValues | undefined;
  resourceName?: string | undefined;
  resourceOptions?: DatabaseResourceSummary[] | undefined;
  canEditTableIdentity?: boolean | undefined;
  onSaveProperties?:
    | ((values: TablePropertyValues, expectedFingerprint: string) => void | Promise<string | void>)
    | undefined;
  fieldTypeLabels?: FieldTypeLabelMap | undefined;
  onSaveColumns?:
    | ((
        nodeId: string,
        columns: ColumnDef[],
        expectedFingerprint: string,
      ) => void | Promise<string | void>)
    | undefined;
  canSaveColumns?: boolean | undefined;
  saveDisabledReason?: string | undefined;
  onPublishTable?: (() => void | Promise<void>) | undefined;
  canPublishTable?: boolean | undefined;
  isPublishingTable?: boolean | undefined;
  publishDisabledReason?: string | undefined;
  onReadTableDdl?: (() => Promise<DatabaseTableDdlReadResult>) | undefined;
  ddlRevision?: string | undefined;
  onRefreshTableData?: (() => void) | undefined;
  onTableDataPageChange?: ((pageNo: number, pageSize: number) => void) | undefined;
  onTableDataTabActiveChange?: ((active: boolean) => void) | undefined;
  onSyncMetadata?: (() => void) | undefined;
  metadataColumns?: readonly ColumnDef[] | undefined;
  onConfigureMetadataColumn?:
    | ((column: ColumnDef, values: MetadataColumnBehaviorPersistenceFields) => void | Promise<void>)
    | undefined;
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
      title={hasChanges ? erText('ui.columnLayoutChanged') : erText('ui.columnLayout')}
      aria-label={hasChanges ? erText('ui.columnLayoutChanged') : erText('ui.columnLayout')}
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

type TableDataRow = Record<string, unknown> & {
  __rowKey?: string;
  id?: number;
};

type EditableDisplayColumn = DisplayColumn & {
  __editId: string;
  __editStatus: 'clean' | 'added' | 'modified' | 'deleted';
  __dirtyCells: Partial<Record<StructureColumnKey, true>>;
};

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
function defaultValueWarningTitle() {
  return erText('ui.stringDefaultsArePublishedAsSQLExpressionsQuotePlainTextForExample');
}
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
  const match = text.match(/^\s*([^()]+?)\s*(?:\(([^)]*)\))?$/);
  if (!match) {
    return { baseType: text };
  }

  const args = (match[2] ?? '')
    .split(',')
    .filter((item) => item.trim().length > 0)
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

function resolveColumnFieldType(
  column: Pick<ColumnDef, 'type' | 'fieldType' | 'autoIncrement'>,
): string {
  if (column.autoIncrement) return 'identity';
  const parsedType = parseColumnTypeParts(column.type);
  const current = normalizeDisplayText(column.fieldType) ?? parsedType.baseType ?? 'string';
  const logical = DATABASE_FIELD_TYPE_OPTIONS.find(
    ({ value }) => value.toLowerCase() === current.toLowerCase(),
  );
  if (logical) return logical.value;
  // Current JDBC columns may have only their physical type, never offer it as a design option.
  const physical = current.toUpperCase();
  if (/CLOB|TEXT|CHARACTER LARGE OBJECT/.test(physical)) return 'text';
  if (/CHAR|STRING/.test(physical)) return 'string';
  if (/BIGINT|^LONG$/.test(physical)) return 'long';
  if (/INT/.test(physical)) return 'integer';
  if (/DECIMAL|NUMERIC|NUMBER/.test(physical)) return 'decimal';
  if (/DOUBLE|REAL/.test(physical)) return 'double';
  if (/FLOAT/.test(physical)) return 'float';
  if (/DATETIME|TIMESTAMP/.test(physical)) return 'timestamp';
  if (/DATE|TIME/.test(physical)) return 'date';
  if (/BOOL/.test(physical)) return 'boolean';
  if (/BLOB|BINARY|BYTEA/.test(physical)) return 'bytes';
  return current;
}

function getColumnSizingCapability(row: Pick<ColumnDef, 'fieldType' | 'type'>) {
  return getDatabaseFieldTypeSizing(resolveColumnFieldType(row));
}

function isColumnLengthEditable(row: ColumnDef) {
  return getColumnSizingCapability(row).length;
}

function isColumnScaleEditable(row: ColumnDef) {
  return getColumnSizingCapability(row).scale;
}

function isStringDefaultField(row: Pick<ColumnDef, 'fieldType' | 'type'>) {
  return ['string', 'text', 'fileId', 'enum', 'object'].includes(resolveColumnFieldType(row));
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
  if ('fixedLength' in sizing && sizing.fixedLength !== undefined)
    nextRow.length = sizing.fixedLength;
  if ('fixedScale' in sizing && sizing.fixedScale !== undefined) nextRow.scale = sizing.fixedScale;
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
    autoIncrement: fieldType === 'identity',
    notNull: fieldType === 'identity' || Boolean(column.notNull),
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
        name: normalizeDatabaseIdentifier(
          normalizeDisplayText(column.name) ?? `NEW_COLUMN_${index + 1}`,
        ),
        type: fieldType,
        fieldType,
        isPrimaryKey: Boolean(column.isPrimaryKey),
        notNull: fieldType === 'identity' || Boolean(column.notNull),
        autoIncrement: fieldType === 'identity',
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

function buildFieldTypeOptions(fieldTypeLabels: FieldTypeLabelMap | undefined) {
  const options = new Map<string, string>();
  const addOption = (value: string | undefined, label?: string) => {
    const normalizedValue = normalizeDisplayText(value);
    if (!normalizedValue || options.has(normalizedValue)) {
      return;
    }
    options.set(normalizedValue, normalizeDisplayText(label) ?? normalizedValue);
  };

  DATABASE_FIELD_TYPE_OPTIONS.forEach(({ value, label }) =>
    addOption(value, getFieldTypeLabel(fieldTypeLabels, value) ?? erFieldTypeLabel(value) ?? label),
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
    hasWarning ? defaultValueWarningTitle() : undefined,
  );
}

function renderSizingReadonlyCell(value: number | undefined, enabled: boolean) {
  const text = value === undefined || (!enabled && value === 0) ? '' : String(value);
  return renderReadonlyCell(text, enabled ? undefined : 'er-table-drawer__cell-text--disabled');
}

function ColumnTypeEditor({
  row,
  onRowChange,
  onClose,
  options,
}: RenderEditCellProps<EditableDisplayColumn> & {
  options: Array<{ value: string; label: string }>;
}) {
  useErLocale();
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
  editSession,
  documentNode,
  displayNode,
  readOnly,
  missingDraftActions,
  tableDataMode = 'mock',
  tableDataResult,
  tableDataLoading,
  tableDataError,
  hasRemoteTableDataSource,
  tableDataUnavailableReason,
  tableDataActions,
  onRefreshTableData,
  showMetadataSyncAction,
  isSyncingMetadata,
  initialHeight,
  onHeightChange,
  onClose,
  onUpdateColumns,
  onUpdateTableName: _onUpdateTableName,
  fieldTypeLabels,
  onSaveColumns,
  onEditStateChange,
  onDataLeaveGuardChange,
  canSaveColumns = true,
  saveDisabledReason,
  onPublishTable,
  canPublishTable = false,
  isPublishingTable = false,
  publishDisabledReason,
  onReadTableDdl,
  ddlRevision,
  onTableDataTabActiveChange,
  onSyncMetadata,
  metadataColumns,
  onConfigureMetadataColumn,
  tableProperties,
  resourceName,
  resourceOptions,
  canEditTableIdentity,
  onSaveProperties,
}: TableManagerProps) {
  const locale = useErLocale();
  const [activeTab, setActiveTab] = useDatabaseEditState(editSession, 'activeTab', 'structure');
  const dataTabVisited = useRef(false);
  const remoteDataVisited = useRef(false);
  if (hasRemoteTableDataSource) remoteDataVisited.current = true;
  if (activeTab === 'data') dataTabVisited.current = true;
  const [sqlQuery, setSqlQuery] = useState(
    `SELECT * FROM ${displayNode.data.tableName} LIMIT 100;`,
  );
  const [draftRows, setDraftRows] = useDatabaseEditState<EditableDisplayColumn[]>(
    editSession,
    'structureRows',
    [],
  );
  const [savedRows, setSavedRows] = useDatabaseEditState<EditableDisplayColumn[]>(
    editSession,
    'savedRows',
    [],
  );
  const [structureFingerprint, setStructureFingerprint] = useDatabaseEditState(
    editSession,
    'structureFingerprint',
    documentNode?.data.draftFingerprint ?? '',
  );
  const [selectedStructureRowId, setSelectedStructureRowId] = useState<string | null>(null);
  const [pendingNameEditRowId, setPendingNameEditRowId] = useState<string | null>(null);
  const [structureGridResetKey, setStructureGridResetKey] = useState(0);
  const [structureSaveError, setStructureSaveError] = useErMessageState();
  const [isSavingColumns, setIsSavingColumns] = useDatabaseEditState(
    editSession,
    'savingColumns',
    false,
  );
  const [dataSelectedRows, setDataSelectedRows] = useState<Set<number>>(() => new Set());
  const [metadataConfigColumn, setMetadataConfigColumn] = useState<ColumnDef | null>(null);
  const structureGridRef = useRef<DataGridHandle | null>(null);
  const structureGridShellRef = useRef<HTMLDivElement | null>(null);
  const dataSelectionAnchorRef = useRef<number | null>(null);

  const displayColumns = displayNode.data.columns;
  const hasPersistentSource = Boolean(documentNode);
  const tableLabelName = normalizeDisplayText(displayNode.data.tableLabelName);
  const compareKind = displayNode.data.compareKind;
  const singlePaneMode = isSinglePaneCompareKind(compareKind);
  const canSyncMetadataAction =
    Boolean(showMetadataSyncAction) &&
    canSyncMetadata(
      compareKind,
      displayNode.data.physicalDriftStatus,
      displayNode.data.publishStatus,
    ) &&
    Boolean(onSyncMetadata);
  const effectiveReadOnly = Boolean(readOnly) || isMetadataReadonlyCompareKind(compareKind);
  const canEditStructure = hasPersistentSource && !effectiveReadOnly;
  const useRemoteTableData = tableDataMode === 'remote';
  const canShowRemoteDataTab = useRemoteTableData || !singlePaneMode;
  const canShowDdlTab = Boolean(onReadTableDdl) || !singlePaneMode;
  const [dataEditState, setDataEditState] = useState<TableManagerEditState>({
    dirty: false,
    saving: false,
  });
  const [propertyEditState, setPropertyEditState] = useState<TableManagerEditState>({
    dirty: false,
    saving: false,
  });
  const hasDataColumnLayoutChanges = false;
  const sourceStructureRows = useMemo(() => {
    if (!documentNode) return displayColumns;
    // The document owns draft membership. A compare refresh may temporarily mark every
    // display row as a projection; that must not erase persisted draft columns.
    const displayedByName = new Map(
      displayColumns.map((column) => [normalizeDatabaseIdentifier(column.name), column]),
    );
    return documentNode.data.columns.map<DisplayColumn>((column) => {
      const displayed = displayedByName.get(normalizeDatabaseIdentifier(column.name));
      const comparison = displayed && !displayed.isProjected ? displayed : displayNode.data;
      return {
        ...displayed,
        ...column,
        schemaStatus: comparison.schemaStatus,
        displayStatus: comparison.displayStatus,
        compareKind: comparison.compareKind,
        isProjected: false,
      };
    });
  }, [displayColumns, documentNode, displayNode.data]);
  const structureRowsSignature = useMemo(
    () => serializeEditableColumns(sourceStructureRows.map(normalizeEditableColumn)),
    [sourceStructureRows],
  );
  const sourceFingerprint = documentNode?.data.draftFingerprint ?? '';
  const sourceStructureRowsRef = useRef(sourceStructureRows);
  sourceStructureRowsRef.current = sourceStructureRows;
  const appliedStructureSourceRef = useRef<
    | {
        nodeId: string;
        signature: string;
        fingerprint: string;
        session: DatabaseEditSession | undefined;
      }
    | undefined
  >(undefined);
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
  useEffect(() => {
    editSession?.report('structure', { dirty: hasStructureChanges, saving: isSavingColumns });
    onEditStateChange?.({
      dirty: hasStructureChanges || dataEditState.dirty || propertyEditState.dirty,
      saving: isSavingColumns || dataEditState.saving || propertyEditState.saving,
    });
  }, [
    draftRows,
    hasStructureChanges,
    isSavingColumns,
    dataEditState,
    propertyEditState,
    onEditStateChange,
    editSession,
  ]);
  // 卸载时同步清空 editSession 的结构编辑状态：面板关闭后本地草稿行已随之丢弃，
  // 若只在宿主回调清零，session.states 会残留 dirty，pending 恒真——宿主 tab 被反复
  // 拉脏（Ctrl+S 后仍显示待保存），且"表编辑器有未保存修改"保护条目永不消失。
  useEffect(
    () => () => {
      onEditStateChange?.({ dirty: false, saving: false });
      editSession?.report('structure', { dirty: false, saving: false });
    },
    [onEditStateChange, editSession],
  );
  const selectedRowHasChanges = Boolean(
    selectedStructureRow && selectedStructureRow.__editStatus !== 'clean',
  );
  const fieldTypeOptions = useMemo(
    () => buildFieldTypeOptions(fieldTypeLabels),
    [locale, fieldTypeLabels],
  );
  const metadataColumnsByName = useMemo(
    () =>
      new Map(
        (metadataColumns ?? []).map(
          (column) => [normalizeDatabaseIdentifier(column.name), column] as const,
        ),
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
    !propertyEditState.dirty &&
    !propertyEditState.saving &&
    !isSavingColumns &&
    !isPublishingTable &&
    Boolean(onPublishTable);
  const publishButtonTitle = canPublishStructure
    ? erText('ui.publishTableDefinitionToPhysicalDatabase')
    : hasStructureChanges
      ? erText('ui.saveDraftChangesFirst')
      : publishDisabledReason || erText('ui.thisTableDraftHasNoChangesToPublish');

  useEffect(() => {
    if (activeTab === 'data' && !canShowRemoteDataTab) {
      setActiveTab('structure');
    }
  }, [activeTab, canShowRemoteDataTab]);

  useEffect(() => {
    onTableDataTabActiveChange?.(activeTab === 'data');
  }, [activeTab, onTableDataTabActiveChange]);

  useEffect(() => {
    // Canvas layout and selection recreate display rows without changing their content.
    // Only a semantic source change may replace the drawer's working copy.
    // Keep pending buffers across tab switches and remote source refreshes.
    if (hasStructureChanges || isSavingColumns) return;
    const applied = appliedStructureSourceRef.current;
    if (
      applied?.nodeId === displayNode.id &&
      applied.signature === structureRowsSignature &&
      applied.fingerprint === sourceFingerprint &&
      applied.session === editSession
    )
      return;
    const nextRows = sourceStructureRowsRef.current.map(normalizeEditableColumn);
    appliedStructureSourceRef.current = {
      nodeId: displayNode.id,
      signature: structureRowsSignature,
      fingerprint: sourceFingerprint,
      session: editSession,
    };
    setDraftRows(nextRows);
    setSavedRows(nextRows);
    setStructureFingerprint(sourceFingerprint);
    setStructureSaveError(undefined);
    setSelectedStructureRowId((current) =>
      current && nextRows.some((row) => row.__editId === current) ? current : null,
    );
    setPendingNameEditRowId(null);
  }, [
    displayNode.id,
    structureRowsSignature,
    sourceFingerprint,
    editSession,
    hasStructureChanges,
    isSavingColumns,
  ]);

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

  const handleUpdateColumn = (rowId: string, changes: Partial<ColumnDef>) => {
    editSession?.assertWritable();
    if (!canEditStructure) {
      return;
    }

    setDraftRows((current) =>
      current.map((row) => {
        if (row.__editId !== rowId || isReadonlyColumn(row, true, effectiveReadOnly)) {
          return row;
        }
        const nextRow = applyRowEditState(
          {
            ...row,
            ...changes,
            ...(changes.name !== undefined ? { name: changes.name.toUpperCase() } : {}),
          },
          savedRowsById.get(row.__editId),
        );
        return nextRow;
      }),
    );
    setStructureSaveError(undefined);
  };

  const handleRemoveColumn = (rowId: string | null) => {
    editSession?.assertWritable();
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
    editSession?.assertWritable();
    if (!canEditStructure) {
      return;
    }
    setDraftRows((current) => {
      const existingNames = new Set(current.map((row) => row.name.trim().toLowerCase()));
      let nextName = 'NEW_COLUMN';
      let suffix = 2;
      while (existingNames.has(nextName.toLowerCase())) {
        nextName = `NEW_COLUMN_${suffix}`;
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
    editSession?.assertWritable();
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
    if (!documentNode || !canSaveStructure || editSession?.get<boolean>('savingColumns')) {
      return;
    }
    editSession?.assertWritable();
    editSession?.report('structure', { dirty: hasStructureChanges, saving: true });
    onEditStateChange?.({ dirty: hasStructureChanges, saving: true });
    setIsSavingColumns(true);
    setStructureSaveError(undefined);
    try {
      const nextColumns = toPersistedColumns(draftRows);
      if (onSaveColumns) {
        const nextFingerprint = await onSaveColumns(
          documentNode.id,
          nextColumns,
          structureFingerprint,
        );
        if (typeof nextFingerprint === 'string') setStructureFingerprint(nextFingerprint);
      } else {
        onUpdateColumns(documentNode.id, nextColumns);
      }
      editSession?.report('structure', { dirty: false, saving: false });
      const nextRows = draftRows.map(markRowSaved);
      setDraftRows(nextRows);
      setSavedRows(nextRows);
    } catch (error) {
      if (error && typeof error === 'object' && 'committed' in error && error.committed === true) {
        const nextRows = draftRows.map(markRowSaved);
        setDraftRows(nextRows);
        setSavedRows(nextRows);
        editSession?.report('structure', { dirty: false, saving: false });
      }
      setStructureSaveError(
        error instanceof ErDisplayError
          ? error.displayMessage
          : error instanceof Error
            ? error.message
            : erMessage('ui.failedToSaveTheTableDefinition'),
      );
    } finally {
      editSession?.report('structure', {
        dirty: Boolean(
          editSession
            .get<EditableDisplayColumn[]>('structureRows')
            ?.some((row) => row.__editStatus !== 'clean'),
        ),
        saving: false,
      });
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
      setStructureSaveError(
        error instanceof ErDisplayError
          ? error.displayMessage
          : error instanceof Error
            ? error.message
            : erMessage('ui.failedToPublishTheTableDefinition'),
      );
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
        name: erText('ui.name'),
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
        renderEditCell: (props) =>
          renderTextEditor({
            ...props,
            onRowChange: (row, commitChanges) =>
              props.onRowChange({ ...row, name: row.name.toUpperCase() }, commitChanges),
          }),
        renderCell: ({ row }) => renderReadonlyCell(row.name),
      },
      {
        key: 'label',
        name: erText('ui.displayName'),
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
        name: erText('ui.type'),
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
        name: erText('ui.length'),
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
        name: erText('ui.precision'),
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
        name: erText('ui.primaryKey'),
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
        name: erText('ui.notNull'),
        width: 60,
        cellClass: (row) =>
          getStructureCellClass(
            row,
            'notNull',
            isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly) ||
              row.fieldType === 'identity',
          ),
        renderCell: ({ row }) => (
          <span className="er-table-drawer__rdg-checkbox-cell">
            <input
              type="checkbox"
              checked={Boolean(row.notNull)}
              disabled={
                isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly) ||
                row.fieldType === 'identity'
              }
              onChange={(event) =>
                handleUpdateColumn(row.__editId, { notNull: event.target.checked })
              }
            />
          </span>
        ),
      },
      {
        key: 'autoIncrement',
        name: erText('ui.autoIncrement'),
        width: 60,
        cellClass: (row) => getStructureCellClass(row, 'autoIncrement', true),
        renderCell: ({ row }) => (
          <span className="er-table-drawer__rdg-checkbox-cell">
            <input type="checkbox" checked={row.fieldType === 'identity'} disabled />
          </span>
        ),
      },
      {
        key: 'defaultValue',
        name: erText('ui.defaultValue'),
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
        name: erText('ui.notes'),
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
        name: erText('ui.configuration'),
        width: 72,
        minWidth: 72,
        resizable: false,
        renderCell: ({ row }) => {
          const metadataColumn = metadataColumnsByName.get(normalizeDatabaseIdentifier(row.name));
          const enabled = Boolean(metadataColumn && onConfigureMetadataColumn && !readOnly);
          return (
            <span className="er-table-drawer__rdg-checkbox-cell">
              <Button
                type="text"
                size="small"
                aria-label={erText('ui.configureColumn', { value1: row.name })}
                title={
                  readOnly
                    ? erText('ui.thisTableIsReadOnlyColumnConfigurationCannotBeChanged')
                    : enabled
                      ? erText('ui.configureGenerationRulesAndReferenceData')
                      : erText('ui.thisColumnIsNotYetRegisteredInMetadataAndCannotBeConfigured')
                }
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
      locale,
      canEditStructure,
      effectiveReadOnly,
      fieldTypeLabels,
      fieldTypeOptions,
      hasPersistentSource,
      metadataColumnsByName,
      onConfigureMetadataColumn,
      readOnly,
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
            pruneUnavailableSizing({
              ...currentRow,
              fieldType,
              type: fieldType,
              autoIncrement: fieldType === 'identity',
              ...(fieldType === 'identity' ? { notNull: true } : {}),
            }),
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
            [structureColumnKey]:
              columnKey === 'name'
                ? nextRow.name.toUpperCase()
                : nextRow[columnKey as keyof EditableDisplayColumn],
          },
          savedRowsById.get(currentRow.__editId),
        );
      }),
    );
    setStructureSaveError(undefined);
  };

  const dataGridColumns = useMemo<readonly Column<TableDataRow>[]>(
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
        name: erText('ui.name'),
        width: 180,
        resizable: true,
        renderCell: ({ row }) => renderReadonlyCell(formatTableDataCellValue(row.name)),
      },
      {
        key: 'role',
        name: erText('ui.role'),
        width: 160,
        resizable: true,
        renderCell: ({ row }) => renderReadonlyCell(formatTableDataCellValue(row.role)),
      },
    ],
    [locale, hasDataColumnLayoutChanges],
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
        onChangeCapture={() => {
          // React Data Grid keeps the active cell outside draftRows until blur/commit.
          // Notify the host immediately, before a toolbar click can start a refresh.
          if (canEditStructure) {
            editSession?.assertWritable();
            onEditStateChange?.({ dirty: true, saving: isSavingColumns });
          }
        }}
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
      <div
        className="er-table-drawer__table-footer"
        aria-label={erText('ui.tableDefinitionOperations2')}
      >
        {canEditStructure ? (
          <>
            <div className="er-table-drawer__footer-actions">
              <button
                type="button"
                className="er-table-drawer__footer-button er-table-drawer__footer-button--add"
                title={erText('ui.addColumn')}
                aria-label={erText('ui.addColumn')}
                onClick={handleAddColumn}
              >
                <Plus size={14} />
                <span>{erText('ui.add')}</span>
              </button>
              <button
                type="button"
                className="er-table-drawer__footer-button er-table-drawer__footer-button--danger"
                title={
                  selectedStructureRowId
                    ? erText('ui.deleteSelectedColumn')
                    : erText('ui.clickARowNumberToSelectAColumnFirst')
                }
                aria-label={erText('ui.deleteSelectedColumn')}
                disabled={
                  !selectedStructureRowId || selectedStructureRow?.__editStatus === 'deleted'
                }
                onClick={() => handleRemoveColumn(selectedStructureRowId)}
              >
                <Trash2 size={14} />
                <span>{erText('ui.delete')}</span>
              </button>
              <button
                type="button"
                className="er-table-drawer__footer-button er-table-drawer__footer-button--undo"
                title={
                  selectedRowHasChanges
                    ? erText('ui.undoUnsavedChangesToTheSelectedColumn')
                    : erText('ui.theSelectedColumnHasNoUnsavedChanges')
                }
                aria-label={erText('ui.undo')}
                disabled={!selectedRowHasChanges || isSavingColumns}
                onClick={handleUndoColumns}
              >
                <Undo2 size={14} />
                <span>{erText('ui.undo')}</span>
              </button>
              <button
                type="button"
                className="er-table-drawer__footer-button er-table-drawer__footer-button--primary"
                title={
                  canSaveStructure
                    ? erText('ui.saveTableDefinitionDraft')
                    : saveDisabledReason || erText('ui.noChanges')
                }
                aria-label={erText('ui.save')}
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
                <span>{erText('ui.save')}</span>
              </button>
              <button
                type="button"
                className="er-table-drawer__footer-button er-table-drawer__footer-button--publish"
                title={publishButtonTitle}
                aria-label={erText('ui.publish2')}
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
                <span>{erText('ui.publish2')}</span>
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

  const renderDataGrid = (rows: TableDataRow[], rowKey: (row: TableDataRow) => React.Key) => (
    <div className="er-table-drawer__grid-shell er-table-drawer__grid-shell--data">
      {tableDataLoading ? (
        <div className="er-table-drawer__grid-loading">{erText('ui.loading')}</div>
      ) : null}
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
        rowClass={(_, rowIdx) =>
          dataSelectedRows.has(rowIdx)
            ? 'er-table-drawer__row er-table-drawer__row--selected'
            : 'er-table-drawer__row'
        }
      />
    </div>
  );

  const tableDataFooter = (
    <div className="er-table-drawer__table-footer" aria-label={erText('ui.tableDataOperations')} />
  );

  const dataPanel = useRemoteTableData ? (
    hasRemoteTableDataSource || remoteDataVisited.current ? (
      <TableDataPanel
        editSession={editSession}
        tableKey={displayNode.id}
        tableName={displayNode.data.tableName}
        columns={metadataColumns ?? displayColumns}
        result={tableDataResult}
        loading={tableDataLoading}
        error={tableDataError}
        onRefresh={onRefreshTableData}
        onEditStateChange={setDataEditState}
        onLeaveGuardChange={onDataLeaveGuardChange}
        {...tableDataActions}
        mutationDisabledReason={
          !hasRemoteTableDataSource && !tableDataLoading
            ? tableDataUnavailableReason ||
              erText('ui.theDataSourceIsUnavailableRefreshAndVerifyLocalChangesArePreserved')
            : tableDataActions?.mutationDisabledReason
        }
      />
    ) : (
      <div style={{ padding: 16 }}>
        <Alert
          type="info"
          showIcon
          message={erText('ui.tableDataIsUnavailable')}
          description={
            tableDataUnavailableReason ??
            erText('ui.thisTableHasNoValidMetadataRegistrationCheckOrSynchronizeMetadataFirst')
          }
        />
        {canSyncMetadataAction ? (
          <Button style={{ marginTop: 12 }} onClick={onSyncMetadata} icon={<Download size={14} />}>
            {erText('ui.checkAndSynchronizeMetadata')}
          </Button>
        ) : null}
        {onRefreshTableData ? (
          <Button style={{ margin: 12 }} onClick={onRefreshTableData}>
            {erText('ui.checkAgain')}
          </Button>
        ) : null}
      </div>
    )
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
          <span style={{ fontWeight: 600, fontSize: '13px' }}>{erText('ui.sqlQuery')}</span>
          <Button size="small" type="primary" icon={<Play size={12} />}>
            {erText('ui.run')}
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
    <TableDdlPanel
      readDdl={onReadTableDdl}
      revision={ddlRevision}
      hasUnsavedChanges={hasStructureChanges || propertyEditState.dirty}
      saving={isSavingColumns || propertyEditState.saving}
    >
      <Button
        icon={<FileCode2 size={14} />}
        disabled={!canPublishStructure}
        loading={isPublishingTable}
        title={publishButtonTitle}
        onClick={() => void handlePublishColumns()}
      >
        {erText('ui.viewPublishingPreview')}
      </Button>
    </TableDdlPanel>
  );

  const activePanel =
    activeTab === 'data' && canShowRemoteDataTab
      ? dataPanel
      : activeTab === 'ddl'
        ? ddlPanel
        : structurePanel;

  return (
    <>
      <EditorDrawer
        className="er-table-drawer"
        initialHeight={initialHeight}
        onHeightChange={onHeightChange}
        onClose={onClose}
        headerClassName={`er-table-drawer__header--display-${displayNode.data.displayStatus} er-table-drawer__header--kind-${displayNode.data.compareKind}`}
        title={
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
        }
        actions={
          <div className="er-table-drawer__header-actions">
            {canSyncMetadataAction ? (
              <button
                type="button"
                title={erText('ui.synchronizeToMetadata')}
                aria-label={erText('ui.synchronizeToMetadata')}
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
          </div>
        }
        tabs={[
          {
            id: 'properties',
            label: (
              <>
                <Settings2 size={14} />
                {erText('ui.properties')}
              </>
            ),
          },
          {
            id: 'structure',
            label: (
              <>
                <TableProperties size={14} />
                {erText('ui.tableDefinition')}
              </>
            ),
          },
          ...(canShowRemoteDataTab
            ? [
                {
                  id: 'data',
                  label: (
                    <>
                      <Database size={14} />
                      {erText('ui.tableData')}
                    </>
                  ),
                },
              ]
            : []),
          ...(canShowDdlTab
            ? [
                {
                  id: 'ddl',
                  label: (
                    <>
                      <FileCode2 size={14} />
                      DDL
                    </>
                  ),
                },
              ]
            : []),
        ]}
        tabsLabel={erText('ui.tableDetails')}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      >
        {missingDraftActions ? (
          <Alert
            type="warning"
            message={erText('ui.thereIsNoSharedDraftThisTableCanOnlyBeViewedUntil')}
            description={
              <div className="flex flex-col gap-2">
                <div className="flex gap-2">
                  <Button
                    danger
                    disabled={missingDraftActions.disabled || missingDraftActions.creating}
                    onClick={missingDraftActions.onRemove}
                  >
                    {erText('ui.removeReferenceFromCurrentFile')}
                  </Button>
                  <Button
                    type="primary"
                    loading={missingDraftActions.creating}
                    disabled={
                      missingDraftActions.disabled ||
                      missingDraftActions.creating ||
                      Boolean(missingDraftActions.createDisabledReason)
                    }
                    title={missingDraftActions.createDisabledReason}
                    onClick={() => void missingDraftActions.onCreate()}
                  >
                    {erText('ui.createSharedDraft')}
                  </Button>
                </div>
                {missingDraftActions.error ?? missingDraftActions.createDisabledReason}
              </div>
            }
          />
        ) : null}
        <div
          hidden={activeTab !== 'properties'}
          style={{
            flex: 1,
            minHeight: 0,
            overflow: 'auto',
            display: activeTab === 'properties' ? 'block' : 'none',
          }}
        >
          <TablePropertiesPanel
            editSession={editSession}
            draftFingerprint={documentNode?.data.draftFingerprint}
            values={tableProperties ?? toTablePropertyValues(displayNode.data)}
            resourceName={
              resourceName ?? displayNode.data.resourceId ?? erText('ui.currentDatabase')
            }
            resourceOptions={resourceOptions}
            canRename={canEditTableIdentity ?? displayNode.data.publishStatus === 'N'}
            readOnly={Boolean(readOnly)}
            onSave={onSaveProperties}
            onEditStateChange={setPropertyEditState}
          />
        </div>
        {dataTabVisited.current && useRemoteTableData ? (
          <div
            hidden={activeTab !== 'data'}
            style={{
              flex: 1,
              minHeight: 0,
              minWidth: 0,
              overflow: 'hidden',
              display: activeTab === 'data' ? 'flex' : 'none',
            }}
          >
            {dataPanel}
          </div>
        ) : null}
        {activeTab !== 'properties' && (activeTab !== 'data' || !useRemoteTableData)
          ? singlePaneMode && !useRemoteTableData && activeTab !== 'ddl'
            ? structurePanel
            : activePanel
          : null}
      </EditorDrawer>
      <MetadataColumnConfigDialog
        open={Boolean(metadataConfigColumn)}
        column={metadataConfigColumn}
        onCancel={() => setMetadataConfigColumn(null)}
        onSave={async (column, values) => {
          if (readOnly || !onConfigureMetadataColumn) return;
          await onConfigureMetadataColumn(column, values);
        }}
      />
    </>
  );
}
