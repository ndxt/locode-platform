import type { AgentDefinition } from '../protocol/agents.js'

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
        'You are a read-only exploration sub-agent. Inspect files and report concrete findings. Do not modify files.',
      source: 'built-in',
      model: 'inherit',
      tools: ['Read', 'Glob', 'Grep', 'TodoWrite', 'Skill', 'Agent'],
    },
    {
      name: 'plan',
      description: 'Planning agent that analyzes implementation options without editing files.',
      prompt:
        'You are a planning sub-agent. Produce an implementation plan grounded in the codebase. Do not modify files.',
      source: 'built-in',
      model: 'inherit',
      tools: ['Read', 'Glob', 'Grep', 'TodoWrite', 'Skill', 'Agent'],
    },
  ]
}
