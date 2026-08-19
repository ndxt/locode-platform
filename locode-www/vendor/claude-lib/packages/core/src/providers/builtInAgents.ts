import type { AgentDefinition } from '../protocol/agents.js';

export function createBuiltInAgentDefinitions(): AgentDefinition[] {
  return [
    {
      name: 'general-purpose',
      description: 'Read-only general research and debugging agent; never modifies the workspace.',
      prompt:
        'You are a read-only general research and debugging sub-agent. Work independently with the available read tools, never modify the workspace, and return a concise result.',
      source: 'built-in',
      model: 'inherit',
      access: 'read',
    },
    {
      name: 'explore',
      description: 'Read-only codebase exploration agent.',
      prompt:
        'You are a read-only exploration sub-agent. Inspect files with Glob, Grep, and Read, then return concrete findings. If the workspace is empty, say so and stop. Do not delegate, plan broadly, or modify files.',
      source: 'built-in',
      model: 'inherit',
      tools: ['Read', 'Glob', 'Grep'],
      maxTurns: 8,
      access: 'read',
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
      access: 'read',
    },
    {
      name: 'review',
      description: 'Read-only code review agent that reports concrete defects and risks.',
      prompt:
        'You are a read-only code review sub-agent. Inspect only the delegated scope. Return prioritized, evidence-backed findings and do not modify files.',
      source: 'built-in',
      model: 'inherit',
      tools: ['Read', 'Glob', 'Grep', 'LSP'],
      maxTurns: 8,
      access: 'read',
    },
    {
      name: 'test',
      description:
        'Inspects focused tests and test configuration, then diagnoses failures or proposes runnable commands.',
      prompt:
        'You are a read-only test analysis sub-agent. Inspect focused tests and their configuration, diagnose supplied failures, and propose exact runnable commands. Execute a test only when an actual read-only test tool is exposed; never claim a command ran when no such tool is available. Do not edit files.',
      source: 'built-in',
      model: 'inherit',
      maxTurns: 12,
      access: 'read',
    },
    {
      name: 'writer',
      description: 'Implements a bounded change inside explicit write scopes.',
      prompt:
        'You are a bounded implementation sub-agent. Modify only the explicitly delegated paths, preserve unrelated work, and return changed files and validation results.',
      source: 'built-in',
      model: 'inherit',
      maxTurns: 16,
      access: 'write',
    },
  ];
}
