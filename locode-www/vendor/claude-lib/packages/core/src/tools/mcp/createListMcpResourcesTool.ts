import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';

interface ResourceQuery {
  server?: string;
  uriPrefix?: string;
  query?: string;
  offset?: number;
  limit?: number;
}

export function createListMcpResourcesTool(): RuntimeTool {
  return {
    name: 'ListMcpResources',
    description:
      'Discovers MCP resources in bounded pages. Filter by URI prefix or keywords; use nextOffset with the same filters for more. Read a known URI directly with ReadMcpResource without listing first.',
    inputSchema: {
      type: 'object',
      properties: {
        server: {
          type: 'string',
          description:
            'Omit to discover resources. Use only an explicitly configured server name, never a Skill name.',
        },
        uriPrefix: { type: 'string', description: 'Exact, case-sensitive URI prefix.' },
        query: {
          type: 'string',
          description:
            'All whitespace-separated keywords must match URI, name or description, ignoring case.',
        },
        offset: { type: 'integer', minimum: 0, default: 0 },
        limit: { type: 'integer', minimum: 1, default: 25 },
      },
      additionalProperties: false,
    },
    // eslint-disable-next-line require-yield -- RuntimeTool returns one final result through its generator contract.
    async *execute(input, context) {
      const adapter = context.services.mcp;
      if (!adapter) return toolError('MCP adapter is not configured.');
      const parsed = input as ResourceQuery;
      const resources = await adapter.listResources({ server: parsed.server });
      const terms = (parsed.query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const matches = resources.filter((resource) => {
        if (parsed.uriPrefix && !resource.uri.startsWith(parsed.uriPrefix)) return false;
        const searchable =
          `${resource.uri}\n${resource.name ?? ''}\n${resource.description ?? ''}`.toLowerCase();
        return terms.every((term) => searchable.includes(term));
      });
      // Stable across provider ordering, without locale-dependent collation or URI rewriting.
      const identity = (resource: (typeof resources)[number]) =>
        JSON.stringify([
          resource.server ?? '',
          resource.uri,
          resource.name ?? '',
          resource.mimeType ?? '',
        ]);
      matches.sort((a, b) => {
        const left = identity(a);
        const right = identity(b);
        return left < right ? -1 : left > right ? 1 : 0;
      });
      const offset = parsed.offset ?? 0;
      const limit = parsed.limit ?? 25;
      const page = matches.slice(offset, offset + limit);
      const hasMore = offset + page.length < matches.length;
      const result = {
        total: resources.length,
        matchedTotal: matches.length,
        offset,
        limit,
        hasMore,
        nextOffset: hasMore ? offset + page.length : null,
        // Do not leak the full catalog or verbose descriptions through result metadata.
        resources: page.map(({ uri, name, server, mimeType }) => ({ uri, name, server, mimeType })),
      };
      return toolResult(JSON.stringify(result), result);
    },
  };
}
