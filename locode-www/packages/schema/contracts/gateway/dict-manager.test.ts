import { describe, expect, it } from 'vitest';
import { contractPropsToRecord } from '../../types/contract';
import { isContractPropVisible } from '../../types/contract-visibility';
import { missingContractProps } from '../../validation/shared';
import { getGatewayContractByKind } from './index';

const contract = getGatewayContractByKind('dict-manager');
const props = contractPropsToRecord(contract?.props);

describe('DictManager contract', () => {
  it('keeps the existing dictionary reader and exposes object-or-count maintenance results', () => {
    expect(getGatewayContractByKind('dictionary')?.ports?.outputs?.[0]?.dataType).toBe('array');
    expect(contract?.componentType).toBe('Gateway.DictManager');
    expect(contract?.ports?.outputs?.[0]?.dataType).toBe('any');
    expect(props.optObject?.default).toBe('item');
    expect(props.optType?.required).toBe(true);
    expect(missingContractProps(contract, { optType: 'create' })).toEqual(['dataCode', 'data']);
  });

  it.each([
    ['item', 'create'],
    ['item', 'update'],
    ['item', 'delete'],
    ['catalog', 'create'],
    ['catalog', 'update'],
    ['catalog', 'delete'],
  ])('shows only the inputs used by %s/%s', (optObject, optType) => {
    const context = { props: { optObject, optType }, propsMeta: props };
    expect(isContractPropVisible(props.dataCode!, context)).toBe(optObject === 'item');
    expect(isContractPropVisible(props.data!, context)).toBe(optType !== 'delete');
    expect(isContractPropVisible(props.catalogCode!, context)).toBe(true);
  });

  it('allows catalog creation with an optional generated code and requires data only for writes', () => {
    expect(
      missingContractProps(contract, {
        optObject: 'catalog',
        optType: 'create',
        data: { catalogName: 'Status' },
      }),
    ).toEqual([]);
    expect(
      missingContractProps(contract, {
        optObject: 'catalog',
        optType: 'delete',
        catalogCode: 'status',
      }),
    ).toEqual([]);
    expect(
      missingContractProps(contract, {
        optType: 'update',
        catalogCode: 'status',
        dataCode: 'OPEN',
        data: { parentCode: null },
      }),
    ).toEqual([]);
  });
});
