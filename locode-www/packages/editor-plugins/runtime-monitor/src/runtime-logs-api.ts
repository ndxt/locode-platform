import { createDisplayError } from '@shenbi/i18n/core';
import { i18n } from './i18n';
import { getPluginBackendAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import type { AdminHostAction, AdminHostInvokeResult } from '@shenbi/editor-plugin-admin';
import dayjs from 'dayjs';

export interface RuntimeApiLogFilters {
  optApiId: string;
  beginTime: string;
  endTime: string;
  minDuration: number | null;
  maxDuration: number | null;
  result: '' | 'success' | 'error';
}

export const MAX_API_LOG_DURATION = 2147483647;

export interface RuntimeLogPage {
  rows: Record<string, unknown>[];
  total: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function unwrapRuntimeLogPayload(value: unknown): unknown {
  if (!isRecord(value) || !('code' in value)) return value;
  if (value.code !== 0 && value.code !== '0') {
    const message = typeof value.message === 'string' ? value.message.trim() : '';
    throw createDisplayError(
      () => message || i18n.t('errors.apiRead', { ns: 'pluginRuntimeMonitor' }),
    );
  }
  return value.data;
}

export function readRuntimeLogPage(value: unknown): RuntimeLogPage {
  const payload = unwrapRuntimeLogPayload(value);
  if (Array.isArray(payload)) {
    const rows = payload.filter(isRecord);
    return { rows, total: rows.length };
  }
  if (!isRecord(payload)) return { rows: [], total: 0 };
  const list = payload.objList ?? payload.rows;
  const rows = Array.isArray(list) ? list.filter(isRecord) : [];
  const page = isRecord(payload.pageDesc) ? payload.pageDesc : {};
  const total = Number(page.totalRows ?? payload.total ?? rows.length);
  return { rows, total: Number.isFinite(total) ? total : rows.length };
}

function getLogBackend(context: PluginContext) {
  const backend = getPluginBackendAccess(context);
  const applicationId = backend.applicationId?.trim();
  const topUnit = backend.topUnit?.trim();
  if (!backend.canRequest() || !applicationId || !topUnit) {
    throw createDisplayError(() => i18n.t('errors.backendMissing', { ns: 'pluginRuntimeMonitor' }));
  }
  return { backend, applicationId, topUnit };
}

function assertLogScope(
  value: unknown,
  scope: { applicationId: string; topUnit: string },
): asserts value is Record<string, unknown> {
  if (
    !isRecord(value) ||
    value.applicationId !== scope.applicationId ||
    value.topUnit !== scope.topUnit
  ) {
    throw createDisplayError(() =>
      i18n.t('errors.wrongApplication', { ns: 'pluginRuntimeMonitor' }),
    );
  }
}

function logTimeFilters(filters: RuntimeApiLogFilters): Record<string, string> {
  const validateTime = (value: string): void => {
    if (!value) return;
    if (
      !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ||
      dayjs(value).format('YYYY-MM-DD HH:mm:ss') !== value
    ) {
      throw createDisplayError(() => i18n.t('errors.invalidTime', { ns: 'pluginRuntimeMonitor' }));
    }
  };
  validateTime(filters.beginTime);
  validateTime(filters.endTime);
  if (filters.beginTime && filters.endTime && filters.beginTime > filters.endTime) {
    throw createDisplayError(() => i18n.t('errors.timeOrder', { ns: 'pluginRuntimeMonitor' }));
  }
  const query: Record<string, string> = {};
  if (filters.beginTime) query.runBeginTime_ge = filters.beginTime;
  if (filters.endTime) query.runBeginTime_le = filters.endTime;
  return query;
}

export function logDurationFilters(
  filters: Pick<RuntimeApiLogFilters, 'minDuration' | 'maxDuration'>,
): Record<string, number> {
  for (const value of [filters.minDuration, filters.maxDuration]) {
    if (value !== null && (!Number.isInteger(value) || value < 0 || value > MAX_API_LOG_DURATION)) {
      throw createDisplayError(() =>
        i18n.t('errors.invalidDuration', { ns: 'pluginRuntimeMonitor', max: MAX_API_LOG_DURATION }),
      );
    }
  }
  if (
    filters.minDuration !== null &&
    filters.maxDuration !== null &&
    filters.minDuration > filters.maxDuration
  ) {
    throw createDisplayError(() => i18n.t('errors.durationOrder', { ns: 'pluginRuntimeMonitor' }));
  }
  const query: Record<string, number> = {};
  if (filters.minDuration !== null) query.runDuringTime_ge = filters.minDuration;
  if (filters.maxDuration !== null) query.runDuringTime_le = filters.maxDuration;
  return query;
}

export async function listRuntimeApiLogs(
  context: PluginContext,
  filters: RuntimeApiLogFilters,
  pageNo = 1,
  pageSize = 20,
  fixedOptApiId?: string,
): Promise<RuntimeLogPage> {
  const scope = getLogBackend(context);
  const query: Record<string, unknown> = {
    topUnit: scope.topUnit,
    applicationId: scope.applicationId,
    pageNo,
    pageSize,
    orderBy: 'runBeginTime desc',
  };
  const optApiId = fixedOptApiId ?? filters.optApiId.trim();
  if (optApiId) query.optApiId = optApiId;
  Object.assign(query, logTimeFilters(filters), logDurationFilters(filters));
  if (filters.result === 'success') query.errorPieces = 0;
  if (filters.result === 'error') query.errorPieces_gt = 0;
  const page = readRuntimeLogPage(await scope.backend.request('/dde/log', { query }));
  return {
    ...page,
    rows: page.rows.filter(
      (row) =>
        row.applicationId === scope.applicationId &&
        row.topUnit === scope.topUnit &&
        (!fixedOptApiId || row.optApiId === fixedOptApiId),
    ),
  };
}

export async function getRuntimeApiLog(
  context: PluginContext,
  logId: string,
  fixedOptApiId?: string,
): Promise<{ log: Record<string, unknown>; details: Record<string, unknown>[] }> {
  const scope = getLogBackend(context);
  const path = `/dde/log/${encodeURIComponent(logId)}`;
  const log = unwrapRuntimeLogPayload(await scope.backend.request(path));
  assertLogScope(log, scope);
  if (fixedOptApiId && log.optApiId !== fixedOptApiId) {
    throw createDisplayError(() => i18n.t('errors.wrongApi', { ns: 'pluginRuntimeMonitor' }));
  }
  const details = unwrapRuntimeLogPayload(await scope.backend.request(`${path}/details`));
  return { log, details: Array.isArray(details) ? details.filter(isRecord) : [] };
}

/** Read-only adapter for the shared system log page. Every list is pinned to this application. */
export async function invokeRuntimeSystemLogAction(
  context: PluginContext,
  action: AdminHostAction,
  params: Record<string, unknown> = {},
): Promise<AdminHostInvokeResult> {
  if (!['list', 'refresh', 'detail', 'listUserOptions'].includes(action)) {
    return { ok: false, reason: i18n.t('errors.readOnly', { ns: 'pluginRuntimeMonitor' }) };
  }
  try {
    const scope = getLogBackend(context);
    if (action === 'listUserOptions') {
      const page = readRuntimeLogPage(
        await scope.backend.request('/sys/user', {
          query: { topUnit: scope.topUnit, pageNo: 1, pageSize: -1 },
        }),
      );
      return {
        ok: true,
        data: page,
      };
    }
    if (action === 'detail') {
      const logId = typeof params.logId === 'string' ? params.logId.trim() : '';
      if (!logId)
        throw createDisplayError(() => i18n.t('errors.selectLog', { ns: 'pluginRuntimeMonitor' }));
      const log = unwrapRuntimeLogPayload(
        await scope.backend.request(`/sys/log/${encodeURIComponent(logId)}`),
      );
      assertLogScope(log, scope);
      return { ok: true, data: log };
    }
    const filters = isRecord(params.query) ? params.query : {};
    const page = isRecord(params.page) ? params.page : {};
    const query: Record<string, unknown> = {
      topUnit: scope.topUnit,
      applicationId: scope.applicationId,
      pageNo: page.pageNo ?? 1,
      pageSize: page.pageSize ?? 20,
    };
    for (const key of ['userCode', 'optMethod', 'moduleId']) {
      const value = filters[key];
      if (typeof value === 'string' && value.trim()) query[`(like)${key}_lk`] = value.trim();
    }
    for (const key of ['logLevel', 'optTime_ge', 'optTime_lt']) {
      const value = filters[key];
      if (typeof value === 'string' && value) query[key] = value;
    }
    const result = readRuntimeLogPage(await scope.backend.request('/sys/log', { query }));
    return {
      ok: true,
      data: {
        rows: result.rows.filter(
          (row) => row.applicationId === scope.applicationId && row.topUnit === scope.topUnit,
        ),
        total: result.total,
      },
    };
  } catch (error) {
    return {
      ok: false,
      reason:
        error instanceof Error
          ? error.message
          : i18n.t('errors.systemRead', { ns: 'pluginRuntimeMonitor' }),
    };
  }
}
