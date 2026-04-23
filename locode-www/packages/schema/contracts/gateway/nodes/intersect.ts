import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const intersectProps: ContractProps = gatewayCallParamsProps([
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
    key: 'unionData',
    description: 'true|false，false:用data2中的数据过滤data中的数据，默认false',
    kind: 'boolean',
    default: false,
  },
  {
    key: 'primaryKeyMap',
    description: '[{"key":"data的主键属性名","value":"data2的主键属性名"}]',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: 'data的主键属性名',
      },
      {
        key: 'value',
        label: 'value',
        description: 'data2的主键属性名',
      },
    ],
  },
]);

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
