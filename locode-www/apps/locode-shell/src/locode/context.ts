export interface LocodeShellContext {
  source: 'locode';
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

function readLocodeProjectId(params: URLSearchParams): string | undefined {
  return normalizeQueryValue(params.get('id')) ?? normalizeQueryValue(params.get('applicationId'));
}

function readLocodeTopUnit(params: URLSearchParams): string | undefined {
  return normalizeQueryValue(params.get('topUnit')) ?? normalizeQueryValue(params.get('unit'));
}

export function resolveLocodeShellWorkspaceId(
  input:
    | Pick<LocodeShellContext, 'projectId' | 'applicationId' | 'bootstrapTopUnit'>
    | string = window.location.search,
): string {
  if (typeof input === 'string') {
    const params = new URLSearchParams(input);
    if (readLocodeProjectId(params)) {
      return LOCODE_IDE_WORKSPACE_ID;
    }
    if (readLocodeTopUnit(params)) {
      return LOCODE_ADMIN_WORKSPACE_ID;
    }
    return LOCODE_ADMIN_WORKSPACE_ID;
  }

  const hasProjectId = Boolean(
    normalizeQueryValue(input.projectId ?? null) ??
    normalizeQueryValue(input.applicationId ?? null),
  );
  if (hasProjectId) {
    return LOCODE_IDE_WORKSPACE_ID;
  }
  if (normalizeQueryValue(input.bootstrapTopUnit ?? null)) {
    return LOCODE_ADMIN_WORKSPACE_ID;
  }
  return LOCODE_ADMIN_WORKSPACE_ID;
}

/** Return from an application editor without carrying file or application routing state. */
export function buildLocodeTenantWorkbenchUrl(pathname: string, topUnit?: string): string | null {
  const normalizedTopUnit = normalizeQueryValue(topUnit ?? null);
  if (!normalizedTopUnit) return null;
  return `${pathname}?${new URLSearchParams({ topUnit: normalizedTopUnit })}`;
}

export function buildCanonicalLocodeAdminUrl(
  pathname: string,
  search: string,
  topUnit?: string,
  hash = '',
): string | null {
  const normalizedTopUnit = normalizeQueryValue(topUnit ?? null);
  if (!normalizedTopUnit) {
    return null;
  }

  const currentSearch = search ? (search.startsWith('?') ? search : `?${search}`) : '';
  const currentUrl = `${pathname}${currentSearch}${hash}`;
  const currentParams = new URLSearchParams(currentSearch);
  if (readLocodeProjectId(currentParams)) {
    return null;
  }

  const nextParams = new URLSearchParams();
  nextParams.set('topUnit', normalizedTopUnit);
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

export function parseLocodeShellContext(search = window.location.search): LocodeShellContext {
  const params = new URLSearchParams(search);
  const routeId = readLocodeProjectId(params);
  const applicationId = routeId;
  const bootstrapTopUnit = readLocodeTopUnit(params);
  const bootstrapToken = normalizeQueryValue(params.get('token'));
  const resourceType = params.get('resourceType');
  const normalizedResourceType =
    resourceType === 'api' ? 'api' : resourceType === 'page' ? 'page' : undefined;
  const fileId =
    normalizeQueryValue(params.get('fileId')) ??
    normalizeQueryValue(params.get('pageId')) ??
    normalizeQueryValue(params.get('optApiId'));

  return {
    source: 'locode',
    ...(routeId ? { projectId: routeId } : {}),
    resourceTypeLabel:
      normalizedResourceType === 'api'
        ? '后台接口'
        : normalizedResourceType === 'page'
          ? '后台页面'
          : '后台资源',
    ...(applicationId ? { applicationId } : {}),
    ...(bootstrapTopUnit ? { bootstrapTopUnit } : {}),
    ...(bootstrapToken ? { bootstrapToken } : {}),
    ...(params.get('moduleId') ? { moduleId: params.get('moduleId')! } : {}),
    ...(params.get('moduleName') ? { moduleName: params.get('moduleName')! } : {}),
    ...(fileId ? { fileId } : {}),
    ...(normalizedResourceType ? { resourceType: normalizedResourceType } : {}),
    ...(params.get('appName') ? { appName: params.get('appName')! } : {}),
  };
}
