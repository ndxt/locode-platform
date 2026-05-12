import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'

type LspInput = {
  action?: 'diagnostics' | 'symbols'
  file_path?: string
  query?: string
}

export function createLspTool(): RuntimeTool {
  return {
    name: 'LSP',
    description: 'Queries language-server diagnostics or symbols when an LSP adapter is configured.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['diagnostics', 'symbols'] },
        file_path: { type: 'string' },
        query: { type: 'string' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const adapter = context.container.adapters.lsp
      if (!adapter) return toolError('LSP adapter is not configured.')
      const parsed = input as LspInput
      const filePath = parsed.file_path
        ? await context.container.adapters.workspace.resolvePath(
            parsed.file_path,
            context.container.cwd,
          )
        : undefined

      if (parsed.action === 'diagnostics') {
        const diagnostics = await adapter.diagnostics({ filePath })
        const text =
          diagnostics
            .map(item => `${item.filePath}:${item.line}:${item.column ?? 1}: ${item.severity ?? 'info'} ${item.message}`)
            .join('\n') || 'No diagnostics found.'
        return toolResult(text, { diagnostics })
      }

      if (parsed.action === 'symbols') {
        const symbols = await adapter.symbols({ filePath, query: parsed.query })
        const text =
          symbols
            .map(item => `${item.filePath}:${item.line}:${item.column ?? 1}: ${item.kind ?? 'symbol'} ${item.name}`)
            .join('\n') || 'No symbols found.'
        return toolResult(text, { symbols })
      }

      return toolError('LSP failed: action must be diagnostics or symbols.')
    },
  }
}
