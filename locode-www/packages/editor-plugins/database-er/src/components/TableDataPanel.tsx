import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Alert, Button, Empty, Input, Modal, Pagination, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Eye, Filter, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import type { ColumnDef, DatabaseTableDataReadResult } from '../types';
import { ErDataTable } from './ErDataTable';
import {
  buildTableDataValues,
  createTableDataForm,
  formatTableDataValue,
  resolveTableDataValue,
  tableDataColumnError,
  tableDataFieldKey,
  tableDataFieldLabel,
  tableDataFormDirty,
  tableDataGenerated,
  tableDataPrimaryKey,
  tableDataRequired,
  tableDataValueKind,
  tableDataDateTimeInput,
  tableDataMutationUncertain,
} from './table-data-model';
import type {
  TableDataFormValues,
  TableDataPrimaryKey,
  TableDataQuery,
  TableDataRow,
} from './table-data-model';
import './table-data-panel.css';

export type { TableDataPrimaryKey, TableDataQuery, TableDataRow } from './table-data-model';

export interface TableDataPanelProps {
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
  onCreate?: ((values: TableDataRow) => Promise<void>) | undefined;
  onUpdate?: ((keys: TableDataPrimaryKey, changes: TableDataRow) => Promise<void>) | undefined;
  onDelete?: ((keys: TableDataPrimaryKey) => Promise<void>) | undefined;
  onEditStateChange?: ((state: { dirty: boolean; saving: boolean }) => void) | undefined;
}

type EditorState = { mode: 'create' | 'edit' | 'view' | 'delete'; row?: TableDataRow };
type FilterOperator = 'eq' | 'like' | 'null' | 'notNull';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error || '请求失败');
}

function IconAction({
  title,
  icon,
  disabled,
  onClick,
}: {
  title: string;
  icon: React.ReactNode;
  disabled?: boolean | undefined;
  onClick: () => void;
}) {
  return (
    <Tooltip title={title}>
      <span>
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

export function TableDataPanel({
  tableKey,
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
  onEditStateChange,
}: TableDataPanelProps) {
  const id = useId();
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [form, setForm] = useState<TableDataFormValues>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [mutationError, setMutationError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [verificationRequested, setVerificationRequested] = useState(false);
  const [verificationCompleted, setVerificationCompleted] = useState(false);
  const verificationBase = useRef(result);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterField, setFilterField] = useState('');
  const [filterOperator, setFilterOperator] = useState<FilterOperator>('eq');
  const [filterValue, setFilterValue] = useState('');
  const [query, setQuery] = useState<TableDataQuery>({
    pageNo: result?.pageNo ?? 1,
    pageSize: result?.pageSize ?? 20,
    filters: {},
  });
  const scope = useRef(tableKey);
  const generation = useRef(0);
  const busy = useRef(false);
  const stateCallback = useRef(onEditStateChange);
  stateCallback.current = onEditStateChange;
  if (scope.current !== tableKey) {
    scope.current = tableKey;
    generation.current += 1;
    busy.current = false;
  }

  useEffect(() => {
    setEditor(null);
    setForm({});
    setFieldErrors({});
    setMutationError(undefined);
    setNotice(undefined);
    setSaving(false);
    setUncertain(false);
    setVerificationRequested(false);
    setVerificationCompleted(false);
    setDiscardOpen(false);
    setFilterField('');
    setFilterOperator('eq');
    setFilterValue('');
    setFilterOpen(false);
    setQuery({ pageNo: result?.pageNo ?? 1, pageSize: result?.pageSize ?? 20, filters: {} });
  }, [tableKey]);
  useEffect(
    () => () => {
      generation.current += 1;
      stateCallback.current?.({ dirty: false, saving: false });
    },
    [],
  );
  useEffect(() => {
    if (
      verificationRequested &&
      !loading &&
      !error &&
      result &&
      result !== verificationBase.current
    ) {
      setVerificationCompleted(true);
      setVerificationRequested(false);
    }
  }, [error, loading, result, verificationRequested]);

  const initial = useMemo(() => createTableDataForm(columns, editor?.row), [columns, editor?.row]);
  const dirty = Boolean(
    editor &&
    (editor.mode === 'create' || editor.mode === 'edit') &&
    tableDataFormDirty(form, initial),
  );
  useEffect(() => {
    stateCallback.current?.({ dirty, saving });
  }, [dirty, saving]);
  const invalidColumns = tableDataColumnError(columns);
  const disabledReason = readOnly
    ? '当前表为只读，不能修改数据。'
    : mutationDisabledReason ||
      invalidColumns ||
      (!columns.length ? '缺少表字段元数据，暂不能修改数据。' : undefined);
  const rowColumns = useMemo(() => {
    const extraKeys = new Set((result?.rows ?? []).flatMap((row) => Object.keys(row)));
    for (const column of columns) {
      for (const row of result?.rows ?? []) {
        const field = resolveTableDataValue(column, row);
        if (field.found) {
          const key =
            Object.keys(row).find((key) => key === tableDataFieldKey(column)) ??
            Object.keys(row).find((key) => key === column.name) ??
            Object.keys(row).find((key) =>
              [tableDataFieldKey(column).toLowerCase(), column.name.toLowerCase()].includes(
                key.toLowerCase(),
              ),
            );
          if (key) extraKeys.delete(key);
        }
      }
    }
    return [...columns, ...[...extraKeys].map((name): ColumnDef => ({ name, type: 'text' }))];
  }, [columns, result?.rows]);

  const open = (mode: EditorState['mode'], row?: TableDataRow) => {
    if (busy.current) return;
    setEditor(row ? { mode, row } : { mode });
    setForm(createTableDataForm(columns, row));
    setFieldErrors({});
    setMutationError(undefined);
    setDiscardOpen(false);
  };
  const close = () => {
    if (busy.current) return;
    if (dirty) setDiscardOpen(true);
    else setEditor(null);
  };
  const runMutation = async () => {
    if (!editor || busy.current || uncertain || disabledReason || editor.mode === 'view') return;
    const operation = editor.mode;
    const capturedGeneration = generation.current;
    const keys = editor.row ? tableDataPrimaryKey(columns, editor.row) : {};
    if (operation !== 'create' && !keys.keys) {
      setMutationError(keys.error ?? '无法确定记录主键');
      return;
    }
    const built = buildTableDataValues(
      columns,
      form,
      operation === 'edit' ? editor.row : undefined,
    );
    if (operation !== 'delete' && Object.keys(built.errors).length) {
      setFieldErrors(built.errors);
      return;
    }
    if (operation === 'edit' && !Object.keys(built.values).length) {
      setEditor(null);
      return;
    }
    busy.current = true;
    setSaving(true);
    setMutationError(undefined);
    setFieldErrors({});
    try {
      if (operation === 'create') {
        if (!onCreate) throw new Error('当前宿主未提供新增能力');
        await onCreate(built.values);
      } else if (operation === 'edit') {
        if (!onUpdate || !keys.keys) throw new Error('当前宿主未提供编辑能力');
        await onUpdate(keys.keys, built.values);
      } else {
        if (!onDelete || !keys.keys) throw new Error('当前宿主未提供删除能力');
        await onDelete(keys.keys);
      }
      if (capturedGeneration !== generation.current) return;
      setEditor(null);
      setNotice(
        operation === 'create' ? '记录已新增' : operation === 'edit' ? '记录已保存' : '记录已删除',
      );
      // Writes are never replayed automatically. Refresh is safe even after a slow mutation response.
      if (
        operation === 'delete' &&
        (result?.rows.length ?? 0) === 1 &&
        query.pageNo > 1 &&
        onQueryChange
      ) {
        const next = { ...query, pageNo: query.pageNo - 1 };
        setQuery(next);
        onQueryChange(next);
      } else onRefresh?.();
    } catch (caught) {
      if (capturedGeneration === generation.current) {
        setMutationError(
          `${errorText(caught)}。若请求超时或连接中断，请刷新核对结果后再操作，避免重复写入。`,
        );
        if (tableDataMutationUncertain(caught)) {
          setUncertain(true);
          setVerificationCompleted(false);
          setVerificationRequested(false);
        }
      }
    } finally {
      if (capturedGeneration === generation.current) {
        busy.current = false;
        setSaving(false);
      }
    }
  };

  const tableColumns: ColumnsType<TableDataRow> = rowColumns.map((column) => ({
    key: tableDataFieldKey(column),
    width: 180,
    title: (
      <span className="er-table-data__column-title">
        <span>{tableDataFieldLabel(column)}</span>
        {tableDataFieldLabel(column) !== column.name && <code>{column.name}</code>}
      </span>
    ),
    render: (_: unknown, row: TableDataRow) => {
      const field = resolveTableDataValue(column, row);
      const text = field.ambiguous ? '字段映射不明确' : formatTableDataValue(field.value);
      return (
        <span
          title={text}
          className={field.value == null ? 'er-table-data__null' : 'er-table-data__cell'}
        >
          {text || <span className="er-table-data__null">空字符串</span>}
        </span>
      );
    },
  }));
  tableColumns.push({
    key: '__actions',
    title: '操作',
    width: 110,
    fixed: 'right',
    render: (_: unknown, row: TableDataRow) => {
      const keyInfo = tableDataPrimaryKey(columns, row);
      const reason = disabledReason || keyInfo.error;
      return (
        <div className="er-table-data__row-actions">
          <IconAction
            title="查看记录"
            icon={<Eye size={14} />}
            disabled={saving || loading}
            onClick={() => open('view', row)}
          />
          <Tooltip title={reason || (!onUpdate ? '当前宿主未提供编辑能力' : '编辑记录')}>
            <span>
              <Button
                type="text"
                size="small"
                aria-label="编辑记录"
                icon={<Pencil size={14} />}
                disabled={saving || loading || Boolean(reason) || !onUpdate}
                onClick={() => open('edit', row)}
              />
            </span>
          </Tooltip>
          <Tooltip title={reason || (!onDelete ? '当前宿主未提供删除能力' : '删除记录')}>
            <span>
              <Button
                type="text"
                size="small"
                danger
                aria-label="删除记录"
                icon={<Trash2 size={14} />}
                disabled={saving || loading || Boolean(reason) || !onDelete}
                onClick={() => open('delete', row)}
              />
            </span>
          </Tooltip>
        </div>
      );
    },
  });

  const changeQuery = (next: TableDataQuery) => {
    setQuery(next);
    onQueryChange?.(next);
  };
  const applyFilter = () => {
    if (!filterField) {
      changeQuery({ ...query, pageNo: 1, filters: {} });
      return;
    }
    const suffix =
      filterOperator === 'like'
        ? '_lk'
        : filterOperator === 'null'
          ? '_nv'
          : filterOperator === 'notNull'
            ? '_nn'
            : '';
    changeQuery({
      ...query,
      pageNo: 1,
      filters: {
        [`${filterField}${suffix}`]:
          filterOperator === 'null' || filterOperator === 'notNull' ? true : filterValue,
      },
    });
  };
  const fields = editor?.mode === 'view' ? rowColumns : columns;
  const currentKeys = editor?.row ? tableDataPrimaryKey(columns, editor.row).keys : undefined;
  const total = result?.total;
  const hasNext =
    total === undefined
      ? (result?.rows.length ?? 0) >= query.pageSize
      : query.pageNo * query.pageSize < total;

  return (
    <section className="er-table-data" aria-label={`${tableName} 表数据`}>
      <div className="er-table-data__toolbar">
        <strong>表数据</strong>
        <span className="er-table-data__table-name" title={tableName}>
          {tableName}
        </span>
        <div className="er-table-data__toolbar-actions">
          <Tooltip title={disabledReason || (!onCreate ? '当前宿主未提供新增能力' : '新增记录')}>
            <span>
              <Button
                type="text"
                size="small"
                aria-label="新增记录"
                icon={<Plus size={16} />}
                disabled={saving || loading || Boolean(disabledReason) || !onCreate}
                onClick={() => open('create')}
              />
            </span>
          </Tooltip>
          <IconAction
            title="筛选记录"
            icon={<Filter size={16} />}
            disabled={!onQueryChange || saving || loading}
            onClick={() => setFilterOpen((value) => !value)}
          />
          <IconAction
            title="刷新数据"
            icon={<RefreshCw size={16} />}
            disabled={!onRefresh || saving || loading}
            onClick={() => {
              setNotice(undefined);
              onRefresh?.();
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
              setFilterField('');
              setFilterValue('');
              changeQuery({ ...query, pageNo: 1, filters: {} });
            }}
          />
        </form>
      )}
      {disabledReason && <Alert type="info" showIcon message={disabledReason} />}
      {error && <Alert type="error" showIcon message="读取表数据失败" description={error} />}
      {notice && (
        <Alert
          type="success"
          showIcon
          message={notice}
          closable
          onClose={() => setNotice(undefined)}
        />
      )}
      <div className="er-table-data__body">
        <ErDataTable<TableDataRow>
          columns={tableColumns}
          dataSource={result?.rows ?? []}
          rowKey={(row) => {
            const keys = tableDataPrimaryKey(columns, row).keys;
            return keys ? JSON.stringify(keys) : `row-${(result?.rows ?? []).indexOf(row)}`;
          }}
          loading={loading}
          pagination={false}
          scroll={{ x: 'max-content' }}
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
        open={Boolean(editor)}
        width={720}
        title={
          editor?.mode === 'create'
            ? '新增记录'
            : editor?.mode === 'edit'
              ? '编辑记录'
              : editor?.mode === 'delete'
                ? '确认删除记录'
                : '查看记录'
        }
        onCancel={close}
        maskClosable={false}
        closable={!saving}
        keyboard={!saving}
        destroyOnHidden
        footer={
          editor?.mode === 'view' ? (
            <Button aria-label="关闭" onClick={close}>
              关闭
            </Button>
          ) : (
            <>
              <Button aria-label="取消" disabled={saving} onClick={close}>
                取消
              </Button>
              <Button
                aria-label={
                  editor?.mode === 'delete'
                    ? '确认删除'
                    : editor?.mode === 'create'
                      ? '新增'
                      : '保存'
                }
                type="primary"
                danger={editor?.mode === 'delete'}
                loading={saving}
                disabled={Boolean(disabledReason) || uncertain}
                onClick={() => void runMutation()}
              >
                {editor?.mode === 'delete'
                  ? '确认删除'
                  : editor?.mode === 'create'
                    ? '新增'
                    : '保存'}
              </Button>
            </>
          )
        }
      >
        {mutationError && (
          <Alert
            className="er-table-data__mutation-error"
            type="error"
            showIcon
            message="操作未完成"
            description={mutationError}
          />
        )}
        {uncertain && (
          <Alert
            className="er-table-data__mutation-error"
            type="warning"
            showIcon
            message="写入结果尚未确认，已暂停重复提交"
            description={
              <>
                <p>表单内容已保留。请先刷新并核对最新数据；新增记录可能受当前筛选和分页影响。</p>
                <Button
                  size="small"
                  disabled={!onRefresh || loading || saving}
                  onClick={() => {
                    verificationBase.current = result;
                    setVerificationRequested(true);
                    setVerificationCompleted(false);
                    onRefresh?.();
                  }}
                >
                  刷新核对
                </Button>
                {verificationCompleted && (
                  <div className="er-table-data__verification">
                    <details>
                      <summary>查看最新查询结果（本页 {result?.rows.length ?? 0} 条）</summary>
                      <pre>{JSON.stringify(result?.rows ?? [], null, 2)}</pre>
                    </details>
                    <label>
                      <input
                        type="checkbox"
                        aria-label="已核对结果，允许继续操作"
                        onChange={(event) => {
                          if (event.target.checked) setUncertain(false);
                        }}
                      />{' '}
                      已核对结果，允许继续操作
                    </label>
                  </div>
                )}
              </>
            }
          />
        )}
        {editor?.mode === 'delete' ? (
          <div className="er-table-data__delete">
            <p>确定删除「{tableName}」中的这条记录？此操作直接修改数据库，无法撤销。</p>
            {Object.entries(currentKeys ?? {}).map(([key, value]) => (
              <div key={key}>
                <code>{key}</code>
                <span>{String(value)}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="er-table-data__form">
            {fields.map((column) => {
              const key = tableDataFieldKey(column);
              const field = form[key] ?? { mode: 'default' as const, text: '' };
              const kind = tableDataValueKind(column);
              const isReadOnly =
                editor?.mode === 'view' ||
                column.autoIncrement ||
                (editor?.mode === 'edit' && column.isPrimaryKey) ||
                kind === 'binary';
              const inputId = `${id}-${key}`;
              const patch = (change: Partial<typeof field>) => {
                setForm((previous) => ({ ...previous, [key]: { ...field, ...change } }));
                setFieldErrors((previous) => {
                  const next = { ...previous };
                  delete next[key];
                  return next;
                });
              };
              const rawValue = editor?.row
                ? resolveTableDataValue(column, editor.row).value
                : undefined;
              return (
                <div className="er-table-data__field" key={key}>
                  <label htmlFor={inputId}>
                    <span>
                      {tableDataFieldLabel(column)}
                      {!isReadOnly && editor?.mode === 'create' && tableDataRequired(column) && (
                        <b className="er-table-data__required"> *</b>
                      )}
                    </span>
                    <code>{key}</code>
                  </label>
                  {isReadOnly ? (
                    <div className="er-table-data__readonly">
                      <pre>
                        {editor?.mode === 'create' && column.autoIncrement
                          ? '由数据库自动生成'
                          : formatTableDataValue(rawValue)}
                      </pre>
                      {editor?.mode === 'edit' && column.isPrimaryKey && <small>主键只读</small>}
                      {kind === 'binary' && editor?.mode !== 'view' && (
                        <small>二进制字段暂不支持编辑</small>
                      )}
                    </div>
                  ) : (
                    <div className="er-table-data__field-editor">
                      <select
                        aria-label={`${key} 值方式`}
                        value={field.mode}
                        disabled={saving}
                        onChange={(event) =>
                          patch({ mode: event.target.value as typeof field.mode })
                        }
                      >
                        <option value="value">填写值</option>
                        {!column.notNull && !column.isPrimaryKey && (
                          <option value="null">空值（NULL）</option>
                        )}
                        <option value="default">
                          {editor?.mode === 'edit'
                            ? '保留原值'
                            : column.defaultValue !== undefined && column.defaultValue !== ''
                              ? '使用默认值'
                              : tableDataGenerated(column)
                                ? '自动生成'
                                : '不设置'}
                        </option>
                      </select>
                      {field.mode === 'value' &&
                        (kind === 'boolean' ? (
                          <select
                            id={inputId}
                            aria-label={`${key} 值`}
                            value={field.text}
                            disabled={saving}
                            onChange={(event) => patch({ text: event.target.value })}
                          >
                            <option value="">请选择</option>
                            <option value="true">是（true）</option>
                            <option value="false">否（false）</option>
                          </select>
                        ) : kind === 'json' || /text|clob/i.test(column.type) ? (
                          <Input.TextArea
                            id={inputId}
                            aria-label={`${key} 值`}
                            value={field.text}
                            disabled={saving}
                            autoSize={{ minRows: 2, maxRows: 6 }}
                            onChange={(event) => patch({ text: event.target.value })}
                          />
                        ) : (
                          <Input
                            id={inputId}
                            aria-label={`${key} 值`}
                            type={
                              kind === 'datetime'
                                ? 'datetime-local'
                                : kind === 'date' || kind === 'time'
                                  ? kind
                                  : 'text'
                            }
                            step={kind === 'time' || kind === 'datetime' ? 'any' : undefined}
                            inputMode={
                              kind === 'integer'
                                ? 'numeric'
                                : kind === 'decimal'
                                  ? 'decimal'
                                  : 'text'
                            }
                            value={
                              kind === 'datetime'
                                ? tableDataDateTimeInput(field.text)
                                : kind === 'date'
                                  ? field.text.slice(0, 10)
                                  : field.text
                            }
                            disabled={saving}
                            placeholder={kind === 'datetime' ? 'YYYY-MM-DD HH:mm:ss' : undefined}
                            onChange={(event) => patch({ text: event.target.value })}
                          />
                        ))}
                      <small>
                        {column.type}
                        {column.length
                          ? `(${column.length}${column.scale ? `,${column.scale}` : ''})`
                          : ''}
                        {column.notNull || column.isPrimaryKey ? ' · 非空' : ' · 可为空'}
                        {column.defaultValue !== undefined && column.defaultValue !== ''
                          ? ` · 默认：${column.defaultValue}`
                          : ''}
                        {tableDataGenerated(column) ? ' · 支持自动生成' : ''}
                      </small>
                      {kind === 'datetime' &&
                        editor?.row &&
                        typeof rawValue === 'string' &&
                        /(?:Z|[+-]\d{2}:?\d{2})$/.test(rawValue) && (
                          <small>原值：{rawValue}；修改后按输入时间保存</small>
                        )}
                      {fieldErrors[key] && (
                        <span role="alert" className="er-table-data__field-error">
                          {fieldErrors[key]}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Modal>
      <Modal
        open={discardOpen}
        title="放弃本次编辑？"
        onOk={() => {
          setDiscardOpen(false);
          setEditor(null);
        }}
        onCancel={() => setDiscardOpen(false)}
        okText="放弃修改"
        cancelText="继续编辑"
      >
        <p>尚未保存的字段修改将丢弃。</p>
      </Modal>
    </section>
  );
}
