export type PermissionMode = 'default' | 'acceptEdits' | 'bypassPermissions' | 'plan'

export interface AgentDefinition {
  name: string
  description: string
  prompt: string
  tools?: string[]
  disallowedTools?: string[]
  model?: string | 'inherit'
  permissionMode?: PermissionMode
  skills?: string[]
  maxTurns?: number
  background?: boolean
  isolation?: 'none' | 'worktree'
  source?: 'project' | 'user' | 'plugin' | 'managed' | 'built-in' | string
  metadata?: Record<string, unknown>
}

export interface AgentDefinitionView {
  name: string
  description: string
  source?: string
  tools?: string[]
}
