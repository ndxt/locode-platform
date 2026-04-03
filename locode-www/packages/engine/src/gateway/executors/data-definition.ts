// ---------------------------------------------------------------------------
// Gateway Runtime — DataDefinition Executor
// ---------------------------------------------------------------------------

import type { GatewayDocNode, GatewayExecutionContext } from '../types';

/**
 * Executes a DataDefinition node.
 * Reads `variableName` and `value` from config,
 * parses the value (if string) and stores it in ctx.variables.
 */
export function executeDataDefinition(
  node: GatewayDocNode,
  ctx: GatewayExecutionContext,
): void {
  const variableName = (node.config.variableName as string) || 'data1';
  const rawValue = node.config.value;

  let parsed: unknown;

  if (typeof rawValue === 'string') {
    try {
      parsed = JSON.parse(rawValue);
    } catch {
      // Not valid JSON — treat as plain string
      parsed = rawValue;
    }
  } else {
    // Already an object/array/number — use as-is
    parsed = rawValue ?? {};
  }

  ctx.variables[variableName] = parsed;
}
