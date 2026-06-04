import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { formContract as pageFormContract } from './page/data-entry/form';
import { tableContract as pageTableContract } from './page/data-display/table';
import { gatewayContractByKind, gatewayContracts } from './gateway';
import {
  builtinContractMap,
  builtinContracts,
  getBuiltinContractForSurface,
  getBuiltinContractsForSurface,
  getMobileBuiltinContract,
  mobileBuiltinContractMap,
  mobileBuiltinContracts,
} from './index';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

const removedRootShimNames = [
  'button',
  'card',
  'charts',
  'container',
  'data-display-1',
  'data-display-2',
  'data-entry-1',
  'data-entry-2',
  'data-entry-3',
  'data-entry-4',
  'descriptions',
  'divider-flex',
  'drawer',
  'feedback',
  'float-button',
  'form-item',
  'form',
  'gateway-contracts',
  'grid',
  'input',
  'layout',
  'modal',
  'model',
  'navigation',
  'other',
  'select',
  'space',
  'table',
  'tabs',
  'tree',
  'typography',
];

describe('contract folder layout', () => {
  it('uses page, mobile and gateway as the component contract entry folders', () => {
    expect(pageFormContract.componentType).toBe('Form');
    expect(pageTableContract.componentType).toBe('Table');
    expect(mobileBuiltinContracts).toHaveLength(0);
    expect(Object.keys(mobileBuiltinContractMap)).toHaveLength(0);
    expect(getBuiltinContractsForSurface('mobile')).toBe(mobileBuiltinContracts);
    expect(getMobileBuiltinContract('Container')).toBeUndefined();
    expect(getBuiltinContractForSurface('mobile', 'Container')).toBeUndefined();
    expect(gatewayContracts.length).toBeGreaterThan(0);
    expect(gatewayContractByKind.query?.componentType).toBe('Gateway.Query');
  });

  it('does not keep removed root component contract shims', () => {
    for (const name of removedRootShimNames) {
      for (const extension of ['.ts', '.js', '.d.ts', '.d.ts.map']) {
        expect(existsSync(path.join(currentDir, `${name}${extension}`))).toBe(false);
      }
    }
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
