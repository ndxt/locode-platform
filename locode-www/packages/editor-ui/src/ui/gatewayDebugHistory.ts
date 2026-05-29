import type { GatewayDebugDraft, GatewayDebugTarget } from '../store/executionStore';

export const GATEWAY_DEBUG_HISTORY_STORAGE_KEY = 'shenbi.gateway.debugHistory.v1';
export const GATEWAY_DEBUG_HISTORY_LIMIT = 10;

export interface GatewayDebugHistoryEntry {
  id: string;
  label: string;
  createdAt: number;
  draft: GatewayDebugDraft;
}

type GatewayDebugHistoryStore = Record<string, GatewayDebugHistoryEntry[]>;

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readStore(): GatewayDebugHistoryStore {
  const storage = getStorage();
  if (!storage) {
    return {};
  }
  try {
    const raw = storage.getItem(GATEWAY_DEBUG_HISTORY_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as GatewayDebugHistoryStore)
      : {};
  } catch {
    return {};
  }
}

function writeStore(store: GatewayDebugHistoryStore) {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  storage.setItem(GATEWAY_DEBUG_HISTORY_STORAGE_KEY, JSON.stringify(store));
}

export function getGatewayDebugHistoryKey(target: GatewayDebugTarget | null | undefined): string {
  const fileId = target?.fileId?.trim() || 'unknown';
  const taskType = target?.taskType?.trim() || 'G';
  const requestBodyType = target?.requestBodyType?.trim() || 'obj';
  return `${fileId}::${taskType}::${requestBodyType}`;
}

function compactDraftForCompare(draft: GatewayDebugDraft): string {
  return JSON.stringify({
    query: draft.query,
    body: draft.body,
    headers: draft.headers,
    cookies: draft.cookies,
    urlParams: draft.urlParams,
    fileName: draft.fileName,
    message: draft.message,
    moduleParams: draft.moduleParams,
    timerParams: draft.timerParams,
  });
}

function formatHistoryLabel(
  target: GatewayDebugTarget | null | undefined,
  createdAt: number,
): string {
  const date = new Date(createdAt);
  const time = Number.isNaN(date.getTime())
    ? ''
    : `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
  const prefix =
    [target?.method, target?.path].filter(Boolean).join(' ') || target?.taskType || 'Gateway';
  return `${prefix} ${time}`.trim();
}

export function listGatewayDebugHistory(
  target: GatewayDebugTarget | null | undefined,
): GatewayDebugHistoryEntry[] {
  return readStore()[getGatewayDebugHistoryKey(target)] ?? [];
}

export function saveGatewayDebugHistory(
  target: GatewayDebugTarget | null | undefined,
  draft: GatewayDebugDraft,
): GatewayDebugHistoryEntry[] {
  const key = getGatewayDebugHistoryKey(target);
  const store = readStore();
  const now = Date.now();
  const signature = compactDraftForCompare(draft);
  const existing = store[key] ?? [];
  const nextEntry: GatewayDebugHistoryEntry = {
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    label: formatHistoryLabel(target, now),
    createdAt: now,
    draft: {
      ...draft,
      fileName: draft.fileName || '',
    },
  };
  const nextEntries = [
    nextEntry,
    ...existing.filter((entry) => compactDraftForCompare(entry.draft) !== signature),
  ].slice(0, GATEWAY_DEBUG_HISTORY_LIMIT);
  writeStore({
    ...store,
    [key]: nextEntries,
  });
  return nextEntries;
}

export function deleteGatewayDebugHistoryEntry(
  target: GatewayDebugTarget | null | undefined,
  entryId: string,
): GatewayDebugHistoryEntry[] {
  const key = getGatewayDebugHistoryKey(target);
  const store = readStore();
  const nextEntries = (store[key] ?? []).filter((entry) => entry.id !== entryId);
  writeStore({
    ...store,
    [key]: nextEntries,
  });
  return nextEntries;
}

export function clearGatewayDebugHistory(
  target: GatewayDebugTarget | null | undefined,
): GatewayDebugHistoryEntry[] {
  const key = getGatewayDebugHistoryKey(target);
  const store = readStore();
  delete store[key];
  writeStore(store);
  return [];
}
