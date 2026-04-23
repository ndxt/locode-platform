import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const dictionaryContract: GatewayNodeContract = {
  componentType: 'Gateway.Dictionary',
  nodeType: 'dictionary',
  displayNameKey: '字典',
  category: 'gateway-system',
  icon: 'Book',
  color: '#3b82f6',
  description: '数据字典操作',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'data', label: '数据', dataType: 'array' }],
  },
};
