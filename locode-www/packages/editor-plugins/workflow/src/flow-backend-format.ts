import type {
  FlowDocumentEdge,
  FlowDocumentNode,
  FlowDocumentSchema,
  FlowNodeType,
} from './types';
import { FLOW_NODE_DEFINITION_BY_TYPE } from './types';

export interface BackendFlowNode {
  nodeId: string;
  nodeName: string;
  nodeCode: string;
  stageCode?: string | undefined;
  nodeType: string;
  routerType?: string | undefined;
  optType?: string | undefined;
  optCode?: string | undefined;
  optParam?: unknown | undefined;
  subFlowCode?: string | undefined;
  roleType?: string | undefined;
  roleCode?: string | undefined;
  unitExp?: string | undefined;
  powerExp?: string | undefined;
  multiInstType?: string | undefined;
  convergeType?: string | undefined;
  convergeParam?: unknown | undefined;
  limitType?: string | undefined;
  timeLimit?: string | undefined;
  expireOpt?: string | undefined;
  expireCallApi?: string | undefined;
  warningParam?: string | undefined;
  noticeType?: string | undefined;
  noticeUserExp?: string | undefined;
  noticeMessage?: string | undefined;
  nodeDesc?: string | undefined;
  iconPos?: { x: number; y: number } | undefined;
}

export interface BackendFlowTrans {
  transId: string;
  transName?: string | undefined;
  startNodeId: string;
  endNodeId: string;
  transCondition?: string | undefined;
  limitType?: string | undefined;
  timeLimit?: string | undefined;
  canIgnore?: unknown | undefined;
  transDesc?: string | undefined;
  lineAttrs?: {
    textPos?: { x: number; y: number } | undefined;
    startPoint?: { x: number; y: number } | undefined;
    endPoint?: { x: number; y: number } | undefined;
    pointsList?: Array<{ x: number; y: number }> | undefined;
  } | undefined;
}

export interface BackendFlowDocument {
  nodeList: BackendFlowNode[];
  transList: BackendFlowTrans[];
}

export interface BackendFlowAttrs {
  flowName?: string | undefined;
  flowTag?: string | undefined;
  flowDesc?: string | undefined;
  timeLimit?: string | undefined;
  expireOpt?: string | undefined;
  warningParam?: string | undefined;
}

const NODE_TYPE_BY_FRONTEND: Record<FlowNodeType, string> = {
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

const ROUTER_TYPE_BY_FRONTEND: Record<FlowNodeType, string | undefined> = {
  start: undefined,
  commonly: undefined,
  auto: undefined,
  child: undefined,
  synchro: undefined,
  end: undefined,
  branch: 'D',
  parallel: 'H',
  instance: 'G',
  converge: 'E',
  youli: 'R',
};

const FRONTEND_TYPE_BY_NODE_TYPE: Record<string, FlowNodeType> = {
  A: 'start',
  C: 'commonly',
  D: 'auto',
  S: 'child',
  E: 'synchro',
  F: 'end',
  R: 'branch',
};

function resolveFrontendType(nodeType: string, routerType?: string): FlowNodeType {
  if (nodeType === 'R' && routerType) {
    const routerMap: Record<string, FlowNodeType> = {
      D: 'branch',
      H: 'parallel',
      G: 'instance',
      E: 'converge',
      R: 'youli',
    };
    return routerMap[routerType] ?? 'branch';
  }
  return FRONTEND_TYPE_BY_NODE_TYPE[nodeType] ?? 'commonly';
}

function buildBackendNode(node: FlowDocumentNode): BackendFlowNode {
  const def = FLOW_NODE_DEFINITION_BY_TYPE[node.type];
  const props = node.properties;

  const backendNode: BackendFlowNode = {
    nodeId: node.id,
    nodeName: typeof props.nodeName === 'string' && props.nodeName.trim() ? props.nodeName.trim() : def.label,
    nodeCode: typeof props.nodeCode === 'string' ? props.nodeCode : node.id,
    nodeType: NODE_TYPE_BY_FRONTEND[node.type],
    iconPos: { x: node.x, y: node.y },
  };

  if (def.routerType) {
    backendNode.routerType = def.routerType;
    backendNode.optType = def.routerType;
  }

  if (typeof props.stageCode === 'string') backendNode.stageCode = props.stageCode;
  if (typeof props.optType === 'string') backendNode.optType = props.optType;
  if (typeof props.optCode === 'string') backendNode.optCode = props.optCode;
  if (props.optParam != null) backendNode.optParam = props.optParam;
  if (typeof props.subFlowCode === 'string') backendNode.subFlowCode = props.subFlowCode;
  if (typeof props.roleType === 'string') backendNode.roleType = props.roleType;
  if (typeof props.roleCode === 'string') backendNode.roleCode = props.roleCode;
  if (typeof props.unitExp === 'string') backendNode.unitExp = props.unitExp;
  if (typeof props.powerExp === 'string') backendNode.powerExp = props.powerExp;
  if (typeof props.multiInstType === 'string') backendNode.multiInstType = props.multiInstType;
  if (typeof props.convergeType === 'string') backendNode.convergeType = props.convergeType;
  if (props.convergeParam != null) backendNode.convergeParam = props.convergeParam;
  if (typeof props.limitType === 'string') backendNode.limitType = props.limitType;
  if (typeof props.timeLimit === 'string') backendNode.timeLimit = props.timeLimit;
  if (typeof props.expireOpt === 'string') backendNode.expireOpt = props.expireOpt;
  if (typeof props.expireCallApi === 'string') backendNode.expireCallApi = props.expireCallApi;
  if (typeof props.warningParam === 'string') backendNode.warningParam = props.warningParam;
  if (typeof props.noticeType === 'string') backendNode.noticeType = props.noticeType;
  if (typeof props.noticeUserExp === 'string') backendNode.noticeUserExp = props.noticeUserExp;
  if (typeof props.noticeMessage === 'string') backendNode.noticeMessage = props.noticeMessage;
  if (typeof props.nodeDesc === 'string') backendNode.nodeDesc = props.nodeDesc;

  return backendNode;
}

function buildBackendTrans(edge: FlowDocumentEdge): BackendFlowTrans {
  const props = edge.properties;
  return {
    transId: edge.id,
    transName: typeof props.transName === 'string' ? props.transName : undefined,
    startNodeId: edge.startNodeId,
    endNodeId: edge.endNodeId,
    transCondition: typeof props.transCondition === 'string' ? props.transCondition : undefined,
    limitType: typeof props.limitType === 'string' ? props.limitType : undefined,
    timeLimit: typeof props.timeLimit === 'string' ? props.timeLimit : undefined,
    canIgnore: props.canIgnore,
    transDesc: typeof props.transDesc === 'string' ? props.transDesc : undefined,
  };
}

export function flowDocumentToBackendFormat(document: FlowDocumentSchema): BackendFlowDocument {
  return {
    nodeList: document.nodes.map(buildBackendNode),
    transList: document.edges.map(buildBackendTrans),
  };
}

export function extractFlowAttrs(document: FlowDocumentSchema): BackendFlowAttrs {
  const attrs = document.attrs ?? {};
  return {
    flowName: typeof attrs.flowName === 'string' ? attrs.flowName : undefined,
    flowTag: typeof attrs.flowTag === 'string' ? attrs.flowTag : undefined,
    flowDesc: typeof attrs.flowDesc === 'string' ? attrs.flowDesc : undefined,
    timeLimit: typeof attrs.timeLimit === 'string' ? attrs.timeLimit : undefined,
    expireOpt: typeof attrs.expireOpt === 'string' ? attrs.expireOpt : undefined,
    warningParam: typeof attrs.warningParam === 'string' ? attrs.warningParam : undefined,
  };
}

function buildFrontendNode(backendNode: BackendFlowNode): FlowDocumentNode {
  const nodeType = backendNode.nodeType;
  const routerType = backendNode.optType;
  const frontendType = resolveFrontendType(nodeType, routerType);
  const def = FLOW_NODE_DEFINITION_BY_TYPE[frontendType];

  const properties: Record<string, unknown> = {
    nodeName: backendNode.nodeName || def.label,
    nodeCode: backendNode.nodeCode || backendNode.nodeId,
    nodeType,
    label: def.label,
  };

  if (routerType) properties.routerType = routerType;
  if (backendNode.stageCode) properties.stageCode = backendNode.stageCode;
  if (backendNode.optType && backendNode.optType !== routerType) properties.optType = backendNode.optType;
  if (backendNode.optCode) properties.optCode = backendNode.optCode;
  if (backendNode.optParam != null) properties.optParam = backendNode.optParam;
  if (backendNode.subFlowCode) properties.subFlowCode = backendNode.subFlowCode;
  if (backendNode.roleType) properties.roleType = backendNode.roleType;
  if (backendNode.roleCode) properties.roleCode = backendNode.roleCode;
  if (backendNode.unitExp) properties.unitExp = backendNode.unitExp;
  if (backendNode.powerExp) properties.powerExp = backendNode.powerExp;
  if (backendNode.multiInstType) properties.multiInstType = backendNode.multiInstType;
  if (backendNode.convergeType) properties.convergeType = backendNode.convergeType;
  if (backendNode.convergeParam != null) properties.convergeParam = backendNode.convergeParam;
  if (backendNode.limitType) properties.limitType = backendNode.limitType;
  if (backendNode.timeLimit) properties.timeLimit = backendNode.timeLimit;
  if (backendNode.expireOpt) properties.expireOpt = backendNode.expireOpt;
  if (backendNode.expireCallApi) properties.expireCallApi = backendNode.expireCallApi;
  if (backendNode.warningParam) properties.warningParam = backendNode.warningParam;
  if (backendNode.noticeType) properties.noticeType = backendNode.noticeType;
  if (backendNode.noticeUserExp) properties.noticeUserExp = backendNode.noticeUserExp;
  if (backendNode.noticeMessage) properties.noticeMessage = backendNode.noticeMessage;
  if (backendNode.nodeDesc) properties.nodeDesc = backendNode.nodeDesc;

  return {
    id: backendNode.nodeId,
    type: frontendType,
    x: backendNode.iconPos?.x ?? 120,
    y: backendNode.iconPos?.y ?? 160,
    properties,
  };
}

function buildFrontendEdge(backendTrans: BackendFlowTrans): FlowDocumentEdge {
  const properties: Record<string, unknown> = {};
  if (backendTrans.transName) properties.transName = backendTrans.transName;
  if (backendTrans.transCondition) properties.transCondition = backendTrans.transCondition;
  if (backendTrans.transDesc) properties.transDesc = backendTrans.transDesc;
  if (backendTrans.limitType) properties.limitType = backendTrans.limitType;
  if (backendTrans.timeLimit) properties.timeLimit = backendTrans.timeLimit;
  if (backendTrans.canIgnore != null) properties.canIgnore = backendTrans.canIgnore;

  return {
    id: backendTrans.transId,
    startNodeId: backendTrans.startNodeId,
    endNodeId: backendTrans.endNodeId,
    type: 'customLine',
    properties,
  };
}

function isBackendFlowNode(value: unknown): value is BackendFlowNode {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && 'nodeId' in (value as object);
}

function isBackendFlowTrans(value: unknown): value is BackendFlowTrans {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && 'transId' in (value as object);
}

export function backendFormatToFlowDocument(
  data: unknown,
  fallbackId = 'flow',
  fallbackName = '工作流程',
): FlowDocumentSchema {
  if (!isRecord(data)) {
    return createFallbackDocument(fallbackId, fallbackName);
  }

  const rawNodes = Array.isArray(data.nodeList) ? data.nodeList : [];
  const rawTransList = Array.isArray(data.transList) ? data.transList : [];

  const nodes = rawNodes
    .filter(isBackendFlowNode)
    .map(buildFrontendNode);

  const edges = rawTransList
    .filter(isBackendFlowTrans)
    .map(buildFrontendEdge);

  const flowName = typeof data.flowName === 'string' && data.flowName.trim()
    ? data.flowName.trim()
    : fallbackName;

  const doc: FlowDocumentSchema = {
    id: typeof data.flowCode === 'string' ? data.flowCode : fallbackId,
    name: flowName,
    type: 'workflow-flow',
    attrs: {
      flowName,
      ...(typeof data.flowTag === 'string' ? { flowTag: data.flowTag } : {}),
      ...(typeof data.timeLimit === 'string' ? { timeLimit: data.timeLimit } : {}),
      ...(typeof data.expireOpt === 'string' ? { expireOpt: data.expireOpt } : {}),
      ...(typeof data.warningParam === 'string' ? { warningParam: data.warningParam } : {}),
      ...(typeof data.flowDesc === 'string' ? { flowDesc: data.flowDesc } : {}),
    },
    nodes: nodes.length > 0 ? nodes : createFallbackDocument(fallbackId, fallbackName).nodes,
    edges,
    variables: Array.isArray(data.variables) ? data.variables : [],
    stages: Array.isArray(data.stages) ? data.stages : [],
    roles: Array.isArray(data.roles) ? data.roles : [],
    organizes: Array.isArray(data.organizes) ? data.organizes : [],
  };

  return doc;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function createFallbackDocument(id: string, name: string): FlowDocumentSchema {
  return {
    id,
    name,
    type: 'workflow-flow',
    attrs: { flowName: name, expireOpt: 'O', flowDesc: '' },
    nodes: [
      { id: 'start-1', type: 'start' as FlowNodeType, x: 120, y: 120, properties: { nodeName: '开始', nodeType: 'A', label: '开始' } },
      { id: 'end-1', type: 'end' as FlowNodeType, x: 120, y: 420, properties: { nodeName: '结束', nodeType: 'F', label: '结束' } },
    ],
    edges: [],
    variables: [],
    stages: [],
    roles: [],
    organizes: [],
  };
}
