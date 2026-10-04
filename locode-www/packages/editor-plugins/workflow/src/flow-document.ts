import { resolveFlowGroupExitId } from './flow-groups';
import { getFlowGraphSignature } from './flow-layout-snapshot';
import {
  normalizeWorkflowEdgeLayout,
  normalizeWorkflowDocumentLayout,
  normalizeWorkflowElementLayout,
} from '@shenbi/schema';
import { MarkerType } from '@xyflow/react';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowDocumentEdge,
  FlowDocumentGroup,
  FlowDocumentGroupExit,
  FlowDocumentNode,
  FlowDocumentSchema,
  FlowNodePort,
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
const DEFAULT_FLOW_GROUP_WIDTH = 360;
const DEFAULT_FLOW_GROUP_HEIGHT = 220;
const DEFAULT_FLOW_STAGE_WIDTH = 280;
const DEFAULT_FLOW_STAGE_HEIGHT = 260;
const DEFAULT_FLOW_STAGE_COLORS = ['#2563eb', '#059669', '#d97706', '#db2777', '#7c3aed'];

/** 流转线缺省属性（画布连线 / 分支加线 / 审批宏内部线 / 模式切换联动线共用） */
export const DEFAULT_FLOW_EDGE_PROPERTIES = {
  label: '',
  limitType: 'I',
  canIgnore: 'F',
};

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

function readFiniteNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function normalizePortSide(value: unknown): FlowNodePort['side'] {
  return value === 'top' || value === 'right' || value === 'bottom' || value === 'left'
    ? value
    : 'bottom';
}

function normalizePortKind(value: unknown): FlowNodePort['kind'] {
  return value === 'target' ? 'target' : 'source';
}

function normalizePortOffset(value: unknown): number {
  const numberValue = readFiniteNumber(value, 0.5);
  return Math.max(0, Math.min(1, numberValue));
}

export function normalizeNodePorts(value: unknown): FlowNodePort[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const ports = value.filter(isRecord).map((port, index) => {
    const id = typeof port.id === 'string' && port.id.trim() ? port.id.trim() : `port-${index + 1}`;
    return {
      id,
      kind: normalizePortKind(port.kind),
      side: normalizePortSide(port.side),
      offset: normalizePortOffset(port.offset),
      mode: port.mode === 'manual' ? 'manual' : 'auto',
    } satisfies FlowNodePort;
  });
  return ports.length > 0 ? ports : undefined;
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
      layoutDirection: 'vertical' as const,
      stageLayoutDirection: 'vertical' as const,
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
    layout: normalizeWorkflowElementLayout(rawNode.layout),
    ports: normalizeNodePorts(rawNode.ports),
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
    layout: normalizeWorkflowEdgeLayout(rawEdge.layout),
    sourceHandle: typeof rawEdge.sourceHandle === 'string' ? rawEdge.sourceHandle : undefined,
    targetHandle: typeof rawEdge.targetHandle === 'string' ? rawEdge.targetHandle : undefined,
    properties: { ...DEFAULT_FLOW_EDGE_PROPERTIES, ...cloneRecord(rawEdge.properties) },
  };
}

function normalizeDocumentGroupExit(rawExit: unknown, index: number): FlowDocumentGroupExit {
  const exit = cloneRecord(rawExit);
  const id = typeof exit.id === 'string' && exit.id.trim() ? exit.id.trim() : `exit-${index + 1}`;
  return {
    ...exit,
    id,
    name: typeof exit.name === 'string' ? exit.name : `出口 ${index + 1}`,
    nodeId: typeof exit.nodeId === 'string' ? exit.nodeId : undefined,
  };
}

function normalizeDocumentGroup(rawGroup: unknown, index: number): FlowDocumentGroup | null {
  if (!isRecord(rawGroup)) {
    return null;
  }
  const id =
    typeof rawGroup.id === 'string' && rawGroup.id.trim()
      ? rawGroup.id.trim()
      : `group-${index + 1}`;
  const exits = Array.isArray(rawGroup.exits) ? rawGroup.exits.map(normalizeDocumentGroupExit) : [];
  return {
    ...rawGroup,
    layout: normalizeWorkflowElementLayout(rawGroup.layout),
    id,
    name:
      typeof rawGroup.name === 'string' && rawGroup.name.trim()
        ? rawGroup.name.trim()
        : `分组 ${index + 1}`,
    description: typeof rawGroup.description === 'string' ? rawGroup.description : '',
    x: readFiniteNumber(rawGroup.x, 120 + index * 80),
    y: readFiniteNumber(rawGroup.y, 120 + index * 80),
    width: readFiniteNumber(rawGroup.width, DEFAULT_FLOW_GROUP_WIDTH),
    height: readFiniteNumber(rawGroup.height, DEFAULT_FLOW_GROUP_HEIGHT),
    entryNodeId: typeof rawGroup.entryNodeId === 'string' ? rawGroup.entryNodeId : undefined,
    exits,
  };
}

function normalizeFlowStage(rawStage: FlowStage, index: number): FlowStage {
  const stageCode =
    typeof rawStage.stageCode === 'string' && rawStage.stageCode.trim()
      ? rawStage.stageCode.trim()
      : `stage-${index + 1}`;
  const stageName =
    typeof rawStage.stageName === 'string' && rawStage.stageName.trim()
      ? rawStage.stageName.trim()
      : `阶段 ${index + 1}`;
  return {
    ...rawStage,
    layout: normalizeWorkflowElementLayout(rawStage.layout),
    stageCode,
    stageName,
    stageColor:
      typeof rawStage.stageColor === 'string' && rawStage.stageColor.trim()
        ? rawStage.stageColor
        : DEFAULT_FLOW_STAGE_COLORS[index % DEFAULT_FLOW_STAGE_COLORS.length],
    laneX: readFiniteNumber(rawStage.laneX, 80 + index * DEFAULT_FLOW_STAGE_WIDTH),
    laneWidth: readFiniteNumber(rawStage.laneWidth, DEFAULT_FLOW_STAGE_WIDTH),
    laneY: readFiniteNumber(rawStage.laneY, 80 + index * DEFAULT_FLOW_STAGE_HEIGHT),
    laneHeight: readFiniteNumber(rawStage.laneHeight, DEFAULT_FLOW_STAGE_HEIGHT),
    laneOrder:
      rawStage.laneOrder ?? rawStage.stageOrder ?? (Number.isFinite(index) ? index + 1 : 1),
  };
}

function hasNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function hasLayoutValue(value: unknown): boolean {
  return typeof value === 'number' || (typeof value === 'string' && value.trim() !== '');
}

function readStageCode(rawStage: FlowStage): string {
  return typeof rawStage.stageCode === 'string' ? rawStage.stageCode.trim() : '';
}

export function mergeFlowStageContext(
  localStages: FlowStage[] | undefined,
  contextStages: FlowStage[] | undefined,
): FlowStage[] {
  const localStageByCode = new Map<string, FlowStage>();
  for (const localStage of localStages ?? []) {
    const stageCode = readStageCode(localStage);
    if (stageCode) {
      localStageByCode.set(stageCode, localStage);
    }
  }

  return (contextStages ?? []).map((contextStage, index) => {
    const stageCode = readStageCode(contextStage);
    const localStage = stageCode ? localStageByCode.get(stageCode) : undefined;
    const mergedStage: FlowStage = {
      ...(localStage ?? {}),
      ...contextStage,
    };
    if (!hasNonEmptyString(contextStage.stageColor) && hasNonEmptyString(localStage?.stageColor)) {
      mergedStage.stageColor = localStage.stageColor;
    }
    if (!hasNonEmptyString(contextStage.stageDesc) && hasNonEmptyString(localStage?.stageDesc)) {
      mergedStage.stageDesc = localStage.stageDesc;
    }
    for (const key of ['laneX', 'laneWidth', 'laneY', 'laneHeight', 'laneOrder'] as const) {
      if (!hasLayoutValue(contextStage[key]) && hasLayoutValue(localStage?.[key])) {
        mergedStage[key] = localStage?.[key];
      }
    }
    return normalizeFlowStage(mergedStage, index);
  });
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
  const rawAttrs = cloneRecord(input.attrs);
  const persistedLayout = normalizeWorkflowDocumentLayout(input.layout);
  const layoutDirection =
    persistedLayout?.direction ??
    (rawAttrs.layoutDirection === 'horizontal' || rawAttrs.stageLayoutDirection === 'horizontal'
      ? 'horizontal'
      : 'vertical');
  const attrs: FlowDocumentSchema['attrs'] = {
    flowName: name,
    expireOpt: 'O',
    ...rawAttrs,
    layoutDirection,
    stageLayoutDirection: layoutDirection,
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
  const stages = cloneRecordList<FlowStage>(input.stages).map(normalizeFlowStage);
  const roles = cloneRecordList<FlowRole>(input.roles);
  const organizes = cloneRecordList<FlowOrganize>(input.organizes);
  const groups = Array.isArray(input.groups)
    ? input.groups
        .map((group, index) => normalizeDocumentGroup(group, index))
        .filter((group): group is FlowDocumentGroup => Boolean(group))
    : [];

  const document: FlowDocumentSchema = {
    layout: normalizeWorkflowDocumentLayout(input.layout),
    id,
    name,
    type: FLOW_DOCUMENT_TYPE,
    attrs,
    nodes: nodes.length > 0 ? nodes : createDefaultFlowDocument(id, name).nodes,
    edges,
    groups,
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

export function createFlowCanvasGroupNode(group: FlowDocumentGroup): FlowCanvasNode {
  return {
    id: group.id,
    type: 'flowGroup',
    position: { x: group.x, y: group.y },
    data: {
      nodeType: 'group',
      layout: normalizeWorkflowElementLayout(group.layout),
      label: group.name,
      properties: {
        name: group.name,
        description: group.description ?? '',
        width: group.width,
        height: group.height,
        entryNodeId: group.entryNodeId ?? '',
        exits: group.exits.map((exit) => ({ ...exit })),
      },
    },
    zIndex: 0,
  };
}

export function createFlowCanvasNode(args: {
  id: string;
  type: FlowNodeType;
  position: { x: number; y: number };
  ports?: FlowNodePort[] | undefined;
  layout?: FlowDocumentNode['layout'];
  properties?: Record<string, unknown> | undefined;
}): FlowCanvasNode {
  const properties = buildNodeProperties(args.type, args.properties);
  return {
    id: args.id,
    type: 'flowNode',
    position: args.position,
    data: {
      nodeType: args.type,
      layout: normalizeWorkflowElementLayout(args.layout),
      label: getNodeLabel(args.type, properties),
      properties,
      ...(args.ports ? { ports: args.ports.map((port) => ({ ...port })) } : {}),
    },
    zIndex: 10,
  };
}

export function flowDocumentToGraph(documentSchema?: FlowDocumentSchema | null): FlowGraphState {
  const document = normalizeFlowDocument(documentSchema, documentSchema?.id, documentSchema?.name);
  const documentEndpoints = new Map<
    string,
    NonNullable<NonNullable<FlowCanvasEdge['data']>['documentEndpoints']>
  >();
  const groupById = new Map((document.groups ?? []).map((group) => [group.id, group]));
  const nodeIds = new Set(document.nodes.map((node) => node.id));
  // Groups are expanded containers. Attach both polyline and React Flow arrow to the
  // same executable member node while retaining the editable group entry/exit contract.
  for (const edge of document.edges) {
    const sourceGroup = groupById.get(edge.startNodeId);
    const targetGroup = groupById.get(edge.endNodeId);
    const exitId = resolveFlowGroupExitId(edge.sourceHandle);
    const exit = exitId
      ? sourceGroup?.exits.find((item) => item.id === exitId)
      : sourceGroup?.exits[0];
    const original: NonNullable<NonNullable<FlowCanvasEdge['data']>['documentEndpoints']> = {};
    if (exit?.nodeId && nodeIds.has(exit.nodeId)) {
      original.sourceNodeId = edge.startNodeId;
      original.sourceHandle = edge.sourceHandle;
      edge.startNodeId = exit.nodeId;
      edge.sourceHandle = undefined;
    }
    if (targetGroup?.entryNodeId && nodeIds.has(targetGroup.entryNodeId)) {
      original.targetNodeId = edge.endNodeId;
      original.targetHandle = edge.targetHandle;
      edge.endNodeId = targetGroup.entryNodeId;
      edge.targetHandle = undefined;
    }
    if (original.sourceNodeId || original.targetNodeId) documentEndpoints.set(edge.id, original);
  }
  const outgoingEdgesByNodeId = new Map<string, FlowDocumentEdge[]>();
  for (const edge of document.edges) {
    const list = outgoingEdgesByNodeId.get(edge.startNodeId) ?? [];
    list.push(edge);
    outgoingEdgesByNodeId.set(edge.startNodeId, list);
  }
  // Edge-owned port metadata survives backend remapping of transition IDs.
  for (const edge of document.edges) {
    if (!edge.layout) continue;
    for (const kind of ['source', 'target'] as const) {
      const node = document.nodes.find(
        (item) => item.id === (kind === 'source' ? edge.startNodeId : edge.endNodeId),
      );
      if (!node) continue;
      const oldId = kind === 'source' ? edge.sourceHandle : edge.targetHandle;
      const id = typeof oldId === 'string' && oldId ? oldId : `${kind}:${edge.id}`;
      node.ports = [
        ...(node.ports ?? []).filter((port) => port.id !== id),
        node.ports?.find((port) => port.id === id) ?? {
          id,
          kind,
          ...edge.layout[kind === 'source' ? 'sourcePort' : 'targetPort'],
        },
      ];
      if (kind === 'source') edge.sourceHandle = id;
      else edge.targetHandle = id;
    }
  }
  const nodeById = new Map(document.nodes.map((node) => [node.id, node]));
  return {
    nodes: [
      ...(document.groups ?? []).map(createFlowCanvasGroupNode),
      ...document.nodes.map((node) => {
        const canvasNode = createFlowCanvasNode({
          id: node.id,
          type: node.type,
          position: { x: node.x, y: node.y },
          ports: node.ports,
          layout: node.layout,
          properties: node.properties,
        });
        canvasNode.data.layoutDirection =
          document.layout?.direction ?? document.attrs.layoutDirection;
        if (node.type !== 'branch') {
          return canvasNode;
        }
        return {
          ...canvasNode,
          data: {
            ...canvasNode.data,
            sourceHandleIds: buildFlowBranchRouteHandleIds(
              outgoingEdgesByNodeId.get(node.id) ?? [],
            ),
          },
        };
      }),
    ],
    edges: document.edges.map((edge) => {
      const sourceNode = nodeById.get(edge.startNodeId);
      return {
        id: edge.id,
        type: 'flowEdge',
        source: edge.startNodeId,
        target: edge.endNodeId,
        ...(sourceNode?.type === 'branch' && !edge.sourceHandle
          ? { sourceHandle: buildFlowBranchRouteHandleId(edge.id) }
          : {}),
        ...(edge.sourceHandle ? { sourceHandle: edge.sourceHandle } : {}),
        ...(edge.targetHandle ? { targetHandle: edge.targetHandle } : {}),
        label:
          typeof edge.properties.transName === 'string' ? edge.properties.transName : undefined,
        data: {
          properties: edge.properties,
          ...(documentEndpoints.has(edge.id)
            ? { documentEndpoints: documentEndpoints.get(edge.id) }
            : {}),
          layout: edge.layout,
          waypoints: edge.layout?.points,
          labelPoint: edge.layout?.labelPoint,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
        },
      };
    }),
    stages: document.stages ?? [],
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
  layout,
  sourceDocument,
}: {
  id: string;
  name: string;
  layout?: FlowDocumentSchema['layout'];
  sourceDocument?: FlowDocumentSchema | undefined;
  attrs: Record<string, unknown>;
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  viewport?: FlowViewport | undefined;
  variables?: FlowVariable[] | undefined;
  stages?: FlowStage[] | undefined;
  roles?: FlowRole[] | undefined;
  organizes?: FlowOrganize[] | undefined;
}): FlowDocumentSchema {
  const realNodes = nodes.filter((node) => FLOW_NODE_TYPE_SET.has(node.data.nodeType));
  const groupNodes = nodes.filter((node) => node.data.nodeType === 'group');
  const serialized: FlowDocumentSchema = normalizeFlowBranchRoutes({
    layout,
    id,
    name,
    type: FLOW_DOCUMENT_TYPE,
    attrs: {
      ...attrs,
      // Graph editing keeps the authored business name as authority; filenames are separate.
      flowName: name,
    },
    nodes: realNodes.map((node) => ({
      id: node.id,
      type: node.data.nodeType as FlowNodeType,
      x: node.position.x,
      y: node.position.y,
      layout: normalizeWorkflowElementLayout(node.data.layout),
      ...(node.data.ports?.length &&
      (!sourceDocument?.nodes.some((source) => source.id === node.id) ||
        sourceDocument.nodes.find((source) => source.id === node.id)?.ports !== undefined)
        ? { ports: node.data.ports.map((port) => ({ ...port })) }
        : {}),
      properties: { ...node.data.properties },
    })),
    groups: groupNodes.map((node) => ({
      id: node.id,
      layout: normalizeWorkflowElementLayout(node.data.layout),
      name:
        typeof node.data.properties.name === 'string' && node.data.properties.name.trim()
          ? node.data.properties.name.trim()
          : node.data.label,
      description:
        typeof node.data.properties.description === 'string'
          ? node.data.properties.description
          : '',
      x: Math.round(node.position.x),
      y: Math.round(node.position.y),
      width: readFiniteNumber(node.data.properties.width, DEFAULT_FLOW_GROUP_WIDTH),
      height: readFiniteNumber(node.data.properties.height, DEFAULT_FLOW_GROUP_HEIGHT),
      entryNodeId:
        typeof node.data.properties.entryNodeId === 'string'
          ? node.data.properties.entryNodeId
          : undefined,
      exits: Array.isArray(node.data.properties.exits)
        ? node.data.properties.exits.map(normalizeDocumentGroupExit)
        : [],
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      startNodeId: edge.data?.documentEndpoints?.sourceNodeId ?? edge.source,
      endNodeId: edge.data?.documentEndpoints?.targetNodeId ?? edge.target,
      type: 'customLine',
      layout: edge.data?.layout,
      sourceHandle: edge.data?.documentEndpoints?.sourceNodeId
        ? edge.data.documentEndpoints.sourceHandle
        : edge.sourceHandle,
      targetHandle: edge.data?.documentEndpoints?.targetNodeId
        ? edge.data.documentEndpoints.targetHandle
        : edge.targetHandle,
      properties: {
        ...(edge.data?.properties ?? {}),
        ...(typeof edge.label === 'string' && edge.label.trim()
          ? { transName: edge.label.trim() }
          : {}),
      },
    })),
    variables: variables ?? [],
    stages: (stages ?? []).map(normalizeFlowStage),
    roles: roles ?? [],
    organizes: organizes ?? [],
    ...(viewport ? { viewport } : {}),
  });
  if (!sourceDocument) return serialized;
  // Hydration creates display ports and normalizes optional fields. Saving an
  // unchanged element must retain the canonical object, not those UI caches.
  const originalGraph = flowDocumentToGraph(sourceDocument);
  const currentNodes = new Map(nodes.map((node) => [node.id, node]));
  const originalNodes = new Map(originalGraph.nodes.map((node) => [node.id, node]));
  const unchangedNode = (id: string) => {
    const current = currentNodes.get(id),
      original = originalNodes.get(id);
    return (
      current &&
      original &&
      getFlowGraphSignature([current], []) === getFlowGraphSignature([original], [])
    );
  };
  const currentEdges = new Map(edges.map((edge) => [edge.id, edge]));
  const originalEdges = new Map(originalGraph.edges.map((edge) => [edge.id, edge]));
  return {
    ...serialized,
    nodes: serialized.nodes.map((node) =>
      unchangedNode(node.id)
        ? sourceDocument.nodes.find((original) => original.id === node.id)!
        : node,
    ),
    groups: serialized.groups?.map((group) =>
      unchangedNode(group.id)
        ? (sourceDocument.groups?.find((original) => original.id === group.id) ?? group)
        : group,
    ),
    edges: serialized.edges.map((edge) => {
      const current = currentEdges.get(edge.id),
        original = originalEdges.get(edge.id);
      return current &&
        original &&
        getFlowGraphSignature([], [current]) === getFlowGraphSignature([], [original])
        ? sourceDocument.edges.find((before) => before.id === edge.id)!
        : edge;
    }),
  };
}
