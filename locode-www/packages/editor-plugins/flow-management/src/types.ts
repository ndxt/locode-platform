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
    color: '#2563eb',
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
      limitType: 'N',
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
      autoRunType: 'N',
    },
  },
  {
    type: 'child',
    label: '子流程',
    group: 'base',
    nodeType: 'S',
    color: '#c2410c',
    defaultProperties: {
      noticeType: 'N',
      optRunType: 'S',
      limitType: 'N',
    },
  },
  {
    type: 'synchro',
    label: '同步',
    group: 'base',
    nodeType: 'E',
    color: '#0891b2',
  },
  {
    type: 'end',
    label: '结束',
    group: 'base',
    nodeType: 'F',
    color: '#475569',
  },
  {
    type: 'branch',
    label: '分支',
    group: 'route',
    nodeType: 'R',
    routerType: 'D',
    color: '#db2777',
  },
  {
    type: 'parallel',
    label: '并行',
    group: 'route',
    nodeType: 'R',
    routerType: 'H',
    color: '#16a34a',
  },
  {
    type: 'instance',
    label: '多实例',
    group: 'route',
    nodeType: 'R',
    routerType: 'G',
    color: '#ca8a04',
  },
  {
    type: 'converge',
    label: '汇聚',
    group: 'route',
    nodeType: 'R',
    routerType: 'E',
    color: '#9333ea',
  },
  {
    type: 'youli',
    label: '游离',
    group: 'route',
    nodeType: 'R',
    routerType: 'R',
    color: '#64748b',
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
