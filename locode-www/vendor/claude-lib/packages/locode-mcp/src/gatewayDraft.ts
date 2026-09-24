import { firstString, isRecord } from './utils.js';
import type { GatewaySwaggerInferenceResult } from './gatewaySwaggerInference.js';

export interface LocodeGatewayDocument {
  id: string;
  name: string;
  type: 'api-gateway';
  nodes: unknown[];
  edges: unknown[];
  params?: unknown;
  extProps?: Record<string, unknown>;
  viewport?: unknown;
  meta?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface GatewaySwaggerPayload {
  openapi: '3.0.3';
  source: 'locode-gateway';
  generatedAt: string;
  spec: Record<string, unknown>;
  requestSchema: Record<string, unknown>;
  responseSchema: Record<string, unknown>;
  warnings?: string[];
}

const FRONTEND_TO_BACKEND_KIND: Record<string, string> = {
  end: 'results',
  'loop-start': 'cycle',
  'loop-end': 'finishCycle',
  'loop-break': 'jumpCycle',
  'loop-continue': 'jumpCycle',
  'call-module': 'callModule',
  'define-data': 'defineData',
  'sql-query': 'sqlQuery',
  'sql-run': 'sqlRun',
  'sql-write': 'sqlWrite',
};

export function backendDraftToGatewayDocument(
  draft: unknown,
  fallback: { id: string; name: string },
): LocodeGatewayDocument {
  const raw = isRecord(draft) ? draft : {};
  const schemaProps = parseJsonLike(raw.schemaProps);
  const extProps = parseJsonLike(raw.extProps);
  const transactionMeta = isRecord(extProps)
    ? pickDefined(extProps, ['transactionErrorPolicy'])
    : {};
  const storedDocument =
    isRecord(schemaProps) && isRecord(schemaProps.gatewayEditorDocument)
      ? schemaProps.gatewayEditorDocument
      : undefined;
  if (
    isRecord(storedDocument) &&
    storedDocument.type === 'api-gateway' &&
    Array.isArray(storedDocument.nodes) &&
    Array.isArray(storedDocument.edges)
  ) {
    return {
      ...storedDocument,
      id: firstString(raw, ['optApiId']) ?? firstString(storedDocument, ['id']) ?? fallback.id,
      name: firstString(raw, ['optName']) ?? firstString(storedDocument, ['name']) ?? fallback.name,
      type: 'api-gateway',
      ...(isRecord(extProps) ? { extProps: structuredClone(extProps) } : {}),
      meta: {
        ...(isRecord(storedDocument.meta) ? storedDocument.meta : {}),
        ...transactionMeta,
        ...pickDefined(raw, [
          'routeUrl',
          'taskType',
          'taskCron',
          'requestBodyType',
          'optDesc',
          'exitWhenError',
          'logLevel',
          'apiTag',
          'fakeData',
        ]),
      },
    } as LocodeGatewayDocument;
  }

  const flow = parseJsonLike(raw.dataOptDescJson);
  const flowRecord = isRecord(flow) ? flow : {};
  const fullDocument = flowRecord.type === 'api-gateway' ? flowRecord : {};

  return {
    ...fullDocument,
    id: firstString(fullDocument, ['id']) ?? fallback.id,
    name: firstString(fullDocument, ['name']) ?? firstString(raw, ['optName']) ?? fallback.name,
    type: 'api-gateway',
    ...(isRecord(extProps) ? { extProps: structuredClone(extProps) } : {}),
    nodes: normalizeArray(fullDocument.nodes) ?? normalizeArray(flowRecord.nodes) ?? [],
    edges: normalizeArray(fullDocument.edges) ?? normalizeArray(flowRecord.edges) ?? [],
    ...(fullDocument.params !== undefined || flowRecord.params !== undefined
      ? { params: fullDocument.params ?? flowRecord.params }
      : {}),
    ...(fullDocument.viewport !== undefined || flowRecord.viewport !== undefined
      ? { viewport: fullDocument.viewport ?? flowRecord.viewport }
      : {}),
    meta: {
      ...(isRecord(fullDocument.meta) ? fullDocument.meta : {}),
      ...transactionMeta,
      ...pickDefined(raw, [
        'routeUrl',
        'taskType',
        'taskCron',
        'requestBodyType',
        'optDesc',
        'exitWhenError',
        'logLevel',
        'apiTag',
        'fakeData',
      ]),
    },
  };
}

export function gatewayDocumentToBackendFlow(
  document: LocodeGatewayDocument,
  previousFlow?: unknown,
): Record<string, unknown> {
  const nodes = normalizeArray(document.nodes) ?? [];
  const nodeById = new Map(
    nodes.filter(isRecord).map((node) => [firstString(node, ['id']) ?? '', node]),
  );
  const edges = normalizeArray(document.edges) ?? [];
  const previous = parseJsonLike(previousFlow);
  const previousNodes = isRecord(previous) ? (normalizeArray(previous.nodes) ?? []) : [];
  const previousById = new Map(previousNodes.filter(isRecord).map((node) => [node.id, node]));
  return {
    ...(firstString(document, ['name']) ? { description: firstString(document, ['name']) } : {}),
    nodes: nodes.filter(isRecord).map((node) => {
      const kind = firstString(node, ['kind']) ?? firstString(node, ['type']) ?? 'script';
      const config = isRecord(node.config) ? node.config : {};
      const previous = previousById.get(node.id);
      const retained = previous?.type === gatewayKindToBackendType(kind) ? previous : {};
      const exceptionAsError = config.exceptionAsError ?? retained.exceptionAsError;
      const logLevel = config.logLevel ?? retained.logLevel;
      return {
        id: firstString(node, ['id']) ?? createFallbackId('node'),
        type: gatewayKindToBackendType(kind),
        name: firstString(node, ['label', 'name']) ?? kind,
        ...(typeof config.description === 'string' ? { description: config.description } : {}),
        ...(typeof exceptionAsError === 'boolean' ? { exceptionAsError } : {}),
        ...(typeof logLevel === 'string' ? { logLevel } : {}),
        callParams: sanitizeNodeConfigForBackend(kind, config),
        position: isRecord(node.position) ? node.position : { x: 0, y: 0 },
      };
    }),
    edges: edges.filter(isRecord).map((edge, index) => {
      const source = firstString(edge, ['source']) ?? '';
      const target = firstString(edge, ['target']) ?? '';
      const sourceNode = nodeById.get(source);
      const targetNode = nodeById.get(target);
      const branchInfo = getBranchEdgeInfo(edge, sourceNode, index);
      return {
        id: firstString(edge, ['id']) ?? createFallbackId('edge'),
        sourceNodeId: source,
        targetNodeId: target,
        stepOrder: branchInfo.stepOrder,
        edgeType: 'T',
        ...(branchInfo.label ? { label: branchInfo.label } : {}),
        ...(branchInfo.expression ? { expression: branchInfo.expression } : {}),
        layout: buildEdgeLayout(sourceNode, targetNode),
      };
    }),
  };
}

/** The exact draft fields owned by an MCP artifact commit, shared with readback confirmation. */
export function gatewayDocumentToDraftFields(
  document: LocodeGatewayDocument,
  previousFlow?: unknown,
): Record<string, unknown> {
  return {
    dataOptDescJson: gatewayDocumentToBackendFlow(document, previousFlow),
    schemaProps: buildGatewaySchemaProps(document),
    extProps: buildGatewayExtProps(document),
    routeUrl: getGatewayRouteUrl(document),
    taskType: document.meta?.taskType ?? 'G',
    ...Object.fromEntries(
      ['taskCron', 'requestBodyType', 'optDesc', 'exitWhenError', 'logLevel', 'apiTag', 'fakeData']
        .filter((key) => document.meta?.[key] !== undefined)
        .map((key) => [key, document.meta![key]]),
    ),
  };
}

export function buildGatewaySchemaProps(document: LocodeGatewayDocument): Record<string, unknown> {
  return {
    gatewayEditorDocument: document,
    ...(document.params !== undefined ? { params: document.params } : {}),
    ...(document.meta ? { meta: document.meta } : {}),
  };
}

export function buildGatewayExtProps(
  document: LocodeGatewayDocument,
  extProps?: Record<string, unknown>,
): Record<string, unknown> {
  const transactionErrorPolicy = document.meta?.transactionErrorPolicy;
  if (
    transactionErrorPolicy !== undefined &&
    transactionErrorPolicy !== 'rollbackOnError' &&
    transactionErrorPolicy !== 'commitPartial'
  ) {
    throw new Error('transactionErrorPolicy must be rollbackOnError or commitPartial.');
  }
  // JSON columns are replaced as a whole. Carry the full published contract through
  // the same read/edit/save path used by the visual Gateway editor.
  const extensions = {
    ...(extProps ?? {}),
    ...(isRecord(document.extProps) ? document.extProps : {}),
  };
  return {
    ...extensions,
    ...(transactionErrorPolicy !== undefined ? { transactionErrorPolicy } : {}),
    type: document.type,
    name: document.name,
    ...(!Array.isArray(extensions.params) && document.params !== undefined
      ? { params: document.params }
      : {}),
  };
}

export function buildGatewaySwaggerDocument(
  document: LocodeGatewayDocument,
  options: {
    fileId: string;
    name: string;
    method: string;
    path: string;
    generatedAt?: string;
    inference?: GatewaySwaggerInferenceResult;
  },
): GatewaySwaggerPayload {
  const warnings: string[] = [...(options.inference?.warnings ?? [])];
  const method = normalizeHttpMethod(options.method) ?? 'GET';
  const requestRoot = inferRequestRoot(method, firstString(document.meta, ['requestBodyType']));
  const requestSchema = hasExplicitRequestSchema(document)
    ? buildGatewayRequestSchema(document)
    : (options.inference?.requestSchema ?? buildGatewayRequestSchema(document));
  const responseSchema = hasExplicitResponseSchema(document)
    ? buildGatewayResponseSchema(document)
    : (options.inference?.responseSchema ?? buildGatewayResponseSchema(document));
  if (!hasExplicitResponseSchema(document) && !hasMeaningfulOpenApiSchema(responseSchema)) {
    warnings.push(
      '响应字段结构未能推导，Swagger 使用通用 object 占位；接口运行不受影响，但文档无法展示返回字段。',
    );
  }
  const responseContentType = options.inference?.responseContentType ?? 'application/json';
  const normalizedWarnings = [...new Set(warnings)];
  const operation: Record<string, unknown> = {
    operationId: options.fileId,
    summary: options.name,
    'x-locode-file-id': options.fileId,
    'x-locode-route-url': normalizeRoutePath(options.path),
    ...(normalizedWarnings.length > 0 ? { 'x-locode-warnings': normalizedWarnings } : {}),
    responses: {
      '200': {
        description: '成功',
        ...(options.inference?.responseHeaders
          ? { headers: options.inference.responseHeaders }
          : {}),
        content: {
          [responseContentType]: {
            schema: responseSchema,
          },
        },
      },
    },
  };
  if (requestRoot === 'query') {
    const properties = isRecord(requestSchema.properties) ? requestSchema.properties : {};
    const required = Array.isArray(requestSchema.required) ? requestSchema.required : [];
    operation.parameters = Object.entries(properties).map(([name, schema]) => ({
      name,
      in: 'query',
      required: required.includes(name),
      schema,
    }));
  } else {
    operation.requestBody = {
      required: true,
      content: {
        'application/json': {
          schema: requestSchema,
        },
      },
    };
  }
  const normalizedPath = `/dde/run/${encodeURIComponent(options.fileId)}`;
  const spec = {
    openapi: '3.0.3',
    info: {
      title: options.name,
      version: '1.0.0',
    },
    paths: {
      [normalizedPath]: {
        [method.toLowerCase()]: operation,
      },
    },
  };
  return {
    openapi: '3.0.3',
    source: 'locode-gateway',
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    spec,
    requestSchema,
    responseSchema,
    ...(normalizedWarnings.length > 0 ? { warnings: normalizedWarnings } : {}),
  };
}

export function mergeGatewaySwaggerExtProps(
  existingExtProps: Record<string, unknown> | undefined,
  swagger: GatewaySwaggerPayload | Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...(existingExtProps ?? {}),
    swagger,
  };
}

export function getGatewayRouteUrl(document: LocodeGatewayDocument): string {
  const routeUrl = isRecord(document.meta) ? firstString(document.meta, ['routeUrl']) : undefined;
  return routeUrl ?? `/${document.id}`;
}

function parseJsonLike(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

function normalizeHttpMethod(value: unknown): string | undefined {
  const normalized = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(normalized) ? normalized : undefined;
}

function normalizeRoutePath(value: string): string {
  const trimmed = value.trim() || '/';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

function inferRequestRoot(method: string, requestBodyType: string | undefined): 'query' | 'body' {
  if (method === 'GET' || method === 'DELETE') return 'query';
  if (requestBodyType?.toLowerCase() === 'query') return 'query';
  return 'body';
}

function buildGatewayRequestSchema(document: LocodeGatewayDocument): Record<string, unknown> {
  const contextSchema = isRecord(document.contextSchema) ? document.contextSchema : {};
  const explicitParams = isRecord(contextSchema.params) ? contextSchema.params : undefined;
  if (explicitParams) {
    return contextObjectPropertiesToOpenApi(explicitParams);
  }
  return inferObjectValueToOpenApi(isRecord(document.params) ? document.params : {});
}

function hasExplicitRequestSchema(document: LocodeGatewayDocument): boolean {
  const contextSchema = isRecord(document.contextSchema) ? document.contextSchema : {};
  return isRecord(contextSchema.params);
}

function hasExplicitResponseSchema(document: LocodeGatewayDocument): boolean {
  const contextSchema = isRecord(document.contextSchema) ? document.contextSchema : {};
  return isRecord(contextSchema.response);
}

function buildGatewayResponseSchema(document: LocodeGatewayDocument): Record<string, unknown> {
  const contextSchema = isRecord(document.contextSchema) ? document.contextSchema : {};
  return isRecord(contextSchema.response)
    ? contextValueSchemaToOpenApi(contextSchema.response)
    : { type: 'object', additionalProperties: true };
}

function hasMeaningfulOpenApiSchema(schema: Record<string, unknown>): boolean {
  if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) return true;
  if (schema.type === 'array' && isRecord(schema.items)) return true;
  if (schema.format === 'binary') return true;
  return isRecord(schema.properties) && Object.keys(schema.properties).length > 0;
}

function contextObjectPropertiesToOpenApi(
  properties: Record<string, unknown>,
): Record<string, unknown> {
  const converted: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [key, schema] of Object.entries(properties)) {
    converted[key] = contextValueSchemaToOpenApi(schema);
    if (isRecord(schema) && schema.required === true) required.push(key);
  }
  return {
    type: 'object',
    properties: converted,
    ...(required.length > 0 ? { required } : {}),
  };
}

function contextValueSchemaToOpenApi(schema: unknown): Record<string, unknown> {
  if (!isRecord(schema)) return {};
  const description = firstString(schema, ['description']);
  const base = description ? { description } : {};
  if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) {
    return { ...base, oneOf: schema.oneOf.map((item) => contextValueSchemaToOpenApi(item)) };
  }
  if (Array.isArray(schema.enum)) {
    return { ...base, enum: schema.enum };
  }
  switch (schema.kind) {
    case 'string':
      return { type: 'string', ...base };
    case 'number':
      return { type: 'number', ...base };
    case 'boolean':
      return { type: 'boolean', ...base };
    case 'array':
      return {
        type: 'array',
        ...(isRecord(schema.items) ? { items: contextValueSchemaToOpenApi(schema.items) } : {}),
        ...base,
      };
    case 'object':
      return {
        type: 'object',
        ...(isRecord(schema.properties)
          ? objectPropertiesSchemaToOpenApi(schema.properties)
          : { additionalProperties: schema.allowUnknownChildren === true }),
        ...base,
      };
    case 'any':
    case 'void':
    default:
      return { ...base };
  }
}

function objectPropertiesSchemaToOpenApi(properties: Record<string, unknown>) {
  const converted: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [key, schema] of Object.entries(properties)) {
    converted[key] = contextValueSchemaToOpenApi(schema);
    if (isRecord(schema) && schema.required === true) required.push(key);
  }
  return {
    properties: converted,
    ...(required.length > 0 ? { required } : {}),
  };
}

function inferObjectValueToOpenApi(value: Record<string, unknown>): Record<string, unknown> {
  return {
    type: 'object',
    properties: Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, inferValueToOpenApi(item)]),
    ),
  };
}

function inferValueToOpenApi(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') return { type: 'string' };
  if (typeof value === 'number') return { type: 'number' };
  if (typeof value === 'boolean') return { type: 'boolean' };
  if (Array.isArray(value)) {
    return { type: 'array', items: value.length > 0 ? inferValueToOpenApi(value[0]) : {} };
  }
  if (isRecord(value)) return inferObjectValueToOpenApi(value);
  return {};
}

function normalizeArray(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

function kebabToCamel(value: string): string {
  return value.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
}

function gatewayKindToBackendType(kind: string): string {
  return FRONTEND_TO_BACKEND_KIND[kind] ?? kebabToCamel(kind);
}

function sanitizeNodeConfigForBackend(
  kind: string,
  config: Record<string, unknown>,
): Record<string, unknown> {
  const nextConfig = { ...config };
  delete nextConfig.description;
  delete nextConfig.exceptionAsError;
  delete nextConfig.logLevel;
  delete nextConfig.name;

  if (kind === 'start') {
    delete nextConfig.path;
    delete nextConfig.httpMethod;
  }
  if (kind === 'branch') {
    delete nextConfig.conditions;
    delete nextConfig.elseBranch;
  }
  if (kind === 'loop-break') {
    nextConfig.endType = 'break';
  }
  if (kind === 'loop-continue') {
    nextConfig.endType = 'continue';
  }
  return nextConfig;
}

function getBranchEdgeInfo(
  edge: Record<string, unknown>,
  sourceNode: Record<string, unknown> | undefined,
  edgeIndex: number,
): { label?: string; expression?: string; stepOrder: string } {
  const sourceKind =
    firstString(sourceNode ?? {}, ['kind']) ?? firstString(sourceNode ?? {}, ['type']) ?? '';
  if (sourceKind !== 'branch') {
    return { stepOrder: String(edgeIndex + 1) };
  }

  const sourceHandle = firstString(edge, ['sourceHandle']) ?? '';
  const config = isRecord(sourceNode?.config) ? sourceNode.config : {};
  const conditions = (normalizeArray(config.conditions) ?? [])
    .filter(isRecord)
    .map((condition, index) => ({
      id: firstString(condition, ['id']) ?? `condition-${index + 1}`,
      name: firstString(condition, ['name', 'label']) ?? `条件 ${index + 1}`,
      expression: firstString(condition, ['expression']) ?? '',
      order:
        typeof condition.order === 'number' && Number.isFinite(condition.order)
          ? condition.order
          : index + 1,
    }))
    .sort((left, right) => left.order - right.order);

  if (sourceHandle === 'else') {
    return {
      label: '否则',
      expression: 'else',
      stepOrder: String(Math.max(0, ...conditions.map((item) => item.order)) + 1),
    };
  }

  const condition = conditions.find((item) => item.id === sourceHandle);
  return {
    label: condition?.name,
    expression: condition?.expression || sourceHandle,
    stepOrder: String(condition?.order ?? edgeIndex + 1),
  };
}

function getPosition(node: Record<string, unknown> | undefined): { x: number; y: number } {
  const position = isRecord(node?.position) ? node.position : undefined;
  return {
    x: typeof position?.x === 'number' ? position.x : 0,
    y: typeof position?.y === 'number' ? position.y : 0,
  };
}

function buildEdgeLayout(
  sourceNode: Record<string, unknown> | undefined,
  targetNode: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const source = getPosition(sourceNode);
  const target = getPosition(targetNode);
  return {
    labelPoint: {
      x: (source.x + target.x) / 2,
      y: (source.y + target.y) / 2,
    },
    pointsList: [source, target],
  };
}

function createFallbackId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function pickDefined(source: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  keys.forEach((key) => {
    if (source[key] !== undefined) result[key] = source[key];
  });
  return result;
}
