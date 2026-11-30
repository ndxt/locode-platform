import {
  buildPlatformPageUrl,
  platformBasePath,
  resolvePlatformPage,
} from '../../../documents/site-path';

export interface LocodeShellContext {
  source: 'locode';
  /** Bare IDE entry for selecting an application before opening the editor. */
  applicationPicker?: true;
  /** Canonical route/public entry key from the shell URL. */
  projectId?: string;
  /** Locode backend application identifier used by auth/VFS/API calls. */
  applicationId?: string;
  /** External bootstrap topUnit hint from the shell URL. */
  bootstrapTopUnit?: string;
  /** External bootstrap x-auth-token hint from the shell URL. */
  bootstrapToken?: string;
  moduleId?: string;
  moduleName?: string;
  fileId?: string;
  resourceType?: 'page' | 'api';
  resourceTypeLabel?: string;
  appName?: string;
}

export const LOCODE_ADMIN_WORKSPACE_ID = 'shenbi-locode-shell';
export const LOCODE_IDE_WORKSPACE_ID = 'shenbi-locode-shell-ide';

function normalizeQueryValue(value: string | null): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

/** Application writes use their loaded owner; tenant selection belongs to the admin workbench. */
export function resolveLocodeHostTopUnit(input: {
  projectId?: string | undefined;
  resolvedApplicationTopUnit?: string | undefined;
  selectedTopUnit?: string | undefined;
  resolvedTopUnit?: string | undefined;
}): string | undefined {
  if (normalizeQueryValue(input.projectId ?? null)) {
    return normalizeQueryValue(input.resolvedApplicationTopUnit ?? null);
  }
  return (
    normalizeQueryValue(input.selectedTopUnit ?? null) ??
    normalizeQueryValue(input.resolvedTopUnit ?? null)
  );
}

export function resolveLocodeShellWorkspaceId(context = parseLocodeShellContext()): string {
  return context.projectId || context.applicationPicker
    ? LOCODE_IDE_WORKSPACE_ID
    : LOCODE_ADMIN_WORKSPACE_ID;
}

/** Return from an application editor without carrying file or application routing state. */
export function buildLocodeTenantWorkbenchUrl(topUnit?: string): string | null {
  const normalizedTopUnit = normalizeQueryValue(topUnit ?? null);
  if (!normalizedTopUnit) return null;
  return buildPlatformPageUrl('admin', platformBasePath(import.meta.env.BASE_URL), {
    topUnit: normalizedTopUnit,
  });
}

export function buildCanonicalLocodeAdminUrl(
  pathname: string,
  search: string,
  topUnit?: string,
  hash = '',
): string | null {
  const normalizedTopUnit = normalizeQueryValue(topUnit ?? null);
  if (
    !normalizedTopUnit ||
    resolvePlatformPage(pathname, search, import.meta.env.BASE_URL) !== 'admin'
  ) {
    return null;
  }
  const params = new URLSearchParams(search);
  if (params.get('topUnit') === normalizedTopUnit) return null;
  params.set('topUnit', normalizedTopUnit);
  params.delete('token');
  return `${pathname}?${params}${hash}`;
}

export function parseLocodeShellContext(
  search = window.location.search,
  pathname = window.location.pathname,
): LocodeShellContext {
  const params = new URLSearchParams(search);
  const page = resolvePlatformPage(pathname, search, import.meta.env.BASE_URL);
  const routeId =
    page === 'ide' || page === 'helpdoc' ? normalizeQueryValue(params.get('id')) : undefined;
  const bootstrapTopUnit = page === 'admin' ? normalizeQueryValue(params.get('topUnit')) : undefined;
  const bootstrapToken = normalizeQueryValue(params.get('token'));
  const resourceType = params.get('resourceType');
  const normalizedResourceType =
    resourceType === 'api' ? 'api' : resourceType === 'page' ? 'page' : undefined;
  const fileId = normalizeQueryValue(params.get('fileId'));

  return {
    source: 'locode',
    ...(page === 'ide' && !routeId ? { applicationPicker: true as const } : {}),
    ...(routeId ? { projectId: routeId, applicationId: routeId } : {}),
    resourceTypeLabel:
      normalizedResourceType === 'api'
        ? '后台接口'
        : normalizedResourceType === 'page'
          ? '后台页面'
          : '后台资源',
    ...(bootstrapTopUnit ? { bootstrapTopUnit } : {}),
    ...(bootstrapToken ? { bootstrapToken } : {}),
    ...(params.get('moduleId') ? { moduleId: params.get('moduleId')! } : {}),
    ...(params.get('moduleName') ? { moduleName: params.get('moduleName')! } : {}),
    ...(fileId ? { fileId } : {}),
    ...(normalizedResourceType ? { resourceType: normalizedResourceType } : {}),
    ...(params.get('appName') ? { appName: params.get('appName')! } : {}),
  };
}
