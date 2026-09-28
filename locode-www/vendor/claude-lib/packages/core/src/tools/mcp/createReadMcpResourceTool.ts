import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';

export function createReadMcpResourceTool(): RuntimeTool {
  return {
    name: 'ReadMcpResource',
    description: 'Reads one MCP resource by URI.',
    inputSchema: {
      type: 'object',
      properties: {
        uri: { type: 'string' },
        server: { type: 'string', description: 'Optional MCP server name' },
      },
      required: ['uri'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const adapter = context.services.mcp;
      if (!adapter) return toolError('MCP adapter is not configured.');
      const parsed = input as { uri?: string; server?: string };
      if (!parsed.uri) return toolError('ReadMcpResource failed: uri is required.');
      const resource = await adapter.readResource(parsed.uri, { server: parsed.server });
      const text = typeof resource === 'string' ? resource : JSON.stringify(resource, null, 2);
      return {
        ...toolResult(text, { uri: parsed.uri, resource }),
        ...(typeof resource === 'string' && isSkillReferenceUri(parsed.uri)
          ? { contextSource: 'skill_reference' as const }
          : {}),
      };
    },
  };
}

// Only the built-in skill resource namespace is known here. Other adapters/schemes,
// catalogs, entry files and query strings retain ordinary tool attribution.
function isSkillReferenceUri(uri: string): boolean {
  const match = /^skill:\/\/([A-Za-z0-9_-]+)\/references\/([A-Za-z0-9_./-]+)$/.exec(uri);
  return Boolean(
    match && match[2]!.split('/').every((part) => part && part !== '.' && part !== '..'),
  );
}
