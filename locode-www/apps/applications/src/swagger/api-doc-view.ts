export type ApiDocHttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface ApiDocParameter extends Record<string, unknown> {
  paramName: string;
  paramIn: 'query' | 'path' | 'header' | 'cookie';
  required?: boolean | string[];
  type?: string | string[];
  format?: string;
  description?: string;
  defaultValue?: unknown;
  example?: unknown;
  enum?: unknown[];
}

export interface ApiDocMedia {
  contentType?: string;
  required?: boolean;
  description?: string;
  schema?: Record<string, unknown>;
  example?: unknown;
}

export interface ApiDocResponse extends ApiDocMedia {
  statusCode: string;
}

/** The current backend ApiDocView, with no saved Swagger/OpenAPI snapshot. */
export interface ApiDocView {
  optApiId: string;
  optName: string;
  applicationId: string;
  applicationName?: string;
  optDesc?: string;
  moduleId?: string;
  moduleName?: string;
  taskType?: string;
  httpMethod: ApiDocHttpMethod;
  routeUrl?: string;
  gatewayUrl?: string;
  runUrl?: string;
  apiTag?: string;
  parameters: ApiDocParameter[];
  requestBody?: ApiDocMedia;
  responses: ApiDocResponse[];
  fakeData?: unknown;
  warnings: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function nonBlank(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** Use the backend's complete gateway URL; do not compose a second route prefix. */
export function getApiDocCallPath(document: ApiDocView): string {
  return (document.routeUrl ? document.gatewayUrl : document.runUrl) ?? '';
}

const HTTP_METHODS = new Set<string>(['GET', 'POST', 'PUT', 'DELETE']);
const PARAMETER_LOCATIONS = new Set<string>(['query', 'path', 'header', 'cookie']);

/** Validate display fields while preserving declared constraints and examples verbatim. */
export function parseApiDocView(view: Record<string, unknown>): ApiDocView {
  const id = nonBlank(view.optApiId);
  const applicationId = nonBlank(view.applicationId);
  const method = nonBlank(view.httpMethod)?.toUpperCase();
  const routeUrl = nonBlank(view.routeUrl);
  const gatewayUrl = nonBlank(view.gatewayUrl);
  const runUrl = nonBlank(view.runUrl);
  if (
    !id ||
    !applicationId ||
    !method ||
    !HTTP_METHODS.has(method) ||
    !(routeUrl ? gatewayUrl : runUrl)
  ) {
    throw new Error('正式元数据缺少有效的接口 ID、项目 ID、HTTP 方法或调用地址');
  }

  const warnings = Array.isArray(view.warnings)
    ? view.warnings.filter(
        (value): value is string => typeof value === 'string' && Boolean(value.trim()),
      )
    : [];
  const parameters: ApiDocParameter[] = [];
  if (view.parameters != null && !Array.isArray(view.parameters)) {
    warnings.push('请求参数元数据格式无效');
  } else if (view.parameters == null) {
    warnings.push('尚未声明请求参数合同');
  }
  for (const parameter of Array.isArray(view.parameters) ? view.parameters : []) {
    if (!isRecord(parameter) || !nonBlank(parameter.paramName)) {
      warnings.push('请求参数缺少 paramName，未用于展示');
      continue;
    }
    const location = nonBlank(parameter.paramIn)?.toLowerCase() ?? 'query';
    if (!PARAMETER_LOCATIONS.has(location)) {
      warnings.push(`参数 ${parameter.paramName} 的位置无效，未用于展示`);
      continue;
    }
    parameters.push({
      ...structuredClone(parameter),
      paramName: nonBlank(parameter.paramName)!,
      paramIn: location as ApiDocParameter['paramIn'],
    });
  }

  function readMedia(source: Record<string, unknown>, label: string): ApiDocMedia {
    const contentType = nonBlank(source.contentType);
    const media: ApiDocMedia = {
      ...(contentType ? { contentType } : {}),
      ...(typeof source.required === 'boolean' ? { required: source.required } : {}),
      ...(typeof source.description === 'string' ? { description: source.description } : {}),
      ...(isRecord(source.schema) ? { schema: structuredClone(source.schema) } : {}),
      ...(Object.hasOwn(source, 'example') ? { example: structuredClone(source.example) } : {}),
    };
    if (source.schema != null && !isRecord(source.schema)) warnings.push(`${label}结构格式无效`);
    if (!media.contentType && (media.schema || Object.hasOwn(media, 'example'))) {
      warnings.push(`${label}尚未声明媒体类型`);
    }
    return media;
  }

  const responses: ApiDocResponse[] = [];
  const responseStatuses = new Set<string>();
  if (view.responses != null && !Array.isArray(view.responses)) warnings.push('响应合同格式无效');
  for (const response of Array.isArray(view.responses) ? view.responses : []) {
    if (!isRecord(response) || !nonBlank(response.statusCode)) {
      warnings.push('响应缺少字符串 statusCode，未用于展示');
      continue;
    }
    const statusCode = nonBlank(response.statusCode)!;
    if (responseStatuses.has(statusCode)) {
      warnings.push(`响应状态 ${statusCode} 重复，保留首项`);
      continue;
    }
    responseStatuses.add(statusCode);
    responses.push({ statusCode, ...readMedia(response, `响应 ${statusCode} `) });
  }
  if (responses.length === 0) warnings.push('尚未声明响应合同，未推断状态码或响应结构');
  const requestBody = isRecord(view.requestBody)
    ? readMedia(view.requestBody, '请求体')
    : undefined;
  if (view.requestBody != null && !isRecord(view.requestBody)) warnings.push('请求体合同格式无效');

  const applicationName = nonBlank(view.applicationName);
  const moduleId = nonBlank(view.moduleId);
  const moduleName = nonBlank(view.moduleName);
  const taskType = nonBlank(view.taskType);
  const apiTag = nonBlank(view.apiTag);
  return {
    optApiId: id,
    optName: nonBlank(view.optName) ?? id,
    applicationId,
    ...(typeof view.optDesc === 'string' ? { optDesc: view.optDesc } : {}),
    ...(applicationName ? { applicationName } : {}),
    ...(moduleId ? { moduleId } : {}),
    ...(moduleName ? { moduleName } : {}),
    ...(taskType ? { taskType } : {}),
    httpMethod: method as ApiDocHttpMethod,
    ...(routeUrl ? { routeUrl } : {}),
    ...(gatewayUrl ? { gatewayUrl } : {}),
    ...(runUrl ? { runUrl } : {}),
    ...(apiTag ? { apiTag } : {}),
    parameters,
    ...(requestBody ? { requestBody } : {}),
    responses,
    ...(view.fakeData != null ? { fakeData: structuredClone(view.fakeData) } : {}),
    warnings: [...new Set(warnings)],
  };
}
