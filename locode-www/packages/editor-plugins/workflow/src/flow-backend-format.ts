import {
  normalizeWorkflowEdgeLayout,
  normalizeWorkflowDocumentLayout,
  normalizeWorkflowElementLayout,
} from '@shenbi/schema';
import type { FlowDocumentEdge, FlowDocumentNode, FlowDocumentSchema, FlowNodeType } from './types';
import { FLOW_NODE_DEFINITION_BY_TYPE } from './types';
import type {
  BackendFlowAttrs,
  BackendFlowDocument,
  BackendFlowNode,
  BackendFlowTrans,
} from './types';
import { normalizeNodePorts } from './flow-document';
import { prepareFlowBranchRoutesForPersist } from './flow-branch-routes';
import { compileFlowGroupsForPersist } from './flow-groups';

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

/**
 * optParam 后端为结构化 JSON 对象（NodeInfo.optParam JSONObject 化后约定）：
 * D(S) 脚本＝{script}；D(M)/E(M) 事件＝{eventParam}；C 节点＝PageBinding 对象。
 * 编辑器内部 optParam 保持业务形态（脚本=字符串、事件参数=字符串、C=PageBinding JSON 字符串），
 * 序列化层做包装/拆包。
 */
function wrapOptParam(optParam: unknown, nodeType: unknown, optType: unknown): unknown {
  if (optParam == null) {
    return undefined;
  }
  if (typeof optParam !== 'string') {
    return optParam;
  }
  if (nodeType === 'D' && optType === 'S') {
    return { script: optParam };
  }
  if (optType === 'M') {
    return { eventParam: optParam };
  }
  // D+C（自动节点接口调用）保持字符串，便于编辑器文本框编辑与变量占位符保留
  if (nodeType === 'D' && optType === 'C') {
    return optParam;
  }
  if (nodeType === 'C') {
    try {
      return JSON.parse(optParam);
    } catch {
      // 非法 JSON 字符串（旧格式残留）：丢弃并告警，后端 JSONObject 无法承载纯字符串
      console.warn('[workflow] C 节点 optParam 非合法 JSON，已丢弃', optParam);
      return undefined;
    }
  }
  return optParam;
}

function unwrapOptParam(optParam: unknown, nodeType: string, optType?: string): unknown {
  if (optParam == null) {
    return undefined;
  }
  if (optParam && typeof optParam === 'object' && !Array.isArray(optParam)) {
    const record = optParam as Record<string, unknown>;
    if (nodeType === 'D' && optType === 'S') {
      return typeof record.script === 'string' ? record.script : '';
    }
    if (optType === 'M') {
      return typeof record.eventParam === 'string' ? record.eventParam : '';
    }
    if (nodeType === 'C') {
      // 编辑器 PageBindingField 解析层按 JSON 字符串消费
      return JSON.stringify(record);
    }
    // D+C 自动节点接口调用：后端若已按结构化对象保存，读回时恢复为 JSON 字符串
    if (nodeType === 'D' && optType === 'C') {
      return JSON.stringify(record);
    }
  }
  return optParam;
}

function buildBackendNode(node: FlowDocumentNode): BackendFlowNode {
  const def = FLOW_NODE_DEFINITION_BY_TYPE[node.type];
  const props = node.properties;
  const backendNodeOptParam = wrapOptParam(props.optParam, props.nodeType, props.optType);

  const backendNode: BackendFlowNode = {
    nodeId: node.id,
    nodeName:
      typeof props.nodeName === 'string' && props.nodeName.trim()
        ? props.nodeName.trim()
        : def.label,
    nodeCode: typeof props.nodeCode === 'string' ? props.nodeCode : node.id,
    nodeType: NODE_TYPE_BY_FRONTEND[node.type],
    iconPos: { x: node.x, y: node.y },
    ...(node.layout ? { editorLayout: node.layout } : {}),
  };

  const ports = normalizeNodePorts(node.ports);
  if (ports) {
    backendNode.ports = ports;
  }

  if (def.routerType) {
    backendNode.optType = def.routerType;
  }

  if (typeof props.stageCode === 'string') backendNode.stageCode = props.stageCode;
  if (typeof props.groupId === 'string') backendNode.groupId = props.groupId;
  if (typeof props.optType === 'string') backendNode.optType = props.optType;
  if (typeof props.optCode === 'string') backendNode.optCode = props.optCode;
  if (typeof props.optBean === 'string') backendNode.optBean = props.optBean;
  if (typeof props.messageCode === 'string') backendNode.messageCode = props.messageCode;
  if (backendNodeOptParam !== undefined) backendNode.optParam = backendNodeOptParam;
  if (typeof props.subFlowCode === 'string') backendNode.subFlowCode = props.subFlowCode;
  if (typeof props.roleType === 'string') backendNode.roleType = props.roleType;
  if (typeof props.roleCode === 'string') backendNode.roleCode = props.roleCode;
  if (typeof props.unitExp === 'string') backendNode.unitExp = props.unitExp;
  if (typeof props.powerExp === 'string') backendNode.powerExp = props.powerExp;
  if (typeof props.multiInstType === 'string') backendNode.multiInstType = props.multiInstType;
  if (typeof props.multiInstParam === 'string') backendNode.multiInstParam = props.multiInstParam;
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
    ...(edge.layout ? { editorLayout: edge.layout } : {}),
    transName: typeof props.transName === 'string' ? props.transName : undefined,
    startNodeId: edge.startNodeId,
    endNodeId: edge.endNodeId,
    transCondition: typeof props.transCondition === 'string' ? props.transCondition : undefined,
    limitType: typeof props.limitType === 'string' ? props.limitType : undefined,
    timeLimit: typeof props.timeLimit === 'string' ? props.timeLimit : undefined,
    canIgnore: props.canIgnore,
    transDesc: typeof props.transDesc === 'string' ? props.transDesc : undefined,
    ...(typeof edge.sourceHandle === 'string' ? { sourceHandle: edge.sourceHandle } : {}),
    ...(typeof edge.targetHandle === 'string' ? { targetHandle: edge.targetHandle } : {}),
  };
}

export function flowDocumentToBackendFormat(document: FlowDocumentSchema): BackendFlowDocument {
  const normalizedDocument = prepareFlowBranchRoutesForPersist(
    compileFlowGroupsForPersist(document),
  );
  const hasEditorLayout = Boolean(
    document.layout ||
    document.nodes.some((node) => node.layout) ||
    document.edges.some((edge) => edge.layout) ||
    document.groups?.some((group) => group.layout) ||
    document.stages?.some((stage) => stage.layout),
  );
  return {
    ...(normalizedDocument.layout ? { editorLayout: normalizedDocument.layout } : {}),
    ...(hasEditorLayout ? { attrs: document.attrs } : {}),
    ...(document.viewport ? { viewport: document.viewport } : {}),
    ...(hasEditorLayout && document.groups?.length
      ? {
          groups: document.groups.map(({ layout, ...group }) => ({
            ...group,
            ...(layout ? { editorLayout: layout } : {}),
          })),
        }
      : {}),
    ...(hasEditorLayout && document.stages?.length
      ? {
          stages: document.stages.map(({ layout, ...stage }) => ({
            ...stage,
            ...(layout ? { editorLayout: layout } : {}),
          })),
        }
      : {}),
    ...(hasEditorLayout && document.variables ? { variables: document.variables } : {}),
    ...(hasEditorLayout && document.roles ? { roles: document.roles } : {}),
    ...(hasEditorLayout && document.organizes ? { organizes: document.organizes } : {}),
    nodeList: normalizedDocument.nodes.map(buildBackendNode),
    transList: normalizedDocument.edges.map(buildBackendTrans),
  };
}

export function extractFlowAttrs(document: FlowDocumentSchema): BackendFlowAttrs {
  const attrs = document.attrs ?? {};
  return {
    moduleId: typeof attrs.moduleId === 'string' ? attrs.moduleId : undefined,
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
  const routerType = nodeType === 'R' ? backendNode.optType : undefined;
  const frontendType = resolveFrontendType(nodeType, routerType);
  const def = FLOW_NODE_DEFINITION_BY_TYPE[frontendType];
  const frontendOptParam = unwrapOptParam(backendNode.optParam, nodeType, backendNode.optType);

  const properties: Record<string, unknown> = {
    nodeName: backendNode.nodeName || def.label,
    nodeCode: backendNode.nodeCode || backendNode.nodeId,
    nodeType,
    label: def.label,
  };

  if (routerType) properties.routerType = routerType;
  if (backendNode.stageCode) properties.stageCode = backendNode.stageCode;
  if (backendNode.groupId) properties.groupId = backendNode.groupId;
  if (nodeType !== 'R' && backendNode.optType) properties.optType = backendNode.optType;
  if (backendNode.optCode) properties.optCode = backendNode.optCode;
  if (backendNode.optBean) properties.optBean = backendNode.optBean;
  if (backendNode.messageCode) properties.messageCode = backendNode.messageCode;
  if (frontendOptParam !== undefined) properties.optParam = frontendOptParam;
  if (backendNode.subFlowCode) properties.subFlowCode = backendNode.subFlowCode;
  if (backendNode.roleType) properties.roleType = backendNode.roleType;
  if (backendNode.roleCode) properties.roleCode = backendNode.roleCode;
  if (backendNode.unitExp) properties.unitExp = backendNode.unitExp;
  if (backendNode.powerExp) properties.powerExp = backendNode.powerExp;
  if (backendNode.multiInstType) properties.multiInstType = backendNode.multiInstType;
  if (backendNode.multiInstParam) properties.multiInstParam = backendNode.multiInstParam;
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

  const ports = normalizeNodePorts(backendNode.ports);

  return {
    id: backendNode.nodeId,
    layout: normalizeWorkflowElementLayout(backendNode.editorLayout),
    type: frontendType,
    x: backendNode.iconPos?.x ?? 120,
    y: backendNode.iconPos?.y ?? 160,
    ...(ports ? { ports } : {}),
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
    layout: normalizeWorkflowEdgeLayout(backendTrans.editorLayout),
    startNodeId: backendTrans.startNodeId,
    endNodeId: backendTrans.endNodeId,
    type: 'customLine',
    ...(typeof backendTrans.sourceHandle === 'string'
      ? { sourceHandle: backendTrans.sourceHandle }
      : {}),
    ...(typeof backendTrans.targetHandle === 'string'
      ? { targetHandle: backendTrans.targetHandle }
      : {}),
    properties,
  };
}

function isBackendFlowNode(value: unknown): value is BackendFlowNode {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    'nodeId' in (value as object)
  );
}

function isBackendFlowTrans(value: unknown): value is BackendFlowTrans {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    'transId' in (value as object)
  );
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

  const nodes = rawNodes.filter(isBackendFlowNode).map(buildFrontendNode);

  const edges = rawTransList.filter(isBackendFlowTrans).map(buildFrontendEdge);

  const flowName =
    typeof data.flowName === 'string' && data.flowName.trim() ? data.flowName.trim() : fallbackName;

  const doc: FlowDocumentSchema = {
    id: typeof data.flowCode === 'string' ? data.flowCode : fallbackId,
    name: flowName,
    layout: normalizeWorkflowDocumentLayout(data.editorLayout),
    type: 'workflow-flow',
    ...(isRecord(data.viewport) &&
    typeof data.viewport.x === 'number' &&
    typeof data.viewport.y === 'number' &&
    typeof data.viewport.zoom === 'number'
      ? { viewport: { x: data.viewport.x, y: data.viewport.y, zoom: data.viewport.zoom } }
      : {}),
    attrs: {
      ...(isRecord(data.attrs) ? data.attrs : {}),
      flowName,
      ...(normalizeWorkflowDocumentLayout(data.editorLayout)
        ? { layoutDirection: normalizeWorkflowDocumentLayout(data.editorLayout)!.direction }
        : {}),
      ...(typeof data.moduleId === 'string' ? { moduleId: data.moduleId } : {}),
      ...(typeof data.flowTag === 'string' ? { flowTag: data.flowTag } : {}),
      ...(typeof data.timeLimit === 'string' ? { timeLimit: data.timeLimit } : {}),
      ...(typeof data.expireOpt === 'string' ? { expireOpt: data.expireOpt } : {}),
      ...(typeof data.warningParam === 'string' ? { warningParam: data.warningParam } : {}),
      ...(typeof data.flowDesc === 'string' ? { flowDesc: data.flowDesc } : {}),
    },
    nodes: nodes.length > 0 ? nodes : createFallbackDocument(fallbackId, fallbackName).nodes,
    edges,
    groups: Array.isArray(data.groups)
      ? data.groups.map(({ editorLayout, ...group }) => ({
          ...group,
          layout: normalizeWorkflowElementLayout(editorLayout ?? group.layout),
        }))
      : [],
    variables: Array.isArray(data.variables) ? data.variables : [],
    stages: Array.isArray(data.stages)
      ? data.stages.map(({ editorLayout, ...stage }) => ({
          ...stage,
          layout: normalizeWorkflowElementLayout(editorLayout ?? stage.layout),
        }))
      : [],
    roles: Array.isArray(data.roles) ? data.roles : [],
    organizes: Array.isArray(data.organizes) ? data.organizes : [],
  };

  for (const edge of doc.edges) {
    if (!edge.layout) continue;
    const oldSource = edge.sourceHandle;
    const oldTarget = edge.targetHandle;
    edge.sourceHandle = `source:${edge.id}`;
    edge.targetHandle = `target:${edge.id}`;
    for (const kind of ['source', 'target'] as const) {
      const node = doc.nodes.find(
        (item) => item.id === (kind === 'source' ? edge.startNodeId : edge.endNodeId),
      );
      if (!node) continue;
      const id = `${kind}:${edge.id}`;
      node.ports = [
        ...(node.ports ?? []).filter(
          (port) => port.id !== id && port.id !== (kind === 'source' ? oldSource : oldTarget),
        ),
        { id, kind, ...edge.layout[kind === 'source' ? 'sourcePort' : 'targetPort'] },
      ];
    }
  }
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
      {
        id: 'start-1',
        type: 'start' as FlowNodeType,
        x: 120,
        y: 120,
        properties: { nodeName: '开始', nodeType: 'A', label: '开始' },
      },
      {
        id: 'end-1',
        type: 'end' as FlowNodeType,
        x: 120,
        y: 420,
        properties: { nodeName: '结束', nodeType: 'F', label: '结束' },
      },
    ],
    edges: [],
    groups: [],
    variables: [],
    stages: [],
    roles: [],
    organizes: [],
  };
}
