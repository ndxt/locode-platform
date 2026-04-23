import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry } from '../props';

export const dataDefinitionProps: ContractProps = [
  propEntry('jsonValue', {
    type: 'any',
    default: '{}',
    required: true,
    description: '根据描述语言生成一个新的数据集',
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
  category: 'gateway-data',
  icon: 'Variable',
  color: '#a855f7',
  description: '定义变量、常量或数据转换',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: dataDefinitionProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'object' }],
  },
};
