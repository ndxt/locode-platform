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
      meta: {
        ...(isRecord(storedDocument.meta) ? storedDocument.meta : {}),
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
  const nodes = normalizeArray(document.nodes) ?? [];
  const nodeById = new Map(
    nodes.filter(isRecord).map((node) => [firstString(node, ['id']) ?? '', node]),
  );
  const edges = normalizeArray(document.edges) ?? [];
  return {
    ...(firstString(document, ['name']) ? { description: firstString(document, ['name']) } : {}),
    nodes: nodes.filter(isRecord).map((node) => {
      const kind = firstString(node, ['kind']) ?? firstString(node, ['type']) ?? 'script';
      const config = isRecord(node.config) ? node.config : {};
      return {
        id: firstString(node, ['id']) ?? createFallbackId('node'),
        type: gatewayKindToBackendType(kind),
        name: firstString(node, ['label', 'name']) ?? kind,
        ...(typeof config.description === 'string' ? { description: config.description } : {}),
        ...(typeof config.exceptionAsError === 'boolean'
          ? { exceptionAsError: config.exceptionAsError }
          : {}),
        ...(typeof config.logLevel === 'string' ? { logLevel: config.logLevel } : {}),
        callParams: sanitizeNodeConfigForBackend(kind, config),
        position: isRecord(node.position) ? node.position : { x: 0, y: 0 },
      };
    }),
    edges: edges.filter(isRecord).map((edge, index) => {
      const source = firstString(edge, ['source']) ?? '';
      const target = firstString(edge, ['target']) ?? '';
      const sourceNode = nodeById.get(source);
      const targetNode = nodeById.get(target);
      return {
        id: firstString(edge, ['id']) ?? createFallbackId('edge'),
        sourceNodeId: source,
        targetNodeId: target,
        stepOrder: String(index + 1),
        edgeType: 'T',
        layout: buildEdgeLayout(sourceNode, targetNode),
      };
    }),
  };
}

export function buildGatewaySchemaProps(document: LocodeGatewayDocument): Record<string, unknown> {
  return {
    gatewayEditorDocument: document,
    ...(document.params !== undefined ? { params: document.params } : {}),
    ...(document.meta ? { meta: document.meta } : {}),
  };
}

export function buildGatewayExtProps(document: LocodeGatewayDocument): Record<string, unknown> {
  return {
    type: document.type,
    name: document.name,
    ...(document.params !== undefined ? { params: document.params } : {}),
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
