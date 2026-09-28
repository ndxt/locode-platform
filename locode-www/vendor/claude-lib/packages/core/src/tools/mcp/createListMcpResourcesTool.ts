import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';

export function createListMcpResourcesTool(): RuntimeTool {
  return {
    name: 'ListMcpResources',
    description: 'Lists resources exposed by configured MCP servers.',
    inputSchema: {
      type: 'object',
      properties: {
        server: {
          type: 'string',
          description:
            'Omit to discover resources. Use only an explicitly configured server name, never a Skill name.',
        },
      },
      additionalProperties: false,
    },
    async *execute(input, context) {
      const adapter = context.services.mcp;
      if (!adapter) return toolError('MCP adapter is not configured.');
      const parsed = input as { server?: string };
      const resources = await adapter.listResources({ server: parsed.server });
      if (resources.length === 0) return toolResult('No MCP resources found.', { resources });
      const text = resources
        .map((resource) => {
          const parts = [
            resource.uri,
            resource.name ? `name=${resource.name}` : undefined,
            resource.server ? `server=${resource.server}` : undefined,
            resource.mimeType ? `type=${resource.mimeType}` : undefined,
          ].filter(Boolean);
          return parts.join(' ');
        })
        .join('\n');
      return toolResult(text, { resources });
    },
  };
}
