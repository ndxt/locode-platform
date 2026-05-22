import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  TableProperties,
  Trash2,
  X,
} from 'lucide-react';
import {
  DataGrid,
  renderTextEditor,
  type CellMouseArgs,
  type CellMouseEvent,
  type Column,
  type RenderEditCellProps,
} from 'react-data-grid';
import {
  canSyncMetadata,
  isMetadataReadonlyCompareKind,
  isReadonlyColumnCompareKind,
  isSinglePaneCompareKind,
} from '../compare-kind';
import type {
  ColumnDef,
  DatabaseTableDataReadResult,
  DisplayColumn,
  DisplayTableNode,
  TableNode,
} from '../types';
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
  onClose: () => void;
  onUpdateColumns: (nodeId: string, columns: ColumnDef[]) => void;
  onUpdateTableName: (nodeId: string, name: string) => void;
  onRefreshTableData?: (() => void) | undefined;
  onTableDataPageChange?: ((pageNo: number, pageSize: number) => void) | undefined;
  onSyncMetadata?: (() => void) | undefined;
}

function clampDrawerHeight(nextHeight: number) {
  const maxHeight = Math.max(420, window.innerHeight - 120);
  return Math.min(Math.max(320, nextHeight), maxHeight);
}

function isReadonlyColumn(column: DisplayColumn, hasPersistentSource: boolean, readOnly?: boolean) {
  return (
    readOnly ||
    !hasPersistentSource ||
    column.isProjected ||
    isReadonlyColumnCompareKind(column.compareKind)
  );
}

function renderReadonlyCell(text: string | undefined, extraClassName?: string) {
  return (
    <span className={`er-table-drawer__cell-text${extraClassName ? ` ${extraClassName}` : ''}`}>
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

const COLUMN_TYPE_OPTIONS = [
  'INT',
  'BIGINT',
  'VARCHAR(20)',
  'VARCHAR(50)',
  'VARCHAR(255)',
  'TEXT',
  'DATE',
  'DATETIME',
  'TIMESTAMP',
  'DECIMAL(10,2)',
  'BOOLEAN',
];

function renderDefaultReadonlyCell(value: unknown) {
  const text = formatTableDataCellValue(value);
  return renderReadonlyCell(text || 'NULL', text ? undefined : 'er-table-drawer__cell-text--muted');
}

function ColumnTypeEditor({ row, onRowChange, onClose }: RenderEditCellProps<DisplayColumn>) {
  return (
    <select
      autoFocus
      className="er-table-drawer__rdg-select"
      value={row.type}
      onChange={(event) => {
        onRowChange({ ...row, type: event.target.value }, true);
        onClose(true);
      }}
      onBlur={() => onClose(true)}
    >
      {COLUMN_TYPE_OPTIONS.map((type) => (
        <option key={type} value={type}>
          {type}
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
  onClose,
  onUpdateColumns,
  onUpdateTableName: _onUpdateTableName,
  onTableDataPageChange,
  onSyncMetadata,
}: TableManagerProps) {
  const [activeTab, setActiveTab] = useState('structure');
  const [sqlQuery, setSqlQuery] = useState(
    `SELECT * FROM ${displayNode.data.tableName} LIMIT 100;`,
  );
  const [drawerHeight, setDrawerHeight] = useState(() =>
    clampDrawerHeight(Math.round(window.innerHeight * 0.52)),
  );
  const [dataSelectedRows, setDataSelectedRows] = useState<Set<number>>(() => new Set());
  const resizeStateRef = useRef<{ startY: number; startHeight: number } | null>(null);
  const remoteLoadRequestRef = useRef<number | null>(null);
  const dataGridShellRef = useRef<HTMLDivElement | null>(null);
  const dataSelectionAnchorRef = useRef<number | null>(null);

  const displayColumns = displayNode.data.columns;
  const persistedColumns = documentNode?.data.columns ?? [];
  const hasPersistentSource = Boolean(documentNode);
  const tableLabelName = normalizeDisplayText(displayNode.data.tableLabelName);
  const compareKind = displayNode.data.compareKind;
  const singlePaneMode = isSinglePaneCompareKind(compareKind);
  const canSyncMetadataAction =
    Boolean(showMetadataSyncAction) &&
    canSyncMetadata(compareKind, displayNode.data.physicalDriftStatus) &&
    Boolean(onSyncMetadata);
  const syncOnlyMode = Boolean(showMetadataSyncAction) && canSyncMetadataAction;
  const effectiveReadOnly =
    Boolean(readOnly) || syncOnlyMode || isMetadataReadonlyCompareKind(compareKind);
  const showActionColumn = !effectiveReadOnly && !singlePaneMode;
  const useRemoteTableData = tableDataMode === 'remote';
  const canShowRemoteDataTab = useRemoteTableData ? Boolean(hasRemoteTableDataSource) : true;
  const hasDataColumnLayoutChanges = false;
  const structureRows = useMemo(
    () =>
      hasPersistentSource ? displayColumns.filter((column) => !column.isProjected) : displayColumns,
    [displayColumns, hasPersistentSource],
  );

  useEffect(() => {
    if (activeTab === 'data' && !canShowRemoteDataTab) {
      setActiveTab('structure');
    }
  }, [activeTab, canShowRemoteDataTab]);

  useEffect(() => {
    setSqlQuery(`SELECT * FROM ${displayNode.data.tableName} LIMIT 100;`);
  }, [displayNode.data.tableName]);

  useEffect(() => {
    dataSelectionAnchorRef.current = null;
    setDataSelectedRows(new Set());
  }, [displayNode.id]);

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

  const handleResizeStart = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    resizeStateRef.current = { startY: event.clientY, startHeight: drawerHeight };
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'ns-resize';
  };

  const handleUpdateColumn = (columnName: string, changes: Partial<ColumnDef>) => {
    if (!documentNode) {
      return;
    }

    const columnIndex = persistedColumns.findIndex((column) => column.name === columnName);
    const targetColumn = columnIndex >= 0 ? persistedColumns[columnIndex] : undefined;
    const displayColumn = displayColumns.find((column) => column.name === columnName);
    if (
      !targetColumn ||
      !displayColumn ||
      isReadonlyColumn(displayColumn, true, effectiveReadOnly)
    ) {
      return;
    }

    const nextColumns = [...persistedColumns];
    nextColumns[columnIndex] = { ...nextColumns[columnIndex], ...changes } as ColumnDef;
    onUpdateColumns(documentNode.id, nextColumns);
  };

  const handleRemoveColumn = (columnName: string) => {
    if (!documentNode || effectiveReadOnly) {
      return;
    }
    onUpdateColumns(
      documentNode.id,
      persistedColumns.filter((column) => column.name !== columnName),
    );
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

  const ddlColumns = documentNode?.data.columns ?? displayColumns;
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

  const structureGridColumns = useMemo<readonly Column<DisplayColumn>[]>(
    () => [
      {
        key: '__rowIndex',
        name: '',
        width: 42,
        minWidth: 42,
        frozen: true,
        resizable: false,
        headerCellClass: 'er-table-drawer__rdg-index-header',
        cellClass: 'er-table-drawer__rdg-index-cell',
        renderCell: ({ rowIdx }) => rowIdx + 1,
      },
      {
        key: 'name',
        name: '名称',
        width: 220,
        minWidth: 140,
        resizable: true,
        editable: (row) => !isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
        renderEditCell: renderTextEditor,
        renderCell: ({ row }) => renderReadonlyCell(row.name),
      },
      {
        key: 'label',
        name: '中文名',
        width: 180,
        minWidth: 120,
        resizable: true,
        editable: (row) => !isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
        renderEditCell: renderTextEditor,
        renderCell: ({ row }) => renderReadonlyCell(normalizeDisplayText(row.label)),
      },
      {
        key: 'type',
        name: '类型',
        width: 160,
        minWidth: 120,
        resizable: true,
        editable: (row) => !isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
        renderEditCell: ColumnTypeEditor,
        renderCell: ({ row }) => renderReadonlyCell(row.type),
      },
      {
        key: 'isPrimaryKey',
        name: '主键',
        width: 60,
        renderCell: ({ row }) => (
          <span className="er-table-drawer__rdg-checkbox-cell">
            <input
              type="checkbox"
              checked={Boolean(row.isPrimaryKey)}
              disabled={isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly)}
              onChange={(event) =>
                handleUpdateColumn(row.name, { isPrimaryKey: event.target.checked })
              }
            />
          </span>
        ),
      },
      {
        key: 'notNull',
        name: '非空',
        width: 60,
        renderCell: ({ row }) => (
          <span className="er-table-drawer__rdg-checkbox-cell">
            <input
              type="checkbox"
              checked={Boolean(row.notNull)}
              disabled={isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly)}
              onChange={(event) => handleUpdateColumn(row.name, { notNull: event.target.checked })}
            />
          </span>
        ),
      },
      {
        key: 'autoIncrement',
        name: '自增',
        width: 60,
        renderCell: ({ row }) => (
          <span className="er-table-drawer__rdg-checkbox-cell">
            <input
              type="checkbox"
              checked={Boolean(row.autoIncrement)}
              disabled={
                isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly) ||
                !row.isPrimaryKey ||
                row.type !== 'INT'
              }
              onChange={(event) =>
                handleUpdateColumn(row.name, { autoIncrement: event.target.checked })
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
        editable: (row) => !isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
        renderEditCell: renderTextEditor,
        renderCell: ({ row }) => renderDefaultReadonlyCell(row.defaultValue),
      },
      {
        key: 'comment',
        name: '备注',
        width: 180,
        minWidth: 140,
        resizable: true,
        editable: (row) => !isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly),
        renderEditCell: renderTextEditor,
        renderCell: ({ row }) => renderReadonlyCell(row.comment),
      },
      ...(showActionColumn
        ? ([
            {
              key: 'action',
              name: '',
              width: 48,
              renderCell: ({ row }) =>
                isReadonlyColumn(row, hasPersistentSource, effectiveReadOnly) ? null : (
                  <button
                    type="button"
                    className="er-table-drawer__rdg-action"
                    title="删除字段"
                    aria-label="删除字段"
                    onClick={() => handleRemoveColumn(row.name)}
                  >
                    <Trash2 size={14} />
                  </button>
                ),
            },
          ] satisfies Column<DisplayColumn>[])
        : []),
    ],
    [effectiveReadOnly, hasPersistentSource, showActionColumn],
  );

  const handleStructureRowsChange = (
    rows: DisplayColumn[],
    data: { indexes: number[]; column: { key: string } },
  ) => {
    const columnKey = data.column.key as keyof ColumnDef;
    if (!['name', 'label', 'type', 'defaultValue', 'comment'].includes(String(columnKey))) {
      return;
    }
    for (const rowIndex of data.indexes) {
      const previousRow = structureRows[rowIndex];
      const nextRow = rows[rowIndex];
      if (!previousRow || !nextRow) {
        continue;
      }
      handleUpdateColumn(previousRow.name, {
        [columnKey]: nextRow[columnKey],
      } as Partial<ColumnDef>);
    }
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

  const handleEditableCellClick = (args: CellMouseArgs<DisplayColumn>, event: CellMouseEvent) => {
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
      <div className="er-table-drawer__grid-shell">
        <DataGrid
          className={[
            'er-table-drawer__rdg rdg-light',
            `er-table-drawer__table--display-${displayNode.data.displayStatus}`,
            `er-table-drawer__table--kind-${displayNode.data.compareKind}`,
          ].join(' ')}
          columns={structureGridColumns}
          rows={structureRows}
          rowKeyGetter={(row) => `${row.name}-${row.displayStatus}`}
          rowHeight={28}
          headerRowHeight={28}
          onCellClick={handleEditableCellClick}
          onRowsChange={handleStructureRowsChange}
          enableVirtualization={structureRows.length > 100}
          defaultColumnOptions={{ resizable: true }}
          rowClass={(row) =>
            `er-table-drawer__row er-table-drawer__row--display-${row.displayStatus} er-table-drawer__row--kind-${row.compareKind}`
          }
        />
      </div>
      <div className="er-table-drawer__table-footer" aria-label="表结构操作区" />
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
    <div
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
  );
}
