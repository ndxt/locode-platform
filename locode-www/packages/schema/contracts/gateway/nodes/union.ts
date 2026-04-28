import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {propEntry, typedValueSetter, variableProp} from '../props';

export const unionProps: ContractProps = [
  propEntry('data', variableProp('数据集名.变量名', {
    setter: typedValueSetter({valueKinds: ['variable', 'template'],}),
  })),
  propEntry('data2', variableProp('数据集名.变量名', {
    setter: typedValueSetter({valueKinds: ['variable', 'template'],}),
  })),
];

export const unionContract: GatewayNodeContract = {
  componentType: 'Gateway.Union',
  nodeType: 'union',
  displayNameKey: '数据合并',
  category: 'gateway-data-proc',
  icon: 'Merge',
  color: '#a855f7',
  description: '把两个数据集合并成一个新的数据集',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: unionProps,
  ports: {
    inputs: [
      { id: 'left', label: '数据集 A', dataType: 'array' },
      { id: 'right', label: '数据集 B', dataType: 'array' },
    ],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
