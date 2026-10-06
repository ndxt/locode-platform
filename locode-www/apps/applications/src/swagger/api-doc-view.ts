import { applicationsText } from '../i18n';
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
    throw new Error(applicationsText('publishedMetadataIsMissingAValidAPI'));
  }

  const warnings = Array.isArray(view.warnings)
    ? view.warnings.filter(
        (value): value is string => typeof value === 'string' && Boolean(value.trim()),
      )
    : [];
  const parameters: ApiDocParameter[] = [];
  if (view.parameters != null && !Array.isArray(view.parameters)) {
    warnings.push(applicationsText('theRequestParameterMetadataFormatIsInvalid'));
  } else if (view.parameters == null) {
    warnings.push(applicationsText('noRequestParameterContractHasBeenDeclared'));
  }
  for (const parameter of Array.isArray(view.parameters) ? view.parameters : []) {
    if (!isRecord(parameter) || !nonBlank(parameter.paramName)) {
      warnings.push(applicationsText('aRequestParameterHasNoParamNameAnd'));
      continue;
    }
    const location = nonBlank(parameter.paramIn)?.toLowerCase() ?? 'query';
    if (!PARAMETER_LOCATIONS.has(location)) {
      warnings.push(applicationsText('invalidParameterLocation', { value0: parameter.paramName }));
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
    if (source.schema != null && !isRecord(source.schema))
      warnings.push(applicationsText('invalidMediaStructure', { value0: label }));
    if (!media.contentType && (media.schema || Object.hasOwn(media, 'example'))) {
      warnings.push(applicationsText('missingMediaType', { value0: label }));
    }
    return media;
  }

  const responses: ApiDocResponse[] = [];
  const responseStatuses = new Set<string>();
  if (view.responses != null && !Array.isArray(view.responses))
    warnings.push(applicationsText('theResponseContractFormatIsInvalid'));
  for (const response of Array.isArray(view.responses) ? view.responses : []) {
    if (!isRecord(response) || !nonBlank(response.statusCode)) {
      warnings.push(applicationsText('aResponseHasNoStringStatusCodeAnd'));
      continue;
    }
    const statusCode = nonBlank(response.statusCode)!;
    if (responseStatuses.has(statusCode)) {
      warnings.push(applicationsText('duplicateResponseStatus', { value0: statusCode }));
      continue;
    }
    responseStatuses.add(statusCode);
    responses.push({
      statusCode,
      ...readMedia(response, applicationsText('responseLabel', { value0: statusCode })),
    });
  }
  if (responses.length === 0)
    warnings.push(applicationsText('noResponseContractIsDeclaredStatusCodes'));
  const requestBody = isRecord(view.requestBody)
    ? readMedia(view.requestBody, applicationsText('requestBody'))
    : undefined;
  if (view.requestBody != null && !isRecord(view.requestBody))
    warnings.push(applicationsText('theRequestBodyContractFormatIsInvalid'));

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
