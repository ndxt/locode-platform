import { i18n } from './i18n';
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

export interface AiUsageStoreSnapshot {
  records: AiUsageLogRecord[];
  filters: AiUsageFilterState;
  loading: boolean;
  deleting: boolean;
  loaded: boolean;
  error: string | undefined;
  updatedAt: string | undefined;
  canDeleteLogs: boolean;
}

export interface AiUsageStore {
  getSnapshot(): AiUsageStoreSnapshot;
  subscribe(listener: () => void): () => void;
  loadRecords(options?: { force?: boolean }): Promise<void>;
  deleteLogs(ids: string[]): Promise<void>;
  setFilters(updater: (current: AiUsageFilterState) => AiUsageFilterState): void;
  setPreset(preset: AiUsageRangePreset): void;
  resetFilters(): void;
}

export function createAiUsageStore(dataSource: AiUsageDataSource): AiUsageStore {
  let snapshot: AiUsageStoreSnapshot = {
    records: [],
    filters: defaultAiUsageFilters(),
    loading: false,
    deleting: false,
    loaded: false,
    error: undefined,
    updatedAt: undefined,
    canDeleteLogs: Boolean(dataSource.deleteLogs),
  };
  let pendingLoad: Promise<void> | undefined;
  let readError: (() => string) | undefined;
  const listeners = new Set<() => void>();

  const emit = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const setSnapshot = (next: AiUsageStoreSnapshot) => {
    const currentError = readError;
    Object.defineProperty(next, 'error', { enumerable: true, configurable: true, get: () => currentError?.() });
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
      readError = undefined;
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
          readError = () => error instanceof Error ? error.message : i18n.t("errors.load", { ns: "pluginAiUsage" });
          setSnapshot({
            ...snapshot,
            loading: false,
            loaded: true,
            error:
              error instanceof Error
                ? error.message
                : i18n.t('errors.load', { ns: 'pluginAiUsage' }),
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
    deleteLogs: async (ids) => {
      const uniqueIds = [...new Set(ids)].filter(Boolean);
      if (uniqueIds.length === 0 || !dataSource.deleteLogs) {
        return;
      }
      readError = undefined;
      setSnapshot({ ...snapshot, deleting: true, error: undefined });
      try {
        await dataSource.deleteLogs(uniqueIds);
        const records = await dataSource.listLogs();
        setSnapshot({
          ...snapshot,
          records,
          deleting: false,
          loaded: true,
          error: undefined,
          updatedAt: formatDateTime(new Date().toISOString()),
        });
      } catch (error: unknown) {
        readError = () => error instanceof Error ? error.message : i18n.t("errors.delete", { ns: "pluginAiUsage" });
        setSnapshot({
          ...snapshot,
          deleting: false,
          loaded: true,
          error:
            error instanceof Error
              ? error.message
              : i18n.t('errors.delete', { ns: 'pluginAiUsage' }),
        });
      }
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
