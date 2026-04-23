import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const sessionDataContract: GatewayNodeContract = {
  componentType: 'Gateway.SessionData',
  nodeType: 'session-data',
  displayNameKey: '会话数据',
  category: 'gateway-system',
  icon: 'Database',
  color: '#64748b',
  description: '会话数据操作',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
