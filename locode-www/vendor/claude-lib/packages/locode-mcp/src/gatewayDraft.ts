import { firstString, isRecord } from './utils.js';

export interface LocodeGatewayDocument {
  id: string;
  name: string;
  type: 'api-gateway';
  nodes: unknown[];
  edges: unknown[];
  params?: unknown;
  viewport?: unknown;
  meta?: Record<string, unknown>;
  [key: string]: unknown;
}

export function backendDraftToGatewayDocument(
  draft: unknown,
  fallback: { id: string; name: string },
): LocodeGatewayDocument {
  const raw = isRecord(draft) ? draft : {};
  const flow = parseJsonLike(raw.dataOptDescJson);
  const flowRecord = isRecord(flow) ? flow : {};
  const fullDocument = flowRecord.type === 'api-gateway' ? flowRecord : {};

  return {
    ...fullDocument,
    id: firstString(fullDocument, ['id']) ?? fallback.id,
    name: firstString(fullDocument, ['name']) ?? firstString(raw, ['optName']) ?? fallback.name,
    type: 'api-gateway',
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
): Record<string, unknown> {
  return {
    nodes: document.nodes ?? [],
    edges: document.edges ?? [],
    ...(document.params !== undefined ? { params: document.params } : {}),
    ...(document.viewport !== undefined ? { viewport: document.viewport } : {}),
  };
}

export function buildGatewaySchemaProps(document: LocodeGatewayDocument): Record<string, unknown> {
  return {
    ...(document.params !== undefined ? { params: document.params } : {}),
    ...(document.meta ? { meta: document.meta } : {}),
  };
}

export function buildGatewayExtProps(document: LocodeGatewayDocument): Record<string, unknown> {
  return {
    type: document.type,
    name: document.name,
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

function normalizeArray(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

function pickDefined(source: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  keys.forEach((key) => {
    if (source[key] !== undefined) result[key] = source[key];
  });
  return result;
}
