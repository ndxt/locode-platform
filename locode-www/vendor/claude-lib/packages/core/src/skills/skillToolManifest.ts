import type {
  SkillToolDefinition,
  SkillToolRunnerDefinition,
  SkillToolRunnerKind,
} from '../protocol/skills.js'

type StringTransform = Extract<SkillToolRunnerDefinition, { kind: 'stringTransform' }>['transform']

export const SKILL_TOOL_MANIFEST_SCHEMA = 'claude-web-skill-tool/v1'

const SAFE_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/
const SAFE_RUNTIME_PART = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/
const RUNNER_KINDS = new Set<SkillToolRunnerKind>([
  'randomId',
  'uuidV4',
  'hashId',
  'stringTransform',
])

export function createSkillToolDefinitionFromManifest(
  content: string,
  options: {
    skillName: string
    source?: string
  },
): SkillToolDefinition {
  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch (error) {
    throw new Error(`Skill tool manifest is invalid JSON: ${errorToMessage(error)}`)
  }
  return createSkillToolDefinition(parsed, options)
}

export function createSkillToolDefinition(
  input: unknown,
  options: {
    skillName: string
    source?: string
  },
): SkillToolDefinition {
  const manifest = asObject(input, 'Skill tool manifest')
  const schema = manifest.schema
  if (schema !== SKILL_TOOL_MANIFEST_SCHEMA) {
    throw new Error(`Unsupported Skill tool schema: ${typeof schema === 'string' ? schema : String(schema)}`)
  }
  if (!SAFE_RUNTIME_PART.test(options.skillName)) {
    throw new Error(`Skill name cannot expose tools because it is not tool-safe: ${options.skillName}`)
  }
  const name = requiredString(manifest.name, 'name')
  if (!SAFE_NAME.test(name)) {
    throw new Error('Skill tool name must match /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.')
  }
  const runtimeName = skillToolRuntimeName(options.skillName, name)
  if (runtimeName.length > 64) {
    throw new Error(`Skill tool runtime name is too long (${runtimeName.length} chars, max 64): ${runtimeName}`)
  }
  const description = requiredString(manifest.description, 'description')
  const inputSchema = asObject(manifest.inputSchema, 'inputSchema')
  if (inputSchema.type !== 'object') throw new Error('Skill tool inputSchema.type must be "object".')
  const runner = parseRunner(manifest.runner)
  return {
    skillName: options.skillName,
    name,
    description,
    inputSchema: inputSchema as SkillToolDefinition['inputSchema'],
    runner,
    source: options.source,
  }
}

export function skillToolRuntimeName(skillName: string, toolName: string): string {
  return `skill_${skillName}_${toolName}`
}

function parseRunner(input: unknown): SkillToolRunnerDefinition {
  const runner = asObject(input, 'runner')
  const kind = requiredString(runner.kind, 'runner.kind') as SkillToolRunnerKind
  if (!RUNNER_KINDS.has(kind)) throw new Error(`Unsupported Skill tool runner: ${kind}`)
  if (kind === 'randomId') {
    return {
      kind,
      length: optionalPositiveInteger(runner.length, 'runner.length', 1, 128),
      alphabet: optionalString(runner.alphabet, 'runner.alphabet'),
      countInput: optionalString(runner.countInput, 'runner.countInput'),
    }
  }
  if (kind === 'uuidV4') return { kind }
  if (kind === 'hashId') {
    return {
      kind,
      length: optionalPositiveInteger(runner.length, 'runner.length', 1, 128),
    }
  }
  return {
    kind,
    transform: parseTransform(requiredString(runner.transform, 'runner.transform')),
  }
}

function parseTransform(value: string): StringTransform {
  if (
    value === 'camel' ||
    value === 'pascal' ||
    value === 'snake' ||
    value === 'kebab' ||
    value === 'upper' ||
    value === 'lower'
  ) {
    return value
  }
  throw new Error(`Unsupported stringTransform transform: ${value}`)
}

function asObject(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`)
  }
  return value as Record<string, unknown>
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${label} must be a non-empty string.`)
  return value
}

function optionalString(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${label} must be a non-empty string.`)
  return value
}

function optionalPositiveInteger(
  value: unknown,
  label: string,
  min: number,
  max: number,
): number | undefined {
  if (value === undefined) return undefined
  if (!Number.isInteger(value) || typeof value !== 'number' || value < min || value > max) {
    throw new Error(`${label} must be an integer between ${min} and ${max}.`)
  }
  return value
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
