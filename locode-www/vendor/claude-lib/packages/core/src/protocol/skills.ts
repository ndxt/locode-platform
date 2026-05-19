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

export type SkillToolRunnerKind = 'randomId' | 'uuidV4' | 'hashId' | 'stringTransform'

export type SkillToolRunnerDefinition =
  | {
      kind: 'randomId'
      length?: number
      alphabet?: string
      countInput?: string
    }
  | {
      kind: 'uuidV4'
    }
  | {
      kind: 'hashId'
      length?: number
    }
  | {
      kind: 'stringTransform'
      transform: 'camel' | 'pascal' | 'snake' | 'kebab' | 'upper' | 'lower'
    }

export interface SkillToolDefinition {
  skillName: string
  name: string
  description: string
  inputSchema: {
    type: 'object'
    properties?: Record<string, unknown>
    required?: string[]
    additionalProperties?: boolean
    [key: string]: unknown
  }
  runner: SkillToolRunnerDefinition
  source?: string
}

export interface SkillDefinition {
  name: string
  description: string
  allowedTools?: string[]
  tools?: SkillToolDefinition[]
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
