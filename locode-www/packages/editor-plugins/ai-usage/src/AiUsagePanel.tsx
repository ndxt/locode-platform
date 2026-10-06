import { i18n } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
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
  {
    value: 'today',
    get label() {
      return i18n.t('range.today', { ns: 'pluginAiUsage' });
    },
  },
  {
    value: 'yesterday',
    get label() {
      return i18n.t('range.yesterday', { ns: 'pluginAiUsage' });
    },
  },
  {
    value: 'last7Days',
    get label() {
      return i18n.t('range.last7Days', { ns: 'pluginAiUsage' });
    },
  },
  {
    value: 'last30Days',
    get label() {
      return i18n.t('range.last30Days', { ns: 'pluginAiUsage' });
    },
  },
  {
    value: 'thisMonth',
    get label() {
      return i18n.t('range.thisMonth', { ns: 'pluginAiUsage' });
    },
  },
  {
    value: 'lastMonth',
    get label() {
      return i18n.t('range.lastMonth', { ns: 'pluginAiUsage' });
    },
  },
  {
    value: 'custom',
    get label() {
      return i18n.t('range.custom', { ns: 'pluginAiUsage' });
    },
  },
];

const PAGE_SIZE = 20;
const CHART_COLORS = ['#2f7bf6', '#31b77a', '#f5a524', '#8b5cf6', '#64748b', '#ef4444'];
const USAGE_TABS = [
  {
    id: 'stats',
    get label() {
      return i18n.t('tabs.statistics', { ns: 'pluginAiUsage' });
    },
    icon: BarChart3,
  },
  {
    id: 'details',
    get label() {
      return i18n.t('tabs.details', { ns: 'pluginAiUsage' });
    },
    icon: Table2,
  },
] as const;
type AiUsageTab = (typeof USAGE_TABS)[number]['id'];

export function AiUsageStatsView({ store }: { store: AiUsageStore }): React.ReactElement {
  useCurrentLocale();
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
      <div
        className="ai-usage-page__tabs"
        role="tablist"
        aria-label={i18n.t('aria.content', { ns: 'pluginAiUsage' })}
      >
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
  useCurrentLocale();
  const { filters, records, loading } = snapshot;
  const filterOptions = useMemo(() => buildAiUsageFilterOptions(records), [records]);

  return (
    <section
      className="ai-usage-page__filters"
      aria-label={i18n.t('aria.filters', { ns: 'pluginAiUsage' })}
    >
      <div className="ai-usage-page__range-filter">
        <span className="ai-usage-page__filter-label">
          {i18n.t('filters.timeRange', { ns: 'pluginAiUsage' })}
        </span>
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
            aria-label={i18n.t('filters.startDate', { ns: 'pluginAiUsage' })}
            value={filters.startDate}
            onChange={(event) =>
              store.setFilters((current) => ({
                ...current,
                preset: 'custom',
                startDate: event.target.value,
              }))
            }
          />
          <span>{i18n.t('filters.to', { ns: 'pluginAiUsage' })}</span>
          <input
            type="date"
            aria-label={i18n.t('filters.endDate', { ns: 'pluginAiUsage' })}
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
          {i18n.t('filters.provider', { ns: 'pluginAiUsage' })}
          <select
            value={filters.provider}
            onChange={(event) =>
              store.setFilters((current) => ({ ...current, provider: event.target.value }))
            }
          >
            <option value="">{i18n.t('filters.allProviders', { ns: 'pluginAiUsage' })}</option>
            {filterOptions.providers.map((provider) => (
              <option key={provider} value={provider}>
                {provider}
              </option>
            ))}
          </select>
        </label>
        <label>
          {i18n.t('filters.model', { ns: 'pluginAiUsage' })}
          <select
            value={filters.model}
            onChange={(event) =>
              store.setFilters((current) => ({ ...current, model: event.target.value }))
            }
          >
            <option value="">{i18n.t('filters.allModels', { ns: 'pluginAiUsage' })}</option>
            {filterOptions.models.map((model) => (
              <option key={model} value={model}>
                {model}
              </option>
            ))}
          </select>
        </label>
        <label>
          {i18n.t('filters.status', { ns: 'pluginAiUsage' })}
          <select
            value={filters.status}
            onChange={(event) =>
              store.setFilters((current) => ({ ...current, status: event.target.value }))
            }
          >
            <option value="">{i18n.t('filters.allStatuses', { ns: 'pluginAiUsage' })}</option>
            {filterOptions.statuses.map((status) => (
              <option key={status} value={status}>
                {statusText(status)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {i18n.t('fields.multiplier', { ns: 'pluginAiUsage' })}
          <select
            value={filters.multiplier}
            onChange={(event) =>
              store.setFilters((current) => ({ ...current, multiplier: event.target.value }))
            }
          >
            <option value="">{i18n.t('filters.allMultipliers', { ns: 'pluginAiUsage' })}</option>
            {filterOptions.multipliers.map((multiplier) => (
              <option key={multiplier} value={multiplier}>
                {formatMultiplier(multiplier)}x
              </option>
            ))}
          </select>
        </label>
        <div className="ai-usage-page__filter-actions">
          <button type="button" onClick={() => store.resetFilters()}>
            {i18n.t('actions.reset', { ns: 'pluginAiUsage' })}
          </button>
          <button
            type="button"
            className="is-primary"
            disabled={loading}
            onClick={() => void store.loadRecords({ force: true })}
          >
            {i18n.t('actions.query', { ns: 'pluginAiUsage' })}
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
  useCurrentLocale();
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
    const ok = window.confirm(i18n.t('delete.confirm', { ns: 'pluginAiUsage', count: ids.length }));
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
          <h2>{i18n.t('title', { ns: 'pluginAiUsage' })}</h2>
          <p>{i18n.t('description', { ns: 'pluginAiUsage' })}</p>
        </div>
        <div className="ai-usage-page__header-actions">
          <button
            type="button"
            onClick={() => void store.loadRecords({ force: true })}
            disabled={snapshot.loading}
            title={i18n.t('refresh', { ns: 'common' })}
          >
            <RefreshCw size={14} />
            {i18n.t('refresh', { ns: 'common' })}
          </button>
          <button type="button" onClick={exportCsv} disabled={filteredRecords.length === 0}>
            <Download size={14} />
            {i18n.t('actions.export', { ns: 'pluginAiUsage' })}
          </button>
          <button
            type="button"
            className="is-danger"
            onClick={handleDeleteLogs}
            disabled={deleteDisabled}
            title={
              snapshot.canDeleteLogs
                ? i18n.t('delete.filtered', { ns: 'pluginAiUsage' })
                : i18n.t('delete.unsupported', { ns: 'pluginAiUsage' })
            }
          >
            <Trash2 size={14} />
            {i18n.t('delete.action', { ns: 'pluginAiUsage' })}
          </button>
          <span>
            {snapshot.updatedAt
              ? i18n.t('updatedAt', { ns: 'pluginAiUsage', time: snapshot.updatedAt })
              : i18n.t('empty.updatedAt', { ns: 'pluginAiUsage' })}
          </span>
        </div>
      </header>

      {snapshot.error ? <div className="ai-usage-page__error">{snapshot.error}</div> : null}
      {snapshot.loading ? (
        <div className="ai-usage-page__loading">
          {i18n.t('loading.records', { ns: 'pluginAiUsage' })}
        </div>
      ) : null}
      {snapshot.deleting ? (
        <div className="ai-usage-page__loading">
          {i18n.t('loading.deleting', { ns: 'pluginAiUsage' })}
        </div>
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
  useCurrentLocale();
  const { totals } = dashboard;
  return (
    <>
      <div className="ai-usage-page__cards">
        <MetricCard
          title={i18n.t('totals.requests', { ns: 'pluginAiUsage' })}
          value={formatNumber(totals.requestCount)}
          suffix={i18n.t('units.requests', { ns: 'pluginAiUsage' })}
        />
        <MetricCard
          title={i18n.t('totals.inputTokens', { ns: 'pluginAiUsage' })}
          value={formatNumber(totals.inputTokens)}
        />
        <MetricCard
          title={i18n.t('totals.outputTokens', { ns: 'pluginAiUsage' })}
          value={formatNumber(totals.outputTokens)}
        />
        <MetricCard
          title={i18n.t('totals.cachedTokens', { ns: 'pluginAiUsage' })}
          value={formatNumber(totals.inputCacheTokens)}
        />
        <MetricCard
          title={i18n.t('totals.credits', { ns: 'pluginAiUsage' })}
          value={formatCredits(totals.credits)}
        />
        <MetricCard
          title={i18n.t('totals.cost', { ns: 'pluginAiUsage' })}
          value={totals.costRecordCount > 0 ? formatCost(totals.totalCost, totals.currency) : '-'}
        />
        <MetricCard
          title={i18n.t('cost.input', { ns: 'pluginAiUsage' })}
          value={
            totals.costRecordCount > 0 ? formatCost(totals.inputMissCost, totals.currency) : '-'
          }
        />
        <MetricCard
          title={i18n.t('cost.cachedInput', { ns: 'pluginAiUsage' })}
          value={
            totals.costRecordCount > 0 ? formatCost(totals.inputCacheCost, totals.currency) : '-'
          }
        />
        <MetricCard
          title={i18n.t('cost.output', { ns: 'pluginAiUsage' })}
          value={totals.costRecordCount > 0 ? formatCost(totals.outputCost, totals.currency) : '-'}
        />
        <MetricCard
          title={i18n.t('totals.successRate', { ns: 'pluginAiUsage' })}
          value={formatPercent(totals.successRate)}
        />
      </div>
      <div className="ai-usage-page__charts">
        <section className="ai-usage-page__chart-panel ai-usage-page__chart-panel--donut">
          <h3>{i18n.t('charts.modelShare', { ns: 'pluginAiUsage' })}</h3>
          <DonutChart slices={dashboard.modelSlices} total={totals.requestCount} />
        </section>
        <section className="ai-usage-page__chart-panel ai-usage-page__chart-panel--trend">
          <h3>{i18n.t('charts.dailyTrend', { ns: 'pluginAiUsage' })}</h3>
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
  useCurrentLocale();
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
  useCurrentLocale();
  if (total === 0)
    return (
      <EmptyChart
        text={i18n.t('empty.requests', { ns: 'pluginAiUsage' })}
        icon={<FileText size={18} />}
      />
    );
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
          {i18n.t('totals.requests', { ns: 'pluginAiUsage' })}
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
  useCurrentLocale();
  if (points.length === 0)
    return (
      <EmptyChart
        text={i18n.t('empty.trend', { ns: 'pluginAiUsage' })}
        icon={<BarChart3 size={18} />}
      />
    );
  const maxValue = Math.max(
    1,
    ...points.flatMap((point) => [point.requestCount, point.inputTokens, point.outputTokens]),
  );
  return (
    <div className="ai-usage-page__trend-wrap">
      <div
        className="ai-usage-page__trend-legend"
        aria-label={i18n.t('aria.legend', { ns: 'pluginAiUsage' })}
      >
        <span>
          <i className="is-requests" />
          {i18n.t('fields.requests', { ns: 'pluginAiUsage' })}
        </span>
        <span>
          <i className="is-input" />
          {i18n.t('fields.inputTokens', { ns: 'pluginAiUsage' })}
        </span>
        <span>
          <i className="is-output" />
          {i18n.t('fields.outputTokens', { ns: 'pluginAiUsage' })}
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
  useCurrentLocale();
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
  useCurrentLocale();
  return (
    <section className="ai-usage-page__details">
      <div className="ai-usage-page__table-wrap">
        <table>
          <thead>
            <tr>
              <th>{i18n.t('fields.time', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('fields.provider', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('fields.model', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('fields.firstTokenTime', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('fields.totalTime', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('fields.streaming', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('fields.inputTokens', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('fields.uncachedInputTokens', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('fields.outputTokens', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('fields.cachedTokens', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('cost.input', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('cost.cachedInput', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('cost.output', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('totals.cost', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('fields.billingModel', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('fields.generationTime', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('fields.status', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('fields.multiplier', { ns: 'pluginAiUsage' })}</th>
              <th>{i18n.t('fields.credits', { ns: 'pluginAiUsage' })}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={19} className="ai-usage-page__empty-cell">
                  {i18n.t('empty.details', { ns: 'pluginAiUsage' })}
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
                      {row.streamed
                        ? i18n.t('values.yes', { ns: 'pluginAiUsage' })
                        : i18n.t('values.no', { ns: 'pluginAiUsage' })}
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
        <span>{i18n.t('pagination.total', { ns: 'pluginAiUsage', count: total })}</span>
        <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          {i18n.t('pagination.previous', { ns: 'pluginAiUsage' })}
        </button>
        <strong>
          {page} / {totalPages}
        </strong>
        <button type="button" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
          {i18n.t('pagination.next', { ns: 'pluginAiUsage' })}
        </button>
      </footer>
    </section>
  );
}

function modelLabel(provider: string | undefined, model: string | undefined): string {
  if (provider && model) return `${provider} / ${model}`;
  return model ?? provider ?? i18n.t('values.unknownModel', { ns: 'pluginAiUsage' });
}
