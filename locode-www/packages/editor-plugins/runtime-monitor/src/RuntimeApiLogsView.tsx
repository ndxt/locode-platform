import { Alert, Button, DatePicker, Empty, Input, Pagination, Spin } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { CheckCircle2, ChevronDown, RefreshCw, Search, XCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getPluginBackendAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import {
  getRuntimeApiLog,
  listRuntimeApiLogs,
  type RuntimeApiLogFilters,
} from './runtime-logs-api';
import './runtime-log-views.css';

const EMPTY_FILTERS: RuntimeApiLogFilters = {
  optApiId: '',
  beginTime: '',
  endTime: '',
  result: '',
};

function text(value: unknown): string {
  return value === undefined || value === null ? '' : String(value);
}

function formatTime(value: unknown): string {
  if (typeof value === 'string' && value.trim()) return value;
  const time = dayjs(value as string | number | undefined);
  return value && time.isValid() ? time.format('YYYY-MM-DD HH:mm:ss.SSS') : text(value) || '-';
}

function duration(log: Record<string, unknown>): string {
  if (typeof log.durationMillis === 'number' && log.durationMillis >= 0) {
    return `${log.durationMillis} ms`;
  }
  const begin = dayjs(log.runBeginTime as string | number | undefined);
  const end = dayjs(log.runEndTime as string | number | undefined);
  return log.runBeginTime && log.runEndTime && begin.isValid() && end.isValid()
    ? end.diff(begin) >= 0
      ? `${end.diff(begin)} ms`
      : '-'
    : '-';
}

function resultOf(log: Record<string, unknown>): 'success' | 'error' {
  return Number(log.errorPieces ?? 0) > 0 ? 'error' : 'success';
}

function StatusBadge({ status }: { status: 'success' | 'error' }) {
  return (
    <span className={`runtime-log-status runtime-log-status--${status}`}>
      {status === 'success' ? '成功' : '报错'}
    </span>
  );
}

export function RuntimeApiLogsView({ context }: { context: PluginContext }) {
  const backend = getPluginBackendAccess(context);
  return (
    <ApiLogsContent
      key={`${backend.topUnit ?? ''}:${backend.applicationId ?? ''}`}
      context={context}
    />
  );
}

function ApiLogsContent({ context }: { context: PluginContext }) {
  const [draftApiId, setDraftApiId] = useState('');
  const [dateRange, setDateRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [filters, setFilters] = useState<RuntimeApiLogFilters>(EMPTY_FILTERS);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [refreshKey, setRefreshKey] = useState(0);
  const [logs, setLogs] = useState<Record<string, unknown>[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof getRuntimeApiLog>>>();
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const contextRef = useRef(context);
  contextRef.current = context;

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    setSelectedId('');
    setDetail(undefined);
    void listRuntimeApiLogs(contextRef.current, filters, pageNo, pageSize)
      .then((page) => {
        if (!current) return;
        setLogs(page.rows);
        setTotal(page.total);
        setSelectedId(text(page.rows[0]?.logId));
      })
      .catch((cause: unknown) => {
        if (!current) return;
        setLogs([]);
        setTotal(0);
        setError(cause instanceof Error ? cause.message : '接口日志读取失败。');
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [filters, pageNo, pageSize, refreshKey]);

  useEffect(() => {
    let current = true;
    setDetail(undefined);
    setDetailError('');
    if (!selectedId) {
      setDetailLoading(false);
      return;
    }
    setDetailLoading(true);
    void getRuntimeApiLog(contextRef.current, selectedId)
      .then((nextDetail) => {
        if (current) setDetail(nextDetail);
      })
      .catch((cause: unknown) => {
        if (current) {
          setDetailError(cause instanceof Error ? cause.message : '日志详情读取失败。');
        }
      })
      .finally(() => {
        if (current) setDetailLoading(false);
      });
    return () => {
      current = false;
    };
  }, [selectedId, refreshKey]);

  const applyFilters = () => {
    setPageNo(1);
    setFilters((current) => ({
      ...current,
      optApiId: draftApiId,
      beginTime: dateRange?.[0]?.format('YYYY-MM-DD HH:mm:ss') ?? '',
      endTime: dateRange?.[1]?.format('YYYY-MM-DD HH:mm:ss') ?? '',
    }));
  };

  return (
    <section className="runtime-api-logs" aria-label="当前应用接口日志">
      <header className="runtime-api-logs__toolbar">
        <div>
          <strong>接口日志</strong>
          <span>当前应用的全部接口</span>
        </div>
        <Button
          size="small"
          icon={<RefreshCw size={14} />}
          onClick={() => setRefreshKey((v) => v + 1)}
        >
          刷新
        </Button>
      </header>
      {error ? <Alert type="error" title={error} showIcon /> : null}
      <ResizableSplitPane defaultLeftWidth={580} minLeftWidth={460} minRightWidth={360}>
        <aside className="runtime-api-logs__history">
          <div className="runtime-api-logs__filters">
            <strong>历史执行记录</strong>
            <div className="runtime-api-logs__query-row">
              <Input
                size="small"
                allowClear
                value={draftApiId}
                placeholder="接口 ID（可选）"
                aria-label="接口 ID"
                onChange={(event) => setDraftApiId(event.target.value)}
                onPressEnter={applyFilters}
              />
              <DatePicker.RangePicker
                size="small"
                showTime
                format="YYYY-MM-DD HH:mm:ss"
                value={dateRange}
                onChange={(range) => setDateRange(range)}
                style={{ width: '100%' }}
              />
            </div>
            <div className="runtime-api-logs__filter-row">
              <div className="runtime-api-logs__status-filters" aria-label="执行结果筛选">
                {(
                  [
                    ['', '全部'],
                    ['success', '成功'],
                    ['error', '报错'],
                  ] as const
                ).map(([result, label]) => (
                  <button
                    type="button"
                    key={result}
                    aria-pressed={filters.result === result}
                    className={filters.result === result ? 'is-active' : ''}
                    onClick={() => {
                      setPageNo(1);
                      setFilters((current) => ({ ...current, result }));
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <Button
                size="small"
                type="primary"
                icon={<Search size={14} />}
                onClick={applyFilters}
              >
                查询
              </Button>
              <Button
                size="small"
                onClick={() => {
                  setDraftApiId('');
                  setDateRange(null);
                  setFilters({ ...EMPTY_FILTERS });
                  setPageNo(1);
                }}
              >
                重置
              </Button>
            </div>
          </div>
          <div className="runtime-api-logs__row runtime-api-logs__row--heading">
            <span>执行时间</span>
            <span>接口 ID</span>
            <span>请求 ID</span>
            <span>状态</span>
            <span>耗时</span>
          </div>
          <div className="runtime-api-logs__records" aria-busy={loading}>
            {loading ? (
              <div className="runtime-api-logs__empty">
                <Spin size="small" />
              </div>
            ) : logs.length ? (
              logs.map((log) => (
                <button
                  key={text(log.logId)}
                  type="button"
                  aria-pressed={selectedId === text(log.logId)}
                  className={`runtime-api-logs__row ${selectedId === text(log.logId) ? 'is-selected' : ''}`}
                  onClick={() => setSelectedId(text(log.logId))}
                >
                  <span title={formatTime(log.runBeginTime)}>{formatTime(log.runBeginTime)}</span>
                  <span title={text(log.optApiId)}>{text(log.optApiId)}</span>
                  <span title={text(log.logId)}>{text(log.logId).slice(0, 12)}</span>
                  <StatusBadge status={resultOf(log)} />
                  <span>{duration(log)}</span>
                </button>
              ))
            ) : (
              <div className="runtime-api-logs__empty">暂无接口日志</div>
            )}
          </div>
          <div className="runtime-api-logs__pagination">
            <span>共 {total} 条</span>
            <Pagination
              size="small"
              simple
              current={pageNo}
              pageSize={pageSize}
              total={total}
              showSizeChanger
              pageSizeOptions={[10, 20, 50]}
              onChange={(page, size) => {
                setPageNo(size === pageSize ? page : 1);
                setPageSize(size);
              }}
            />
          </div>
        </aside>
        <main className="runtime-api-logs__detail">
          {detailLoading ? (
            <div className="runtime-api-logs__empty">
              <Spin />
            </div>
          ) : detailError ? (
            <Alert type="error" title={detailError} showIcon />
          ) : detail ? (
            <ApiLogDetail detail={detail} />
          ) : (
            <Empty description="请选择左侧日志" />
          )}
        </main>
      </ResizableSplitPane>
    </section>
  );
}

function ApiLogDetail({ detail }: { detail: Awaited<ReturnType<typeof getRuntimeApiLog>> }) {
  const { log, details } = detail;
  return (
    <>
      <section className="runtime-api-logs__card">
        <strong>基础信息</strong>
        <dl className="runtime-api-logs__info">
          <div>
            <dt>接口 ID</dt>
            <dd>{text(log.optApiId)}</dd>
          </div>
          <div>
            <dt>执行时间</dt>
            <dd>{formatTime(log.runBeginTime)}</dd>
          </div>
          <div>
            <dt>总耗时</dt>
            <dd>{duration(log)}</dd>
          </div>
          <div>
            <dt>结束时间</dt>
            <dd>{formatTime(log.runEndTime)}</dd>
          </div>
          <div>
            <dt>请求 ID</dt>
            <dd>{text(log.logId)}</dd>
          </div>
          <div>
            <dt>执行关联 ID</dt>
            <dd>{text(log.runId) || '-'}</dd>
          </div>
          <div>
            <dt>状态</dt>
            <dd>
              <StatusBadge status={resultOf(log)} />
            </dd>
          </div>
          <div>
            <dt>成功条数</dt>
            <dd>{text(log.successPieces)}</dd>
          </div>
          <div>
            <dt>失败条数</dt>
            <dd>{text(log.errorPieces)}</dd>
          </div>
          <div>
            <dt>请求方地址</dt>
            <dd>{text(log.requestIp) || '-'}</dd>
          </div>
        </dl>
        <details className="runtime-api-logs__data-block">
          <summary>
            请求参数 <ChevronDown size={13} />
          </summary>
          <pre>{text(log.requestParams) || '无请求参数'}</pre>
        </details>
        {log.otherMessage ? (
          <pre className="runtime-api-logs__message">{text(log.otherMessage)}</pre>
        ) : null}
      </section>
      <div className="runtime-api-logs__steps">
        {details.length ? (
          details.map((step, index) => {
            const status = resultOf(step);
            const Icon = status === 'error' ? XCircle : CheckCircle2;
            return (
              <details
                key={`${text(step.optNodeId)}:${index}`}
                className="runtime-api-logs__card"
                open={status === 'error'}
              >
                <summary className="runtime-api-logs__step">
                  <Icon size={15} className={`runtime-api-logs__step-icon--${status}`} />
                  <strong>
                    {text(step.stepNo) || index + 1}. {text(step.logType) || text(step.optNodeId)}
                  </strong>
                  <span>{duration(step)}</span>
                  <ChevronDown size={14} />
                </summary>
                <div className="runtime-api-logs__step-info">
                  <span>节点 {text(step.optNodeId) || '-'}</span>
                  <span>
                    成功 {text(step.successPieces)} / 失败 {text(step.errorPieces)}
                  </span>
                </div>
                <pre>{text(step.logInfo) || '暂无明细信息'}</pre>
              </details>
            );
          })
        ) : (
          <Empty description="暂无执行步骤明细" />
        )}
      </div>
    </>
  );
}
