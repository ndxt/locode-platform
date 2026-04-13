import { describe, expect, it } from 'vitest';
import { createComponentContractTools } from './component-contract-tools';

describe('createComponentContractTools', () => {
  it('keeps page component tools excluding Gateway contracts', async () => {
    const tools = createComponentContractTools();
    const listContracts = tools.find((tool) => tool.name === 'list_component_contracts');
    const readContracts = tools.find((tool) => tool.name === 'read_component_contracts');

    const listed = await listContracts!.execute({});
    expect(
      (listed.output as { contracts: Array<{ componentType: string }> }).contracts.every(
        (contract) => !contract.componentType.startsWith('Gateway.'),
      ),
    ).toBe(true);

    const read = await readContracts!.execute({
      componentTypes: ['Table', 'Gateway.Start'],
    });
    expect(read.output).toEqual({
      contracts: [expect.objectContaining({ componentType: 'Table' })],
      missingComponentTypes: ['Gateway.Start'],
    });
  });

  it('lists and reads gateway node contracts by runtime kind', async () => {
    const tools = createComponentContractTools();
    const listGatewayContracts = tools.find((tool) => tool.name === 'list_gateway_node_contracts');
    const readGatewayContracts = tools.find((tool) => tool.name === 'read_gateway_node_contracts');

    const listed = await listGatewayContracts!.execute({});
    const listedContracts = (listed.output as {
      contracts: Array<{ kind: string; componentType: string; ports: unknown }>;
    }).contracts;
    expect(listedContracts.length).toBeGreaterThan(0);
    expect(listedContracts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'start',
          componentType: 'Gateway.Start',
          ports: expect.any(Object),
        }),
        expect.objectContaining({
          kind: 'query',
          componentType: 'Gateway.Query',
          ports: expect.any(Object),
        }),
      ]),
    );

    const read = await readGatewayContracts!.execute({
      nodeKinds: ['start', 'query', 'missing-node'],
    });
    expect(read.output).toEqual({
      contracts: [
        { kind: 'start', contract: expect.objectContaining({ componentType: 'Gateway.Start' }) },
        { kind: 'query', contract: expect.objectContaining({ componentType: 'Gateway.Query' }) },
      ],
      missingNodeKinds: ['missing-node'],
    });
  });
});
