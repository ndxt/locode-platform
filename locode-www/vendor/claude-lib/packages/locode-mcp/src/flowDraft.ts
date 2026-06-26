import { firstString, isRecord } from './utils.js';

export interface LocodeFlowDocument {
  id: string;
  name: string;
  type: 'workflow-flow';
  attrs?: Record<string, unknown>;
  nodes: unknown[];
  edges: unknown[];
  viewport?: unknown;
  [key: string]: unknown;
}

export function isFlowDocumentSchema(value: unknown): value is LocodeFlowDocument {
  return (
    isRecord(value) &&
    value.type === 'workflow-flow' &&
    Array.isArray(value.nodes) &&
    Array.isArray(value.edges)
  );
}

export function backendFormatToFlowDocument(
  flowJsonDesc: unknown,
  flowCode: string,
  flowName: string,
): LocodeFlowDocument {
  const parsed = parseJsonLike(flowJsonDesc);
  const raw = isRecord(parsed) ? parsed : {};
  const fullDocument = raw.type === 'workflow-flow' ? raw : {};

  return {
    ...fullDocument,
    id: firstString(fullDocument, ['id']) ?? flowCode,
    name: firstString(fullDocument, ['name']) ?? flowName,
    type: 'workflow-flow',
    attrs: {
      ...(isRecord(raw.attrs) ? raw.attrs : {}),
      ...(isRecord(fullDocument.attrs) ? fullDocument.attrs : {}),
      flowCode,
      flowName,
    },
    nodes: normalizeArray(fullDocument.nodes) ?? normalizeArray(raw.nodes) ?? [],
    edges: normalizeArray(fullDocument.edges) ?? normalizeArray(raw.edges) ?? [],
    ...(fullDocument.viewport !== undefined || raw.viewport !== undefined
      ? { viewport: fullDocument.viewport ?? raw.viewport }
      : {}),
  };
}

export function flowDocumentToBackendFormat(document: LocodeFlowDocument): Record<string, unknown> {
  return {
    nodes: document.nodes ?? [],
    edges: document.edges ?? [],
    ...(document.viewport !== undefined ? { viewport: document.viewport } : {}),
    ...(document.attrs ? { attrs: document.attrs } : {}),
  };
}

export function extractFlowAttrs(document: LocodeFlowDocument): Record<string, unknown> {
  return isRecord(document.attrs) ? document.attrs : {};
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
