import { workflowText } from '../i18n';
import { backendFormatToFlowDocument } from '../flow-backend-format';
import { flowDocumentToGraph, isFlowDocumentSchema, normalizeFlowDocument } from '../flow-document';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowDocumentSchema,
  FlowInstanceEdgeRuntime,
  FlowInstanceGraphResult,
  FlowInstanceNodeProgressResult,
  FlowInstanceNodeRecord,
  FlowInstanceNodeRuntime,
  FlowInstanceNodeState,
  FlowInstanceNodeStateOption,
  FlowNodeType,
  NodeStateConfig,
} from '../types';
import { FLOW_NODE_DEFINITION_BY_TYPE } from '../types';
import type { InstanceGraphView } from '../types';

const NODE_STATE_BY_BACKEND: Record<string, FlowInstanceNodeState> = {
  ready: 'pending',
  pending: 'pending',
  waiting: 'waiting',
  complete: 'complete',
  suspend: 'suspend',
  skipped: 'skipped',
  unknown: 'unknown',
  N: 'waiting',
  W: 'waiting',
  T: 'waiting',
  S: 'suspend',
  P: 'suspend',
  B: 'suspend',
  F: 'suspend',
  C: 'complete',
  '0': 'pending',
  '1': 'complete',
  '-1': 'skipped',
};

const PROGRESS_ENABLED_STATES = new Set<FlowInstanceNodeState>(['waiting', 'complete', 'suspend']);

function isFlowNodeType(type: unknown): type is FlowNodeType {
  return typeof type === 'string' && type in FLOW_NODE_DEFINITION_BY_TYPE;
}

export const FLOW_INSTANCE_NODE_STATE_OPTIONS: FlowInstanceNodeStateOption[] = [
  {
    value: 'N',
    get label() {
      return workflowText('instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.normal');
    },
    color: 'blue',
  },
  {
    value: 'B',
    get label() {
      return workflowText('instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.returned');
    },
    color: 'orange',
  },
  {
    value: 'C',
    get label() {
      return workflowText('instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.complete');
    },
    color: 'success',
  },
  {
    value: 'F',
    get label() {
      return workflowText('instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.forciblyEnded');
    },
    color: 'error',
  },
  {
    value: 'P',
    get label() {
      return workflowText('instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.paused');
    },
    color: 'warning',
  },
  {
    value: 'W',
    get label() {
      return workflowText(
        'instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.waitingForChildWorkflow',
      );
    },
    color: 'processing',
  },
  {
    value: 'S',
    get label() {
      return workflowText(
        'instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.waitingForPrecedingNodes',
      );
    },
    color: 'cyan',
  },
  {
    value: 'T',
    get label() {
      return workflowText(
        'instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.synchronizationNodeWaitingForAnEvent',
      );
    },
    color: 'purple',
  },
  {
    value: 'ready',
    get label() {
      return workflowText('instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.notRun');
    },
    color: 'default',
  },
  {
    value: 'pending',
    get label() {
      return workflowText('instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.notRun');
    },
    color: 'default',
  },
  {
    value: 'waiting',
    get label() {
      return workflowText('instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.normal');
    },
    color: 'blue',
  },
  {
    value: 'complete',
    get label() {
      return workflowText('instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.complete');
    },
    color: 'success',
  },
  {
    value: 'suspend',
    get label() {
      return workflowText('instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.pausedSuspended');
    },
    color: 'warning',
  },
  {
    value: 'skipped',
    get label() {
      return workflowText('instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.skipped');
    },
    color: 'default',
  },
  {
    value: 'unknown',
    get label() {
      return workflowText('instanceruntime.FLOW_INSTANCE_NODE_STATE_OPTIONS.label.unknown');
    },
    color: 'default',
  },
];

export const FLOW_INSTANCE_NODE_STATE_CONFIG: Record<string, NodeStateConfig> =
  FLOW_INSTANCE_NODE_STATE_OPTIONS.reduce<Record<string, NodeStateConfig>>((record, option) => {
    record[option.value] = {
      get text() {
        return option.label;
      },
      state: option.color ?? 'default',
    };
    return record;
  }, {});

export function getFlowInstanceNodeStateOption(
  value: string | undefined,
): FlowInstanceNodeStateOption | undefined {
  const normalized = value?.trim();
  if (!normalized) {
    return undefined;
  }
  const exactOption = FLOW_INSTANCE_NODE_STATE_OPTIONS.find(
    (option) =>
      option.value === normalized || option.value.toLowerCase() === normalized.toLowerCase(),
  );
  if (exactOption) {
    return exactOption;
  }
  const runtimeState = normalizeFlowInstanceNodeState(normalized);
  if (runtimeState === 'unknown') {
    return undefined;
  }
  return FLOW_INSTANCE_NODE_STATE_OPTIONS.find((option) => option.value === runtimeState);
}

export function getFlowInstanceNodeStateLabel(
  value: string | undefined,
  fallback = workflowText('instanceruntime.getFlowInstanceNodeStateLabel.notRun'),
): string {
  const option = getFlowInstanceNodeStateOption(value);
  if (option) {
    return option.label;
  }
  return value?.trim() || fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }
  return undefined;
}

function readNumber(record: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return undefined;
}

function normalizeRecord(value: unknown): FlowInstanceNodeRecord | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const nestedNode = isRecord(value.node) ? value.node : undefined;
  const record: FlowInstanceNodeRecord = { ...value };
  const nodeId = readString(value, ['nodeId', 'NODE_ID', 'node_id']);
  const nodeInstId = readString(value, ['nodeInstId', 'NODE_INST_ID', 'node_inst_id']);
  const prevNodeInstId = readString(value, [
    'prevNodeInstId',
    'PREV_NODE_INST_ID',
    'prev_node_inst_id',
  ]);
  const transPath = readString(value, ['transPath', 'TRANS_PATH', 'trans_path']);
  const flowInstId = readString(value, ['flowInstId', 'FLOW_INST_ID', 'flow_inst_id']);
  const nodeCode =
    readString(value, ['nodeCode', 'NODE_CODE', 'node_code']) ??
    (nestedNode ? readString(nestedNode, ['nodeCode', 'NODE_CODE', 'node_code']) : undefined);
  const nodeName =
    readString(value, ['nodeName', 'NODE_NAME', 'node_name', 'nodename']) ??
    (nestedNode ? readString(nestedNode, ['nodeName', 'NODE_NAME', 'node_name']) : undefined);
  const nodeState = readString(value, [
    'nodeState',
    'NODE_STATE',
    'node_state',
    'state',
    'inststate',
  ]);
  const startTime = value.startTime ?? value.START_TIME ?? value.start_time ?? value.starttime;
  const createTime = value.createTime ?? value.CREATE_TIME ?? value.create_time ?? value.createtime;
  const lastUpdateTime =
    value.lastUpdateTime ?? value.LAST_UPDATE_TIME ?? value.last_update_time ?? value.updatetime;
  const warningTime = value.warningTime ?? value.WARNING_TIME ?? value.warning_time;
  const pauseTime = value.pauseTime ?? value.PAUSE_TIME ?? value.pause_time;
  const deadlineTime = value.deadlineTime ?? value.DEADLINE_TIME ?? value.deadline_time;
  const timerStatus = readString(value, ['timerStatus', 'TIMER_STATUS', 'timer_status']);
  const userCode = readString(value, ['userCode', 'USER_CODE', 'user_code']);
  const userName = readString(value, ['userName', 'USER_NAME', 'user_name', 'users']);
  const unitCode = readString(value, ['unitCode', 'UNIT_CODE', 'unit_code']);
  const unitName = readString(value, ['unitName', 'UNIT_NAME', 'unit_name']);
  const lastUpdator = readString(value, ['lastUpdator', 'LAST_UPDATOR', 'last_updator']);
  const lastUpdateUser = readString(value, [
    'lastUpdateUser',
    'LAST_UPDATE_USER',
    'last_update_user',
  ]);
  const lastUpdateUserName = readString(value, [
    'lastUpdateUserName',
    'LAST_UPDATE_USER_NAME',
    'last_update_user_name',
    'updateuser',
  ]);
  const roleCode = readString(value, ['roleCode', 'ROLE_CODE', 'role_code']);
  const roleName = readString(value, ['roleName', 'ROLE_NAME', 'role_name', 'rolename']);
  const roleType = readString(value, ['roleType', 'ROLE_TYPE', 'role_type']);
  const taskAssigned = readString(value, [
    'taskAssigned',
    'TASK_ASSIGNED',
    'task_assign',
    'taskAssign',
  ]);
  const subFlowInstId = readString(value, [
    'subFlowInstId',
    'SUB_FLOW_INST_ID',
    'sub_flow_inst_id',
  ]);
  const nodeOptTag = readString(value, ['nodeOptTag', 'NODE_OPT_TAG', 'node_opt_tag']);
  const nodeOptDesc = readString(value, ['nodeOptDesc', 'NODE_OPT_DESC', 'node_opt_desc']);
  const runToken = readString(value, ['runToken', 'RUN_TOKEN', 'run_token']);
  const grantor = readString(value, ['grantor', 'GRANTOR']);
  const userTasks = Array.isArray(value.userTasks)
    ? value.userTasks.filter(isRecord).map((item) => ({ ...item }))
    : undefined;

  return {
    ...record,
    ...(flowInstId ? { flowInstId } : {}),
    ...(nodeInstId ? { nodeInstId } : {}),
    ...(prevNodeInstId ? { prevNodeInstId } : {}),
    ...(transPath ? { transPath } : {}),
    ...(nodeId ? { nodeId } : {}),
    ...(nodeCode ? { nodeCode } : {}),
    ...(nodeName ? { nodeName } : {}),
    ...(nodeState ? { nodeState } : {}),
    ...(startTime != null ? { startTime: startTime as string | number | Date } : {}),
    ...(createTime != null ? { createTime: createTime as string | number | Date } : {}),
    ...(lastUpdateTime != null ? { lastUpdateTime: lastUpdateTime as string | number | Date } : {}),
    ...(warningTime != null ? { warningTime: warningTime as string | number | Date } : {}),
    ...(pauseTime != null ? { pauseTime: pauseTime as string | number | Date } : {}),
    ...(deadlineTime != null ? { deadlineTime: deadlineTime as string | number | Date } : {}),
    ...(timerStatus ? { timerStatus } : {}),
    ...(userCode ? { userCode } : {}),
    ...(userName ? { userName } : {}),
    ...(unitCode ? { unitCode } : {}),
    ...(unitName ? { unitName } : {}),
    ...(lastUpdator ? { lastUpdator } : {}),
    ...(lastUpdateUser ? { lastUpdateUser } : {}),
    ...(lastUpdateUserName ? { lastUpdateUserName } : {}),
    ...(roleCode ? { roleCode } : {}),
    ...(roleName ? { roleName } : {}),
    ...(roleType ? { roleType } : {}),
    ...(taskAssigned ? { taskAssigned } : {}),
    ...(subFlowInstId ? { subFlowInstId } : {}),
    ...(nodeOptTag ? { nodeOptTag } : {}),
    ...(nodeOptDesc ? { nodeOptDesc } : {}),
    ...(runToken ? { runToken } : {}),
    ...(grantor ? { grantor } : {}),
    ...(userTasks ? { userTasks } : {}),
  };
}

function normalizeRecordList(value: unknown): FlowInstanceNodeRecord[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map(normalizeRecord)
    .filter((record): record is FlowInstanceNodeRecord => Boolean(record));
}

export function normalizeFlowInstanceNodeState(value: unknown): FlowInstanceNodeState {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return 'unknown';
  }
  const raw = String(value).trim();
  return NODE_STATE_BY_BACKEND[raw] ?? 'unknown';
}

function normalizeEdgeState(value: unknown): FlowInstanceEdgeRuntime {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return { state: 'unknown' };
  }
  const rawState = String(value).trim();
  return {
    rawState,
    state:
      rawState === '1' || rawState === 'complete' || rawState === 'executed' ? 'executed' : 'ready',
  };
}

function getFlowInstRecord(result: FlowInstanceGraphResult): Record<string, unknown> | undefined {
  return isRecord(result.flowInst) ? result.flowInst : undefined;
}

function getFlowCode(
  result: FlowInstanceGraphResult,
  fallbackDocument: FlowDocumentSchema,
): string | undefined {
  const flowInst = getFlowInstRecord(result);
  return (
    result.flowCode ??
    (flowInst ? readString(flowInst, ['flowCode', 'FLOW_CODE', 'flow_code']) : undefined) ??
    (fallbackDocument.id.trim() ? fallbackDocument.id : undefined)
  );
}

function getFlowName(
  result: FlowInstanceGraphResult,
  fallbackDocument: FlowDocumentSchema,
): string {
  const flowInst = getFlowInstRecord(result);
  return (
    (flowInst
      ? readString(flowInst, ['flowName', 'FLOW_NAME', 'flow_name', 'flowOptName', 'FLOW_OPT_NAME'])
      : undefined) ?? fallbackDocument.name
  );
}

function getViewNodes(result: FlowInstanceGraphResult): Array<Record<string, unknown>> {
  const viewFlowInst = isRecord(result.viewFlowInst) ? result.viewFlowInst : undefined;
  const nodes = viewFlowInst?.nodes;
  return Array.isArray(nodes) ? nodes.filter(isRecord) : [];
}

function getViewSteps(result: FlowInstanceGraphResult): Array<Record<string, unknown>> {
  const viewFlowInst = isRecord(result.viewFlowInst) ? result.viewFlowInst : undefined;
  const steps = viewFlowInst?.steps;
  return Array.isArray(steps) ? steps.filter(isRecord) : [];
}

function buildNodeStateMap(result: FlowInstanceGraphResult): Map<string, FlowInstanceNodeRuntime> {
  const map = new Map<string, FlowInstanceNodeRuntime>();
  const viewNodes = getViewNodes(result);
  const flowCode = result.flowCode;
  for (const viewNode of viewNodes) {
    const nodeId = readString(viewNode, ['id', 'nodeId', 'NODE_ID']);
    if (!nodeId) {
      continue;
    }
    const rawState = readString(viewNode, ['inststate', 'nodeState', 'NODE_STATE']);
    map.set(nodeId, {
      flowInstId: result.flowInstId,
      ...(flowCode ? { flowCode } : {}),
      state: normalizeFlowInstanceNodeState(rawState),
      ...(rawState ? { rawState } : {}),
      count: readNumber(viewNode, ['instcount', 'nodeSums', 'NODE_SUMS']) ?? 0,
      records: [],
      progressEnabled: false,
    });
  }
  return map;
}

function buildEdgeStateMap(result: FlowInstanceGraphResult): Map<string, FlowInstanceEdgeRuntime> {
  const map = new Map<string, FlowInstanceEdgeRuntime>();
  for (const step of getViewSteps(result)) {
    const edgeId = readString(step, ['id', 'transId', 'TRANS_ID']);
    if (!edgeId) {
      continue;
    }
    map.set(edgeId, normalizeEdgeState(step.inststate ?? step.transState ?? step.state));
  }
  return map;
}

function buildRecordsByNodeId(
  result: FlowInstanceGraphResult,
): Map<string, FlowInstanceNodeRecord[]> {
  const map = new Map<string, FlowInstanceNodeRecord[]>();
  const records = [
    ...normalizeRecordList(result.nodes),
    ...normalizeRecordList(result.nodeRecords),
    ...normalizeRecordList(result.nodeViews),
  ];
  for (const record of records) {
    if (!record.nodeId) {
      continue;
    }
    const list = map.get(record.nodeId) ?? [];
    if (!list.some((item) => item.nodeInstId && item.nodeInstId === record.nodeInstId)) {
      list.push(record);
    }
    map.set(record.nodeId, list);
  }
  return map;
}

function addBranchExecutionRecords(
  recordsByNodeId: Map<string, FlowInstanceNodeRecord[]>,
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
) {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const edgesById = new Map(edges.map((edge) => [edge.id, edge]));
  const records = [...recordsByNodeId.values()].flat();
  const recordsByInstanceId = new Map(
    records.filter((record) => record.nodeInstId).map((record) => [record.nodeInstId!, record]),
  );
  const derived = new Map<string, FlowInstanceNodeRecord[]>();
  for (const record of records) {
    if (!record.transPath) continue;
    const sourceRecord = record.prevNodeInstId
      ? recordsByInstanceId.get(record.prevNodeInstId)
      : undefined;
    for (const transitionId of record.transPath.split(',').map((id) => id.trim())) {
      const edge = edgesById.get(transitionId);
      const branch = edge ? nodesById.get(edge.source) : undefined;
      if (!edge || branch?.data.nodeType !== 'branch' || recordsByNodeId.has(branch.id)) continue;
      const target = nodesById.get(edge.target);
      const list = derived.get(branch.id) ?? [];
      list.push({
        flowInstId: record.flowInstId,
        nodeId: branch.id,
        nodeState: 'C',
        createTime: record.createTime,
        userName: sourceRecord?.lastUpdateUserName ?? sourceRecord?.userName,
        userCode:
          sourceRecord?.lastUpdator ?? sourceRecord?.lastUpdateUser ?? sourceRecord?.userCode,
        nodeOptDesc: sourceRecord?.nodeOptDesc,
        branchExecution: {
          transitionName: typeof edge.label === 'string' ? edge.label : '-',
          targetNodeName: String(
            target?.data.properties.nodeName ?? target?.data.label ?? edge.target,
          ),
          sourceNodeName: sourceRecord?.nodeName,
          relatedNodeInstId: record.nodeInstId,
        },
      });
      derived.set(branch.id, list);
    }
  }
  for (const [nodeId, records] of derived) recordsByNodeId.set(nodeId, records);
}

function resolveNodeStateFromRecords(records: FlowInstanceNodeRecord[]): FlowInstanceNodeState {
  if (records.some((record) => normalizeFlowInstanceNodeState(record.nodeState) === 'waiting')) {
    return 'waiting';
  }
  if (records.some((record) => normalizeFlowInstanceNodeState(record.nodeState) === 'suspend')) {
    return 'suspend';
  }
  if (records.some((record) => normalizeFlowInstanceNodeState(record.nodeState) === 'complete')) {
    return 'complete';
  }
  if (records.some((record) => normalizeFlowInstanceNodeState(record.nodeState) === 'skipped')) {
    return 'skipped';
  }
  if (records.some((record) => normalizeFlowInstanceNodeState(record.nodeState) === 'pending')) {
    return 'pending';
  }
  return 'unknown';
}

function isProgressEnabledState(state: FlowInstanceNodeState): boolean {
  return PROGRESS_ENABLED_STATES.has(state);
}

function isProgressNode(node: FlowCanvasNode): boolean {
  if (!isFlowNodeType(node.data.nodeType)) {
    return false;
  }
  const definition = FLOW_NODE_DEFINITION_BY_TYPE[node.data.nodeType];
  return (
    node.data.nodeType === 'branch' ||
    (node.data.nodeType !== 'start' && node.data.nodeType !== 'end' && definition.group !== 'route')
  );
}

export function applyInstanceRuntimeToGraph(
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
  result: FlowInstanceGraphResult,
): InstanceGraphView {
  const nodeStateMap = buildNodeStateMap(result);
  const edgeStateMap = buildEdgeStateMap(result);
  const recordsByNodeId = buildRecordsByNodeId(result);
  addBranchExecutionRecords(recordsByNodeId, nodes, edges);
  const nextNodes = nodes.map((node) => {
    const state = nodeStateMap.get(node.id);
    const records = recordsByNodeId.get(node.id) ?? [];
    const firstRecord = records[0];
    const previousInstance = node.data.instance;
    const resolvedState =
      state?.state && state.state !== 'unknown'
        ? state.state
        : records.length > 0
          ? resolveNodeStateFromRecords(records)
          : 'pending';
    const runtime: FlowInstanceNodeRuntime = {
      flowInstId: result.flowInstId,
      ...(result.flowCode ? { flowCode: result.flowCode } : {}),
      state: resolvedState,
      ...((state?.rawState ?? firstRecord?.nodeState)
        ? { rawState: state?.rawState ?? firstRecord?.nodeState }
        : {}),
      count: state?.count ?? records.length,
      records,
      progressEnabled:
        isProgressNode(node) && (records.length > 0 || isProgressEnabledState(resolvedState)),
    };
    return {
      ...node,
      data: {
        ...node.data,
        instance: {
          ...previousInstance,
          ...runtime,
        },
      },
    } satisfies FlowCanvasNode;
  });
  const nextEdges = edges.map((edge) => ({
    ...edge,
    data: {
      ...edge.data,
      properties: edge.data?.properties ?? {},
      instance: edgeStateMap.get(edge.id) ?? edge.data?.instance ?? { state: 'ready' },
    },
  })) satisfies FlowCanvasEdge[];

  return {
    document: {
      id: result.flowCode ?? 'flow',
      name:
        result.flowCode ??
        workflowText('instanceruntime.applyInstanceRuntimeToGraph.document.name.workflow'),
      type: 'workflow-flow',
      attrs: {},
      nodes: [],
      edges: [],
    },
    nodes: nextNodes,
    edges: nextEdges,
    progressRecordsByNodeId: recordsByNodeId,
  };
}

export function buildInstanceGraphView(
  result: FlowInstanceGraphResult,
  fallbackDocument: FlowDocumentSchema,
): InstanceGraphView {
  const flowCode = getFlowCode(result, fallbackDocument);
  const flowName = getFlowName(result, fallbackDocument);
  const sourceDocument = isFlowDocumentSchema(result.flow)
    ? normalizeFlowDocument(result.flow, flowCode ?? fallbackDocument.id, flowName)
    : result.flow
      ? backendFormatToFlowDocument(result.flow, flowCode ?? fallbackDocument.id, flowName)
      : normalizeFlowDocument(fallbackDocument, flowCode ?? fallbackDocument.id, flowName);
  const document = normalizeFlowDocument(sourceDocument, flowCode ?? sourceDocument.id, flowName);
  const graph = flowDocumentToGraph(document);
  const nodeStateMap = buildNodeStateMap({ ...result, ...(flowCode ? { flowCode } : {}) });
  const edgeStateMap = buildEdgeStateMap(result);
  const recordsByNodeId = buildRecordsByNodeId(result);
  addBranchExecutionRecords(recordsByNodeId, graph.nodes, graph.edges);
  const nodes = graph.nodes.map((node) => {
    const state = nodeStateMap.get(node.id);
    const records = recordsByNodeId.get(node.id) ?? [];
    const firstRecord = records[0];
    const resolvedState =
      state?.state && state.state !== 'unknown'
        ? state.state
        : records.length > 0
          ? resolveNodeStateFromRecords(records)
          : 'pending';
    const runtime: FlowInstanceNodeRuntime = {
      flowInstId: result.flowInstId,
      ...(flowCode ? { flowCode } : {}),
      state: resolvedState,
      ...((state?.rawState ?? firstRecord?.nodeState)
        ? { rawState: state?.rawState ?? firstRecord?.nodeState }
        : {}),
      count: state?.count ?? records.length,
      records,
      progressEnabled:
        isProgressNode(node) && (records.length > 0 || isProgressEnabledState(resolvedState)),
    };
    return {
      ...node,
      data: {
        ...node.data,
        instance: runtime,
      },
    } satisfies FlowCanvasNode;
  });
  const edges = graph.edges.map((edge) => ({
    ...edge,
    data: {
      ...edge.data,
      properties: edge.data?.properties ?? {},
      instance: edgeStateMap.get(edge.id) ?? { state: 'ready' },
    },
  })) satisfies FlowCanvasEdge[];

  return {
    document,
    nodes,
    edges,
    progressRecordsByNodeId: recordsByNodeId,
  };
}

export function buildInstanceNodeProgressResult(
  payload: FlowInstanceNodeProgressResult,
): FlowInstanceNodeProgressResult {
  return {
    ...payload,
    records: normalizeRecordList(payload.records),
    ...(Array.isArray(payload.logs)
      ? { logs: payload.logs.filter(isRecord).map((item) => ({ ...item })) }
      : {}),
  };
}

export function filterNodeProgressRecords(
  records: FlowInstanceNodeRecord[],
  nodeId: string,
  nodeInstId?: string,
): FlowInstanceNodeRecord[] {
  return records.filter((record) => {
    if (nodeInstId && record.nodeInstId === nodeInstId) {
      return true;
    }
    return record.nodeId === nodeId;
  });
}
