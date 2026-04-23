import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const minusProps: ContractProps = gatewayCallParamsProps([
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
    key: 'primaryKeyMap',
    description: '主键映射，必填，用于比较两个数据集的主键',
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

export const minusContract: GatewayNodeContract = {
  componentType: 'Gateway.Minus',
  nodeType: 'minus',
  displayNameKey: '数据差集',
  category: 'gateway-data-proc',
  icon: 'Minus',
  color: '#a855f7',
  description: '求两个集合的差集数据，筛选主数据中主键不在从数据集中的记录',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: minusProps,
  ports: {
    inputs: [
      { id: 'main', label: '主数据集', dataType: 'array' },
      { id: 'sub', label: '从数据集', dataType: 'array' },
    ],
    outputs: [{ id: 'output', label: '差集', dataType: 'array' }],
  },
};
