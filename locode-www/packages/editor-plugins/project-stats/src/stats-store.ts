import { i18n } from './i18n';
import { useSyncExternalStore } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { getPluginBackendAccess } from '@shenbi/editor-plugin-api';
import {
  getAppSummary,
  getDraftCounts,
  getFileStat,
  getIssueStats,
  getTestStatsSummary,
  getTopApis,
  getApiTrend,
} from './api';
import type { ApiStatType } from './constants';
import type { ProjectStatsSnapshot, StatsGroup } from './types';

export interface ProjectStatsStore {
  getSnapshot(): ProjectStatsSnapshot;
  subscribe(listener: () => void): () => void;
  /** 加载全部数据组；已加载过时跳过，除非 force。 */
  load(context: PluginContext, options?: { force?: boolean }): Promise<void>;
  /** 切换趋势时间范围时仅重拉运行区（趋势 + Top 榜）。 */
  loadRuntime(context: PluginContext, statType: ApiStatType): Promise<void>;
}

function createEmptySnapshot(): ProjectStatsSnapshot {
  return {
    applicationId: undefined,
    summary: undefined,
    drafts: { apiDrafts: undefined, pageDrafts: undefined, flowDrafts: undefined },
    tests: undefined,
    files: undefined,
    issues: undefined,
    trend: [],
    topActive: [],
    topFailed: [],
    statType: 'week',
    loading: { basics: false, issues: false, runtime: false },
    errors: {},
    updatedAt: undefined,
  };
}

function formatTime(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

export function createProjectStatsStore(): ProjectStatsStore {
  let snapshot = createEmptySnapshot();
  let pendingLoad: Promise<void> | undefined;
  const listeners = new Set<() => void>();

  const emit = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const setSnapshot = (next: ProjectStatsSnapshot) => {
    snapshot = next;
    emit();
  };

  const patch = (partial: Partial<ProjectStatsSnapshot>) => {
    setSnapshot({ ...snapshot, ...partial });
  };

  const setGroupState = (group: StatsGroup, loading: boolean, error?: () => string) => {
    const errors = Object.create(null) as ProjectStatsSnapshot['errors'];
    Object.defineProperties(errors, Object.getOwnPropertyDescriptors(snapshot.errors));
    Object.defineProperty(errors, group, { enumerable: true, configurable: true, get: () => loading ? undefined : error?.() });
    patch({ loading: { ...snapshot.loading, [group]: loading }, errors });
  };

  const errorMessage = (error: unknown, fallback: string): string =>
    error instanceof Error && error.message ? error.message : fallback;

  const resolveApplicationId = (context: PluginContext): string | undefined =>
    getPluginBackendAccess(context).applicationId;

  const runGroup = async (
    group: StatsGroup,
    task: () => Promise<Partial<ProjectStatsSnapshot>>,
  ) => {
    setGroupState(group, true);
    try {
      const partial = await task();
      patch({ ...partial, updatedAt: formatTime(new Date()) });
      setGroupState(group, false);
    } catch (error) {
      setGroupState(group, false, () => errorMessage(error, i18n.t('errors.load', { ns: 'pluginProjectStats' })));
    }
  };

  const loadBasics = (context: PluginContext) =>
    runGroup('basics', async () => {
      const [summary, drafts, tests, files] = await Promise.all([
        getAppSummary(context),
        getDraftCounts(context),
        getTestStatsSummary(context),
        getFileStat(context),
      ]);
      return { summary, drafts, tests, files };
    });

  const loadIssues = (context: PluginContext) =>
    runGroup('issues', async () => {
      const issues = await getIssueStats(context);
      return { issues };
    });

  const loadRuntimeGroup = (context: PluginContext, statType: ApiStatType) =>
    runGroup('runtime', async () => {
      const [trend, tops] = await Promise.all([
        getApiTrend(context, statType),
        getTopApis(context, statType),
      ]);
      return { trend, topActive: tops.active, topFailed: tops.failed, statType };
    });

  const resetForApplication = (applicationId: string | undefined): boolean => {
    if (snapshot.applicationId === applicationId) {
      return false;
    }
    snapshot = { ...createEmptySnapshot(), applicationId };
    emit();
    return true;
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load: async (context, options) => {
      const applicationId = resolveApplicationId(context);
      const applicationChanged = resetForApplication(applicationId);
      if (!applicationChanged && !options?.force && pendingLoad) {
        return pendingLoad;
      }
      const basicsLoaded = Boolean(snapshot.summary || snapshot.tests || snapshot.files);
      if (!applicationChanged && !options?.force && basicsLoaded) {
        return;
      }
      const request = (async () => {
        await Promise.all([
          loadBasics(context),
          loadIssues(context),
          loadRuntimeGroup(context, snapshot.statType),
        ]);
      })().finally(() => {
        if (pendingLoad === request) {
          pendingLoad = undefined;
        }
      });
      pendingLoad = request;
      return request;
    },
    loadRuntime: async (context, statType) => {
      if (snapshot.statType === statType && snapshot.trend.length > 0) {
        return;
      }
      await loadRuntimeGroup(context, statType);
    },
  };
}

export function useProjectStatsStore(store: ProjectStatsStore): ProjectStatsSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
