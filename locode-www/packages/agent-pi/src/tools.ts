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

export interface ToolSearchOptions {
  tools: () => RuntimeTool[];
  activate(names: string[]): void;
  maxActivatedTools?: number;
}

export function createToolSearchTool(options: ToolSearchOptions): RuntimeTool {
  return {
    name: 'ToolSearch',
    effects: { workspace: 'none' },
    description:
      'Find and activate specialized Locode tools without loading every tool schema into context. Call this before a specialized database, menu, gateway, workflow, test, artifact, LSP, or web operation.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'What capability or operation is needed.',
        },
        names: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional exact tool names to activate.',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    // ToolSearch changes the next model request but has no domain event to stream.
    // eslint-disable-next-line require-yield
    async *execute(input): AsyncGenerator<never, ToolExecutionResult> {
      const parsed = asRecord(input);
      const query = stringValue(parsed.query) ?? '';
      const requestedNames = stringArray(parsed.names);
      const candidates = options
        .tools()
        .filter(
          (tool) => tool.name !== 'ToolSearch' && !PI_ALWAYS_ACTIVE_TOOL_NAMES.has(tool.name),
        );
      const maxResults = Math.max(1, options.maxActivatedTools ?? 8);
      const requested = new Set(requestedNames.map((name) => name.toLowerCase()));
      const ranked = candidates
        .map((tool) => ({
          tool,
          score:
            (requested.has(tool.name.toLowerCase()) ? 10_000 : 0) +
            searchScore(query, `${tool.name} ${tool.description}`),
        }))
        .filter((entry) => entry.score > 0)
        .sort(
          (left, right) =>
            right.score - left.score || left.tool.name.localeCompare(right.tool.name),
        )
        .slice(0, maxResults);
      const names = ranked.map((entry) => entry.tool.name);
      options.activate(names);
      const summary = ranked.map((entry) => ({
        name: entry.tool.name,
        description: compactDescription(entry.tool.description),
      }));
      return {
        content:
          names.length > 0
            ? `Activated specialized tools for this turn: ${names.join(', ')}`
            : `No specialized tools matched "${query}". Refine the query or provide exact names.`,
        data: { query, activated: summary },
      };
    },
  };
}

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

function searchScore(query: string, candidate: string): number {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return 0;
  const normalizedCandidate = candidate.toLowerCase();
  if (normalizedCandidate.includes(normalizedQuery)) return 100 + normalizedQuery.length;
  const tokens = normalizedQuery.split(/[^a-z0-9_\-\u4e00-\u9fff]+/).filter(Boolean);
  return tokens.reduce(
    (score, token) => score + (normalizedCandidate.includes(token) ? 10 + token.length : 0),
    0,
  );
}

function compactDescription(value: string): string {
  const normalized = value.replace(/\s+/g, ' ').trim();
  return normalized.length > 180 ? `${normalized.slice(0, 177)}...` : normalized;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
