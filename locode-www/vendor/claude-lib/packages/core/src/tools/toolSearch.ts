import type { RuntimeTool, ToolExecutionResult } from './types.js';

export interface ToolSearchOptions {
  /** Policy-eligible tools, including already visible tools for exact-name resolution. */
  tools: () => RuntimeTool[];
  isActive(tool: RuntimeTool): boolean;
  activate(names: string[]): void;
  maxActivatedTools?: number;
}

export function createToolSearchTool(options: ToolSearchOptions): RuntimeTool {
  return {
    name: 'ToolSearch',
    effects: { workspace: 'none' },
    description:
      'Find and activate specialized tools absent from the current tool schema. Use already visible tools directly, including Skill and resource readers; do not search for them. Discovery never grants execution permission.',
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
          description: 'Optional exact tool names. When supplied, only these names are selected.',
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
      const candidates = options.tools().filter((tool) => tool.name !== 'ToolSearch');
      const maxResults = Math.max(1, options.maxActivatedTools ?? 8);
      const queryNames = new Set(query.match(/[A-Za-z0-9_-]+/g) ?? []);
      const mentioned = candidates.filter((tool) => queryNames.has(tool.name));
      const explicitNames =
        requestedNames.length > 0 ? requestedNames : mentioned.map((tool) => tool.name);
      const byName = new Map(candidates.map((tool) => [tool.name, tool]));
      const selected =
        explicitNames.length > 0
          ? [...new Set(explicitNames)].flatMap((name) =>
              byName.has(name) ? [byName.get(name)!] : [],
            )
          : candidates
              .filter((tool) => !options.isActive(tool))
              .map((tool) => ({
                tool,
                score: searchScore(query, `${tool.name} ${tool.description}`, tool.searchTerms),
              }))
              .filter((entry) => entry.score > 0)
              .sort(
                (left, right) =>
                  right.score - left.score || left.tool.name.localeCompare(right.tool.name),
              )
              .map((entry) => entry.tool);
      const matched = selected.slice(0, maxResults);
      const active = matched.filter((tool) => options.isActive(tool));
      const activating = matched.filter((tool) => !options.isActive(tool));
      const names = activating.map((tool) => tool.name);
      options.activate(names);
      const unavailable = [...new Set(requestedNames)].filter((name) => !byName.has(name));
      const remainingNames = selected.slice(maxResults).map((tool) => tool.name);
      return {
        content: [
          names.length > 0 ? `Activated specialized tools for this turn: ${names.join(', ')}` : '',
          active.length > 0
            ? `Already available; use directly: ${active.map((tool) => tool.name).join(', ')}`
            : '',
          matched.length === 0
            ? `No specialized tools matched "${query}". Refine the query or provide exact names.`
            : '',
          unavailable.length > 0 ? `Unavailable exact names: ${unavailable.join(', ')}` : '',
          explicitNames.length > 0 && remainingNames.length > 0
            ? `Request remaining names separately: ${remainingNames.join(', ')}`
            : '',
          explicitNames.length === 0 && remainingNames.length > 0
            ? `Additional matching tools remain undiscovered (${remainingNames.length}). Refine the query or request exact names to activate a missing capability; do not substitute another tool.`
            : '',
        ]
          .filter(Boolean)
          .join('\n'),
        data: {
          query,
          activated: activating.map(summary),
          available: active.map(summary),
          unavailable,
          hasMore: remainingNames.length > 0,
        },
      };
    },
  };
}

function summary(tool: RuntimeTool) {
  return { name: tool.name, description: compactDescription(tool.description) };
}

function searchScore(
  query: string,
  candidate: string,
  searchTerms: readonly string[] = [],
): number {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return 0;
  const normalizedCandidate = candidate.toLowerCase();
  if (normalizedCandidate.includes(normalizedQuery)) return 100 + normalizedQuery.length;
  const tokens = normalizedQuery.split(/[^a-z0-9_\-\u4e00-\u9fff]+/).filter(Boolean);
  const literalScore = tokens.reduce(
    (score, token) => score + (normalizedCandidate.includes(token) ? 10 + token.length : 0),
    0,
  );
  // Supplied keywords match inside unsegmented sentences; no locale dictionary or
  // platform-specific expansion belongs in core. Exact-name selection stays above.
  const terms = new Set(searchTerms.map((term) => term.trim().toLowerCase()).filter(Boolean));
  const latinWords = new Set(normalizedQuery.match(/[a-z0-9_-]+/g) ?? []);
  const keywordScore = [...terms].reduce(
    (score, term) =>
      score +
      ((/^[a-z0-9_-]+$/.test(term) ? latinWords.has(term) : normalizedQuery.includes(term))
        ? 10 + term.length
        : 0),
    0,
  );
  return literalScore + keywordScore;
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
    ? value
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : [];
}
