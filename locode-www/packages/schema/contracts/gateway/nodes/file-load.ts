import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const fileLoadContract: GatewayNodeContract = {
  componentType: 'Gateway.FileLoad',
  nodeType: 'file-load',
  displayNameKey: '文件加载',
  category: 'gateway-file',
  icon: 'FileUp',
  color: '#64748b',
  description: '加载文件内容',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'content', label: '内容', dataType: 'any' }],
  },
};
