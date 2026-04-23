import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const createFlowContract: GatewayNodeContract = {
  componentType: 'Gateway.CreateFlow',
  nodeType: 'create-flow',
  displayNameKey: '创建流程',
  category: 'gateway-workflow',
  icon: 'Plus',
  color: '#3b82f6',
  description: '创建新流程实例',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'flowId', label: '流程 ID', dataType: 'string' }],
  },
};
