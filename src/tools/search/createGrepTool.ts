import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'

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
      },
      required: ['pattern'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as { pattern?: string; path?: string; include?: string }
      if (!parsed.pattern) return toolError('Grep failed: pattern is required.')
      const matches = await context.container.adapters.workspace.grep(parsed.pattern, {
        cwd: parsed.path ?? context.container.cwd,
        include: parsed.include,
      })
      const text =
        matches.map(match => `${match.path}:${match.line}: ${match.text}`).join('\n') ||
        'No matches found.'
      return toolResult(text, { matches })
    },
  }
}
