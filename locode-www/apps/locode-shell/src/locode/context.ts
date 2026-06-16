export interface LocodeShellContext {
  source: 'locode';
  /** Entry scene hint from the URL. `shell` means the full IDE workspace. */
  entryMode?: 'shell';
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

function parseLocodeEntryMode(params: URLSearchParams): LocodeShellContext['entryMode'] {
  const mode = params.get('mode')?.trim();
  return mode === 'shell' ? 'shell' : undefined;
}

export function resolveLocodeShellWorkspaceId(
  input: Pick<LocodeShellContext, 'entryMode'> | string = window.location.search,
): string {
  const entryMode =
    typeof input === 'string'
      ? parseLocodeEntryMode(new URLSearchParams(input))
      : input.entryMode;
  return entryMode === 'shell' ? LOCODE_IDE_WORKSPACE_ID : LOCODE_ADMIN_WORKSPACE_ID;
}

export function parseLocodeShellContext(search = window.location.search): LocodeShellContext {
  const params = new URLSearchParams(search);
  const entryMode = parseLocodeEntryMode(params);
  const id = params.get('id')?.trim() || undefined;
  const legacyApplicationId = params.get('applicationId')?.trim() || undefined;
  const routeId = id ?? legacyApplicationId;
  const applicationId = routeId;
  const bootstrapTopUnit = params.get('unit')?.trim() || undefined;
  const bootstrapToken = params.get('token')?.trim() || undefined;
  const resourceType = params.get('resourceType');
  const normalizedResourceType =
    resourceType === 'api' ? 'api' : resourceType === 'page' ? 'page' : undefined;
  const fileId =
    params.get('fileId') || params.get('pageId') || params.get('optApiId') || undefined;

  return {
    source: 'locode',
    ...(entryMode ? { entryMode } : {}),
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
