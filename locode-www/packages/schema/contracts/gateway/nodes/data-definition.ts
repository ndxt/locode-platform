import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry } from '../props';

export const dataDefinitionProps: ContractProps = [
  propEntry('jsonValue', {
    type: 'any',
    default: '{}',
    required: true,
    description: '根据描述语言生成新的数据集',
    setter: {
      type: 'textarea',
      placeholder: '{}',
    },
  }),
];

export const dataDefinitionContract: GatewayNodeContract = {
  componentType: 'Gateway.DataDefinition',
  nodeType: 'data-definition',
  displayNameKey: '数据定义',
  category: 'gateway-data-proc',
  icon: 'FileCode',
  color: '#a855f7',
  description: '根据描述语言生成一个新的数据集',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: dataDefinitionProps,
  ports: {
    inputs: [],
    outputs: [{ id: 'output', label: '数据集', dataType: 'object' }],
  },
};
