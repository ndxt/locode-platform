import {
  resolveFlowTopologyEdges,
  normalizeWorkflowEdgeLayout,
  normalizeWorkflowDocumentLayout,
  normalizeWorkflowElementLayout,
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

const NODE_TYPE_BY_FRONTEND: Record<string, string> = {
  start: 'A',
  commonly: 'C',
  auto: 'D',
  child: 'S',
  synchro: 'E',
  end: 'F',
  branch: 'R',
  parallel: 'R',
  instance: 'R',
  converge: 'R',
  youli: 'R',
};

const ROUTER_TYPE_BY_FRONTEND: Record<string, string> = {
  branch: 'D',
  parallel: 'H',
  instance: 'G',
  converge: 'E',
  youli: 'R',
};

const FRONTEND_TYPE_BY_BACKEND: Record<string, string> = {
  A: 'start',
  C: 'commonly',
  D: 'auto',
  E: 'synchro',
  F: 'end',
  S: 'child',
};

const NODE_PROPERTY_KEYS = [
  'groupId',
  'stageCode',
  'optCode',
  'optBean',
  'messageCode',
  'subFlowCode',
  'roleType',
  'roleCode',
  'unitExp',
  'powerExp',
  'multiInstType',
  'multiInstParam',
  'convergeType',
  'convergeParam',
  'limitType',
  'timeLimit',
  'inheritType',
  'inheritNodeCode',
  'expireOpt',
  'expireCallApi',
  'warningParam',
  'noticeType',
  'noticeUserExp',
  'noticeMessage',
  'nodeDesc',
] as const;

// The backend executes the expanded graph, while these collections retain editor
// containers and workflow declarations for a lossless draft read/edit/save cycle.
const DOCUMENT_COLLECTION_KEYS = ['groups', 'stages', 'variables', 'roles', 'organizes'] as const;

function containerLayout(value: unknown, direction: 'read' | 'write'): unknown {
  if (!isRecord(value)) return value;
  const layout = normalizeWorkflowElementLayout(
    direction === 'write' ? value.layout : (value.editorLayout ?? value.layout),
  );
  const result = { ...value };
  delete result.layout;
  delete result.editorLayout;
  if (layout) result[direction === 'write' ? 'editorLayout' : 'layout'] = layout;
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
  const layout = normalizeWorkflowDocumentLayout(fullDocument.layout ?? raw.editorLayout);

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

  return {
    ...documentCollections(raw, 'read'),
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
    nodes: frontendNodes,
    edges: frontendEdges,
    ...(layout ? { layout } : {}),
    ...(fullDocument.viewport !== undefined || raw.viewport !== undefined
      ? { viewport: fullDocument.viewport ?? raw.viewport }
      : {}),
  };
}

export function flowDocumentToBackendFormat(document: LocodeFlowDocument): Record<string, unknown> {
  const layout = normalizeWorkflowDocumentLayout(document.layout);
  return {
    ...documentCollections(document, 'write'),
    nodeList: (document.nodes ?? []).filter(isRecord).map(frontendNodeToBackend),
    transList: resolveFlowTopologyEdges(document).map(frontendTransToBackend),
    ...(layout ? { editorLayout: layout } : {}),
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

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function parseStructuredOptParam(value: string): unknown {
  try {
    const parsed = JSON.parse(value);
    return isRecord(parsed) ? parsed : value;
  } catch {
    return value;
  }
}

function optParamToBackend(value: unknown, nodeType: string, optType: unknown): unknown {
  if (typeof value !== 'string') return value;
  if (nodeType === 'D' && optType === 'S') return { script: value };
  if (optType === 'M') return { eventParam: value };
  // D+C（自动节点接口调用）保持字符串，避免变量占位符被解析为 JSON 对象
  if (nodeType === 'D' && optType === 'C') return value;
  return parseStructuredOptParam(value);
}

function optParamToFrontend(value: unknown, nodeType: string, optType: unknown): unknown {
  if (!isRecord(value)) return value;
  if (nodeType === 'D' && optType === 'S') return value.script ?? '';
  if (optType === 'M') return value.eventParam ?? '';
  if (nodeType === 'C') return JSON.stringify(value);
  // D+C 自动节点接口调用：后端若已按结构化对象保存，读回时恢复为 JSON 字符串
  if (nodeType === 'D' && optType === 'C') return JSON.stringify(value);
  return value;
}

function frontendNodeToBackend(node: Record<string, unknown>): Record<string, unknown> {
  const properties = isRecord(node.properties) ? node.properties : {};
  const frontendType = typeof node.type === 'string' ? node.type : 'commonly';
  const nodeType = NODE_TYPE_BY_FRONTEND[frontendType] ?? 'C';
  const nodeId = typeof node.id === 'string' ? node.id : '';
  const backend: Record<string, unknown> = {
    nodeId,
    nodeName:
      typeof properties.nodeName === 'string' && properties.nodeName.trim()
        ? properties.nodeName.trim()
        : nodeId,
    nodeCode: typeof properties.nodeCode === 'string' ? properties.nodeCode : nodeId,
    nodeType,
    iconPos: {
      x: finiteNumber(node.x, 120),
      y: finiteNumber(node.y, 160),
    },
  };

  const routerType = ROUTER_TYPE_BY_FRONTEND[frontendType];
  const ports = normalizeFlowPorts(node.ports);
  if (ports) backend.ports = ports;
  const layout = normalizeWorkflowElementLayout(node.layout);
  if (layout) backend.editorLayout = layout;
  if (routerType) backend.optType = routerType;
  if (typeof properties.optType === 'string') backend.optType = properties.optType;
  for (const key of NODE_PROPERTY_KEYS) {
    if (properties[key] !== undefined && properties[key] !== null) backend[key] = properties[key];
  }
  if (properties.optParam !== undefined && properties.optParam !== null) {
    backend.optParam = optParamToBackend(properties.optParam, nodeType, backend.optType);
  }
  return backend;
}

function frontendTransToBackend(edge: Record<string, unknown>): Record<string, unknown> {
  const properties = isRecord(edge.properties) ? edge.properties : {};
  const backend: Record<string, unknown> = {
    transId: typeof edge.id === 'string' ? edge.id : '',
    startNodeId: typeof edge.startNodeId === 'string' ? edge.startNodeId : '',
    endNodeId: typeof edge.endNodeId === 'string' ? edge.endNodeId : '',
  };
  const layout = normalizeWorkflowEdgeLayout(edge.layout);
  if (layout) backend.editorLayout = layout;
  for (const key of [
    'transName',
    'transCondition',
    'limitType',
    'timeLimit',
    'canIgnore',
    'transDesc',
    'lineAttrs',
  ]) {
    if (properties[key] !== undefined && properties[key] !== null) backend[key] = properties[key];
  }
  return backend;
}

function backendNodeToFrontend(node: Record<string, unknown>): Record<string, unknown> {
  const nodeType = typeof node.nodeType === 'string' ? node.nodeType : 'C';
  const optType = node.optType;
  const frontendType =
    nodeType === 'R' && typeof optType === 'string'
      ? ({ D: 'branch', H: 'parallel', G: 'instance', E: 'converge', R: 'youli' }[optType] ??
        'branch')
      : (FRONTEND_TYPE_BY_BACKEND[nodeType] ?? 'commonly');
  const properties: Record<string, unknown> = {
    nodeName: typeof node.nodeName === 'string' ? node.nodeName : '',
    nodeCode: typeof node.nodeCode === 'string' ? node.nodeCode : node.nodeId,
    nodeType,
  };
  if (nodeType !== 'R' && typeof optType === 'string') properties.optType = optType;
  for (const key of NODE_PROPERTY_KEYS) {
    if (node[key] !== undefined && node[key] !== null) properties[key] = node[key];
  }
  if (node.optParam !== undefined && node.optParam !== null) {
    properties.optParam = optParamToFrontend(node.optParam, nodeType, optType);
  }
  const iconPos = isRecord(node.iconPos) ? node.iconPos : {};
  const ports = normalizeFlowPorts(node.ports);
  const layout = normalizeWorkflowElementLayout(node.editorLayout);
  return {
    id: typeof node.nodeId === 'string' ? node.nodeId : '',
    type: frontendType,
    x: finiteNumber(iconPos.x, 120),
    y: finiteNumber(iconPos.y, 160),
    properties,
    ...(ports ? { ports } : {}),
    ...(layout ? { layout } : {}),
  };
}

function backendTransToFrontend(edge: Record<string, unknown>): Record<string, unknown> {
  const layout = normalizeWorkflowEdgeLayout(edge.editorLayout);
  const properties: Record<string, unknown> = {};
  for (const key of [
    'transName',
    'transCondition',
    'limitType',
    'timeLimit',
    'canIgnore',
    'transDesc',
    'lineAttrs',
  ]) {
    if (edge[key] !== undefined && edge[key] !== null) properties[key] = edge[key];
  }
  return {
    id: typeof edge.transId === 'string' ? edge.transId : '',
    startNodeId: typeof edge.startNodeId === 'string' ? edge.startNodeId : '',
    endNodeId: typeof edge.endNodeId === 'string' ? edge.endNodeId : '',
    type: 'customLine',
    properties,
    ...(layout
      ? {
          layout,
          sourceHandle: `source:${edge.transId}`,
          targetHandle: `target:${edge.transId}`,
        }
      : {}),
  };
}

/** Legacy explicit ports remain readable; new edge layout anchors never embed edge IDs. */
function normalizeFlowPorts(value: unknown): Record<string, unknown>[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const ports = value.filter(isRecord).flatMap((port) => {
    if (
      typeof port.id !== 'string' ||
      !['source', 'target'].includes(String(port.kind)) ||
      !['top', 'right', 'bottom', 'left'].includes(String(port.side)) ||
      typeof port.offset !== 'number' ||
      !Number.isFinite(port.offset)
    )
      return [];
    return [
      {
        id: port.id,
        kind: port.kind,
        side: port.side,
        offset: Math.min(1, Math.max(0, port.offset)),
        mode: port.mode === 'manual' ? 'manual' : 'auto',
      },
    ];
  });
  return ports.length ? ports : undefined;
}
