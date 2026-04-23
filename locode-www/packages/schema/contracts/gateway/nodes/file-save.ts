import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const fileSaveContract: GatewayNodeContract = {
  componentType: 'Gateway.FileSave',
  nodeType: 'file-save',
  displayNameKey: '文件保存',
  category: 'gateway-file',
  icon: 'FileDown',
  color: '#64748b',
  description: '保存文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [
      { id: 'file', label: '文件', dataType: 'any' },
      { id: 'content', label: '内容', dataType: 'any' },
    ],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
