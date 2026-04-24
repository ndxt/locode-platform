import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, booleanProp, typedValueProp, variableProp } from '../props';

export const intersectProps: ContractProps = [
  propEntry('data', variableProp('数据集名.变量名')),
  propEntry('data2', variableProp('数据集名.变量名')),
  propEntry(
    'unionData',
    booleanProp('true|false，false:用data2中的数据过滤data中的数据，默认false', { default: false }),
  ),
  propEntry(
    'primaryKeyMap',
    typedValueProp('[{"key":"data的主键属性名","value":"data2的主键属性名"}]', {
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
        { key: 'key', label: 'key', prop: textProp('data的主键属性名', { default: '' }) },
        { key: 'value', label: 'value', prop: textProp('data2的主键属性名', { default: '' }) },
      ],
    }),
  ),
];

export const intersectContract: GatewayNodeContract = {
  componentType: 'Gateway.Intersect',
  nodeType: 'intersect',
  displayNameKey: '数据交集',
  category: 'gateway-data-proc',
  icon: 'Combine',
  color: '#a855f7',
  description: '求出两个集合的交集数据，按主键比较',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: intersectProps,
  ports: {
    inputs: [
      { id: 'left', label: '数据集 A', dataType: 'array' },
      { id: 'right', label: '数据集 B', dataType: 'array' },
    ],
    outputs: [{ id: 'output', label: '交集', dataType: 'array' }],
  },
};
