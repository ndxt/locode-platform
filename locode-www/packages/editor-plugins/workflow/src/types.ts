import type { Edge, Node } from '@xyflow/react';

export const FLOW_DOCUMENT_TYPE = 'workflow-flow';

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
    group: 'base',
    nodeType: 'A',
    color: '#10B981',
  },
  {
    type: 'commonly',
    label: '交互操作',
    group: 'base',
    nodeType: 'C',
    color: '#0f766e',
    defaultProperties: {
      noticeType: 'N',
      optRunType: 'A',
      type: 'commonly',
      limitType: 'N',
      expireOpt: 'O',
    },
  },
  {
    type: 'auto',
    label: '自动执行',
    group: 'base',
    nodeType: 'D',
    color: '#7c3aed',
    defaultProperties: {
      noticeType: 'N',
      optRunType: 'D',
      type: 'auto',
      autoRunType: 'N',
    },
  },
  {
    type: 'child',
    label: '子流程',
    group: 'base',
    nodeType: 'S',
    color: '#db2777',
    defaultProperties: {
      noticeType: 'N',
      optRunType: 'S',
      type: 'child',
      limitType: 'N',
      expireOpt: 'O',
    },
  },
  {
    type: 'synchro',
    label: '同步',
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
    group: 'base',
    nodeType: 'F',
    color: '#EF4444',
  },
  {
    type: 'branch',
    label: '分支',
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
    group: 'route',
    nodeType: 'R',
    routerType: 'G',
    color: '#FA8C16',
    defaultProperties: {
      type: 'instance',
      multiInstType: 'D',
    },
  },
  {
    type: 'converge',
    label: '汇聚',
    group: 'route',
    nodeType: 'R',
    routerType: 'E',
    color: '#a9c729',
    defaultProperties: {
      type: 'converge',
      convergeType: 'A',
    },
  },
  {
    type: 'youli',
    label: '游离',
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

export interface FlowDocumentNode {
  id: string;
  type: FlowNodeType;
  x: number;
  y: number;
  properties: Record<string, unknown>;
}

export interface FlowDocumentEdge {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  type?: string | undefined;
  properties: Record<string, unknown>;
}

export interface FlowViewport {
  x: number;
  y: number;
  zoom: number;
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
}

export type FlowCanvasNode = Node<FlowCanvasNodeData, 'flowNode'>;

export type FlowCanvasEdge = Edge<{
  properties: Record<string, unknown>;
}>;
