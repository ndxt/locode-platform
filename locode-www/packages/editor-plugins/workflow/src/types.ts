import type { Edge, Node } from '@xyflow/react';

export const FLOW_DOCUMENT_TYPE = 'workflow-flow';

export type FlowEditorMode = 'definition' | 'instance';

export type FlowInstanceNodeState = 'ready' | 'waiting' | 'complete' | 'suspend' | 'unknown';

export type FlowInstanceEdgeState = 'ready' | 'executed' | 'unknown';

export const FLOW_NODE_TYPES = [
  'start',
  'commonly',
  'auto',
  'child',
  'synchro',
  'end',
  'branch',
  'parallel',
  'instance',
  'converge',
  'youli',
] as const;

export type FlowNodeType = (typeof FLOW_NODE_TYPES)[number];

export type FlowNodeGroup = 'base' | 'route';

export interface FlowNodeDefinition {
  type: FlowNodeType;
  label: string;
  description: string;
  group: FlowNodeGroup;
  nodeType: string;
  routerType?: string | undefined;
  color: string;
  defaultProperties?: Record<string, unknown> | undefined;
}

export const FLOW_NODE_DEFINITIONS: FlowNodeDefinition[] = [
  {
    type: 'start',
    label: '开始',
    description: '流程的起始节点，标识流程的入口点。每个流程有且仅有一个开始节点。',
    group: 'base',
    nodeType: 'A',
    color: '#10B981',
  },
  {
    type: 'commonly',
    label: '交互操作',
    description:
      '需要用户参与的流程环节。到达该节点后，会触发对应页面或操作，等待用户处理完成后流程继续流转。',
    group: 'base',
    nodeType: 'C',
    color: '#0f766e',
    defaultProperties: {
      noticeType: 'N',
      type: 'commonly',
      limitType: 'N',
      expireOpt: 'O',
    },
  },
  {
    type: 'auto',
    label: '自动执行',
    description:
      '系统自动执行的业务操作节点。到达该节点后，自动调用指定的接口或执行预定义的操作，无需人工干预。',
    group: 'base',
    nodeType: 'D',
    color: '#7c3aed',
    defaultProperties: {
      noticeType: 'N',
      type: 'auto',
    },
  },
  {
    type: 'child',
    label: '子流程',
    description:
      '在当前流程中嵌套执行另一个流程。到达该节点后，挂起当前流程并启动子流程，子流程完成后返回继续执行。',
    group: 'base',
    nodeType: 'S',
    color: '#db2777',
    defaultProperties: {
      noticeType: 'N',
      type: 'child',
      limitType: 'N',
      expireOpt: 'O',
    },
  },
  {
    type: 'synchro',
    label: '同步',
    description:
      '等待多个并行分支汇聚的同步点。当所有上游并行路径都到达该节点后，流程才会继续向下流转。',
    group: 'base',
    nodeType: 'E',
    color: '#0891b2',
    defaultProperties: {
      type: 'synchro',
    },
  },
  {
    type: 'end',
    label: '结束',
    description: '流程的终止节点。流程到达该节点后正常结束，标志着该流程实例的生命周期完成。',
    group: 'base',
    nodeType: 'F',
    color: '#EF4444',
  },
  {
    type: 'branch',
    label: '分支',
    description:
      '根据条件判断将流程分流到不同的路径。可配置多个条件分支和一个默认分支（否则），满足条件的分支将被执行。',
    group: 'route',
    nodeType: 'R',
    routerType: 'D',
    color: '#13C2C2',
    defaultProperties: {
      type: 'branch',
    },
  },
  {
    type: 'parallel',
    label: '并行',
    description:
      '将流程同时分流到多条路径上并行执行。所有分支路径会同时启动，后续需通过汇聚节点等待所有分支完成。',
    group: 'route',
    nodeType: 'R',
    routerType: 'H',
    color: '#1677FF',
    defaultProperties: {
      type: 'parallel',
    },
  },
  {
    type: 'instance',
    label: '多实例',
    description:
      '根据数据集合动态创建多个流程实例。集合中的每个数据项会触发一次后续流程操作，适用于批量处理场景。',
    group: 'route',
    nodeType: 'R',
    routerType: 'G',
    color: '#FA8C16',
    defaultProperties: {
      type: 'instance',
    },
  },
  {
    type: 'converge',
    label: '汇聚',
    description:
      '将并行分支或多实例的多个执行路径汇聚到单一流程。等待所有上游路径完成后，合并为一条继续执行。',
    group: 'route',
    nodeType: 'R',
    routerType: 'E',
    color: '#a9c729',
    defaultProperties: {
      type: 'converge',
    },
  },
  {
    type: 'youli',
    label: '游离',
    description:
      '不强制依赖前置路径的灵活路由节点。可从任意上游节点连接到达，适用于灵活编排和动态流程跳转。',
    group: 'route',
    nodeType: 'R',
    routerType: 'R',
    color: '#64748b',
    defaultProperties: {
      type: 'youli',
    },
  },
];

export const FLOW_NODE_DEFINITION_BY_TYPE: Record<FlowNodeType, FlowNodeDefinition> =
  FLOW_NODE_DEFINITIONS.reduce(
    (record, definition) => ({
      ...record,
      [definition.type]: definition,
    }),
    {} as Record<FlowNodeType, FlowNodeDefinition>,
  );

export interface FlowDocumentAttrs extends Record<string, unknown> {
  flowName?: string | undefined;
  flowTag?: string | undefined;
  timeLimit?: string | undefined;
  expireOpt?: string | undefined;
  warningParam?: string | undefined;
  flowDesc?: string | undefined;
}

export interface FlowVariable extends Record<string, unknown> {
  varName?: string | undefined;
  varType?: string | undefined;
  varDesc?: string | undefined;
  defaultValue?: string | undefined;
}

export interface FlowStage extends Record<string, unknown> {
  stageName?: string | undefined;
  stageCode?: string | undefined;
  timeLimit?: string | undefined;
  expireOpt?: string | undefined;
  stageOrder?: number | string | undefined;
  expireCallApi?: string | undefined;
  warningParam?: string | undefined;
}

export interface FlowRole extends Record<string, unknown> {
  roleName?: string | undefined;
  roleCode?: string | undefined;
  formulaCode?: string | undefined;
  roleOrder?: number | string | undefined;
}

export interface FlowOrganize extends Record<string, unknown> {
  roleName?: string | undefined;
  roleCode?: string | undefined;
  roleOrder?: number | string | undefined;
}

export interface FlowInstanceListQuery extends Record<string, unknown> {
  applicationId?: string | undefined;
  flowCode?: string | undefined;
  flowInstId?: string | undefined;
  flowOptName?: string | undefined;
  instState?: string | undefined;
  userCode?: string | undefined;
  pageNo?: number | undefined;
  pageSize?: number | undefined;
  sort?: string | undefined;
  order?: string | undefined;
}

export interface FlowInstanceListItem extends Record<string, unknown> {
  flowInstId?: string | undefined;
  flowCode?: string | undefined;
  flowOptName?: string | undefined;
  flowOptTag?: string | undefined;
  instState?: string | undefined;
  userCode?: string | undefined;
  unitCode?: string | undefined;
  timerStatus?: string | undefined;
  warningTime?: string | number | Date | undefined;
  pauseTime?: string | number | Date | undefined;
  deadlineTime?: string | number | Date | undefined;
  createTime?: string | number | Date | undefined;
}

export interface FlowInstanceListResult {
  rows: FlowInstanceListItem[];
  total: number;
  pageNo?: number | undefined;
  pageSize?: number | undefined;
}

export interface FlowInstanceCreateInput extends Record<string, unknown> {
  flowCode?: string | undefined;
  flowName?: string | undefined;
  flowOptName?: string | undefined;
  flowOptTag?: string | undefined;
  userCode?: string | undefined;
  unitCode?: string | undefined;
  variables: Record<string, unknown>;
  stages: Record<string, unknown>;
  flowRoleUsers: Record<string, unknown>;
  flowOrganizes: Record<string, unknown>;
}

export interface FlowInstanceOperationPayload {
  flowInstId: string;
}

export interface FlowInstanceBatchDeletePayload {
  flowInstIds: string[];
}

export interface FlowLookupOption extends Record<string, unknown> {
  value: string;
  label: string;
  disabled?: boolean | undefined;
}

export interface FlowDictOption extends FlowLookupOption {
  dataCode?: string | undefined;
  dataValue?: string | undefined;
}

export interface FlowUserOption extends FlowLookupOption {
  userCode?: string | undefined;
  userName?: string | undefined;
  loginName?: string | undefined;
}

export interface FlowUnitOption extends FlowLookupOption {
  unitCode?: string | undefined;
  unitName?: string | undefined;
  parentUnit?: string | undefined;
  children?: FlowUnitOption[] | undefined;
}

export interface FlowDocumentNode {
  id: string;
  type: FlowNodeType;
  x: number;
  y: number;
  properties: Record<string, unknown>;
}

export interface FlowDocumentEdge {
  id: string;
  startNodeId: string;
  endNodeId: string;
  type?: string | undefined;
  properties: Record<string, unknown>;
}

export interface FlowViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface FlowInstanceNodeRecord extends Record<string, unknown> {
  flowInstId?: string | undefined;
  nodeInstId?: string | undefined;
  nodeId?: string | undefined;
  nodeCode?: string | undefined;
  nodeName?: string | undefined;
  nodeState?: string | undefined;
  inststate?: string | undefined;
  createTime?: string | number | Date | undefined;
  lastUpdateTime?: string | number | Date | undefined;
  userCode?: string | undefined;
  userName?: string | undefined;
  lastUpdator?: string | undefined;
  lastUpdateUser?: string | undefined;
  lastUpdateUserName?: string | undefined;
  roleCode?: string | undefined;
  roleName?: string | undefined;
  taskAssigned?: string | undefined;
  subFlowInstId?: string | undefined;
  userTasks?: Array<Record<string, unknown>> | undefined;
}

export interface FlowInstanceNodeRuntime {
  flowInstId: string;
  flowCode?: string | undefined;
  state: FlowInstanceNodeState;
  rawState?: string | undefined;
  count: number;
  records: FlowInstanceNodeRecord[];
  progressEnabled: boolean;
}

export interface FlowInstanceEdgeRuntime {
  state: FlowInstanceEdgeState;
  rawState?: string | undefined;
}

export interface FlowInstanceGraphResult {
  flowInstId: string;
  flowCode?: string | undefined;
  flow?: unknown;
  flowInst?: Record<string, unknown> | undefined;
  viewFlowInst?: Record<string, unknown> | undefined;
  nodes?: FlowInstanceNodeRecord[] | undefined;
  nodeRecords?: FlowInstanceNodeRecord[] | undefined;
  nodeViews?: FlowInstanceNodeRecord[] | undefined;
  stageList?: Array<Record<string, unknown>> | undefined;
}

export interface FlowInstanceNodeProgressPayload {
  flowInstId: string;
  nodeId: string;
  nodeInstId?: string | undefined;
}

export interface FlowInstanceNodeProgressResult {
  flowInstId: string;
  nodeId: string;
  records: FlowInstanceNodeRecord[];
  logs?: Array<Record<string, unknown>> | undefined;
}

export interface FlowDocumentSchema {
  id: string;
  name: string;
  type: typeof FLOW_DOCUMENT_TYPE;
  attrs: FlowDocumentAttrs;
  nodes: FlowDocumentNode[];
  edges: FlowDocumentEdge[];
  variables?: FlowVariable[] | undefined;
  stages?: FlowStage[] | undefined;
  roles?: FlowRole[] | undefined;
  organizes?: FlowOrganize[] | undefined;
  viewport?: FlowViewport | undefined;
}

export interface FlowCanvasNodeData extends Record<string, unknown> {
  nodeType: FlowNodeType;
  label: string;
  properties: Record<string, unknown>;
  instance?: FlowInstanceNodeRuntime | undefined;
}

export type FlowCanvasNode = Node<FlowCanvasNodeData, 'flowNode'>;

export type FlowCanvasEdge = Edge<{
  properties: Record<string, unknown>;
  instance?: FlowInstanceEdgeRuntime | undefined;
}>;
