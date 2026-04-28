import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {booleanProp, mapTableProp, propEntry, typedValueSetter, variableProp} from '../props';

export const intersectProps: ContractProps = [
  propEntry('data', variableProp("数据集名.变量1", {
    setter: typedValueSetter({  valueKinds: ['variable', 'template'],  }),
  })),
  propEntry('data2', variableProp('数据集名.变量2', {
    setter: typedValueSetter({  valueKinds: ['variable', 'template'],  }),
  })),
  propEntry(
    'unionData',
    booleanProp('true|false，false:用data2中的数据过滤data中的数据，默认false', { default: false }),
  ),
  propEntry('primaryKeyMap', mapTableProp(
    '主键映射，用于比较两个数据集的主键', 'data的主键属性名', 'data2的主键属性名')),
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
