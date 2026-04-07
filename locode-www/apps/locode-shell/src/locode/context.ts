export interface LocodeShellContext {
  source: 'locode';
  projectId: string;
  applicationId?: string;
  moduleId?: string;
  moduleName?: string;
  fileId?: string;
  resourceType?: 'page' | 'api';
  resourceTypeLabel?: string;
  appName?: string;
}

export function parseLocodeShellContext(search = window.location.search): LocodeShellContext | null {
  const params = new URLSearchParams(search);
  const source = params.get('source');
  const applicationId = params.get('applicationId');

  if (source !== 'locode') {
    return null;
  }

  const resourceType = params.get('resourceType');
  const normalizedResourceType = resourceType === 'api' ? 'api' : resourceType === 'page' ? 'page' : undefined;
  const fileId =
    params.get('fileId')
    || params.get('pageId')
    || params.get('optApiId')
    || undefined;

  return {
    source: 'locode',
    projectId: params.get('id') || (applicationId ? `locode-${applicationId}` : 'locode-shell'),
    resourceTypeLabel:
      normalizedResourceType === 'api'
        ? '后台接口'
        : normalizedResourceType === 'page'
          ? '后台页面'
          : '后台资源',
    ...(applicationId ? { applicationId } : {}),
    ...(params.get('moduleId') ? { moduleId: params.get('moduleId')! } : {}),
    ...(params.get('moduleName') ? { moduleName: params.get('moduleName')! } : {}),
    ...(fileId ? { fileId } : {}),
    ...(normalizedResourceType ? { resourceType: normalizedResourceType } : {}),
    ...(params.get('appName') ? { appName: params.get('appName')! } : {}),
  };
}
