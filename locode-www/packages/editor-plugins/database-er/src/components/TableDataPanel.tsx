import type { DatabaseEditSession } from '../edit-sessions';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Empty, Input, Modal, Pagination, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  Eye,
  Filter,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
  Undo2,
  Save,
  Check,
} from 'lucide-react';
import type { ColumnDef, DatabaseTableDataReadResult } from '../types';
import { ErDataTable } from './ErDataTable';
import { TableDataFieldEditor } from './TableDataFieldEditor';
import {
  useTableDataEditing,
  type TableDataGridRow,
  type TableDataLeaveGuard,
} from './useTableDataEditing';
import { useTableDataViewport } from './useTableDataViewport';
import {
  createTableDataForm,
  formatTableDataValue,
  resolveTableDataValue,
  tableDataColumnError,
  tableDataFieldKey,
  tableDataFieldLabel,
  tableDataPrimaryKey,
  tableDataValueKind,
  type TableDataPrimaryKey,
  type TableDataQuery,
  type TableDataRow,
} from './table-data-model';
import './table-data-panel.css';

export type { TableDataPrimaryKey, TableDataQuery, TableDataRow } from './table-data-model';
export type { TableDataLeaveGuard } from './useTableDataEditing';
export interface TableDataPanelProps {
  editSession?: DatabaseEditSession | undefined;
  tableKey: string;
  tableName: string;
  columns: readonly ColumnDef[];
  result?: DatabaseTableDataReadResult | null | undefined;
  loading?: boolean | undefined;
  error?: string | undefined;
  readOnly?: boolean | undefined;
  mutationDisabledReason?: string | undefined;
  onRefresh?: (() => void) | undefined;
  onQueryChange?: ((query: TableDataQuery) => void) | undefined;
  onCreate?: ((values: TableDataRow) => Promise<TableDataRow | void>) | undefined;
  onUpdate?: ((keys: TableDataPrimaryKey, changes: TableDataRow) => Promise<void>) | undefined;
  onDelete?: ((keys: TableDataPrimaryKey) => Promise<void>) | undefined;
  onEditStateChange?: ((state: { dirty: boolean; saving: boolean }) => void) | undefined;
  onLeaveGuardChange?: ((guard: TableDataLeaveGuard | null) => void) | undefined;
}
type FilterOperator = 'eq' | 'like' | 'null' | 'notNull';

function IconAction({
  title,
  reason,
  icon,
  disabled,
  tone,
  onClick,
}: {
  title: string;
  reason?: string | undefined;
  icon: React.ReactNode;
  disabled?: boolean;
  tone?: 'view' | 'edit' | 'delete';
  onClick: () => void;
}) {
  return (
    <Tooltip title={reason || title}>
      <span className={tone ? 'er-table-data__action er-table-data__action--' + tone : ''}>
        <Button
          type="text"
          size="small"
          aria-label={title}
          icon={icon}
          disabled={Boolean(disabled)}
          onClick={onClick}
        />
      </span>
    </Tooltip>
  );
}

// Remount the editing session on identity changes; late completions cannot update another table.
export function TableDataPanel(props: TableDataPanelProps) {
  return <TableDataPanelSession key={props.tableKey} {...props} />;
}
function TableDataPanelSession(props: TableDataPanelProps) {
  const {
    tableName,
    columns,
    result,
    loading = false,
    error,
    readOnly = false,
    mutationDisabledReason,
    onRefresh,
    onQueryChange,
    onCreate,
    onUpdate,
    onDelete,
  } = props;
  const disabledReason = readOnly
    ? '当前表为只读，不能修改数据。'
    : mutationDisabledReason ||
      tableDataColumnError(columns) ||
      (!columns.length ? '缺少表字段元数据，暂不能修改数据。' : undefined);
  const edit = useTableDataEditing({ ...props, disabledReason });
  const { saving, notice } = edit;
  const viewport = useTableDataViewport();
  const root = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<{ id: string; field: string } | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<'record' | 'value'>('record');
  const [detailEditing, setDetailEditing] = useState(false);
  const [detailWidth, setDetailWidth] = useState(360);
  const [bodyWidth, setBodyWidth] = useState(1000);
  const resize = useRef<{ x: number; width: number } | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterField, setFilterField] = useState('');
  const [filterOperator, setFilterOperator] = useState<FilterOperator>('eq');
  const [filterValue, setFilterValue] = useState('');
  const [query, setQuery] = useState<TableDataQuery>({
    pageNo: result?.pageNo ?? 1,
    pageSize: result?.pageSize ?? 20,
    filters: {},
  });
  const locked = saving || loading || edit.hasUnknown;
  const rows = edit.rows;
  const selected = rows.find((item) => item.id === selection?.id);
  const rowColumns = useMemo(() => {
    const extraKeys = new Set((result?.rows ?? []).flatMap((row) => Object.keys(row)));
    for (const column of columns) {
      for (const key of extraKeys) {
        if (
          [tableDataFieldKey(column).toLowerCase(), column.name.toLowerCase()].includes(
            key.toLowerCase(),
          )
        )
          extraKeys.delete(key);
      }
    }
    return [...columns, ...[...extraKeys].map((name): ColumnDef => ({ name, type: 'text' }))];
  }, [columns, result?.rows]);
  const selectedColumn = rowColumns.find(
    (column) => tableDataFieldKey(column) === selection?.field,
  );
  const narrow = bodyWidth < 720;
  const resolvedDetailWidth = Math.max(280, Math.min(detailWidth, bodyWidth * 0.55));

  useEffect(() => {
    const container = body.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const width = container.getBoundingClientRect().width;
      if (width > 0) setBodyWidth(width);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const move = (event: MouseEvent) => {
      if (resize.current)
        setDetailWidth(Math.max(280, resize.current.width + resize.current.x - event.clientX));
    };
    const end = () => {
      resize.current = null;
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);
    window.addEventListener('blur', end);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', end);
      window.removeEventListener('blur', end);
    };
  }, []);

  const isNew = (item: TableDataGridRow) =>
    Boolean(edit.drafts[item.id] && !edit.drafts[item.id]!.original);
  const canEdit = (item: TableDataGridRow, column: ColumnDef) =>
    !locked &&
    !disabledReason &&
    columns.includes(column) &&
    !column.autoIncrement &&
    tableDataValueKind(column) !== 'binary' &&
    !edit.drafts[item.id]?.deleted &&
    (isNew(item)
      ? Boolean(onCreate)
      : Boolean(onUpdate) &&
        !column.isPrimaryKey &&
        Boolean(tableDataPrimaryKey(columns, item.row).keys));
  const valueText = (item: TableDataGridRow, column: ColumnDef) => {
    const key = tableDataFieldKey(column);
    const field =
      edit.active?.id === item.id && edit.active.field === key
        ? edit.active.value
        : edit.drafts[item.id]?.form[key];
    if (field) {
      if (field.mode === 'null') return 'NULL';
      if (field.mode === 'value') return field.text;
      if (isNew(item)) return column.autoIncrement ? '自动生成' : 'DEFAULT';
    }
    const resolved = resolveTableDataValue(column, item.row);
    return resolved.ambiguous ? '字段映射不明确' : formatTableDataValue(resolved.value);
  };
  const focusCell = (id: string, field: string) => {
    requestAnimationFrame(() => {
      const element = Array.from(
        root.current?.querySelectorAll<HTMLElement>('[data-data-cell]') ?? [],
      ).find((cell) => cell.dataset.rowId === id && cell.dataset.field === field);
      element?.focus({ preventScroll: true });
    });
  };
  const selectCell = (item: TableDataGridRow, field: string) => {
    if (edit.active?.id !== item.id || edit.active?.field !== field) {
      edit.commitActive();
      setDetailEditing(false);
    }
    setSelection({ id: item.id, field });
  };
  const beginEdit = (item: TableDataGridRow, column: ColumnDef, expanded = false) => {
    if (!canEdit(item, column)) return;
    const field = tableDataFieldKey(column);
    edit.begin(item, field);
    setSelection({ id: item.id, field });
    const inPanel =
      expanded || tableDataValueKind(column) === 'json' || /text|clob/i.test(column.type);
    setDetailEditing(inPanel);
    if (inPanel) {
      setDetailsOpen(true);
      setDetailTab('value');
    }
  };
  const editRecord = (item: TableDataGridRow) => {
    const column = columns.find((column) => canEdit(item, column));
    if (column) beginEdit(item, column);
  };
  const editorKeys: React.KeyboardEventHandler<HTMLDivElement> = (event) => {
    if (event.nativeEvent.isComposing) return;
    if (!['Escape', 'Enter', 'Tab'].includes(event.key)) return;
    if (
      event.key === 'Enter' &&
      event.target instanceof HTMLTextAreaElement &&
      !event.ctrlKey &&
      !event.metaKey
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    const active = edit.active;
    if (!active) return;
    if (event.key === 'Escape') edit.cancelActive();
    else edit.commitActive();
    setDetailEditing(false);
    if (event.key === 'Tab') {
      const cells = rows.flatMap((item) =>
        columns.filter((column) => canEdit(item, column)).map((column) => ({ item, column })),
      );
      const index = cells.findIndex(
        ({ item, column }) => item.id === active.id && tableDataFieldKey(column) === active.field,
      );
      const next = cells[index + (event.shiftKey ? -1 : 1)];
      if (next) {
        beginEdit(next.item, next.column);
        return;
      }
    }
    focusCell(active.id, active.field);
  };
  const showRecord = (item: TableDataGridRow) => {
    edit.commitActive();
    setDetailEditing(false);
    setSelection({
      id: item.id,
      field: selection?.field ?? tableDataFieldKey(rowColumns[0] ?? { name: '', type: '' }),
    });
    setDetailTab('record');
    setDetailsOpen(true);
  };
  const changeQuery = async (next: TableDataQuery) => {
    if (!(await edit.requestLeave())) return false;
    setSelection(null);
    setDetailEditing(false);
    setQuery(next);
    onQueryChange?.(next);
    return true;
  };
  // After deleting the final page, go back only after a confirmed fresh read and no pending edits.
  useEffect(() => {
    if (
      loading ||
      saving ||
      edit.dirty ||
      error ||
      !onQueryChange ||
      !result ||
      result.pageNo !== query.pageNo ||
      result.rows.length ||
      query.pageNo <= 1
    )
      return;
    const next = {
      ...query,
      pageNo: Math.max(
        1,
        Math.min(
          query.pageNo - 1,
          Math.ceil((result.total ?? (query.pageNo - 1) * query.pageSize) / query.pageSize),
        ),
      ),
    };
    setQuery(next);
    onQueryChange(next);
  }, [result, loading, saving, edit.dirty, error, query, onQueryChange]);
  const applyFilter = () => {
    const suffix =
      filterOperator === 'like'
        ? '_lk'
        : filterOperator === 'null'
          ? '_nv'
          : filterOperator === 'notNull'
            ? '_nn'
            : '';
    void changeQuery({
      ...query,
      pageNo: 1,
      filters: filterField
        ? {
            [filterField + suffix]:
              filterOperator === 'null' || filterOperator === 'notNull' ? true : filterValue,
          }
        : {},
    });
  };
  const total = result?.total;
  const hasNext =
    total === undefined
      ? (result?.rows.length ?? 0) >= query.pageSize
      : query.pageNo * query.pageSize < total;
  const pending = Object.values(edit.drafts);
  const counts = {
    created: pending.filter((draft) => !draft.original).length,
    updated: pending.filter((draft) => draft.original && !draft.deleted).length,
    deleted: pending.filter((draft) => draft.deleted).length,
  };
  if (
    edit.active &&
    !edit.drafts[edit.active.id] &&
    (edit.active.value.mode !== edit.active.initial.mode ||
      edit.active.value.text !== edit.active.initial.text)
  )
    counts.updated += 1;
  const failed = pending.find((draft) => draft.error);
  const tableColumns: ColumnsType<TableDataGridRow> = rowColumns.map((column) => {
    const key = tableDataFieldKey(column);
    return {
      key,
      width: 180,
      title: (
        <span className="er-table-data__column-title">
          <span>{tableDataFieldLabel(column)}</span>
          {tableDataFieldLabel(column) !== column.name && <code>{column.name}</code>}
        </span>
      ),
      render: (_: unknown, item: TableDataGridRow) => {
        const active = edit.active?.id === item.id && edit.active.field === key;
        const draft = edit.drafts[item.id];
        const initial = createTableDataForm(columns, draft?.original ?? item.row)[key];
        const field = draft?.form[key];
        const changed = field && (field.mode !== initial?.mode || field.text !== initial?.text);
        const cellError = draft?.errors[key];
        const text = valueText(item, column);
        return (
          <div
            data-data-cell
            data-row-id={item.id}
            data-field={key}
            tabIndex={0}
            aria-label={tableDataFieldLabel(column) + ': ' + text}
            className={[
              'er-table-data__cell',
              changed ? 'is-modified' : '',
              cellError ? 'has-error' : '',
              selection?.id === item.id && selection.field === key ? 'is-selected' : '',
            ].join(' ')}
            onClick={() => selectCell(item, key)}
            onDoubleClick={() => beginEdit(item, column)}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget || event.nativeEvent.isComposing) return;
              if (event.key === 'Enter' || event.key === 'F2') {
                event.preventDefault();
                event.stopPropagation();
                beginEdit(item, column);
              }
            }}
          >
            {active && !detailEditing ? (
              <TableDataFieldEditor
                column={column}
                value={edit.active!.value}
                isNew={isNew(item)}
                disabled={locked}
                error={cellError}
                onChange={edit.patchActive}
                onKeyDown={editorKeys}
              />
            ) : (
              <>
                <span
                  className={
                    text === 'NULL' || text === 'DEFAULT' || text === '未返回'
                      ? 'er-table-data__null'
                      : ''
                  }
                  title={text}
                >
                  {text || '空字符串'}
                </span>
                {cellError && (
                  <span role="alert" className="er-table-data__field-error">
                    {cellError}
                  </span>
                )}
              </>
            )}
          </div>
        );
      },
    };
  });
  tableColumns.push({
    key: '__actions',
    title: '操作',
    width: 126,
    fixed: 'right',
    render: (_: unknown, item: TableDataGridRow) => {
      const draft = edit.drafts[item.id];
      const reason =
        disabledReason || (!isNew(item) ? tableDataPrimaryKey(columns, item.row).error : undefined);
      return (
        <div className="er-table-data__row-actions">
          <IconAction
            tone="view"
            title="查看记录"
            icon={<Eye size={15} />}
            disabled={saving}
            onClick={() => showRecord(item)}
          />
          <IconAction
            tone="edit"
            title="编辑记录"
            reason={reason}
            icon={<Pencil size={15} />}
            disabled={!columns.some((column) => canEdit(item, column))}
            onClick={() => editRecord(item)}
          />
          <IconAction
            tone="delete"
            title={draft?.deleted ? '撤销删除' : '删除记录'}
            reason={reason}
            icon={draft?.deleted ? <Undo2 size={15} /> : <Trash2 size={15} />}
            disabled={locked || Boolean(reason) || (!isNew(item) && !onDelete)}
            onClick={() => {
              edit.toggleDelete(item);
              setDetailEditing(false);
            }}
          />
        </div>
      );
    },
  });

  return (
    <section
      ref={root}
      className="er-table-data"
      aria-label={tableName + ' 表数据'}
      onBlurCapture={(event) => {
        const source = event.target as HTMLElement;
        const target = event.relatedTarget as HTMLElement | null;
        if (
          source.closest('.er-table-data__field-editor') &&
          !target?.closest('.er-table-data__field-editor')
        )
          edit.commitActive();
      }}
    >
      <div className="er-table-data__toolbar">
        <strong>表数据</strong>
        <span className="er-table-data__table-name" title={tableName}>
          {tableName}
        </span>
        <div className="er-table-data__toolbar-actions">
          <IconAction
            title="新增记录"
            reason={disabledReason}
            icon={<Plus size={16} />}
            disabled={locked || Boolean(disabledReason) || !onCreate}
            onClick={() => {
              const item = edit.add();
              if (item) {
                const column = columns.find(
                  (column) => !column.autoIncrement && tableDataValueKind(column) !== 'binary',
                );
                if (column) {
                  edit.begin(item, tableDataFieldKey(column));
                  setSelection({ id: item.id, field: tableDataFieldKey(column) });
                  setDetailEditing(false);
                }
                viewport.ref.current?.querySelector('.ant-table-body')?.scrollTo?.({ top: 0 });
              }
            }}
          />
          <IconAction
            title="筛选记录"
            icon={<Filter size={16} />}
            disabled={saving || loading}
            onClick={() => setFilterOpen((value) => !value)}
          />
          <IconAction
            title="刷新数据"
            icon={<RefreshCw size={16} />}
            disabled={saving || loading || !onRefresh}
            onClick={() => {
              void edit.requestLeave().then((allow) => {
                if (allow) onRefresh?.();
              });
            }}
          />
        </div>
      </div>
      {filterOpen && (
        <form
          className="er-table-data__filters"
          onSubmit={(event) => {
            event.preventDefault();
            applyFilter();
          }}
        >
          <select
            aria-label="筛选字段"
            value={filterField}
            onChange={(event) => setFilterField(event.target.value)}
            disabled={saving || loading}
          >
            <option value="">全部记录</option>
            {columns.map((column) => (
              <option key={tableDataFieldKey(column)} value={tableDataFieldKey(column)}>
                {tableDataFieldLabel(column)} · {tableDataFieldKey(column)}
              </option>
            ))}
          </select>
          <select
            aria-label="筛选条件"
            value={filterOperator}
            disabled={!filterField || saving || loading}
            onChange={(event) => setFilterOperator(event.target.value as FilterOperator)}
          >
            <option value="eq">等于</option>
            <option value="like">匹配（LIKE）</option>
            <option value="null">为空（NULL）</option>
            <option value="notNull">不为空</option>
          </select>
          {filterOperator !== 'null' && filterOperator !== 'notNull' && (
            <Input
              aria-label="筛选值"
              value={filterValue}
              disabled={!filterField || saving || loading}
              placeholder={
                filterOperator === 'like' ? '% 匹配多个字符，_ 匹配单个字符' : '输入精确匹配值'
              }
              onChange={(event) => setFilterValue(event.target.value)}
            />
          )}
          <Button
            htmlType="submit"
            size="small"
            aria-label="应用筛选"
            title="应用筛选"
            icon={<Search size={14} />}
            disabled={!onQueryChange || saving || loading}
          />
          <Button
            size="small"
            aria-label="清除筛选"
            title="清除筛选"
            icon={<X size={14} />}
            disabled={saving || loading}
            onClick={() => {
              void changeQuery({ ...query, pageNo: 1, filters: {} }).then((changed) => {
                if (changed) {
                  setFilterField('');
                  setFilterValue('');
                }
              });
            }}
          />
        </form>
      )}

      {disabledReason && <Alert type="info" showIcon message={disabledReason} />}
      {error && <Alert type="error" showIcon message="读取表数据失败" description={error} />}
      <div ref={body} className={'er-table-data__body' + (narrow ? ' is-narrow' : '')}>
        <div ref={viewport.ref} className="er-table-data__grid">
          <ErDataTable<TableDataGridRow>
            tableLayout="fixed"
            columns={tableColumns}
            dataSource={rows}
            rowKey="id"
            loading={loading}
            pagination={false}
            scroll={{ x: 'max-content', y: viewport.height }}
            rowClassName={(item) => {
              const draft = edit.drafts[item.id];
              return [
                draft?.deleted ? 'is-deleted' : isNew(item) ? 'is-created' : '',
                draft?.error ? 'has-error' : '',
              ].join(' ');
            }}
            locale={{
              emptyText: loading ? (
                <div role="status">正在读取表数据…</div>
              ) : (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={error ? '数据加载失败，请刷新重试' : '暂无数据'}
                />
              ),
            }}
          />
        </div>
        {detailsOpen && (
          <>
            {!narrow && (
              <div
                className="er-table-data__splitter"
                role="separator"
                aria-label="调整详情宽度"
                aria-orientation="vertical"
                aria-valuenow={Math.round(resolvedDetailWidth)}
                aria-valuemin={280}
                aria-valuemax={Math.round(bodyWidth * 0.55)}
                tabIndex={0}
                onMouseDown={(event) => {
                  event.preventDefault();
                  resize.current = { x: event.clientX, width: resolvedDetailWidth };
                }}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                    event.preventDefault();
                    setDetailWidth(
                      Math.max(280, resolvedDetailWidth + (event.key === 'ArrowLeft' ? 24 : -24)),
                    );
                  }
                }}
              />
            )}
            <aside
              aria-label="记录详情"
              className="er-table-data__details"
              style={narrow ? undefined : { width: resolvedDetailWidth }}
            >
              <div className="er-table-data__details-header">
                <div role="tablist" aria-label="详情视图">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={detailTab === 'record'}
                    onClick={() => {
                      edit.commitActive();
                      setDetailEditing(false);
                      setDetailTab('record');
                    }}
                  >
                    记录
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={detailTab === 'value'}
                    onClick={() => setDetailTab('value')}
                  >
                    值
                  </button>
                </div>
                <IconAction
                  title="关闭详情"
                  icon={<X size={15} />}
                  onClick={() => {
                    edit.commitActive();
                    setDetailEditing(false);
                    setDetailsOpen(false);
                  }}
                />
              </div>
              <div className="er-table-data__details-content">
                {!selected ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="选择一条记录查看详情" />
                ) : detailTab === 'record' ? (
                  <dl className="er-table-data__record">
                    {rowColumns.map((column) => (
                      <div key={tableDataFieldKey(column)}>
                        <dt>
                          <button
                            type="button"
                            onClick={() => {
                              selectCell(selected, tableDataFieldKey(column));
                              setDetailTab('value');
                            }}
                          >
                            {tableDataFieldLabel(column)}
                            <code>{tableDataFieldKey(column)}</code>
                          </button>
                        </dt>
                        <dd>
                          {valueText(selected, column) || (
                            <span className="er-table-data__null">空字符串</span>
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : selectedColumn ? (
                  <>
                    <div className="er-table-data__value-heading">
                      <strong>{tableDataFieldLabel(selectedColumn)}</strong>
                      <code>{selection?.field}</code>
                      <small>
                        {selectedColumn.type}
                        {selectedColumn.isPrimaryKey ? ' · 主键只读' : ''}
                      </small>
                    </div>
                    {detailEditing && edit.active ? (
                      <>
                        <TableDataFieldEditor
                          column={selectedColumn}
                          value={edit.active.value}
                          expanded
                          isNew={isNew(selected)}
                          disabled={locked}
                          error={edit.drafts[selected.id]?.errors[selection!.field]}
                          onChange={edit.patchActive}
                          onKeyDown={editorKeys}
                        />
                        <div className="er-table-data__value-actions">
                          <Button
                            size="small"
                            icon={<Check size={14} />}
                            disabled={locked}
                            onClick={() => {
                              edit.commitActive();
                              setDetailEditing(false);
                            }}
                          >
                            应用到表格
                          </Button>
                          <Button
                            size="small"
                            disabled={saving}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => {
                              edit.cancelActive();
                              setDetailEditing(false);
                            }}
                          >
                            取消输入
                          </Button>
                        </div>
                      </>
                    ) : (
                      <>
                        <pre className="er-table-data__value">
                          {valueText(selected, selectedColumn)}
                        </pre>
                        <Button
                          size="small"
                          icon={<Pencil size={14} />}
                          disabled={!canEdit(selected, selectedColumn)}
                          onClick={() => beginEdit(selected, selectedColumn, true)}
                        >
                          编辑值
                        </Button>
                      </>
                    )}
                  </>
                ) : null}
              </div>
            </aside>
          </>
        )}
      </div>
      {failed && (
        <div role="alert" className="er-table-data__error-summary">
          <span>
            {failed.status === 'unknown' ? '写入结果尚未确认，已暂停重复提交' : '保存失败'}：
            {failed.error}
          </span>
          <Button
            size="small"
            title={JSON.stringify(
              failed.original ? tableDataPrimaryKey(columns, failed.original).keys : failed.form,
            )}
            onClick={() => {
              const item = rows.find((row) => row.id === failed.id);
              if (item) showRecord(item);
            }}
          >
            查看失败记录
          </Button>
          {failed.status === 'unknown' && (
            <Button
              size="small"
              disabled={saving || loading || !onRefresh}
              onClick={edit.refreshVerification}
            >
              刷新核对
            </Button>
          )}
        </div>
      )}
      {edit.hasUnknown && edit.verification === 'ready' && (
        <div className="er-table-data__verification">
          <details>
            <summary>查看最新查询结果（本页 {result?.rows.length ?? 0} 条）</summary>
            <pre>{JSON.stringify(result?.rows ?? [], null, 2)}</pre>
          </details>
          <span>请核对目标记录；自动主键新增可能不在本页，不能仅凭本页未找到就重复新增。</span>
          <Button size="small" onClick={() => edit.resolveUnknown(true)}>
            已核对：修改已生效
          </Button>
          <Button size="small" onClick={() => edit.resolveUnknown(false)}>
            已核对：未执行，允许重试
          </Button>
        </div>
      )}
      <div className="er-table-data__savebar">
        <span role="status" className="er-table-data__save-status">
          {edit.dirty
            ? '待新增 ' +
              counts.created +
              ' · 修改 ' +
              counts.updated +
              ' · 删除 ' +
              counts.deleted +
              (edit.active ? ' · 正在编辑' : '')
            : notice || '双击单元格编辑，修改后统一保存'}
          {edit.dirty && notice ? ' · ' + notice : ''}
        </span>
        <Button
          size="small"
          disabled={!edit.dirty || locked}
          icon={<Undo2 size={14} />}
          onClick={edit.discard}
        >
          撤销全部
        </Button>
        <Button
          size="small"
          type="primary"
          aria-label="保存修改"
          loading={saving}
          disabled={!edit.dirty || loading || edit.hasUnknown || Boolean(disabledReason)}
          icon={<Save size={14} />}
          onClick={() => {
            void edit.save();
          }}
        >
          保存修改
        </Button>
      </div>
      <div className="er-table-data__pagination">
        {total === undefined ? (
          <>
            <span>
              第 {query.pageNo} 页 · 本页 {result?.rows.length ?? 0} 条
            </span>
            <Button
              size="small"
              disabled={query.pageNo <= 1 || loading || saving || !onQueryChange}
              onClick={() => changeQuery({ ...query, pageNo: query.pageNo - 1 })}
            >
              上一页
            </Button>
            <Button
              size="small"
              disabled={!hasNext || loading || saving || !onQueryChange}
              onClick={() => changeQuery({ ...query, pageNo: query.pageNo + 1 })}
            >
              下一页
            </Button>
          </>
        ) : (
          <Pagination
            size="small"
            current={query.pageNo}
            pageSize={query.pageSize}
            total={total}
            showSizeChanger
            pageSizeOptions={[20, 50, 100]}
            showTotal={(count) => `共 ${count} 条`}
            disabled={loading || saving || !onQueryChange}
            onChange={(pageNo, pageSize) =>
              changeQuery({ ...query, pageNo: pageSize !== query.pageSize ? 1 : pageNo, pageSize })
            }
          />
        )}
      </div>

      <Modal
        open={edit.leaveOpen}
        title="还有未保存的数据修改"
        width={440}
        maskClosable={false}
        closable={!saving}
        onCancel={() => edit.finishLeave(false)}
        footer={[
          <Button key="stay" disabled={saving} onClick={() => edit.finishLeave(false)}>
            继续编辑
          </Button>,
          <Button
            key="discard"
            danger
            disabled={saving}
            onClick={() => {
              edit.discard();
              edit.finishLeave(true);
            }}
          >
            放弃修改
          </Button>,
          <Button
            key="save"
            type="primary"
            aria-label="保存后离开"
            loading={saving}
            disabled={loading || edit.hasUnknown}
            onClick={() => {
              void edit.save().then((saved) => {
                if (saved) edit.finishLeave(true);
              });
            }}
          >
            保存后离开
          </Button>,
        ]}
      >
        <p>离开前保存或放弃本地修改。保存将直接更新数据库中的记录。</p>
        {edit.hasUnknown && <p>请求可能已经生效；放弃本地暂存不会撤销数据库中已执行的修改。</p>}
        {failed && <p role="alert">{failed.error}。请继续编辑并处理后再离开。</p>}
      </Modal>
    </section>
  );
}
