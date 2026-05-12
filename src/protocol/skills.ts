export interface SkillDefinition {
  name: string
  description: string
  allowedTools?: string[]
  argumentHint?: string
  whenToUse?: string
  model?: string
  context?: 'inline' | 'fork'
  agent?: string
  effort?: 'low' | 'medium' | 'high'
  disableModelInvocation?: boolean
  hidden?: boolean
  userInvocable?: boolean
  source?: string
  metadata?: Record<string, unknown>
}

export interface LoadedSkill extends SkillDefinition {
  content: string
  files?: Array<{ path: string; content?: string; uri?: string }>
}

export interface SkillDefinitionView {
  name: string
  description: string
  source?: string
  userInvocable?: boolean
}
