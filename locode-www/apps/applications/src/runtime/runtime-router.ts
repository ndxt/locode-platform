import type { NavigateFunction, To } from 'react-router-dom';
import type { RuntimeRouterAdapter } from '@shenbi/engine';
import { buildRuntimeMenuNavigationState } from './runtime-menu-context';
import {
  buildLocodeRuntimeDraftPreviewSearch,
  isLocodeRuntimeDraftPreviewSearch,
  LOCODE_RUNTIME_PREVIEW_QUERY_KEY,
} from '../../../locode-shell/src/locode/runtime-preview';

interface RuntimeLocation {
  state?: unknown;
  pathname: string;
  search: string;
  hash: string;
}

interface RuntimeRouteTarget {
  pathname?: unknown;
  search?: unknown;
  hash?: unknown;
  pageId?: unknown;
  fileId?: unknown;
  applicationId?: unknown;
  id?: unknown;
  query?: unknown;
  params?: unknown;
}

const RUNTIME_PAGE_ROUTE_QUERY_KEYS = ['pageId', 'fileId', 'applicationId'] as const;
const RUNTIME_AUTH_QUERY_KEYS = ['token', 'unit'] as const;
export const RUNTIME_PREVIEW_QUERY_KEY = LOCODE_RUNTIME_PREVIEW_QUERY_KEY;
export const isRuntimeDraftPreviewSearch = isLocodeRuntimeDraftPreviewSearch;
export const buildRuntimeDraftPreviewSearch = buildLocodeRuntimeDraftPreviewSearch;

/** Standard route parameters are business values; runtime/auth markers never enter page params. */
export function readRuntimePageQuery(
  search: string,
  stripLegacyApplicationId = false,
): Record<string, string> {
  const params = new URLSearchParams(search);
  for (const key of [
    ...RUNTIME_PAGE_ROUTE_QUERY_KEYS,
    ...RUNTIME_AUTH_QUERY_KEYS,
    '__locodeShell',
    RUNTIME_PREVIEW_QUERY_KEY,
  ])
    params.delete(key);
  if (stripLegacyApplicationId) params.delete('id');
  return Object.fromEntries(params);
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

function normalizeSearch(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  if (!value) {
    return '';
  }
  return value.startsWith('?') ? value : `?${value}`;
}

function applyQueryPatch(
  params: URLSearchParams,
  query: Record<string, unknown> | undefined,
): void {
  if (!query) {
    return;
  }
  for (const [key, value] of Object.entries(query)) {
    if (key === RUNTIME_PREVIEW_QUERY_KEY) {
      continue;
    }
    if (value === null || value === undefined) {
      params.delete(key);
      continue;
    }
    params.set(key, String(value));
  }
}

function mergeRouteQuery(target: RuntimeRouteTarget): Record<string, unknown> | undefined {
  const params = asRecord(target.params);
  const query = asRecord(target.query);
  if (!params && !query) {
    return undefined;
  }
  return {
    ...(params ?? {}),
    ...(query ?? {}),
  };
}

function stripRuntimePageRouteParams(params: URLSearchParams): void {
  for (const key of RUNTIME_PAGE_ROUTE_QUERY_KEYS) {
    params.delete(key);
  }
  for (const key of RUNTIME_AUTH_QUERY_KEYS) {
    params.delete(key);
  }
  // Legacy runtime URLs used "id" as applicationId. New standard routes may re-add
  // id as a business primary key through the explicit navigation query.
  params.delete('id');
}

export function buildRuntimePagePath(applicationId: string | undefined, pageId: string): string {
  const encodedPageId = encodeURIComponent(pageId);
  if (!applicationId) {
    return `/page/${encodedPageId}`;
  }
  return `/app/${encodeURIComponent(applicationId)}/page/${encodedPageId}`;
}

export function buildRuntimePageSearch(search: string, query?: Record<string, unknown>): string {
  const params = new URLSearchParams(search);
  stripRuntimePageRouteParams(params);
  applyQueryPatch(params, query);
  const nextSearch = params.toString();
  return nextSearch ? `?${nextSearch}` : '';
}

function buildRuntimeQuerySearch(
  search: string,
  query: Record<string, unknown> | undefined,
): string {
  const params = new URLSearchParams(search);
  applyQueryPatch(params, query);
  const nextSearch = params.toString();
  return nextSearch ? `?${nextSearch}` : '';
}

export function resolveRuntimeNavigateTarget(
  to: unknown,
  location: RuntimeLocation,
  applicationId?: string,
): To | string {
  if (typeof to === 'string') {
    return to;
  }

  const target = asRecord(to) as RuntimeRouteTarget | undefined;
  if (!target) {
    return location.pathname;
  }

  const query = mergeRouteQuery(target);
  const pageId = firstString(target.pageId, target.fileId);
  if (pageId) {
    const targetApplicationId = firstString(target.applicationId) ?? applicationId;
    // Direct page routes carry the application in the query. Dropping it would change the
    // runtime auth context and force a full sign-in check on every page navigation.
    const directApplicationId = targetApplicationId
      ? undefined
      : new URLSearchParams(location.search).get('applicationId')?.trim() || undefined;
    return {
      pathname: firstString(target.pathname) ?? buildRuntimePagePath(targetApplicationId, pageId),
      search: buildRuntimePageSearch(
        location.search,
        directApplicationId ? { applicationId: directApplicationId, ...query } : query,
      ),
      hash: firstString(target.hash) ?? location.hash,
    };
  }

  if (target.pathname !== undefined || target.search !== undefined || target.hash !== undefined) {
    return {
      pathname: firstString(target.pathname) ?? location.pathname,
      search: normalizeSearch(target.search) ?? location.search,
      hash: firstString(target.hash) ?? location.hash,
    };
  }

  if (query) {
    return {
      pathname: location.pathname,
      search: buildRuntimeQuerySearch(location.search, query),
      hash: location.hash,
    };
  }

  return location.pathname;
}

export function createApplicationRuntimeRouterAdapter({
  location,
  navigate,
  applicationId,
  onBackResult,
}: {
  location: RuntimeLocation;
  navigate: NavigateFunction;
  applicationId?: string | undefined;
  onBackResult?: ((result: unknown) => void) | undefined;
}): RuntimeRouterAdapter {
  const navigateTo = (to: unknown, replace = false) => {
    const target = resolveRuntimeNavigateTarget(to, location, applicationId);
    const state = buildRuntimeMenuNavigationState(location, target, applicationId);
    if (replace || state) {
      navigate(target, { ...(replace ? { replace: true } : {}), ...(state ? { state } : {}) });
    } else {
      navigate(target);
    }
  };
  return {
    push: (to: unknown) => navigateTo(to),
    replace: (to: unknown) => navigateTo(to, true),
    back: (result?: unknown) => {
      if (result !== undefined) {
        onBackResult?.(result);
      }
      navigate(-1);
    },
    setQuery: (query: Record<string, unknown>) => navigateTo({ query }),
  };
}
