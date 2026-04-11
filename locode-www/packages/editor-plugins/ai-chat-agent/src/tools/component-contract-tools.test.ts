import { describe, expect, it } from 'vitest';
import { createComponentContractTools } from './component-contract-tools';

function getTool(name: string) {
  const tool = createComponentContractTools().find((item) => item.name === name);
  if (!tool) {
    throw new Error(`Missing tool: ${name}`);
  }
  return tool;
}

describe('createComponentContractTools', () => {
  it('lists lightweight page component contract summaries and filters gateway contracts', async () => {
    const tool = getTool('list_component_contracts');

    const result = await tool.execute({});
    const output = result.output as {
      contracts: Array<{ componentType: string; props: Record<string, unknown>; events: string[] }>;
    };

    expect(result.summary).toContain('page component contract');
    expect(output.contracts.some((contract) => contract.componentType === 'Table')).toBe(true);
    expect(output.contracts.some((contract) => contract.componentType === 'Form.Item')).toBe(true);
    expect(output.contracts.some((contract) => contract.componentType.startsWith('Gateway.'))).toBe(
      false,
    );

    const table = output.contracts.find((contract) => contract.componentType === 'Table');
    expect(table?.props).toHaveProperty('dataSource');
    expect(table?.events).toContain('onChange');
  });

  it('filters contract summaries by category', async () => {
    const tool = getTool('list_component_contracts');

    const result = await tool.execute({ category: 'data-entry' });
    const output = result.output as {
      contracts: Array<{ componentType: string; category?: string }>;
    };

    expect(output.contracts.some((contract) => contract.componentType === 'Input')).toBe(true);
    expect(output.contracts.every((contract) => contract.category === 'data-entry')).toBe(true);
  });

  it('reads full contracts by component type and reports missing types', async () => {
    const tool = getTool('read_component_contracts');

    const result = await tool.execute({
      componentTypes: ['Table', 'Form', 'Form.Item', 'Gateway.Http', 'Missing.Component'],
    });
    const output = result.output as {
      contracts: Array<{
        componentType: string;
        props?: Record<string, unknown>;
        events?: Record<string, unknown>;
      }>;
      missingComponentTypes: string[];
    };

    expect(output.contracts.map((contract) => contract.componentType)).toEqual([
      'Table',
      'Form',
      'Form.Item',
    ]);
    expect(output.contracts[0]?.props).toHaveProperty('dataSource');
    expect(output.contracts[0]?.events).toHaveProperty('onChange');
    expect(output.missingComponentTypes).toEqual(['Gateway.Http', 'Missing.Component']);
  });

  it('requires componentTypes when reading full contracts', async () => {
    const tool = getTool('read_component_contracts');

    await expect(tool.execute({ componentTypes: [] })).rejects.toThrow(
      'read_component_contracts requires componentTypes',
    );
  });
});
