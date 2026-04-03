// ---------------------------------------------------------------------------
// Gateway Runtime — Public API
// ---------------------------------------------------------------------------

export { createGatewayRuntime } from './gateway-runtime';
export type { GatewayRuntime } from './gateway-runtime';

export { topologicalSort } from './topology';

export type {
  GatewayDocument,
  GatewayDocNode,
  GatewayDocEdge,
  GatewayRequest,
  GatewayExecutionContext,
  GatewayExecutionResult,
  GatewayLogEntry,
  NodeExecutor,
} from './types';
