import { createDisplayError } from '@shenbi/i18n/core';
import { i18n } from './i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type {
  ApiTrendPoint,
  AppSummary,
  DraftCounts,
  FileStat,
  IssueStats,
  TopApiItem,
} from './types';
import type { ApiStatType } from './constants';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function unwrap<T>(value: T): T {
  if (!isRecord(value)) return value;
  if (
    'data' in value &&
    value.data !== undefined &&
    (value.code !== undefined || value.success !== undefined)
  ) {
    return value.data as T;
  }
  return value;
}

function numberValue(...values: unknown[]): number {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return 0;
}

function request<T>(
  context: PluginContext,
  path: string,
  options?: Parameters<NonNullable<PluginContext['backend']>['request']>[1],
): Promise<T> {
  if (!context.backend?.request || !context.backend.applicationId) {
    return Promise.reject(
      createDisplayError(() => i18n.t('errors.backendMissing', { ns: 'pluginProjectStats' })),
    );
  }
  return context.backend.request<T>(path, options).then(unwrap);
}

function appQuery(context: PluginContext): Record<string, unknown> {
  const backend = context.backend;
  return {
    applicationId: backend?.applicationId,
    ...(backend?.topUnit ? { topUnit: backend.topUnit } : {}),
  };
}

/** 已发布口径的工件计数 + 调用汇总（app-summary 一次取齐）。 */
export function getAppSummary(context: PluginContext): Promise<AppSummary> {
  return request<AppSummary>(context, '/dde/log/stats/app-summary', {
    query: appQuery(context),
  });
}

/** 草稿口径计数：draft/query 接口 pageSize=1 只取 pageDesc.totalRows。 */
async function fetchDraftTotal(context: PluginContext, path: string): Promise<number | undefined> {
  try {
    const value = await request<unknown>(context, path, {
      query: { ...appQuery(context), pageNo: 1, pageSize: 1 },
    });
    if (!isRecord(value)) return undefined;
    const pageDesc = isRecord(value.pageDesc) ? value.pageDesc : undefined;
    return numberValue(pageDesc?.totalRows, pageDesc?.total);
  } catch {
    return undefined;
  }
}

export async function getDraftCounts(context: PluginContext): Promise<DraftCounts> {
  const [apiDrafts, pageDrafts, flowDrafts] = await Promise.all([
    fetchDraftTotal(context, '/dde/info/draft/query'),
    fetchDraftTotal(context, '/page/info/draft/query'),
    fetchDraftTotal(context, '/flow/define/draft/query'),
  ]);
  return { apiDrafts, pageDrafts, flowDrafts };
}

/** 应用关联文件数量与总大小（字节）。 */
export function getFileStat(context: PluginContext): Promise<FileStat> {
  const applicationId = context.backend?.applicationId;
  return request<FileStat>(
    context,
    `/file/library/application/${encodeURIComponent(applicationId ?? '')}/stat`,
  );
}

/** 开发任务（Issues）状态统计。 */
export function getIssueStats(context: PluginContext): Promise<IssueStats> {
  return request<IssueStats>(context, '/pm/issues/stats', {
    query: { ...appQuery(context), taskState: 'all', days: 30 },
  });
}

/** API 调用趋势（口径：成功/失败数据处理条数，非调用次数）。 */
export function getApiTrend(
  context: PluginContext,
  statType: ApiStatType,
): Promise<ApiTrendPoint[]> {
  const value = request<unknown>(context, '/dde/log/stats/app', {
    query: { ...appQuery(context), statType },
  });
  return value.then((rows) => (Array.isArray(rows) ? (rows as ApiTrendPoint[]) : []));
}

async function fetchTop(
  context: PluginContext,
  kind: 'top-active' | 'top-failed',
  statType: ApiStatType,
): Promise<TopApiItem[]> {
  const value = await request<unknown>(context, `/dde/log/stats/${kind}`, {
    query: { ...appQuery(context), topSize: 5, statType },
  });
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((item) => ({
    optApiId: String(item.optApiId ?? ''),
    callSum: numberValue(item.callSum),
    ...(typeof item.taskName === 'string' ? { taskName: item.taskName } : {}),
  }));
}

export async function getTopApis(
  context: PluginContext,
  statType: ApiStatType,
): Promise<{ active: TopApiItem[]; failed: TopApiItem[] }> {
  const [active, failed] = await Promise.all([
    fetchTop(context, 'top-active', statType),
    fetchTop(context, 'top-failed', statType),
  ]);
  return { active, failed };
}
