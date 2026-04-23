import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const dictionaryProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'catalog',
    description: '字典类别代码',
  },
  {
    key: 'asTree',
    description: 'true | false 是否返回树形结构，默认false',
    kind: 'boolean',
    default: false,
  },
]);

export const dictionaryContract: GatewayNodeContract = {
  componentType: 'Gateway.Dictionary',
  nodeType: 'dictionary',
  displayNameKey: '字典',
  category: 'gateway-system',
  icon: 'Book',
  color: '#3b82f6',
  description: '数据字典操作',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: dictionaryProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'data', label: '数据', dataType: 'array' }],
  },
};
