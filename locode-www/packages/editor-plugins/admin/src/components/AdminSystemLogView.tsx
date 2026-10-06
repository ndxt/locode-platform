import { adminText, useAdminLocale } from '../i18n';
import {
  App,
  Button,
  DatePicker,
  Form,
  Input,
  Popconfirm,
  Popover,
  Select,
  Spin,
  Table,
  Tooltip,
  type TableColumnsType,
} from 'antd';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { RotateCcw, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPluginBackendAccess } from '@shenbi/editor-plugin-api';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminInputEventValue } from '../admin-utils';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import { AdminPaginatedBlock } from '../block/AdminPaginatedBlock';
import { AdminUsersBlock } from '../block/AdminUsersBlock';
import type {
  AdminHostAction,
  AdminListPaginationState,
  AdminSystemLogFilters,
  AdminSystemLogRow,
  AdminSystemLogViewProps,
} from '../types';
import '../styles/admin-view.css';

const LOG_LEVEL_OPTIONS = [
  {
    get label() {
      return adminText('all');
    },
    value: '',
  },
  {
    get label() {
      return adminText('operationLogs');
    },
    value: '0',
  },
  {
    get label() {
      return adminText('errorLogs');
    },
    value: '1',
  },
];

const EMPTY_FILTERS: AdminSystemLogFilters = {
  userCode: '',
  optMethod: '',
  moduleId: '',
  logLevel: '',
  optTimeStart: '',
  optTimeEnd: '',
};

const DEFAULT_PAGE_SIZE = 20;

const INITIAL_PAGINATION: AdminListPaginationState = {
  current: 1,
  pageSize: DEFAULT_PAGE_SIZE,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickString(record: Record<string, unknown> | undefined, key: string): string {
  const value = record?.[key];
  return typeof value === 'string'
    ? value
    : value === undefined || value === null
      ? ''
      : String(value);
}

function unwrapPayload(value: unknown): unknown {
  if (isRecord(value) && Object.prototype.hasOwnProperty.call(value, 'code')) {
    return value.data;
  }
  return value;
}

function extractRows(value: unknown): Record<string, unknown>[] {
  const payload = unwrapPayload(value);
  if (Array.isArray(payload)) return payload.filter(isRecord);
  if (!isRecord(payload)) return [];
  for (const key of ['rows', 'objList', 'list', 'records', 'data']) {
    const rows = payload[key];
    if (Array.isArray(rows)) return rows.filter(isRecord);
  }
  return [];
}

function extractTotal(value: unknown, fallback: number): number {
  if (!isRecord(value)) return fallback;
  if (typeof value.total === 'number') return value.total;
  const pageDesc = isRecord(value.pageDesc) ? value.pageDesc : undefined;
  const total = pageDesc?.totalRows ?? pageDesc?.total ?? value.totalRows ?? value.rowCount;
  return typeof total === 'number' && Number.isFinite(total) ? total : fallback;
}

function normalizeLog(value: unknown): AdminSystemLogRow | undefined {
  if (!isRecord(value)) return undefined;
  const logId = pickString(value, 'logId').trim();
  if (!logId) return undefined;
  return {
    id: logId,
    logId,
    optTime: pickString(value, 'optTime'),
    logLevel: pickString(value, 'logLevel'),
    userName: pickString(value, 'userName'),
    optMethod: pickString(value, 'optMethod'),
    moduleId: pickString(value, 'moduleId'),
    optContent: pickString(value, 'optContent') || undefined,
    newValue: pickString(value, 'newValue') || undefined,
    optId: pickString(value, 'optId') || undefined,
    raw: { ...value },
  };
}

function normalizeDetail(value: unknown): AdminSystemLogRow | undefined {
  if (!isRecord(value)) return undefined;
  return normalizeLog(value);
}

function buildLogListQuery(filters: AdminSystemLogFilters): Record<string, unknown> {
  const query: Record<string, string> = {};
  if (filters.userCode.trim()) query.userCode = filters.userCode.trim();
  if (filters.optMethod.trim()) query.optMethod = filters.optMethod.trim();
  if (filters.moduleId.trim()) query.moduleId = filters.moduleId.trim();
  if (filters.logLevel) query.logLevel = filters.logLevel;
  if (filters.optTimeStart) query.optTime_ge = filters.optTimeStart;
  if (filters.optTimeEnd) query.optTime_lt = filters.optTimeEnd;
  return { query };
}

function formatLogTime(value: string): string {
  if (!value) return '';
  const time = dayjs(/^\d+$/.test(value) ? Number(value) : value);
  return time.isValid() ? time.format('YYYY-MM-DD HH:mm:ss') : value;
}

function formatLogLevel(value: string): string {
  if (value === '0') return adminText('operationLogs');
  if (value === '1') return adminText('errorLogs');
  return value || '-';
}

export function AdminSystemLogView({
  viewId: _viewId,
  pageModule,
  pluginContext,
  readOnly = false,
  invokeHostAction,
}: AdminSystemLogViewProps) {
  const locale = useAdminLocale();
  const { message } = App.useApp();
  const [logs, setLogs] = useState<AdminSystemLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [selectedLog, setSelectedLog] = useState<AdminSystemLogRow | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [filtersDraft, setFiltersDraft] = useState<AdminSystemLogFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AdminSystemLogFilters>(EMPTY_FILTERS);
  const [pagination, setPagination] = useState<AdminListPaginationState>(INITIAL_PAGINATION);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchDate, setBatchDate] = useState<Dayjs | null>(null);
  const [batchSum, setBatchSum] = useState(0);
  const [batchLoading, setBatchLoading] = useState(false);
  const [dateRange, setDateRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const invokeHostActionRef = useRef(invokeHostAction);
  const inFlightListKeyRef = useRef('');
  const loadedListKeyRef = useRef('');
  const listSequenceRef = useRef(0);
  const detailSequenceRef = useRef(0);
  pageModuleRef.current = pageModule;
  pluginContextRef.current = pluginContext;
  invokeHostActionRef.current = invokeHostAction;

  const invoke = useCallback(async (action: AdminHostAction, params?: Record<string, unknown>) => {
    if (invokeHostActionRef.current) return await invokeHostActionRef.current(action, params);
    return await invokeAdminHostAction(
      pluginContextRef.current,
      pageModuleRef.current,
      action,
      params,
    );
  }, []);

  const notifySuccess = useCallback(
    (content: string) => {
      void message.success(content);
    },
    [message],
  );

  const notifyWarning = useCallback(
    (content: string) => {
      void message.warning(content);
    },
    [message],
  );

  const loadLogs = useCallback(
    async (
      nextFilters: AdminSystemLogFilters = EMPTY_FILTERS,
      nextPagination: AdminListPaginationState = INITIAL_PAGINATION,
      force = false,
    ) => {
      const requestKey = JSON.stringify({ filters: nextFilters, pagination: nextPagination });
      if (
        !force &&
        (inFlightListKeyRef.current === requestKey || loadedListKeyRef.current === requestKey)
      ) {
        return;
      }
      // The completed key only represents the current successful table. Once another
      // request starts, it must not suppress a reset/retry to the previously loaded query.
      loadedListKeyRef.current = '';
      inFlightListKeyRef.current = requestKey;
      const sequence = ++listSequenceRef.current;
      setLoading(true);
      try {
        const result = await invoke('list', {
          ...buildLogListQuery(nextFilters),
          page: {
            pageNo: nextPagination.current,
            pageSize: nextPagination.pageSize,
          },
        });
        if (sequence !== listSequenceRef.current) return;
        if (!result.ok) {
          notifyWarning(result.reason ?? adminText('failedToLoadSystemLogs'));
          setLogs([]);
          setSelectedId('');
          setSelectedLog(null);
          setTotal(0);
          return;
        }
        const rows = extractRows(result.data)
          .map(normalizeLog)
          .filter((row): row is AdminSystemLogRow => Boolean(row));
        setLogs(rows);
        setSelectedLog(null);
        setTotal(extractTotal(result.data, rows.length));
        setSelectedId((current) =>
          rows.some((item) => item.id === current) ? current : (rows[0]?.id ?? ''),
        );
        loadedListKeyRef.current = requestKey;
      } finally {
        if (inFlightListKeyRef.current === requestKey) {
          inFlightListKeyRef.current = '';
        }
        if (sequence === listSequenceRef.current) setLoading(false);
      }
    },
    [invoke, notifyWarning],
  );

  useEffect(() => {
    void loadLogs(filters, pagination);
  }, [filters, loadLogs, pagination]);

  const loadDetail = useCallback(
    async (log: AdminSystemLogRow) => {
      const sequence = ++detailSequenceRef.current;
      setSelectedLog(null);
      setDetailLoading(true);
      try {
        const result = await invoke('detail', { logId: log.logId });
        if (sequence !== detailSequenceRef.current) return;
        if (!result.ok) {
          notifyWarning(result.reason ?? adminText('failedToLoadLogDetails'));
          return;
        }
        const payload = unwrapPayload(result.data);
        const detail = normalizeDetail(payload);
        if (detail) {
          setSelectedLog(detail);
        } else {
          setSelectedLog(log);
        }
      } finally {
        if (sequence === detailSequenceRef.current) setDetailLoading(false);
      }
    },
    [invoke, notifyWarning],
  );

  const handleSelectLog = useCallback((log: AdminSystemLogRow) => {
    setSelectedId(log.id);
  }, []);

  const applyFilters = useCallback(() => {
    const nextFilters = {
      ...filtersDraft,
      optTimeStart: dateRange?.[0] ? dateRange[0].format('YYYY-MM-DD') : '',
      optTimeEnd: dateRange?.[1] ? dateRange[1].add(1, 'day').format('YYYY-MM-DD') : '',
    };
    const nextPagination = { ...INITIAL_PAGINATION, pageSize: pagination.pageSize };
    setFilters(nextFilters);
    setPagination(nextPagination);
    void loadLogs(nextFilters, nextPagination, true);
  }, [filtersDraft, dateRange, loadLogs, pagination.pageSize]);

  const resetFilters = useCallback(() => {
    setFiltersDraft(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setPagination(INITIAL_PAGINATION);
    setDateRange(null);
    void loadLogs(EMPTY_FILTERS, INITIAL_PAGINATION, true);
  }, [loadLogs]);

  const handleBatchOpen = useCallback(async () => {
    const nextDate = dayjs().subtract(90, 'day');
    setBatchDate(nextDate);
    setBatchSum(0);
    setBatchLoading(true);
    try {
      const result = await invoke('list', {
        query: { logLevel: '0', optTimeEnd: nextDate.format('YYYY-MM-DD') },
        page: { pageNo: 1, pageSize: 1 },
      });
      if (result.ok) {
        setBatchSum(extractTotal(result.data, 0));
      }
    } finally {
      setBatchLoading(false);
    }
  }, [invoke]);

  const handleBatchDateChange = useCallback(
    async (nextDate: Dayjs | null) => {
      if (!nextDate) return;
      setBatchDate(nextDate);
      setBatchSum(0);
      setBatchLoading(true);
      try {
        const result = await invoke('list', {
          query: { logLevel: '0', optTimeEnd: nextDate.format('YYYY-MM-DD') },
          page: { pageNo: 1, pageSize: 1 },
        });
        if (result.ok) {
          setBatchSum(extractTotal(result.data, 0));
        }
      } finally {
        setBatchLoading(false);
      }
    },
    [invoke],
  );

  const handleBatchDelete = useCallback(async () => {
    if (!batchDate) return;
    const result = await invoke('deleteBatch', {
      beginDate: batchDate.format('YYYY-MM-DD'),
    });
    if (!result.ok) {
      notifyWarning(result.reason ?? adminText('bulkDeletionFailed'));
      return;
    }
    notifySuccess(adminText('bulkDeletionCompleted'));
    setBatchOpen(false);
    setBatchDate(null);
    setBatchSum(0);
    void loadLogs(filters, pagination, true);
  }, [batchDate, invoke, notifySuccess, notifyWarning, loadLogs, filters, pagination]);

  const logTableColumns = useMemo<TableColumnsType<AdminSystemLogRow>>(
    () => [
      {
        title: adminText('createdAt'),
        dataIndex: 'optTime',
        key: 'optTime',
        ellipsis: true,
        render: (value: string | undefined) => formatLogTime(value ?? ''),
      },
      {
        title: adminText('logLevel'),
        dataIndex: 'logLevel',
        key: 'logLevel',
        align: 'center',
        render: (value: string | undefined) => formatLogLevel(value ?? ''),
      },
      {
        title: adminText('operator'),
        dataIndex: 'userName',
        key: 'userName',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: adminText('operationMethod'),
        dataIndex: 'optMethod',
        key: 'optMethod',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: adminText('operationModule'),
        dataIndex: 'moduleId',
        key: 'moduleId',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
    ],
    [locale],
  );

  const activeLog = useMemo(
    () => selectedLog ?? logs.find((item) => item.id === selectedId) ?? null,
    [locale, selectedLog, logs, selectedId],
  );

  useEffect(() => {
    if (!selectedId) {
      ++detailSequenceRef.current;
      setSelectedLog(null);
      setDetailLoading(false);
      return;
    }
    const nextSelectedLog = logs.find((item) => item.id === selectedId);
    if (!nextSelectedLog) {
      return;
    }
    void loadDetail(nextSelectedLog);
  }, [loadDetail, logs, selectedId]);

  return (
    <section className="admin-page admin-management-page">
      <ResizableSplitPane>
        <div className="admin-catalog-list">
          <div className="admin-section-title">
            <span>{adminText('systemLog')}</span>
            <div className="admin-menu-tools">
              {!readOnly ? (
                <Popover
                  trigger="click"
                  open={batchOpen}
                  onOpenChange={(open) => {
                    setBatchOpen(open);
                    if (open) void handleBatchOpen();
                  }}
                  content={
                    <div className="admin-system-log-page__batch-popover">
                      <div className="admin-system-log-page__batch-row">
                        <span>{adminText('from')}</span>
                        <DatePicker
                          value={batchDate}
                          allowClear={false}
                          showToday={false}
                          size="small"
                          disabledDate={(current) =>
                            !!current && current > dayjs().subtract(90, 'day')
                          }
                          style={{ width: 130 }}
                          onChange={(nextDate) => void handleBatchDateChange(nextDate)}
                        />
                        <span>{adminText('before')}</span>
                      </div>
                      {batchDate ? (
                        <div className="admin-system-log-page__batch-info">
                          <span>
                            {adminText('total')}
                            {batchLoading ? '...' : batchSum} {adminText('logs')}
                          </span>
                          <Popconfirm
                            title={adminText('deleteLogsBeforeConfirm', {
                              date: batchDate.format('YYYY-MM-DD'),
                            })}
                            onConfirm={() => void handleBatchDelete()}
                          >
                            <Button size="small" danger disabled={batchSum === 0 || batchLoading}>
                              {adminText('delete')}
                            </Button>
                          </Popconfirm>
                        </div>
                      ) : null}
                    </div>
                  }
                >
                  <Tooltip title={adminText('deleteLogsInBulk')}>
                    <Button
                      size="small"
                      danger
                      className="admin-icon-button admin-icon-button--danger"
                      icon={<Trash2 size={14} />}
                    />
                  </Tooltip>
                </Popover>
              ) : null}
            </div>
          </div>

          <div className="admin-params-list">
            <AdminUsersBlock
              size="small"
              value={filtersDraft.userCode}
              pageModule={pageModule}
              pluginContext={pluginContext}
              topUnit={getPluginBackendAccess(pluginContext).topUnit}
              invokeHostAction={invokeHostAction}
              onChange={(nextValue) =>
                setFiltersDraft((prev) => ({ ...prev, userCode: nextValue }))
              }
            />
            <Input
              allowClear
              size="small"
              placeholder={adminText('operationMethod')}
              value={filtersDraft.optMethod}
              onChange={(event) =>
                setFiltersDraft((prev) => ({
                  ...prev,
                  optMethod: getAdminInputEventValue(event),
                }))
              }
              onPressEnter={applyFilters}
            />
            <Input
              allowClear
              size="small"
              placeholder={adminText('operationModule')}
              value={filtersDraft.moduleId}
              onChange={(event) =>
                setFiltersDraft((prev) => ({
                  ...prev,
                  moduleId: getAdminInputEventValue(event),
                }))
              }
              onPressEnter={applyFilters}
            />
            <Select
              size="small"
              placeholder={adminText('logLevel')}
              value={filtersDraft.logLevel || undefined}
              options={LOG_LEVEL_OPTIONS.map((option) => ({ ...option }))}
              onChange={(value) =>
                setFiltersDraft((prev) => ({
                  ...prev,
                  logLevel: String(value ?? ''),
                }))
              }
            />
            <DatePicker.RangePicker
              size="small"
              format="YYYY-MM-DD"
              value={dateRange}
              onChange={(dates) => setDateRange(dates as [Dayjs | null, Dayjs | null] | null)}
              style={{ gridColumn: '1 / -1' }}
            />
            <div className="admin-params__actions">
              <Button
                size="small"
                type="primary"
                icon={<Search size={14} />}
                onClick={applyFilters}
              >
                {adminText('search')}
              </Button>
              <Button size="small" icon={<RotateCcw size={14} />} onClick={resetFilters}>
                {adminText('reset')}
              </Button>
            </div>
          </div>

          <AdminPaginatedBlock
            paginationState={pagination}
            total={total}
            onPageChange={(nextPagination) => {
              setPagination(nextPagination);
              void loadLogs(filters, nextPagination);
            }}
          >
            {(paginationConfig) => (
              <Table
                className="admin-table--compact"
                size="small"
                rowKey="id"
                columns={logTableColumns}
                dataSource={logs}
                loading={loading}
                pagination={paginationConfig}
                tableLayout="fixed"
                scroll={{ y: '100%' }}
                locale={{
                  emptyText: loading ? adminText('loading') : adminText('emptyDataMessage'),
                }}
                rowClassName={(record) =>
                  selectedId === record.id ? 'admin-table__row--selected' : ''
                }
                onRow={(record) => ({
                  onClick: () => handleSelectLog(record),
                })}
                data-testid="system-log-table"
              />
            )}
          </AdminPaginatedBlock>
        </div>

        <div className="admin-detail-panel">
          <div className="admin-detail-summary">
            <span className="admin-detail-summary__title">{adminText('logDetails')}</span>
          </div>

          {activeLog ? (
            <div className="admin-detail-content">
              {detailLoading ? (
                <Spin />
              ) : (
                <Form layout="vertical" className="admin-form--compact admin-form--readonly">
                  <div className="admin-form__grid">
                    <div className="admin-form__grid__cols__2">
                      <Form.Item label={adminText('logId')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeLog.logId}
                          readOnly
                        />
                      </Form.Item>
                      <Form.Item label={adminText('operationTime')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={formatLogTime(activeLog.optTime)}
                          readOnly
                        />
                      </Form.Item>
                      <Form.Item label={adminText('logLevel')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={formatLogLevel(activeLog.logLevel)}
                          readOnly
                        />
                      </Form.Item>
                      <Form.Item label={adminText('operator')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeLog.userName}
                          readOnly
                        />
                      </Form.Item>
                      <Form.Item label={adminText('operationMethod')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeLog.optMethod}
                          readOnly
                        />
                      </Form.Item>
                      <Form.Item label={adminText('operationModule')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeLog.moduleId}
                          readOnly
                        />
                      </Form.Item>
                    </div>
                    <Form.Item label={adminText('operationInformation')}>
                      <Input.TextArea
                        className="admin-form__control admin-form__control--textarea admin-form__control--readonly"
                        readOnly
                        autoSize
                        value={`${activeLog.optContent ?? ''}${activeLog.newValue ? `\n\n${activeLog.newValue}` : ''}`}
                      />
                    </Form.Item>
                  </div>
                </Form>
              )}
            </div>
          ) : (
            <div className="admin-empty">{adminText('selectALogOnTheLeft')}</div>
          )}
        </div>
      </ResizableSplitPane>
    </section>
  );
}
