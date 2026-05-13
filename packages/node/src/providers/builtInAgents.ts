import type { AgentDefinition } from '@local/claude-code-agent-core/protocol/agents'

export function createBuiltInAgentDefinitions(): AgentDefinition[] {
  return [
    {
      name: 'general-purpose',
      description: 'General-purpose coding agent for research, implementation, and debugging.',
      prompt:
        'You are a general-purpose coding sub-agent. Work independently with the available tools and return a concise result.',
      source: 'built-in',
      model: 'inherit',
    },
    {
      name: 'explore',
      description: 'Read-only codebase exploration agent.',
      prompt:
        'You are a read-only exploration sub-agent. Inspect files with Glob, Grep, and Read, then return concrete findings. If the workspace is empty, say so and stop. Do not delegate, plan broadly, or modify files.',
      source: 'built-in',
      model: 'inherit',
      tools: ['Read', 'Glob', 'Grep'],
      maxTurns: 4,
    },
    {
      name: 'plan',
      description: 'Planning agent that analyzes implementation options without editing files.',
      prompt:
        'You are a planning sub-agent. Produce an implementation plan grounded in the codebase. Do not modify files.',
      source: 'built-in',
      model: 'inherit',
      tools: ['Read', 'Glob', 'Grep', 'TodoWrite'],
      maxTurns: 6,
    },
  ]
}
