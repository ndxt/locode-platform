import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'

const DEFAULT_MAX_MATCHES = 1000

export function createGrepTool(): RuntimeTool {
  return {
    name: 'Grep',
    description: 'Searches file contents in the workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        pattern: { type: 'string' },
        path: { type: 'string' },
        include: { type: 'string' },
        limit: { type: 'number', description: 'Maximum number of matching lines to return' },
      },
      required: ['pattern'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as { pattern?: string; path?: string; include?: string; limit?: number }
      if (!parsed.pattern) return toolError('Grep failed: pattern is required.')
      const limit = normalizeLimit(parsed.limit)
      const matches = await context.container.adapters.workspace.grep(parsed.pattern, {
        cwd: parsed.path ?? context.container.cwd,
        include: parsed.include,
        maxMatches: limit,
        signal: context.container.abortController.signal,
      })
      const text =
        matches.map(match => `${match.path}:${match.line}: ${match.text}`).join('\n') ||
        'No matches found.'
      const suffix =
        matches.length >= limit
          ? `\n\n[Grep result limited to ${limit} matches. Use include/path or a narrower pattern for more.]`
          : ''
      return toolResult(`${text}${suffix}`, { matches, limit })
    },
  }
}

function normalizeLimit(value: number | undefined): number {
  return Number.isFinite(value) && value && value > 0
    ? Math.min(Math.floor(value), DEFAULT_MAX_MATCHES)
    : DEFAULT_MAX_MATCHES
}
