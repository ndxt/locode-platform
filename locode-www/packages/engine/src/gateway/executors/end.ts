// ---------------------------------------------------------------------------
// Gateway Runtime — End Executor
// ---------------------------------------------------------------------------

import type { GatewayDocNode, GatewayExecutionContext } from '../types';

/**
 * Resolves the return value from an End node.
 *
 * - resultType: 'data' (default) → return data
 * - resultType: 'status' → return a status-only response
 * - resultType: 'error' → return an error response
 *
 * - resultDataName: if set, return `ctx.variables[resultDataName]`
 * - resultDataName: if empty, return all variables
 */
export function executeEnd(
  node: GatewayDocNode,
  ctx: GatewayExecutionContext,
): { status: number; data: unknown } {
  const resultType = (node.config.resultType as string) || 'data';
  const resultDataName = (node.config.resultDataName as string) || '';

  switch (resultType) {
    case 'data': {
      const data = resultDataName
        ? ctx.variables[resultDataName]
        : ctx.variables;
      return { status: 200, data: data ?? null };
    }
    case 'status':
      return { status: 200, data: { success: true } };
    case 'error':
      return {
        status: 500,
        data: {
          error: resultDataName
            ? ctx.variables[resultDataName]
            : 'Unknown error',
        },
      };
    default:
      return { status: 200, data: ctx.variables };
  }
}
