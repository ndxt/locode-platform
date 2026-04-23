import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const userUnitMContract: GatewayNodeContract = {
  componentType: 'Gateway.UserUnitM',
  nodeType: 'user-unit-m',
  displayNameKey: '用户单位管理',
  category: 'gateway-system',
  icon: 'UserCheck',
  color: '#8b5cf6',
  description: '管理用户单位',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
