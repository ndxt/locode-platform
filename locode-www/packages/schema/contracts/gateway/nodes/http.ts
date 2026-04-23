import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const httpContract: GatewayNodeContract = {
  componentType: 'Gateway.Http',
  nodeType: 'http',
  displayNameKey: 'HTTP 请求',
  category: 'gateway-http',
  icon: 'Globe',
  color: '#3b82f6',
  description: '调用第三方 HTTP(S) REST 服务',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'request', label: '请求参数', dataType: 'object' }],
    outputs: [{ id: 'response', label: '响应结果', dataType: 'object' }],
  },
};
