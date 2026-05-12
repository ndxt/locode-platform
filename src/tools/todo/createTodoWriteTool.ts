import type { RuntimeTool } from '../types.js'
import { toolResult } from '../types.js'

export function createTodoWriteTool(): RuntimeTool {
  return {
    name: 'TodoWrite',
    description: 'Updates the current session todo list.',
    inputSchema: {
      type: 'object',
      properties: {
        todos: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              content: { type: 'string' },
              status: { type: 'string' },
            },
            required: ['content', 'status'],
          },
        },
      },
      required: ['todos'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as { todos?: Array<{ content: string; status: string }> }
      context.container.appState.set(prev => ({
        ...prev,
        todos: parsed.todos ?? [],
      }))
      return toolResult(`Todo list updated with ${parsed.todos?.length ?? 0} items.`, {
        todos: parsed.todos ?? [],
      })
    },
  }
}
