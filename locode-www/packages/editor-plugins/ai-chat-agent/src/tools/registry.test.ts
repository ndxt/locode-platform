import { describe, expect, it } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { createPlannerToolRegistry, createSpecialistToolRegistry } from './registry';

function toolNames(registry: { list(): Array<{ name: string }> }): string[] {
  return registry.list().map((tool) => tool.name);
}

describe('tool registry specialization', () => {
  it('exposes only lightweight component contract lookup to the planner', () => {
    const names = toolNames(createPlannerToolRegistry({} satisfies PluginContext));

    expect(names).toContain('list_component_contracts');
    expect(names).toContain('list_database_documents');
    expect(names).toContain('read_database_document');
    expect(names).not.toContain('read_component_contracts');
    expect(names).not.toContain('create_json_file');
    expect(names).not.toContain('replace_database_document');
  });

  it('exposes component contract tools only to the page specialist', () => {
    const pageNames = toolNames(
      createSpecialistToolRegistry({} satisfies PluginContext, 'page-specialist'),
    );
    const apiNames = toolNames(
      createSpecialistToolRegistry({} satisfies PluginContext, 'api-specialist'),
    );
    const modelNames = toolNames(
      createSpecialistToolRegistry({} satisfies PluginContext, 'model-specialist'),
    );
    const cleanupNames = toolNames(
      createSpecialistToolRegistry({} satisfies PluginContext, 'cleanup-specialist'),
    );

    expect(pageNames).toContain('list_component_contracts');
    expect(pageNames).toContain('read_component_contracts');
    expect(apiNames).not.toContain('list_component_contracts');
    expect(apiNames).not.toContain('read_component_contracts');
    expect(modelNames).not.toContain('list_component_contracts');
    expect(modelNames).not.toContain('read_component_contracts');
    expect(cleanupNames).not.toContain('list_component_contracts');
    expect(cleanupNames).not.toContain('read_component_contracts');
  });

  it('exposes gateway contract tools only to the api specialist', () => {
    const pageNames = toolNames(
      createSpecialistToolRegistry({} satisfies PluginContext, 'page-specialist'),
    );
    const apiNames = toolNames(
      createSpecialistToolRegistry({} satisfies PluginContext, 'api-specialist'),
    );
    const modelNames = toolNames(
      createSpecialistToolRegistry({} satisfies PluginContext, 'model-specialist'),
    );

    expect(apiNames).toContain('list_gateway_node_contracts');
    expect(apiNames).toContain('read_gateway_node_contracts');
    expect(pageNames).not.toContain('list_gateway_node_contracts');
    expect(pageNames).not.toContain('read_gateway_node_contracts');
    expect(modelNames).not.toContain('list_gateway_node_contracts');
    expect(modelNames).not.toContain('read_gateway_node_contracts');
  });

  it('exposes real database tools only to the model specialist', () => {
    const pageNames = toolNames(
      createSpecialistToolRegistry({} satisfies PluginContext, 'page-specialist'),
    );
    const apiNames = toolNames(
      createSpecialistToolRegistry({} satisfies PluginContext, 'api-specialist'),
    );
    const modelNames = toolNames(
      createSpecialistToolRegistry({} satisfies PluginContext, 'model-specialist'),
    );

    expect(modelNames).toContain('list_database_documents');
    expect(modelNames).toContain('read_database_document');
    expect(modelNames).toContain('replace_database_document');
    expect(modelNames).toContain('modify_database_document');
    expect(pageNames).not.toContain('list_database_documents');
    expect(apiNames).not.toContain('list_database_documents');
    expect(pageNames).not.toContain('replace_database_document');
    expect(apiNames).not.toContain('replace_database_document');
  });
});
