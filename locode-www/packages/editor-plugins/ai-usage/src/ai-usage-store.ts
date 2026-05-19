import { useSyncExternalStore } from 'react';
import {
  applyAiUsagePreset,
  defaultAiUsageFilters,
  formatDateTime,
  type AiUsageFilterState,
  type AiUsageRangePreset,
} from './usage-data';
import type { AiUsageDataSource, AiUsageLogRecord } from './types';

export const AI_USAGE_STATS_VIEW_ID = 'ai-usage.stats';
export const AI_USAGE_DETAILS_VIEW_ID = 'ai-usage.details';

export type AiUsageViewId = typeof AI_USAGE_STATS_VIEW_ID | typeof AI_USAGE_DETAILS_VIEW_ID;

export interface AiUsageStoreSnapshot {
  records: AiUsageLogRecord[];
  filters: AiUsageFilterState;
  loading: boolean;
  loaded: boolean;
  error: string | undefined;
  updatedAt: string | undefined;
  activeViewId: AiUsageViewId;
}

export interface AiUsageStore {
  getSnapshot(): AiUsageStoreSnapshot;
  subscribe(listener: () => void): () => void;
  loadRecords(options?: { force?: boolean }): Promise<void>;
  setActiveView(viewId: AiUsageViewId): void;
  setFilters(updater: (current: AiUsageFilterState) => AiUsageFilterState): void;
  setPreset(preset: AiUsageRangePreset): void;
  resetFilters(): void;
}

export function createAiUsageStore(dataSource: AiUsageDataSource): AiUsageStore {
  let snapshot: AiUsageStoreSnapshot = {
    records: [],
    filters: defaultAiUsageFilters(),
    loading: false,
    loaded: false,
    error: undefined,
    updatedAt: undefined,
    activeViewId: AI_USAGE_STATS_VIEW_ID,
  };
  let pendingLoad: Promise<void> | undefined;
  const listeners = new Set<() => void>();

  const emit = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const setSnapshot = (next: AiUsageStoreSnapshot) => {
    snapshot = next;
    emit();
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    loadRecords: async (options) => {
      if (!options?.force && snapshot.loaded) {
        return;
      }
      if (pendingLoad) {
        return pendingLoad;
      }
      setSnapshot({ ...snapshot, loading: true, error: undefined });
      const request = dataSource
        .listLogs()
        .then((records) => {
          setSnapshot({
            ...snapshot,
            records,
            loading: false,
            loaded: true,
            error: undefined,
            updatedAt: formatDateTime(new Date().toISOString()),
          });
        })
        .catch((error: unknown) => {
          setSnapshot({
            ...snapshot,
            loading: false,
            loaded: true,
            error: error instanceof Error ? error.message : '读取 AI 使用日志失败',
          });
        })
        .finally(() => {
          if (pendingLoad === request) {
            pendingLoad = undefined;
          }
        });
      pendingLoad = request;
      return request;
    },
    setActiveView: (activeViewId) => {
      if (snapshot.activeViewId === activeViewId) {
        return;
      }
      setSnapshot({ ...snapshot, activeViewId });
    },
    setFilters: (updater) => {
      setSnapshot({ ...snapshot, filters: updater(snapshot.filters) });
    },
    setPreset: (preset) => {
      setSnapshot({ ...snapshot, filters: applyAiUsagePreset(snapshot.filters, preset) });
    },
    resetFilters: () => {
      setSnapshot({ ...snapshot, filters: defaultAiUsageFilters() });
    },
  };
}

export function useAiUsageStore(store: AiUsageStore): AiUsageStoreSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
