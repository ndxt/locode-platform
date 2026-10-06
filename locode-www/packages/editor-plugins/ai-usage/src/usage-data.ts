import { i18n } from './i18n';
import type { AiUsageLogRecord, AiUsageLogStatus } from './types';

export type AiUsageRangePreset =
  | 'today'
  | 'yesterday'
  | 'last7Days'
  | 'last30Days'
  | 'thisMonth'
  | 'lastMonth'
  | 'custom';

export interface AiUsageFilterState {
  preset: AiUsageRangePreset;
  startDate: string;
  endDate: string;
  provider: string;
  model: string;
  status: string;
  multiplier: string;
}

export interface AiUsageTotals {
  requestCount: number;
  successCount: number;
  errorCount: number;
  abortedCount: number;
  inputTokens: number;
  inputMissTokens: number;
  outputTokens: number;
  inputCacheTokens: number;
  totalTokens: number;
  credits: number;
  costRecordCount: number;
  inputMissCost: number;
  inputCacheCost: number;
  outputCost: number;
  totalCost: number;
  currency?: string;
  durationMs: number;
  avgDurationMs: number;
  avgFirstTokenLatencyMs?: number;
  successRate: number;
}

export interface AiUsageModelSlice {
  key: string;
  provider?: string | undefined;
  model?: string | undefined;
  requestCount: number;
  inputTokens: number;
  inputMissTokens: number;
  outputTokens: number;
  inputCacheTokens: number;
  credits: number;
  inputMissCost: number;
  inputCacheCost: number;
  outputCost: number;
  totalCost: number;
  currency?: string;
}

export interface AiUsageTrendPoint {
  date: string;
  requestCount: number;
  inputTokens: number;
  outputTokens: number;
  credits: number;
  totalCost: number;
}

export interface AiUsageDashboardData {
  totals: AiUsageTotals;
  modelSlices: AiUsageModelSlice[];
  trend: AiUsageTrendPoint[];
}

export interface AiUsageFilterOptions {
  providers: string[];
  models: string[];
  statuses: AiUsageLogStatus[];
  multipliers: number[];
}

export function defaultAiUsageFilters(now = new Date()): AiUsageFilterState {
  const range = rangeForPreset('thisMonth', now);
  return {
    preset: 'thisMonth',
    startDate: dateInputValue(range.start),
    endDate: dateInputValue(range.end),
    provider: '',
    model: '',
    status: '',
    multiplier: '',
  };
}

export function applyAiUsagePreset(
  filters: AiUsageFilterState,
  preset: AiUsageRangePreset,
  now = new Date(),
): AiUsageFilterState {
  if (preset === 'custom') {
    return { ...filters, preset };
  }
  const range = rangeForPreset(preset, now);
  return {
    ...filters,
    preset,
    startDate: dateInputValue(range.start),
    endDate: dateInputValue(range.end),
  };
}

export function rangeForPreset(
  preset: AiUsageRangePreset,
  now = new Date(),
): { start: Date; end: Date } {
  const today = startOfDay(now);
  if (preset === 'yesterday') {
    const start = addDays(today, -1);
    return { start, end: endOfDay(start) };
  }
  if (preset === 'last7Days') {
    return { start: addDays(today, -6), end: endOfDay(today) };
  }
  if (preset === 'last30Days') {
    return { start: addDays(today, -29), end: endOfDay(today) };
  }
  if (preset === 'thisMonth' || preset === 'custom') {
    return { start: new Date(today.getFullYear(), today.getMonth(), 1), end: endOfDay(today) };
  }
  if (preset === 'lastMonth') {
    const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const end = new Date(today.getFullYear(), today.getMonth(), 0, 23, 59, 59, 999);
    return { start, end };
  }
  return { start: today, end: endOfDay(today) };
}

export function filterAiRequestLogs(
  records: readonly AiUsageLogRecord[],
  filters: AiUsageFilterState,
): AiUsageLogRecord[] {
  const start = parseDateInput(filters.startDate, 'start');
  const end = parseDateInput(filters.endDate, 'end');
  const multiplier = filters.multiplier ? Number(filters.multiplier) : undefined;
  return records.filter((record) => {
    const startedAt = Date.parse(record.startedAt);
    if (Number.isNaN(startedAt)) return false;
    if (start !== undefined && startedAt < start) return false;
    if (end !== undefined && startedAt > end) return false;
    if (filters.provider && record.provider !== filters.provider) return false;
    if (filters.model && record.model !== filters.model) return false;
    if (filters.status && record.status !== filters.status) return false;
    if (multiplier !== undefined && record.creditMultiplier !== multiplier) return false;
    return true;
  });
}

export function buildAiUsageFilterOptions(
  records: readonly AiUsageLogRecord[],
): AiUsageFilterOptions {
  const providers = new Set<string>();
  const models = new Set<string>();
  const statuses = new Set<AiUsageLogStatus>();
  const multipliers = new Set<number>();

  for (const record of records) {
    if (record.provider) providers.add(record.provider);
    if (record.model) models.add(record.model);
    statuses.add(record.status);
    if (Number.isFinite(record.creditMultiplier)) multipliers.add(record.creditMultiplier);
  }

  return {
    providers: [...providers].sort(localeCompare),
    models: [...models].sort(localeCompare),
    statuses: [...statuses].sort(localeCompare),
    multipliers: [...multipliers].sort((left, right) => left - right),
  };
}

export function buildAiUsageDashboard(records: readonly AiUsageLogRecord[]): AiUsageDashboardData {
  const totals = emptyTotals();
  const firstTokenLatencies: number[] = [];
  const modelMap = new Map<string, AiUsageModelSlice>();
  const trendMap = new Map<string, AiUsageTrendPoint>();

  for (const record of records) {
    const credits = calculateAiUsageCredits(record);
    totals.requestCount += 1;
    if (record.status === 'success') totals.successCount += 1;
    if (record.status === 'error') totals.errorCount += 1;
    if (record.status === 'aborted') totals.abortedCount += 1;
    totals.inputTokens += record.inputTokens;
    totals.outputTokens += record.outputTokens;
    totals.inputCacheTokens += record.inputCacheTokens;
    totals.inputMissTokens += inputMissTokensForRecord(record);
    totals.totalTokens += record.totalTokens;
    totals.credits += credits;
    if (record.totalCost !== undefined) {
      totals.costRecordCount += 1;
      totals.inputMissCost += costValue(record.inputMissCost);
      totals.inputCacheCost += costValue(record.inputCacheCost);
      totals.outputCost += costValue(record.outputCost);
      totals.totalCost += costValue(record.totalCost);
      if (!totals.currency && record.currency) totals.currency = record.currency;
    }
    totals.durationMs += record.durationMs;
    if (record.firstTokenLatencyMs !== undefined) {
      firstTokenLatencies.push(record.firstTokenLatencyMs);
    }

    const modelKey = record.model ?? i18n.t('values.unknownModel', { ns: 'pluginAiUsage' });
    const slice = modelMap.get(modelKey) ?? {
      key: modelKey,
      ...(record.model ? { model: record.model } : {}),
      requestCount: 0,
      inputTokens: 0,
      inputMissTokens: 0,
      outputTokens: 0,
      inputCacheTokens: 0,
      credits: 0,
      inputMissCost: 0,
      inputCacheCost: 0,
      outputCost: 0,
      totalCost: 0,
      ...(record.currency ? { currency: record.currency } : {}),
    };
    slice.requestCount += 1;
    slice.inputTokens += record.inputTokens;
    slice.inputMissTokens += inputMissTokensForRecord(record);
    slice.outputTokens += record.outputTokens;
    slice.inputCacheTokens += record.inputCacheTokens;
    slice.credits += credits;
    slice.inputMissCost += costValue(record.inputMissCost);
    slice.inputCacheCost += costValue(record.inputCacheCost);
    slice.outputCost += costValue(record.outputCost);
    slice.totalCost += costValue(record.totalCost);
    if (!slice.currency && record.currency) slice.currency = record.currency;
    modelMap.set(modelKey, slice);

    const trendKey = dateKey(record.startedAt);
    if (trendKey) {
      const trend = trendMap.get(trendKey) ?? {
        date: trendKey,
        requestCount: 0,
        inputTokens: 0,
        outputTokens: 0,
        credits: 0,
        totalCost: 0,
      };
      trend.requestCount += 1;
      trend.inputTokens += record.inputTokens;
      trend.outputTokens += record.outputTokens;
      trend.credits += credits;
      trend.totalCost += costValue(record.totalCost);
      trendMap.set(trendKey, trend);
    }
  }

  totals.avgDurationMs = totals.requestCount === 0 ? 0 : totals.durationMs / totals.requestCount;
  if (firstTokenLatencies.length > 0) {
    totals.avgFirstTokenLatencyMs =
      firstTokenLatencies.reduce((sum, value) => sum + value, 0) / firstTokenLatencies.length;
  }
  totals.successRate = totals.requestCount === 0 ? 0 : totals.successCount / totals.requestCount;

  return {
    totals,
    modelSlices: [...modelMap.values()].sort(
      (left, right) => right.requestCount - left.requestCount,
    ),
    trend: [...trendMap.values()].sort((left, right) => left.date.localeCompare(right.date)),
  };
}

export function sortAiRequestDetails(records: readonly AiUsageLogRecord[]): AiUsageLogRecord[] {
  return [...records].sort(
    (left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt),
  );
}

export function aiRequestLogsToCsv(records: readonly AiUsageLogRecord[]): string {
  const rows = [
    [
      i18n.t('fields.time', { ns: 'pluginAiUsage' }),
      i18n.t('fields.provider', { ns: 'pluginAiUsage' }),
      i18n.t('fields.model', { ns: 'pluginAiUsage' }),
      i18n.t('fields.firstTokenTime', { ns: 'pluginAiUsage' }),
      i18n.t('fields.totalTime', { ns: 'pluginAiUsage' }),
      i18n.t('fields.streaming', { ns: 'pluginAiUsage' }),
      i18n.t('fields.inputTokens', { ns: 'pluginAiUsage' }),
      i18n.t('fields.uncachedInputTokens', { ns: 'pluginAiUsage' }),
      i18n.t('fields.outputTokens', { ns: 'pluginAiUsage' }),
      'In-Cache Tokens',
      i18n.t('cost.input', { ns: 'pluginAiUsage' }),
      i18n.t('cost.cachedInput', { ns: 'pluginAiUsage' }),
      i18n.t('cost.output', { ns: 'pluginAiUsage' }),
      i18n.t('totals.cost', { ns: 'pluginAiUsage' }),
      i18n.t('fields.currency', { ns: 'pluginAiUsage' }),
      i18n.t('fields.billingModel', { ns: 'pluginAiUsage' }),
      i18n.t('fields.generationTime', { ns: 'pluginAiUsage' }),
      i18n.t('fields.status', { ns: 'pluginAiUsage' }),
      i18n.t('fields.multiplier', { ns: 'pluginAiUsage' }),
      'Credits',
    ],
    ...sortAiRequestDetails(records).map((record) => [
      formatDateTime(record.startedAt),
      record.provider ?? '',
      record.model ?? '',
      secondsValue(record.firstTokenLatencyMs),
      secondsValue(record.durationMs),
      record.streamed
        ? i18n.t('values.yes', { ns: 'pluginAiUsage' })
        : i18n.t('values.no', { ns: 'pluginAiUsage' }),
      String(record.inputTokens),
      String(inputMissTokensForRecord(record)),
      String(record.outputTokens),
      String(record.inputCacheTokens),
      csvCost(record.inputMissCost),
      csvCost(record.inputCacheCost),
      csvCost(record.outputCost),
      csvCost(record.totalCost),
      record.currency ?? '',
      record.pricingMatchedModel ?? '',
      record.firstTokenLatencyMs === undefined
        ? ''
        : secondsValue(Math.max(0, record.durationMs - record.firstTokenLatencyMs)),
      statusText(record.status),
      `${formatMultiplier(record.creditMultiplier)}x`,
      formatCredits(calculateAiUsageCredits(record)),
    ]),
  ];

  return rows.map((row) => row.map(csvCell).join(',')).join('\n');
}

export function statusText(status: AiUsageLogStatus): string {
  if (status === 'success') return i18n.t('status.success', { ns: 'pluginAiUsage' });
  if (status === 'error') return i18n.t('status.failed', { ns: 'pluginAiUsage' });
  return i18n.t('status.interrupted', { ns: 'pluginAiUsage' });
}

export function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (input: number) => `${input}`.padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('zh-CN').format(Math.round(value));
}

export function formatCredits(value: number): string {
  return new Intl.NumberFormat('zh-CN', {
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatCost(value: number | undefined, currency = 'CNY'): string {
  if (value === undefined || !Number.isFinite(value)) return '-';
  const formatted = new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: value > 0 && value < 0.01 ? 6 : 2,
    maximumFractionDigits: 6,
  }).format(value);
  return currency === 'CNY' ? `¥${formatted}` : `${currency} ${formatted}`;
}

export function inputMissTokensForRecord(
  record: Pick<AiUsageLogRecord, 'inputTokens' | 'inputCacheTokens' | 'inputMissTokens'>,
): number {
  if (record.inputMissTokens !== undefined && Number.isFinite(record.inputMissTokens)) {
    return record.inputMissTokens;
  }
  return Math.max(record.inputTokens - record.inputCacheTokens, 0);
}

export function calculateAiUsageCredits(
  record: Pick<
    AiUsageLogRecord,
    'inputTokens' | 'inputCacheTokens' | 'outputTokens' | 'creditMultiplier'
  >,
): number {
  const multiplier =
    Number.isFinite(record.creditMultiplier) && record.creditMultiplier > 0
      ? record.creditMultiplier
      : 1;
  const credits =
    record.inputTokens / 5000 + record.inputCacheTokens / 50000 + record.outputTokens / 1000;
  return Math.ceil(credits * multiplier);
}

export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}

export function formatMultiplier(value: number): string {
  return Number.isInteger(value) ? `${value}` : `${value}`;
}

export function secondsValue(ms: number | undefined): string {
  return ms === undefined ? '-' : (ms / 1000).toFixed(2);
}

export function dateInputValue(date: Date): string {
  const pad = (input: number) => `${input}`.padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function emptyTotals(): AiUsageTotals {
  return {
    requestCount: 0,
    successCount: 0,
    errorCount: 0,
    abortedCount: 0,
    inputTokens: 0,
    inputMissTokens: 0,
    outputTokens: 0,
    inputCacheTokens: 0,
    totalTokens: 0,
    credits: 0,
    costRecordCount: 0,
    inputMissCost: 0,
    inputCacheCost: 0,
    outputCost: 0,
    totalCost: 0,
    durationMs: 0,
    avgDurationMs: 0,
    successRate: 0,
  };
}

function parseDateInput(value: string, mode: 'start' | 'end'): number | undefined {
  if (!value) return undefined;
  const date = new Date(`${value}T${mode === 'start' ? '00:00:00.000' : '23:59:59.999'}`);
  const time = date.getTime();
  return Number.isNaN(time) ? undefined : time;
}

function dateKey(value: string): string | undefined {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return dateInputValue(date);
}

function startOfDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

function endOfDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate(), 23, 59, 59, 999);
}

function addDays(value: Date, days: number): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate() + days);
}

function localeCompare(left: string, right: string): number {
  return left.localeCompare(right, 'zh-CN');
}

function costValue(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) ? value : 0;
}

function csvCost(value: number | undefined): string {
  return value === undefined || !Number.isFinite(value) ? '' : String(value);
}

function csvCell(value: string): string {
  if (!/[",\n]/.test(value)) return value;
  return `"${value.replace(/"/g, '""')}"`;
}
