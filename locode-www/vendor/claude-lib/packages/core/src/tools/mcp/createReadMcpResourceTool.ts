import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';
import { isSkillReferenceUri } from '../../adapters/contextSource.js';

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
