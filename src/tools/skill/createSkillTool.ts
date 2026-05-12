import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'

export function createSkillTool(): RuntimeTool {
  return {
    name: 'Skill',
    description: 'Loads a configured skill and returns its instructions for the current conversation.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        skill: { type: 'string' },
        arguments: { type: 'string' },
      },
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as { name?: string; skill?: string; arguments?: string }
      const name = parsed.name ?? parsed.skill
      if (!name) return toolError('Skill failed: name is required.')
      const provider = context.services.skillsProvider
      if (!provider) return toolError('No SkillProvider configured.')
      yield {
        type: 'skill_start',
        skill: name,
        args: parsed.arguments,
        agentId: context.agentId,
      }
      const skill = await provider.loadSkill(name, {
        cwd: context.services.currentDirectory,
        args: parsed.arguments,
        workspace: context.services.workspace,
      })
      if (!skill) {
        yield {
          type: 'skill_result',
          skill: name,
          result: 'Skill not found.',
          isError: true,
          agentId: context.agentId,
        }
        return toolError(`Skill not found: ${name}`)
      }
      if (skill.context === 'fork') {
        let result = ''
        for await (const event of context.runSubagent({
          agentType: skill.agent ?? 'general-purpose',
          description: `Run skill ${name}`,
          prompt: skill.content,
          model: skill.model,
          parentToolUseId: context.toolUseId,
        })) {
          yield event
          if (event.type === 'subagent_result' && typeof event.result === 'string') result = event.result
        }
        yield { type: 'skill_result', skill: name, result, agentId: context.agentId }
        return toolResult(result)
      }
      yield {
        type: 'skill_result',
        skill: name,
        result: skill.content,
        agentId: context.agentId,
      }
      return toolResult(`Skill loaded: ${name}\n\n${skill.content}`, { skill })
    },
  }
}
