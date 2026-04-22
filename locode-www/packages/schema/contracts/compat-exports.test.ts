import { describe, expect, it } from 'vitest';
import { formContract as rootFormContract } from './form';
import { formContract as pageFormContract } from './page/data-entry/form';
import { tableContract as rootTableContract } from './table';
import { tableContract as pageTableContract } from './page/data-display/table';
import { gatewayContractByKind as rootGatewayContractByKind, gatewayContracts as rootGatewayContracts } from './gateway-contracts';
import { gatewayContractByKind, gatewayContracts } from './gateway';
import { builtinContractMap, builtinContracts } from './index';

describe('contract compatibility re-exports', () => {
  it('keeps root page contract paths as shims', () => {
    expect(rootFormContract).toBe(pageFormContract);
    expect(rootTableContract).toBe(pageTableContract);
  });

  it('keeps the root gateway contract path as a shim', () => {
    expect(rootGatewayContracts).toBe(gatewayContracts);
    expect(rootGatewayContractByKind.query).toBe(gatewayContractByKind.query);
  });

  it('keeps builtin contract aggregation stable across the folder split', () => {
    const componentTypes = builtinContracts.map((contract) => contract.componentType);

    expect(componentTypes.length).toBe(Object.keys(builtinContractMap).length);
    expect(componentTypes.slice(0, 6)).toEqual([
      'Layout',
      'Layout.Header',
      'Layout.Content',
      'Layout.Footer',
      'Layout.Sider',
      'Container',
    ]);
    expect(componentTypes.slice(-6)).toEqual([
      'Chart.Line',
      'Chart.Column',
      'Chart.Bar',
      'Chart.Area',
      'Chart.Pie',
      'Chart.Gauge',
    ]);
  });
});
