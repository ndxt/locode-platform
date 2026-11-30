import {
  resolveFlowTopologyEdges,
  normalizeWorkflowFlowIntent,
  assertWorkflowFlowSaveIntent,
  resolveWorkflowFlowKind,
  WORKFLOW_FLOW_NODE_IDENTITIES,
  WORKFLOW_FLOW_NODE_PROPERTY_KEYS,
  WORKFLOW_FLOW_EDGE_PROPERTY_KEYS,
  workflowOptParamToBackend,
  workflowOptParamToFrontend,
  rebindPublishedWorkflowHandles,
  workflowFlowAttrsToDraft,
} from '@shenbi/schema';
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

// The backend executes the expanded graph, while these collections retain editor
// containers and workflow declarations for a lossless draft read/edit/save cycle.
const DOCUMENT_COLLECTION_KEYS = ['groups', 'stages', 'variables', 'roles', 'organizes'] as const;

function containerLayout(value: unknown, direction: 'read' | 'write'): unknown {
  if (!isRecord(value)) return value;
  const result = { ...value };
  if (direction === 'write' && Object.hasOwn(value, 'layout')) {
    result.editorLayout = value.layout;
    delete result.layout;
  }
  if (direction === 'read' && Object.hasOwn(value, 'editorLayout')) {
    result.layout = value.editorLayout;
    delete result.editorLayout;
  }
  return result;
}

function documentCollections(
  document: Record<string, unknown>,
  direction: 'read' | 'write',
): Record<string, unknown[]> {
  return Object.fromEntries(
    DOCUMENT_COLLECTION_KEYS.flatMap((key) =>
      Array.isArray(document[key])
        ? [
            [
              key,
              key === 'groups' || key === 'stages'
                ? document[key].map((item) => containerLayout(item, direction))
                : document[key],
            ],
          ]
        : [],
    ),
  );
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
  const layout = Object.hasOwn(fullDocument, 'layout') ? fullDocument.layout : raw.editorLayout;

  const frontendNodes =
    normalizeArray(fullDocument.nodes) ??
    normalizeArray(raw.nodes) ??
    normalizeArray(raw.nodeList)?.filter(isRecord).map(backendNodeToFrontend) ??
    [];
  const frontendEdges =
    normalizeArray(fullDocument.edges) ??
    normalizeArray(raw.edges) ??
    normalizeArray(raw.transList)?.filter(isRecord).map(backendTransToFrontend) ??
    [];

  const document = normalizeWorkflowFlowIntent({
    ...documentCollections(raw, 'read'),
    ...fullDocument,
    id: firstString(fullDocument, ['id']) ?? flowCode,
    name: typeof fullDocument.name === 'string' ? fullDocument.name : flowName,
    type: 'workflow-flow',
    attrs: {
      ...(isRecord(raw.attrs) ? raw.attrs : {}),
      ...(isRecord(fullDocument.attrs) ? fullDocument.attrs : {}),
      ...(Object.hasOwn(isRecord(raw.attrs) ? raw.attrs : {}, 'flowCode') ? {} : { flowCode }),
      ...(Object.hasOwn(isRecord(raw.attrs) ? raw.attrs : {}, 'flowName') ? {} : { flowName }),
      ...(typeof raw.moduleId === 'string' &&
      !Object.hasOwn(isRecord(raw.attrs) ? raw.attrs : {}, 'moduleId')
        ? { moduleId: raw.moduleId }
        : {}),
    },
    nodes: frontendNodes,
    edges: frontendEdges,
    ...(layout ? { layout } : {}),
    ...(fullDocument.viewport !== undefined || raw.viewport !== undefined
      ? { viewport: fullDocument.viewport ?? raw.viewport }
      : {}),
  }).document;
  rebindPublishedWorkflowHandles(
    document,
    Object.fromEntries(
      (normalizeArray(raw.transList) ?? [])
        .filter(isRecord)
        .map((edge) => [String(edge.transId), edge.editorTransId]),
    ),
  );
  return document as unknown as LocodeFlowDocument;
}

export function flowDocumentToBackendFormat(document: LocodeFlowDocument): Record<string, unknown> {
  const authored = assertWorkflowFlowSaveIntent(document) as unknown as LocodeFlowDocument;
  return {
    ...documentCollections(authored, 'write'),
    nodeList: authored.nodes.map((node) => frontendNodeToBackend(node as Record<string, unknown>)),
    transList: resolveFlowTopologyEdges(authored).map(frontendTransToBackend),
    ...(Object.hasOwn(authored, 'layout') ? { editorLayout: authored.layout } : {}),
    ...(Object.hasOwn(authored, 'viewport') ? { viewport: authored.viewport } : {}),
    attrs: authored.attrs,
  };
}

export function extractFlowAttrs(document: LocodeFlowDocument): Record<string, unknown> {
  return workflowFlowAttrsToDraft(document);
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

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function frontendNodeToBackend(node: Record<string, unknown>): Record<string, unknown> {
  const properties = node.properties as Record<string, unknown>;
  const identity =
    WORKFLOW_FLOW_NODE_IDENTITIES[node.type as keyof typeof WORKFLOW_FLOW_NODE_IDENTITIES];
  const backend: Record<string, unknown> = {
    nodeId: node.id,
    nodeType: identity.nodeType,
    editorLabel: properties.label,
    nodeName: Object.hasOwn(properties, 'nodeName') ? properties.nodeName : identity.label,
    nodeCode: Object.hasOwn(properties, 'nodeCode') ? properties.nodeCode : node.id,
    iconPos: { x: node.x, y: node.y },
  };
  if ('routerType' in identity) backend.optType = identity.routerType;
  for (const key of WORKFLOW_FLOW_NODE_PROPERTY_KEYS)
    if (key !== 'optParam' && Object.hasOwn(properties, key)) backend[key] = properties[key];
  if (Object.hasOwn(properties, 'optParam')) {
    backend.optParam = workflowOptParamToBackend(
      properties.optParam,
      identity.nodeType,
      backend.optType,
    );
    backend.editorOptParam = properties.optParam;
  }
  if (Object.hasOwn(node, 'ports')) backend.ports = node.ports;
  if (Object.hasOwn(node, 'layout')) backend.editorLayout = node.layout;
  return backend;
}

function frontendTransToBackend(edge: Record<string, unknown>): Record<string, unknown> {
  const properties = edge.properties as Record<string, unknown>;
  const backend: Record<string, unknown> = {
    transId: edge.id,
    editorTransId: edge.id,
    startNodeId: edge.startNodeId,
    endNodeId: edge.endNodeId,
  };
  for (const key of WORKFLOW_FLOW_EDGE_PROPERTY_KEYS)
    if (Object.hasOwn(properties, key)) backend[key] = properties[key];
  if (Object.hasOwn(edge, 'layout')) backend.editorLayout = edge.layout;
  for (const key of ['sourceHandle', 'targetHandle'])
    if (Object.hasOwn(edge, key)) backend[key] = edge[key];
  return backend;
}

function backendNodeToFrontend(node: Record<string, unknown>): Record<string, unknown> {
  const kind = resolveWorkflowFlowKind(node.nodeType, node.optType) ?? String(node.nodeType ?? '');
  const properties: Record<string, unknown> = {
    nodeType: node.nodeType,
    nodeCode: null, // An uncoded native node must not acquire the authoring default (node.id).
    ...(Object.hasOwn(node, 'editorLabel') ? { label: node.editorLabel } : {}),
  };
  if (node.nodeType === 'R') properties.routerType = node.optType;
  for (const key of WORKFLOW_FLOW_NODE_PROPERTY_KEYS)
    if (key !== 'optParam' && Object.hasOwn(node, key)) properties[key] = node[key];
  if (Object.hasOwn(node, 'optParam'))
    properties.optParam = workflowOptParamToFrontend(
      node.optParam,
      node.nodeType,
      node.optType,
      Object.hasOwn(node, 'editorOptParam') ? { value: node.editorOptParam } : undefined,
    );
  const iconPos = isRecord(node.iconPos) ? node.iconPos : {};
  return {
    id: node.nodeId,
    type: kind,
    x: finiteNumber(iconPos.x, 120),
    y: finiteNumber(iconPos.y, 160),
    properties,
    ...(Object.hasOwn(node, 'ports') ? { ports: node.ports } : {}),
    ...(Object.hasOwn(node, 'editorLayout') ? { layout: node.editorLayout } : {}),
  };
}

function backendTransToFrontend(edge: Record<string, unknown>): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  for (const key of WORKFLOW_FLOW_EDGE_PROPERTY_KEYS)
    if (Object.hasOwn(edge, key)) properties[key] = edge[key];
  return {
    id: edge.transId,
    startNodeId: edge.startNodeId,
    endNodeId: edge.endNodeId,
    type: 'customLine',
    properties,
    ...(Object.hasOwn(edge, 'editorLayout') ? { layout: edge.editorLayout } : {}),
    ...Object.fromEntries(
      ['sourceHandle', 'targetHandle']
        .filter((key) => Object.hasOwn(edge, key))
        .map((key) => [key, edge[key]]),
    ),
  };
}
