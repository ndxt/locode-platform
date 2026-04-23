import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const noticeContract: GatewayNodeContract = {
  componentType: 'Gateway.Notice',
  nodeType: 'notice',
  displayNameKey: '通知',
  category: 'gateway-system',
  icon: 'Bell',
  color: '#f59e0b',
  description: '发送通知',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'notice', label: '通知', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
