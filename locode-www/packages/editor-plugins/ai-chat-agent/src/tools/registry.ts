import type { PluginContext } from '@shenbi/editor-plugin-api';
import { createJsonFileTools } from './json-file-tools';
import type { AgentTool, AgentToolInteractions, AgentToolResult } from './types';

export class ToolRegistry {
  private readonly toolsByName: Map<string, AgentTool>;

  constructor(tools: AgentTool[]) {
    this.toolsByName = new Map(tools.map((tool) => [tool.name, tool]));
  }

  list(): AgentTool[] {
    return Array.from(this.toolsByName.values());
  }

  getPromptText(): string {
    return this.list()
      .map((tool) => `- ${tool.name}: ${tool.description}\n  Input JSON: ${tool.inputSchema}`)
      .join('\n');
  }

  async execute(name: string, input: Record<string, unknown>): Promise<AgentToolResult> {
    const tool = this.toolsByName.get(name);
    if (!tool) {
      throw new Error(`Unknown tool: ${name}`);
    }
    return await tool.execute(input);
  }
}

export function createDefaultToolRegistry(
  context: PluginContext,
  interactions?: AgentToolInteractions,
): ToolRegistry {
  return new ToolRegistry(createJsonFileTools(context, interactions));
}
