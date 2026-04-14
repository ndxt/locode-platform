import { describe, expect, it } from 'vitest';
import {
  appendUniqueServiceIds,
  removeServiceIds,
  reorderServiceIds,
} from './database-resource-reference-transfer';

describe('database resource reference transfer helpers', () => {
  it('appends newly chosen ids without duplicating existing ones', () => {
    expect(appendUniqueServiceIds(['svc-1'], ['svc-2', 'svc-1', 'svc-3'])).toEqual([
      'svc-1',
      'svc-2',
      'svc-3',
    ]);
  });

  it('removes ids from the chosen list', () => {
    expect(removeServiceIds(['svc-1', 'svc-2', 'svc-3'], ['svc-2'])).toEqual([
      'svc-1',
      'svc-3',
    ]);
  });

  it('reorders ids according to drag target order', () => {
    expect(reorderServiceIds(['svc-1', 'svc-2', 'svc-3'], 'svc-3', 'svc-1')).toEqual([
      'svc-3',
      'svc-1',
      'svc-2',
    ]);
  });
});
