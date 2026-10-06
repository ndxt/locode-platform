import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, FileText, RefreshCw, Table2, Trash2 } from 'lucide-react';
import {
  aiRequestLogsToCsv,
  buildAiUsageDashboard,
  buildAiUsageFilterOptions,
  calculateAiUsageCredits,
  formatCost,
  filterAiRequestLogs,
  formatCredits,
  formatDateTime,
  formatMultiplier,
  formatNumber,
  formatPercent,
  inputMissTokensForRecord,
  secondsValue,
  sortAiRequestDetails,
  statusText,
  type AiUsageRangePreset,
} from './usage-data';
import { type AiUsageStore, type AiUsageStoreSnapshot, useAiUsageStore } from './ai-usage-store';
import type { AiUsageLogRecord } from './types';

const RANGE_PRESETS: Array<{ value: AiUsageRangePreset; label: string }> = [
  { value: 'today', label: '今日' },
  { value: 'yesterday', label: '昨日' },
  { value: 'last7Days', label: '近7天' },
  { value: 'last30Days', label: '近30天' },
  { value: 'thisMonth', label: '本月' },
  { value: 'lastMonth', label: '上月' },
  { value: 'custom', label: '自定义' },
];

const PAGE_SIZE = 20;
const CHART_COLORS = ['#2f7bf6', '#31b77a', '#f5a524', '#8b5cf6', '#64748b', '#ef4444'];
const USAGE_TABS = [
  { id: 'stats', label: '请求统计', icon: BarChart3 },
  { id: 'details', label: '请求明细', icon: Table2 },
] as const;
type AiUsageTab = (typeof USAGE_TABS)[number]['id'];

export function AiUsageStatsView({ store }: { store: AiUsageStore }): React.ReactElement {
  const snapshot = useAiUsageStore(store);
  const [activeTab, setActiveTab] = useState<AiUsageTab>('stats');
  const filteredRecords = useMemo(
    () => filterAiRequestLogs(snapshot.records, snapshot.filters),
    [snapshot.records, snapshot.filters],
  );
  const dashboard = useMemo(() => buildAiUsageDashboard(filteredRecords), [filteredRecords]);
  const details = useMemo(() => sortAiRequestDetails(filteredRecords), [filteredRecords]);
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(details.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = details.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    void store.loadRecords();
  }, [store]);

  useEffect(() => {
    setPage(1);
  }, [snapshot.filters, details.length]);

  return (
    <AiUsagePageFrame store={store} snapshot={snapshot} filteredRecords={filteredRecords}>
      <AiUsageFilters store={store} snapshot={snapshot} />
      <div className="ai-usage-page__tabs" role="tablist" aria-label="AI 使用统计内容">
        {USAGE_TABS.map((tab, index) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`ai-usage-tab-${tab.id}`}
              aria-selected={activeTab === tab.id}
              aria-controls={`ai-usage-content-${tab.id}`}
              tabIndex={activeTab === tab.id ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const nextIndex =
                  event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? USAGE_TABS.length - 1
                      : (index + (event.key === 'ArrowRight' ? 1 : -1) + USAGE_TABS.length) %
                        USAGE_TABS.length;
                const nextTab = USAGE_TABS[nextIndex];
                if (nextTab) {
                  setActiveTab(nextTab.id);
                  document.getElementById(`ai-usage-tab-${nextTab.id}`)?.focus();
                }
              }}
            >
              <Icon size={15} />
              {tab.label}
            </button>
          );
        })}
      </div>
      <section
        id={`ai-usage-content-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`ai-usage-tab-${activeTab}`}
        tabIndex={0}
      >
        {activeTab === 'stats' ? (
          <StatsContent dashboard={dashboard} />
        ) : (
          <DetailsContent
            rows={pageRows}
            total={details.length}
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
          />
        )}
      </section>
    </AiUsagePageFrame>
  );
}

function AiUsageFilters({
  store,
  snapshot,
}: {
  store: AiUsageStore;
  snapshot: AiUsageStoreSnapshot;
}): React.ReactElement {
  const { filters, records, loading } = snapshot;
  const filterOptions = useMemo(() => buildAiUsageFilterOptions(records), [records]);

  return (
    <section className="ai-usage-page__filters" aria-label="AI 使用统计筛选">
      <div className="ai-usage-page__range-filter">
        <span className="ai-usage-page__filter-label">时间范围</span>
        <div className="ai-usage-page__presets">
          {RANGE_PRESETS.map((preset) => (
            <button
              key={preset.value}
              type="button"
              aria-pressed={filters.preset === preset.value}
              onClick={() => store.setPreset(preset.value)}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="ai-usage-page__date-range">
          <input
            type="date"
            aria-label="开始日期"
            value={filters.startDate}
            onChange={(event) =>
              store.setFilters((current) => ({
                ...current,
                preset: 'custom',
                startDate: event.target.value,
              }))
            }
          />
          <span>至</span>
          <input
            type="date"
            aria-label="结束日期"
            value={filters.endDate}
            onChange={(event) =>
              store.setFilters((current) => ({
                ...current,
                preset: 'custom',
                endDate: event.target.value,
              }))
            }
          />
        </div>
      </div>
      <div className="ai-usage-page__filter-fields">
        <label>
          模型供应商
          <select
            value={filters.provider}
            onChange={(event) =>
              store.setFilters((current) => ({ ...current, provider: event.target.value }))
            }
          >
            <option value="">全部供应商</option>
            {filterOptions.providers.map((provider) => (
              <option key={provider} value={provider}>
                {provider}
              </option>
            ))}
          </select>
        </label>
        <label>
          模型名称
          <select
            value={filters.model}
            onChange={(event) =>
              store.setFilters((current) => ({ ...current, model: event.target.value }))
            }
          >
            <option value="">全部模型</option>
            {filterOptions.models.map((model) => (
              <option key={model} value={model}>
                {model}
              </option>
            ))}
          </select>
        </label>
        <label>
          请求状态
          <select
            value={filters.status}
            onChange={(event) =>
              store.setFilters((current) => ({ ...current, status: event.target.value }))
            }
          >
            <option value="">全部状态</option>
            {filterOptions.statuses.map((status) => (
              <option key={status} value={status}>
                {statusText(status)}
              </option>
            ))}
          </select>
        </label>
        <label>
          倍率
          <select
            value={filters.multiplier}
            onChange={(event) =>
              store.setFilters((current) => ({ ...current, multiplier: event.target.value }))
            }
          >
            <option value="">全部倍率</option>
            {filterOptions.multipliers.map((multiplier) => (
              <option key={multiplier} value={multiplier}>
                {formatMultiplier(multiplier)}x
              </option>
            ))}
          </select>
        </label>
        <div className="ai-usage-page__filter-actions">
          <button type="button" onClick={() => store.resetFilters()}>
            重置
          </button>
          <button
            type="button"
            className="is-primary"
            disabled={loading}
            onClick={() => void store.loadRecords({ force: true })}
          >
            查询
          </button>
        </div>
      </div>
    </section>
  );
}

function AiUsagePageFrame({
  store,
  snapshot,
  filteredRecords,
  children,
}: {
  store: AiUsageStore;
  snapshot: AiUsageStoreSnapshot;
  filteredRecords: AiUsageLogRecord[];
  children: React.ReactNode;
}): React.ReactElement {
  const exportCsv = () => {
    const csv = `\uFEFF${aiRequestLogsToCsv(filteredRecords)}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ai-usage-${snapshot.filters.startDate || 'all'}-${
      snapshot.filters.endDate || 'all'
    }.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };
  const handleDeleteLogs = () => {
    const ids = filteredRecords.map((record) => record.id);
    if (ids.length === 0) {
      return;
    }
    const ok = window.confirm(`确定删除当前筛选的 ${ids.length} 条 AI 请求日志？此操作不可恢复。`);
    if (!ok) {
      return;
    }
    void store.deleteLogs(ids);
  };
  const deleteDisabled =
    filteredRecords.length === 0 ||
    snapshot.loading ||
    snapshot.deleting ||
    !snapshot.canDeleteLogs;

  return (
    <div className="ai-usage-page">
      <header className="ai-usage-page__header">
        <div>
          <h2>AI 使用统计</h2>
          <p>查看各供应商、模型的请求用量、费用和明细</p>
        </div>
        <div className="ai-usage-page__header-actions">
          <button
            type="button"
            onClick={() => void store.loadRecords({ force: true })}
            disabled={snapshot.loading}
            title="刷新"
          >
            <RefreshCw size={14} />
            刷新
          </button>
          <button type="button" onClick={exportCsv} disabled={filteredRecords.length === 0}>
            <Download size={14} />
            导出
          </button>
          <button
            type="button"
            className="is-danger"
            onClick={handleDeleteLogs}
            disabled={deleteDisabled}
            title={snapshot.canDeleteLogs ? '删除当前筛选日志' : '当前数据源不支持删除日志'}
          >
            <Trash2 size={14} />
            删除日志
          </button>
          <span>{snapshot.updatedAt ? `数据更新时间：${snapshot.updatedAt}` : '暂无更新时间'}</span>
        </div>
      </header>

      {snapshot.error ? <div className="ai-usage-page__error">{snapshot.error}</div> : null}
      {snapshot.loading ? (
        <div className="ai-usage-page__loading">正在读取 AI 使用日志...</div>
      ) : null}
      {snapshot.deleting ? (
        <div className="ai-usage-page__loading">正在删除 AI 使用日志...</div>
      ) : null}
      {children}
    </div>
  );
}

function StatsContent({
  dashboard,
}: {
  dashboard: ReturnType<typeof buildAiUsageDashboard>;
}): React.ReactElement {
  const { totals } = dashboard;
  return (
    <>
      <div className="ai-usage-page__cards">
        <MetricCard title="总请求数" value={formatNumber(totals.requestCount)} suffix="次" />
        <MetricCard title="总输入 Tokens" value={formatNumber(totals.inputTokens)} />
        <MetricCard title="总输出 Tokens" value={formatNumber(totals.outputTokens)} />
        <MetricCard title="总 In-Cache Tokens" value={formatNumber(totals.inputCacheTokens)} />
        <MetricCard title="总 Credits" value={formatCredits(totals.credits)} />
        <MetricCard
          title="总费用"
          value={totals.costRecordCount > 0 ? formatCost(totals.totalCost, totals.currency) : '-'}
        />
        <MetricCard
          title="非缓存输入费用"
          value={
            totals.costRecordCount > 0 ? formatCost(totals.inputMissCost, totals.currency) : '-'
          }
        />
        <MetricCard
          title="缓存输入费用"
          value={
            totals.costRecordCount > 0 ? formatCost(totals.inputCacheCost, totals.currency) : '-'
          }
        />
        <MetricCard
          title="输出费用"
          value={totals.costRecordCount > 0 ? formatCost(totals.outputCost, totals.currency) : '-'}
        />
        <MetricCard title="成功率" value={formatPercent(totals.successRate)} />
      </div>
      <div className="ai-usage-page__charts">
        <section className="ai-usage-page__chart-panel ai-usage-page__chart-panel--donut">
          <h3>各模型请求数占比</h3>
          <DonutChart slices={dashboard.modelSlices} total={totals.requestCount} />
        </section>
        <section className="ai-usage-page__chart-panel ai-usage-page__chart-panel--trend">
          <h3>按时间趋势（每日）</h3>
          <TrendChart points={dashboard.trend} />
        </section>
      </div>
    </>
  );
}

function MetricCard({
  title,
  value,
  suffix,
}: {
  title: string;
  value: string;
  suffix?: string;
}): React.ReactElement {
  return (
    <div className="ai-usage-page__metric-card">
      <span>{title}</span>
      <strong>
        {value}
        {suffix ? <small>{suffix}</small> : null}
      </strong>
    </div>
  );
}

function DonutChart({
  slices,
  total,
}: {
  slices: ReturnType<typeof buildAiUsageDashboard>['modelSlices'];
  total: number;
}): React.ReactElement {
  if (total === 0) return <EmptyChart text="暂无请求数据" icon={<FileText size={18} />} />;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const visibleSlices = slices.slice(0, 6);

  return (
    <div className="ai-usage-page__donut-layout">
      <svg viewBox="0 0 140 140" className="ai-usage-page__donut" aria-hidden="true">
        <circle cx="70" cy="70" r={radius} fill="none" stroke="#edf2f7" strokeWidth="18" />
        {visibleSlices.map((slice, index) => {
          const length = (slice.requestCount / total) * circumference;
          const dashArray = `${length} ${circumference - length}`;
          const dashOffset = -offset;
          offset += length;
          return (
            <circle
              key={slice.key}
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke={CHART_COLORS[index % CHART_COLORS.length]}
              strokeWidth="18"
              strokeDasharray={dashArray}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 70 70)"
            />
          );
        })}
        <text x="70" y="66" textAnchor="middle" className="ai-usage-page__donut-label">
          总请求数
        </text>
        <text x="70" y="86" textAnchor="middle" className="ai-usage-page__donut-value">
          {formatNumber(total)}
        </text>
      </svg>
      <div className="ai-usage-page__legend">
        {visibleSlices.map((slice, index) => (
          <div key={slice.key}>
            <i style={{ backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }} />
            <span title={modelLabel(slice.provider, slice.model)}>
              {modelLabel(slice.provider, slice.model)}
            </span>
            <strong>{formatPercent(slice.requestCount / total)}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

function TrendChart({
  points,
}: {
  points: ReturnType<typeof buildAiUsageDashboard>['trend'];
}): React.ReactElement {
  if (points.length === 0) return <EmptyChart text="暂无趋势数据" icon={<BarChart3 size={18} />} />;
  const maxValue = Math.max(
    1,
    ...points.flatMap((point) => [point.requestCount, point.inputTokens, point.outputTokens]),
  );
  return (
    <div className="ai-usage-page__trend-wrap">
      <div className="ai-usage-page__trend-legend" aria-label="趋势图图例">
        <span>
          <i className="is-requests" />
          请求数
        </span>
        <span>
          <i className="is-input" />
          输入 Tokens
        </span>
        <span>
          <i className="is-output" />
          输出 Tokens
        </span>
      </div>
      <div className="ai-usage-page__trend">
        {points.map((point) => (
          <div key={point.date} className="ai-usage-page__trend-day" title={point.date}>
            <span
              className="is-requests"
              style={{ height: `${Math.max(4, (point.requestCount / maxValue) * 100)}%` }}
            />
            <span
              className="is-input"
              style={{ height: `${Math.max(4, (point.inputTokens / maxValue) * 100)}%` }}
            />
            <span
              className="is-output"
              style={{ height: `${Math.max(4, (point.outputTokens / maxValue) * 100)}%` }}
            />
            <small>{point.date.slice(5)}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyChart({ text, icon }: { text: string; icon?: React.ReactNode }): React.ReactElement {
  return (
    <div className="ai-usage-page__empty-chart">
      {icon}
      <span>{text}</span>
    </div>
  );
}

function DetailsContent({
  rows,
  total,
  page,
  totalPages,
  onPageChange,
}: {
  rows: AiUsageLogRecord[];
  total: number;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}): React.ReactElement {
  return (
    <section className="ai-usage-page__details">
      <div className="ai-usage-page__table-wrap">
        <table>
          <thead>
            <tr>
              <th>时间</th>
              <th>供应商</th>
              <th>模型</th>
              <th>首字事件时间(s)</th>
              <th>总时间(s)</th>
              <th>是否流式</th>
              <th>输入 Tokens</th>
              <th>非缓存输入 Tokens</th>
              <th>输出 Tokens</th>
              <th>In-Cache Tokens</th>
              <th>非缓存输入费用</th>
              <th>缓存输入费用</th>
              <th>输出费用</th>
              <th>总费用</th>
              <th>计费模型</th>
              <th>生成时间(s)</th>
              <th>状态</th>
              <th>倍率</th>
              <th>Credits</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={19} className="ai-usage-page__empty-cell">
                  暂无请求明细
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td>{formatDateTime(row.startedAt)}</td>
                  <td>{row.provider ?? '-'}</td>
                  <td>{row.model ?? '-'}</td>
                  <td>{secondsValue(row.firstTokenLatencyMs)}</td>
                  <td>{secondsValue(row.durationMs)}</td>
                  <td>
                    <span className={row.streamed ? 'is-yes' : 'is-no'}>
                      {row.streamed ? '是' : '否'}
                    </span>
                  </td>
                  <td>{formatNumber(row.inputTokens)}</td>
                  <td>{formatNumber(inputMissTokensForRecord(row))}</td>
                  <td>{formatNumber(row.outputTokens)}</td>
                  <td>{formatNumber(row.inputCacheTokens)}</td>
                  <td>{formatCost(row.inputMissCost, row.currency)}</td>
                  <td>{formatCost(row.inputCacheCost, row.currency)}</td>
                  <td>{formatCost(row.outputCost, row.currency)}</td>
                  <td>{formatCost(row.totalCost, row.currency)}</td>
                  <td>{row.pricingMatchedModel ?? '-'}</td>
                  <td>
                    {row.firstTokenLatencyMs === undefined
                      ? '-'
                      : secondsValue(Math.max(0, row.durationMs - row.firstTokenLatencyMs))}
                  </td>
                  <td>
                    <span className={`ai-usage-page__status is-${row.status}`}>
                      {statusText(row.status)}
                    </span>
                  </td>
                  <td>{formatMultiplier(row.creditMultiplier)}x</td>
                  <td>{formatCredits(calculateAiUsageCredits(row))}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <footer className="ai-usage-page__pagination">
        <span>共 {formatNumber(total)} 条</span>
        <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          上一页
        </button>
        <strong>
          {page} / {totalPages}
        </strong>
        <button type="button" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
          下一页
        </button>
      </footer>
    </section>
  );
}

function modelLabel(provider: string | undefined, model: string | undefined): string {
  if (provider && model) return `${provider} / ${model}`;
  return model ?? provider ?? '未知模型';
}
