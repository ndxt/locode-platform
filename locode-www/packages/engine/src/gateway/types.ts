import type { GatewayEdgeType } from '@shenbi/schema';
import type { RuntimeAccessScope } from '../runtime/access-error';

// ---------------------------------------------------------------------------
// Gateway Runtime — Type Definitions
// ---------------------------------------------------------------------------

/** Serialized node from GatewayDocumentSchema */
export interface GatewayDocNode {
  id: string;
  kind: string;
  label: string;
  position: { x: number; y: number };
  config: Record<string, unknown>;
}

/** Serialized edge from GatewayDocumentSchema */
export interface GatewayDocEdge {
  id: string;
  edgeType?: GatewayEdgeType;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
}

/** Serialized gateway document */
export interface GatewayDocument {
  id: string;
  name: string;
  type: 'api-gateway';
  nodes: GatewayDocNode[];
  edges: GatewayDocEdge[];
}

/** Incoming HTTP request context */
export interface GatewayRequest {
  /** Client-only permission feedback intent; never sent as an API parameter or HTTP header. */
  accessScope?: RuntimeAccessScope | undefined;
  /** Explicit operations (for example downloads) cannot be promoted to learned page queries. */
  accessScopeExplicit?: boolean | undefined;
  method: string;
  path: string;
  query: Record<string, string>;
  params: Record<string, string>;
  bodyMode?: 'json' | 'formData';
  body: unknown;
  formData?: Record<string, unknown>;
  headers: Record<string, string>;
}

/** Execution log entry */
export interface GatewayLogEntry {
  nodeId: string;
  nodeLabel: string;
  kind: string;
  message: string;
  duration: number;
  timestamp: number;
  snapshot?: Record<string, unknown>;
}

/** Mutable execution context passed between node executors */
export interface GatewayExecutionContext {
  /** The incoming request */
  request: GatewayRequest;

  /** Named data sets produced by DataDefinition and Script nodes */
  variables: Record<string, unknown>;

  /** Execution log (for debugging / preview) */
  logs: GatewayLogEntry[];
}

/** Result of a full gateway execution */
export interface GatewayExecutionResult {
  /** HTTP status code */
  status: number;

  /** Response payload */
  data: unknown;

  /** Execution logs for debugging */
  logs: GatewayLogEntry[];

  /** Total execution time in ms */
  duration: number;

  /** Error message if execution failed */
  error?: string;
}

/** Node executor function signature */
export type NodeExecutor = (node: GatewayDocNode, ctx: GatewayExecutionContext) => unknown;
