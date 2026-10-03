import {
  normalizeWorkflowFlowIntent,
  assertWorkflowFlowSaveIntent,
  resolveWorkflowFlowKind,
  WORKFLOW_FLOW_NODE_PROPERTY_KEYS,
  WORKFLOW_FLOW_EDGE_PROPERTY_KEYS,
  workflowOptParamToBackend,
  workflowOptParamToFrontend,
  rebindPublishedWorkflowHandles,
  workflowFlowAttrsToDraft,
} from '@shenbi/schema';
import type { FlowDocumentEdge, FlowDocumentNode, FlowDocumentSchema, FlowNodeType } from './types';
import { FLOW_NODE_DEFINITION_BY_TYPE } from './types';
import type {
  BackendFlowAttrs,
  BackendFlowDocument,
  BackendFlowNode,
  BackendFlowTrans,
} from './types';
import { prepareFlowBranchRoutesForPersist } from './flow-branch-routes';
import { compileFlowGroupsForPersist } from './flow-groups';

function resolveFrontendType(nodeType: string, routerType?: string): FlowNodeType {
  return (resolveWorkflowFlowKind(nodeType, routerType) ?? nodeType) as FlowNodeType;
}

function buildBackendNode(node: FlowDocumentNode): BackendFlowNode {
  const props = node.properties,
    def = FLOW_NODE_DEFINITION_BY_TYPE[node.type];
  const result: Record<string, unknown> = {
    nodeId: node.id,
    nodeName: Object.hasOwn(props, 'nodeName') ? props.nodeName : def.label,
    editorLabel: props.label,
    nodeCode: Object.hasOwn(props, 'nodeCode') ? props.nodeCode : node.id,
    nodeType: def.nodeType,
    iconPos: { x: node.x, y: node.y },
  };
  if (def.routerType) result.optType = def.routerType;
  for (const key of WORKFLOW_FLOW_NODE_PROPERTY_KEYS)
    if (key !== 'optParam' && Object.hasOwn(props, key)) result[key] = props[key];
  if (Object.hasOwn(props, 'optParam')) {
    result.optParam = workflowOptParamToBackend(props.optParam, def.nodeType, result.optType);
    result.editorOptParam = props.optParam;
  }
  if (Object.hasOwn(node, 'layout')) result.editorLayout = node.layout;
  if (Object.hasOwn(node, 'ports')) result.ports = node.ports;
  return result as unknown as BackendFlowNode;
}
function buildBackendTrans(edge: FlowDocumentEdge): BackendFlowTrans {
  const result: Record<string, unknown> = {
    transId: edge.id,
    editorTransId: edge.id,
    startNodeId: edge.startNodeId,
    endNodeId: edge.endNodeId,
  };
  for (const key of WORKFLOW_FLOW_EDGE_PROPERTY_KEYS)
    if (Object.hasOwn(edge.properties, key)) result[key] = edge.properties[key];
  if (Object.hasOwn(edge, 'layout')) result.editorLayout = edge.layout;
  for (const key of ['sourceHandle', 'targetHandle'] as const)
    if (Object.hasOwn(edge, key)) result[key] = edge[key];
  return result as unknown as BackendFlowTrans;
}
export function flowDocumentToBackendFormat(document: FlowDocumentSchema): BackendFlowDocument {
  const authored = assertWorkflowFlowSaveIntent(document) as unknown as FlowDocumentSchema;
  const normalized = prepareFlowBranchRoutesForPersist(compileFlowGroupsForPersist(authored));
  const collections: Record<string, unknown> = {};
  for (const key of ['groups', 'stages', 'variables', 'roles', 'organizes'] as const)
    if (Object.hasOwn(authored, key)) {
      collections[key] =
        key === 'groups' || key === 'stages'
          ? authored[key]?.map((item) => {
              const result: Record<string, unknown> = { ...item };
              if (Object.hasOwn(item, 'layout')) {
                result.editorLayout = item.layout;
                delete result.layout;
              }
              return result;
            })
          : authored[key];
    }
  return {
    ...collections,
    attrs: authored.attrs,
    ...(Object.hasOwn(authored, 'layout') ? { editorLayout: authored.layout } : {}),
    ...(Object.hasOwn(authored, 'viewport') ? { viewport: authored.viewport } : {}),
    nodeList: normalized.nodes.map(buildBackendNode),
    transList: normalized.edges.map(buildBackendTrans),
  };
}

export function extractFlowAttrs(document: FlowDocumentSchema): BackendFlowAttrs {
  return workflowFlowAttrsToDraft(document) as BackendFlowAttrs;
}

function buildFrontendNode(backendNode: BackendFlowNode): FlowDocumentNode {
  const raw = backendNode as unknown as Record<string, unknown>,
    nodeType = backendNode.nodeType;
  const frontendType = resolveFrontendType(
    nodeType,
    nodeType === 'R' ? backendNode.optType : undefined,
  );
  const properties: Record<string, unknown> = {
    nodeType,
    ...(Object.hasOwn(raw, 'editorLabel') ? { label: raw.editorLabel } : {}),
  };
  if (nodeType === 'R') properties.routerType = backendNode.optType;
  for (const key of WORKFLOW_FLOW_NODE_PROPERTY_KEYS)
    if (key !== 'optParam' && Object.hasOwn(raw, key)) properties[key] = raw[key];
  if (Object.hasOwn(raw, 'optParam'))
    properties.optParam = workflowOptParamToFrontend(
      raw.optParam,
      nodeType,
      backendNode.optType,
      Object.hasOwn(raw, 'editorOptParam') ? { value: raw.editorOptParam } : undefined,
    );
  return {
    id: backendNode.nodeId,
    type: frontendType,
    x: backendNode.iconPos?.x ?? 120,
    y: backendNode.iconPos?.y ?? 160,
    ...(Object.hasOwn(raw, 'ports') ? { ports: raw.ports } : {}),
    ...(Object.hasOwn(raw, 'editorLayout') ? { layout: raw.editorLayout } : {}),
    properties,
  } as FlowDocumentNode;
}
function buildFrontendEdge(backendTrans: BackendFlowTrans): FlowDocumentEdge {
  const raw = backendTrans as unknown as Record<string, unknown>,
    properties: Record<string, unknown> = {};
  for (const key of WORKFLOW_FLOW_EDGE_PROPERTY_KEYS)
    if (Object.hasOwn(raw, key)) properties[key] = raw[key];
  return {
    id: backendTrans.transId,
    startNodeId: backendTrans.startNodeId,
    endNodeId: backendTrans.endNodeId,
    type: 'customLine',
    properties,
    ...(Object.hasOwn(raw, 'editorLayout') ? { layout: raw.editorLayout } : {}),
    ...Object.fromEntries(
      ['sourceHandle', 'targetHandle']
        .filter((key) => Object.hasOwn(raw, key))
        .map((key) => [key, raw[key]]),
    ),
  } as FlowDocumentEdge;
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

  const flowName = typeof data.flowName === 'string' ? data.flowName : fallbackName;

  const doc: FlowDocumentSchema = {
    id: typeof data.flowCode === 'string' ? data.flowCode : fallbackId,
    name: flowName,
    ...(Object.hasOwn(data, 'editorLayout')
      ? { layout: data.editorLayout as FlowDocumentSchema['layout'] }
      : {}),
    type: 'workflow-flow',
    ...(Object.hasOwn(data, 'viewport')
      ? { viewport: data.viewport as FlowDocumentSchema['viewport'] }
      : {}),
    attrs: {
      ...(isRecord(data.attrs) ? data.attrs : {}),
      ...(Object.hasOwn(isRecord(data.attrs) ? data.attrs : {}, 'flowName') ? {} : { flowName }),
      ...(typeof data.moduleId === 'string' ? { moduleId: data.moduleId } : {}),
      ...(typeof data.flowTag === 'string' ? { flowTag: data.flowTag } : {}),
      ...(typeof data.timeLimit === 'string' ? { timeLimit: data.timeLimit } : {}),
      ...(typeof data.expireOpt === 'string' ? { expireOpt: data.expireOpt } : {}),
      ...(typeof data.warningParam === 'string' ? { warningParam: data.warningParam } : {}),
      ...(typeof data.flowDesc === 'string' ? { flowDesc: data.flowDesc } : {}),
    },
    nodes,
    edges,
    ...Object.fromEntries(
      ['groups', 'stages', 'variables', 'roles', 'organizes']
        .filter((key) => Object.hasOwn(data, key))
        .map((key) => [
          key,
          (key === 'groups' || key === 'stages') && Array.isArray(data[key])
            ? data[key].map((item) => {
                const result = { ...item };
                if (Object.hasOwn(item, 'editorLayout')) {
                  result.layout = item.editorLayout;
                  delete result.editorLayout;
                }
                return result;
              })
            : data[key],
        ]),
    ),
  };

  rebindPublishedWorkflowHandles(
    doc as unknown as Record<string, unknown>,
    Object.fromEntries(
      rawTransList
        .filter(isBackendFlowTrans)
        .map((edge) => [edge.transId, (edge as unknown as Record<string, unknown>).editorTransId]),
    ),
  );
  return normalizeWorkflowFlowIntent(doc).document as unknown as FlowDocumentSchema;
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
