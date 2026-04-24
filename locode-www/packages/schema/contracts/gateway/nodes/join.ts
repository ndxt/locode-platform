import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, enumProp, enumOption, typedValueProp, variableProp } from '../props';

export const joinProps: ContractProps = [
  propEntry('data', variableProp('数据集名.变量名')),
  propEntry('data2', variableProp('数据集名.变量名')),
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
  propEntry(
    'primaryKeyMap',
    typedValueProp('[{"key":"data1的属性名","value":"data2的属性名"}]', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: { __type__: 'list-as-map', value: [] },
      columns: [
        { key: 'key', label: 'key', prop: textProp('data1的属性名', { default: '' }) },
        { key: 'value', label: 'value', prop: textProp('data2的属性名', { default: '' }) },
      ],
    }),
  ),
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
