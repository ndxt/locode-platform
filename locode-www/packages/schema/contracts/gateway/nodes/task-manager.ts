import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const taskManagerContract: GatewayNodeContract = {
  componentType: 'Gateway.TaskManager',
  nodeType: 'task-manager',
  displayNameKey: '任务管理',
  category: 'gateway-workflow',
  icon: 'Settings',
  color: '#64748b',
  description: '管理任务',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'task', label: '任务', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
