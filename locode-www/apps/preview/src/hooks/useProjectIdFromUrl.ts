import { useCallback, useEffect, useMemo } from 'react';
import type { ActiveProjectConfig } from '../constants';

/**
 * Parse the canonical project ID from the current URL.
 *
 * Examples:
 *   `/?id=local-123`                  → `local-123`
 *   `/?applicationId=Pqh3662y`        → `Pqh3662y`
 *   `/locode2/?id=gitlab-42`          → `gitlab-42`
 *   `/`                               → `null`
 */

function getBasePath(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const base = (import.meta as any).env?.BASE_URL as string | undefined;
    return base ?? '/';
  } catch {
    return '/';
  }
}

function normalizeQueryValue(value: string | null): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

function readProjectIdFromSearch(search: URLSearchParams): string | null {
  return normalizeQueryValue(search.get('id')) ?? normalizeQueryValue(search.get('applicationId'));
}

function readTopUnitFromSearch(search: URLSearchParams): string | null {
  return normalizeQueryValue(search.get('topUnit')) ?? normalizeQueryValue(search.get('unit'));
}

export function parseProjectIdFromUrl(input?: string): string | null {
  if (typeof input === 'string') {
    const value = input.trim();
    if (!value) return null;

    const queryStart = value.indexOf('?');
    if (queryStart >= 0 || value.startsWith('?')) {
      const query = value.startsWith('?') ? value : value.slice(queryStart);
      const search = new URLSearchParams(query);
      const id = readProjectIdFromSearch(search);
      if (id) return id;
    }

    const pathOnly = value.split('?')[0]?.replace(/^\/+|\/+$/g, '') ?? '';
    if (!pathOnly) return null;
    return pathOnly.split('/')[0] ?? null;
  }

  if (typeof window === 'undefined') return null;
  const search = new URLSearchParams(window.location.search);
  return readProjectIdFromSearch(search);
}

export function buildCanonicalProjectUrl(
  pathname: string,
  search: string,
  hash = '',
): string | null {
  const currentSearch = search ? (search.startsWith('?') ? search : `?${search}`) : '';
  const currentUrl = `${pathname}${currentSearch}${hash}`;
  const currentParams = new URLSearchParams(currentSearch);
  const routeId = readProjectIdFromSearch(currentParams);
  const topUnit = readTopUnitFromSearch(currentParams);
  const hasTransientLocodeParams =
    currentParams.has('applicationId') ||
    currentParams.has('token') ||
    currentParams.has('unit') ||
    currentParams.has('topUnit') ||
    currentParams.has('mode');
  if (!routeId && !topUnit && !hasTransientLocodeParams) {
    return null;
  }

  const nextParams = new URLSearchParams();
  if (routeId) {
    nextParams.set('id', routeId);
  } else if (topUnit) {
    nextParams.set('topUnit', topUnit);
  }
  for (const [key, value] of currentParams.entries()) {
    if (
      key === 'id' ||
      key === 'applicationId' ||
      key === 'token' ||
      key === 'unit' ||
      key === 'topUnit' ||
      key === 'mode'
    ) {
      continue;
    }
    nextParams.append(key, value);
  }

  const nextSearch = nextParams.toString();
  const nextUrl = `${pathname}${nextSearch ? `?${nextSearch}` : ''}${hash}`;
  return nextUrl === currentUrl ? null : nextUrl;
}

export function buildProjectUrl(projectId: string): string {
  const base = getBasePath().replace(/\/+$/, '');
  const search = new URLSearchParams({ id: projectId });
  return `${base}/?${search.toString()}`;
}

export function buildProjectUrlForConfig(
  config: Pick<ActiveProjectConfig, 'id' | 'vfsProjectId'>,
): string {
  const projectId = config.id ?? config.vfsProjectId;
  return buildProjectUrl(projectId);
}

export function navigateToProject(projectId: string): void {
  const url = buildProjectUrl(projectId);
  // Use pushState + reload rather than setting location.href directly.
  // This avoids jsdom "Not implemented: navigation" errors in tests
  // while achieving the same full-page-reload effect in real browsers.
  window.history.pushState(null, '', url);
  try {
    window.location.reload();
  } catch {
    // jsdom throws "Not implemented: navigation" — safe to ignore in tests.
  }
}

export function navigateToProjectConfig(
  config: Pick<ActiveProjectConfig, 'id' | 'vfsProjectId'>,
): void {
  const projectId = config.id ?? config.vfsProjectId;
  navigateToProject(projectId);
}

export function useProjectIdFromUrl(): {
  urlProjectId: string | null;
  navigateToProject: (projectId: string) => void;
  navigateToProjectConfig: (config: Pick<ActiveProjectConfig, 'id' | 'vfsProjectId'>) => void;
} {
  const urlProjectId = useMemo(() => parseProjectIdFromUrl(), []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const canonicalUrl = buildCanonicalProjectUrl(
      window.location.pathname,
      window.location.search,
      window.location.hash,
    );
    if (canonicalUrl) {
      window.history.replaceState(null, '', canonicalUrl);
    }
  }, []);

  const navigate = useCallback((projectId: string) => {
    navigateToProject(projectId);
  }, []);
  const navigateConfig = useCallback((config: Pick<ActiveProjectConfig, 'id' | 'vfsProjectId'>) => {
    navigateToProjectConfig(config);
  }, []);

  return { urlProjectId, navigateToProject: navigate, navigateToProjectConfig: navigateConfig };
}
