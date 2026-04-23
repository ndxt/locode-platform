import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const userFilterContract: GatewayNodeContract = {
  componentType: 'Gateway.UserFilter',
  nodeType: 'user-filter',
  displayNameKey: '用户筛选',
  category: 'gateway-system',
  icon: 'Filter',
  color: '#64748b',
  description: '按用户筛选',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'users', label: '用户列表', dataType: 'array' }],
  },
};
