import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const fileMergeContract: GatewayNodeContract = {
  componentType: 'Gateway.FileMerge',
  nodeType: 'file-merge',
  displayNameKey: '文件合并',
  category: 'gateway-file',
  icon: 'Combine',
  color: '#3b82f6',
  description: '合并多个文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'files', label: '文件列表', dataType: 'array' }],
    outputs: [{ id: 'file', label: '合并后的文件', dataType: 'any' }],
  },
};
