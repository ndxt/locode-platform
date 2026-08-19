import type { SubagentRuntimeOptions } from './types.js';

export function subagentDelegationGuidance(
  mode: SubagentRuntimeOptions['delegationMode'] = 'assist',
): string {
  if (mode === 'explicit') {
    return 'Delegate only when the user explicitly requests sub-agents.';
  }
  if (mode === 'auto') {
    return [
      'Automatically delegate when the current request, or the unfinished task continued by a short confirmation such as "continue", contains at least two independent, clearly bounded work units.',
      'The user does not need to mention sub-agents again; continuation messages inherit the prior task and delegation strategy, but create new sub-agents rather than resuming interrupted instances.',
      'Do not delegate a single small task, work with strict sequential dependencies, work whose mutable state cannot be safely partitioned, or the final integration summary.',
      'The parent agent remains responsible for integration and verification.',
    ].join(' ');
  }
  return 'Use sub-agents proactively only when independent bounded work reduces main-context noise or latency.';
}
