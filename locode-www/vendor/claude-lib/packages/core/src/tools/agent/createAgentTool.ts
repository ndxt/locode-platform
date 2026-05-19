import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'

export function createAgentTool(): RuntimeTool {
  return {
    name: 'Agent',
    description:
      'Runs a synchronous sub-agent with its own context and tool state. Multiple independent Agent calls in the same assistant response run in parallel, which is useful for splitting page, API, research, or validation work. Give each sub-agent explicit file or directory ownership and avoid overlapping writes.',
    inputSchema: {
      type: 'object',
      properties: {
        subagent_type: { type: 'string', description: 'Agent type to run, such as general-purpose, explore, or plan.' },
        description: { type: 'string', description: 'Short 3-5 word summary of the delegated work.' },
        prompt: { type: 'string', description: 'Complete task instructions, including exact file or directory ownership.' },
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
      let isError = false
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
          isError = Boolean(event.isError)
        }
      }
      if (isError) return toolError(result || 'Subagent failed.', { result })
      return toolResult(result || 'Subagent completed.', { result })
    },
  }
}
