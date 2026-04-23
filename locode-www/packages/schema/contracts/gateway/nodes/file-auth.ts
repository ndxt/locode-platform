import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const fileAuthContract: GatewayNodeContract = {
  componentType: 'Gateway.FileAuth',
  nodeType: 'file-auth',
  displayNameKey: '文件鉴权',
  category: 'gateway-file',
  icon: 'FileLock',
  color: '#8b5cf6',
  description: '文件权限鉴权',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [
      { id: 'file', label: '文件', dataType: 'any' },
      { id: 'user', label: '用户', dataType: 'object' },
    ],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
