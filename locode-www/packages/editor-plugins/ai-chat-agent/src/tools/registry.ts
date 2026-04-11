import type { PluginContext } from '@shenbi/editor-plugin-api';
import { createComponentContractTools } from './component-contract-tools';
import { createDatabaseDocumentTools } from './database-document-tools';
import { createJsonFileTools } from './json-file-tools';
import type { AgentTool, AgentToolResult } from './types';

export class ToolRegistry {
  private readonly toolsByName: Map<string, AgentTool>;

  constructor(tools: AgentTool[]) {
    this.toolsByName = new Map(tools.map((tool) => [tool.name, tool]));
  }

  list(): AgentTool[] {
    return Array.from(this.toolsByName.values());
  }

  subset(names: string[]): ToolRegistry {
    const set = new Set(names);
    return new ToolRegistry(this.list().filter((tool) => set.has(tool.name)));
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

export function createDefaultToolRegistry(context: PluginContext): ToolRegistry {
  return new ToolRegistry([
    ...createJsonFileTools(context),
    ...createDatabaseDocumentTools(context),
    ...createComponentContractTools(),
  ]);
}

export function createPlannerToolRegistry(context: PluginContext): ToolRegistry {
  return createDefaultToolRegistry(context).subset([
    'list_files',
    'read_json',
    'list_component_contracts',
    'list_database_documents',
    'read_database_document',
  ]);
}

export function createSpecialistToolRegistry(
  context: PluginContext,
  role: 'page-specialist' | 'api-specialist' | 'model-specialist' | 'cleanup-specialist',
): ToolRegistry {
  const registry = createDefaultToolRegistry(context);
  switch (role) {
    case 'page-specialist':
      return registry.subset([
        'list_files',
        'read_json',
        'list_component_contracts',
        'read_component_contracts',
        'create_json_file',
        'patch_json',
        'replace_json',
        'modify_json',
      ]);
    case 'api-specialist':
      return registry.subset([
        'list_files',
        'read_json',
        'list_gateway_node_contracts',
        'read_gateway_node_contracts',
        'create_json_file',
        'patch_json',
        'replace_json',
        'modify_json',
      ]);
    case 'model-specialist':
      return registry.subset([
        'list_database_documents',
        'read_database_document',
        'replace_database_document',
        'modify_database_document',
      ]);
    case 'cleanup-specialist':
      return registry.subset(['list_files', 'read_json', 'delete_json_file']);
  }
}
