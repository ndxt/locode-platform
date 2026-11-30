import { WORKFLOW_FLOW_NODE_IDENTITIES } from '@shenbi/schema';
import type {
  WorkflowEdgeLayout,
  WorkflowDocumentLayout,
  WorkflowElementLayout,
} from '@shenbi/schema';
import type * as React from 'react';
import type { CanvasToolMode, PaletteAssetGroup, PaletteAssetInsertKind } from '@shenbi/editor-ui';
import type { HistorySnapshot } from '@shenbi/editor-core';
import type {
  CanvasRendererDocumentContext,
  CanvasRendererHostRuntime,
  CanvasRendererRenderContext,
  InspectorTabRenderContext,
  PluginContext,
  SidebarTabRenderContext,
  WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import type { Edge, EdgeProps, Node } from '@xyflow/react';
import type { FLOW_HOST_COMMAND_IDS } from './flow-host-adapter';

export const FLOW_DOCUMENT_TYPE = 'workflow-flow';

export type FlowEditorMode = 'definition' | 'instance';

export type FlowInstanceNodeState =
  | 'ready'
  | 'pending'
  | 'waiting'
  | 'complete'
  | 'suspend'
  | 'skipped'
  | 'unknown';

export type FlowInstanceEdgeState = 'ready' | 'executed' | 'unknown';

export interface NodeStateConfig {
  text: string;
  state: string;
}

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

export type FlowDesignNodeType = 'group' | 'stage';

export type FlowStageLayoutDirection = 'vertical' | 'horizontal';

export type FlowLayoutDirection = FlowStageLayoutDirection;

export type FlowNodePortSide = 'top' | 'right' | 'bottom' | 'left';

export type FlowNodePortKind = 'source' | 'target';

export interface FlowNodePort {
  id: string;
  kind: FlowNodePortKind;
  side: FlowNodePortSide;
  offset: number;
  mode?: 'auto' | 'manual' | undefined;
}

export interface FlowNodePortChangePayload {
  nodeId: string;
  port: FlowNodePort;
}

export type FlowCanvasNodeType = FlowNodeType | 'group';

export type FlowApprovalMacroType =
  | 'approveParallelMacro'
  | 'approveSequentialMacro'
  | 'approveDynamicMacro';

export type FlowPaletteItemType = FlowNodeType | FlowDesignNodeType | FlowApprovalMacroType;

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
    ...WORKFLOW_FLOW_NODE_IDENTITIES.start,
    description: '流程的起始节点，标识流程的入口点。每个流程有且仅有一个开始节点。',
    group: 'base',
    color: '#10B981',
  },
  {
    type: 'commonly',
    ...WORKFLOW_FLOW_NODE_IDENTITIES.commonly,
    description:
      '需要用户参与的流程环节。到达该节点后，会触发对应页面或操作，等待用户处理完成后流程继续流转。',
    group: 'base',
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
    ...WORKFLOW_FLOW_NODE_IDENTITIES.auto,
    description:
      '系统自动执行的业务操作节点。到达该节点后，自动调用指定的接口或执行预定义的操作，无需人工干预。',
    group: 'base',
    color: '#7c3aed',
    defaultProperties: {
      noticeType: 'N',
      type: 'auto',
    },
  },
  {
    type: 'child',
    ...WORKFLOW_FLOW_NODE_IDENTITIES.child,
    description:
      '在当前流程中嵌套执行另一个流程。到达该节点后，挂起当前流程并启动子流程，子流程完成后返回继续执行。',
    group: 'base',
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
    ...WORKFLOW_FLOW_NODE_IDENTITIES.synchro,
    description:
      '等待多个并行分支汇聚的同步点。当所有上游并行路径都到达该节点后，流程才会继续向下流转。',
    group: 'base',
    color: '#0891b2',
    defaultProperties: {
      type: 'synchro',
    },
  },
  {
    type: 'end',
    ...WORKFLOW_FLOW_NODE_IDENTITIES.end,
    description: '流程的终止节点。流程到达该节点后正常结束，标志着该流程实例的生命周期完成。',
    group: 'base',
    color: '#EF4444',
  },
  {
    type: 'branch',
    ...WORKFLOW_FLOW_NODE_IDENTITIES.branch,
    description:
      '根据条件判断将流程分流到不同的路径。可配置多个条件分支和一个默认分支（否则），满足条件的分支将被执行。',
    group: 'route',
    color: '#13C2C2',
    defaultProperties: {
      type: 'branch',
    },
  },
  {
    type: 'parallel',
    ...WORKFLOW_FLOW_NODE_IDENTITIES.parallel,
    description:
      '将流程同时分流到多条路径上并行执行。所有分支路径会同时启动，后续需通过汇聚节点等待所有分支完成。',
    group: 'route',
    color: '#1677FF',
    defaultProperties: {
      type: 'parallel',
    },
  },
  {
    type: 'instance',
    ...WORKFLOW_FLOW_NODE_IDENTITIES.instance,
    description:
      '根据数据集合动态创建多个流程实例。集合中的每个数据项会触发一次后续流程操作，适用于批量处理场景。',
    group: 'route',
    color: '#FA8C16',
    defaultProperties: {
      type: 'instance',
    },
  },
  {
    type: 'converge',
    ...WORKFLOW_FLOW_NODE_IDENTITIES.converge,
    description:
      '将并行分支或多实例的多个执行路径汇聚到单一流程。等待所有上游路径完成后，合并为一条继续执行。',
    group: 'route',
    color: '#a9c729',
    defaultProperties: {
      type: 'converge',
    },
  },
  {
    type: 'youli',
    ...WORKFLOW_FLOW_NODE_IDENTITIES.youli,
    description:
      '不强制依赖前置路径的灵活路由节点。可从任意上游节点连接到达，适用于灵活编排和动态流程跳转。',
    group: 'route',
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
  moduleId?: string | undefined;
  flowName?: string | undefined;
  flowTag?: string | undefined;
  timeLimit?: string | undefined;
  expireOpt?: string | undefined;
  warningParam?: string | undefined;
  flowDesc?: string | undefined;
  layoutDirection?: FlowLayoutDirection | undefined;
  stageLayoutDirection?: FlowStageLayoutDirection | undefined;
}

export interface FlowVariable extends Record<string, unknown> {
  varName?: string | undefined;
  varType?: string | undefined;
  varDesc?: string | undefined;
  defaultValue?: string | undefined;
}

export interface FlowStage extends Record<string, unknown> {
  layout?: WorkflowElementLayout | undefined;
  stageName?: string | undefined;
  stageCode?: string | undefined;
  stageDesc?: string | undefined;
  stageColor?: string | undefined;
  laneX?: number | string | undefined;
  laneWidth?: number | string | undefined;
  laneY?: number | string | undefined;
  laneHeight?: number | string | undefined;
  timeLimit?: string | undefined;
  expireOpt?: string | undefined;
  stageOrder?: number | string | undefined;
  laneOrder?: number | string | undefined;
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
  flowVersion?: number | string | undefined;
  flowPublishTime?: string | undefined;
  userName?: string | undefined;
  unitName?: string | undefined;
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

export interface FlowInstanceDetail extends Record<string, unknown> {
  flowInstId?: string | undefined;
  flowCode?: string | undefined;
  flowVersion?: number | string | undefined;
  flowPublishTime?: string | undefined;
  flowOptName?: string | undefined;
  flowOptTag?: string | undefined;
  flowName?: string | undefined;
  userCode?: string | undefined;
  userName?: string | undefined;
  unitCode?: string | undefined;
  unitName?: string | undefined;
  instState?: string | undefined;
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

export interface FlowInstanceRole extends Record<string, unknown> {
  flowInstId?: string | undefined;
  roleCode?: string | undefined;
  roleName?: string | undefined;
  userCode?: string | undefined;
  userName?: string | undefined;
  runToken?: string | undefined;
  userOrder?: number | string | undefined;
  authDesc?: string | undefined;
  authTime?: string | number | Date | undefined;
}

export interface FlowInstanceVariable extends Record<string, unknown> {
  flowInstId?: string | undefined;
  runToken?: string | undefined;
  varName?: string | undefined;
  varValue?: string | undefined;
  varType?: string | undefined;
}

export interface FlowInstanceRolePayload extends FlowInstanceOperationPayload {
  roleCode: string;
  userCode?: string | undefined;
  runToken?: string | undefined;
}

export interface FlowInstanceVariablePayload extends FlowInstanceOperationPayload {
  runToken?: string | undefined;
  varName: string;
  varValue?: string | undefined;
  varType?: string | undefined;
}

export interface FlowInstanceNodeOperationPayload {
  nodeInstId: string;
  flowInstId?: string | undefined;
  nodeId?: string | undefined;
}

export interface FlowInstanceNodeStateUpdatePayload extends FlowInstanceNodeOperationPayload {
  newState: string;
}

export interface FlowInstanceNodeRollbackPayload extends FlowInstanceNodeOperationPayload {
  managerUserCode?: string | undefined;
}

export interface FlowInstanceNodeSubmitPayload extends FlowInstanceNodeOperationPayload {
  unitCode?: string | undefined;
  userCode?: string | undefined;
  variables?: Record<string, unknown> | undefined;
  stages?: Record<string, unknown> | undefined;
  flowRoleUsers?: Record<string, unknown> | undefined;
  flowOrganizes?: Record<string, unknown> | undefined;
}

export interface FlowInstanceNodeTaskMovePayload extends FlowInstanceNodeOperationPayload {
  nodeInstIds: string[];
  applicationId?: string | undefined;
  fromUser?: string | undefined;
  toUser: string;
  moveDesc?: string | undefined;
  taskAssigned?: string | undefined;
  unitCode?: string | undefined;
  roleType?: string | undefined;
  roleCode?: string | undefined;
}

export interface FlowInstanceNodeOperator extends Record<string, unknown> {
  nodeInstId?: string | undefined;
  flowInstId?: string | undefined;
  userCode?: string | undefined;
  userName?: string | undefined;
  unitCode?: string | undefined;
  unitName?: string | undefined;
  taskAssigned?: string | undefined;
  authDesc?: string | undefined;
  roleType?: string | undefined;
  roleCode?: string | undefined;
  roleName?: string | undefined;
}

export interface FlowInstanceNodeStateOption {
  value: string;
  label: string;
  color?: string | undefined;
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
  layout?: WorkflowElementLayout | undefined;
  id: string;
  type: FlowNodeType;
  x: number;
  y: number;
  ports?: FlowNodePort[] | undefined;
  properties: Record<string, unknown>;
}

export interface FlowDocumentGroupExit extends Record<string, unknown> {
  id: string;
  name?: string | undefined;
  nodeId?: string | undefined;
}

export interface FlowDocumentGroup extends Record<string, unknown> {
  layout?: WorkflowElementLayout | undefined;
  id: string;
  name: string;
  description?: string | undefined;
  x: number;
  y: number;
  width: number;
  height: number;
  entryNodeId?: string | undefined;
  exits: FlowDocumentGroupExit[];
}

export interface FlowDocumentEdge {
  id: string;
  startNodeId: string;
  endNodeId: string;
  type?: string | undefined;
  sourceHandle?: string | null | undefined;
  targetHandle?: string | null | undefined;
  properties: Record<string, unknown>;
  layout?: WorkflowEdgeLayout | undefined;
}

export interface FlowViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface FlowInstanceNodeRecord extends Record<string, unknown> {
  prevNodeInstId?: string | undefined;
  transPath?: string | undefined;
  branchExecution?:
    | {
        transitionName: string;
        targetNodeName: string;
        sourceNodeName?: string | undefined;
        relatedNodeInstId?: string | undefined;
      }
    | undefined;
  flowInstId?: string | undefined;
  flowOptId?: string | undefined;
  taskId?: string | undefined;
  optParamsJson?: Record<string, unknown> | undefined;
  nodeInstId?: string | undefined;
  nodeId?: string | undefined;
  nodeCode?: string | undefined;
  nodeName?: string | undefined;
  nodeState?: string | undefined;
  inststate?: string | undefined;
  startTime?: string | number | Date | undefined;
  createTime?: string | number | Date | undefined;
  lastUpdateTime?: string | number | Date | undefined;
  warningTime?: string | number | Date | undefined;
  pauseTime?: string | number | Date | undefined;
  deadlineTime?: string | number | Date | undefined;
  timerStatus?: string | undefined;
  userCode?: string | undefined;
  userName?: string | undefined;
  unitCode?: string | undefined;
  unitName?: string | undefined;
  lastUpdator?: string | undefined;
  lastUpdateUser?: string | undefined;
  lastUpdateUserName?: string | undefined;
  roleCode?: string | undefined;
  roleName?: string | undefined;
  roleType?: string | undefined;
  taskAssigned?: string | undefined;
  subFlowInstId?: string | undefined;
  nodeOptTag?: string | undefined;
  nodeOptDesc?: string | undefined;
  runToken?: string | undefined;
  grantor?: string | undefined;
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

export interface FlowLogEntry extends Record<string, unknown> {
  logId?: string | undefined;
  flowInstId?: string | undefined;
  nodeInstId?: string | undefined;
  nodeId?: string | undefined;
  nodeName?: string | undefined;
  logType?: string | undefined;
  logDesc?: string | undefined;
  optCode?: string | undefined;
  optName?: string | undefined;
  userCode?: string | undefined;
  userName?: string | undefined;
  createTime?: string | number | Date | undefined;
}

export type FlowLogTabKey = 'flow' | 'node' | 'warning' | 'user';

export interface FlowLogState {
  entries: FlowLogEntry[];
  loading: boolean;
  error: string | undefined;
}

export type EnabledFlowLogRequest =
  | {
      enabled: true;
      commandId: typeof FLOW_HOST_COMMAND_IDS.listFlowLogs;
      payload: { flowInstId: string };
      cacheKey: string;
    }
  | {
      enabled: true;
      commandId: typeof FLOW_HOST_COMMAND_IDS.listFlowWarnings;
      payload: { flowInstId: string };
      cacheKey: string;
    }
  | {
      enabled: true;
      commandId: typeof FLOW_HOST_COMMAND_IDS.listFlowNodeLogs;
      payload: { flowInstId: string; nodeInstId: string };
      cacheKey: string;
    }
  | {
      enabled: true;
      commandId: typeof FLOW_HOST_COMMAND_IDS.listFlowUserLogs;
      payload: { userCode: string; applicationId?: string };
      cacheKey: string;
    };

export type FlowLogRequest =
  | EnabledFlowLogRequest
  | { enabled: false; cacheKey: string; placeholder?: string };

export interface FlowDocumentSchema {
  layout?: WorkflowDocumentLayout | undefined;
  id: string;
  name: string;
  type: typeof FLOW_DOCUMENT_TYPE;
  attrs: FlowDocumentAttrs;
  nodes: FlowDocumentNode[];
  edges: FlowDocumentEdge[];
  groups?: FlowDocumentGroup[] | undefined;
  variables?: FlowVariable[] | undefined;
  stages?: FlowStage[] | undefined;
  roles?: FlowRole[] | undefined;
  organizes?: FlowOrganize[] | undefined;
  viewport?: FlowViewport | undefined;
}

export interface FlowCanvasNodeData extends Record<string, unknown> {
  layout?: WorkflowElementLayout | undefined;
  layoutDirection?: FlowLayoutDirection | undefined;
  nodeType: FlowCanvasNodeType;
  label: string;
  properties: Record<string, unknown>;
  ports?: FlowNodePort[] | undefined;
  editablePortIds?: string[] | undefined;
  sourceHandleIds?: string[] | undefined;
  selectionState?: 'selected' | undefined;
  instance?: FlowInstanceNodeRuntime | undefined;
}

export type FlowCanvasNode = Node<FlowCanvasNodeData, 'flowNode' | 'flowGroup'>;

export interface FlowEdgeWaypoint {
  x: number;
  y: number;
}

export type FlowCanvasEdge = Edge<{
  /** Runtime-only group references; visible endpoints attach to expanded member nodes. */
  documentEndpoints?:
    | {
        sourceNodeId?: string | undefined;
        targetNodeId?: string | undefined;
        sourceHandle?: string | null | undefined;
        targetHandle?: string | null | undefined;
      }
    | undefined;
  layout?: WorkflowEdgeLayout | undefined;
  properties: Record<string, unknown>;
  waypoints?: FlowEdgeWaypoint[] | undefined;
  labelPoint?: FlowEdgeWaypoint | undefined;
  selectionState?: 'connected' | undefined;
  instance?: FlowInstanceEdgeRuntime | undefined;
}>;

export type FlowBusinessSource = 'page' | 'api' | 'flow';

export type FlowBusinessOption = {
  value: string;
  label: string;
};

export interface FlowBusinessOptionsContextValue {
  pluginContext?: PluginContext | undefined;
  currentFlowId?: string | undefined;
  currentFlowDocumentId?: string | undefined;
}

export interface FlowBusinessFieldProps {
  label?: string | undefined;
  labelAction?: React.ReactNode;
  source: FlowBusinessSource;
  value: unknown;
  disabled?: boolean | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
  onChange: (value: string) => void;
}

export interface FlowBusinessOptionsProviderProps {
  pluginContext?: PluginContext | undefined;
  currentFlowId?: string | undefined;
  currentFlowDocumentId?: string | undefined;
  children: React.ReactNode;
}

export type FlowTimeConstraintOption = {
  value: string;
  label: string;
};

export interface FlowDeadlineFieldProps {
  values: Record<string, unknown>;
  disabled?: boolean | undefined;
  showLimitType?: boolean | undefined;
  showInherit?: boolean | undefined;
  showExpire?: boolean | undefined;
  showCanIgnore?: boolean | undefined;
  showIgnoreLimitOption?: boolean | undefined;
  warningVisibility?: 'always' | 'when-expire-active' | undefined;
  fieldError?: ((fieldName: string) => string | undefined) | undefined;
  required?: boolean | undefined;
  onChange: (patch: Record<string, unknown>) => void;
}

export interface BaseFieldProps {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  textarea?: boolean | undefined;
  expression?: boolean | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
  onChange: (value: string) => void;
}

export interface SelectFieldProps {
  label: string;
  labelAction?: React.ReactNode;
  value: unknown;
  disabled?: boolean | undefined;
  options: Array<{ value: string; label: string }>;
  error?: string | undefined;
  required?: boolean | undefined;
  showRequiredEmptyOption?: boolean | undefined;
  onChange: (value: string) => void;
}

export interface SuggestFieldProps {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  options: Array<{ value: string; label: string }>;
  error?: string | undefined;
  required?: boolean | undefined;
  onChange: (value: string) => void;
}

export interface UnitSuggestFieldProps {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  options: Array<{ value: string; label: string }>;
  error?: string | undefined;
  required?: boolean | undefined;
  onChange: (value: string) => void;
}

export interface SwitchFieldProps {
  label: string;
  value: boolean | undefined;
  disabled?: boolean | undefined;
  onChange: (value: boolean) => void;
}

export type FlowMessageNoticeOption = {
  value: string;
  label: string;
};

export interface FlowMessageFieldProps {
  values: Record<string, unknown>;
  disabled?: boolean | undefined;
  onChange: (patch: Record<string, unknown>) => void;
}

export interface FlowPropsPanelProps {
  context: InspectorTabRenderContext;
  pluginContext?: PluginContext | undefined;
  currentFlowId?: string | undefined;
  currentFlowDocumentId?: string | undefined;
}

export interface InstanceConfigPanelProps {
  context: InspectorTabRenderContext;
}

export interface InstanceConfigDraft {
  flowOptName: string;
  flowOptTag: string;
  userCode: string;
  unitCode: string;
  isSuspended: boolean;
  isPauseTimer: boolean;
}

export type FlowParamsPanelContext = SidebarTabRenderContext | InspectorTabRenderContext;

export interface InstanceRoleDraft {
  roleCode: string;
  userCode: string;
  runToken: string;
}

export interface InstanceVariableDraft {
  varName: string;
  varValue: string;
  runToken: string;
}

export type InstanceContextEditorState =
  | { kind: 'role'; draft: InstanceRoleDraft }
  | { kind: 'variable'; draft: InstanceVariableDraft };

export type FlowRoleOption = { value: string; label: string };

export type FlowRoleTypeMode = 'all' | 'post-duty-only';

export interface FlowRoleOptionsContextValue {
  document?: FlowDocumentSchema | undefined;
  roleTypeOptions: FlowRoleOption[];
  listFlowRoleOptions: () => Promise<FlowRoleOption[]>;
  listRoleOptionsByType: (roleType: string) => Promise<FlowRoleOption[]>;
  listSystemRoleOptions: () => Promise<FlowRoleOption[]>;
}

export interface FlowRoleOptionsProviderProps {
  pluginContext?: PluginContext | undefined;
  document?: FlowDocumentSchema | undefined;
  children: React.ReactNode;
}

export interface FlowRoleFieldProps {
  roleType: string;
  roleCode: string;
  powerExp: string;
  roleTypeMode?: FlowRoleTypeMode | undefined;
  disabled?: boolean | undefined;
  fieldError: (fieldName: string) => string | undefined;
  onChange: (roleType: string, roleCode: string) => void;
  onPowerExpChange: (powerExp: string) => void;
}

export type RoleCodeFieldKind =
  | 'hidden'
  | 'flow-role'
  | 'host-role'
  | 'system-role'
  | 'permission-expression';

export interface FlowContextSnapshot {
  variables: FlowVariable[];
  stages: FlowStage[];
  roles: FlowRole[];
  organizes: FlowOrganize[];
}

export interface FlowMinimapViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface FlowMinimapModelOptions {
  edges?: FlowCanvasEdge[] | undefined;
  nodes: FlowCanvasNode[];
  viewport: FlowMinimapViewport;
  viewportWidth: number;
  viewportHeight: number;
}

export type FlowNodeSelectorState =
  | {
      mode: 'edge';
      position: { x: number; y: number };
      insertPosition: { x: number; y: number };
      edgeId: string;
      sourceNodeId: string;
      targetNodeId: string;
    }
  | {
      mode: 'replace';
      position: { x: number; y: number };
      nodeId: string;
    };

export interface FlowNodeContextMenuState {
  nodeId: string;
  nodeType: FlowCanvasNodeType;
  selectedNodeIds?: string[] | undefined;
  position: { x: number; y: number };
}

export interface FlowEdgeContextMenuState {
  edgeId: string;
  about: string;
  position: { x: number; y: number };
}

export interface FlowCanvasProps {
  fileId?: string | undefined;
  layoutDirectionRequest?: { direction: FlowStageLayoutDirection; token: number } | undefined;
  documentSnapshot?: FlowDocumentSchema | undefined;
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  stages: FlowStage[];
  stageLayoutDirection?: FlowStageLayoutDirection | undefined;
  readOnly?: boolean | undefined;
  focusNodeRequest?: { nodeId: string; token: number } | undefined;
  selectedElement: FlowSelection;
  initialViewport?: FlowViewport | undefined;
  fitOnInit?: boolean | undefined;
  activeCanvasTool?: CanvasToolMode | undefined;
  onActiveCanvasToolChange?: ((mode: CanvasToolMode) => void) | undefined;
  onCanvasRuntimeReady?: ((runtime: CanvasRendererHostRuntime | null) => void) | undefined;
  onCanvasExportReady?:
    | ((exportImage: ((fileName: string) => Promise<void>) | null) => void)
    | undefined;
  onNodesChange: (nodes: FlowCanvasNode[]) => void;
  onEdgesChange: (edges: FlowCanvasEdge[]) => void;
  onGraphChange: (
    nodes: FlowCanvasNode[],
    edges: FlowCanvasEdge[],
    stages?: FlowStage[],
    layout?: WorkflowDocumentLayout,
    canonicalDocument?: FlowDocumentSchema,
  ) => void;
  onSelectElement: (selection: FlowSelection, reveal?: boolean) => void;
}

export interface FlowEdgeAddNodePayload {
  edgeId: string;
  sourceNodeId: string;
  targetNodeId: string;
  position: { x: number; y: number };
}

export interface FlowCanvasCallbacks {
  fileId?: string | undefined;
  onEdgeRouteChange?: ((edgeId: string, points: FlowEdgeWaypoint[] | null) => void) | undefined;
  onAddNodeFromEdge?: ((payload: FlowEdgeAddNodePayload) => void) | undefined;
  onSelectNode?: ((nodeId: string) => void) | undefined;
  onSelectEdge?: ((edgeId: string) => void) | undefined;
  onNodePortPreviewChange?:
    | ((payload: FlowNodePortChangePayload | null | undefined) => void)
    | undefined;
  onNodePortChange?: ((payload: FlowNodePortChangePayload) => void) | undefined;
  onNodePortReset?: ((payload: FlowNodePortChangePayload) => void) | undefined;
}

export interface FlowNodeConfigPanelProps {
  fileId?: string | undefined;
  selectedNode?: FlowCanvasNode | undefined;
  selectedEdge?: FlowCanvasEdge | undefined;
  selectedStage?: FlowStage | undefined;
  document?: FlowDocumentSchema | undefined;
  unitExpressionOptions?: Array<{ value: string; label: string }> | undefined;
  readOnly?: boolean | undefined;
  onNodePropertiesChange: (nodeId: string, patch: Record<string, unknown>) => void;
  onEdgePropertiesChange: (edgeId: string, patch: Record<string, unknown>) => void;
  onStageChange?: ((stageCode: string, patch: Record<string, unknown>) => void) | undefined;
  onStageDelete?: ((stageCode: string) => void) | undefined;
  onBranchRouteAdd?: ((branchNodeId: string) => void) | undefined;
  onBranchRouteRemove?: ((edgeId: string) => void) | undefined;
  onClose?: (() => void) | undefined;
  variant?: 'floating' | 'inspector' | undefined;
}

export type FlowExprVar = {
  key: string;
  name: string;
  label: string;
  type: string;
  value: string;
  insertText: string;
};

export type FlowContextKey = 'variables' | 'stages' | 'roles' | 'organizes';

export type FlowContextRow = FlowVariable | FlowStage | FlowRole | FlowOrganize;

export interface ColumnConfig {
  key: string;
  title: string;
  className?: string | undefined;
  render?: (value: unknown, row: FlowContextRow) => React.ReactNode;
}

export interface FieldConfig {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'select';
  required?: boolean | undefined;
  options?: Array<{ value: string; label: string }> | undefined;
  placeholder?: string | undefined;
  source?: 'api' | undefined;
}

export interface SectionConfig {
  key: FlowContextKey;
  title: string;
  rowKey: string;
  columns: ColumnConfig[];
  fields: FieldConfig[];
  createDefault: (nextIndex: number) => FlowContextRow;
}

export interface EditorState {
  section: SectionConfig;
  index?: number | undefined;
  draft: FlowContextRow;
}

export type FlowEdgeProps = EdgeProps<FlowCanvasEdge>;

export type FlowEdgeMenuAction = 'delete';

export interface FlowEdgeContextMenuProps {
  edgeId: string;
  position: { x: number; y: number };
  readOnly?: boolean | undefined;
  about: string;
  onAction: (edgeId: string, action: FlowEdgeMenuAction) => void;
  onClose: () => void;
}

export interface FlowEditorProps {
  documentSchema?: FlowDocumentSchema | undefined;
  isDirty?: boolean | undefined;
  fileId?: string | undefined;
  fileName?: string | undefined;
  pluginContext?: PluginContext | undefined;
  renderContext?: CanvasRendererRenderContext | undefined;
  readOnly?: boolean | undefined;
  activeCanvasTool?: CanvasToolMode | undefined;
  setActiveCanvasTool?: ((mode: CanvasToolMode) => void) | undefined;
  onCanvasRuntimeReady?: ((runtime: CanvasRendererHostRuntime | null) => void) | undefined;
  documentContext?: CanvasRendererDocumentContext | undefined;
}

export type FlowNodeMenuAction =
  | 'change'
  | 'duplicate'
  | 'delete'
  | 'fix'
  | 'unfix'
  | 'allow-auto'
  | 'layout-selection';

export interface FlowNodeContextMenuProps {
  fixed?: boolean | undefined;
  nodeId: string;
  nodeType: FlowCanvasNodeType;
  selectedNodeIds?: readonly string[] | undefined;
  position: { x: number; y: number };
  readOnly?: boolean | undefined;
  onAction: (nodeId: string, action: FlowNodeMenuAction) => void;
  onClose: () => void;
}

export interface FlowNodeSelectorPanelProps {
  position: { x: number; y: number };
  assetGroups: PaletteAssetGroup[];
  insertKind: PaletteAssetInsertKind;
  onSelectNode: (type: FlowNodeType) => void;
  onClose: () => void;
}

export interface BackendFlowNode {
  /** Current draft presentation; business optParam remains the execution authority. */
  editorOptParam?: unknown;
  editorLabel?: unknown;
  editorLayout?: WorkflowElementLayout | undefined;
  groupId?: string | undefined;
  nodeId: string;
  nodeName: string;
  nodeCode?: string | null | undefined;
  stageCode?: string | undefined;
  nodeType: string;
  optType?: string | undefined;
  optCode?: string | undefined;
  optBean?: string | undefined;
  messageCode?: string | undefined;
  optParam?: unknown | undefined;
  subFlowCode?: string | undefined;
  roleType?: string | undefined;
  roleCode?: string | undefined;
  unitExp?: string | undefined;
  powerExp?: string | undefined;
  multiInstType?: string | undefined;
  multiInstParam?: string | undefined;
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
  /**
   * 节点上连线的锚点端口（手动拖拽调整线的起止位置后产生）。
   * side 为端口所在节点边，offset 为在该边上的比例位置（0~1）。
   */
  ports?: FlowNodePort[] | undefined;
}

export interface BackendFlowTrans {
  editorTransId?: string;
  label?: unknown;
  editorLayout?: WorkflowEdgeLayout | undefined;
  transId: string;
  transName?: string | undefined;
  startNodeId: string;
  endNodeId: string;
  transCondition?: string | undefined;
  limitType?: string | undefined;
  timeLimit?: string | undefined;
  canIgnore?: unknown | undefined;
  transDesc?: string | undefined;
  /** 线在起始节点上的挂接端口 id，对应起始节点 ports 中的一项 */
  sourceHandle?: string | null | undefined;
  /** 线在结束节点上的挂接端口 id，对应结束节点 ports 中的一项 */
  targetHandle?: string | null | undefined;
  lineAttrs?:
    | {
        textPos?: { x: number; y: number } | undefined;
        startPoint?: { x: number; y: number } | undefined;
        endPoint?: { x: number; y: number } | undefined;
        pointsList?: Array<{ x: number; y: number }> | undefined;
      }
    | undefined;
}

export type BackendFlowGroup = Omit<FlowDocumentGroup, 'layout'> & {
  editorLayout?: WorkflowElementLayout | undefined;
  layout?: WorkflowElementLayout | undefined;
};
export type BackendFlowStage = Omit<FlowStage, 'layout'> & {
  editorLayout?: WorkflowElementLayout | undefined;
  layout?: WorkflowElementLayout | undefined;
};

export interface BackendFlowDocument {
  variables?: FlowVariable[] | undefined;
  roles?: FlowRole[] | undefined;
  organizes?: FlowOrganize[] | undefined;
  attrs?: FlowDocumentAttrs | undefined;
  viewport?: FlowViewport | undefined;
  groups?: BackendFlowGroup[] | undefined;
  stages?: BackendFlowStage[] | undefined;
  editorLayout?: WorkflowDocumentLayout | undefined;
  nodeList: BackendFlowNode[];
  transList: BackendFlowTrans[];
}

export interface BackendFlowAttrs {
  moduleId?: string | undefined;
  flowName?: string | undefined;
  flowTag?: string | undefined;
  flowDesc?: string | undefined;
  timeLimit?: string | undefined;
  expireOpt?: string | undefined;
  warningParam?: string | undefined;
}

export interface FlowGraphState {
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  stages: FlowStage[];
  viewport?: FlowViewport | undefined;
}

export interface FlowHostContext {
  applicationId?: string;
  moduleId?: string;
  topUnit?: string | undefined;
  userCode?: string | undefined;
  disabledReason?: string;
}

export interface FlowHostDeletePayload {
  code: string;
}

export interface FlowHostRoleTypePayload {
  roleType: string;
}

export type FlowHostCommandMap = {
  [FLOW_HOST_COMMAND_IDS.getModuleContext]: {
    payload: undefined;
    result: FlowHostContext;
  };
  [FLOW_HOST_COMMAND_IDS.listInsideUnitExpressions]: {
    payload: undefined;
    result: Record<string, string>;
  };
  [FLOW_HOST_COMMAND_IDS.listRoleTypes]: {
    payload: undefined;
    result: Record<string, string>;
  };
  [FLOW_HOST_COMMAND_IDS.listRolesByType]: {
    payload: FlowHostRoleTypePayload;
    result: Record<string, string>;
  };
  [FLOW_HOST_COMMAND_IDS.listSystemRoles]: {
    payload: undefined;
    result: Record<string, string>;
  };
  [FLOW_HOST_COMMAND_IDS.listVariables]: {
    payload: undefined;
    result: FlowVariable[];
  };
  [FLOW_HOST_COMMAND_IDS.createVariable]: {
    payload: Omit<FlowVariable, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.updateVariable]: {
    payload: Omit<FlowVariable, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.deleteVariable]: {
    payload: FlowHostDeletePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.listStages]: {
    payload: undefined;
    result: FlowStage[];
  };
  [FLOW_HOST_COMMAND_IDS.createStage]: {
    payload: Omit<FlowStage, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.updateStage]: {
    payload: Omit<FlowStage, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.deleteStage]: {
    payload: FlowHostDeletePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.listRoles]: {
    payload: undefined;
    result: FlowRole[];
  };
  [FLOW_HOST_COMMAND_IDS.createRole]: {
    payload: Omit<FlowRole, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.updateRole]: {
    payload: Omit<FlowRole, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.deleteRole]: {
    payload: FlowHostDeletePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.listOrganizes]: {
    payload: undefined;
    result: FlowOrganize[];
  };
  [FLOW_HOST_COMMAND_IDS.createOrganize]: {
    payload: Omit<FlowOrganize, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.updateOrganize]: {
    payload: Omit<FlowOrganize, 'moduleId'>;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.deleteOrganize]: {
    payload: FlowHostDeletePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.listInstances]: {
    payload: FlowInstanceListQuery;
    result: FlowInstanceListResult;
  };
  [FLOW_HOST_COMMAND_IDS.createInstance]: {
    payload: FlowInstanceCreateInput;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.deleteInstance]: {
    payload: FlowInstanceOperationPayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.deleteInstances]: {
    payload: FlowInstanceBatchDeletePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.suspendInstance]: {
    payload: FlowInstanceOperationPayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.activateInstance]: {
    payload: FlowInstanceOperationPayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.stopInstance]: {
    payload: FlowInstanceOperationPayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.restartInstance]: {
    payload: FlowInstanceOperationPayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.updateInstance]: {
    payload: FlowInstanceDetail;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.listInstanceRoles]: {
    payload: FlowInstanceOperationPayload;
    result: FlowInstanceRole[];
  };
  [FLOW_HOST_COMMAND_IDS.createInstanceRole]: {
    payload: FlowInstanceRolePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.deleteInstanceRole]: {
    payload: FlowInstanceRolePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.listInstanceVariables]: {
    payload: FlowInstanceOperationPayload;
    result: FlowInstanceVariable[];
  };
  [FLOW_HOST_COMMAND_IDS.saveInstanceVariable]: {
    payload: FlowInstanceVariablePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.deleteInstanceVariable]: {
    payload: FlowInstanceVariablePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.listUsers]: {
    payload: undefined;
    result: FlowUserOption[];
  };
  [FLOW_HOST_COMMAND_IDS.listUnits]: {
    payload: undefined;
    result: FlowUnitOption[];
  };
  [FLOW_HOST_COMMAND_IDS.getInstanceGraph]: {
    payload: {
      flowInstId: string;
      flowCode?: string | undefined;
      runtimeOnly?: boolean | undefined;
    };
    result: FlowInstanceGraphResult;
  };
  [FLOW_HOST_COMMAND_IDS.listInstanceNodes]: {
    payload: FlowInstanceOperationPayload;
    result: FlowInstanceNodeRecord[];
  };
  [FLOW_HOST_COMMAND_IDS.getNodeProgress]: {
    payload: FlowInstanceNodeProgressPayload;
    result: FlowInstanceNodeProgressResult;
  };
  [FLOW_HOST_COMMAND_IDS.listInstanceNodeOperators]: {
    payload: FlowInstanceNodeOperationPayload & { applicationId?: string | undefined };
    result: FlowInstanceNodeOperator[];
  };
  [FLOW_HOST_COMMAND_IDS.updateInstanceNodeState]: {
    payload: FlowInstanceNodeStateUpdatePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.listDeadLetters]: {
    payload: { applicationId: string };
    result: unknown[];
  };
  [FLOW_HOST_COMMAND_IDS.resetNodeTimer]: {
    payload: { nodeInstId: string };
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.rollbackInstanceNode]: {
    payload: FlowInstanceNodeRollbackPayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.resetInstanceNode]: {
    payload: FlowInstanceNodeOperationPayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.submitInstanceNode]: {
    payload: FlowInstanceNodeSubmitPayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.moveInstanceNodeTasks]: {
    payload: FlowInstanceNodeTaskMovePayload;
    result: void;
  };
  [FLOW_HOST_COMMAND_IDS.listFlowLogs]: {
    payload: { flowInstId: string };
    result: FlowLogEntry[];
  };
  [FLOW_HOST_COMMAND_IDS.listFlowWarnings]: {
    payload: { flowInstId: string };
    result: FlowLogEntry[];
  };
  [FLOW_HOST_COMMAND_IDS.listFlowUserLogs]: {
    payload: { userCode: string; applicationId?: string };
    result: FlowLogEntry[];
  };
  [FLOW_HOST_COMMAND_IDS.listFlowNodeLogs]: {
    payload: { flowInstId: string; nodeInstId: string };
    result: FlowLogEntry[];
  };
};

export type FlowHostCommandId = keyof FlowHostCommandMap;

export interface FlowHostAdapter {
  fileId: string;
  fileName: string;
  loadDocument: () => Promise<Record<string, unknown> | undefined>;
  saveDocument: (document: FlowDocumentSchema) => Promise<void>;
  notifyError: (message: string) => void;
}

export type FlowSelection =
  | { kind: 'node'; id: string }
  | { kind: 'nodes'; ids: string[] }
  | { kind: 'stage'; stageCode: string }
  | { kind: 'edge'; id: string }
  | { kind: 'document' };

export interface FlowStoreSnapshot {
  documents: Map<string, FlowDocumentSchema>;
  selections: Map<string, FlowSelection>;
  focusRequests: Map<string, FlowFocusRequest>;
  progressRequests: Map<string, FlowProgressRequest>;
  inspectorState: FlowInspectorState;
}

export interface FlowFocusRequest {
  nodeId: string;
  token: number;
}

export interface FlowProgressRequest {
  nodeId: string;
  token: number;
}

export interface FlowInspectorState {
  fileId?: string | undefined;
  document?: FlowDocumentSchema | undefined;
  selectedNode?: FlowCanvasNode | undefined;
  selectedNodes?: FlowCanvasNode[] | undefined;
  selectedEdge?: FlowCanvasEdge | undefined;
  selectedStage?: FlowStage | undefined;
  unitExpressionOptions?: Array<{ value: string; label: string }> | undefined;
  mode?: FlowEditorMode | undefined;
  readOnly?: boolean | undefined;
  flowInstId?: string | undefined;
  instanceDetail?: FlowInstanceDetail | undefined;
  runtimeNodes?: FlowCanvasNode[] | undefined;
  progressNode?: FlowCanvasNode | undefined;
  progressRecords?: FlowInstanceNodeRecord[] | undefined;
  progressLoading?: boolean | undefined;
  progressError?: string | undefined;
  instanceRefreshVersion?: number | undefined;
  onInstanceRefresh?: (() => void | Promise<void>) | undefined;
  onExportFlowImage?: (() => Promise<void>) | undefined;
  runtimeEdges?: FlowCanvasEdge[] | undefined;
  onAttrsChange?: ((patch: Record<string, unknown>) => void) | undefined;
  onNodePropertiesChange?: ((nodeId: string, patch: Record<string, unknown>) => void) | undefined;
  onEdgePropertiesChange?: ((edgeId: string, patch: Record<string, unknown>) => void) | undefined;
  onStageChange?: ((stageCode: string, patch: Record<string, unknown>) => void) | undefined;
  onStageDelete?: ((stageCode: string) => void) | undefined;
  onSelectedNodesDelete?: ((nodeIds: readonly string[]) => void) | undefined;
  onBranchRouteAdd?: ((branchNodeId: string) => void) | undefined;
  onBranchRouteRemove?: ((edgeId: string) => void) | undefined;
}

export interface FlowHistoryCacheEntry {
  snapshot: HistorySnapshot<FlowDocumentSchema>;
  savedSnapshot: FlowDocumentSchema;
}

export interface FlowHistoryState {
  document: FlowDocumentSchema;
  isDirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  pushState: (document: FlowDocumentSchema) => void;
  replaceRemoteSnapshot: (document: FlowDocumentSchema) => void;
  undo: () => FlowDocumentSchema | undefined;
  redo: () => FlowDocumentSchema | undefined;
  markSaved: (document: FlowDocumentSchema) => void;
  reset: (document: FlowDocumentSchema) => void;
}

export type SectionKey = 'variables' | 'stages' | 'roles' | 'organizes';

export interface InstanceGraphView {
  document: FlowDocumentSchema;
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  progressRecordsByNodeId: Map<string, FlowInstanceNodeRecord[]>;
}

export interface InstanceCanvasProps {
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  readOnly?: boolean | undefined;
  /** Embedded viewers keep shortcuts local; the workbench retains its existing window scope. */
  keyboardScope?: 'window' | 'canvas' | undefined;
  fitView?: boolean | undefined;
  showMinimap?: boolean | undefined;
  focusNodeRequest?: { nodeId: string; token: number } | undefined;
  selectedElement:
    | { kind: 'node'; id: string }
    | { kind: 'edge'; id: string }
    | { kind: 'document' };
  initialViewport?: FlowViewport | undefined;
  activeCanvasTool?: CanvasToolMode | undefined;
  onActiveCanvasToolChange?: ((mode: CanvasToolMode) => void) | undefined;
  onCanvasRuntimeReady?: ((runtime: CanvasRendererHostRuntime | null) => void) | undefined;
  onCanvasExportReady?:
    | ((exportImage: ((fileName: string) => Promise<void>) | null) => void)
    | undefined;
  onNodesChange: (nodes: FlowCanvasNode[]) => void;
  onEdgesChange: (edges: FlowCanvasEdge[]) => void;
  onSelectElement: (
    selection: { kind: 'node'; id: string } | { kind: 'edge'; id: string } | { kind: 'document' },
  ) => void;
  onNodeProgressOpen?: ((node: FlowCanvasNode) => void) | undefined;
}

export type InstanceEdgeProps = EdgeProps<FlowCanvasEdge>;

export interface InstanceEditorProps {
  documentSchema?: FlowDocumentSchema | undefined;
  fileId?: string | undefined;
  fileName?: string | undefined;
  pluginContext?: PluginContext | undefined;
  renderContext?: CanvasRendererRenderContext | undefined;
  readOnly?: boolean | undefined;
  flowCode?: string | undefined;
  flowInstId?: string | undefined;
  mode?: FlowEditorMode | undefined;
  activeCanvasTool?: CanvasToolMode | undefined;
  setActiveCanvasTool?: ((mode: CanvasToolMode) => void) | undefined;
  onCanvasRuntimeReady?: ((runtime: CanvasRendererHostRuntime | null) => void) | undefined;
  documentContext?: CanvasRendererDocumentContext | undefined;
}

export interface InstanceGraphViewProps {
  pluginContext: PluginContext;
  tab: WorkbenchViewRenderContext;
}

export type Selection =
  | { kind: 'node'; id: string }
  | { kind: 'edge'; id: string }
  | { kind: 'document' };

export interface InstanceListViewProps {
  pluginContext: PluginContext;
  tab: WorkbenchViewRenderContext;
}

export interface FlowInstanceSearchParams {
  flowInstId?: string | undefined;
  flowOptName?: string | undefined;
  instState?: string | undefined;
  userCode?: string | undefined;
}

export type FlowParamSection = 'variables' | 'stages' | 'flowRoleUsers' | 'flowOrganizes';

export interface FlowParamLists {
  variables: FlowVariable[];
  stages: FlowStage[];
  roles: FlowRole[];
  organizes: FlowOrganize[];
}

export interface CreateFlowInstanceModalProps {
  open: boolean;
  pluginContext: PluginContext;
  flowCode: string;
  flowName: string;
  moduleId?: string | undefined;
  userOptions: FlowUserOption[];
  unitOptions: FlowUnitOption[];
  onCancel: () => void;
  onCreated: () => void;
}

export interface InstanceOperationProps {
  row: FlowInstanceListItem;
  onSuspend: (row: FlowInstanceListItem) => Promise<void>;
  onActivate: (row: FlowInstanceListItem) => Promise<void>;
  onStop: (row: FlowInstanceListItem) => Promise<void>;
  onRestart: (row: FlowInstanceListItem) => Promise<void>;
  onRemove: (row: FlowInstanceListItem) => Promise<void>;
}

export interface FlowCatalogsPanelProps {
  context: SidebarTabRenderContext;
}

export interface InstanceOutlinePanelProps {
  context: SidebarTabRenderContext;
}

export interface InstanceNodeStateDraft {
  newState?: string | undefined;
}

export interface InstanceNodeTaskMoveDraft {
  taskAssigned?: string | undefined;
  unitCode?: string | undefined;
  roleType?: string | undefined;
  roleCode?: string | undefined;
  toUser?: string | undefined;
  moveDesc?: string | undefined;
}

export interface InstanceNodeSubmitDraft {
  userCode?: string | undefined;
  unitCode?: string | undefined;
  variables?: Record<string, unknown> | undefined;
  stages?: Record<string, unknown> | undefined;
  flowRoleUsers?: Record<string, unknown> | undefined;
  flowOrganizes?: Record<string, unknown> | undefined;
}

export interface FlowInstanceOutlineItem {
  id: string;
  nodeId: string;
  nodeType: FlowNodeType;
  label: string;
  typeLabel: string;
  runtimeState?: FlowInstanceNodeState | undefined;
  record?: FlowInstanceNodeRecord | undefined;
  documentNode?: FlowDocumentNode | undefined;
  missingRuntime?: boolean | undefined;
}

export interface InstanceNodeStateModalProps {
  open: boolean;
  record?: FlowInstanceNodeRecord | undefined;
  pluginContext?: PluginContext | undefined;
  onCancel: () => void;
  onSubmitted: () => void | Promise<void>;
}

export interface InstanceNodeTaskMoveModalProps {
  open: boolean;
  record?: FlowInstanceNodeRecord | undefined;
  pluginContext?: PluginContext | undefined;
  applicationId?: string | undefined;
  currentUserCode?: string | undefined;
  userOptions: FlowUserOption[];
  unitOptions: FlowUnitOption[];
  roleTypeOptions: FlowRoleOption[];
  onCancel: () => void;
  onSubmitted: () => void | Promise<void>;
}

export interface InstanceNodeSubmitModalProps {
  open: boolean;
  record?: FlowInstanceNodeRecord | undefined;
  pluginContext?: PluginContext | undefined;
  userOptions: FlowUserOption[];
  unitOptions: FlowUnitOption[];
  onCancel: () => void;
  onSubmitted: () => void | Promise<void>;
}

export interface FlowNodeDragPayload {
  kind: 'workflow-flow-node' | 'workflow-approve-macro';
  type: FlowPaletteItemType;
  label: string;
  description?: string;
  icon?: string;
  meta?: Record<string, unknown>;
}
