import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Tabs, Button, Input, Select, Checkbox, Alert, Empty } from 'antd';
import type { TableProps } from 'antd';
import {
  CircleAlert,
  CircleCheck,
  CircleMinus,
  Download,
  LayoutGrid,
  LoaderCircle,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  canSyncMetadata,
  isMetadataReadonlyCompareKind,
  isReadonlyColumnCompareKind,
  isSinglePaneCompareKind,
} from '../compare-kind';
import { ErDataTable } from '../components/ErDataTable';
import type {
  ColumnDef,
  DatabaseTableDataReadResult,
  DisplayColumn,
  DisplayTableNode,
  TableNode,
} from '../types';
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
  onRefreshTableData,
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
  const resizeStateRef = useRef<{ startY: number; startHeight: number } | null>(null);
  const structureTableContainerRef = useRef<HTMLDivElement | null>(null);
  const [structureTableScrollY, setStructureTableScrollY] = useState(220);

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

  useEffect(() => {
    setSqlQuery(`SELECT * FROM ${displayNode.data.tableName} LIMIT 100;`);
  }, [displayNode.data.tableName]);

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

  useEffect(() => {
    const element = structureTableContainerRef.current;
    if (!element) {
      return;
    }

    const updateScrollY = () => {
      setStructureTableScrollY(Math.max(160, element.clientHeight - 2));
    };

    updateScrollY();
    const observer = new ResizeObserver(updateScrollY);
    observer.observe(element);
    return () => observer.disconnect();
  }, [activeTab, drawerHeight, displayColumns.length]);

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

  const handleAddColumn = () => {
    if (!documentNode || effectiveReadOnly) {
      return;
    }

    onUpdateColumns(documentNode.id, [
      ...persistedColumns,
      { name: 'NEW_FIELD', type: 'VARCHAR(50)', syncState: 'added' },
    ]);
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

  const ddlColumns = documentNode?.data.columns ?? displayColumns;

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

  const structureGridColumns = useMemo(
    () => [
      {
        title: '名称',
        dataIndex: 'name',
        key: 'name',
        width: 220,
        render: (text: string, record: DisplayColumn) =>
          isReadonlyColumn(record, hasPersistentSource, effectiveReadOnly) ? (
            renderReadonlyCell(text)
          ) : (
            <Input
              value={text}
              size="small"
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                handleUpdateColumn(record.name, { name: e.target.value })
              }
            />
          ),
      },
      {
        title: '中文名',
        dataIndex: 'label',
        key: 'label',
        width: 180,
        render: (text: string | undefined, record: DisplayColumn) =>
          isReadonlyColumn(record, hasPersistentSource, effectiveReadOnly) ? (
            renderReadonlyCell(normalizeDisplayText(text))
          ) : (
            <Input
              value={text ?? ''}
              size="small"
              placeholder="中文名"
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                handleUpdateColumn(record.name, { label: e.target.value })
              }
            />
          ),
      },
      {
        title: '类型',
        dataIndex: 'type',
        key: 'type',
        width: 160,
        render: (text: string, record: DisplayColumn) =>
          isReadonlyColumn(record, hasPersistentSource, effectiveReadOnly) ? (
            renderReadonlyCell(text)
          ) : (
            <Select
              value={text}
              size="small"
              style={{ width: '100%' }}
              options={[
                { value: 'INT', label: 'INT' },
                { value: 'BIGINT', label: 'BIGINT' },
                { value: 'VARCHAR(20)', label: 'VARCHAR(20)' },
                { value: 'VARCHAR(50)', label: 'VARCHAR(50)' },
                { value: 'VARCHAR(255)', label: 'VARCHAR(255)' },
                { value: 'TEXT', label: 'TEXT' },
                { value: 'DATE', label: 'DATE' },
                { value: 'DATETIME', label: 'DATETIME' },
                { value: 'TIMESTAMP', label: 'TIMESTAMP' },
                { value: 'DECIMAL(10,2)', label: 'DECIMAL(10,2)' },
                { value: 'BOOLEAN', label: 'BOOLEAN' },
              ]}
              onChange={(value: string) => handleUpdateColumn(record.name, { type: value })}
            />
          ),
      },
      {
        title: '主键',
        dataIndex: 'isPrimaryKey',
        key: 'isPrimaryKey',
        width: 60,
        render: (value: boolean, record: DisplayColumn) => (
          <Checkbox
            checked={value}
            disabled={isReadonlyColumn(record, hasPersistentSource, effectiveReadOnly)}
            onChange={(e: { target: { checked: boolean } }) =>
              handleUpdateColumn(record.name, { isPrimaryKey: e.target.checked })
            }
          />
        ),
      },
      {
        title: '非空',
        dataIndex: 'notNull',
        key: 'notNull',
        width: 60,
        render: (value: boolean, record: DisplayColumn) => (
          <Checkbox
            checked={value}
            disabled={isReadonlyColumn(record, hasPersistentSource, effectiveReadOnly)}
            onChange={(e: { target: { checked: boolean } }) =>
              handleUpdateColumn(record.name, { notNull: e.target.checked })
            }
          />
        ),
      },
      {
        title: '自增',
        dataIndex: 'autoIncrement',
        key: 'autoIncrement',
        width: 60,
        render: (value: boolean, record: DisplayColumn) => (
          <Checkbox
            checked={value}
            disabled={
              isReadonlyColumn(record, hasPersistentSource, effectiveReadOnly) ||
              !record.isPrimaryKey ||
              record.type !== 'INT'
            }
            onChange={(e: { target: { checked: boolean } }) =>
              handleUpdateColumn(record.name, { autoIncrement: e.target.checked })
            }
          />
        ),
      },
      {
        title: '默认值',
        dataIndex: 'defaultValue',
        key: 'defaultValue',
        width: 120,
        render: (text: string, record: DisplayColumn) =>
          isReadonlyColumn(record, hasPersistentSource, effectiveReadOnly) ? (
            renderReadonlyCell(text || 'NULL', 'er-table-drawer__cell-text--muted')
          ) : (
            <Input
              value={text}
              size="small"
              placeholder="NULL"
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                handleUpdateColumn(record.name, { defaultValue: e.target.value })
              }
            />
          ),
      },
      {
        title: '备注',
        dataIndex: 'comment',
        key: 'comment',
        width: 180,
        render: (text: string, record: DisplayColumn) =>
          isReadonlyColumn(record, hasPersistentSource, effectiveReadOnly) ? (
            renderReadonlyCell(text)
          ) : (
            <Input
              value={text}
              size="small"
              placeholder="备注"
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                handleUpdateColumn(record.name, { comment: e.target.value })
              }
            />
          ),
      },
      ...(showActionColumn
        ? [
            {
              title: '',
              key: 'action',
              width: 48,
              render: (_value: unknown, record: DisplayColumn) =>
                isReadonlyColumn(record, hasPersistentSource, effectiveReadOnly) ? null : (
                  <Button
                    size="small"
                    type="text"
                    danger
                    icon={<Trash2 size={14} />}
                    onClick={() => handleRemoveColumn(record.name)}
                  />
                ),
            },
          ]
        : []),
    ],
    [effectiveReadOnly, hasPersistentSource, showActionColumn],
  );

  const dataGridColumns = useMemo<NonNullable<TableProps<TableDataRow>['columns']>>(
    () =>
      useRemoteTableData
        ? Array.from(
            new Set(
              remoteDataRows.flatMap((row) => Object.keys(row).filter((key) => key !== '__rowKey')),
            ),
          ).map((columnKey) => ({
            title: columnKey,
            dataIndex: columnKey,
            key: columnKey,
            width: Math.max(140, Math.min(320, columnKey.length * 16 + 80)),
            render: (value: unknown) => renderReadonlyCell(formatTableDataCellValue(value)),
          }))
        : [
            {
              title: 'ID',
              dataIndex: 'id',
              key: 'id',
              width: 120,
              filters: [{ text: '1', value: 1 }],
              onFilter: (value: boolean | React.Key, record: TableDataRow) => record.id === value,
            },
            {
              title: '名称',
              dataIndex: 'name',
              key: 'name',
              width: 180,
            },
            {
              title: '角色',
              dataIndex: 'role',
              key: 'role',
              width: 160,
            },
          ],
    [remoteDataRows, useRemoteTableData],
  );
  const remoteTablePagination = useMemo<
    NonNullable<Exclude<TableProps<TableDataRow>['pagination'], false>>
  >(
    () => ({
      current: tableDataResult?.pageNo ?? 1,
      pageSize: tableDataResult?.pageSize ?? 20,
      showSizeChanger: true,
      onChange: (pageNo, pageSize) => {
        onTableDataPageChange?.(pageNo, pageSize);
      },
      ...(typeof tableDataResult?.total === 'number' ? { total: tableDataResult.total } : {}),
    }),
    [
      onTableDataPageChange,
      tableDataResult?.pageNo,
      tableDataResult?.pageSize,
      tableDataResult?.total,
    ],
  );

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
      {!singlePaneMode ? (
        <div className="er-table-drawer__structure-toolbar">
          <Button
            size="small"
            type="primary"
            icon={<Plus size={14} />}
            onClick={handleAddColumn}
            disabled={!documentNode || effectiveReadOnly}
          >
            添加字段
          </Button>
        </div>
      ) : null}
      <div ref={structureTableContainerRef} className="er-table-drawer__table-scroll">
        <ErDataTable
          className={[
            'er-table-drawer__table',
            `er-table-drawer__table--display-${displayNode.data.displayStatus}`,
            `er-table-drawer__table--kind-${displayNode.data.compareKind}`,
          ].join(' ')}
          dataSource={displayColumns}
          columns={structureGridColumns}
          rowKey={(record) => `${record.name}-${record.displayStatus}`}
          pagination={false}
          bordered
          scroll={{ x: 'max-content', y: structureTableScrollY }}
          rowClassName={(record) =>
            `er-table-drawer__row er-table-drawer__row--display-${record.displayStatus} er-table-drawer__row--kind-${record.compareKind}`
          }
        />
      </div>
    </div>
  );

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
          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            tabPosition="left"
            className="er-table-drawer__tabs"
            style={{ flex: 1, minHeight: 0 }}
            items={[
              {
                key: 'structure',
                label: '结构',
                children: structurePanel,
              },
              ...(canShowRemoteDataTab
                ? [
                    {
                      key: 'data',
                      label: '数据',
                      children: useRemoteTableData ? (
                        <div
                          className="er-table-drawer__panel er-table-drawer__panel--data"
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            height: '100%',
                            paddingBottom: '12px',
                            gap: '12px',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '12px',
                            }}
                          >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <span style={{ fontWeight: 600, fontSize: '13px' }}>数据预览</span>
                              <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                                {`第 ${tableDataResult?.pageNo ?? 1} 页 / 每页 ${
                                  tableDataResult?.pageSize ?? 20
                                } 条${
                                  typeof tableDataResult?.total === 'number'
                                    ? ` / 共 ${tableDataResult.total} 条`
                                    : ''
                                }`}
                              </span>
                            </div>
                            {onRefreshTableData ? (
                              <Button
                                size="small"
                                aria-label="刷新"
                                onClick={onRefreshTableData}
                                loading={Boolean(tableDataLoading)}
                              >
                                刷新
                              </Button>
                            ) : null}
                          </div>

                          {tableDataError ? (
                            <Alert
                              type="error"
                              showIcon
                              message="读取表数据失败"
                              description={tableDataError}
                            />
                          ) : null}

                          <div
                            className="er-table-drawer__panel er-table-drawer__panel--grid"
                            style={{
                              flex: 1,
                              overflowY: 'auto',
                              border: '1px solid var(--color-border)',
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
                              <ErDataTable<TableDataRow>
                                className="er-table-drawer__table er-table-drawer__table--plain"
                                dataSource={remoteDataRows}
                                columns={dataGridColumns}
                                rowKey="__rowKey"
                                loading={Boolean(tableDataLoading)}
                                pagination={remoteTablePagination}
                                bordered
                                scroll={{ x: 'max-content' }}
                              />
                            )}
                          </div>
                        </div>
                      ) : (
                        <div
                          className="er-table-drawer__panel er-table-drawer__panel--data"
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            height: '100%',
                            paddingBottom: '12px',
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
                              overflowY: 'auto',
                              border: '1px solid var(--color-border)',
                            }}
                          >
                            <ErDataTable
                              className="er-table-drawer__table er-table-drawer__table--plain"
                              dataSource={mockDataRows}
                              columns={dataGridColumns}
                              rowKey="id"
                              pagination={false}
                              bordered
                              scroll={{ x: 'max-content' }}
                            />
                          </div>
                        </div>
                      ),
                    },
                  ]
                : []),
              {
                key: 'ddl',
                label: '建表语句',
                children: (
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
                ),
              },
            ]}
          />
        )}
      </div>
    </div>
  );
}
