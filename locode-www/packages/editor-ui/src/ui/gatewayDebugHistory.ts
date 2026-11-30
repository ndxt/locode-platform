import type { IdeHistoryOwner } from '@shenbi/editor-core';
import { createContext, useCallback, useContext } from 'react';
import { getDebugFileGeneration, isDebugGenerationCurrent } from '../store/debug-data-budget';
import type { GatewayDebugDraft, GatewayDebugTarget } from '../store/executionStore';

export interface GatewayDebugHistoryScope extends IdeHistoryOwner {
  topUnit: string;
  applicationId: string;
}

export const GatewayDebugHistoryScopeContext = createContext<GatewayDebugHistoryScope | undefined>(
  undefined,
);
export const GATEWAY_DEBUG_HISTORY_LIMIT = 10;

/** Capture the workspace/file and the authenticated owner at dispatch, before awaiting a result. */
export function useGatewayDebugExecutionGuard(fileId: string) {
  const scope = useContext(GatewayDebugHistoryScopeContext);
  return useCallback(() => {
    const generation = getDebugFileGeneration(fileId);
    return () => (!scope || scope.isCurrent()) && isDebugGenerationCurrent(fileId, generation);
  }, [fileId, scope]);
}

type PageParameter = number | string;
interface SavedInput {
  bodyMode: GatewayDebugDraft['bodyMode'];
  pageNo?: PageParameter;
  pageSize?: PageParameter;
}

export interface GatewayDebugHistoryEntry {
  id: string;
  createdAt: number;
  input: SavedInput;
}

type Scope = GatewayDebugHistoryScope | undefined;
type Target = GatewayDebugTarget | null | undefined;
const historyChanges = new EventTarget();

export function subscribeGatewayDebugHistory(key: string, refresh: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(key)) refresh();
  };
  historyChanges.addEventListener(key, refresh);
  window.addEventListener('storage', onStorage);
  return () => {
    historyChanges.removeEventListener(key, refresh);
    window.removeEventListener('storage', onStorage);
  };
}

export function getGatewayDebugHistoryKey(scope: Scope, target: Target): string | undefined {
  if (
    !scope?.isCurrent() ||
    !scope.environment.trim() ||
    !scope.userCode.trim() ||
    !scope.topUnit.trim() ||
    !scope.applicationId.trim() ||
    !target?.fileId?.trim()
  ) {
    return undefined;
  }
  const resource = [
    scope.environment,
    'app',
    'ide',
    scope.userCode,
    scope.topUnit,
    scope.applicationId,
    'development',
    'gateway-debug',
    target.fileId,
    target.taskType || 'G',
    target.requestBodyType || 'obj',
  ];
  return 'locode:v1:' + JSON.stringify(resource) + ':';
}

function pageParameter(value: unknown): PageParameter | undefined {
  if (typeof value === 'string' && !/^\d{1,15}$/.test(value)) return undefined;
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  return Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? value : undefined;
}

function allowedInput(bodyMode: unknown, query: unknown): SavedInput {
  const pagination = query && typeof query === 'object' ? (query as Record<string, unknown>) : {};
  const pageNo = pageParameter(pagination.pageNo);
  const pageSize = pageParameter(pagination.pageSize);
  return {
    bodyMode: bodyMode === 'formData' ? 'formData' : 'json',
    ...(pageNo === undefined ? {} : { pageNo }),
    ...(pageSize === undefined ? {} : { pageSize }),
  };
}

function inputFromDraft(draft: GatewayDebugDraft): SavedInput {
  try {
    return allowedInput(draft.bodyMode, JSON.parse(draft.query));
  } catch {
    return allowedInput(draft.bodyMode, undefined);
  }
}

export function restoreGatewayHistoryInput({ bodyMode, pageNo, pageSize }: SavedInput) {
  return { bodyMode, query: JSON.stringify({ pageNo, pageSize }, null, 2) };
}

function readEntries(storage: Storage, scopeKey: string): GatewayDebugHistoryEntry[] {
  const entries: GatewayDebugHistoryEntry[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(scopeKey)) continue;
    try {
      const record = JSON.parse(storage.getItem(key) ?? 'null');
      if (
        record?.version !== 1 ||
        record.scope !== scopeKey ||
        !Number.isFinite(record.createdAt)
      ) {
        continue;
      }
      if (!record.input || !['json', 'formData'].includes(record.input.bodyMode)) continue;
      const input = allowedInput(record.input.bodyMode, record.input);
      const id = JSON.stringify(input);
      if (key === scopeKey + id) entries.push({ id, createdAt: record.createdAt, input });
    } catch {
      // A damaged cache entry must not hide another saved input.
    }
  }
  return entries.sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
}

export function listGatewayDebugHistory(scope: Scope, target: Target): GatewayDebugHistoryEntry[] {
  const key = getGatewayDebugHistoryKey(scope, target);
  if (!key) return [];
  try {
    return readEntries(window.localStorage, key).slice(0, GATEWAY_DEBUG_HISTORY_LIMIT);
  } catch {
    return [];
  }
}

export function saveGatewayDebugHistory(
  scope: Scope,
  target: Target,
  draft: GatewayDebugDraft,
): GatewayDebugHistoryEntry[] {
  const key = getGatewayDebugHistoryKey(scope, target);
  if (!key) return [];
  try {
    const storage = window.localStorage;
    const input = inputFromDraft(draft);
    const id = JSON.stringify(input);
    const createdAt = Date.now();
    storage.setItem(key + id, JSON.stringify({ version: 1, scope: key, createdAt, input }));
    const entries = [
      { id, createdAt, input },
      ...readEntries(storage, key).filter((entry) => entry.id !== id),
    ];
    for (const entry of entries.slice(GATEWAY_DEBUG_HISTORY_LIMIT))
      storage.removeItem(key + entry.id);
    historyChanges.dispatchEvent(new Event(key));
    return entries.slice(0, GATEWAY_DEBUG_HISTORY_LIMIT);
  } catch {
    return listGatewayDebugHistory(scope, target);
  }
}

export function deleteGatewayDebugHistoryEntry(scope: Scope, target: Target, id: string) {
  const key = getGatewayDebugHistoryKey(scope, target);
  if (!key) return [];
  try {
    window.localStorage.removeItem(key + id);
    historyChanges.dispatchEvent(new Event(key));
  } catch {
    // The browser may have disabled storage since opening this panel.
  }
  return listGatewayDebugHistory(scope, target);
}

export function clearGatewayDebugHistory(scope: Scope, target: Target) {
  const key = getGatewayDebugHistoryKey(scope, target);
  if (!key) return [];
  try {
    const storage = window.localStorage;
    for (let i = storage.length - 1; i >= 0; i--) {
      const entryKey = storage.key(i);
      if (entryKey?.startsWith(key)) storage.removeItem(entryKey);
    }
    historyChanges.dispatchEvent(new Event(key));
  } catch {
    return listGatewayDebugHistory(scope, target);
  }
  return [];
}
