import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'

export function createGlobTool(): RuntimeTool {
  return {
    name: 'Glob',
    description: 'Finds files by glob pattern in the current workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        pattern: { type: 'string' },
        path: { type: 'string' },
      },
      required: ['pattern'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as { pattern?: string; path?: string }
      if (!parsed.pattern) return toolError('Glob failed: pattern is required.')
      const matches = await context.container.adapters.workspace.glob(parsed.pattern, {
        cwd: parsed.path ?? context.container.cwd,
      })
      return toolResult(matches.join('\n') || 'No files found.', { matches })
    },
  }
}
