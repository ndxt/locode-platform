import { describe, expect, it } from 'vitest';
import { contractPropsToRecord } from '../../../types/contract';
import {
  dictionaryPickerContract,
  unitPickerContract,
  unitUserPickerContract,
  userPickerContract,
} from './system-pickers';

describe('system picker contracts', () => {
  it('keeps dictionary queries limited to catalog, keyword and pagination fields', () => {
    const props = contractPropsToRecord(dictionaryPickerContract.props);
    expect(props.catalogCode?.required).toBe(true);
    expect(props.keyword).toBeDefined();
    expect(props.pageNo).toBeDefined();
    expect(props.pageSize).toBeDefined();
    expect(props.unitCode).toBeUndefined();
    expect(props.includeSubUnits).toBeUndefined();
    expect(props.formula).toBeUndefined();
    expect(props.formulaCode).toBeUndefined();
    expect(props.calcParams).toBeUndefined();
  });

  it.each([userPickerContract, unitPickerContract, unitUserPickerContract])(
    'exposes server-side system filters on $componentType',
    (contract) => {
      const props = contractPropsToRecord(contract.props);
      expect(props.unitCode).toBeDefined();
      expect(props.includeSubUnits).toBeDefined();
      expect(props.formula).toBeDefined();
      expect(props.formulaCode).toBeDefined();
      expect(props.calcParams).toBeDefined();
    },
  );
});
