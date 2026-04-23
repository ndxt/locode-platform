import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const joinProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'data',
    description: '数据集名.变量名',
    kind: 'variable',
  },
  {
    key: 'data2',
    description: '数据集名.变量名',
    kind: 'variable',
  },
  {
    key: 'joinType',
    description: '连接类型：inner|left|right|outer|append，默认inner',
    kind: 'enum',
    default: 'inner',
    values: ['inner', 'left', 'right', 'outer', 'append'],
  },
  {
    key: 'primaryKeyMap',
    description: '[{"key":"data1的属性名","value":"data2的属性名"}]',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: 'data1的属性名',
      },
      {
        key: 'value',
        label: 'value',
        description: 'data2的属性名',
      },
    ],
  },
]);

export const joinContract: GatewayNodeContract = {
  componentType: 'Gateway.Join',
  nodeType: 'join',
  displayNameKey: '数据关联',
  category: 'gateway-data-proc',
  icon: 'Link',
  color: '#a855f7',
  description: '类似数据库 JOIN 操作，对两个数据集进行左右连接',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: joinProps,
  ports: {
    inputs: [
      { id: 'left', label: '主数据集', dataType: 'array' },
      { id: 'right', label: '从数据集', dataType: 'array' },
    ],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
