import { MarkerType } from '@xyflow/react';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowDocumentEdge,
  FlowDocumentNode,
  FlowDocumentSchema,
  FlowNodeType,
  FlowOrganize,
  FlowRole,
  FlowStage,
  FlowVariable,
  FlowViewport,
} from './types';
import { FLOW_DOCUMENT_TYPE, FLOW_NODE_DEFINITION_BY_TYPE, FLOW_NODE_TYPES } from './types';
import {
  buildFlowBranchRouteHandleId,
  buildFlowBranchRouteHandleIds,
  normalizeFlowBranchRoutes,
} from './flow-branch-routes';
import type { FlowGraphState } from './types';

const FLOW_NODE_TYPE_SET = new Set<string>(FLOW_NODE_TYPES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function cloneRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? { ...value } : {};
}

function cloneRecordList<T extends Record<string, unknown>>(value: unknown): T[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(isRecord).map((item) => ({ ...item }) as T);
}

function resolveNodeType(value: unknown): FlowNodeType {
  return typeof value === 'string' && FLOW_NODE_TYPE_SET.has(value)
    ? (value as FlowNodeType)
    : 'commonly';
}

function getNodeLabel(type: FlowNodeType, properties: Record<string, unknown>): string {
  const nodeName = properties.nodeName;
  if (typeof nodeName === 'string' && nodeName.trim()) {
    return nodeName.trim();
  }
  const label = properties.label;
  if (typeof label === 'string' && label.trim()) {
    return label.trim();
  }
  return FLOW_NODE_DEFINITION_BY_TYPE[type].label;
}

function buildNodeProperties(
  type: FlowNodeType,
  properties?: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const definition = FLOW_NODE_DEFINITION_BY_TYPE[type];
  return {
    ...(definition.defaultProperties ?? {}),
    ...(definition.routerType ? { routerType: definition.routerType } : {}),
    nodeType: definition.nodeType,
    label: definition.label,
    ...(properties ?? {}),
  };
}

function createFlowDocumentNode(
  id: string,
  type: FlowNodeType,
  x: number,
  y: number,
  properties?: Record<string, unknown> | undefined,
): FlowDocumentNode {
  return {
    id,
    type,
    x,
    y,
    properties: buildNodeProperties(type, properties),
  };
}

export function createDefaultFlowDocument(id = 'flow', name = '工作流程'): FlowDocumentSchema {
  return {
    id,
    name,
    type: FLOW_DOCUMENT_TYPE,
    attrs: {
      flowName: name,
      expireOpt: 'O',
      flowDesc: '',
    },
    nodes: [
      createFlowDocumentNode('start-1', 'start', 120, 120, {
        nodeName: '开始',
      }),
      createFlowDocumentNode('end-1', 'end', 120, 420, {
        nodeName: '结束',
      }),
    ],
    edges: [],
    variables: [],
    stages: [],
    roles: [],
    organizes: [],
  };
}

export function isFlowDocumentSchema(value: unknown): value is FlowDocumentSchema {
  return Boolean(
    value &&
    typeof value === 'object' &&
    (value as { type?: unknown }).type === FLOW_DOCUMENT_TYPE &&
    Array.isArray((value as { nodes?: unknown }).nodes) &&
    Array.isArray((value as { edges?: unknown }).edges),
  );
}

function normalizeDocumentNode(rawNode: unknown, index: number): FlowDocumentNode | null {
  if (!isRecord(rawNode)) {
    return null;
  }
  const type = resolveNodeType(rawNode.type);
  const definition = FLOW_NODE_DEFINITION_BY_TYPE[type];
  const id =
    typeof rawNode.id === 'string' && rawNode.id.trim()
      ? rawNode.id.trim()
      : `${type}-${index + 1}`;
  const x =
    typeof rawNode.x === 'number' && Number.isFinite(rawNode.x)
      ? rawNode.x
      : typeof rawNode.position === 'object' &&
          rawNode.position &&
          typeof (rawNode.position as { x?: unknown }).x === 'number'
        ? Number((rawNode.position as { x: number }).x)
        : 120 + index * 180;
  const y =
    typeof rawNode.y === 'number' && Number.isFinite(rawNode.y)
      ? rawNode.y
      : typeof rawNode.position === 'object' &&
          rawNode.position &&
          typeof (rawNode.position as { y?: unknown }).y === 'number'
        ? Number((rawNode.position as { y: number }).y)
        : 160;
  const properties = buildNodeProperties(type, cloneRecord(rawNode.properties));
  if (!properties.label) {
    properties.label = definition.label;
  }
  return {
    id,
    type,
    x,
    y,
    properties,
  };
}

function normalizeDocumentEdge(rawEdge: unknown, index: number): FlowDocumentEdge | null {
  if (!isRecord(rawEdge)) {
    return null;
  }
  const sourceNodeId =
    typeof rawEdge.startNodeId === 'string'
      ? rawEdge.startNodeId
      : typeof rawEdge.sourceNodeId === 'string'
        ? rawEdge.sourceNodeId
        : typeof rawEdge.source === 'string'
          ? rawEdge.source
          : '';
  const targetNodeId =
    typeof rawEdge.endNodeId === 'string'
      ? rawEdge.endNodeId
      : typeof rawEdge.targetNodeId === 'string'
        ? rawEdge.targetNodeId
        : typeof rawEdge.target === 'string'
          ? rawEdge.target
          : '';
  if (!sourceNodeId || !targetNodeId) {
    return null;
  }
  const id =
    typeof rawEdge.id === 'string' && rawEdge.id.trim()
      ? rawEdge.id.trim()
      : typeof rawEdge.transId === 'string' && rawEdge.transId.trim()
        ? rawEdge.transId.trim()
        : `edge-${index + 1}`;
  return {
    id,
    startNodeId: sourceNodeId,
    endNodeId: targetNodeId,
    type: typeof rawEdge.type === 'string' ? rawEdge.type : 'customLine',
    properties: cloneRecord(rawEdge.properties),
  };
}

function normalizeViewport(value: unknown): FlowViewport | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const x = Number(value.x);
  const y = Number(value.y);
  const zoom = Number(value.zoom);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(zoom)) {
    return undefined;
  }
  return { x, y, zoom };
}

export function normalizeFlowDocument(
  input: unknown,
  fallbackId = 'flow',
  fallbackName = '工作流程',
): FlowDocumentSchema {
  if (!isRecord(input)) {
    return createDefaultFlowDocument(fallbackId, fallbackName);
  }
  const id = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : fallbackId;
  const name =
    typeof input.name === 'string' && input.name.trim() ? input.name.trim() : fallbackName;
  const attrs = {
    flowName: name,
    expireOpt: 'O',
    ...cloneRecord(input.attrs),
  };
  const rawNodes = Array.isArray(input.nodes) ? input.nodes : [];
  const nodes = rawNodes
    .map((node, index) => normalizeDocumentNode(node, index))
    .filter((node): node is FlowDocumentNode => Boolean(node));
  const rawEdges = Array.isArray(input.edges) ? input.edges : [];
  const edges = rawEdges
    .map((edge, index) => normalizeDocumentEdge(edge, index))
    .filter((edge): edge is FlowDocumentEdge => Boolean(edge));
  const variables = cloneRecordList<FlowVariable>(input.variables);
  const stages = cloneRecordList<FlowStage>(input.stages);
  const roles = cloneRecordList<FlowRole>(input.roles);
  const organizes = cloneRecordList<FlowOrganize>(input.organizes);

  const document: FlowDocumentSchema = {
    id,
    name,
    type: FLOW_DOCUMENT_TYPE,
    attrs,
    nodes: nodes.length > 0 ? nodes : createDefaultFlowDocument(id, name).nodes,
    edges,
    variables,
    stages,
    roles,
    organizes,
  };
  const viewport = normalizeViewport(input.viewport);
  if (viewport) {
    document.viewport = viewport;
  }
  return normalizeFlowBranchRoutes(document);
}

export function createFlowCanvasNode(args: {
  id: string;
  type: FlowNodeType;
  position: { x: number; y: number };
  properties?: Record<string, unknown> | undefined;
}): FlowCanvasNode {
  const properties = buildNodeProperties(args.type, args.properties);
  return {
    id: args.id,
    type: 'flowNode',
    position: args.position,
    data: {
      nodeType: args.type,
      label: getNodeLabel(args.type, properties),
      properties,
    },
  };
}

export function flowDocumentToGraph(documentSchema?: FlowDocumentSchema | null): FlowGraphState {
  const document = normalizeFlowDocument(documentSchema, documentSchema?.id, documentSchema?.name);
  const outgoingEdgesByNodeId = new Map<string, FlowDocumentEdge[]>();
  for (const edge of document.edges) {
    const list = outgoingEdgesByNodeId.get(edge.startNodeId) ?? [];
    list.push(edge);
    outgoingEdgesByNodeId.set(edge.startNodeId, list);
  }
  const nodeById = new Map(document.nodes.map((node) => [node.id, node]));
  return {
    nodes: document.nodes.map((node) => {
      const canvasNode = createFlowCanvasNode({
        id: node.id,
        type: node.type,
        position: { x: node.x, y: node.y },
        properties: node.properties,
      });
      if (node.type !== 'branch') {
        return canvasNode;
      }
      return {
        ...canvasNode,
        data: {
          ...canvasNode.data,
          sourceHandleIds: buildFlowBranchRouteHandleIds(outgoingEdgesByNodeId.get(node.id) ?? []),
        },
      };
    }),
    edges: document.edges.map((edge) => {
      const sourceNode = nodeById.get(edge.startNodeId);
      return {
        id: edge.id,
        type: 'flowEdge',
        source: edge.startNodeId,
        target: edge.endNodeId,
        ...(sourceNode?.type === 'branch'
          ? { sourceHandle: buildFlowBranchRouteHandleId(edge.id) }
          : {}),
        label:
          typeof edge.properties.transName === 'string' ? edge.properties.transName : undefined,
        data: {
          properties: edge.properties,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
        },
      };
    }),
    ...(document.viewport ? { viewport: document.viewport } : {}),
  };
}

export function flowGraphToDocument({
  id,
  name,
  attrs,
  nodes,
  edges,
  viewport,
  variables,
  stages,
  roles,
  organizes,
}: {
  id: string;
  name: string;
  attrs: Record<string, unknown>;
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  viewport?: FlowViewport | undefined;
  variables?: FlowVariable[] | undefined;
  stages?: FlowStage[] | undefined;
  roles?: FlowRole[] | undefined;
  organizes?: FlowOrganize[] | undefined;
}): FlowDocumentSchema {
  return normalizeFlowBranchRoutes({
    id,
    name,
    type: FLOW_DOCUMENT_TYPE,
    attrs: {
      ...attrs,
      flowName: typeof attrs.flowName === 'string' && attrs.flowName.trim() ? attrs.flowName : name,
    },
    nodes: nodes.map((node) => ({
      id: node.id,
      type: node.data.nodeType,
      x: Math.round(node.position.x),
      y: Math.round(node.position.y),
      properties: {
        ...node.data.properties,
        label: node.data.label,
      },
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      startNodeId: edge.source,
      endNodeId: edge.target,
      type: 'customLine',
      properties: {
        ...(edge.data?.properties ?? {}),
        ...(typeof edge.label === 'string' && edge.label.trim()
          ? { transName: edge.label.trim() }
          : {}),
      },
    })),
    variables: variables ?? [],
    stages: stages ?? [],
    roles: roles ?? [],
    organizes: organizes ?? [],
    ...(viewport ? { viewport } : {}),
  });
}
