import { firstString, isRecord } from './utils.js';
import {
  gatewayContractByKind,
  normalizeGatewayApiDescription,
  restoreGatewayParameterEdges,
} from '@shenbi/schema';
import type { GatewayContractInferenceResult } from './gatewayContractInference.js';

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

const FRONTEND_TO_BACKEND_KIND: Record<string, string> = {
  end: 'results',
  'loop-start': 'cycle',
  'loop-end': 'finishCycle',
  'loop-break': 'jumpCycle',
  'loop-continue': 'jumpCycle',
  'job-submit': 'jobSubmit',
  'job-dependency': 'jobDependency',
  'job-run-query': 'jobRunQuery',
  'job-run-control': 'jobRunControl',
};

export function backendDraftToGatewayDocument(
  draft: unknown,
  fallback: { id: string; name: string },
): LocodeGatewayDocument {
  const raw = isRecord(draft) ? draft : {};
  const flow = parseJsonLike(raw.dataOptDescJson);
  const flowRecord = isRecord(flow) ? flow : {};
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
    return normalizeGatewayApiDescription({
      ...storedDocument,
      edges: restoreGatewayParameterEdges(storedDocument.edges, flowRecord.edges),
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
    } as LocodeGatewayDocument);
  }

  const fullDocument = flowRecord.type === 'api-gateway' ? flowRecord : {};

  return normalizeGatewayApiDescription({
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
  });
}

export function gatewayDocumentToBackendFlow(
  document: LocodeGatewayDocument,
  previousFlow?: unknown,
): Record<string, unknown> {
  const nodes = nativeGraphRecords(document.nodes, 'nodes');
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const edges = nativeGraphRecords(document.edges, 'edges');
  const previous = parseJsonLike(previousFlow);
  const previousNodes = isRecord(previous) ? (normalizeArray(previous.nodes) ?? []) : [];
  const previousById = new Map(previousNodes.filter(isRecord).map((node) => [node.id, node]));
  return {
    ...(isRecord(previous)
      ? Object.hasOwn(previous, 'description')
        ? { description: previous.description }
        : {}
      : firstString(document, ['name'])
        ? { description: firstString(document, ['name']) }
        : {}),
    nodes: nodes.map((node) => {
      const kind = node.kind;
      const nativeType = typeof kind === 'string' ? gatewayKindToBackendType(kind) : kind;
      const config = isRecord(node.config) ? node.config : {};
      const previous = previousById.get(node.id);
      const retained = previous && previous.type === nativeType ? previous : {};
      const exceptionAsError = config.exceptionAsError ?? retained.exceptionAsError;
      const logLevel = config.logLevel ?? retained.logLevel;
      return {
        ...(Object.hasOwn(node, 'id') ? { id: node.id } : {}),
        ...(Object.hasOwn(node, 'kind') ? { type: nativeType } : {}),
        name: firstString(node, ['label', 'name']) ?? kind,
        ...(typeof config.description === 'string' ? { description: config.description } : {}),
        ...(typeof exceptionAsError === 'boolean' ? { exceptionAsError } : {}),
        ...(typeof logLevel === 'string' ? { logLevel } : {}),
        callParams: sanitizeNodeConfigForBackend(kind, config),
        position: isRecord(node.position) ? node.position : { x: 0, y: 0 },
      };
    }),
    edges: edges.map((edge, index) => {
      const source = edge.source;
      const target = edge.target;
      const sourceNode = nodeById.get(source);
      const targetNode = nodeById.get(target);
      const branchInfo = getBranchEdgeInfo(edge, sourceNode, index);
      return {
        ...(Object.hasOwn(edge, 'id') ? { id: edge.id } : {}),
        ...(Object.hasOwn(edge, 'source') ? { sourceNodeId: source } : {}),
        ...(Object.hasOwn(edge, 'target') ? { targetNodeId: target } : {}),
        stepOrder: branchInfo.stepOrder,
        edgeType: edge.edgeType ?? 'T',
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
  document = normalizeGatewayApiDescription(document);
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
  document = normalizeGatewayApiDescription(document);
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

export function buildGatewayContractSchemas(
  document: LocodeGatewayDocument,
  inference?: GatewayContractInferenceResult,
): {
  requestSchema: Record<string, unknown>;
  responseSchema: Record<string, unknown>;
  warnings: string[];
} {
  const requestSchema = hasExplicitRequestSchema(document)
    ? buildGatewayRequestSchema(document)
    : (inference?.requestSchema ?? buildGatewayRequestSchema(document));
  const responseSchema = hasExplicitResponseSchema(document)
    ? buildGatewayResponseSchema(document)
    : (inference?.responseSchema ?? buildGatewayResponseSchema(document));
  const warnings = [...(inference?.warnings ?? [])];
  if (!hasExplicitResponseSchema(document) && !hasMeaningfulOpenApiSchema(responseSchema)) {
    warnings.push(
      'Response schema could not be inferred reliably; the generic object is advisory, not an approved contract.',
    );
  }
  return { requestSchema, responseSchema, warnings: [...new Set(warnings)] };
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

function gatewayKindToBackendType(kind: string): string {
  const contract = gatewayContractByKind[kind];
  return (
    FRONTEND_TO_BACKEND_KIND[kind] ??
    (contract
      ? contract.nodeType.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase())
      : kind)
  );
}

function sanitizeNodeConfigForBackend(
  kind: unknown,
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
  const sourceKind = sourceNode?.kind;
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
    ...(condition ? { label: condition.name } : {}),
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

function nativeGraphRecords(value: unknown, collection: string): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    throw new Error(
      `GATEWAY_NATIVE_GRAPH_UNSUPPORTED: /${collection} cannot map to a native array.`,
    );
  }
  return value.map((item, index) => {
    if (!isRecord(item)) {
      throw new Error(
        `GATEWAY_NATIVE_GRAPH_UNSUPPORTED: /${collection}/${index} cannot map to a native object.`,
      );
    }
    return item;
  });
}

function pickDefined(source: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  keys.forEach((key) => {
    if (source[key] !== undefined) result[key] = source[key];
  });
  return result;
}
