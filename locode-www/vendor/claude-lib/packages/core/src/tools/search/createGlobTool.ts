import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';

const DEFAULT_MAX_RESULTS = 1000;

export function createGlobTool(): RuntimeTool {
  return {
    name: 'Glob',
    description: 'Finds files by glob pattern in the current workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        pattern: { type: 'string' },
        path: { type: 'string' },
        limit: {
          type: 'integer',
          minimum: 1,
          description: 'Maximum number of file paths to return',
        },
      },
      required: ['pattern'],
      additionalProperties: false,
    },
    // eslint-disable-next-line require-yield -- RuntimeTool returns one final result through its generator contract.
    async *execute(input, context) {
      const parsed = input as { pattern?: string; path?: string; limit?: number };
      if (!parsed.pattern) return toolError('Glob failed: pattern is required.');
      const limit = parsed.limit ?? DEFAULT_MAX_RESULTS;
      const matches = await context.services.workspace.glob(parsed.pattern, {
        cwd: parsed.path ?? context.services.currentDirectory,
        maxResults: limit,
        signal: context.services.abortSignal,
      });
      const text = matches.join('\n') || 'No files found.';
      const suffix =
        matches.length >= limit
          ? `\n\n[Glob result limited to ${limit} files. Use a narrower pattern or path for more.]`
          : '';
      return toolResult(`${text}${suffix}`, { matches, limit });
    },
  };
}
