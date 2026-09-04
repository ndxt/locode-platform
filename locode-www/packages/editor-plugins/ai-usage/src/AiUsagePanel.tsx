import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Download, FileText, RefreshCw, Table2, Trash2 } from 'lucide-react';
import {
  getPluginCommandAccess,
  type PluginContext,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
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
import {
  AI_USAGE_DETAILS_VIEW_ID,
  AI_USAGE_STATS_VIEW_ID,
  type AiUsageStore,
  type AiUsageStoreSnapshot,
  type AiUsageViewId,
  useAiUsageStore,
} from './ai-usage-store';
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

const VIEW_LABELS: Record<AiUsageViewId, string> = {
  [AI_USAGE_STATS_VIEW_ID]: '请求统计',
  [AI_USAGE_DETAILS_VIEW_ID]: '请求明细',
};

const NAVIGATION_ITEMS = [
  {
    id: AI_USAGE_STATS_VIEW_ID,
    label: '请求统计',
    description: '请求、Token 和 Credits 趋势',
    icon: BarChart3,
  },
  {
    id: AI_USAGE_DETAILS_VIEW_ID,
    label: '请求明细',
    description: '逐次 AI 请求日志',
    icon: Table2,
  },
] satisfies Array<{
  id: AiUsageViewId;
  label: string;
  description: string;
  icon: typeof BarChart3;
}>;

export interface AiUsageSidebarPanelProps {
  context: SidebarTabRenderContext;
  store: AiUsageStore;
}

export function AiUsageSidebarPanel({
  context,
  store,
}: AiUsageSidebarPanelProps): React.ReactElement {
  const snapshot = useAiUsageStore(store);
  const { filters, records, activeViewId, loading } = snapshot;
  const pluginContext = context.environment.pluginContext;
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const openedDefaultRef = useRef(false);
  const filterOptions = useMemo(() => buildAiUsageFilterOptions(records), [records]);

  const openView = useCallback(
    (viewId: AiUsageViewId) => {
      store.setActiveView(viewId);
      void commandAccess?.execute('workbench.openView', {
        viewId,
        label: VIEW_LABELS[viewId],
      });
    },
    [commandAccess, store],
  );

  useEffect(() => {
    void store.loadRecords();
  }, [store]);

  useEffect(() => {
    if (openedDefaultRef.current || !commandAccess?.canExecute()) {
      return;
    }
    openedDefaultRef.current = true;
    openView(activeViewId);
  }, [activeViewId, commandAccess, openView]);

  return (
    <div className="ai-usage-sidebar">
      <div className="ai-usage-sidebar__brand">
        <div className="ai-usage-sidebar__brand-icon">
          <BarChart3 size={18} />
        </div>
        <div>
          <div className="ai-usage-sidebar__brand-title">AI 使用统计</div>
          <div className="ai-usage-sidebar__brand-subtitle">本地请求用量与明细</div>
        </div>
      </div>

      <nav className="ai-usage-sidebar__nav" aria-label="AI 使用统计">
        {NAVIGATION_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeViewId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`ai-usage-sidebar__nav-item ${
                isActive ? 'ai-usage-sidebar__nav-item--active' : ''
              }`}
              onClick={() => openView(item.id)}
            >
              <span className="ai-usage-sidebar__nav-icon">
                <Icon size={15} />
              </span>
              <span className="ai-usage-sidebar__nav-copy">
                <span className="ai-usage-sidebar__nav-label">{item.label}</span>
                <span className="ai-usage-sidebar__nav-description">{item.description}</span>
              </span>
            </button>
          );
        })}
      </nav>

      <div className="ai-usage-sidebar__filters">
        <FilterSection title="时间范围">
          <div className="ai-usage-sidebar__preset-grid">
            {RANGE_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                className={filters.preset === preset.value ? 'is-active' : ''}
                onClick={() => store.setPreset(preset.value)}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="ai-usage-sidebar__date-row">
            <input
              type="date"
              value={filters.startDate}
              onChange={(event) =>
                store.setFilters((current) => ({
                  ...current,
                  preset: 'custom',
                  startDate: event.target.value,
                }))
              }
            />
            <span>~</span>
            <input
              type="date"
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
        </FilterSection>

        <FilterSection title="模型供应商">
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
        </FilterSection>

        <FilterSection title="模型名称">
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
        </FilterSection>

        <FilterSection title="请求状态">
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
        </FilterSection>

        <FilterSection title="倍率">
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
        </FilterSection>

        <div className="ai-usage-sidebar__filter-actions">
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
    </div>
  );
}

export interface AiUsageWorkbenchViewProps {
  store: AiUsageStore;
  context: PluginContext;
  panelId: string;
}

export function AiUsageStatsView({
  store,
  context,
  panelId,
}: AiUsageWorkbenchViewProps): React.ReactElement {
  const snapshot = useAiUsageStore(store);
  const filteredRecords = useFilteredRecords(snapshot);
  const dashboard = useMemo(() => buildAiUsageDashboard(filteredRecords), [filteredRecords]);

  useWorkbenchViewActivation(store, context, panelId, AI_USAGE_STATS_VIEW_ID);

  return (
    <AiUsagePageFrame
      title="请求统计"
      description="统计各供应商/模型的请求详情和使用情况"
      store={store}
      snapshot={snapshot}
      filteredRecords={filteredRecords}
    >
      <StatsContent dashboard={dashboard} />
    </AiUsagePageFrame>
  );
}

export function AiUsageDetailsView({
  store,
  context,
  panelId,
}: AiUsageWorkbenchViewProps): React.ReactElement {
  const snapshot = useAiUsageStore(store);
  const filteredRecords = useFilteredRecords(snapshot);
  const details = useMemo(() => sortAiRequestDetails(filteredRecords), [filteredRecords]);
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(details.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = details.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useWorkbenchViewActivation(store, context, panelId, AI_USAGE_DETAILS_VIEW_ID);

  useEffect(() => {
    setPage(1);
  }, [snapshot.filters, details.length]);

  return (
    <AiUsagePageFrame
      title="请求明细"
      description="查看当前筛选范围内的每次 AI 请求日志"
      store={store}
      snapshot={snapshot}
      filteredRecords={filteredRecords}
    >
      <DetailsContent
        rows={pageRows}
        total={details.length}
        page={safePage}
        totalPages={totalPages}
        onPageChange={setPage}
      />
    </AiUsagePageFrame>
  );
}

function useFilteredRecords(snapshot: AiUsageStoreSnapshot): AiUsageLogRecord[] {
  return useMemo(
    () => filterAiRequestLogs(snapshot.records, snapshot.filters),
    [snapshot.records, snapshot.filters],
  );
}

function useWorkbenchViewActivation(
  store: AiUsageStore,
  context: PluginContext,
  panelId: string,
  viewId: AiUsageViewId,
) {
  // context 引用随宿主渲染不断变化（AppShell 的 resolvedPluginContext 依赖大量布局状态），
  // 不能直接放进 effect 依赖：否则任何布局变化（如切换活动栏项）都会重跑本 effect，
  // 把侧边栏强制拉回本面板，用户将无法切换到其他页面。改为 latest-ref，只在视图挂载时联动一次。
  const contextRef = useRef(context);
  contextRef.current = context;
  const storeRef = useRef(store);
  storeRef.current = store;
  useEffect(() => {
    storeRef.current.setActiveView(viewId);
    void storeRef.current.loadRecords();
    void contextRef.current.commands?.execute('workbench.openPrimaryPanel', { panelId });
  }, [panelId, viewId]);
}

function FilterSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <section className="ai-usage-sidebar__filter-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function AiUsagePageFrame({
  title,
  description,
  store,
  snapshot,
  filteredRecords,
  children,
}: {
  title: string;
  description: string;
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
          <h2>{title}</h2>
          <p>{description}</p>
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
