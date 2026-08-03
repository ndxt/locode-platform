import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { expressionStringProp, numberProp, propEntry, stringListProp } from '../props';

export const compareProps: ContractProps = [
  propEntry('data', expressionStringProp('第一个对象,变量表达式')),
  propEntry('data2', expressionStringProp('第二个对象,变量表达式')),
  propEntry('keyFields', stringListProp('集合比较时用于对齐记录的主键字段；单对象模式不配置')),
  propEntry('compareFields', stringListProp('集合比较时需要比较的字段，未配置时比较非主键字段')),
  propEntry('tolerance', numberProp('集合数值比较容差，默认0', { default: 0 })),
  propEntry('maxDetails', numberProp('集合比较明细上限，默认1000', { default: 1000 })),
];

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
