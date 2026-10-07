import { useDisplayMessageState } from '@shenbi/i18n';
import { i18n } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { Alert, Button, DatePicker, Empty, Input, InputNumber, Pagination, Spin } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { CheckCircle2, ChevronDown, RefreshCw, Search, XCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getPluginBackendAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import {
  getRuntimeApiLog,
  logDurationFilters,
  listRuntimeApiLogs,
  MAX_API_LOG_DURATION,
  type RuntimeApiLogFilters,
} from './runtime-logs-api';
import './runtime-log-views.css';

const EMPTY_FILTERS: RuntimeApiLogFilters = {
  optApiId: '',
  beginTime: '',
  endTime: '',
  minDuration: null,
  maxDuration: null,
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
  return Number.isInteger(log.runDuringTime) && Number(log.runDuringTime) >= 0
    ? `${log.runDuringTime} ms`
    : '-';
}

function stepDuration(log: Record<string, unknown>): string {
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
  useCurrentLocale();
  return (
    <span className={`runtime-log-status runtime-log-status--${status}`}>
      {status === 'success'
        ? i18n.t('status.success', { ns: 'pluginRuntimeMonitor' })
        : i18n.t('status.error', { ns: 'pluginRuntimeMonitor' })}
    </span>
  );
}

export function RuntimeApiLogsView({
  context,
  fixedOptApiId,
}: {
  context: PluginContext;
  fixedOptApiId?: string;
}) {
  useCurrentLocale();
  const backend = getPluginBackendAccess(context);
  return (
    <ApiLogsContent
      key={`${backend.topUnit ?? ''}:${backend.applicationId ?? ''}:${fixedOptApiId ?? ''}`}
      context={context}
      {...(fixedOptApiId ? { fixedOptApiId } : {})}
    />
  );
}

function ApiLogsContent({
  context,
  fixedOptApiId,
}: {
  context: PluginContext;
  fixedOptApiId?: string;
}) {
  useCurrentLocale();
  const [draftApiId, setDraftApiId] = useState('');
  const [dateRange, setDateRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [minDuration, setMinDuration] = useState<number | null>(null);
  const [maxDuration, setMaxDuration] = useState<number | null>(null);
  const [filterError, setFilterError] = useDisplayMessageState();
  const [filters, setFilters] = useState<RuntimeApiLogFilters>(EMPTY_FILTERS);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [refreshKey, setRefreshKey] = useState(0);
  const [logs, setLogs] = useState<Record<string, unknown>[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useDisplayMessageState();
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof getRuntimeApiLog>>>();
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useDisplayMessageState();
  const contextRef = useRef(context);
  contextRef.current = context;

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    setSelectedId('');
    setDetail(undefined);
    void listRuntimeApiLogs(contextRef.current, filters, pageNo, pageSize, fixedOptApiId)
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
        setError(
          cause instanceof Error
            ? cause.message
            : i18n.t('errors.apiRead', { ns: 'pluginRuntimeMonitor' }),
        );
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [filters, pageNo, pageSize, refreshKey, fixedOptApiId]);

  useEffect(() => {
    let current = true;
    setDetail(undefined);
    setDetailError('');
    if (!selectedId) {
      setDetailLoading(false);
      return;
    }
    setDetailLoading(true);
    void getRuntimeApiLog(contextRef.current, selectedId, fixedOptApiId)
      .then((nextDetail) => {
        if (current) setDetail(nextDetail);
      })
      .catch((cause: unknown) => {
        if (current) {
          setDetailError(
            cause instanceof Error
              ? cause.message
              : i18n.t('errors.detailRead', { ns: 'pluginRuntimeMonitor' }),
          );
        }
      })
      .finally(() => {
        if (current) setDetailLoading(false);
      });
    return () => {
      current = false;
    };
  }, [selectedId, refreshKey, fixedOptApiId]);

  const applyFilters = () => {
    try {
      logDurationFilters({ minDuration, maxDuration });
    } catch (cause) {
      setFilterError(cause instanceof Error ? () => cause.message : '');
      return;
    }
    setFilterError('');
    setPageNo(1);
    setFilters((current) => ({
      ...current,
      optApiId: fixedOptApiId ?? draftApiId,
      beginTime: dateRange?.[0]?.format('YYYY-MM-DD HH:mm:ss') ?? '',
      endTime: dateRange?.[1]?.format('YYYY-MM-DD HH:mm:ss') ?? '',
      minDuration,
      maxDuration,
    }));
  };

  return (
    <section
      className={`runtime-api-logs${fixedOptApiId ? ' runtime-api-logs--file' : ''}`}
      aria-label={i18n.t(fixedOptApiId ? 'logs.currentApi' : 'logs.currentApplication', {
        ns: 'pluginRuntimeMonitor',
      })}
    >
      <header className="runtime-api-logs__toolbar">
        <div>
          <strong>{i18n.t('logs.api', { ns: 'pluginRuntimeMonitor' })}</strong>
          <span>
            {fixedOptApiId
              ? i18n.t('logs.onlyApi', { ns: 'pluginRuntimeMonitor', id: fixedOptApiId })
              : i18n.t('logs.allApis', { ns: 'pluginRuntimeMonitor' })}
          </span>
        </div>
        <Button
          size="small"
          icon={<RefreshCw size={14} />}
          onClick={() => setRefreshKey((v) => v + 1)}
        >
          {i18n.t('refresh', { ns: 'common' })}
        </Button>
      </header>
      {error ? <Alert type="error" title={error} showIcon /> : null}
      <ResizableSplitPane defaultLeftWidth={580} minLeftWidth={460} minRightWidth={360}>
        <aside className="runtime-api-logs__history">
          <div className="runtime-api-logs__filters">
            <strong>{i18n.t('logs.history', { ns: 'pluginRuntimeMonitor' })}</strong>
            <div className="runtime-api-logs__query-row">
              <Input
                size="small"
                allowClear={!fixedOptApiId}
                readOnly={Boolean(fixedOptApiId)}
                value={fixedOptApiId ?? draftApiId}
                placeholder={i18n.t('filters.apiIdPlaceholder', { ns: 'pluginRuntimeMonitor' })}
                aria-label={i18n.t('fields.apiId', { ns: 'pluginRuntimeMonitor' })}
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
            <div className="runtime-api-logs__duration-row">
              <span>{i18n.t('filters.duration', { ns: 'pluginRuntimeMonitor' })}</span>
              <InputNumber
                size="small"
                min={0}
                max={MAX_API_LOG_DURATION}
                precision={0}
                value={minDuration}
                placeholder={i18n.t('filters.minDuration', { ns: 'pluginRuntimeMonitor' })}
                aria-label={i18n.t('filters.minDuration', { ns: 'pluginRuntimeMonitor' })}
                onChange={setMinDuration}
                onPressEnter={applyFilters}
              />
              <span>~</span>
              <InputNumber
                size="small"
                min={0}
                max={MAX_API_LOG_DURATION}
                precision={0}
                value={maxDuration}
                placeholder={i18n.t('filters.maxDuration', { ns: 'pluginRuntimeMonitor' })}
                aria-label={i18n.t('filters.maxDuration', { ns: 'pluginRuntimeMonitor' })}
                onChange={setMaxDuration}
                onPressEnter={applyFilters}
              />
            </div>
            {filterError ? <Alert type="error" title={filterError} showIcon /> : null}
            <div className="runtime-api-logs__filter-row">
              <div
                className="runtime-api-logs__status-filters"
                aria-label={i18n.t('filters.results', { ns: 'pluginRuntimeMonitor' })}
              >
                {(
                  [
                    ['', i18n.t('filters.all', { ns: 'pluginRuntimeMonitor' })],
                    ['success', i18n.t('status.success', { ns: 'pluginRuntimeMonitor' })],
                    ['error', i18n.t('status.error', { ns: 'pluginRuntimeMonitor' })],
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
                {i18n.t('actions.query', { ns: 'pluginRuntimeMonitor' })}
              </Button>
              <Button
                size="small"
                onClick={() => {
                  setDraftApiId('');
                  setDateRange(null);
                  setMinDuration(null);
                  setMaxDuration(null);
                  setFilterError('');
                  setFilters({ ...EMPTY_FILTERS });
                  setPageNo(1);
                }}
              >
                {i18n.t('actions.reset', { ns: 'pluginRuntimeMonitor' })}
              </Button>
            </div>
          </div>
          <div className="runtime-api-logs__row runtime-api-logs__row--heading">
            <span>{i18n.t('fields.executionTime', { ns: 'pluginRuntimeMonitor' })}</span>
            <span>{i18n.t('fields.apiId', { ns: 'pluginRuntimeMonitor' })}</span>
            <span>{i18n.t('fields.requestId', { ns: 'pluginRuntimeMonitor' })}</span>
            <span>{i18n.t('fields.status', { ns: 'pluginRuntimeMonitor' })}</span>
            <span>{i18n.t('fields.duration', { ns: 'pluginRuntimeMonitor' })}</span>
          </div>
          <div className="runtime-api-logs__records" aria-busy={loading}>
            {loading ? (
              <div className="runtime-api-logs__empty">
                <Spin size="small" />
              </div>
            ) : error ? null : logs.length ? (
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
              <div className="runtime-api-logs__empty">
                {i18n.t('empty.apiLogs', { ns: 'pluginRuntimeMonitor' })}
              </div>
            )}
          </div>
          {!error ? (
            <div className="runtime-api-logs__pagination">
              <span>
                {i18n.t('pagination.total', { ns: 'pluginRuntimeMonitor', count: total })}
              </span>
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
          ) : null}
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
            <Empty description={i18n.t('empty.selectLog', { ns: 'pluginRuntimeMonitor' })} />
          )}
        </main>
      </ResizableSplitPane>
    </section>
  );
}

function ApiLogDetail({ detail }: { detail: Awaited<ReturnType<typeof getRuntimeApiLog>> }) {
  useCurrentLocale();
  const { log, details } = detail;
  return (
    <>
      <section className="runtime-api-logs__card">
        <strong>{i18n.t('detail.basic', { ns: 'pluginRuntimeMonitor' })}</strong>
        <dl className="runtime-api-logs__info">
          <div>
            <dt>{i18n.t('fields.apiId', { ns: 'pluginRuntimeMonitor' })}</dt>
            <dd>{text(log.optApiId)}</dd>
          </div>
          <div>
            <dt>{i18n.t('fields.executionTime', { ns: 'pluginRuntimeMonitor' })}</dt>
            <dd>{formatTime(log.runBeginTime)}</dd>
          </div>
          <div>
            <dt>{i18n.t('fields.totalDuration', { ns: 'pluginRuntimeMonitor' })}</dt>
            <dd>{duration(log)}</dd>
          </div>
          <div>
            <dt>{i18n.t('fields.requestId', { ns: 'pluginRuntimeMonitor' })}</dt>
            <dd>{text(log.logId)}</dd>
          </div>
          <div>
            <dt>{i18n.t('fields.runId', { ns: 'pluginRuntimeMonitor' })}</dt>
            <dd>{text(log.runId) || '-'}</dd>
          </div>
          <div>
            <dt>{i18n.t('fields.status', { ns: 'pluginRuntimeMonitor' })}</dt>
            <dd>
              <StatusBadge status={resultOf(log)} />
            </dd>
          </div>
          <div>
            <dt>{i18n.t('fields.successCount', { ns: 'pluginRuntimeMonitor' })}</dt>
            <dd>{text(log.successPieces)}</dd>
          </div>
          <div>
            <dt>{i18n.t('fields.errorCount', { ns: 'pluginRuntimeMonitor' })}</dt>
            <dd>{text(log.errorPieces)}</dd>
          </div>
          <div>
            <dt>{i18n.t('fields.requestIp', { ns: 'pluginRuntimeMonitor' })}</dt>
            <dd>{text(log.requestIp) || '-'}</dd>
          </div>
        </dl>
        <details className="runtime-api-logs__data-block">
          <summary>
            {i18n.t('detail.requestParams', { ns: 'pluginRuntimeMonitor' })}
            <ChevronDown size={13} />
          </summary>
          <pre>
            {text(log.requestParams) ||
              i18n.t('empty.requestParams', { ns: 'pluginRuntimeMonitor' })}
          </pre>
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
                  <span>{stepDuration(step)}</span>
                  <ChevronDown size={14} />
                </summary>
                <div className="runtime-api-logs__step-info">
                  <span>
                    {i18n.t('detail.node', {
                      ns: 'pluginRuntimeMonitor',
                      id: text(step.optNodeId) || '-',
                    })}
                  </span>
                  <span>
                    {i18n.t('detail.counts', {
                      ns: 'pluginRuntimeMonitor',
                      success: text(step.successPieces),
                      failed: text(step.errorPieces),
                    })}
                  </span>
                </div>
                <pre>
                  {text(step.logInfo) || i18n.t('empty.stepInfo', { ns: 'pluginRuntimeMonitor' })}
                </pre>
              </details>
            );
          })
        ) : (
          <Empty description={i18n.t('empty.steps', { ns: 'pluginRuntimeMonitor' })} />
        )}
      </div>
    </>
  );
}
