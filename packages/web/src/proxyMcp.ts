import type { McpAdapter, McpResource } from '@local/claude-code-agent-runtime/browser'

export interface ProxyMcpAdapterOptions {
  listEndpoint?: string
  readEndpoint?: string
  headers?: Record<string, string>
}

export function createProxyMcpAdapter(options: ProxyMcpAdapterOptions = {}): McpAdapter {
  const listEndpoint = options.listEndpoint ?? '/api/mcp/resources'
  const readEndpoint = options.readEndpoint ?? '/api/mcp/resource'
  return {
    async listResources(input = {}) {
      const url = new URL(listEndpoint, globalThis.location?.origin ?? 'http://localhost')
      if (input.server) url.searchParams.set('server', input.server)
      const response = await fetch(toFetchTarget(url, listEndpoint), {
        headers: options.headers,
      })
      if (!response.ok) throw new Error(`MCP list proxy failed: ${response.status} ${response.statusText}`)
      const payload = await response.json() as { resources?: McpResource[] }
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
      if (!response.ok) throw new Error(`MCP read proxy failed: ${response.status} ${response.statusText}`)
      const payload = await response.json() as { resource?: unknown }
      return payload.resource
    },
  }
}

function toFetchTarget(url: URL, configured: string): string {
  return /^https?:\/\//i.test(configured) ? url.toString() : `${url.pathname}${url.search}`
}
