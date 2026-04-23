import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const userManagerContract: GatewayNodeContract = {
  componentType: 'Gateway.UserManager',
  nodeType: 'user-manager',
  displayNameKey: '用户管理',
  category: 'gateway-system',
  icon: 'Users',
  color: '#3b82f6',
  description: '管理用户',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'user', label: '用户', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
