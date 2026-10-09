import { runtimeComponentText } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { useMemo, type CSSProperties } from 'react';
import Empty from 'antd/es/empty';
import Tag from 'antd/es/tag';
import Typography from 'antd/es/typography';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

export type WorkflowInstanceNodeState =
  | 'ready'
  | 'waiting'
  | 'complete'
  | 'suspend'
  | 'skipped'
  | 'unknown';

export interface WorkflowInstanceGraphProps {
  data?: unknown;
  height?: number;
  fitView?: boolean;
  showMinimap?: boolean;
  showLegend?: boolean;
  emptyText?: string;
  className?: string;
  style?: CSSProperties;
}

export interface NormalizedWorkflowInstanceNode {
  id: string;
  type: string;
  label: string;
  nodeCode?: string;
  x: number;
  y: number;
  state: WorkflowInstanceNodeState;
  rawState?: string;
  instanceCount: number;
  operatorNames: string[];
}

export interface NormalizedWorkflowInstanceEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  executed: boolean;
}

export interface NormalizedWorkflowInstanceGraph {
  name: string;
  direction: 'horizontal' | 'vertical';
  nodes: NormalizedWorkflowInstanceNode[];
  edges: NormalizedWorkflowInstanceEdge[];
  error?: string;
}

interface WorkflowInstanceNodeData extends Record<string, unknown> {
  label: string;
  type: string;
  state: WorkflowInstanceNodeState;
  rawState?: string;
  nodeCode?: string;
  instanceCount: number;
  operatorNames: string[];
  direction: 'horizontal' | 'vertical';
}

type WorkflowCanvasNode = Node<WorkflowInstanceNodeData, 'workflowInstanceNode'>;

const NODE_STATE_BY_BACKEND: Record<string, WorkflowInstanceNodeState> = {
  ready: 'ready',
  pending: 'ready',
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
  '0': 'ready',
  '1': 'complete',
  '-1': 'skipped',
};

const STATE_PRIORITY: Record<WorkflowInstanceNodeState, number> = {
  unknown: 0,
  ready: 1,
  skipped: 2,
  complete: 3,
  suspend: 4,
  waiting: 5,
};

const STATE_VIEW: Record<
  WorkflowInstanceNodeState,
  { label: string; color: string; border: string; background: string; tagColor?: string }
> = {
  ready: {
    get label() {
      return runtimeComponentText('notStarted');
    },
    color: '#667085',
    border: '#d0d5dd',
    background: '#ffffff',
  },
  waiting: {
    get label() {
      return runtimeComponentText('inProgress');
    },
    color: '#175cd3',
    border: '#84adff',
    background: '#eff4ff',
    tagColor: 'processing',
  },
  complete: {
    get label() {
      return runtimeComponentText('completed');
    },
    color: '#027a48',
    border: '#6ce9a6',
    background: '#ecfdf3',
    tagColor: 'success',
  },
  suspend: {
    get label() {
      return runtimeComponentText('pausedReturned');
    },
    color: '#b54708',
    border: '#fec84b',
    background: '#fffaeb',
    tagColor: 'warning',
  },
  skipped: {
    get label() {
      return runtimeComponentText('skipped');
    },
    color: '#667085',
    border: '#d0d5dd',
    background: '#f9fafb',
  },
  unknown: {
    get label() {
      return runtimeComponentText('unknownStatus');
    },
    color: '#667085',
    border: '#d0d5dd',
    background: '#f9fafb',
  },
};

const RAW_STATE_LABELS: Record<string, string> = {
  get N() {
    return runtimeComponentText('inProgress');
  },
  get B() {
    return runtimeComponentText('returned');
  },
  get C() {
    return runtimeComponentText('completed');
  },
  get F() {
    return runtimeComponentText('terminated');
  },
  get P() {
    return runtimeComponentText('paused');
  },
  get W() {
    return runtimeComponentText('waitingForASubflow');
  },
  get S() {
    return runtimeComponentText('waitingForPreviousNodes');
  },
  get T() {
    return runtimeComponentText('waitingForAMessage');
  },
  get '0'() {
    return runtimeComponentText('notStarted');
  },
  get '1'() {
    return runtimeComponentText('completed');
  },
  get '-1'() {
    return runtimeComponentText('skipped');
  },
};

const DEFAULT_NODE_LABELS: Record<string, string> = {
  get start() {
    return runtimeComponentText('start');
  },
  get commonly() {
    return runtimeComponentText('approval');
  },
  get auto() {
    return runtimeComponentText('automaticProcessing');
  },
  get child() {
    return runtimeComponentText('subflow');
  },
  get synchro() {
    return runtimeComponentText('synchronization');
  },
  get end() {
    return runtimeComponentText('end');
  },
  get branch() {
    return runtimeComponentText('conditionalBranch');
  },
  get parallel() {
    return runtimeComponentText('parallelBranch');
  },
  get instance() {
    return runtimeComponentText('multipleInstances');
  },
  get converge() {
    return runtimeComponentText('merge');
  },
  get youli() {
    return runtimeComponentText('detached');
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseJsonValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function readString(record: Record<string, unknown> | undefined, keys: string[]) {
  if (!record) return undefined;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return undefined;
}

function readNumber(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    const numberValue = typeof value === 'number' ? value : Number(value);
    if (Number.isFinite(numberValue)) return numberValue;
  }
  return undefined;
}

function normalizeNodeState(value: unknown): WorkflowInstanceNodeState {
  if (typeof value !== 'string' && typeof value !== 'number') return 'ready';
  const raw = String(value).trim();
  return NODE_STATE_BY_BACKEND[raw] ?? NODE_STATE_BY_BACKEND[raw.toLowerCase()] ?? 'unknown';
}

function unwrapGatewayData(value: unknown): Record<string, unknown> | undefined {
  let current = parseJsonValue(value);
  for (let index = 0; index < 3; index += 1) {
    if (!isRecord(current)) return undefined;
    if ('flow' in current || 'nodes' in current) return current;
    const nested = parseJsonValue(current.data);
    if (!isRecord(nested)) return current;
    current = nested;
  }
  return isRecord(current) ? current : undefined;
}

function runtimeNodeId(record: Record<string, unknown>) {
  return readString(record, ['nodeId', 'NODE_ID', 'node_id', 'id']);
}

function runtimeNodeState(record: Record<string, unknown>) {
  return readString(record, ['nodeState', 'NODE_STATE', 'node_state', 'state', 'inststate']);
}

function runtimeOperatorNames(record: Record<string, unknown>): string[] {
  const names = new Set<string>();
  const directName = readString(record, [
    'userName',
    'USER_NAME',
    'user_name',
    'lastUpdateUserName',
    'LAST_UPDATE_USER_NAME',
    'updateuser',
  ]);
  if (directName) names.add(directName);
  const tasks = Array.isArray(record.userTasks) ? record.userTasks : [];
  for (const task of tasks) {
    if (!isRecord(task)) continue;
    const name = readString(task, ['userName', 'USER_NAME', 'user_name', 'username']);
    if (name) names.add(name);
  }
  return [...names];
}

function runtimeInstanceCount(records: Record<string, unknown>[]) {
  const instanceIds = new Set<string>();
  let reportedCount = 0;
  for (const record of records) {
    const instanceId = readString(record, ['nodeInstId', 'NODE_INST_ID', 'node_inst_id']);
    if (instanceId) instanceIds.add(instanceId);
    // Native viewFlowInst entries summarize executions without carrying an instance ID.
    // Other ID-less rows are status snapshots, not additional executions.
    const count = record.instcount;
    if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0) {
      reportedCount = Math.max(reportedCount, count);
    }
  }
  return Math.max(instanceIds.size, reportedCount);
}

function chooseRuntimeRecord(records: Record<string, unknown>[]) {
  return records.reduce<Record<string, unknown> | undefined>((selected, record) => {
    if (!selected) return record;
    const selectedPriority = STATE_PRIORITY[normalizeNodeState(runtimeNodeState(selected))];
    const nextPriority = STATE_PRIORITY[normalizeNodeState(runtimeNodeState(record))];
    return nextPriority > selectedPriority ? record : selected;
  }, undefined);
}

function fallbackPosition(index: number, direction: 'horizontal' | 'vertical') {
  if (direction === 'horizontal') {
    return { x: 40 + (index % 4) * 240, y: 50 + Math.floor(index / 4) * 150 };
  }
  return { x: 50 + (index % 3) * 240, y: 40 + Math.floor(index / 3) * 150 };
}

export function normalizeWorkflowInstanceGraphData(data: unknown): NormalizedWorkflowInstanceGraph {
  const envelope = unwrapGatewayData(data);
  if (!envelope) {
    return {
      name: runtimeComponentText('workflowInstance'),
      direction: 'vertical',
      nodes: [],
      edges: [],
      ...(data == null
        ? {}
        : { error: runtimeComponentText('theWorkflowGraphDataFormatIsInvalid') }),
    };
  }

  const flowValue = parseJsonValue(envelope.flow ?? envelope.flowJsonDesc);
  const flow = isRecord(flowValue) ? flowValue : undefined;
  if (!flow) {
    return {
      name: runtimeComponentText('workflowInstance'),
      direction: 'vertical',
      nodes: [],
      edges: [],
      error: runtimeComponentText('noWorkflowDefinitionDataFound'),
    };
  }

  const attrs = isRecord(flow.attrs) ? flow.attrs : undefined;
  const direction =
    attrs?.layoutDirection === 'horizontal' || attrs?.stageLayoutDirection === 'horizontal'
      ? 'horizontal'
      : 'vertical';
  const runtimeNodes = Array.isArray(envelope.nodes) ? envelope.nodes.filter(isRecord) : [];
  const runtimeByNodeId = new Map<string, Record<string, unknown>[]>();
  for (const record of runtimeNodes) {
    const nodeId = runtimeNodeId(record);
    if (!nodeId) continue;
    const group = runtimeByNodeId.get(nodeId) ?? [];
    group.push(record);
    runtimeByNodeId.set(nodeId, group);
  }

  const rawNodes = Array.isArray(flow.nodes) ? flow.nodes.filter(isRecord) : [];
  const nodes = rawNodes.flatMap<NormalizedWorkflowInstanceNode>((rawNode, index) => {
    const id = readString(rawNode, ['id', 'nodeId', 'node_id']);
    if (!id) return [];
    const properties = isRecord(rawNode.properties) ? rawNode.properties : undefined;
    const runtimeRecords = runtimeByNodeId.get(id) ?? [];
    const runtimeRecord = chooseRuntimeRecord(runtimeRecords);
    const rawState = runtimeRecord ? runtimeNodeState(runtimeRecord) : undefined;
    const state = normalizeNodeState(rawState);
    const type =
      readString(rawNode, ['type', 'nodeType', 'node_type']) ??
      readString(properties, ['nodeType', 'node_type']) ??
      'commonly';
    const position = fallbackPosition(index, direction);
    const operatorNames = new Set<string>();
    runtimeRecords.flatMap(runtimeOperatorNames).forEach((name) => operatorNames.add(name));
    const nodeCode = readString(properties, ['nodeCode', 'code']);
    const normalizedNode: NormalizedWorkflowInstanceNode = {
      id,
      type,
      label:
        readString(runtimeRecord, ['nodeName', 'NODE_NAME', 'node_name', 'nodename']) ??
        readString(properties, ['nodeName', 'label', 'name']) ??
        readString(rawNode, ['label', 'name']) ??
        DEFAULT_NODE_LABELS[type] ??
        type,
      ...(nodeCode ? { nodeCode } : {}),
      x:
        readNumber(rawNode, ['x']) ??
        (isRecord(rawNode.position) ? readNumber(rawNode.position, ['x']) : undefined) ??
        position.x,
      y:
        readNumber(rawNode, ['y']) ??
        (isRecord(rawNode.position) ? readNumber(rawNode.position, ['y']) : undefined) ??
        position.y,
      state,
      ...(rawState ? { rawState } : {}),
      instanceCount: runtimeInstanceCount(runtimeRecords),
      operatorNames: [...operatorNames],
    };
    return [normalizedNode];
  });

  const stateByNodeId = new Map(nodes.map((node) => [node.id, node.state]));
  const viewFlowInst = isRecord(envelope.viewFlowInst) ? envelope.viewFlowInst : undefined;
  const steps = Array.isArray(viewFlowInst?.steps) ? viewFlowInst.steps.filter(isRecord) : [];
  const executedEdgeIds = new Set(
    steps
      .filter((step) => readString(step, ['inststate']) === '1')
      .map((step) => readString(step, ['id']))
      .filter((id): id is string => Boolean(id)),
  );
  const rawEdges = Array.isArray(flow.edges) ? flow.edges.filter(isRecord) : [];
  const edges = rawEdges.flatMap<NormalizedWorkflowInstanceEdge>((rawEdge, index) => {
    const properties = isRecord(rawEdge.properties) ? rawEdge.properties : undefined;
    const source = readString(rawEdge, ['startNodeId', 'sourceNodeId', 'source', 'from']);
    const target = readString(rawEdge, ['endNodeId', 'targetNodeId', 'target', 'to']);
    if (!source || !target || !stateByNodeId.has(source) || !stateByNodeId.has(target)) return [];
    const edgeId = readString(rawEdge, ['id', 'transId']);
    const label = readString(properties, ['transName', 'label', 'name']);
    const normalizedEdge: NormalizedWorkflowInstanceEdge = {
      id: edgeId ?? `edge-${index + 1}`,
      source,
      target,
      ...(label ? { label } : {}),
      executed: Boolean(edgeId && executedEdgeIds.has(edgeId)),
    };
    return [normalizedEdge];
  });

  return {
    name:
      readString(flow, ['name', 'flowName']) ??
      readString(attrs, ['flowName']) ??
      runtimeComponentText('workflowInstance'),
    direction,
    nodes,
    edges,
    ...(nodes.length === 0
      ? { error: runtimeComponentText('theWorkflowDefinitionHasNoDisplayableNodes') }
      : {}),
  };
}

function nodeStateLabel(state: WorkflowInstanceNodeState, rawState?: string) {
  return (rawState && RAW_STATE_LABELS[rawState]) || STATE_VIEW[state].label;
}

function WorkflowInstanceNodeView({ data }: NodeProps<WorkflowCanvasNode>) {
  useCurrentLocale();
  const stateView = STATE_VIEW[data.state];
  const isHorizontal = data.direction === 'horizontal';
  const targetPosition = isHorizontal ? Position.Left : Position.Top;
  const sourcePosition = isHorizontal ? Position.Right : Position.Bottom;
  return (
    <div
      aria-label={`${data.label}，${nodeStateLabel(data.state, data.rawState)}`}
      style={{
        position: 'relative',
        width: 180,
        minHeight: 76,
        padding: '10px 12px',
        borderRadius: 10,
        border: `1px solid ${stateView.border}`,
        borderLeft: `4px solid ${stateView.color}`,
        background: stateView.background,
        boxShadow:
          data.state === 'waiting'
            ? '0 6px 18px rgba(23, 92, 211, 0.16)'
            : '0 2px 8px rgba(16, 24, 40, 0.08)',
      }}
    >
      {data.type !== 'start' ? (
        <Handle type="target" position={targetPosition} style={{ background: stateView.color }} />
      ) : null}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <Typography.Text strong ellipsis={{ tooltip: data.label }} style={{ maxWidth: 112 }}>
            {data.label}
          </Typography.Text>
          {data.nodeCode ? (
            <Typography.Text
              type="secondary"
              style={{ display: 'block', fontSize: 11, marginTop: 2 }}
            >
              {data.nodeCode}
            </Typography.Text>
          ) : null}
        </div>
        <Tag
          {...(stateView.tagColor ? { color: stateView.tagColor } : {})}
          style={{ marginInlineEnd: 0, flexShrink: 0 }}
        >
          {nodeStateLabel(data.state, data.rawState)}
        </Tag>
      </div>
      {data.operatorNames.length > 0 ? (
        <Typography.Text
          type="secondary"
          ellipsis={{ tooltip: data.operatorNames.join('、') }}
          style={{ display: 'block', fontSize: 11, marginTop: 7, maxWidth: 150 }}
        >
          {runtimeComponentText('assignee')}
          {data.operatorNames.join('、')}
        </Typography.Text>
      ) : null}
      {data.instanceCount > 1 ? (
        <span
          title={runtimeComponentText('nodeExecutionCount', { value0: data.instanceCount })}
          style={{
            position: 'absolute',
            right: -8,
            bottom: -8,
            minWidth: 20,
            height: 20,
            padding: '0 5px',
            borderRadius: 10,
            color: '#ffffff',
            background: stateView.color,
            fontSize: 11,
            lineHeight: '20px',
            textAlign: 'center',
          }}
        >
          {data.instanceCount}
        </span>
      ) : null}
      {data.type !== 'end' ? (
        <Handle type="source" position={sourcePosition} style={{ background: stateView.color }} />
      ) : null}
    </div>
  );
}

const nodeTypes = { workflowInstanceNode: WorkflowInstanceNodeView };

function toCanvasNodes(graph: NormalizedWorkflowInstanceGraph): WorkflowCanvasNode[] {
  return graph.nodes.map((node) => ({
    id: node.id,
    type: 'workflowInstanceNode',
    position: { x: node.x, y: node.y },
    data: {
      label: node.label,
      type: node.type,
      state: node.state,
      ...(node.rawState ? { rawState: node.rawState } : {}),
      ...(node.nodeCode ? { nodeCode: node.nodeCode } : {}),
      instanceCount: node.instanceCount,
      operatorNames: node.operatorNames,
      direction: graph.direction,
    },
    draggable: false,
    selectable: true,
  }));
}

function toCanvasEdges(graph: NormalizedWorkflowInstanceGraph): Edge[] {
  return graph.edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    type: 'smoothstep',
    label: edge.label,
    animated: false,
    style: {
      stroke: edge.executed ? '#2e6cf6' : '#98a2b3',
      strokeWidth: edge.executed ? 2.4 : 1.6,
    },
    labelStyle: { fill: '#475467', fontSize: 12 },
    markerEnd: {
      type: MarkerType.ArrowClosed,
      color: edge.executed ? '#2e6cf6' : '#98a2b3',
    },
  }));
}

export function WorkflowInstanceGraph({
  data,
  height = 520,
  fitView = true,
  showMinimap = false,
  showLegend = true,
  emptyText = runtimeComponentText('noWorkflowGraphData'),
  className,
  style,
}: WorkflowInstanceGraphProps) {
  const locale = useCurrentLocale();
  const graph = useMemo(() => normalizeWorkflowInstanceGraphData(data), [data, locale]);
  const nodes = useMemo(() => toCanvasNodes(graph), [graph]);
  const edges = useMemo(() => toCanvasEdges(graph), [graph]);
  const safeHeight = Number.isFinite(height) ? Math.max(240, height) : 520;

  if (nodes.length === 0) {
    return (
      <div
        className={className}
        style={{
          height: safeHeight,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: '1px dashed #d0d5dd',
          borderRadius: 8,
          background: '#fafafa',
          ...style,
        }}
      >
        <Empty description={graph.error || emptyText} />
      </div>
    );
  }

  return (
    <div
      className={className}
      aria-label={runtimeComponentText('workflowGraphLabel', { value0: graph.name })}
      style={{
        height: safeHeight,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        border: '1px solid #eaecf0',
        borderRadius: 8,
        background: '#ffffff',
        ...style,
      }}
    >
      {showLegend ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            padding: '9px 12px',
            borderBottom: '1px solid #eaecf0',
            background: '#fcfcfd',
          }}
        >
          <Typography.Text strong style={{ marginRight: 4 }}>
            {graph.name}
          </Typography.Text>
          {(['waiting', 'complete', 'suspend', 'ready'] as const).map((state) => (
            <Tag
              key={state}
              {...(STATE_VIEW[state].tagColor ? { color: STATE_VIEW[state].tagColor } : {})}
              style={{ marginInlineEnd: 0 }}
            >
              {STATE_VIEW[state].label}
            </Tag>
          ))}
        </div>
      ) : null}
      <div style={{ flex: 1, minHeight: 0 }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView={fitView}
          fitViewOptions={{ padding: 0.24, minZoom: 0.35, maxZoom: 1.2 }}
          minZoom={0.2}
          maxZoom={1.8}
          nodesDraggable={false}
          nodesConnectable={false}
          edgesReconnectable={false}
          elementsSelectable
          deleteKeyCode={null}
          proOptions={{ hideAttribution: true }}
        >
          <Background color="#e4e7ec" gap={18} size={1} />
          <Controls showInteractive={false} />
          {showMinimap ? (
            <MiniMap
              pannable
              zoomable
              nodeColor={(node) =>
                STATE_VIEW[node.data.state as WorkflowInstanceNodeState]?.color ?? '#98a2b3'
              }
            />
          ) : null}
        </ReactFlow>
      </div>
    </div>
  );
}
