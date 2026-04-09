import { useCallback, useMemo } from 'react';
import type { ActiveProjectConfig } from '../constants';

/**
 * Parse the project ID from the current URL query string.
 *
 * Examples:
 *   `/?id=local-123`             → `local-123`
 *   `/locode/shenbi/?id=gitlab-42` → `gitlab-42`
 *   `/`                          → `null`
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

export function parseProjectIdFromUrl(input?: string): string | null {
  if (typeof input === 'string') {
    const value = input.trim();
    if (!value) return null;

    const queryStart = value.indexOf('?');
    if (queryStart >= 0 || value.startsWith('?')) {
      const query = value.startsWith('?') ? value : value.slice(queryStart);
      const search = new URLSearchParams(query);
      const id = search.get('id');
      if (id) return id;
    }

    const pathOnly = value.split('?')[0]?.replace(/^\/+|\/+$/g, '') ?? '';
    if (!pathOnly) return null;
    return pathOnly.split('/')[0] ?? null;
  }

  if (typeof window === 'undefined') return null;
  const search = new URLSearchParams(window.location.search);
  return search.get('id');
}

export function buildProjectUrl(projectId: string, applicationId?: string): string {
  const base = getBasePath().replace(/\/+$/, '');
  const search = new URLSearchParams({ id: projectId });
  if (applicationId) {
    search.set('applicationId', applicationId);
  }
  return `${base}/?${search.toString()}`;
}

export function buildProjectUrlForConfig(config: Pick<ActiveProjectConfig, 'id' | 'vfsProjectId' | 'applicationId'>): string {
  const projectId = config.id ?? config.vfsProjectId;
  return buildProjectUrl(projectId, config.applicationId);
}

export function navigateToProject(projectId: string, applicationId?: string): void {
  const url = buildProjectUrl(projectId, applicationId);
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

export function navigateToProjectConfig(config: Pick<ActiveProjectConfig, 'id' | 'vfsProjectId' | 'applicationId'>): void {
  const projectId = config.id ?? config.vfsProjectId;
  navigateToProject(projectId, config.applicationId);
}

export function useProjectIdFromUrl(): {
  urlProjectId: string | null;
  navigateToProject: (projectId: string, applicationId?: string) => void;
  navigateToProjectConfig: (config: Pick<ActiveProjectConfig, 'id' | 'vfsProjectId' | 'applicationId'>) => void;
} {
  const urlProjectId = useMemo(() => parseProjectIdFromUrl(), []);

  const navigate = useCallback((projectId: string, applicationId?: string) => {
    navigateToProject(projectId, applicationId);
  }, []);
  const navigateConfig = useCallback((config: Pick<ActiveProjectConfig, 'id' | 'vfsProjectId' | 'applicationId'>) => {
    navigateToProjectConfig(config);
  }, []);

  return { urlProjectId, navigateToProject: navigate, navigateToProjectConfig: navigateConfig };
}
