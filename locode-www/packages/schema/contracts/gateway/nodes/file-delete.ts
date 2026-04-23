import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const fileDeleteContract: GatewayNodeContract = {
  componentType: 'Gateway.FileDelete',
  nodeType: 'file-delete',
  displayNameKey: '文件删除',
  category: 'gateway-file',
  icon: 'FileX',
  color: '#ef4444',
  description: '删除文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
