import type { RuntimeMessage } from '../../protocol/events.js';
import { randomUUID } from '../../runtime/ids.js';
import { skillInstructionMetadata } from '../../runtime/skillInstructions.js';
import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';

export function createSkillTool(): RuntimeTool {
  return {
    name: 'Skill',
    description: [
      'Loads and invokes a configured skill.',
      'If a skill is relevant to the user request, call Skill before proceeding so its instructions enter the next model turn.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        skill: { type: 'string' },
        args: { type: 'string' },
        arguments: { type: 'string' },
      },
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as { name?: string; skill?: string; args?: string; arguments?: string };
      const name = normalizeSkillName(parsed.name ?? parsed.skill);
      const args = parsed.args ?? parsed.arguments;
      if (!name) return toolError('Skill failed: name is required.');
      const provider = context.services.skillsProvider;
      if (!provider) return toolError('No SkillProvider configured.');
      yield {
        type: 'skill_start',
        skill: name,
        args,
        agentId: context.agentId,
      };
      const skill = await provider.loadSkill(name, {
        cwd: context.services.currentDirectory,
        args,
        workspace: context.services.workspace,
        sessionId: context.services.sessionId,
      });
      if (!skill) {
        yield {
          type: 'skill_result',
          skill: name,
          result: 'Skill not found.',
          isError: true,
          agentId: context.agentId,
        };
        return toolError(`Skill not found: ${name}`);
      }
      if (skill.disableModelInvocation) {
        const message = `Skill cannot be invoked by the model: ${name}`;
        yield {
          type: 'skill_result',
          skill: name,
          result: message,
          isError: true,
          agentId: context.agentId,
        };
        return toolError(message, { skill: skillSummary(skill) });
      }
      if (skill.context === 'fork') {
        let result = '';
        for await (const event of context.runSubagent({
          agentType: skill.agent ?? 'general-purpose',
          description: `Run skill ${name}`,
          prompt: skill.content,
          model: skill.model,
          allowedTools: skill.allowedTools,
          effort: skill.effort,
          parentToolUseId: context.toolUseId,
        })) {
          yield event;
          if (event.type === 'subagent_result' && typeof event.result === 'string')
            result = event.result;
        }
        yield { type: 'skill_result', skill: name, result, agentId: context.agentId };
        return toolResult(result);
      }
      const alreadyInContext = context.hasSkillInstructions?.(skill, args) === true;
      const skillMessage: RuntimeMessage = {
        id: `skill_${randomUUID()}`,
        role: 'user',
        content: skill.content,
        metadata: {
          ...skillInstructionMetadata(skill, args),
          sourceToolUseId: context.toolUseId,
        },
      };
      yield {
        type: 'skill_result',
        skill: name,
        result: skill.progressMessage ?? `Skill loaded: ${skill.userFacingName ?? skill.name}`,
        agentId: context.agentId,
      };
      return {
        ...toolResult(
          alreadyInContext
            ? `Skill already in context: ${name}. Reuse its current instructions.`
            : `Skill loaded: ${name}. Instructions were added to the next model turn.`,
          {
            skill: skillSummary(skill),
            alreadyInContext,
          },
        ),
        ...(alreadyInContext ? {} : { newMessages: [skillMessage] }),
        contextPatch: {
          allowedTools: skill.allowedTools,
          activeSkillTools: skill.tools,
          model: skill.model,
          effort: skill.effort,
        },
      };
    },
  };
}

function normalizeSkillName(name: string | undefined): string | undefined {
  const normalized = name?.trim();
  if (!normalized) return undefined;
  return normalized.startsWith('/') ? normalized.slice(1) : normalized;
}

function skillSummary(skill: {
  name: string;
  description?: string;
  source?: string;
  loadedFrom?: string;
  allowedTools?: string[];
  tools?: unknown[];
  model?: string;
  effort?: unknown;
  context?: string;
}): Record<string, unknown> {
  return {
    name: skill.name,
    description: skill.description,
    source: skill.source,
    loadedFrom: skill.loadedFrom,
    allowedTools: skill.allowedTools,
    tools: skill.tools,
    model: skill.model,
    effort: skill.effort,
    context: skill.context,
  };
}
