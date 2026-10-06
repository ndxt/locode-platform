import { adminHostText } from './i18n';
/**
 * Shared utilities for building real admin host adapters in the preview/locode-shell layer.
 *
 * Each admin view gets its own thin adapter file that uses these helpers.
 * The pattern follows `dictionary-admin-host.ts`:
 *   1. Define command IDs and param types
 *   2. Adapter receives `executeCommand` from the host
 *   3. Host (App.tsx) registers a command handler that calls `LocodeApiClient.request()`
 */

import type {
  AdminHostAdapter,
  AdminHostAdapterContext,
  AdminHostInvokeResult,
  AdminHostRuntimeContext,
  AdminPageListData,
  AdminPageModule,
  AdminPageQueryValues,
} from '@shenbi/editor-plugin-admin';

// ---------- Types ----------

export type AdminCommandExecutor = (commandId: string, payload?: unknown) => Promise<unknown>;

export interface AdminListCommandParams {
  topUnit: string;
  query: Record<string, unknown>;
  page?: {
    pageNo?: number | undefined;
    pageSize?: number | undefined;
  };
}

export interface AdminListCommandResult {
  rows: Record<string, unknown>[];
  total: number;
  raw?: unknown;
}

// ---------- Query extraction ----------

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function extractQueryValues(
  params: Record<string, unknown> | undefined,
): AdminPageQueryValues {
  if (!isRecord(params?.query)) {
    return {};
  }
  const queryValues: AdminPageQueryValues = {};
  for (const [key, rawValue] of Object.entries(params.query)) {
    if (typeof rawValue !== 'string') {
      continue;
    }
    const value = rawValue.trim();
    if (value) {
      queryValues[key] = value;
    }
  }
  return queryValues;
}

export function extractPageParams(
  params: Record<string, unknown> | undefined,
): { pageNo?: number | undefined; pageSize?: number | undefined } | undefined {
  if (!isRecord(params?.page)) {
    return undefined;
  }
  const pageNo = typeof params.page.pageNo === 'number' ? params.page.pageNo : undefined;
  const pageSize = typeof params.page.pageSize === 'number' ? params.page.pageSize : undefined;
  return pageNo || pageSize ? { pageNo, pageSize } : undefined;
}

export function pickString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function firstQueryString(
  query: Record<string, unknown>,
  keys: string[],
): string | undefined {
  for (const key of keys) {
    const value = query[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

// ---------- Response normalization ----------

export function extractRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value as Record<string, unknown>[];
  }
  if (!isRecord(value)) {
    return [];
  }
  // Try common response shapes
  if (Array.isArray(value.objList)) return value.objList as Record<string, unknown>[];
  if (Array.isArray(value.list)) return value.list as Record<string, unknown>[];
  if (Array.isArray(value.records)) return value.records as Record<string, unknown>[];
  if (Array.isArray(value.rows)) return value.rows as Record<string, unknown>[];
  if (Array.isArray(value.data)) return value.data as Record<string, unknown>[];
  return [];
}

export function extractTotal(value: unknown, fallback: number): number {
  if (!isRecord(value)) {
    return fallback;
  }
  const pageDesc = isRecord(value.pageDesc) ? value.pageDesc : undefined;
  const candidates = [
    value.total,
    value.totalRows,
    value.rowCount,
    pageDesc?.totalRows,
    pageDesc?.total,
    pageDesc?.rowCount,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isFinite(candidate)) {
      return candidate;
    }
  }
  return fallback;
}

export function defaultListNormalizer(payload: unknown): AdminListCommandResult {
  if (isRecord(payload) && Array.isArray(payload.rows) && typeof payload.total === 'number') {
    return { rows: payload.rows, total: payload.total, raw: payload };
  }
  const rows = extractRows(payload);
  return { rows, total: extractTotal(payload, rows.length), raw: payload };
}

// ---------- Build list data for admin.invoke response ----------

export function buildListData(
  pageModule: AdminPageModule,
  request: { params?: Record<string, unknown> | undefined },
  runtimeContext: AdminHostRuntimeContext,
  result: AdminListCommandResult,
): AdminPageListData {
  return {
    viewId: pageModule.viewId,
    title: pageModule.label,
    description: pageModule.description,
    authorizationScope: pageModule.authorizationScope,
    hostNamespace: pageModule.hostNamespace,
    columns: pageModule.layout.columns,
    rows: result.rows,
    total: result.total,
    mock: false,
    appliedQuery: extractQueryValues(request.params),
    runtimeContext,
  } as AdminPageListData;
}

// ---------- List params builder ----------

export function buildListParams(
  topUnit: string | undefined,
  request: { params?: Record<string, unknown> | undefined },
): AdminListCommandParams | undefined {
  if (!topUnit) return undefined;
  const query = extractQueryValues(request.params);
  const page = extractPageParams(request.params);
  return {
    topUnit,
    query,
    ...(page ? { page } : {}),
  };
}

// ---------- Error result helpers ----------

export function missingTopUnitResult(
  viewId: string,
  action: string,
  hostNamespace: string,
): AdminHostInvokeResult {
  return {
    ok: false,
    get reason() {
      return adminHostText('topUnitRequired');
    },
    data: { viewId, action, hostNamespace },
  };
}

// ---------- Adapter factory helper ----------

interface CreateLocodeAdminHostAdapterOptions {
  id: string;
  order: number;
  supports: (context: AdminHostAdapterContext) => boolean;
  invoke: (context: AdminHostAdapterContext) => Promise<AdminHostInvokeResult>;
}

export function createLocodeAdminHostAdapter({
  id,
  order,
  supports,
  invoke,
}: CreateLocodeAdminHostAdapterOptions): AdminHostAdapter {
  return { id, order, supports, invoke };
}
