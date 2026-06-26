import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry } from '../props';

export const defineDataProps: ContractProps = [
  propEntry('jsonValue', {
    type: 'any',
    default: '{}',
    required: true,
    description: '根据描述语言生成新的数据集',
    setter: {
      type: 'code',
      language: 'json',
      placeholder: '{}',
    },
  }),
];

export const defineDataContract: GatewayNodeContract = {
  componentType: 'Gateway.DefineData',
  nodeType: 'define-data',
  displayNameKey: '定义数据',
  category: 'gateway-data-proc',
  icon: 'FileCode',
  color: '#a855f7',
  description: '根据描述语言生成一个新的数据集',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: defineDataProps,
  ports: {
    inputs: [],
    outputs: [{ id: 'output', label: '数据集', dataType: 'object' }],
  },
};
