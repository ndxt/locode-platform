import type { SubagentBudget } from './subagents.js';
import type { ThinkingRuntimeOptions } from '../adapters/types.js';

export type PermissionMode = 'default' | 'acceptEdits' | 'bypassPermissions' | 'plan';

export interface AgentDefinition {
  name: string;
  description: string;
  prompt: string;
  tools?: string[];
  disallowedTools?: string[];
  model?: string | 'inherit';
  /** Optional model-thinking override for this role. */
  thinking?: ThinkingRuntimeOptions;
  permissionMode?: PermissionMode;
  skills?: string[];
  maxTurns?: number;
  /** Optional per-role execution deadline; overrides the coordinator default. */
  maxRunMs?: number;
  background?: boolean;
  isolation?: 'none' | 'worktree';
  source?: 'project' | 'user' | 'plugin' | 'managed' | 'built-in' | string;
  metadata?: Record<string, unknown>;
  access?: 'read' | 'write';
  defaultWriteScopes?: string[];
  roleModel?: string | 'inherit';
}

export interface AgentDefinitionView {
  budget?: SubagentBudget | undefined;
  name: string;
  description: string;
  source?: string;
  tools?: string[];
  access?: 'read' | 'write';
  model?: string | 'inherit';
}
