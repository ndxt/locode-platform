import { gatewayText } from './i18n';
// ---------------------------------------------------------------------------
// Gateway Runtime Types — thin adapter over unified ComponentContract
// ---------------------------------------------------------------------------

import type {
  ComponentContract,
  ContextValueSchema,
  ContractPort,
  GatewayNodeContract,
  PortDataType,
} from '@shenbi/schema';
import { gatewayContractByKind, PORT_TYPE_COLORS } from '@shenbi/schema';
import { Position, type Edge, type Node } from '@xyflow/react';

// Re-export shared types and constants so existing consumers keep working
export { PORT_TYPE_COLORS };
export type { ContractPort, PortDataType };

/** Gateway node kind enum — the runtime identifier used in React Flow */
export type GatewayNodeKind =
  // Endpoints
  | 'start'
  | 'end'
  | 'metadata'
  | 'sql-query'
  // Flow Control
  | 'branch'
  | 'loop-start'
  | 'loop-end'
  | 'loop-break'
  | 'loop-continue'
  // Database
  | 'query'
  | 'update'
  | 'sql-run'
  | 'sql-write'
  | 'commit'
  // Analysis
  | 'sql-analyze'
  | 'schema-inspect'
  | 'record-match'
  // Job orchestration
  | 'job-submit'
  | 'job-dependency'
  | 'job-run-query'
  | 'job-run-control'
  // HTTP / Module
  | 'http'
  | 'htmlParse'
  | 'call-module'
  // Data Processing
  | 'define-data'
  | 'data-definition'
  | 'map'
  | 'filter'
  | 'append'
  | 'desensitize'
  | 'assignment'
  | 'check'
  | 'stat'
  | 'inter-line'
  | 'cross-table'
  | 'sort'
  | 'sort-as-tree'
  | 'to-tree'
  | 'join'
  | 'union'
  | 'intersect'
  | 'minus'
  | 'compare'
  | 'script'
  | 'encrypt'
  | 'decipher'
  | 'signature'
  // ES / Redis
  | 'es-query'
  | 'es-write'
  | 'redis-read'
  | 'redis-write'
  // File
  | 'excel-in'
  | 'excel-out'
  | 'zip'
  | 'report'
  | 'mark-shade'
  | 'qr-code'
  | 'file-load'
  | 'file-save'
  | 'file-delete'
  | 'file-auth'
  | 'chart-image'
  | 'to-pdf'
  | 'ftp-upload'
  | 'ftp-download'
  | 'file-check'
  | 'file-merge'
  | 'csv-read'
  | 'csv-write'
  | 'obj-read'
  | 'obj-write'
  | 'sqlite-out'
  | 'sqlite-in'
  // Workflow
  | 'create-flow'
  | 'submit-flow'
  | 'task-list'
  | 'task-manager'
  | 'flow-runtime'
  | 'flow-status'
  | 'flow-dispatch'
  | 'flow-script'
  | 'flow-query'
  | 'flow-stats'
  | 'view-flow'
  // System
  | 'unit-filter'
  | 'user-filter'
  | 'user-manager'
  | 'unit-manager'
  | 'user-role-m'
  | 'user-unit-m'
  | 'user-role-q'
  | 'user-unit-q'
  | 'dictionary'
  | 'notice'
  | 'log-write'
  | 'log-query'
  | 'serial-number'
  | 'session-data'
  | 'work-calendar';

export type GatewayTaskType = 'G' | 'P' | 'U' | 'D' | 'T' | 'M' | 'S';

export interface GatewayBranchCondition {
  id: string;
  name: string;
  expression: string;
  order: number;
}

export interface GatewayDocumentMeta {
  /** 接口权限分组；为空时由后端使用应用通用模块。 */
  moduleId?: string;
  taskType: GatewayTaskType;
  routeUrl: string;
  taskCron?: string | undefined;
  requestBodyType?: string | undefined;
  optDesc?: string | undefined;
  exitWhenError?: boolean | undefined;
  logLevel?: number | undefined;
  apiTag?: string | undefined;
  fakeData?: string | undefined;
  // 数据中台作业配置（taskType='T' 时编辑，buildGatewayExtProps 组装为 extProps.job，后端 JobConfig 读取）
  jobUpstreamDeps?: string | undefined;
  jobBusinessDateExpr?: string | undefined;
  jobRetryCount?: string | undefined;
  jobRetryIntervalSeconds?: string | undefined;
  jobTimeoutSeconds?: string | undefined;
  jobAlertTargets?: string | undefined;
}

/** Runtime data stored on each React Flow node */
export interface GatewayNodeData extends Record<string, unknown> {
  kind: GatewayNodeKind;
  label: string;
  config: Record<string, unknown>;
}

/** Typed React Flow node */
export type GatewayNode = Node<GatewayNodeData>;

export const DEFAULT_GATEWAY_NODE_WIDTH = 200;
export const DEFAULT_GATEWAY_NODE_HEIGHT = 60;
export const DEFAULT_GATEWAY_HANDLE_SIZE = 16;
export const GATEWAY_DEFAULT_LOG_LEVEL = 1;
export const DEFAULT_GATEWAY_DOCUMENT_META: GatewayDocumentMeta = {
  taskType: 'G',
  routeUrl: '/',
  requestBodyType: 'obj',
  exitWhenError: false,
  logLevel: GATEWAY_DEFAULT_LOG_LEVEL,
};

export type GatewayLayoutDirection = 'horizontal' | 'vertical';

type GatewayNodeHandle = NonNullable<GatewayNode['handles']>[number];

function resolveGatewayHandleOffset(index: number, count: number, axisSize: number) {
  const center = count === 1 ? axisSize / 2 : (axisSize * (index + 1)) / (count + 1);

  return Math.max(0, center - DEFAULT_GATEWAY_HANDLE_SIZE / 2);
}

export function buildGatewayNodeHandles(
  kind: GatewayNodeKind,
  config?: Record<string, unknown>,
  nodeWidth = DEFAULT_GATEWAY_NODE_WIDTH,
  nodeHeight = DEFAULT_GATEWAY_NODE_HEIGHT,
  layoutDirection: GatewayLayoutDirection = 'horizontal',
): GatewayNodeHandle[] {
  const contract = getNodeContract(kind);
  const inputs = getNodeInputs(kind, config, contract);
  const outputs = getNodeOutputs(kind, config, contract);

  if (layoutDirection === 'vertical') {
    return [
      ...inputs.map((port, index) => ({
        id: port.id,
        type: 'target' as const,
        position: Position.Top,
        x: resolveGatewayHandleOffset(index, inputs.length, nodeWidth),
        y: 0,
        width: DEFAULT_GATEWAY_HANDLE_SIZE,
        height: DEFAULT_GATEWAY_HANDLE_SIZE,
      })),
      ...outputs.map((port, index) => ({
        id: port.id,
        type: 'source' as const,
        position: Position.Bottom,
        x: resolveGatewayHandleOffset(index, outputs.length, nodeWidth),
        y: Math.max(0, nodeHeight - DEFAULT_GATEWAY_HANDLE_SIZE),
        width: DEFAULT_GATEWAY_HANDLE_SIZE,
        height: DEFAULT_GATEWAY_HANDLE_SIZE,
      })),
    ];
  }

  return [
    ...inputs.map((port, index) => ({
      id: port.id,
      type: 'target' as const,
      position: Position.Left,
      x: 0,
      y: resolveGatewayHandleOffset(index, inputs.length, nodeHeight),
      width: DEFAULT_GATEWAY_HANDLE_SIZE,
      height: DEFAULT_GATEWAY_HANDLE_SIZE,
    })),
    ...outputs.map((port, index) => ({
      id: port.id,
      type: 'source' as const,
      position: Position.Right,
      x: Math.max(0, nodeWidth - DEFAULT_GATEWAY_HANDLE_SIZE),
      y: resolveGatewayHandleOffset(index, outputs.length, nodeHeight),
      width: DEFAULT_GATEWAY_HANDLE_SIZE,
      height: DEFAULT_GATEWAY_HANDLE_SIZE,
    })),
  ];
}

export function withGatewayNodeRuntime<T extends GatewayNode>(
  node: T,
  layoutDirection: GatewayLayoutDirection = 'horizontal',
): T {
  const width = node.width ?? node.measured?.width ?? DEFAULT_GATEWAY_NODE_WIDTH;
  const resolvedHeight = node.measured?.height ?? node.height;

  return {
    ...node,
    width,
    initialWidth: node.initialWidth ?? width,
    ...(node.height !== undefined ? { height: node.height } : {}),
    initialHeight: node.initialHeight ?? resolvedHeight ?? DEFAULT_GATEWAY_NODE_HEIGHT,
    measured: {
      ...(node.measured ?? {}),
      width,
      ...(resolvedHeight !== undefined ? { height: resolvedHeight } : {}),
    },
    handles: buildGatewayNodeHandles(
      node.data.kind,
      node.data.config,
      width,
      resolvedHeight ?? DEFAULT_GATEWAY_NODE_HEIGHT,
      layoutDirection,
    ),
  };
}

export function withGatewayNodeDimensions<T extends GatewayNode>(node: T): T {
  return withGatewayNodeRuntime(node);
}

/** Typed React Flow edge */
export type GatewayEdge = Edge<{
  sourcePortType?: PortDataType;
  displayClassName?: string;
}>;

export interface GatewayDocumentContextSchema {
  params?: Record<string, ContextValueSchema> | undefined;
  response?: ContextValueSchema | undefined;
}

/** Document schema for .api.json files */
export interface GatewayDocumentSchema {
  id: string;
  name: string;
  type: 'api-gateway';
  nodes: Array<{
    id: string;
    kind: GatewayNodeKind;
    label: string;
    position: { x: number; y: number };
    config: Record<string, unknown>;
  }>;
  edges: Array<{
    id: string;
    source: string;
    sourceHandle: string;
    target: string;
    targetHandle: string;
  }>;
  params?: Record<string, unknown> | undefined;
  /** Published API contracts and extension metadata; separate from debug parameter defaults. */
  extProps?: Record<string, unknown> | undefined;
  contextSchema?: GatewayDocumentContextSchema | undefined;
  meta?: GatewayDocumentMeta | undefined;
  viewport?: { x: number; y: number; zoom: number } | undefined;
  tests?: Array<Record<string, unknown>> | undefined;
}

// ---------------------------------------------------------------------------
// Contract helpers — thin wrappers over unified contract data
// ---------------------------------------------------------------------------

/**
 * Get the unified contract for a gateway node kind.
 * This replaces the old `NODE_CONTRACTS[kind]` pattern.
 */
export function getNodeContract(kind: GatewayNodeKind): GatewayNodeContract {
  const contract = NODE_CONTRACTS[kind];
  if (!contract) {
    throw new Error(gatewayText('errors.unknownNodeKind', { kind }));
  }
  return contract;
}

/** Convenience: get input ports from a contract */
export function getContractInputs(contract: ComponentContract): ContractPort[] {
  return contract.ports?.inputs ?? [];
}

/** Convenience: get output ports from a contract */
export function getContractOutputs(contract: ComponentContract): ContractPort[] {
  return contract.ports?.outputs ?? [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readBranchConditionOrder(condition: Record<string, unknown>, fallback: number): number {
  if (typeof condition.order === 'number' && Number.isFinite(condition.order)) {
    return condition.order;
  }
  if (typeof condition.stepOrder === 'number' && Number.isFinite(condition.stepOrder)) {
    return condition.stepOrder;
  }
  if (typeof condition.stepOrder === 'string' && condition.stepOrder.trim()) {
    const parsed = Number(condition.stepOrder);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function normalizeBranchConditions(config?: Record<string, unknown>): GatewayBranchCondition[] {
  const rawConditions = Array.isArray(config?.conditions) ? config.conditions : [];
  const conditions = rawConditions
    .map((condition, index) => {
      if (!isRecord(condition)) {
        return null;
      }
      const id =
        typeof condition.id === 'string' && condition.id.trim()
          ? condition.id.trim()
          : `condition-${index + 1}`;
      return {
        id,
        name:
          typeof condition.name === 'string' && condition.name.trim()
            ? condition.name.trim()
            : `条件 ${index + 1}`,
        expression: typeof condition.expression === 'string' ? condition.expression : '',
        order: readBranchConditionOrder(condition, index + 1),
      } satisfies GatewayBranchCondition;
    })
    .filter((condition): condition is GatewayBranchCondition => Boolean(condition))
    .sort((left, right) => left.order - right.order);

  if (conditions.length > 0) {
    return conditions;
  }

  return [
    { id: 'true', name: '是', expression: '', order: 1 },
    { id: 'false', name: '否', expression: '', order: 2 },
  ];
}

export function getNodeInputs(
  kind: GatewayNodeKind,
  config?: Record<string, unknown>,
  contract = getNodeContract(kind),
): ContractPort[] {
  void config;
  return getContractInputs(contract);
}

export function getNodeOutputs(
  kind: GatewayNodeKind,
  config?: Record<string, unknown>,
  contract = getNodeContract(kind),
): ContractPort[] {
  if (kind === 'branch') {
    const dynamicOutputs = normalizeBranchConditions(config).map((condition) => ({
      id: condition.id,
      label: condition.name,
      dataType: 'any' as const,
    }));

    const includeElse = config?.elseBranch !== false;
    return includeElse
      ? [...dynamicOutputs, { id: 'else', label: '否则', dataType: 'any' as const }]
      : dynamicOutputs;
  }

  return getContractOutputs(contract);
}

export function getGatewayDefaultMeta(
  overrides?: Partial<GatewayDocumentMeta>,
): GatewayDocumentMeta {
  return {
    ...DEFAULT_GATEWAY_DOCUMENT_META,
    ...overrides,
  };
}

export function getBranchConditions(config?: Record<string, unknown>): GatewayBranchCondition[] {
  return normalizeBranchConditions(config);
}

/**
 * Backward-compatible NODE_CONTRACTS-like lookup object.
 * Uses the unified contracts under the hood.
 */
export const NODE_CONTRACTS: Record<GatewayNodeKind, GatewayNodeContract> = {
  ...(gatewayContractByKind as Record<
    Exclude<GatewayNodeKind, 'data-definition'>,
    GatewayNodeContract
  >),
  metadata: {
    componentType: 'Gateway.Metadata',
    nodeType: 'metadata',
    kind: 'metadata',
    displayNameKey: '元数据',
    category: 'gateway-endpoints',
    icon: 'Database',
    color: '#64748b',
    description: 'API 元数据节点',
    version: '1.0.0',
    props: [],
    ports: {
      inputs: [],
      outputs: [{ id: 'metadata', label: '元数据', dataType: 'object' }],
    },
  },
  'data-definition': {
    ...(gatewayContractByKind as Record<string, GatewayNodeContract>)['define-data'],
    kind: 'data-definition',
  } as GatewayNodeContract,
};

/** Node kinds that users can drag from the palette (start remains implicit) */
const HIDDEN_PALETTE_NODE_KINDS = new Set<GatewayNodeKind>([
  'start',
  'data-definition',
  'metadata',
]);

export const DRAGGABLE_NODE_KINDS: GatewayNodeKind[] = (
  Object.keys(gatewayContractByKind) as GatewayNodeKind[]
).filter((kind) => !HIDDEN_PALETTE_NODE_KINDS.has(kind));
