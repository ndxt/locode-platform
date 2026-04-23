import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const submitFlowContract: GatewayNodeContract = {
  componentType: 'Gateway.SubmitFlow',
  nodeType: 'submit-flow',
  displayNameKey: '提交流程',
  category: 'gateway-workflow',
  icon: 'Check',
  color: '#22c55e',
  description: '提交流程实例',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'flowId', label: '流程 ID', dataType: 'string' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
