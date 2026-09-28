import type {
  RuntimeTool,
  SkillResourceProvider,
  ToolExecutionResult,
} from '@shenbi/agent-runtime';
import { isSkillReferenceUri } from '@local/claude-code-agent-runtime/browser';

export const PI_ALWAYS_ACTIVE_TOOL_NAMES = new Set([
  'Read',
  'Edit',
  'Write',
  'CreateDirectory',
  'Delete',
  'Move',
  'Glob',
  'Grep',
  'TodoWrite',
  'AskUserQuestion',
  'ListAttachments',
  'ReadAttachment',
  'SearchAttachments',
  'EnterPlanMode',
  'ExitPlanMode',
  'Skill',
  'ReadSkillResource',
  'ContinueToolResult',
  'ToolSearch',
  'Agent',
  'AgentList',
  'AgentWait',
  'AgentCancel',
]);

export function createReadSkillResourceTool(provider: SkillResourceProvider): RuntimeTool {
  return {
    name: 'ReadSkillResource',
    effects: { workspace: 'read' },
    description:
      'Read an exact skill:// reference URI after loading a Skill or its generated reference index. Do not guess reference names.',
    inputSchema: {
      type: 'object',
      properties: {
        uri: {
          type: 'string',
          description: 'Exact skill:// URI.',
        },
      },
      required: ['uri'],
      additionalProperties: false,
    },
    // Resource reads return their payload directly and emit no domain event.
    // eslint-disable-next-line require-yield
    async *execute(input): AsyncGenerator<never, ToolExecutionResult> {
      const uri = stringValue(asRecord(input).uri);
      if (!uri) return { content: 'Skill resource read failed: uri is required.', isError: true };
      try {
        const result = await provider.readResource(uri);
        if (result.resource === undefined) {
          return {
            content: `Skill resource not found: ${uri}`,
            isError: true,
            data: { suggestions: result.suggestions },
          };
        }
        const content =
          typeof result.resource === 'string'
            ? result.resource
            : JSON.stringify(result.resource, null, 2);
        return {
          content,
          ...(typeof result.resource === 'string' && result.uri === uri && isSkillReferenceUri(uri)
            ? { contextSource: 'skill_reference' as const }
            : {}),
          data: {
            uri: result.uri,
            suggestions: result.suggestions,
            ...(typeof result.resource === 'string' ? { resourceTextLength: content.length } : {}),
          },
        };
      } catch (error) {
        return {
          content: `Skill resource read failed: ${errorMessage(error)}`,
          isError: true,
        };
      }
    },
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
