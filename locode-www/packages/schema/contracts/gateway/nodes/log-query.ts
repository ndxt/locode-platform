import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const logQueryContract: GatewayNodeContract = {
  componentType: 'Gateway.LogQuery',
  nodeType: 'log-query',
  displayNameKey: '日志查询',
  category: 'gateway-system',
  icon: 'FileSearch',
  color: '#22c55e',
  description: '查询日志',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'logs', label: '日志列表', dataType: 'array' }],
  },
};
