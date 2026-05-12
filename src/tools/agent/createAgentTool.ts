import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'

export function createAgentTool(): RuntimeTool {
  return {
    name: 'Agent',
    description: 'Runs a synchronous sub-agent with its own context and tool state.',
    inputSchema: {
      type: 'object',
      properties: {
        subagent_type: { type: 'string' },
        description: { type: 'string' },
        prompt: { type: 'string' },
        model: { type: 'string' },
        maxTurns: { type: 'number' },
        run_in_background: { type: 'boolean' },
      },
      required: ['subagent_type', 'description', 'prompt'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as {
        subagent_type?: string
        description?: string
        prompt?: string
        model?: string
        maxTurns?: number
        run_in_background?: boolean
      }
      if (parsed.run_in_background) {
        return toolError('Background agents are disabled in this MVP runtime.')
      }
      if (!parsed.subagent_type || !parsed.description || !parsed.prompt) {
        return toolError('Agent failed: subagent_type, description, and prompt are required.')
      }
      let result = ''
      for await (const event of context.runSubagent({
        agentType: parsed.subagent_type,
        description: parsed.description,
        prompt: parsed.prompt,
        model: parsed.model,
        maxTurns: parsed.maxTurns,
        parentToolUseId: context.toolUseId,
      })) {
        yield event
        if (event.type === 'subagent_result' && typeof event.result === 'string') {
          result = event.result
        }
      }
      return toolResult(result || 'Subagent completed.', { result })
    },
  }
}
