import type {
  LoadedSkill,
  SkillDefinition,
  SkillEffort,
  SkillToolDefinition,
} from '../protocol/skills.js'

export interface FrontmatterParseResult {
  data: Record<string, unknown>
  body: string
  errors: string[]
}

export interface SkillMarkdownOptions {
  filePath?: string
  relativePath?: string
  nameHint?: string
  skillRoot?: string
  loadedFrom?: string
  source?: string
  tools?: SkillToolDefinition[]
}

export interface LoadSkillMarkdownOptions extends SkillMarkdownOptions {
  args?: string
  sessionId?: string
}

export function parseSkillMarkdown(content: string): FrontmatterParseResult {
  const normalized = content.replace(/\r\n/g, '\n')
  if (!normalized.startsWith('---\n')) return { data: {}, body: normalized, errors: [] }
  const end = normalized.indexOf('\n---', 4)
  if (end === -1) return { data: {}, body: normalized, errors: ['Unclosed frontmatter block.'] }
  const frontmatter = normalized.slice(4, end)
  const bodyStart = normalized.slice(end).startsWith('\n---\n') ? end + 5 : end + 4
  const parsed = parseSimpleYaml(frontmatter)
  return {
    data: parsed.data,
    body: normalized.slice(bodyStart).replace(/^\n/, ''),
    errors: parsed.errors,
  }
}

export function createSkillDefinitionFromMarkdown(
  content: string,
  options: SkillMarkdownOptions = {},
): SkillDefinition {
  const parsed = parseSkillMarkdown(content)
  const fallbackName = options.nameHint ?? skillNameFromPath(options.relativePath ?? options.filePath ?? '')
  const frontmatterName = stringField(field(parsed.data, 'name'))
  const name = fallbackName || frontmatterName || 'skill'
  const description =
    stringField(field(parsed.data, 'description')) ??
    firstSentence(parsed.body) ??
    name
  const displayName = frontmatterName && frontmatterName !== name ? frontmatterName : undefined
  const definition: SkillDefinition = {
    name,
    description,
    allowedTools: stringArrayField(field(parsed.data, 'allowed-tools', 'allowedTools')),
    tools: options.tools,
    argumentHint: stringField(field(parsed.data, 'argument-hint', 'argumentHint')),
    whenToUse: stringField(field(parsed.data, 'when_to_use', 'whenToUse')),
    model: stringField(field(parsed.data, 'model')),
    context: parseSkillContext(field(parsed.data, 'context')),
    agent: stringField(field(parsed.data, 'agent')),
    effort: parseSkillEffort(field(parsed.data, 'effort')),
    disableModelInvocation: booleanField(
      field(parsed.data, 'disable-model-invocation', 'disableModelInvocation'),
    ),
    hidden: booleanField(field(parsed.data, 'hidden')),
    userInvocable:
      booleanField(field(parsed.data, 'user-invocable', 'userInvocable')) ?? true,
    loadedFrom: stringField(field(parsed.data, 'loadedFrom')) ?? options.loadedFrom,
    version: stringField(field(parsed.data, 'version')),
    paths: stringArrayField(field(parsed.data, 'paths')),
    argNames: stringArrayField(field(parsed.data, 'arguments', 'argNames')),
    hooks: field(parsed.data, 'hooks'),
    shell: stringField(field(parsed.data, 'shell')),
    skillRoot: options.skillRoot,
    displayName,
    userFacingName: stringField(field(parsed.data, 'userFacingName', 'user-facing-name')),
    progressMessage: stringField(field(parsed.data, 'progressMessage', 'progress-message')),
    source: options.source ?? stringField(field(parsed.data, 'source'), 'project'),
    metadata: {
      ...(options.filePath ? { path: options.filePath } : {}),
      ...(options.relativePath ? { relativePath: options.relativePath } : {}),
      ...(parsed.errors.length ? { frontmatterErrors: parsed.errors } : {}),
    },
  }
  return omitUndefined(definition)
}

export function createLoadedSkillFromMarkdown(
  content: string,
  options: LoadSkillMarkdownOptions = {},
): LoadedSkill {
  const definition = createSkillDefinitionFromMarkdown(content, options)
  const parsed = parseSkillMarkdown(content)
  return {
    ...definition,
    rawContent: parsed.body.trim(),
    content: buildLoadedSkillContent(parsed.body.trim(), {
      args: options.args,
      argNames: definition.argNames,
      skillRoot: definition.skillRoot,
      sessionId: options.sessionId,
    }),
  }
}

export function buildLoadedSkillContent(
  body: string,
  options: {
    args?: string
    argNames?: string[]
    skillRoot?: string
    sessionId?: string
  } = {},
): string {
  const substituted = substituteSkillArguments(body, options.args ?? '', options.argNames)
    .replace(/\$\{CLAUDE_SKILL_DIR\}/g, slashPath(options.skillRoot ?? ''))
    .replace(/\$\{CLAUDE_SESSION_ID\}/g, options.sessionId ?? '')
  if (!options.skillRoot) return substituted
  return `Base directory for this skill: ${slashPath(options.skillRoot)}\n\n${substituted}`
}

export function substituteSkillArguments(content: string, args = '', argNames: string[] = []): string {
  const tokens = shellSplit(args)
  let out = content
  out = out.replace(/\$ARGUMENTS\[(\d+)\]/g, (_match, index: string) => tokens[Number(index)] ?? '')
  out = out.replace(/\$(\d+)\b/g, (_match, index: string) => tokens[Number(index)] ?? '')
  out = out.replace(/\$ARGUMENTS\b/g, args)
  for (let index = 0; index < argNames.length; index += 1) {
    const name = argNames[index]
    if (!name) continue
    const escaped = escapeRegExp(name)
    out = out.replace(new RegExp(`\\$${escaped}\\b`, 'g'), tokens[index] ?? '')
    out = out.replace(new RegExp(`\\$\\{${escaped}\\}`, 'g'), tokens[index] ?? '')
  }
  return out
}

export function skillNameFromPath(filePath: string): string {
  const normalized = slashPath(filePath)
  if (normalized.endsWith('/SKILL.md')) return basename(dirname(normalized))
  return basename(normalized, '.md')
}

export function slashPath(value: string): string {
  return value.replace(/\\/g, '/')
}

export function firstSentence(text: string): string | undefined {
  const sentence = text.trim().split(/\n{2,}|\.\s/)[0]?.trim()
  return sentence || undefined
}

export function stringField(value: unknown): string | undefined
export function stringField(value: unknown, fallback: string): string
export function stringField(value: unknown, fallback?: string): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : fallback
}

export function stringArrayField(value: unknown): string[] | undefined {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string')
  if (typeof value === 'string' && value.length > 0) {
    return value.split(',').map(item => item.trim()).filter(Boolean)
  }
  return undefined
}

export function booleanField(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') return value
  if (typeof value !== 'string') return undefined
  const normalized = value.trim().toLowerCase()
  if (normalized === 'true') return true
  if (normalized === 'false') return false
  return undefined
}

function parseSkillContext(value: unknown): SkillDefinition['context'] {
  return value === 'fork' ? 'fork' : 'inline'
}

function parseSkillEffort(value: unknown): SkillEffort | undefined {
  if (typeof value === 'number') return value
  if (typeof value !== 'string' || !value) return undefined
  return value as SkillEffort
}

function field(data: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(data, key)) return data[key]
  }
  return undefined
}

function parseSimpleYaml(text: string): { data: Record<string, unknown>; errors: string[] } {
  const data: Record<string, unknown> = {}
  const errors: string[] = []
  const lines = text.split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index] ?? ''
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const keyMatch = /^([A-Za-z0-9_.-]+):(?:\s*(.*))?$/.exec(line)
    if (!keyMatch) {
      errors.push(`Invalid frontmatter line ${index + 1}: ${line}`)
      continue
    }
    const key = keyMatch[1]
    const rawValue = keyMatch[2] ?? ''
    if (rawValue === '') {
      const block = collectIndentedBlock(lines, index + 1)
      if (block.consumed > 0) {
        data[key] = parseBlockValue(block.lines)
        index += block.consumed
      } else {
        data[key] = ''
      }
      continue
    }
    data[key] = parseScalarValue(rawValue)
  }
  return { data, errors }
}

function collectIndentedBlock(
  lines: string[],
  start: number,
): { lines: string[]; consumed: number } {
  const out: string[] = []
  let consumed = 0
  for (let index = start; index < lines.length; index += 1) {
    const raw = lines[index] ?? ''
    if (!raw.trim()) {
      out.push('')
      consumed += 1
      continue
    }
    if (!/^\s+/.test(raw)) break
    out.push(raw.replace(/^\s+/, ''))
    consumed += 1
  }
  return { lines: out, consumed }
}

function parseBlockValue(lines: string[]): unknown {
  const nonEmpty = lines.filter(line => line.trim())
  if (nonEmpty.every(line => line.trimStart().startsWith('- '))) {
    return nonEmpty.map(line => parseScalarValue(line.trimStart().slice(2).trim()))
  }
  return lines.join('\n').trim()
}

function parseScalarValue(value: string): unknown {
  const trimmed = value.trim()
  if (trimmed === 'true') return true
  if (trimmed === 'false') return false
  if (trimmed === 'null') return null
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed)
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1).trim()
    if (!inner) return []
    return splitCsv(inner).map(item => stripQuotes(item.trim()))
  }
  return stripQuotes(trimmed)
}

function splitCsv(value: string): string[] {
  const out: string[] = []
  let current = ''
  let quote: '"' | "'" | undefined
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    if ((char === '"' || char === "'") && value[index - 1] !== '\\') {
      quote = quote === char ? undefined : quote ?? char
    }
    if (char === ',' && !quote) {
      out.push(current)
      current = ''
      continue
    }
    current += char
  }
  out.push(current)
  return out
}

function stripQuotes(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1)
  }
  return value
}

function shellSplit(input: string): string[] {
  const tokens: string[] = []
  let current = ''
  let quote: '"' | "'" | undefined
  let escaping = false
  for (const char of input) {
    if (escaping) {
      current += char
      escaping = false
      continue
    }
    if (char === '\\') {
      escaping = true
      continue
    }
    if ((char === '"' || char === "'") && !quote) {
      quote = char
      continue
    }
    if (char === quote) {
      quote = undefined
      continue
    }
    if (/\s/.test(char) && !quote) {
      if (current) {
        tokens.push(current)
        current = ''
      }
      continue
    }
    current += char
  }
  if (escaping) current += '\\'
  if (current) tokens.push(current)
  return tokens
}

function basename(input: string, ext = ''): string {
  const normalized = input.replace(/\/+$/, '')
  const index = normalized.lastIndexOf('/')
  const name = index === -1 ? normalized : normalized.slice(index + 1)
  return ext && name.endsWith(ext) ? name.slice(0, -ext.length) : name
}

function dirname(input: string): string {
  const normalized = input.replace(/\/+$/, '')
  const index = normalized.lastIndexOf('/')
  return index <= 0 ? '/' : normalized.slice(0, index)
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function omitUndefined<T extends object>(value: T): T {
  const out = { ...value } as Record<string, unknown>
  for (const key of Object.keys(out)) {
    if (out[key] === undefined) delete out[key]
  }
  return out as T
}
