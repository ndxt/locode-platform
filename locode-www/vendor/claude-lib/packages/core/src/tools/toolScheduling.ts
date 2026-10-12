import type { RuntimeToolCall } from '../protocol/tools.js';
import type { RuntimeTool } from './types.js';

/** Group only adjacent coordinator-backed delegations; ordinary tools retain their original order. */
export function partitionDelegationToolCalls<T extends Pick<RuntimeToolCall, 'name'>>(
  calls: readonly T[],
  tools: readonly RuntimeTool[],
): T[][] {
  const managed = new Set(
    tools
      .filter(
        (tool) =>
          tool.managedDelegation === true &&
          tool.effects?.workspace === 'none' &&
          tool.effects.external !== 'write',
      )
      .map((tool) => tool.name),
  );
  const batches: T[][] = [];
  let delegations: T[] = [];
  const flush = () => {
    if (delegations.length) batches.push(delegations);
    delegations = [];
  };
  for (const call of calls) {
    if (call.name === 'Agent' || managed.has(call.name)) {
      delegations.push(call);
      if (delegations.length === 3) flush();
    } else {
      flush();
      batches.push([call]);
    }
  }
  flush();
  return batches;
}
