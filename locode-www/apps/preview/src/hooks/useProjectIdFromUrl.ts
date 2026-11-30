import { useMemo } from 'react';
import {
  buildPlatformPageUrl,
  platformBasePath,
  resolvePlatformPage,
} from '../../../documents/site-path';
import type { ActiveProjectConfig } from '../constants';

export function parseProjectIdFromUrl(input?: string): string | null {
  if (input === undefined && typeof window === 'undefined') return null;
  const url = new URL(input ?? window.location.href, 'http://localhost');
  if (resolvePlatformPage(url.pathname, url.search, import.meta.env.BASE_URL) !== 'ide')
    return null;
  return url.searchParams.get('id')?.trim() ?? null;
}

/** Drop the one-time login token and IDE tenant hint after the host consumes them. */
export function buildCanonicalProjectUrl(
  pathname: string,
  search: string,
  hash = '',
): string | null {
  const page = resolvePlatformPage(pathname, search, import.meta.env.BASE_URL);
  if (page !== 'ide' && page !== 'admin') return null;
  const params = new URLSearchParams(search);
  const removeTenant = page === 'ide' && params.has('topUnit');
  if (!params.has('token') && !removeTenant) return null;
  params.delete('token');
  if (removeTenant) params.delete('topUnit');
  return `${pathname}${params.size ? `?${params}` : ''}${hash}`;
}

export function buildProjectUrl(projectId: string): string {
  return buildPlatformPageUrl('ide', platformBasePath(import.meta.env.BASE_URL), { id: projectId });
}

export function navigateToProject(projectId: string): void {
  window.location.assign(buildProjectUrl(projectId));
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

  return { urlProjectId, navigateToProject, navigateToProjectConfig };
}
