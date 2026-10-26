import type { AgentDefinition, AgentDefinitionView } from '../protocol/agents.js';
import { resolveSubagentBudget } from './SubagentCoordinator.js';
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

export function projectAgentDefinitions(
  agents: AgentDefinition[],
  runtimeMaxRunMs?: number,
): AgentDefinitionView[] {
  return agents.map((agent) => ({
    name: agent.name,
    description: agent.description,
    ...(agent.source !== undefined ? { source: agent.source } : {}),
    ...(agent.tools !== undefined ? { tools: agent.tools } : {}),
    ...(agent.access !== undefined ? { access: agent.access } : {}),
    ...((agent.roleModel ?? agent.model) !== undefined
      ? { model: agent.roleModel ?? agent.model }
      : {}),
    budget: resolveSubagentBudget(agent, runtimeMaxRunMs),
  }));
}

export function formatAgentDefinitions(
  agents: AgentDefinition[],
  runtimeMaxRunMs?: number,
): string {
  return projectAgentDefinitions(agents, runtimeMaxRunMs)
    .map(
      (agent) =>
        '- ' +
        agent.name +
        ': ' +
        agent.description +
        ' [Default budget: ' +
        agent.budget!.maxTurns +
        ' model turns; ' +
        agent.budget!.maxRunMs +
        'ms execution excluding permission waiting. Agent.maxTurns can override turns.]',
    )
    .join('\n');
}
