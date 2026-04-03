// ---------------------------------------------------------------------------
// Gateway Runtime — Core Execution Engine
// ---------------------------------------------------------------------------
//
// Usage:
//   const runtime = createGatewayRuntime(document);
//   const result = runtime.execute(request);
//
// ---------------------------------------------------------------------------

import type {
  GatewayDocument,
  GatewayDocNode,
  GatewayExecutionContext,
  GatewayExecutionResult,
  GatewayRequest,
} from './types';
import { topologicalSort } from './topology';
import { executeDataDefinition } from './executors/data-definition';
import { executeScript } from './executors/script';
import { executeEnd } from './executors/end';

// ---------------------------------------------------------------------------
// Runtime factory
// ---------------------------------------------------------------------------

function takeSnapshot(variables: Record<string, unknown>): Record<string, unknown> {
  try {
    return JSON.parse(JSON.stringify(variables));
  } catch {
    return { ...variables };
  }
}

export interface GatewayRuntime {
  /** The HTTP method this gateway expects (from Start node config) */
  readonly httpMethod: string;
  /** The API path this gateway handles (from Start node config) */
  readonly path: string;
  /** Execute the gateway flow with the given request */
  execute: (request: GatewayRequest, stopAtNodeId?: string) => GatewayExecutionResult;
  /** Get the execution order (node IDs) for debugging */
  readonly executionOrder: string[];
}

/**
 * Create a gateway runtime from a GatewayDocument.
 * Pre-computes topology so `execute()` is fast.
 */
export function createGatewayRuntime(document: GatewayDocument): GatewayRuntime {
  const { nodes, edges } = document;

  // Build node lookup
  const nodeMap = new Map<string, GatewayDocNode>();
  for (const node of nodes) {
    nodeMap.set(node.id, node);
  }

  // Find start and end nodes
  const startNode = nodes.find((n) => n.kind === 'start');
  const endNode = nodes.find((n) => n.kind === 'end');

  if (!startNode) {
    throw new Error('Gateway document is missing a Start node.');
  }
  if (!endNode) {
    throw new Error('Gateway document is missing an End node.');
  }

  // Read HTTP config from start node
  const httpMethod = ((startNode.config.httpMethod as string) || 'GET').toUpperCase();
  const path = (startNode.config.path as string) || '/';

  // Pre-compute execution order
  const sortedIds = topologicalSort(nodes, edges);

  return {
    httpMethod,
    path,
    executionOrder: sortedIds,

    execute(request: GatewayRequest, stopAtNodeId?: string): GatewayExecutionResult {
      const t0 = Date.now();

      // If stopAtNodeId is provided, pre-calculate the ancestor path using reverse BFS
      // so we only execute nodes that are required.
      const allowedNodes = new Set<string>();
      if (stopAtNodeId) {
        const queue = [stopAtNodeId];
        while (queue.length > 0) {
          const curr = queue.shift()!;
          if (!allowedNodes.has(curr)) {
            allowedNodes.add(curr);
            for (const edge of edges) {
              if (edge.target === curr && edge.source) {
                queue.push(edge.source);
              }
            }
          }
        }
      }

      // Initialize execution context
      const ctx: GatewayExecutionContext = {
        request,
        variables: {},
        logs: [],
      };

      let status = 200;
      let data: unknown = null;
      let error: string | undefined;

      try {
        for (const nodeId of sortedIds) {
          if (stopAtNodeId && !allowedNodes.has(nodeId)) {
            continue; // Skip nodes that are not upstream of the target
          }

          const node = nodeMap.get(nodeId);
          if (!node) continue;

          const nodeT0 = Date.now();

          switch (node.kind) {
            case 'start':
              // Start node: seed ctx.variables with request data
              ctx.variables['request'] = request;
              ctx.variables['query'] = request.query;
              ctx.variables['body'] = request.body;
              ctx.variables['params'] = request.params;
              ctx.logs.push({
                nodeId: node.id,
                nodeLabel: node.label,
                kind: 'start',
                message: `${httpMethod} ${path} — 接收请求`,
                duration: Date.now() - nodeT0,
                timestamp: nodeT0,
                snapshot: takeSnapshot(ctx.variables),
              });
              break;

            case 'data-definition':
              executeDataDefinition(node, ctx);
              ctx.logs.push({
                nodeId: node.id,
                nodeLabel: node.label,
                kind: 'data-definition',
                message: `定义数据集: ${node.config.variableName ?? 'data1'}`,
                duration: Date.now() - nodeT0,
                timestamp: nodeT0,
                snapshot: takeSnapshot(ctx.variables),
              });
              break;

            case 'script':
              executeScript(node, ctx);
              ctx.logs.push({
                nodeId: node.id,
                nodeLabel: node.label,
                kind: 'script',
                message: `执行脚本 → ${node.config.variableName ?? 'result1'}`,
                duration: Date.now() - nodeT0,
                timestamp: nodeT0,
                snapshot: takeSnapshot(ctx.variables),
              });
              break;

            case 'end': {
              const result = executeEnd(node, ctx);
              status = result.status;
              data = result.data;
              ctx.logs.push({
                nodeId: node.id,
                nodeLabel: node.label,
                kind: 'end',
                message: `返回结果 (${node.config.resultType ?? 'data'})`,
                duration: Date.now() - nodeT0,
                timestamp: nodeT0,
                snapshot: takeSnapshot(ctx.variables),
              });
              break;
            }

            default:
              // Unknown node kind — skip with a warning log
              ctx.logs.push({
                nodeId: node.id,
                nodeLabel: node.label,
                kind: node.kind,
                message: `⚠ 未知节点类型: ${node.kind}，已跳过`,
                duration: 0,
                timestamp: nodeT0,
                snapshot: takeSnapshot(ctx.variables),
              });
              break;
          }

          if (stopAtNodeId && nodeId === stopAtNodeId) {
            // Reached our explicit stop node, end execution loop here
            data = ctx.variables; // Give the context var dump as the result data when debugging up to a specific step
            break;
          }
        }
      } catch (err: unknown) {
        status = 500;
        error = err instanceof Error ? err.message : String(err);
        data = { error };
      }

      return {
        status,
        data,
        logs: ctx.logs,
        duration: Date.now() - t0,
        ...(error !== undefined ? { error } : {}),
      };
    },
  };
}
