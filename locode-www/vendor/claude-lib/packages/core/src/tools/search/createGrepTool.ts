import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';

const DEFAULT_MAX_MATCHES = 1000;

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
        limit: {
          type: 'integer',
          minimum: 1,
          description: 'Maximum number of matching lines to return',
        },
      },
      required: ['pattern'],
      additionalProperties: false,
    },
    // eslint-disable-next-line require-yield -- RuntimeTool returns one final result through its generator contract.
    async *execute(input, context) {
      const parsed = input as { pattern?: string; path?: string; include?: string; limit?: number };
      if (!parsed.pattern) return toolError('Grep failed: pattern is required.');
      const limit = parsed.limit ?? DEFAULT_MAX_MATCHES;
      const matches = await context.services.workspace.grep(parsed.pattern, {
        cwd: parsed.path ?? context.services.currentDirectory,
        include: parsed.include,
        maxMatches: limit,
        signal: context.services.abortSignal,
      });
      const text =
        matches.map((match) => `${match.path}:${match.line}: ${match.text}`).join('\n') ||
        'No matches found.';
      const suffix =
        matches.length >= limit
          ? `\n\n[Grep result limited to ${limit} matches. Use include/path or a narrower pattern for more.]`
          : '';
      return toolResult(`${text}${suffix}`, { matches, limit });
    },
  };
}
