import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const fileCheckContract: GatewayNodeContract = {
  componentType: 'Gateway.FileCheck',
  nodeType: 'file-check',
  displayNameKey: '文件检查',
  category: 'gateway-file',
  icon: 'FileCheck',
  color: '#22c55e',
  description: '检查文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
