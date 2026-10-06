import { permissionText } from '../../i18n';
import type { PluginFileSystemService } from '@shenbi/editor-plugin-api';
import type { PermissionApiMethod, PermissionApiResource } from '../../types';

interface ApiFileOption {
  label?: string;
  rawValue?: string;
  filePath?: string;
  fileName?: string;
  path?: string;
}

interface GatewayDocumentLike {
  id?: string;
  name?: string;
  type?: string;
  nodes?: Array<{
    kind?: string;
    config?: Record<string, unknown>;
  }>;
  meta?: {
    taskType?: string;
    routeUrl?: string;
    optDesc?: string;
  };
}

const METHOD_BY_TASK_TYPE: Record<string, PermissionApiMethod> = {
  G: 'GET',
  P: 'POST',
  U: 'PUT',
  D: 'DELETE',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isApiFileOption(value: unknown): value is ApiFileOption {
  return (
    isRecord(value) &&
    typeof value.rawValue === 'string' &&
    (typeof value.label === 'string' || typeof value.fileName === 'string')
  );
}

function isGatewayDocument(value: unknown): value is GatewayDocumentLike {
  return isRecord(value) && value.type === 'api-gateway';
}

function normalizeMethod(value: unknown): PermissionApiMethod | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const method = value.trim().toUpperCase();
  if (method === 'GET' || method === 'POST' || method === 'PUT' || method === 'DELETE') {
    return method;
  }
  return METHOD_BY_TASK_TYPE[method];
}

function normalizeRoute(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const route = value.trim();
  if (!route) {
    return undefined;
  }
  return route.startsWith('/') ? route : `/${route}`;
}

function getFileName(option: ApiFileOption): string {
  return (
    option.fileName?.trim() ||
    option.label?.trim() ||
    option.rawValue ||
    permissionText('unnamedAPI')
  );
}

function getDisplayName(document: GatewayDocumentLike, option: ApiFileOption): string {
  return document.name?.trim() || getFileName(option).replace(/\.api(\.json)?$/i, '');
}

function getGroupName(option: ApiFileOption): string {
  const filePath = option.filePath?.trim();
  if (!filePath) {
    return permissionText('aPIFiles');
  }
  const segments = filePath.split(/[\\/]/).filter(Boolean);
  if (segments.length <= 1) {
    return permissionText('aPIFiles');
  }
  return segments.slice(0, -1).join('/');
}

function getStartConfig(document: GatewayDocumentLike): Record<string, unknown> | undefined {
  const startNode = document.nodes?.find((node) => node.kind === 'start');
  return isRecord(startNode?.config) ? startNode.config : undefined;
}

function buildPermissionKey(route: string, method: PermissionApiMethod, fileId: string): string {
  const normalizedRoute = route
    .replace(/^\/+/, '')
    .replace(/\/+/g, ':')
    .replace(/[^a-zA-Z0-9:_-]+/g, ':')
    .replace(/:+/g, ':')
    .replace(/^:+|:+$/g, '')
    .toLowerCase();
  if (normalizedRoute) {
    return `${normalizedRoute}:${method.toLowerCase()}`;
  }
  return `api:${fileId}`;
}

function toApiResource(
  option: ApiFileOption,
  document: GatewayDocumentLike,
): PermissionApiResource {
  const startConfig = getStartConfig(document);
  const method =
    normalizeMethod(startConfig?.httpMethod) ?? normalizeMethod(document.meta?.taskType) ?? 'GET';
  const route = normalizeRoute(document.meta?.routeUrl) ?? normalizeRoute(startConfig?.path) ?? '/';
  // 同步 VFS 的本地文件 ID 可以与后台草稿 ID 不同；文档 ID 由后台 optApiId 水合，
  // 必须优先用它与 F_ROLE_POWER.OPT_API_ID 对齐。
  const fileId = document.id?.trim() || option.rawValue || getFileName(option);
  return {
    id: fileId,
    group: getGroupName(option),
    name: getDisplayName(document, option),
    method,
    path: route,
    permission: buildPermissionKey(route, method, fileId),
    description: document.meta?.optDesc?.trim() || getFileName(option),
  };
}

export async function loadApiResourcesFromFilesystem(
  filesystem: PluginFileSystemService | undefined,
): Promise<PermissionApiResource[]> {
  if (!filesystem?.queryFileOptions || !filesystem.readFile) {
    return [];
  }

  const options = filesystem.queryFileOptions('api').filter(isApiFileOption);
  const resources = await Promise.all(
    options.map(async (option) => {
      try {
        const content = await filesystem.readFile(option.rawValue!);
        if (!isGatewayDocument(content)) {
          return null;
        }
        return toApiResource(option, content);
      } catch {
        return null;
      }
    }),
  );

  return resources
    .filter((resource): resource is PermissionApiResource => Boolean(resource))
    .filter((resource) => !resource.path.startsWith('/__menu_permission/'))
    .sort(
      (left, right) => left.group.localeCompare(right.group) || left.name.localeCompare(right.name),
    );
}
