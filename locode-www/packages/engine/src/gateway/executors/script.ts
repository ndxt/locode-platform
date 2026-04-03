// ---------------------------------------------------------------------------
// Gateway Runtime — Script Executor
// ---------------------------------------------------------------------------

import type { GatewayDocNode, GatewayExecutionContext } from '../types';

/**
 * Executes a Script node.
 *
 * The user's code runs inside a `new Function(...)` sandbox where:
 * - Each upstream variable is injected as a named parameter
 *   (e.g. `userList`, `result1`)
 * - `request` is the incoming HTTP request object
 * - `ctx` is the full execution context
 *
 * The return value of the code is stored in `ctx.variables[variableName]`.
 */
export function executeScript(
  node: GatewayDocNode,
  ctx: GatewayExecutionContext,
): void {
  const variableName = (node.config.variableName as string) || 'result1';
  const code = (node.config.code as string) || 'return null;';

  // Spread upstream variables as named function arguments
  const varEntries = Object.entries(ctx.variables);
  const argNames = varEntries.map(([k]) => k);
  const argValues = varEntries.map(([, v]) => v);

  // Also inject request and ctx as special names
  argNames.push('request', 'ctx');
  argValues.push(ctx.request, ctx);

  // Also provide a simple console-like `log` function
  const logMessages: string[] = [];
  const logFn = (...args: unknown[]) => {
    logMessages.push(args.map(String).join(' '));
  };
  argNames.push('log');
  argValues.push(logFn);

  try {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const fn = new Function(...argNames, code);
    const result = fn(...argValues) as unknown;
    ctx.variables[variableName] = result;

    // Append any log messages from user code
    for (const msg of logMessages) {
      ctx.logs.push({
        nodeId: node.id,
        nodeLabel: node.label,
        kind: 'script',
        message: `[log] ${msg}`,
        duration: 0,
        timestamp: Date.now(),
      });
    }
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : String(error);
    ctx.logs.push({
      nodeId: node.id,
      nodeLabel: node.label,
      kind: 'script',
      message: `[error] ${errMsg}`,
      duration: 0,
      timestamp: Date.now(),
    });
    throw new Error(`Script node "${node.label}" failed: ${errMsg}`);
  }
}
