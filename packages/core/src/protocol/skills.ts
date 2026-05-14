export type SkillContext = 'inline' | 'fork'

export type SkillEffort =
  | 'none'
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max'
  | number

export interface SkillDefinition {
  name: string
  description: string
  allowedTools?: string[]
  argumentHint?: string
  whenToUse?: string
  model?: string
  context?: SkillContext
  agent?: string
  effort?: SkillEffort
  disableModelInvocation?: boolean
  hidden?: boolean
  userInvocable?: boolean
  loadedFrom?: string
  version?: string
  paths?: string[]
  argNames?: string[]
  hooks?: unknown
  shell?: string
  skillRoot?: string
  displayName?: string
  userFacingName?: string
  progressMessage?: string
  source?: string
  metadata?: Record<string, unknown>
}

export interface LoadedSkill extends SkillDefinition {
  content: string
  rawContent?: string
  files?: Array<{ path: string; content?: string; uri?: string }>
}

export interface SkillDefinitionView {
  name: string
  description: string
  whenToUse?: string
  source?: string
  loadedFrom?: string
  userInvocable?: boolean
}
