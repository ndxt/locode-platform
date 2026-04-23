import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const compareProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'data',
    description: '第一个对象,变量表达式',
    kind: 'variable',
  },
  {
    key: 'data2',
    description: '第二个对象,变量表达式',
    kind: 'variable',
  },
]);

export const compareContract: GatewayNodeContract = {
  componentType: 'Gateway.Compare',
  nodeType: 'compare',
  displayNameKey: '数据比较',
  category: 'gateway-data-proc',
  icon: 'GitCompare',
  color: '#a855f7',
  description: '比较两个数据集之间的变化',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: compareProps,
  ports: {
    inputs: [
      { id: 'old', label: '旧数据集', dataType: 'array' },
      { id: 'new', label: '新数据集', dataType: 'array' },
    ],
    outputs: [{ id: 'output', label: '比较结果', dataType: 'object' }],
  },
};
