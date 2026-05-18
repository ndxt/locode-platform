import type { LoadedSkill, McpAdapter, McpResource, SkillDefinition } from '@local/claude-code-agent-runtime/browser'

export interface ProxyMcpAdapterOptions {
  listEndpoint?: string
  readEndpoint?: string
  listSkillsEndpoint?: string
  loadSkillEndpoint?: string
  enableSkills?: boolean
  headers?: Record<string, string>
}

export function createProxyMcpAdapter(options: ProxyMcpAdapterOptions = {}): McpAdapter {
  const listEndpoint = options.listEndpoint ?? '/api/mcp/resources'
  const readEndpoint = options.readEndpoint ?? '/api/mcp/resource'
  const listSkillsEndpoint = options.listSkillsEndpoint ?? '/api/mcp/skills'
  const loadSkillEndpoint = options.loadSkillEndpoint ?? '/api/mcp/skill'
  const adapter: McpAdapter = {
    async listResources(input = {}) {
      const url = new URL(listEndpoint, globalThis.location?.origin ?? 'http://localhost')
      if (input.server) url.searchParams.set('server', input.server)
      const response = await fetch(toFetchTarget(url, listEndpoint), {
        headers: options.headers,
      })
      if (!response.ok) throw new Error(`MCP list proxy failed: ${response.status} ${response.statusText}`)
      const payload = (await response.json()) as { resources?: McpResource[] }
      return payload.resources ?? []
    },
    async readResource(uri, input = {}) {
      const response = await fetch(readEndpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(options.headers ?? {}),
        },
        body: JSON.stringify({ uri, server: input.server }),
      })
      if (!response.ok) throw new Error(await mcpProxyErrorMessage(response, 'read'))
      const payload = (await response.json()) as { resource?: unknown }
      return payload.resource
    },
  }
  if (options.enableSkills === false) return adapter
  adapter.listSkills = async input => {
    const url = new URL(listSkillsEndpoint, globalThis.location?.origin ?? 'http://localhost')
    if (input.cwd) url.searchParams.set('cwd', input.cwd)
    const response = await fetch(toFetchTarget(url, listSkillsEndpoint), {
      headers: options.headers,
    })
    if (!response.ok) throw new Error(`MCP skill list proxy failed: ${response.status} ${response.statusText}`)
    const payload = (await response.json()) as { skills?: SkillDefinition[] }
    return payload.skills ?? []
  }
  adapter.loadSkill = async (name, input) => {
    const response = await fetch(loadSkillEndpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(options.headers ?? {}),
      },
      body: JSON.stringify({
        name,
        cwd: input.cwd,
        args: input.args,
        sessionId: input.sessionId,
      }),
    })
    if (response.status === 404) return undefined
    if (!response.ok) throw new Error(`MCP skill load proxy failed: ${response.status} ${response.statusText}`)
    const payload = (await response.json()) as { skill?: LoadedSkill }
    return payload.skill
  }
  return adapter
}

function toFetchTarget(url: URL, configured: string): string {
  return /^https?:\/\//i.test(configured) ? url.toString() : `${url.pathname}${url.search}`
}

async function mcpProxyErrorMessage(response: Response, operation: 'list' | 'read' | 'skill list' | 'skill load'): Promise<string> {
  const status = `${response.status} ${response.statusText}`.trim()
  const details = await readMcpErrorPayload(response)
  const suggestions = details.suggestions?.length ? ` Suggestions: ${details.suggestions.map(item => `${item.uri}${item.reason ? ` (${item.reason})` : ''}`).join('; ')}` : ''
  const error = details.error ? `: ${details.error}` : ''
  return `MCP ${operation} proxy failed: ${status}${error}${suggestions}`
}

async function readMcpErrorPayload(response: Response): Promise<{
  error?: string
  suggestions?: Array<{ uri: string; reason?: string }>
}> {
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) return {}
  try {
    const payload = (await response.json()) as {
      error?: unknown
      suggestions?: unknown
    }
    return {
      error: typeof payload.error === 'string' ? payload.error : undefined,
      suggestions: Array.isArray(payload.suggestions)
        ? payload.suggestions.map(item => normalizeSuggestion(item)).filter((item): item is { uri: string; reason?: string } => Boolean(item))
        : undefined,
    }
  } catch {
    return {}
  }
}

function normalizeSuggestion(value: unknown): { uri: string; reason?: string } | undefined {
  if (!value || typeof value !== 'object') return undefined
  const record = value as Record<string, unknown>
  if (typeof record.uri !== 'string' || !record.uri) return undefined
  return {
    uri: record.uri,
    reason: typeof record.reason === 'string' ? record.reason : undefined,
  }
}
