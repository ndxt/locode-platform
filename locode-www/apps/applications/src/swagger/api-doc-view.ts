import type { OpenApiDocument } from './application-swagger';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function nonBlank(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

const SCHEMA_KEYS = [
  'type',
  'format',
  'title',
  'enum',
  'const',
  'items',
  'properties',
  'additionalProperties',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'pattern',
  'minItems',
  'maxItems',
  'uniqueItems',
  'minProperties',
  'maxProperties',
  'oneOf',
  'anyOf',
  'allOf',
  'not',
  '$ref',
  '$defs',
  'nullable',
  'readOnly',
  'writeOnly',
  'default',
  'description',
  'additionalItems',
  'contains',
  'minContains',
  'maxContains',
  'prefixItems',
  'propertyNames',
  'patternProperties',
  'dependencies',
  'dependentRequired',
  'dependentSchemas',
  'unevaluatedItems',
  'unevaluatedProperties',
  'if',
  'then',
  'else',
] as const;
const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD']);

/** A deterministic, in-memory presentation of the current backend ApiDocView. Never a saved contract. */
export function presentApiDocView(view: Record<string, unknown>): {
  spec: OpenApiDocument;
  warnings: string[];
} {
  const id = nonBlank(view.optApiId);
  const name = nonBlank(view.optName) ?? id;
  const method = nonBlank(view.httpMethod)?.toUpperCase();
  const path = nonBlank(view.routeUrl) ? nonBlank(view.gatewayUrl) : nonBlank(view.runUrl);
  if (!id || !name || !method || !HTTP_METHODS.has(method) || !path) {
    throw new Error('正式元数据缺少有效的接口 ID、HTTP 方法或调用地址');
  }
  const warnings = Array.isArray(view.warnings)
    ? view.warnings.filter(
        (value): value is string => typeof value === 'string' && Boolean(value.trim()),
      )
    : [];
  const parameters: Record<string, unknown>[] = [];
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
    if (!['query', 'path', 'cookie', 'header'].includes(location)) {
      warnings.push(`参数 ${parameter.paramName} 的位置无效，未用于展示`);
      continue;
    }
    const schema = Object.fromEntries(
      SCHEMA_KEYS.filter((key) => Object.hasOwn(parameter, key)).map((key) => [
        key,
        structuredClone(parameter[key]),
      ]),
    );
    if (Array.isArray(parameter.required)) schema.required = structuredClone(parameter.required);
    if (Object.hasOwn(parameter, 'defaultValue'))
      schema.default = structuredClone(parameter.defaultValue);
    if (Object.hasOwn(parameter, 'example')) schema.example = structuredClone(parameter.example);
    parameters.push({
      name: parameter.paramName,
      in: location,
      ...(typeof parameter.required === 'boolean' || location === 'path'
        ? { required: location === 'path' || parameter.required === true }
        : {}),
      ...(typeof parameter.description === 'string' ? { description: parameter.description } : {}),
      ...(Object.hasOwn(parameter, 'example')
        ? { example: structuredClone(parameter.example) }
        : {}),
      schema,
    });
  }

  function mediaContent(source: Record<string, unknown>, label: string): Record<string, unknown> {
    const media = {
      ...(isRecord(source.schema) ? { schema: structuredClone(source.schema) } : {}),
      ...(Object.hasOwn(source, 'example') ? { example: structuredClone(source.example) } : {}),
    };
    const contentType = nonBlank(source.contentType);
    if (source.schema != null && !isRecord(source.schema)) warnings.push(`${label}结构格式无效`);
    if (contentType) return { content: { [contentType]: media } };
    if (Object.keys(media).length === 0) return {};
    if (!contentType) {
      warnings.push(`${label}尚未声明媒体类型`);
      return {
        ...(media.schema ? { 'x-locode-schema': media.schema } : {}),
        ...(Object.hasOwn(media, 'example') ? { 'x-locode-example': media.example } : {}),
      };
    }
    return {};
  }

  const responses: Record<string, unknown> = {};
  if (view.responses != null && !Array.isArray(view.responses)) warnings.push('响应合同格式无效');
  for (const response of Array.isArray(view.responses) ? view.responses : []) {
    if (!isRecord(response) || !nonBlank(response.statusCode)) {
      warnings.push('响应缺少字符串 statusCode，未用于展示');
      continue;
    }
    const status = nonBlank(response.statusCode)!;
    if (Object.hasOwn(responses, status)) {
      warnings.push(`响应状态 ${status} 重复，保留首项`);
      continue;
    }
    responses[status] = {
      description: typeof response.description === 'string' ? response.description : '',
      ...mediaContent(response, `响应 ${status} `),
    };
  }
  if (Object.keys(responses).length === 0)
    warnings.push('尚未声明响应合同，未推断状态码或响应结构');
  const requestBody = isRecord(view.requestBody)
    ? {
        ...(typeof view.requestBody.required === 'boolean'
          ? { required: view.requestBody.required }
          : {}),
        ...(typeof view.requestBody.description === 'string'
          ? { description: view.requestBody.description }
          : {}),
        ...mediaContent(view.requestBody, '请求体'),
      }
    : undefined;
  if (view.requestBody != null && !isRecord(view.requestBody)) warnings.push('请求体合同格式无效');
  const operation = {
    operationId: id,
    summary: name,
    ...(typeof view.optDesc === 'string' ? { description: view.optDesc } : {}),
    ...(nonBlank(view.routeUrl) ? { 'x-locode-route-url': view.routeUrl } : {}),
    ...(nonBlank(view.gatewayUrl) ? { 'x-locode-gateway-url': view.gatewayUrl } : {}),
    ...(view.fakeData != null ? { 'x-locode-fake-data': structuredClone(view.fakeData) } : {}),
    parameters,
    ...(requestBody ? { requestBody } : {}),
    responses,
  };
  return {
    spec: {
      openapi: '3.0.3',
      info: { title: name, version: '1.0.0' },
      paths: { [path]: { [method.toLowerCase()]: operation } },
    },
    warnings: [...new Set(warnings)],
  };
}
