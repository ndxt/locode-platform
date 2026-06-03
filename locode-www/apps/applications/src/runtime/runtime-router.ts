import type { NavigateFunction, To } from 'react-router-dom';
import type { RuntimeRouterAdapter } from '@shenbi/engine';

interface RuntimeLocation {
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
    if (value === null || value === undefined) {
      params.delete(key);
      continue;
    }
    params.set(key, String(value));
  }
}

export function buildRuntimePageSearch(
  search: string,
  applicationId: string | undefined,
  pageId: string,
  query?: Record<string, unknown>,
): string {
  const params = new URLSearchParams(search);
  params.delete('fileId');
  params.delete('id');
  params.delete('token');
  params.delete('unit');
  applyQueryPatch(params, query);
  params.set('pageId', pageId);
  if (applicationId) {
    params.set('applicationId', applicationId);
  }
  params.delete('fileId');
  params.delete('token');
  params.delete('unit');
  return `?${params.toString()}`;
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

  const query = asRecord(target.query) ?? asRecord(target.params);
  const pageId = firstString(target.pageId, target.fileId);
  if (pageId) {
    return {
      pathname: firstString(target.pathname) ?? location.pathname,
      search: buildRuntimePageSearch(
        location.search,
        firstString(target.applicationId, target.id) ?? applicationId,
        pageId,
        query,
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
}: {
  location: RuntimeLocation;
  navigate: NavigateFunction;
  applicationId?: string | undefined;
}): RuntimeRouterAdapter {
  return {
    push: (to: unknown) => navigate(resolveRuntimeNavigateTarget(to, location, applicationId)),
    replace: (to: unknown) =>
      navigate(resolveRuntimeNavigateTarget(to, location, applicationId), { replace: true }),
    back: () => navigate(-1),
    setQuery: (query: Record<string, unknown>) => {
      navigate({
        pathname: location.pathname,
        search: buildRuntimeQuerySearch(location.search, query),
        hash: location.hash,
      });
    },
  };
}
