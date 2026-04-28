import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {propEntry, stringListProp, textProp, typedValueSetter, variableProp} from '../props';

export const sortProps: ContractProps = [
  propEntry('data', variableProp('数据集名.变量名', {
    setter: typedValueSetter({valueKinds: ['variable', 'template'],}),
  })),
  propEntry('sortBy', stringListProp('fieldName，fieldName2，fieldName3')),
  propEntry('nullAsFist', textProp('true/false', { default: '' })),
];

export const sortContract: GatewayNodeContract = {
  componentType: 'Gateway.Sort',
  nodeType: 'sort',
  displayNameKey: '数据排序',
  category: 'gateway-data-proc',
  icon: 'ArrowUpDown',
  color: '#a855f7',
  description: '将指定的数据根据排序字段进行排序',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: sortProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
