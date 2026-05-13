export interface FrontmatterParseResult {
  data: Record<string, unknown>
  body: string
}

export function parseFrontmatter(content: string): FrontmatterParseResult {
  const normalized = content.replace(/\r\n/g, '\n')
  if (!normalized.startsWith('---\n')) return { data: {}, body: normalized }
  const end = normalized.indexOf('\n---', 4)
  if (end === -1) return { data: {}, body: normalized }
  const frontmatter = normalized.slice(4, end)
  const bodyStart = normalized.slice(end).startsWith('\n---\n') ? end + 5 : end + 4
  return {
    data: parseSimpleYaml(frontmatter),
    body: normalized.slice(bodyStart).replace(/^\n/, ''),
  }
}

export function stringField(value: unknown): string | undefined
export function stringField(value: unknown, fallback: string): string
export function stringField(value: unknown, fallback?: string): string | undefined {
  return typeof value === 'string' ? value : fallback
}

export function stringArrayField(value: unknown): string[] | undefined {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string')
  if (typeof value === 'string' && value.length > 0) return value.split(',').map(item => item.trim())
  return undefined
}

export function booleanField(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined
}

function parseSimpleYaml(text: string): Record<string, unknown> {
  const data: Record<string, unknown> = {}
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const index = line.indexOf(':')
    if (index === -1) continue
    const key = line.slice(0, index).trim()
    const value = line.slice(index + 1).trim()
    data[key] = parseValue(value)
  }
  return data
}

function parseValue(value: string): unknown {
  if (value === 'true') return true
  if (value === 'false') return false
  if (value === 'null') return null
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value)
  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim()
    if (!inner) return []
    return inner.split(',').map(item => stripQuotes(item.trim()))
  }
  return stripQuotes(value)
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
