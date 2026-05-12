import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'

const DEFAULT_MAX_RESULTS = 1000

export function createGlobTool(): RuntimeTool {
  return {
    name: 'Glob',
    description: 'Finds files by glob pattern in the current workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        pattern: { type: 'string' },
        path: { type: 'string' },
        limit: { type: 'number', description: 'Maximum number of file paths to return' },
      },
      required: ['pattern'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as { pattern?: string; path?: string; limit?: number }
      if (!parsed.pattern) return toolError('Glob failed: pattern is required.')
      const limit = normalizeLimit(parsed.limit)
      const matches = await context.container.adapters.workspace.glob(parsed.pattern, {
        cwd: parsed.path ?? context.container.cwd,
        maxResults: limit,
        signal: context.container.abortController.signal,
      })
      const text = matches.join('\n') || 'No files found.'
      const suffix =
        matches.length >= limit
          ? `\n\n[Glob result limited to ${limit} files. Use a narrower pattern or path for more.]`
          : ''
      return toolResult(`${text}${suffix}`, { matches, limit })
    },
  }
}

function normalizeLimit(value: number | undefined): number {
  return Number.isFinite(value) && value && value > 0
    ? Math.min(Math.floor(value), DEFAULT_MAX_RESULTS)
    : DEFAULT_MAX_RESULTS
}
