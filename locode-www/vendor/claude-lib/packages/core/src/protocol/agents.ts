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
  /** Optional per-role wall-clock deadline. The coordinator still enforces its global ceiling. */
  maxRunMs?: number;
  /** Maximum number of distinct external resources that this role may load. */
  resourceReadLimit?: number;
  /** Return a compact cache marker instead of injecting the same resource twice. */
  dedupeResourceReads?: boolean;
  /** Model turn that receives a one-time reminder when no workspace write has started. */
  firstWriteReminderTurn?: number;
  /** Stop before this model turn when the role still has not attempted a workspace write. */
  stallWithoutWriteTurn?: number;
  /** Remind a role after this many consecutive model turns without a new workflow milestone. */
  noProgressReminderTurns?: number;
  /** Stop a role after this many consecutive model turns without a new workflow milestone. */
  noProgressStopTurns?: number;
  /** Require page submit, validate, and diff milestones before this role may complete. */
  requirePageWorkflowMilestones?: boolean;
  background?: boolean;
  isolation?: 'none' | 'worktree';
  source?: 'project' | 'user' | 'plugin' | 'managed' | 'built-in' | string;
  metadata?: Record<string, unknown>;
  access?: 'read' | 'write';
  defaultWriteScopes?: string[];
  roleModel?: string | 'inherit';
}

export interface AgentDefinitionView {
  name: string;
  description: string;
  source?: string;
  tools?: string[];
  access?: 'read' | 'write';
  model?: string | 'inherit';
}
