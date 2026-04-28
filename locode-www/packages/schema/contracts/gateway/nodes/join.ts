import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {enumOption, enumProp, mapTableProp, propEntry, typedValueSetter, variableProp} from '../props';

export const joinProps: ContractProps = [
  propEntry('data', variableProp("数据集名.变量1", {
    setter: typedValueSetter({  valueKinds: ['variable', 'template'],  }),
  })),
  propEntry('data2', variableProp('数据集名.变量2', {
    setter: typedValueSetter({  valueKinds: ['variable', 'template'],  }),
  })),
  propEntry(
    'joinType',
    enumProp(
      '连接类型：inner|left|right|outer|append，默认inner',
      [
        enumOption('inner', 'inner'),
        enumOption('left', 'left'),
        enumOption('right', 'right'),
        enumOption('outer', 'outer'),
        enumOption('append', 'append'),
      ],
      { default: 'inner', setter: 'enum' },
    ),
  ),
  propEntry('primaryKeyMap', mapTableProp(
    '主键映射', 'data1的属性名', 'data2的属性名')),
];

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
